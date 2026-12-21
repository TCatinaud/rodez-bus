# Rodez bus

Web app **non officielle** des horaires de bus de Rodez : carte du réseau et prochains passages.
Les horaires sont théoriques et viennent du GTFS publié sur [transport.data.gouv.fr](https://transport.data.gouv.fr) (Licence Ouverte 2.0).

## Stack

- Vite 8, React 19, TypeScript, Tailwind CSS v4
- MapLibre GL pour la carte. Fond de carte provisoire : [OpenFreeMap](https://openfreemap.org) (données OpenStreetMap)
- Script Node `scripts/gtfs/` : GTFS → JSON statiques dans `public/donnees/`
- Pas de backend : le site est statique, hébergé sur un mutualisé OVH (`public/.htaccess`)
- Vitest pour la logique métier

## Prérequis

- Node 24 ou plus récent (il exécute directement les scripts TypeScript)
- pnpm 12 (`corepack enable` suffit)

## Lancer le projet

```bash
pnpm install
pnpm donnees        # télécharge le GTFS de Rodez et génère public/donnees/
pnpm dev            # http://localhost:5173
```

Sans réseau, ou pour tester sur un petit jeu fictif : `pnpm donnees:demo` (4 arrêts, 2 lignes).
Avec une archive déjà téléchargée : `pnpm donnees --zip chemin/vers/gtfs.zip`.
Pour forcer l'URL du GTFS : `GTFS_URL=https://… pnpm donnees`.

Cliquez sur un arrêt de la carte pour voir ses prochains passages.

## Tracés des lignes

Le `shapes.txt` publié pour Rodez relie les arrêts en ligne droite. `pnpm traces` calcule l'itinéraire routier entre chaque paire d'arrêts consécutifs (réseau OpenStreetMap via l'API Overpass, plus court chemin respectant les sens uniques) et l'enregistre dans `scripts/gtfs/segments.json`, qui est versionné. `pnpm donnees` s'en sert ensuite sans réseau supplémentaire et signale les tronçons restés en ligne droite.

À relancer quand une nouvelle version du GTFS ajoute des arrêts ou des itinéraires (`pnpm traces --tout` recalcule tout), puis committer `segments.json`. Le workflow GitHub « Tracés » le fait aussi (Actions > Tracés > Run workflow), et se relance tout seul quand `corrections.json` change.

Pour chaque arrêt, le calcul essaie les voies proches (une route principale l'emporte sur une voie de résidence un peu plus proche) et garde le trajet le plus court.

### Trouver les erreurs

`pnpm traces` liste les tronçons suspects dans `scripts/gtfs/a-verifier.json` : détour important, boucle ou demi-tour, passage par une voie de desserte, ou tracé laissé en ligne droite. Après `pnpm donnees`, ouvrez http://localhost:5173/?verifier : ils apparaissent en rouge pointillé, et un clic donne la clé de correction (`id arrêt départ>id arrêt arrivée`).

### Corriger

Dans `scripts/gtfs/corrections.json` :

```json
{
  "voiesExclues": [123456789],
  "troncons": {
    "221>92": { "via": [[2.56845, 44.37365]], "note": "pas de boucle dans la résidence" },
    "68>221": { "ligneDroite": true }
  }
}
```

- `voiesExclues` : identifiants de voies OpenStreetMap interdites aux bus (sur openstreetmap.org, clic droit > « Interroger les objets »). Corriger OSM lui-même (par exemple `access=private` sur une voie de résidence) profite aussi aux autres utilisateurs.
- `troncons` : pour un tronçon, des points de passage `via` ([longitude, latitude], dans l'ordre) ou `ligneDroite`. Un tronçon corrigé n'apparaît plus dans la liste à vérifier.

## Vérifier et construire

```bash
pnpm lint
pnpm test           # mode watch ; pnpm vitest run pour un seul passage
pnpm build          # résultat dans dist/
pnpm preview        # sert dist/ sur http://localhost:4173
```

## Organisation du code

```
scripts/gtfs/   téléchargement, lecture (zip, CSV), conversion du GTFS, calcul des tracés ; mini GTFS de test dans fixtures/
src/domain/     types des JSON, heures GTFS (fuseau Europe/Paris, heures > 24 h), prochains passages
src/carte/      carte MapLibre : tracés et arrêts
src/ecrans/     fiche arrêt
src/ui/         composants partagés
public/         fichiers copiés tels quels dans dist/ (.htaccess) ; public/donnees/ est généré, pas versionné
```

## Données générées

| Fichier | Contenu |
|---|---|
| `lignes.json` | id, nom, couleurs GTFS, type (urbain, TAD) |
| `arrets.json` | id, nom, position, accessibilité PMR, lignes desservies |
| `traces.geojson` | un tracé par ligne et par direction |
| `passages/<arrêt>.json` | départs de l'arrêt, triés par heure |
| `calendrier.json` | services actifs pour chaque date couverte |
| `version.json` | empreinte du GTFS source, dates de validité, date de génération |

## Mentions

Application non officielle, sans lien avec Rodez Agglomération ni l'exploitant du réseau.
Données : Rodez Agglomération via transport.data.gouv.fr, Licence Ouverte 2.0. Fond de carte © OpenStreetMap, OpenFreeMap.
