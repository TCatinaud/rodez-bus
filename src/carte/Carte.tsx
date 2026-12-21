import type { FeatureCollection } from "geojson";
import { GeolocateControl, MapLibreMap, NavigationControl, Popup, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import urlWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef } from "react";
import { urlAVerifier, urlTraces } from "../donnees";
import type { Arret } from "../domain/types";

// Fond de carte OpenFreeMap (OSM, sans clé ni quota) pour démarrer.
// À remplacer par un PMTiles Protomaps de la zone de Rodez hébergé sur OVH.
const STYLE = "https://tiles.openfreemap.org/styles/positron";
// MapLibre 6 calcule l'adresse de son worker à l'exécution, ce que Vite ne voit pas : on la lui donne.
setWorkerUrl(urlWorker);

const RODEZ: [number, number] = [2.575, 44.3506];

/** Vue de contrôle des tracés : ajouter ?verifier à l'adresse de la page. */
const MODE_VERIFICATION = new URLSearchParams(location.search).has("verifier");

interface Props {
  arrets: Arret[];
  arretSelectionne: string | null;
  onSelection: (id: string | null) => void;
}

function enGeoJson(arrets: Arret[], selection: string | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: arrets.map((a) => ({
      type: "Feature",
      id: a.id,
      properties: { id: a.id, nom: a.nom, selection: a.id === selection },
      geometry: { type: "Point", coordinates: [a.lon, a.lat] },
    })),
  };
}

/** Tracés suspects en rouge ; un clic donne la clé à utiliser dans scripts/gtfs/corrections.json. */
function ajouterCoucheVerification(map: MapLibreMap) {
  map.addSource("a-verifier", { type: "geojson", data: urlAVerifier });
  map.addLayer({
    id: "a-verifier",
    type: "line",
    source: "a-verifier",
    layout: { "line-cap": "round" },
    paint: { "line-color": "#d00000", "line-width": 7, "line-opacity": 0.6, "line-dasharray": [1, 1.5] },
  });
  map.on("click", "a-verifier", (e) => {
    const p = e.features?.[0]?.properties;
    if (!p) return;
    const contenu = document.createElement("div");
    contenu.style.fontSize = "13px";
    for (const [libelle, valeur] of [
      ["", p.titre],
      ["Lignes : ", p.lignes],
      ["", p.raisons],
      ["Clé de correction : ", p.correction],
    ]) {
      const ligne = document.createElement("p");
      ligne.textContent = `${libelle}${valeur}`;
      contenu.append(ligne);
    }
    new Popup().setLngLat(e.lngLat).setDOMContent(contenu).addTo(map);
  });
}

export function Carte({ arrets, arretSelectionne, onSelection }: Props) {
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<MapLibreMap | null>(null);
  const rappel = useRef(onSelection);

  useEffect(() => {
    rappel.current = onSelection;
  }, [onSelection]);

  useEffect(() => {
    const map = new MapLibreMap({
      container: conteneur.current!,
      style: STYLE,
      center: RODEZ,
      zoom: 13.5,
      attributionControl: { compact: true },
    });
    carte.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
    map.addControl(new GeolocateControl({ trackUserLocation: false }), "bottom-right");

    map.on("load", () => {
      map.addSource("traces", { type: "geojson", data: urlTraces });
      map.addLayer({
        id: "traces",
        type: "line",
        source: "traces",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "couleur"], "line-width": 4, "line-opacity": 0.85 },
      });
      if (MODE_VERIFICATION) ajouterCoucheVerification(map);
      map.addSource("arrets", { type: "geojson", data: enGeoJson(arrets, null) });
      map.addLayer({
        id: "arrets",
        type: "circle",
        source: "arrets",
        paint: {
          "circle-radius": ["case", ["get", "selection"], 9, 6],
          "circle-color": "#ffffff",
          "circle-stroke-color": "#a8432c",
          "circle-stroke-width": ["case", ["get", "selection"], 4, 2],
        },
      });
      map.addLayer({
        id: "arrets-noms",
        type: "symbol",
        source: "arrets",
        minzoom: 14.5,
        layout: { "text-field": ["get", "nom"], "text-size": 12, "text-offset": [0, 1.2], "text-anchor": "top" },
        paint: { "text-color": "#262626", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
      });
    });

    map.on("click", "arrets", (e) => rappel.current(String(e.features?.[0]?.properties.id)));
    map.on("mouseenter", "arrets", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "arrets", () => (map.getCanvas().style.cursor = ""));

    return () => map.remove();
    // La carte n'est créée qu'une fois ; les arrêts ne changent pas pendant la session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const source = carte.current?.getSource<GeoJSONSource>("arrets");
    source?.setData(enGeoJson(arrets, arretSelectionne));
  }, [arrets, arretSelectionne]);

  // Le CSS de MapLibre impose position: relative au conteneur : on le place dans un bloc absolu.
  return (
    <div className="absolute inset-0">
      <div ref={conteneur} className="h-full w-full" aria-label="Carte du réseau" />
    </div>
  );
}
