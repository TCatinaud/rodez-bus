// Chargement des JSON produits par `pnpm donnees` (public/donnees/).

import type { Arret, Calendrier, Ligne, PassagesArret, VersionDonnees } from "./domain/types.ts";

const BASE = `${import.meta.env.BASE_URL}donnees/`;

async function charger<T>(chemin: string): Promise<T> {
  const reponse = await fetch(BASE + chemin);
  if (!reponse.ok) throw new Error(`${chemin} : ${reponse.status}`);
  return (await reponse.json()) as T;
}

export interface DonneesReseau {
  lignes: Ligne[];
  arrets: Arret[];
  calendrier: Calendrier;
  version: VersionDonnees;
}

export async function chargerReseau(): Promise<DonneesReseau> {
  const [lignes, arrets, calendrier, version] = await Promise.all([
    charger<Ligne[]>("lignes.json"),
    charger<Arret[]>("arrets.json"),
    charger<Calendrier>("calendrier.json"),
    charger<VersionDonnees>("version.json"),
  ]);
  return { lignes, arrets, calendrier, version };
}

export const urlTraces = `${BASE}traces.geojson`;
export const urlAVerifier = `${BASE}a-verifier.geojson`;

export function chargerPassages(arret: Arret): Promise<PassagesArret> {
  return charger<PassagesArret>(`passages/${arret.fichier}.json`);
}
