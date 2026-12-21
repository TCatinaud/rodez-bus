// Vacances scolaires de l'académie de Toulouse (zone C), depuis l'open data de l'Éducation nationale.
// https://data.education.gouv.fr/explore/dataset/fr-en-calendrier-scolaire/

import { decalerDate, momentParis } from "../../src/domain/temps.ts";

const API = "https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records";
const ACADEMIE = "Toulouse";

export interface Periode {
  nom: string;
  /** Premier jour sans classe, AAAAMMJJ. */
  debut: string;
  /** Dernier jour sans classe, AAAAMMJJ. */
  fin: string;
}

interface Enregistrement {
  description: string;
  population: string;
  start_date: string;
  end_date: string;
}

export async function telechargerVacances(): Promise<Periode[]> {
  const params = new URLSearchParams({
    where: `location="${ACADEMIE}"`,
    order_by: "start_date",
    limit: "100",
  });
  const reponse = await fetch(`${API}?${params}`);
  if (!reponse.ok) throw new Error(`Calendrier scolaire indisponible (${reponse.status})`);
  const { results } = (await reponse.json()) as { results: Enregistrement[] };
  return enPeriodes(results);
}

/**
 * Le jeu de données donne le début des vacances (veille au soir, minuit heure de Paris)
 * et le jour de la reprise : on garde les jours sans classe, reprise exclue.
 */
export function enPeriodes(enregistrements: Enregistrement[]): Periode[] {
  const vues = new Set<string>();
  const periodes: Periode[] = [];
  for (const e of enregistrements) {
    if (e.population === "Enseignants") continue;
    const debut = momentParis(new Date(e.start_date)).date;
    const fin = decalerDate(momentParis(new Date(e.end_date)).date, -1);
    const cle = `${debut}-${fin}`;
    if (fin < debut || vues.has(cle)) continue;
    vues.add(cle);
    periodes.push({ nom: e.description, debut, fin });
  }
  return periodes.sort((a, b) => a.debut.localeCompare(b.debut));
}

export function enVacances(date: string, periodes: Periode[]): boolean {
  return periodes.some((p) => date >= p.debut && date <= p.fin);
}
