import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { lireDossier, lireZip, type TablesGtfs } from "./lecture.ts";
import { telechargerGtfs } from "./telechargement.ts";

export interface GtfsCharge {
  tables: TablesGtfs;
  empreinte: string;
  source: string;
}

/** GTFS depuis un dossier décompressé, une archive locale, ou transport.data.gouv.fr par défaut. */
export async function chargerGtfs(options: { zip?: string; dossier?: string }): Promise<GtfsCharge> {
  if (options.dossier) {
    return { tables: await lireDossier(options.dossier), empreinte: "demo", source: "Données d'exemple (fictives)" };
  }
  const { octets, source } = options.zip
    ? { octets: new Uint8Array(await readFile(options.zip)), source: options.zip }
    : await telechargerGtfs();
  return { tables: lireZip(octets), empreinte: createHash("sha256").update(octets).digest("hex"), source };
}
