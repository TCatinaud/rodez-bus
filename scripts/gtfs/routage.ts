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
  /** Voie de desserte (service, living_street) : comptée pour signaler les tracés suspects. */
  desserte: boolean;
}

/** Point d'accroche possible d'un arrêt sur une voie. */
export interface Accroche {
  noeud: number;
  point: Point;
  /** Distance de l'arrêt à la voie, en mètres. */
  distance: number;
  /** Distance pondérée par le type de voie : plus elle est faible, plus l'accroche est probable. */
  score: number;
}

/** Coefficient de coût par type de voie : on évite les raccourcis par les parkings et les impasses. */
const PENALITES: Record<string, number> = {
  service: 1.6,
  living_street: 1.4,
  residential: 1.15,
  unclassified: 1.1,
};

/**
 * Pondération de la distance d'accroche : un arrêt posé entre une route principale et une voie
 * de résidence est accroché à la route principale, même si la résidence est un peu plus proche.
 */
const ACCROCHE: Record<string, number> = {
  service: 4,
  living_street: 3,
  residential: 1.6,
  unclassified: 1.3,
};

const DESSERTES = new Set(["service", "living_street"]);

export class Graphe {
  readonly positions: Point[] = [];
  readonly aretes: Arete[][] = [];
  private segments: { a: number; b: number; sens: Sens; voie: number; highway: string }[] = [];
  private index = new Map<string, number[]>();
  /** Nœuds déjà accrochés sur chaque segment, pour relier deux arrêts posés sur la même voie. */
  private accroches = new Map<number, { t: number; noeud: number }[]>();

  /** `voiesExclues` : identifiants OSM de voies que les bus n'empruntent pas (résidences privées…). */
  static depuisOsm(elements: ElementOsm[], voiesExclues: number[] = []): Graphe {
    const exclues = new Set(voiesExclues);
    const graphe = new Graphe();
    const ids = new Map<number, number>();
    for (const e of elements) {
      if (e.type === "node" && e.lat !== undefined && e.lon !== undefined) {
        ids.set(e.id, graphe.ajouterNoeud([e.lon, e.lat]));
      }
    }
    for (const e of elements) {
      if (e.type !== "way" || !e.nodes || exclues.has(e.id)) continue;
      const sens = sensDeCirculation(e.tags ?? {});
      const highway = e.tags?.highway ?? "";
      for (let i = 1; i < e.nodes.length; i++) {
        const a = ids.get(e.nodes[i - 1]);
        const b = ids.get(e.nodes[i]);
        if (a === undefined || b === undefined) continue;
        graphe.ajouterSegment(a, b, sens, highway, e.id);
      }
    }
    return graphe;
  }

  ajouterNoeud(p: Point): number {
    this.positions.push(p);
    this.aretes.push([]);
    return this.positions.length - 1;
  }

  ajouterSegment(a: number, b: number, sens: Sens, highway = "residential", voie = 0): void {
    const cout = distance(this.positions[a], this.positions[b]) * (PENALITES[highway] ?? 1);
    const desserte = DESSERTES.has(highway);
    if (sens !== "inverse") this.aretes[a].push({ vers: b, cout, desserte });
    if (sens !== "direct") this.aretes[b].push({ vers: a, cout, desserte });
    const n = this.segments.push({ a, b, sens, voie, highway }) - 1;
    for (const cle of cellules(this.positions[a], this.positions[b])) {
      const liste = this.index.get(cle) ?? [];
      liste.push(n);
      this.index.set(cle, liste);
    }
  }

