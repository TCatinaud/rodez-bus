// Récupère le GTFS de Rodez et écrit les JSON de l'app dans public/donnees/.
//
//   pnpm donnees                       télécharge depuis transport.data.gouv.fr
//   pnpm donnees --zip chemin/gtfs.zip utilise une archive locale
//   pnpm donnees:demo                  utilise le mini GTFS d'exemple (scripts/gtfs/fixtures/mini)

import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { convertir } from "./conversion.ts";
import { lireDossier, lireZip, type TablesGtfs } from "./lecture.ts";
import { telechargerGtfs } from "./telechargement.ts";

const SORTIE = "public/donnees";

const { values } = parseArgs({
  options: { zip: { type: "string" }, dossier: { type: "string" } },
});

let tables: TablesGtfs;
let empreinte: string;
let source: string;

if (values.dossier) {
  tables = await lireDossier(values.dossier);
  empreinte = "demo";
  source = "Données d'exemple (fictives)";
} else {
  const { octets, source: origine } = values.zip
    ? { octets: new Uint8Array(await readFile(values.zip)), source: values.zip }
    : await telechargerGtfs();
  tables = lireZip(octets);
  empreinte = createHash("sha256").update(octets).digest("hex");
  source = origine;
}

const donnees = convertir(tables, { empreinte, source, genereLe: new Date() });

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
