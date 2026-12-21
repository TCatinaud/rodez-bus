// Dates et heures GTFS. Tout est calculé dans le fuseau Europe/Paris, quel que soit celui du navigateur.

const FUSEAU = "Europe/Paris";

const formatParis = new Intl.DateTimeFormat("fr-FR", {
  timeZone: FUSEAU,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export interface MomentParis {
  /** Date au format GTFS AAAAMMJJ. */
  date: string;
  /** Secondes écoulées depuis minuit, heure de Paris. */
  secondes: number;
}

export function momentParis(instant: Date): MomentParis {
  const morceaux = Object.fromEntries(
    formatParis.formatToParts(instant).map((p) => [p.type, p.value]),
  );
  return {
    date: `${morceaux.year}${morceaux.month}${morceaux.day}`,
    secondes:
      Number(morceaux.hour) * 3600 + Number(morceaux.minute) * 60 + Number(morceaux.second),
  };
}

/** « 25:10:00 » → 90600. Les heures GTFS dépassent 24 h pour les courses après minuit. */
export function lireHeureGtfs(texte: string): number {
  const [h, m, s] = texte.trim().split(":").map(Number);
  if ([h, m, s].some((n) => n === undefined || Number.isNaN(n))) {
    throw new Error(`Heure GTFS invalide : « ${texte} »`);
  }
  return h * 3600 + m * 60 + s;
}

/** 90600 → « 01:10 » (l'heure affichée revient sur 24 h). */
export function formaterHeure(secondes: number): string {
  const total = Math.floor(secondes / 60) % (24 * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Ajoute des jours à une date AAAAMMJJ (calcul en UTC pour éviter les changements d'heure). */
export function decalerDate(date: string, jours: number): string {
  const d = new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))),
  );
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10).replaceAll("-", "");
}

/** Jour de la semaine d'une date AAAAMMJJ, 0 = lundi … 6 = dimanche. */
export function jourSemaine(date: string): number {
  const d = new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))),
  );
  return (d.getUTCDay() + 6) % 7;
}
