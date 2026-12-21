// Récupère le GTFS de Rodez et écrit les JSON de l'app dans public/donnees/.
//
//   pnpm donnees                       télécharge depuis transport.data.gouv.fr
//   pnpm donnees --zip chemin/gtfs.zip utilise une archive locale
//   pnpm donnees:demo                  utilise le mini GTFS d'exemple (scripts/gtfs/fixtures/mini)
//
// Les tracés suivent les routes grâce à scripts/gtfs/segments.json, rempli par `pnpm traces`.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { convertir } from "./conversion.ts";
import { LIGNES_SCOLAIRES } from "./scolaire.ts";
import { lireSegments } from "./segments.ts";
import { chargerGtfs } from "./source.ts";
import { telechargerVacances, type Periode } from "./vacances.ts";

const SORTIE = "public/donnees";

const { values } = parseArgs({
  options: { zip: { type: "string" }, dossier: { type: "string" } },
});

const { tables, empreinte, source } = await chargerGtfs(values);
const segments = await lireSegments();

let vacances: Periode[] = [];
try {
  vacances = await telechargerVacances();
} catch (e) {
  // Sans calendrier scolaire, les courses scolaires restent affichées tous les jours plutôt que de disparaître.
  console.warn(`Vacances scolaires non récupérées, courses scolaires affichées tous les jours : ${(e as Error).message}`);
}

const donnees = convertir(tables, { empreinte, source, genereLe: new Date() }, {
  segments,
  vacances,
  lignesScolaires: LIGNES_SCOLAIRES,
});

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

console.log(
  `${donnees.lignes.length} lignes, ${donnees.arrets.length} arrêts, ${donnees.traces.features.length} tracés.`,
  `Données valables du ${donnees.calendrier.debut} au ${donnees.calendrier.fin}. Écrites dans ${SORTIE}/.`,
);
if (donnees.troncons.manquants > 0) {
  console.warn(
    `${donnees.troncons.manquants} tronçons sur ${donnees.troncons.total} restent en ligne droite : lancez pnpm traces pour les calculer.`,
  );
}
