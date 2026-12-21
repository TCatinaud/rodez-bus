// Calcule l'itinéraire routier de chaque tronçon entre deux arrêts et l'enregistre dans segments.json.
//
//   pnpm traces                         à partir du GTFS de transport.data.gouv.fr
//   pnpm traces --zip chemin/gtfs.zip   à partir d'une archive locale
//   pnpm traces --tout                  recalcule aussi les tronçons déjà connus
//
// Le réseau routier vient d'OpenStreetMap (API Overpass). À relancer quand une nouvelle version
// du GTFS ajoute des arrêts ou des itinéraires, puis versionner segments.json.

import { parseArgs } from "node:util";
import { convertir } from "./conversion.ts";
import { Graphe, distance, longueur, type ElementOsm, type Point } from "./routage.ts";
import { cleSegment, ecrireSegments, lireSegments, simplifier, type Segments } from "./segments.ts";
import { chargerGtfs } from "./source.ts";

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

/** Au-delà de ce détour par rapport à la ligne droite, le chemin est jugé faux (arrêt mal accroché). */
const DETOUR_MAX = 3;

const { values } = parseArgs({
  options: { zip: { type: "string" }, tout: { type: "boolean", default: false } },
});

const { tables, empreinte, source } = await chargerGtfs(values);
// Sans segments : on récupère les tracés « arrêt à arrêt » du GTFS.
const { traces } = convertir(tables, { empreinte, source, genereLe: new Date() });

const troncons = new Map<string, [Point, Point]>();
for (const trace of traces.features) {
  const c = trace.geometry.coordinates;
  for (let i = 1; i < c.length; i++) {
    if (c[i - 1][0] !== c[i][0] || c[i - 1][1] !== c[i][1]) troncons.set(cleSegment(c[i - 1], c[i]), [c[i - 1], c[i]]);
  }
}

const existants = await lireSegments();
const aCalculer = [...troncons].filter(([cle]) => values.tout || !existants.has(cle));
console.log(`${troncons.size} tronçons dans le GTFS, ${aCalculer.length} à calculer.`);

const resultat: Segments = new Map([...existants].filter(([cle]) => troncons.has(cle)));

if (aCalculer.length > 0) {
  const graphe = Graphe.depuisOsm(await telechargerRoutes([...troncons.values()].flat()));
  console.log(`Réseau routier : ${graphe.positions.length} nœuds.`);

  const accroches = new Map<string, ReturnType<Graphe["accrocher"]>>();
  const accrocher = (p: Point) => {
    const cle = p.join(",");
    if (!accroches.has(cle)) accroches.set(cle, graphe.accrocher(p));
    return accroches.get(cle)!;
  };

  const echecs: string[] = [];
  for (const [cle, [a, b]] of aCalculer) {
    const depart = accrocher(a);
    const arrivee = accrocher(b);
    const chemin = depart && arrivee ? graphe.chemin(depart.noeud, arrivee.noeud) : null;
    if (!chemin || longueur(chemin) > DETOUR_MAX * distance(a, b) + 300) {
      echecs.push(cle);
      resultat.delete(cle);
      continue;
    }
    // Le tracé part de l'arrêt et y arrive exactement, pour se raccorder aux tronçons voisins.
    const points: Point[] = [a, ...chemin, b].map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);
    resultat.set(cle, simplifier(points));
  }

  if (echecs.length > 0) {
    console.warn(`${echecs.length} tronçons sans itinéraire plausible, laissés en ligne droite :`);
    for (const cle of echecs) console.warn(`  ${cle}`);
  }
}

await ecrireSegments(resultat);
console.log(`${resultat.size} tronçons enregistrés dans scripts/gtfs/segments.json.`);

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
