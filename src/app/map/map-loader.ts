import { InjectionToken } from '@angular/core';

/** Module MapLibre GL JS, chargé à la demande (décision 0007). */
export type MapLibreModule = typeof import('maplibre-gl');

/**
 * Charge MapLibre seulement quand une carte s'affiche : la bibliothèque (~1 Mo) reste hors du
 * bundle initial. Les tests remplacent ce jeton par une fausse carte (jsdom n'a pas WebGL).
 */
export const MAPLIBRE_LOADER = new InjectionToken<() => Promise<MapLibreModule>>(
  'MAPLIBRE_LOADER',
  { providedIn: 'root', factory: () => loadMapLibre },
);

/** Fond de carte : le même style CARTO Positron que l'application mobile (décision 0007). */
export const MAP_STYLE_URL = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

/** Vue par défaut, avant tout calcul : Nantes, ville de l'extrait OSM du moteur. */
export const DEFAULT_CENTER: [number, number] = [-1.5536, 47.2184];
export const DEFAULT_ZOOM = 12;

let loading: Promise<MapLibreModule> | null = null;

function loadMapLibre(): Promise<MapLibreModule> {
  loading ??= import('maplibre-gl').then((maplibre) => {
    // Le worker et la feuille de style sont copiés tels quels par angular.json (assets) : le
    // worker n'est pas résolu par le bundler, et la feuille de style ne pèse pas sur le
    // chargement initial de l'application.
    maplibre.setWorkerUrl(assetUrl('maplibre-gl-worker.mjs'));
    addStylesheet(assetUrl('maplibre-gl.css'));
    return maplibre;
  });
  loading.catch(() => (loading = null));
  return loading;
}

function assetUrl(file: string): string {
  return new URL(`maplibre/${file}`, document.baseURI).href;
}

function addStylesheet(href: string): void {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}
