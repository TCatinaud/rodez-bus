// Calcul de tracés sur le réseau routier OpenStreetMap : plus court chemin entre deux arrêts.
// Le GTFS de Rodez fournit des « shapes » qui relient les arrêts en ligne droite ; on les remplace
// par l'itinéraire routier le plus court, ce qui suffit pour un réseau de bus urbain.

export type Point = [number, number]; // [lon, lat]

/** Éléments OSM renvoyés par Overpass (out body pour les voies, out skel pour les nœuds). */
export interface ElementOsm {
  type: "node" | "way";
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

interface Arete {
  vers: number;
  cout: number;
}

/** Coefficient de coût par type de voie : on évite les raccourcis par les parkings et les impasses. */
const PENALITES: Record<string, number> = {
  service: 1.6,
  living_street: 1.4,
  residential: 1.15,
  unclassified: 1.1,
};

export class Graphe {
  readonly positions: Point[] = [];
  readonly aretes: Arete[][] = [];
  private segments: { a: number; b: number; sens: Sens }[] = [];
  private index = new Map<string, number[]>();
  /** Nœuds déjà accrochés sur chaque segment, pour relier deux arrêts posés sur la même voie. */
  private accroches = new Map<number, { t: number; noeud: number }[]>();

  static depuisOsm(elements: ElementOsm[]): Graphe {
    const graphe = new Graphe();
    const ids = new Map<number, number>();
    for (const e of elements) {
      if (e.type === "node" && e.lat !== undefined && e.lon !== undefined) {
        ids.set(e.id, graphe.ajouterNoeud([e.lon, e.lat]));
      }
    }
    for (const e of elements) {
      if (e.type !== "way" || !e.nodes) continue;
      const sens = sensDeCirculation(e.tags ?? {});
      const penalite = PENALITES[e.tags?.highway ?? ""] ?? 1;
      for (let i = 1; i < e.nodes.length; i++) {
        const a = ids.get(e.nodes[i - 1]);
        const b = ids.get(e.nodes[i]);
        if (a === undefined || b === undefined) continue;
        graphe.ajouterSegment(a, b, sens, penalite);
      }
    }
    return graphe;
  }

  ajouterNoeud(p: Point): number {
    this.positions.push(p);
    this.aretes.push([]);
    return this.positions.length - 1;
  }

  ajouterSegment(a: number, b: number, sens: Sens, penalite = 1): void {
    const cout = distance(this.positions[a], this.positions[b]) * penalite;
    if (sens !== "inverse") this.aretes[a].push({ vers: b, cout });
    if (sens !== "direct") this.aretes[b].push({ vers: a, cout });
    const n = this.segments.push({ a, b, sens }) - 1;
    for (const cle of cellules(this.positions[a], this.positions[b])) {
      const liste = this.index.get(cle) ?? [];
      liste.push(n);
      this.index.set(cle, liste);
    }
  }

  /**
   * Ajoute un nœud sur la voie la plus proche du point (projection orthogonale),
   * relié aux deux extrémités de cette voie selon son sens de circulation.
   * Renvoie null si aucune voie n'est à moins de `rayon` mètres.
   */
  accrocher(p: Point, rayon = 60): { noeud: number; point: Point } | null {
    let meilleur: { s: number; t: number; d: number; q: Point } | null = null;
    for (const cle of voisinage(p)) {
      for (const s of this.index.get(cle) ?? []) {
        const { a, b } = this.segments[s];
        const { t, q } = projeter(p, this.positions[a], this.positions[b]);
        const d = distance(p, q);
        if (d <= rayon && (!meilleur || d < meilleur.d)) meilleur = { s, t, d, q };
      }
    }
    if (!meilleur) return null;
    const { a, b, sens } = this.segments[meilleur.s];
    const noeud = this.ajouterNoeud(meilleur.q);
    const versA = distance(meilleur.q, this.positions[a]);
    const versB = distance(meilleur.q, this.positions[b]);
    if (sens !== "inverse") {
      this.aretes[a].push({ vers: noeud, cout: versA });
      this.aretes[noeud].push({ vers: b, cout: versB });
    }
    if (sens !== "direct") {
      this.aretes[b].push({ vers: noeud, cout: versB });
      this.aretes[noeud].push({ vers: a, cout: versA });
    }
    const voisins = this.accroches.get(meilleur.s) ?? [];
    for (const autre of voisins) {
      const cout = distance(meilleur.q, this.positions[autre.noeud]);
      const [avant, apres] = autre.t < meilleur.t ? [autre.noeud, noeud] : [noeud, autre.noeud];
      if (sens !== "inverse") this.aretes[avant].push({ vers: apres, cout });
      if (sens !== "direct") this.aretes[apres].push({ vers: avant, cout });
    }
    voisins.push({ t: meilleur.t, noeud });
    this.accroches.set(meilleur.s, voisins);
    return { noeud, point: meilleur.q };
  }