  /**
   * Points d'accroche possibles d'un arrêt : projection sur les voies à moins de `rayon` mètres,
   * une par voie OSM, triées par score (distance pondérée par le type de voie).
   * Chaque accroche ajoute au graphe un nœud relié aux extrémités du segment selon son sens.
   */
  candidats(p: Point, rayon = 60, max = 3): Accroche[] {
    const meilleurParVoie = new Map<number, { s: number; t: number; d: number; q: Point; score: number }>();
    for (const cle of voisinage(p)) {
      for (const s of this.index.get(cle) ?? []) {
        const { a, b, voie, highway } = this.segments[s];
        const { t, q } = projeter(p, this.positions[a], this.positions[b]);
        const d = distance(p, q);
        if (d > rayon) continue;
        const score = d * (ACCROCHE[highway] ?? 1);
        const actuel = meilleurParVoie.get(voie);
        if (!actuel || score < actuel.score) meilleurParVoie.set(voie, { s, t, d, q, score });
      }
    }
    return [...meilleurParVoie.values()]
      .sort((x, y) => x.score - y.score)
      .slice(0, max)
      .map((m) => ({ noeud: this.inserer(m.s, m.t, m.q), point: m.q, distance: m.d, score: m.score }));
  }

  /** Meilleure accroche, ou null si aucune voie n'est assez proche. */
  accrocher(p: Point, rayon = 60): Accroche | null {
    return this.candidats(p, rayon, 1)[0] ?? null;
  }

  private inserer(s: number, t: number, q: Point): number {
    const { a, b, sens, highway } = this.segments[s];
    const desserte = DESSERTES.has(highway);
    const facteur = PENALITES[highway] ?? 1;
    const deja = (this.accroches.get(s) ?? []).find((x) => Math.abs(x.t - t) < 1e-9);
    if (deja) return deja.noeud;
    const noeud = this.ajouterNoeud(q);
    const versA = distance(q, this.positions[a]) * facteur;
    const versB = distance(q, this.positions[b]) * facteur;
    if (sens !== "inverse") {
      this.aretes[a].push({ vers: noeud, cout: versA, desserte });
      this.aretes[noeud].push({ vers: b, cout: versB, desserte });
    }
    if (sens !== "direct") {
      this.aretes[b].push({ vers: noeud, cout: versB, desserte });
      this.aretes[noeud].push({ vers: a, cout: versA, desserte });
    }
    const voisins = this.accroches.get(s) ?? [];
    for (const autre of voisins) {
      const cout = distance(q, this.positions[autre.noeud]) * facteur;
      const [avant, apres] = autre.t < t ? [autre.noeud, noeud] : [noeud, autre.noeud];
      if (sens !== "inverse") this.aretes[avant].push({ vers: apres, cout, desserte });
      if (sens !== "direct") this.aretes[apres].push({ vers: avant, cout, desserte });
    }
    voisins.push({ t, noeud });
    this.accroches.set(s, voisins);
    return noeud;
  }

  /** A* : positions du chemin, son coût et les mètres parcourus sur des voies de desserte. */
  chemin(depart: number, arrivee: number): { points: Point[]; cout: number; desserte: number } | null {
    const cible = this.positions[arrivee];
    const couts = new Map<number, number>([[depart, 0]]);
    const precedents = new Map<number, Arete & { de: number }>();
    const tas = new Tas();
    tas.ajouter(depart, distance(this.positions[depart], cible));
    const vus = new Set<number>();

    while (tas.taille > 0) {
      const courant = tas.extraire();
      if (courant === arrivee) {
        const points: Point[] = [this.positions[arrivee]];
        let desserte = 0;
        for (let arete = precedents.get(arrivee); arete; arete = precedents.get(arete.de)) {
          points.push(this.positions[arete.de]);
          if (arete.desserte) desserte += distance(this.positions[arete.de], this.positions[arete.vers]);
        }
        return { points: points.reverse(), cout: couts.get(arrivee)!, desserte };
      }
      if (vus.has(courant)) continue;
      vus.add(courant);
      const base = couts.get(courant)!;
      for (const arete of this.aretes[courant]) {
        const { vers, cout } = arete;
        const nouveau = base + cout;
        if (nouveau < (couts.get(vers) ?? Infinity)) {
          couts.set(vers, nouveau);
          precedents.set(vers, { ...arete, de: courant });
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
