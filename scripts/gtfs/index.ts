// Récupère le GTFS de Rodez et écrit les JSON de l'app dans public/donnees/.
//
//   pnpm donnees                       télécharge depuis transport.data.gouv.fr
//   pnpm donnees --zip chemin/gtfs.zip utilise une archive locale
//   pnpm donnees:demo                  utilise le mini GTFS d'exemple (scripts/gtfs/fixtures/mini)
//
// Les tracés suivent les routes grâce à scripts/gtfs/segments.json, rempli par `pnpm traces`.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { convertir } from "./conversion.ts";
import { lireSegments } from "./segments.ts";
import { chargerGtfs } from "./source.ts";
import { LIBELLES, type Raison } from "./verification.ts";

const SORTIE = "public/donnees";

const { values } = parseArgs({
  options: { zip: { type: "string" }, dossier: { type: "string" } },
});

const { tables, empreinte, source } = await chargerGtfs(values);
const segments = await lireSegments();

const donnees = convertir(tables, { empreinte, source, genereLe: new Date() }, segments);

await rm(SORTIE, { recursive: true, force: true });
await mkdir(join(SORTIE, "passages"), { recursive: true });

const ecrire = (chemin: string, contenu: unknown) => writeFile(join(SORTIE, chemin), JSON.stringify(contenu));

await Promise.all([
  ecrire("lignes.json", donnees.lignes),
  ecrire("arrets.json", donnees.arrets),
  ecrire("traces.geojson", donnees.traces),
  ecrire("calendrier.json", donnees.calendrier),
  ecrire("version.json", donnees.version),
  ...donnees.passages.map((p, i) => ecrire(`passages/${donnees.arrets[i].fichier}.json`, p)),
]);

// Tracés suspects repérés par `pnpm traces`, affichés en rouge avec ?verifier dans l'URL.
try {
  const aVerifier = JSON.parse(await readFile(new URL("./a-verifier.json", import.meta.url), "utf8")) as {
    cle: string;
    de: { id: string; nom: string };
    vers: { id: string; nom: string };
    lignes: string[];
    raisons: string[];
    points: [number, number][];
  }[];
  await ecrire("a-verifier.geojson", {
    type: "FeatureCollection",
    features: aVerifier.map((v) => ({
      type: "Feature",
      properties: {
        correction: `${v.de.id}>${v.vers.id}`,
        titre: `${v.de.nom} → ${v.vers.nom}`,
        lignes: v.lignes.join(", "),
        raisons: v.raisons.map((r) => LIBELLES[r as Raison] ?? r).join(" ; "),
      },
      geometry: { type: "LineString", coordinates: v.points },
    })),
  });
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
}

console.log(
  `${donnees.lignes.length} lignes, ${donnees.arrets.length} arrêts, ${donnees.traces.features.length} tracés.`,
  `Données valables du ${donnees.calendrier.debut} au ${donnees.calendrier.fin}. Écrites dans ${SORTIE}/.`,
);
if (donnees.troncons.manquants > 0) {
  console.warn(
    `${donnees.troncons.manquants} tronçons sur ${donnees.troncons.total} restent en ligne droite : lancez pnpm traces pour les calculer.`,
  );
}
