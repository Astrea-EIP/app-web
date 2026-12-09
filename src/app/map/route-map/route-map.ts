import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap, Marker } from 'maplibre-gl';

/** Données GeoJSON acceptées par une source MapLibre (types de `geojson`, non importés ici). */
type RouteData = Parameters<GeoJSONSource['setData']>[0];

/** Tracé GeoJSON minimal : une ligne, coordonnées [lng, lat]. */
export interface RouteFeature {
  readonly type: 'Feature';
  readonly properties: Record<string, never>;
  readonly geometry: { readonly type: 'LineString'; readonly coordinates: [number, number][] };
}

import { ItineraryPoint } from '../../itinerary/itinerary.service';
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  MAPLIBRE_LOADER,
  MAP_STYLE_URL,
  MapLibreModule,
} from '../map-loader';

const ROUTE_SOURCE = 'astrea-route';
const ROUTE_CASING = 'astrea-route-casing';
const ROUTE_LINE = 'astrea-route-line';
/** Marges du recadrage : place pour les repères en haut et pour les boutons en bas. */
const FIT_PADDING = { top: 64, right: 48, bottom: 112, left: 48 };
/** Sans fond de carte après ce délai (réseau coupé, style refusé), la carte est déclarée indisponible. */
export const MAP_LOAD_TIMEOUT_MS = 20_000;

type MapStatus = 'loading' | 'ready' | 'unavailable';

/** Emprise du trajet : [[ouest, sud], [est, nord]]. */
export function routeBounds(
  points: readonly ItineraryPoint[],
): [[number, number], [number, number]] {
  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

/** Tracé au format GeoJSON (MapLibre attend [lng, lat]). */
export function routeFeature(points: readonly ItineraryPoint[]): RouteFeature {
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: points.map((p): [number, number] => [p.lng, p.lat]),
    },
  };
}

/**
 * Carte de l'itinéraire (#13, décision 0007).
 *
 * - Affiche le tracé calculé, avec des repères « Départ » et « Arrivée » écrits en clair.
 * - Utilisable au clavier : la carte reçoit le focus (flèches pour se déplacer, + et − pour
 *   zoomer, fonctions natives de MapLibre) et des boutons à libellé visible zooment ou recadrent.
 * - L'alternative textuelle (`description`) est lue par les lecteurs d'écran avec la carte et
 *   reste affichée sous elle ; la carte n'est jamais la seule source d'information.
 * - Si MapLibre ne peut pas s'afficher (pas de WebGL, réseau), un message le dit et le reste de
 *   la page fonctionne.
 */
