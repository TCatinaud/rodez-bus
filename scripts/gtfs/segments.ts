// Cache des tronçons routiers entre deux arrêts consécutifs, versionné dans scripts/gtfs/segments.json.
// Il est rempli par `pnpm traces` (qui interroge OpenStreetMap) et lu par `pnpm donnees`.

import { readFile, writeFile } from "node:fs/promises";
import type { Point } from "./routage.ts";

export const FICHIER_SEGMENTS = new URL("./segments.json", import.meta.url);

export type Segments = Map<string, Point[]>;

export const cleSegment = (a: Point, b: Point) => `${a[0]},${a[1]}>${b[0]},${b[1]}`;

export async function lireSegments(): Promise<Segments> {
  try {
    const brut = JSON.parse(await readFile(FICHIER_SEGMENTS, "utf8")) as Record<string, Point[]>;
    return new Map(Object.entries(brut));
  } catch {
    return new Map();
  }
}

/** Une ligne par tronçon, clés triées : des diffs lisibles quand le réseau change. */
export async function ecrireSegments(segments: Segments): Promise<void> {
  const lignes = [...segments.keys()].sort().map((cle) => `  ${JSON.stringify(cle)}: ${JSON.stringify(segments.get(cle))}`);
  await writeFile(FICHIER_SEGMENTS, `{\n${lignes.join(",\n")}\n}\n`);
}

/** Remplace chaque tronçon en ligne droite d'un tracé par son itinéraire routier, s'il est connu. */
export function suivreLesRoutes(coordonnees: Point[], segments: Segments): { points: Point[]; manquants: number } {
  if (coordonnees.length === 0) return { points: [], manquants: 0 };
  const points: Point[] = [coordonnees[0]];
  let manquants = 0;
  for (let i = 1; i < coordonnees.length; i++) {
    const route = segments.get(cleSegment(coordonnees[i - 1], coordonnees[i]));
    if (route) {
      points.push(...route.slice(1));
    } else {
      points.push(coordonnees[i]);
      manquants++;
    }
  }
  return { points, manquants };
}

/** Douglas-Peucker : retire les points qui s'écartent de moins de `tolerance` mètres du tracé. */
export function simplifier(points: Point[], tolerance = 2): Point[] {
  if (points.length < 3) return points;
  const garder = new Array<boolean>(points.length).fill(false);
  garder[0] = garder[points.length - 1] = true;
  const pile: [number, number][] = [[0, points.length - 1]];
  const m = 111320; // mètres par degré de latitude
  while (pile.length > 0) {
    const [debut, fin] = pile.pop()!;
    const cos = Math.cos(points[debut][1] * (Math.PI / 180));
    const [ax, ay] = [points[debut][0] * cos * m, points[debut][1] * m];
    const [bx, by] = [points[fin][0] * cos * m, points[fin][1] * m];
    let max = 0;
    let indice = -1;
    for (let i = debut + 1; i < fin; i++) {
      const [px, py] = [points[i][0] * cos * m, points[i][1] * m];
      const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2));
      const d = Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
      if (d > max) {
        max = d;
        indice = i;
      }
    }
    if (max > tolerance) {
      garder[indice] = true;
      pile.push([debut, indice], [indice, fin]);
    }
  }
  return points.filter((_, i) => garder[i]);
}