  /** A* : liste des positions du chemin, ou null s'il n'existe pas. */
  chemin(depart: number, arrivee: number): Point[] | null {
    const cible = this.positions[arrivee];
    const couts = new Map<number, number>([[depart, 0]]);
    const precedents = new Map<number, number>();
    const tas = new Tas();
    tas.ajouter(depart, distance(this.positions[depart], cible));
    const vus = new Set<number>();

    while (tas.taille > 0) {
      const courant = tas.extraire();
      if (courant === arrivee) {
        const chemin: Point[] = [];
        for (let n: number | undefined = arrivee; n !== undefined; n = precedents.get(n)) {
          chemin.push(this.positions[n]);
        }
        return chemin.reverse();
      }
      if (vus.has(courant)) continue;
      vus.add(courant);
      const base = couts.get(courant)!;
      for (const { vers, cout } of this.aretes[courant]) {
        const nouveau = base + cout;
        if (nouveau < (couts.get(vers) ?? Infinity)) {
          couts.set(vers, nouveau);
          precedents.set(vers, courant);
          tas.ajouter(vers, nouveau + distance(this.positions[vers], cible));
        }
      }
    }
    return null;
  }
}

export type Sens = "double" | "direct" | "inverse";

/** Sens autorisé pour un bus, d'après les tags OSM de la voie. */
export function sensDeCirculation(tags: Record<string, string>): Sens {
  const exceptionBus = ["oneway:bus", "oneway:psv"].some((k) => tags[k] === "no");
  if (exceptionBus || tags.busway === "opposite_lane") return "double";
  const oneway = tags.oneway;
  if (oneway === "-1") return "inverse";
  if (oneway === "yes" || oneway === "1" || oneway === "true") return "direct";
  if (oneway !== "no" && (tags.junction === "roundabout" || tags.junction === "circular")) return "direct";
  return "double";
}

/** Distance en mètres (approximation équirectangulaire, précise à l'échelle d'une ville). */
export function distance(a: Point, b: Point): number {
  const r = 6371000;
  const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const dx = (b[0] - a[0]) * (Math.PI / 180) * Math.cos(lat);
  const dy = (b[1] - a[1]) * (Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy) * r;
}

export function longueur(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

function projeter(p: Point, a: Point, b: Point): { t: number; q: Point } {
  const cos = Math.cos(p[1] * (Math.PI / 180));
  const ax = (b[0] - a[0]) * cos;
  const ay = b[1] - a[1];
  const px = (p[0] - a[0]) * cos;
  const py = p[1] - a[1];
  const l2 = ax * ax + ay * ay;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (px * ax + py * ay) / l2));
  return { t, q: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
}

// Index spatial en cellules d'environ 100 m.
const TAILLE_CELLULE = 0.001;
const cellule = (x: number, y: number) => `${Math.floor(x / TAILLE_CELLULE)}:${Math.floor(y / TAILLE_CELLULE)}`;

function cellules(a: Point, b: Point): string[] {
  const res: string[] = [];
  for (let x = Math.floor(Math.min(a[0], b[0]) / TAILLE_CELLULE); x <= Math.floor(Math.max(a[0], b[0]) / TAILLE_CELLULE); x++) {
    for (let y = Math.floor(Math.min(a[1], b[1]) / TAILLE_CELLULE); y <= Math.floor(Math.max(a[1], b[1]) / TAILLE_CELLULE); y++) {
      res.push(`${x}:${y}`);
    }
  }
  return res;
}

function voisinage(p: Point): string[] {
  const res: string[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) res.push(cellule(p[0] + dx * TAILLE_CELLULE, p[1] + dy * TAILLE_CELLULE));
  }
  return res;
}

/** Tas binaire minimal (file de priorité pour A*). */
class Tas {
  private noeuds: number[] = [];
  private priorites: number[] = [];

  get taille(): number {
    return this.noeuds.length;
  }

  ajouter(noeud: number, priorite: number): void {
    this.noeuds.push(noeud);
    this.priorites.push(priorite);
    let i = this.noeuds.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.priorites[parent] <= this.priorites[i]) break;
      this.echanger(i, parent);
      i = parent;
    }
  }

  extraire(): number {
    const racine = this.noeuds[0];
    const dernierNoeud = this.noeuds.pop()!;
    const dernierePriorite = this.priorites.pop()!;
    if (this.noeuds.length > 0) {
      this.noeuds[0] = dernierNoeud;
      this.priorites[0] = dernierePriorite;
      let i = 0;
      for (;;) {
        const g = 2 * i + 1;
        const d = g + 1;
        let min = i;
        if (g < this.noeuds.length && this.priorites[g] < this.priorites[min]) min = g;
        if (d < this.noeuds.length && this.priorites[d] < this.priorites[min]) min = d;
        if (min === i) break;
        this.echanger(i, min);
        i = min;
      }
    }
    return racine;
  }

  private echanger(i: number, j: number): void {
    [this.noeuds[i], this.noeuds[j]] = [this.noeuds[j], this.noeuds[i]];
    [this.priorites[i], this.priorites[j]] = [this.priorites[j], this.priorites[i]];
  }
}
