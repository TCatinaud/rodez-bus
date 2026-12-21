// Format des fichiers JSON produits par scripts/gtfs et lus par l'app (public/donnees/).
// Le script et l'app importent tous les deux ce fichier : changer un type ici change les deux côtés.

export type TypeLigne = "urbain" | "scolaire" | "tad";

/** lignes.json */
export interface Ligne {
  id: string;
  nomCourt: string;
  nomLong: string;
  /** Couleur GTFS, avec le # (ex. « #A8432C »). */
  couleur: string;
  couleurTexte: string;
  type: TypeLigne;
}

/** Accessibilité PMR, telle que le GTFS la décrit (0 = inconnu, 1 = oui, 2 = non). */
export type Pmr = 0 | 1 | 2;

/** arrets.json */
export interface Arret {
  id: string;
  nom: string;
  lat: number;
  lon: number;
  pmr: Pmr;
  /** Ids des lignes qui desservent l'arrêt. */
  lignes: string[];
  /** Nom du fichier passages/<fichier>.json (l'id GTFS peut contenir des caractères interdits). */
  fichier: string;
}

/** Un départ dans passages/<fichier>.json. Clés courtes : ce sont les fichiers les plus nombreux. */
export interface Depart {
  /** id de ligne */
  l: string;
  /** destination affichée (trip_headsign) */
  d: string;
  /** service_id du calendrier */
  s: string;
  /** heure de départ en secondes depuis minuit du jour de service ; peut dépasser 24 h */
  h: number;
  /** course accessible PMR */
  p: Pmr;
  /** course sur réservation (pickup_type = 2) */
  r?: true;
}

export interface PassagesArret {
  arret: string;
  departs: Depart[];
}

/** calendrier.json : services actifs pour chaque date couverte, au format AAAAMMJJ. */
export interface Calendrier {
  debut: string;
  fin: string;
  services: Record<string, string[]>;
}

/** version.json : ce qui a servi à produire les données. */
export interface VersionDonnees {
  /** SHA-256 du fichier GTFS source. */
  empreinte: string;
  /** Date ISO de génération. */
  genereLe: string;
  debut: string;
  fin: string;
  source: string;
}
