// Repère les tracés calculés qui méritent un coup d'œil humain.

import { distance, longueur, type Point } from "./routage.ts";

export type Raison = "detour" | "demi-tour" | "desserte" | "ligne-droite";

export const LIBELLES: Record<Raison, string> = {
  detour: "détour important par rapport à la ligne droite",
  "demi-tour": "le tracé repasse par le même endroit (boucle ou demi-tour)",
  desserte: "passe par une voie de desserte (parking, résidence…)",
  "ligne-droite": "aucun itinéraire plausible : tracé en ligne droite",
};

/** Raisons de douter d'un tracé entre deux arrêts, ou liste vide si rien d'anormal. */
export function raisonsDeDouter(points: Point[], metresDesserte: number): Raison[] {
  const raisons: Raison[] = [];
  const direct = distance(points[0], points.at(-1)!);
  const total = longueur(points);
  if (total > 1.5 * direct + 150) raisons.push("detour");
  if (repasse(points)) raisons.push("demi-tour");
  if (metresDesserte > 40) raisons.push("desserte");
  return raisons;
}

/** Le tracé revient-il à moins de 15 m d'un point déjà parcouru, après s'en être éloigné de plus de 60 m ? */
export function repasse(points: Point[]): boolean {
  const cumul = [0];
  for (let i = 1; i < points.length; i++) cumul.push(cumul[i - 1] + distance(points[i - 1], points[i]));
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      if (cumul[j] - cumul[i] > 60 && distance(points[i], points[j]) < 15) return true;
    }
  }
  return false;
}
