// Trouve et télécharge le GTFS de Rodez publié sur transport.data.gouv.fr.
// Documentation de l'API : https://transport.data.gouv.fr/swaggerui

const API = "https://transport.data.gouv.fr/api/datasets";

/** Mots qui identifient le jeu de données dans la liste de l'API. */
const RECHERCHE = /rodez/i;

interface Ressource {
  format: string;
  title?: string;
  url: string;
  original_url?: string;
  is_available?: boolean;
  updated?: string;
}

interface JeuDeDonnees {
  id: string;
  slug: string;
  title: string;
  type: string;
  resources: Ressource[];
}

export interface GtfsTelecharge {
  octets: Uint8Array;
  source: string;
}

export async function telechargerGtfs(): Promise<GtfsTelecharge> {
  const url = process.env.GTFS_URL ?? (await trouverUrlGtfs());
  console.log(`Téléchargement de ${url}`);
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(`Téléchargement impossible (${reponse.status}) : ${url}`);
  return { octets: new Uint8Array(await reponse.arrayBuffer()), source: url };
}

async function trouverUrlGtfs(): Promise<string> {
  const reponse = await fetch(API);
  if (!reponse.ok) throw new Error(`API transport.data.gouv.fr indisponible (${reponse.status})`);
  const jeux = (await reponse.json()) as JeuDeDonnees[];

  const candidats = jeux.filter(
    (j) => j.type === "public-transit" && RECHERCHE.test(`${j.title} ${j.slug}`),
  );
  if (candidats.length === 0) {
    throw new Error("Aucun jeu de données de transport en commun trouvé pour Rodez. Indiquez l'URL avec GTFS_URL=…");
  }
  if (candidats.length > 1) {
    console.warn(`Plusieurs jeux trouvés, on prend le premier : ${candidats.map((j) => j.slug).join(", ")}`);
  }
  const jeu = candidats[0];
  const gtfs = jeu.resources
    .filter((r) => r.format === "GTFS" && r.is_available !== false)
    .sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? ""))[0];
  if (!gtfs) throw new Error(`Pas de ressource GTFS disponible dans « ${jeu.title} »`);
  console.log(`Jeu de données : ${jeu.title} (${jeu.slug})`);
  return gtfs.url;
}
