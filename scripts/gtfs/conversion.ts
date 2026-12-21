// Conversion des tables GTFS en fichiers JSON pour l'app. Fonctions pures, sans accès disque.

import type {
  Arret,
  Calendrier,
  Depart,
  Ligne,
  PassagesArret,
  Pmr,
  TypeLigne,
  VersionDonnees,
} from "../../src/domain/types.ts";
import { decalerDate, jourSemaine, lireHeureGtfs } from "../../src/domain/temps.ts";
import type { Ligne as LigneCsv } from "./csv.ts";
import type { TablesGtfs } from "./lecture.ts";
import { suivreLesRoutes, type Segments } from "./segments.ts";
import { enVacances, type Periode } from "./vacances.ts";

export interface Trace {
  type: "Feature";
  properties: { ligne: string; couleur: string; direction: string };
  geometry: { type: "LineString"; coordinates: [number, number][] };
}

export interface DonneesConverties {
  lignes: Ligne[];
  arrets: Arret[];
  traces: { type: "FeatureCollection"; features: Trace[] };
  /** Tronçons entre arrêts restés en ligne droite, faute d'itinéraire routier dans segments.json. */
  troncons: { total: number; manquants: number };
  passages: PassagesArret[];
  calendrier: Calendrier;
  version: VersionDonnees;
}

export interface Options {
  /** Itinéraires routiers entre arrêts (segments.json). */
  segments?: Segments;
  /** Vacances scolaires : les courses scolaires n'y roulent pas. */
  vacances?: Periode[];
  /** Noms courts des lignes scolaires. */
  lignesScolaires?: string[];
}

/** Suffixe ajouté au service des courses scolaires, absent du calendrier pendant les vacances. */
export const SUFFIXE_SCOLAIRE = "|scolaire";

export interface Origine {
  empreinte: string;
  source: string;
  genereLe: Date;
}

const JOURS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export function convertir(tables: TablesGtfs, origine: Origine, options: Options = {}): DonneesConverties {
  const { segments = new Map(), vacances = [], lignesScolaires = [] } = options;
  const table = (nom: string, obligatoire = true): LigneCsv[] => {
    const t = tables.get(nom);
    if (!t && obligatoire) throw new Error(`Fichier GTFS manquant : ${nom}.txt`);
    return t ?? [];
  };

  const routes = table("routes");
  const trips = table("trips");
  const stops = table("stops");
  const stopTimes = table("stop_times");

  const courses = new Map(trips.map((t) => [t.trip_id, t]));
  const nomsArrets = new Map(stops.map((s) => [s.stop_id, s.stop_name]));

  // Arrêts de chaque course, dans l'ordre.
  const arretsParCourse = new Map<string, LigneCsv[]>();
  for (const st of stopTimes) {
    const liste = arretsParCourse.get(st.trip_id) ?? [];
    liste.push(st);
    arretsParCourse.set(st.trip_id, liste);
  }
  for (const liste of arretsParCourse.values()) {
    liste.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  }

  const lignes: Ligne[] = routes.map((r) => ({
    id: r.route_id,
    nomCourt: r.route_short_name || r.route_long_name,
    nomLong: r.route_long_name,
    couleur: `#${r.route_color || "555555"}`,
    couleurTexte: `#${r.route_text_color || "FFFFFF"}`,
    type: lignesScolaires.includes(r.route_short_name) ? "scolaire" : typeDeLigne(r),
  }));
  const scolaires = new Set(lignes.filter((l) => l.type === "scolaire").map((l) => l.id));
  const servicesScolaires = new Set<string>();
  const couleurs = new Map(lignes.map((l) => [l.id, l.couleur]));

  // Départs et lignes par arrêt. Un terminus n'a pas de départ mais reste sur la carte.
  const departsParArret = new Map<string, Depart[]>();
  const lignesParArret = new Map<string, Set<string>>();
  for (const [tripId, liste] of arretsParCourse) {
    const course = courses.get(tripId);
    if (!course) continue;
    for (const st of liste) {
      const set = lignesParArret.get(st.stop_id) ?? new Set();
      set.add(course.route_id);
      lignesParArret.set(st.stop_id, set);
    }
    if (scolaires.has(course.route_id)) servicesScolaires.add(course.service_id);
    const destination = course.trip_headsign || nomsArrets.get(liste.at(-1)!.stop_id) || "";
    liste.forEach((st, i) => {
      // On ne monte ni au terminus, ni à un arrêt où la montée est interdite.
      if (i === liste.length - 1 || st.pickup_type === "1") return;
      const heure = st.departure_time || st.arrival_time;
      if (!heure) return; // horaire interpolé : pas affiché en V1
      const depart: Depart = {
        l: course.route_id,
        d: destination,
        s: scolaires.has(course.route_id) ? course.service_id + SUFFIXE_SCOLAIRE : course.service_id,
        h: lireHeureGtfs(heure),
        p: pmr(course.wheelchair_accessible),
      };
      if (st.pickup_type === "2") depart.r = true;
      const departs = departsParArret.get(st.stop_id) ?? [];
      departs.push(depart);
      departsParArret.set(st.stop_id, departs);
    });
  }

  const arrets: Arret[] = stops
    .filter((s) => (s.location_type || "0") === "0" && lignesParArret.has(s.stop_id))
    .map((s) => ({
      id: s.stop_id,
      nom: s.stop_name,
      lat: arrondir(Number(s.stop_lat)),
      lon: arrondir(Number(s.stop_lon)),
      pmr: pmr(s.wheelchair_boarding),
      lignes: [...lignesParArret.get(s.stop_id)!].sort(),
      fichier: nomDeFichier(s.stop_id),
    }));

  const passages: PassagesArret[] = arrets.map((a) => ({
    arret: a.id,
    departs: (departsParArret.get(a.id) ?? []).sort((x, y) => x.h - y.h),
  }));

  const traces = construireTraces(table("shapes", false), trips, arretsParCourse, stops, couleurs);
  let manquants = 0;
  let total = 0;
  for (const trace of traces) {
    total += trace.geometry.coordinates.length - 1;
    const resultat = suivreLesRoutes(trace.geometry.coordinates, segments);
    trace.geometry.coordinates = resultat.points;
    manquants += resultat.manquants;
  }

  const calendrier = construireCalendrier(table("calendar", false), table("calendar_dates", false));
  for (const [date, services] of Object.entries(calendrier.services)) {
    if (enVacances(date, vacances)) continue;
    const enPlus = services.filter((s) => servicesScolaires.has(s)).map((s) => s + SUFFIXE_SCOLAIRE);
    calendrier.services[date] = [...services, ...enPlus].sort();
  }

  return {
    lignes,
    arrets,
    traces: { type: "FeatureCollection", features: traces },
    troncons: { total, manquants },
    passages,
    calendrier,
    version: {
      empreinte: origine.empreinte,
      genereLe: origine.genereLe.toISOString(),
      debut: calendrier.debut,
      fin: calendrier.fin,
      source: origine.source,
    },
  };
}

