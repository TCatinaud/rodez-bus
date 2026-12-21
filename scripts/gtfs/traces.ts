// Calcule l'itinéraire routier de chaque tronçon entre deux arrêts et l'enregistre dans segments.json.
// Écrit aussi a-verifier.json : les tracés suspects, à contrôler sur la carte avec ?verifier.
//
//   pnpm traces                         à partir du GTFS de transport.data.gouv.fr
//   pnpm traces --zip chemin/gtfs.zip   à partir d'une archive locale
//   pnpm traces --tout                  recalcule aussi les tronçons déjà connus
//
// Le réseau routier vient d'OpenStreetMap (API Overpass). Corrections manuelles : corrections.json.

import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { convertir } from "./conversion.ts";
import { lireCorrections, type CorrectionTroncon } from "./corrections.ts";
import { Graphe, distance, longueur, type Accroche, type ElementOsm, type Point } from "./routage.ts";
import { cleSegment, ecrireSegments, lireSegments, simplifier, type Segments } from "./segments.ts";
import { chargerGtfs } from "./source.ts";
import { raisonsDeDouter, type Raison } from "./verification.ts";

/** Instances Overpass publiques, essayées dans l'ordre (elles saturent parfois). */
const OVERPASS = process.env.OVERPASS_URL
  ? [process.env.OVERPASS_URL]
  : [
      "https://overpass-api.de/api/interpreter",
      "https://overpass.private.coffee/api/interpreter",
      "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    ];

/** Voies qu'un bus peut emprunter. */
const VOIES = "motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|busway|bus_guideway";

/** Au-delà de ce détour par rapport à la ligne droite, le chemin est jugé faux. */
const DETOUR_MAX = 3;

/** Poids de la distance d'accroche dans le choix du chemin, face à la longueur du trajet. */
const POIDS_ACCROCHE = 3;

export const FICHIER_A_VERIFIER = new URL("./a-verifier.json", import.meta.url);

export interface TronconAVerifier {
  cle: string;
  de: { id: string; nom: string };
  vers: { id: string; nom: string };
  lignes: string[];
  raisons: Raison[];
  points: Point[];
}

const { values } = parseArgs({
  options: { zip: { type: "string" }, tout: { type: "boolean", default: false } },
});

const { tables, empreinte, source } = await chargerGtfs(values);
const corrections = await lireCorrections();
// Sans segments : on récupère les tracés « arrêt à arrêt » du GTFS.
const { traces, lignes } = convertir(tables, { empreinte, source, genereLe: new Date() });

// Arrêts du GTFS par position, pour nommer les tronçons.
const arretsParPosition = new Map<string, { id: string; nom: string }>();
for (const s of tables.get("stops") ?? []) {
  const p: Point = [Math.round(Number(s.stop_lon) * 1e5) / 1e5, Math.round(Number(s.stop_lat) * 1e5) / 1e5];
  arretsParPosition.set(p.join(","), { id: s.stop_id, nom: s.stop_name });
}
const arret = (p: Point) => arretsParPosition.get(p.join(",")) ?? { id: p.join(","), nom: "?" };
const nomsLignes = new Map(lignes.map((l) => [l.id, l.nomCourt]));

interface Troncon {
  a: Point;
  b: Point;
  idCorrection: string;
  lignes: Set<string>;
}
const troncons = new Map<string, Troncon>();
for (const trace of traces.features) {
  const c = trace.geometry.coordinates;
  for (let i = 1; i < c.length; i++) {
    if (c[i - 1][0] === c[i][0] && c[i - 1][1] === c[i][1]) continue;
    const cle = cleSegment(c[i - 1], c[i]);
    const t = troncons.get(cle) ?? { a: c[i - 1], b: c[i], idCorrection: `${arret(c[i - 1]).id}>${arret(c[i]).id}`, lignes: new Set() };
    t.lignes.add(nomsLignes.get(trace.properties.ligne) ?? trace.properties.ligne);
    troncons.set(cle, t);
  }
}

const existants = await lireSegments();
const corrige = (t: Troncon): CorrectionTroncon | undefined => corrections.troncons[t.idCorrection];
// Les tronçons corrigés à la main sont toujours recalculés : la correction a pu changer.
const aCalculer = [...troncons].filter(([cle, t]) => values.tout || !existants.has(cle) || corrige(t));
console.log(`${troncons.size} tronçons dans le GTFS, ${aCalculer.length} à calculer.`);

const resultat: Segments = new Map([...existants].filter(([cle]) => troncons.has(cle)));
const aVerifier: TronconAVerifier[] = [];
/** Mètres parcourus sur des voies de desserte, pour les tronçons calculés pendant cette exécution. */
const dessertes = new Map<string, number>();

if (aCalculer.length > 0) {
  const graphe = Graphe.depuisOsm(await telechargerRoutes([...troncons.values()].flatMap((t) => [t.a, t.b])), corrections.voiesExclues);
  console.log(`Réseau routier : ${graphe.positions.length} nœuds, ${corrections.voiesExclues.length} voies exclues.`);

  const cache = new Map<string, Accroche[]>();
  const candidats = (p: Point) => {
    const cle = p.join(",");
    if (!cache.has(cle)) cache.set(cle, graphe.candidats(p));
    return cache.get(cle)!;
  };

  for (const [cle, t] of aCalculer) {
    const correction = corrige(t);
    if (correction?.ligneDroite) {
      resultat.delete(cle);
      continue;
    }
    // Avec des points de passage, on calcule chaque étape puis on les met bout à bout.
    const etapes = [t.a, ...(correction?.via ?? []), t.b];
    let points: Point[] = [];
    let desserte = 0;
    let echec = false;
    for (let i = 1; i < etapes.length && !echec; i++) {
      const morceau = meilleurChemin(etapes[i - 1], etapes[i]);
      if (!morceau) {
        echec = true;
      } else {
        points = points.concat(i === 1 ? morceau.points : morceau.points.slice(1));
        desserte += morceau.desserte;
      }
    }
    if (echec) {
      resultat.delete(cle);
      continue;
    }
    resultat.set(cle, simplifier(points.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5])));
    dessertes.set(cle, desserte);
  }

  /** Essaie les accroches possibles des deux arrêts et garde le chemin le moins coûteux. */
  function meilleurChemin(a: Point, b: Point): { points: Point[]; desserte: number } | null {
    let meilleur: { points: Point[]; desserte: number; score: number } | null = null;
    for (const depart of candidats(a)) {
      for (const arrivee of candidats(b)) {
        const chemin = graphe.chemin(depart.noeud, arrivee.noeud);
        if (!chemin) continue;
        const score = chemin.cout + POIDS_ACCROCHE * (depart.score + arrivee.score);
        if (!meilleur || score < meilleur.score) {
          // Le tracé part de l'arrêt et y arrive exactement, pour se raccorder aux tronçons voisins.
          meilleur = { points: [a, ...chemin.points, b], desserte: chemin.desserte, score };
        }
      }
    }
    if (!meilleur) return null;
    if (longueur(meilleur.points) > DETOUR_MAX * distance(a, b) + 300) return null;
    return meilleur;
  }
}

