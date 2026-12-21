// Courses scolaires : le GTFS de Rodez ne les distingue pas des autres (même service les jours de classe
// et pendant les petites vacances). On les désigne ici, pour les masquer pendant les vacances scolaires.

/** Lignes entièrement scolaires, par nom court (route_short_name). */
export const LIGNES_SCOLAIRES: string[] = [];
