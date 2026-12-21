import type { Calendrier, Depart } from "./types.ts";
import { decalerDate, type MomentParis } from "./temps.ts";

export interface Passage {
  depart: Depart;
  /** Secondes avant le départ, à partir du moment demandé. */
  dans: number;
}

/**
 * Prochains départs d'un arrêt à partir d'un moment donné.
 * Prend aussi les courses de la veille encore en cours (heures GTFS ≥ 24 h).
 */
export function prochainsPassages(
  departs: Depart[],
  calendrier: Calendrier,
  maintenant: MomentParis,
  limite = 10,
): Passage[] {
  const veille = decalerDate(maintenant.date, -1);
  const servicesDuJour = new Set(calendrier.services[maintenant.date] ?? []);
  const servicesDeLaVeille = new Set(calendrier.services[veille] ?? []);
  const resultats: Passage[] = [];

  for (const depart of departs) {
    if (servicesDuJour.has(depart.s) && depart.h >= maintenant.secondes) {
      resultats.push({ depart, dans: depart.h - maintenant.secondes });
    }
    const heureDepuisHier = depart.h - 24 * 3600;
    if (servicesDeLaVeille.has(depart.s) && heureDepuisHier >= maintenant.secondes) {
      resultats.push({ depart, dans: heureDepuisHier - maintenant.secondes });
    }
  }

  return resultats.sort((a, b) => a.dans - b.dans).slice(0, limite);
}

/** La date demandée est-elle couverte par les données ? */
export function dateCouverte(calendrier: Calendrier, date: string): boolean {
  return date >= calendrier.debut && date <= calendrier.fin;
}
