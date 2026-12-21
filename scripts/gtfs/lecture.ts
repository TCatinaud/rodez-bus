import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { lireCsv, type Ligne } from "./csv.ts";

export type TablesGtfs = Map<string, Ligne[]>;

/** Lit les fichiers .txt d'une archive GTFS. Les noms sont sans extension : « stops », « trips »… */
export function lireZip(octets: Uint8Array): TablesGtfs {
  const fichiers = unzipSync(octets, { filter: (f) => f.name.endsWith(".txt") });
  const tables: TablesGtfs = new Map();
  for (const [chemin, contenu] of Object.entries(fichiers)) {
    const nom = chemin.split("/").pop()!.replace(/\.txt$/, "");
    tables.set(nom, lireCsv(strFromU8(contenu)));
  }
  return tables;
}

/** Lit un GTFS décompressé dans un dossier (utilisé pour les données de démo et les tests). */
export async function lireDossier(dossier: string): Promise<TablesGtfs> {
  const tables: TablesGtfs = new Map();
  for (const fichier of await readdir(dossier)) {
    if (!fichier.endsWith(".txt")) continue;
    tables.set(fichier.replace(/\.txt$/, ""), lireCsv(await readFile(join(dossier, fichier), "utf8")));
  }
  return tables;
}