// Bilan de tous les tronçons, calculés maintenant ou avant.
for (const [cle, t] of troncons) {
  const route = resultat.get(cle);
  const raisons: Raison[] = route ? raisonsDeDouter(route, dessertes.get(cle) ?? 0) : corrige(t)?.ligneDroite ? [] : ["ligne-droite"];
  if (raisons.length === 0 || corrige(t)) continue; // un tronçon corrigé à la main est réputé vérifié
  aVerifier.push({
    cle,
    de: arret(t.a),
    vers: arret(t.b),
    lignes: [...t.lignes].sort(),
    raisons,
    points: route ?? [t.a, t.b],
  });
}

await ecrireSegments(resultat);
await writeFile(FICHIER_A_VERIFIER, JSON.stringify(aVerifier, null, 1) + "\n");
console.log(`${resultat.size} tronçons enregistrés dans scripts/gtfs/segments.json.`);
console.log(`${aVerifier.length} tronçons à vérifier (scripts/gtfs/a-verifier.json, vue ?verifier dans l'app) :`);
for (const v of aVerifier) {
  console.log(`  ${v.de.id}>${v.vers.id}  ${v.de.nom} → ${v.vers.nom} [${v.lignes.join(", ")}] : ${v.raisons.join(", ")}`);
}

async function telechargerRoutes(points: Point[]): Promise<ElementOsm[]> {
  const marge = 0.01;
  const sud = Math.min(...points.map((p) => p[1])) - marge;
  const nord = Math.max(...points.map((p) => p[1])) + marge;
  const ouest = Math.min(...points.map((p) => p[0])) - marge;
  const est = Math.max(...points.map((p) => p[0])) + marge;
  const requete = `[out:json][timeout:180];
way["highway"~"^(${VOIES})$"]["access"!~"^(no|private)$"]["service"!~"^(parking_aisle|driveway)$"](${sud},${ouest},${nord},${est})->.voies;
.voies out body;
node(w.voies);
out skel qt;`;
  const erreurs: string[] = [];
  for (let essai = 0; essai < 2; essai++) {
    for (const url of OVERPASS) {
      console.log(`Téléchargement du réseau routier OpenStreetMap (${new URL(url).host})…`);
      try {
        const reponse = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "rodez-bus-gtfs/0.1" },
          body: new URLSearchParams({ data: requete }),
        });
        if (!reponse.ok) throw new Error(`${reponse.status} ${reponse.statusText}`);
        const { elements } = (await reponse.json()) as { elements: ElementOsm[] };
        return elements;
      } catch (e) {
        erreurs.push(`${new URL(url).host} : ${(e as Error).message}`);
        console.warn(`  échec : ${(e as Error).message}`);
      }
    }
    await new Promise((r) => setTimeout(r, 30_000));
  }
  throw new Error(`Aucune instance Overpass n'a répondu :\n${erreurs.join("\n")}`);
}
