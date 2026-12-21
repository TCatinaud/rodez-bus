import { describe, expect, it } from "vitest";
import { dateCouverte, prochainsPassages } from "./passages.ts";
import { formaterHeure, lireHeureGtfs, momentParis } from "./temps.ts";
import type { Calendrier, Depart } from "./types.ts";

const calendrier: Calendrier = {
  debut: "20261221",
  fin: "20270103",
  services: {
    "20261221": ["SEM"],
    "20261222": ["SEM"],
  },
};

const depart = (h: string, s = "SEM"): Depart => ({ l: "A", d: "Gare", s, h: lireHeureGtfs(h), p: 1 });

describe("prochainsPassages", () => {
  it("garde les départs à venir du jour, triés", () => {
    const departs = [depart("09:00:00"), depart("08:05:00"), depart("08:20:00")];
    const res = prochainsPassages(departs, calendrier, { date: "20261221", secondes: lireHeureGtfs("08:11:00") });
    expect(res.map((p) => formaterHeure(p.depart.h))).toEqual(["08:20", "09:00"]);
    expect(res[0].dans).toBe(9 * 60);
  });

  it("ignore les services qui ne roulent pas ce jour-là", () => {
    const res = prochainsPassages([depart("09:00:00", "DIM")], calendrier, { date: "20261221", secondes: 0 });
    expect(res).toEqual([]);
  });

  it("inclut les courses de la veille après minuit", () => {
    const res = prochainsPassages([depart("24:30:00")], calendrier, { date: "20261222", secondes: lireHeureGtfs("00:10:00") });
    // La même course roule aussi la nuit suivante : elle arrive en second, 24 h plus tard.
    expect(res.map((p) => p.dans)).toEqual([20 * 60, 24 * 3600 + 20 * 60]);
    expect(formaterHeure(res[0].depart.h)).toBe("00:30");
  });
});

describe("temps", () => {
  it("donne l'heure de Paris, en hiver comme en été", () => {
    expect(momentParis(new Date("2026-12-21T07:11:00Z"))).toEqual({ date: "20261221", secondes: lireHeureGtfs("08:11:00") });
    expect(momentParis(new Date("2027-07-01T22:30:00Z"))).toEqual({ date: "20270702", secondes: lireHeureGtfs("00:30:00") });
  });

  it("sait si une date est couverte", () => {
    expect(dateCouverte(calendrier, "20270103")).toBe(true);
    expect(dateCouverte(calendrier, "20270104")).toBe(false);
  });
});
