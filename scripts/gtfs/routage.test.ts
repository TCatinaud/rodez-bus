import { describe, expect, it } from "vitest";
import { Graphe, longueur, sensDeCirculation, type ElementOsm } from "./routage.ts";
import { simplifier, suivreLesRoutes } from "./segments.ts";

// Un carré de 4 rues autour d'un pâté de maisons ; la rue du haut est à sens unique vers l'est.
//   3 ──→── 2
//   │       │
//   0 ───── 1
const noeud = (id: number, lon: number, lat: number): ElementOsm => ({ type: "node", id, lon, lat });
const osm: ElementOsm[] = [
  noeud(0, 2.57, 44.35),
  noeud(1, 2.572, 44.35),
  noeud(2, 2.572, 44.352),
  noeud(3, 2.57, 44.352),
  { type: "way", id: 10, nodes: [0, 1], tags: { highway: "residential" } },
  { type: "way", id: 11, nodes: [1, 2], tags: { highway: "residential" } },
  { type: "way", id: 12, nodes: [3, 2], tags: { highway: "residential", oneway: "yes" } },
  { type: "way", id: 13, nodes: [0, 3], tags: { highway: "residential" } },
];

describe("Graphe", () => {
  it("contourne une rue à sens unique prise à contresens", () => {
    const g = Graphe.depuisOsm(osm);
    // D'un arrêt sur la rue du haut, côté est, vers un arrêt côté ouest : interdit tout droit.
    const depart = g.accrocher([2.5715, 44.35201])!;
    const arrivee = g.accrocher([2.5705, 44.35201])!;
    const chemin = g.chemin(depart.noeud, arrivee.noeud)!;
    expect(chemin).toContainEqual([2.572, 44.35]);
    expect(longueur(chemin)).toBeGreaterThan(400);
  });

  it("va tout droit dans le sens autorisé", () => {
    const g = Graphe.depuisOsm(osm);
    const depart = g.accrocher([2.5705, 44.35201])!;
    const arrivee = g.accrocher([2.5715, 44.35201])!;
    expect(longueur(g.chemin(depart.noeud, arrivee.noeud)!)).toBeLessThan(120);
  });

  it("n'accroche pas un point loin de toute route", () => {
    expect(Graphe.depuisOsm(osm).accrocher([2.6, 44.4])).toBeNull();
  });
});

describe("sensDeCirculation", () => {
  it("lit oneway, les ronds-points et les exceptions bus", () => {
    expect(sensDeCirculation({ oneway: "yes" })).toBe("direct");
    expect(sensDeCirculation({ oneway: "-1" })).toBe("inverse");
    expect(sensDeCirculation({ junction: "roundabout" })).toBe("direct");
    expect(sensDeCirculation({ oneway: "yes", "oneway:bus": "no" })).toBe("double");
    expect(sensDeCirculation({})).toBe("double");
  });
});

describe("segments", () => {
  it("remplace les tronçons connus et compte les autres", () => {
    const route: [number, number][] = [[0, 0], [0, 1], [1, 1]];
    const res = suivreLesRoutes([[0, 0], [1, 1], [2, 2]], new Map([["0,0>1,1", route]]));
    expect(res.points).toEqual([[0, 0], [0, 1], [1, 1], [2, 2]]);
    expect(res.manquants).toBe(1);
  });

  it("simplifie les points alignés", () => {
    expect(simplifier([[2.57, 44.35], [2.571, 44.35], [2.572, 44.35]])).toEqual([[2.57, 44.35], [2.572, 44.35]]);
  });
});
