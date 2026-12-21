// Télécharge le GTFS de Rodez publié sur transport.data.gouv.fr.
// Jeu de données : « Réseau urbain et scolaire Agglobus » (Rodez Agglomération).
// https://transport.data.gouv.fr/datasets/transport-du-reseau-urbain-agglobus-et-de-transports-scolaires-gtfs
// L'id est fixé : plusieurs réseaux en France s'appellent Agglobus (Bourges, Grasse…).

const JEU_DE_DONNEES = "61c065936154db12e7e1359d";
const API = `https://transport.data.gouv.fr/api/datasets/${JEU_DE_DONNEES}`;

interface Ressource {
  id: number;
  format: string;
  title?: string;
  is_available?: boolean;
  updated?: string;
}

interface JeuDeDonnees {
  title: string;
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
  const jeu = (await reponse.json()) as JeuDeDonnees;
  // S'il y a plusieurs GTFS (par exemple la tranche suivante publiée en avance), on prend le plus récent.
  const gtfs = jeu.resources
    .filter((r) => r.format === "GTFS" && r.is_available !== false)
    .sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? ""))[0];
  if (!gtfs) throw new Error(`Pas de ressource GTFS disponible dans « ${jeu.title} »`);
  console.log(`${jeu.title} : ${gtfs.title ?? gtfs.id} (mis à jour le ${gtfs.updated?.slice(0, 10)})`);
  return `https://transport.data.gouv.fr/resources/${gtfs.id}/download`;
}