/** Heuristique à vérifier sur le vrai GTFS de Rodez. */
export function typeDeLigne(route: LigneCsv): TypeLigne {
  const texte = `${route.route_short_name} ${route.route_long_name} ${route.route_desc ?? ""}`;
  if (/scolaire/i.test(texte)) return "scolaire";
  if (/\b(TAD|à la demande|sur réservation)\b/i.test(texte)) return "tad";
  return "urbain";
}

function construireCalendrier(calendar: LigneCsv[], exceptions: LigneCsv[]): Calendrier {
  const services = new Map<string, Set<string>>();
  const ajouter = (date: string, service: string) => {
    const set = services.get(date) ?? new Set();
    set.add(service);
    services.set(date, set);
  };

  for (const c of calendar) {
    for (let date = c.start_date; date <= c.end_date; date = decalerDate(date, 1)) {
      if (c[JOURS[jourSemaine(date)]] === "1") ajouter(date, c.service_id);
    }
  }
  for (const e of exceptions) {
    if (e.exception_type === "1") ajouter(e.date, e.service_id);
    if (e.exception_type === "2") services.get(e.date)?.delete(e.service_id);
  }

  const dates = [...new Set([...calendar.flatMap((c) => [c.start_date, c.end_date]), ...exceptions.map((e) => e.date)])].sort();
  if (dates.length === 0) throw new Error("Le GTFS n'a ni calendar.txt ni calendar_dates.txt");

  const resultat: Record<string, string[]> = {};
  for (const date of [...services.keys()].sort()) {
    const liste = [...services.get(date)!].sort();
    if (liste.length > 0) resultat[date] = liste;
  }
  return { debut: dates[0], fin: dates.at(-1)!, services: resultat };
}

function construireTraces(
  shapes: LigneCsv[],
  trips: LigneCsv[],
  arretsParCourse: Map<string, LigneCsv[]>,
  stops: LigneCsv[],
  couleurs: Map<string, string>,
): Trace[] {
  const points = new Map<string, LigneCsv[]>();
  for (const p of shapes) {
    const liste = points.get(p.shape_id) ?? [];
    liste.push(p);
    points.set(p.shape_id, liste);
  }
  const positions = new Map(stops.map((s) => [s.stop_id, [arrondir(Number(s.stop_lon)), arrondir(Number(s.stop_lat))] as [number, number]]));

  // Une seule géométrie par ligne et direction : la plus longue.
  const meilleures = new Map<string, Trace>();
  for (const trip of trips) {
    const cle = `${trip.route_id}|${trip.direction_id || "0"}`;
    let coordonnees: [number, number][];
    if (trip.shape_id && points.has(trip.shape_id)) {
      coordonnees = points
        .get(trip.shape_id)!
        .sort((a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence))
        .map((p) => [arrondir(Number(p.shape_pt_lon)), arrondir(Number(p.shape_pt_lat))]);
    } else {
      // Pas de tracé dans le GTFS : on relie les arrêts.
      coordonnees = (arretsParCourse.get(trip.trip_id) ?? []).flatMap((st) => {
        const pos = positions.get(st.stop_id);
        return pos ? [pos] : [];
      });
    }
    if (coordonnees.length < 2) continue;
    const actuelle = meilleures.get(cle);
    if (!actuelle || actuelle.geometry.coordinates.length < coordonnees.length) {
      meilleures.set(cle, {
        type: "Feature",
        properties: { ligne: trip.route_id, couleur: couleurs.get(trip.route_id) ?? "#555555", direction: trip.direction_id || "0" },
        geometry: { type: "LineString", coordinates: coordonnees },
      });
    }
  }
  return [...meilleures.values()];
}

function pmr(valeur: string | undefined): Pmr {
  return valeur === "1" ? 1 : valeur === "2" ? 2 : 0;
}

/** 5 décimales ≈ 1 m : assez précis et bien plus léger. */
function arrondir(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

export function nomDeFichier(stopId: string): string {
  return stopId.replace(/[^A-Za-z0-9_-]/g, "_");
}
