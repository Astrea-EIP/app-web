import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTestI18n } from '../../i18n/testing';
import { ItineraryPoint } from '../../itinerary/itinerary.service';
import { DEFAULT_CENTER, MAPLIBRE_LOADER, MAP_STYLE_URL, MapLibreModule } from '../map-loader';
import { MAP_LOAD_TIMEOUT_MS, RouteMap, routeBounds, routeFeature } from './route-map';

/** Fausse carte MapLibre : enregistre les appels, sans WebGL. */
class FakeMap {
  static last: FakeMap;
  readonly handlers = new Map<string, (event?: unknown) => void>();
  readonly sources = new Map<string, { data: unknown; setData: (data: unknown) => void }>();
  readonly layers: { id: string; paint: Record<string, unknown> }[] = [];
  readonly canvas = document.createElement('canvas');
  fitBounds = vi.fn();
  jumpTo = vi.fn();
  zoomIn = vi.fn();
  zoomOut = vi.fn();
  remove = vi.fn();

  constructor(readonly options: Record<string, unknown>) {
    FakeMap.last = this;
  }
  on(event: string, handler: (event?: unknown) => void) {
    this.handlers.set(event, handler);
    return this;
  }
  getCanvas() {
    return this.canvas;
  }
  getSource(id: string) {
    return this.sources.get(id);
  }
  addSource(id: string, spec: { data: unknown }) {
    const source = {
      data: spec.data,
      setData: (data: unknown) => {
        source.data = data;
      },
    };
    this.sources.set(id, source);
  }
  addLayer(layer: { id: string; paint: Record<string, unknown> }) {
    this.layers.push(layer);
  }
}

class FakeMarker {
  static all: FakeMarker[] = [];
  lngLat: [number, number] | null = null;
  removed = false;
  constructor(readonly options: { element: HTMLElement }) {
    FakeMarker.all.push(this);
  }
  setLngLat(lngLat: [number, number]) {
    this.lngLat = lngLat;
    return this;
  }
  addTo() {
    return this;
  }
  remove() {
    this.removed = true;
  }
}

const FAKE_MAPLIBRE = { Map: FakeMap, Marker: FakeMarker } as unknown as MapLibreModule;

const ROUTE: ItineraryPoint[] = [
  { lat: 47.2184, lng: -1.5536 },
  { lat: 47.215, lng: -1.556 },
  { lat: 47.213, lng: -1.554 },
];

@Component({
  imports: [RouteMap],
  template: `<app-route-map [points]="points()" [description]="description()" />`,
})
class Host {
  readonly points = signal<readonly ItineraryPoint[]>([]);
  readonly description = signal('');
}

describe('RouteMap', () => {
  let fixture: ComponentFixture<Host>;
  let el: HTMLElement;

  async function setup(
    loader: () => Promise<MapLibreModule> = () => Promise.resolve(FAKE_MAPLIBRE),
  ) {
    FakeMarker.all = [];
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideTestI18n(), { provide: MAPLIBRE_LOADER, useValue: loader }],
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  async function load() {
    FakeMap.last.handlers.get('load')!();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('creates the map on Nantes with the CARTO Positron style and a named canvas', async () => {
    await setup();
    expect(FakeMap.last.options['style']).toBe(MAP_STYLE_URL);
    expect(FakeMap.last.options['center']).toEqual(DEFAULT_CENTER);
    expect(FakeMap.last.canvas.getAttribute('aria-label')).toContain('Flèches');
    expect(el.textContent).toContain('Chargement de la carte…');
  });

  it('shows a text alternative even without a route', async () => {
    await setup();
    await load();
    expect(el.querySelector('figcaption')?.textContent).toContain('Carte centrée sur Nantes');
    expect(el.querySelector('figure')?.getAttribute('aria-labelledby')).toBe('route-map-caption');
  });

  it('draws the route with labelled start and end markers, then fits it', async () => {
    await setup();
    await load();
    fixture.componentInstance.points.set(ROUTE);
    fixture.componentInstance.description.set('Trajet de 600 m.');
    await fixture.whenStable();

    const source = FakeMap.last.sources.get('astrea-route')!;
    expect(source.data).toEqual({ type: 'FeatureCollection', features: [routeFeature(ROUTE)] });
    expect(FakeMap.last.layers.map((l) => l.id)).toEqual([
      'astrea-route-casing',
      'astrea-route-line',
    ]);
    const labels = FakeMarker.all.map((m) => m.options.element.textContent);
    expect(labels).toEqual(['Départ', 'Arrivée']);
    expect(FakeMarker.all[0].lngLat).toEqual([-1.5536, 47.2184]);
    expect(FakeMarker.all[0].options.element.getAttribute('aria-hidden')).toBe('true');
    expect(FakeMap.last.fitBounds).toHaveBeenCalledWith(routeBounds(ROUTE), expect.anything());
    expect(el.querySelector('figcaption')?.textContent).toContain('Trajet de 600 m.');
  });

  it('replaces the previous markers when a new route arrives, and clears it', async () => {
    await setup();
    await load();
    fixture.componentInstance.points.set(ROUTE);
    await fixture.whenStable();
    fixture.componentInstance.points.set([]);
    await fixture.whenStable();
    expect(FakeMarker.all.every((m) => m.removed)).toBe(true);
    expect(FakeMap.last.sources.get('astrea-route')!.data).toEqual({
      type: 'FeatureCollection',
      features: [],
    });
  });

  it('offers zoom and recenter buttons with visible labels', async () => {
    await setup();
    await load();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.route-map__control')];
    expect(buttons.map((b) => b.textContent!.trim())).toEqual([
      'Zoomer',
      'Dézoomer',
      'Revenir sur Nantes',
    ]);
    buttons[0].click();
    buttons[1].click();
    buttons[2].click();
    expect(FakeMap.last.zoomIn).toHaveBeenCalled();
    expect(FakeMap.last.zoomOut).toHaveBeenCalled();
    expect(FakeMap.last.jumpTo).toHaveBeenCalledWith({ center: DEFAULT_CENTER, zoom: 12 });

    fixture.componentInstance.points.set(ROUTE);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(buttons[2].textContent!.trim()).toBe('Voir tout le trajet');
  });

  it('says so when the map cannot be shown', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await setup(() => Promise.reject(new Error('WebGL not supported')));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.textContent).toContain('La carte n’a pas pu s’afficher');
    expect(el.querySelector('.route-map__controls')).toBeNull();
    expect(el.querySelector('figcaption')).not.toBeNull();
    warn.mockRestore();
  });

  it('says so when the style fails before the map has loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await setup();
    FakeMap.last.handlers.get('error')!({ error: new Error('style 403') });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.textContent).toContain('La carte n’a pas pu s’afficher');
    warn.mockRestore();
  });

  it('gives up when the map never loads', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    try {
      await setup();
      await vi.advanceTimersByTimeAsync(MAP_LOAD_TIMEOUT_MS);
      fixture.detectChanges();
      expect(el.textContent).toContain('La carte n’a pas pu s’afficher');
    } finally {
      vi.useRealTimers();
      warn.mockRestore();
    }
  });

  it('removes the map when destroyed', async () => {
    await setup();
    fixture.destroy();
    expect(FakeMap.last.remove).toHaveBeenCalled();
  });
});

describe('routeBounds', () => {
  it('returns the south-west and north-east corners', () => {
    expect(routeBounds(ROUTE)).toEqual([
      [-1.556, 47.213],
      [-1.5536, 47.2184],
    ]);
  });
});