@Component({
  selector: 'app-route-map',
  templateUrl: './route-map.html',
  styleUrl: './route-map.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RouteMap {
  /** Points du trajet, du départ à l'arrivée. Vide : carte sans tracé, centrée sur Nantes. */
  readonly points = input<readonly ItineraryPoint[]>([]);
  /** Alternative textuelle du trajet, affichée sous la carte. */
  readonly description = input<string>('');

  private readonly loader = inject(MAPLIBRE_LOADER);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvasHost = viewChild.required<ElementRef<HTMLElement>>('canvas');

  protected readonly status = signal<MapStatus>('loading');
  protected readonly hasRoute = computed(() => this.points().length > 0);
  protected readonly caption = computed(
    () =>
      this.description() ||
      'Carte centrée sur Nantes. Aucun itinéraire affiché : lancez un calcul pour voir le trajet.',
  );

  private map: MapLibreMap | null = null;
  private maplibre: MapLibreModule | null = null;
  private markers: Marker[] = [];
  private styleLoaded = false;
  private destroyed = false;

  constructor() {
    afterNextRender(() => void this.createMap());
    effect(() => {
      const points = this.points();
      if (this.status() === 'ready') this.drawRoute(points);
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.map?.remove();
      this.map = null;
    });
  }

  protected zoomIn(): void {
    this.map?.zoomIn({ animate: !this.reducedMotion() });
  }

  protected zoomOut(): void {
    this.map?.zoomOut({ animate: !this.reducedMotion() });
  }

  /** Recadre sur le trajet entier, ou revient sur Nantes sans trajet. */
  protected recenter(): void {
    const points = this.points();
    if (!this.map) return;
    if (points.length > 0) {
      this.map.fitBounds(routeBounds(points) as LngLatBoundsLike, {
        padding: FIT_PADDING,
        animate: !this.reducedMotion(),
      });
    } else {
      this.map.jumpTo({ center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM });
    }
  }

  private async createMap(): Promise<void> {
    try {
      const maplibre = await this.loader();
      if (this.destroyed) return;
      this.maplibre = maplibre;
      const map = new maplibre.Map({
        container: this.canvasHost().nativeElement,
        style: MAP_STYLE_URL,
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        attributionControl: { compact: false },
        // Libellés des contrôles natifs (attribution, etc.) en français.
        locale: {
          'AttributionControl.ToggleAttribution': 'Afficher ou masquer les crédits',
          'Map.Title': 'Carte',
        },
      });
      this.map = map;
      // La carte est focalisable (clavier natif de MapLibre) : on lui donne un nom explicite.
      map
        .getCanvas()
        .setAttribute(
          'aria-label',
          'Carte de l’itinéraire. Flèches : se déplacer. Plus et moins : zoomer.',
        );
      const timeout = setTimeout(() => this.giveUp('délai dépassé'), MAP_LOAD_TIMEOUT_MS);
      map.on('error', (event) => {
        console.warn('[map] erreur MapLibre', event.error?.message);
        // Avant le chargement, une erreur (style ou worker) laisse la carte vide : on le dit.
        if (!this.styleLoaded) {
          clearTimeout(timeout);
          this.giveUp(event.error?.message ?? 'erreur');
        }
      });
      map.on('load', () => {
        clearTimeout(timeout);
        if (this.status() === 'unavailable') return;
        this.styleLoaded = true;
        this.status.set('ready');
        this.drawRoute(this.points());
      });
    } catch (error) {
      this.giveUp(String(error));
    }
  }

  private giveUp(reason: string): void {
    if (this.status() === 'ready') return;
    console.warn('[map] carte indisponible', reason);
    this.status.set('unavailable');
  }

  private drawRoute(points: readonly ItineraryPoint[]): void {
    const map = this.map;
    const maplibre = this.maplibre;
    if (!map || !maplibre || !this.styleLoaded) return;

    this.markers.forEach((marker) => marker.remove());
    this.markers = [];

    const source = map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined;
    const data = {
      type: 'FeatureCollection',
      features: points.length > 1 ? [routeFeature(points)] : [],
    } as RouteData;
    if (source) {
      source.setData(data);
    } else {
      map.addSource(ROUTE_SOURCE, { type: 'geojson', data });
      // Liseré clair sous le tracé : contraste avec le fond de carte, quelle que soit la rue.
      map.addLayer({
        id: ROUTE_CASING,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': this.token('--color-surface'), 'line-width': 9 },
      });
      map.addLayer({
        id: ROUTE_LINE,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': this.token('--color-primary-strong'), 'line-width': 5 },
      });
    }

    if (points.length === 0) return;
    this.markers = [
      this.marker(maplibre, points[0], 'Départ', 'start'),
      this.marker(maplibre, points[points.length - 1], 'Arrivée', 'end'),
    ];
    this.recenter();
  }

  /** Repère écrit en toutes lettres : la couleur n'est jamais la seule information. */
  private marker(
    maplibre: MapLibreModule,
    point: ItineraryPoint,
    label: string,
    kind: 'start' | 'end',
  ): Marker {
    const element = document.createElement('span');
    element.className = `route-map__pin route-map__pin--${kind}`;
    element.textContent = label;
    // Déjà dans l'alternative textuelle : le repère n'est pas annoncé une seconde fois.
    element.setAttribute('aria-hidden', 'true');
    return new maplibre.Marker({ element, anchor: 'bottom' })
      .setLngLat([point.lng, point.lat])
      .addTo(this.map!);
  }

  /** Couleur d'un token du design system (jamais de couleur écrite en dur). */
  private token(name: string): string {
    return getComputedStyle(this.host.nativeElement).getPropertyValue(name).trim();
  }

  private reducedMotion(): boolean {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }
}
