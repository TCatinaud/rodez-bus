// Corrections manuelles des tracés, dans scripts/gtfs/corrections.json. Exemple :
//
// {
//   "voiesExclues": [123456789],
//   "troncons": {
//     "221>92": { "via": [[2.56845, 44.37365]], "note": "pas de boucle dans la résidence" },
//     "68>221": { "ligneDroite": true }
//   }
// }
//
// - voiesExclues : identifiants OSM de voies que les bus n'empruntent jamais (résidence privée…).
//   On les trouve sur openstreetmap.org, clic droit > « Interroger les objets ».
// - troncons : clé « stop_id départ>stop_id arrivée » (ids du GTFS, visibles dans la vue ?verifier).
//   via : points [lon, lat] par lesquels le bus passe, dans l'ordre ; ligneDroite : ne pas calculer.

import { readFile } from "node:fs/promises";
import type { Point } from "./routage.ts";

export interface CorrectionTroncon {
  via?: Point[];
  ligneDroite?: boolean;
  note?: string;
}

export interface Corrections {
  voiesExclues: number[];
  troncons: Record<string, CorrectionTroncon>;
}

export const FICHIER_CORRECTIONS = new URL("./corrections.json", import.meta.url);

export async function lireCorrections(): Promise<Corrections> {
  try {
    const brut = JSON.parse(await readFile(FICHIER_CORRECTIONS, "utf8")) as Partial<Corrections>;
    return { voiesExclues: brut.voiesExclues ?? [], troncons: brut.troncons ?? {} };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { voiesExclues: [], troncons: {} };
    throw new Error(`corrections.json illisible : ${(e as Error).message}`, { cause: e });
  }
}
