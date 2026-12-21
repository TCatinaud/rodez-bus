import { describe, expect, it } from "vitest";
import { lireCsv } from "./csv.ts";
import { convertir, nomDeFichier } from "./conversion.ts";
import { lireDossier } from "./lecture.ts";

const tables = await lireDossier(new URL("./fixtures/mini", import.meta.url).pathname);
const donnees = convertir(tables, { empreinte: "test", source: "test", genereLe: new Date("2026-12-21T00:00:00Z") });

describe("lireCsv", () => {
  it("gère BOM, guillemets et CRLF", () => {
    expect(lireCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n')).toEqual([{ a: 'x, "y"', b: "2" }]);
  });
});

describe("convertir", () => {
  it("produit les lignes avec couleurs et type", () => {
    expect(donnees.lignes).toEqual([
      expect.objectContaining({ id: "A", couleur: "#A8432C", type: "urbain" }),
      expect.objectContaining({ id: "S1", type: "scolaire" }),
    ]);
  });

  it("liste les lignes de chaque arrêt", () => {
    expect(donnees.arrets.find((a) => a.id === "GARE")?.lignes).toEqual(["A", "S1"]);
    expect(donnees.arrets.find((a) => a.id === "FOCH")?.lignes).toEqual(["S1"]);
  });

  it("n'affiche pas de départ au terminus", () => {
    const bourran = donnees.passages.find((p) => p.arret === "BOURRAN")!;
    expect(bourran.departs.every((d) => d.d === "Gare SNCF")).toBe(true);
  });

  it("garde les heures après minuit et les réservations", () => {
    const gare = donnees.passages.find((p) => p.arret === "GARE")!;
    expect(gare.departs.at(-1)).toMatchObject({ h: 24 * 3600 + 20 * 60 });
    expect(gare.departs.find((d) => d.s === "SAM")?.r).toBe(true);
  });

  it("applique les exceptions du calendrier", () => {
    expect(donnees.calendrier.services["20261221"]).toEqual(["SEM"]);
    expect(donnees.calendrier.services["20261225"]).toBeUndefined();
    expect(donnees.calendrier.services["20270104"]).toEqual(["SCO", "SCO|scolaire", "SEM"]);
  });

  it("retire les courses scolaires pendant les vacances", () => {
    const avecVacances = convertir(tables, { empreinte: "test", source: "test", genereLe: new Date() }, {
      vacances: [{ nom: "Vacances d'Hiver", debut: "20270220", fin: "20270307" }],
    });
    expect(avecVacances.calendrier.services["20270222"]).toEqual(["SCO", "SEM"]);
    expect(avecVacances.calendrier.services["20270308"]).toEqual(["SCO", "SCO|scolaire", "SEM"]);
    const gare = avecVacances.passages.find((p) => p.arret === "GARE")!;
    expect(gare.departs.filter((d) => d.l === "S1").every((d) => d.s === "SCO|scolaire")).toBe(true);
  });

  it("classe en scolaire les lignes désignées", () => {
    const res = convertir(tables, { empreinte: "test", source: "test", genereLe: new Date() }, { lignesScolaires: ["A"] });
    expect(res.lignes.find((l) => l.id === "A")?.type).toBe("scolaire");
  });

  it("construit un tracé par ligne et direction, même sans shapes", () => {
    expect(donnees.traces.features.map((f) => `${f.properties.ligne}|${f.properties.direction}`).sort()).toEqual(["A|0", "A|1", "S1|0"]);
  });

  it("rend les ids d'arrêt sûrs pour un nom de fichier", () => {
    expect(nomDeFichier("StopPoint:OCE:87613")).toBe("StopPoint_OCE_87613");
  });
});
