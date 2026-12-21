import { describe, expect, it } from "vitest";
import { enPeriodes, enVacances } from "./vacances.ts";

describe("enPeriodes", () => {
  it("convertit les dates du jeu de données en jours sans classe, heure de Paris", () => {
    const periodes = enPeriodes([
      { description: "Vacances de Noël", population: "-", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00" },
      { description: "Vacances de Noël", population: "Enseignants", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00" },
      { description: "Vacances d'Été", population: "Élèves", start_date: "2027-07-02T22:00:00+00:00", end_date: "2027-08-31T22:00:00+00:00" },
    ]);
    expect(periodes).toEqual([
      { nom: "Vacances de Noël", debut: "20261219", fin: "20270103" },
      { nom: "Vacances d'Été", debut: "20270703", fin: "20270831" },
    ]);
    expect(enVacances("20261221", periodes)).toBe(true);
    expect(enVacances("20270104", periodes)).toBe(false);
  });
});
