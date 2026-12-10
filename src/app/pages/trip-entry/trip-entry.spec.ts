import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { provideTestI18n } from '../../i18n/testing';

import {
  ITINERARY_SERVICE,
  ItineraryError,
  ItineraryRequest,
  ItineraryResult,
} from '../../itinerary/itinerary.service';
import { GEOLOCATION } from '../../geolocation/geolocation';
import { MAPLIBRE_LOADER } from '../../map/map-loader';
import {
  Translate,
  TripEntry,
  formatDistance,
  formatDuration,
  formatPoint,
  summarizeRoute,
} from './trip-entry';

const POINTS = [
  { lat: 48.8566, lng: 2.3522 },
  { lat: 48.858, lng: 2.345 },
  { lat: 48.8606, lng: 2.3376 },
];

describe('TripEntry', () => {
  let fixture: ComponentFixture<TripEntry>;
  let el: HTMLElement;
  let compute: ReturnType<typeof vi.fn<(request: ItineraryRequest) => Promise<ItineraryResult>>>;

  async function setup(
    impl: (request: ItineraryRequest) => Promise<ItineraryResult> = () =>
      Promise.resolve({ points: POINTS }),
    geolocation: Geolocation | null = null,
  ) {
    compute = vi.fn(impl);
    await TestBed.configureTestingModule({
      imports: [TripEntry],
      providers: [
        provideRouter([]),
        provideTestI18n(),
        { provide: ITINERARY_SERVICE, useValue: { compute } },
        // jsdom n'a pas WebGL : la carte reste « en chargement » (testée dans route-map.spec.ts).
        { provide: MAPLIBRE_LOADER, useValue: () => new Promise(() => {}) },
        { provide: GEOLOCATION, useValue: geolocation },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TripEntry);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  const inputs = () => el.querySelectorAll<HTMLInputElement>('input');

  async function fill(origin: string, destination: string) {
    for (const [i, value] of [origin, destination].entries()) {
      inputs()[i].value = value;
      inputs()[i].dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();
  }

  async function submit() {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('uses the device position as the departure (#13)', async () => {
    const geolocation = {
      getCurrentPosition: (ok: PositionCallback) =>
        ok({
          coords: { latitude: 47.2183712, longitude: -1.5536, accuracy: 12 },
        } as GeolocationPosition),
    } as unknown as Geolocation;
    await setup(undefined, geolocation);
    expect(el.textContent).toContain('Place Royale, Nantes');
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent!.includes('Utiliser ma position'))!
      .click();
    await fixture.whenStable();
    expect(inputs()[0].value).toBe('47.21837,-1.5536');
    expect(el.textContent).toContain('Votre position actuelle, à 12 m près.');
    inputs()[1].value = 'Gare';
    inputs()[1].dispatchEvent(new Event('input'));
    await submit();
    expect(compute).toHaveBeenCalledWith({ origin: '47.21837,-1.5536', destination: 'Gare' });
    inputs()[0].value = 'Mairie';
    inputs()[0].dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.textContent).not.toContain('Votre position actuelle');
  });

  it('hides the position button when the browser has no geolocation', async () => {
    await setup();
    expect(el.textContent).not.toContain('Utiliser ma position');
  });

  it('renders the departure and arrival fields, the profile link and the submit button', async () => {
    await setup();
    expect(el.textContent).toContain('Départ');
    expect(el.textContent).toContain('Arrivée');
    expect(el.querySelector('a[href="/profile"]')?.textContent).toContain('Modifier');
    expect(el.querySelector('button[type="submit"]')?.textContent).toContain(
      'Calculer l’itinéraire',
    );
    expect(el.querySelector('app-route-map')).not.toBeNull();
    expect(el.textContent).toContain('Carte centrée sur Nantes. Aucun itinéraire affiché');
  });

  it('requires both fields and does not call the service', async () => {
    await setup();
    await submit();
    expect(compute).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Indiquez votre point de départ.');
    expect(el.textContent).toContain('Indiquez votre point d’arrivée.');
    expect(inputs()[0].getAttribute('aria-invalid')).toBe('true');
  });

  it('rejects blank values made of spaces', async () => {
    await setup();
    await fill('   ', 'Gare');
    await submit();
    expect(compute).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Indiquez votre point de départ.');
    expect(el.textContent).not.toContain('Indiquez votre point d’arrivée.');
  });

  it('sends trimmed values and shows the success state', async () => {
    await setup();
    await fill(' Mairie ', ' Médiathèque ');
    await submit();
    expect(compute).toHaveBeenCalledWith({ origin: 'Mairie', destination: 'Médiathèque' });
    expect(el.textContent).toContain('Itinéraire calculé');
    expect(el.textContent).toContain(
      'Trajet de 3 points, de (48,8566 ; 2,3522) à (48,8606 ; 2,3376).',
    );
    // Le même texte sert d'alternative textuelle à la carte.
    expect(el.querySelector('.route-map__caption')?.textContent).toContain(
      'Trajet de 3 points, de (48,8566 ; 2,3522) à (48,8606 ; 2,3376).',
    );
  });

  it('shows the distance and estimated duration when the API returns them', async () => {
    await setup(() => Promise.resolve({ points: POINTS, distanceM: 1250.4, durationS: 900 }));
    await fill('A', 'B');
    await submit();
    const text =
      'Trajet de 1,3 km, durée estimée 15 min, de (48,8566 ; 2,3522) à (48,8606 ; 2,3376).';
    expect(el.querySelector('.trip__results')?.textContent).toContain(text);
    expect(el.querySelector('.route-map__caption')?.textContent).toContain(text);
  });

  it('says that the engine does not use the mobility profile yet', async () => {
    await setup();
    await fill('A', 'B');
    await submit();
    expect(el.textContent).toContain('ne tient pas encore compte de votre profil de mobilité');
  });

  it('announces that the account session expired when the route was computed without it', async () => {
    await setup(() => Promise.resolve({ points: POINTS, sessionExpired: true }));
    await fill('A', 'B');
    await submit();
    const status = el.querySelector('[role="status"].trip__results');
    expect(status?.textContent).toContain(
      'Votre session a expiré, vous avez été déconnecté. Votre trajet a été calculé sans votre compte.',
    );
  });

  it('says nothing about the session when it did not expire', async () => {
    await setup();
    await fill('A', 'B');
    await submit();
    expect(el.textContent).not.toContain('Votre session a expiré');
  });

  it('shows a loading state and ignores a second submit', async () => {
    let resolve!: (r: ItineraryResult) => void;
    await setup(() => new Promise((r) => (resolve = r)));
    await fill('A', 'B');
    await submit();
    expect(el.querySelector('button[type="submit"]')?.getAttribute('aria-busy')).toBe('true');
    expect(el.querySelector('[aria-live="polite"]')?.textContent).toContain('en cours');
    await submit();
    expect(compute).toHaveBeenCalledTimes(1);
    resolve({ points: POINTS });
    await fixture.whenStable();
  });

  it('shows an explicit empty state when no route comes back', async () => {
    await setup(() => Promise.resolve({ points: [] }));
    await fill('A', 'B');
    await submit();
    expect(el.textContent).toContain('Aucun résultat');
    expect(el.querySelector('.trip__route')).toBeNull();
  });

  it('blocks the request without a saved profile and links to the profile page', async () => {
    await setup(() => Promise.reject(new ItineraryError('no-profile')));
    await fill('A', 'B');
    await submit();
    const alert = el.querySelector('.trip__message app-alert');
    expect(alert?.closest('[role="alert"]')).toBe(el.querySelector('.trip__errors'));
    expect(alert?.textContent).toContain('Profil de mobilité à renseigner');
    expect(el.querySelector('.trip__message a[href="/profile"]')?.textContent).toContain(
      'Renseigner mon profil',
    );
  });

  it('shows its own message for a 400 and lets the user edit the search', async () => {
    await setup(() => Promise.reject(new ItineraryError('invalid-request')));
    await fill('A', 'Rue des Zzzz');
    await submit();
    const alert = el.querySelector('.trip__message app-alert');
    expect(alert?.closest('[role="alert"]')).toBe(el.querySelector('.trip__errors'));
    expect(alert?.textContent).toContain('Départ ou arrivée non reconnu');
    el.querySelector<HTMLButtonElement>('.trip__message button')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.trip__message')).toBeNull();
  });

  it('shows its own message for a 422 with a link to the profile', async () => {
    await setup(() => Promise.reject(new ItineraryError('unprocessable')));
    await fill('A', 'Kiev, Ukraine');
    await submit();
    expect(el.querySelector('.trip__errors[role="alert"] .trip__message app-alert')).not.toBeNull();
    expect(el.textContent).toContain('Aucun itinéraire possible');
    expect(el.querySelector('.trip__message a[href="/profile"]')?.textContent).toContain(
      'Modifier mon profil',
    );
  });

  it('shows the Retry-After delay of a 429', async () => {
    await setup(() =>
      Promise.reject(new ItineraryError('rate-limited', { retryAfterSeconds: 30 })),
    );
    await fill('A', 'B');
    await submit();
    expect(el.textContent).toContain('Trop de demandes');
    expect(el.textContent).toContain('Réessayez dans 30');
    expect(el.textContent).toContain('secondes');
  });

  it('shows a generic delay for a 429 without Retry-After', async () => {
    await setup(() => Promise.reject(new ItineraryError('rate-limited')));
    await fill('A', 'B');
    await submit();
    expect(el.textContent).toContain('Réessayez dans un instant');
  });

  it('shows its own message when the token is refused twice (401)', async () => {
    await setup(() => Promise.reject(new ItineraryError('unauthorized')));
    await fill('A', 'B');
    await submit();
    expect(el.querySelector('.trip__errors[role="alert"] .trip__message app-alert')).not.toBeNull();
    expect(el.textContent).toContain('Accès au service refusé');
  });

  it('shows the server error (500) with its code and retries on demand', async () => {
    let calls = 0;
    await setup(() =>
      ++calls === 1
        ? Promise.reject(new ItineraryError('server', { errorId: '3f9a1c0b' }))
        : Promise.resolve({ points: POINTS }),
    );
    await fill('A', 'B');
    await submit();
    expect(el.textContent).toContain('Un problème est survenu');
    // Le code est replié : il ne sert qu'au support (décision de Carlos, 9 déc. 2026).
    const details = el.querySelector<HTMLDetailsElement>('.trip__details')!;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')?.textContent).toContain(
      'Afficher les détails pour le support',
    );
    expect(details.querySelector('code')?.textContent).toBe('3f9a1c0b');
    Array.from(el.querySelectorAll<HTMLButtonElement>('.trip__message button'))
      .find((b) => b.textContent?.includes('Réessayer'))!
      .click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(compute).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.trip__message')).toBeNull();
    expect(el.textContent).toContain('Itinéraire calculé');
  });

  it('announces the result through a live region present before the calculation', async () => {
    await setup();
    const region = el.querySelector('.trip__results[role="status"]');
    expect(region).not.toBeNull();
    expect(region!.textContent?.trim()).toBe('');
    await fill('A', 'B');
    await submit();
    expect(el.querySelector('.trip__results[role="status"]')).toBe(region);
    expect(region!.textContent).toContain('Itinéraire calculé');
    expect(region!.querySelector('app-alert')?.hasAttribute('role')).toBe(false);
    expect(el.querySelector('.trip__sr')?.textContent?.trim()).toBe('');
  });

  it('announces errors through an alert region present before the calculation', async () => {
    await setup(() => Promise.reject(new ItineraryError('server', { errorId: '3f9a1c0b' })));
    const region = el.querySelector('.trip__errors[role="alert"]');
    expect(region).not.toBeNull();
    expect(region!.textContent?.trim()).toBe('');
    await fill('A', 'B');
    await submit();
    expect(region!.textContent).toContain('Un problème est survenu');
    expect(region!.querySelector('app-alert')?.hasAttribute('role')).toBe(false);
  });

  it('announces that the reference was copied', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await setup(() => Promise.reject(new ItineraryError('server', { errorId: '3f9a1c0b-aaaa' })));
    await fill('A', 'B');
    await submit();
    el.querySelector<HTMLButtonElement>('.trip__copy')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(writeText).toHaveBeenCalledWith('3f9a1c0b');
    expect(el.querySelector('.trip__sr')?.textContent).toContain('Référence copiée');
  });

  it('scrolls to the computed route, not to the session notice above it', async () => {
    const scrolled: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    try {
      await setup(() => Promise.resolve({ points: POINTS, sessionExpired: true }));
      await fill('A', 'B');
      await submit();
      await fixture.whenStable();
      expect(scrolled.at(-1)?.textContent).toContain('Itinéraire calculé');
      expect(scrolled.at(-1)?.textContent).not.toContain('Session expirée');
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('treats any unknown failure (e.g. unwired service) as a server error', async () => {
    await setup(() => Promise.reject(new Error('boom')));
    await fill('A', 'B');
    await submit();
    expect(el.textContent).toContain('Un problème est survenu');
    expect(el.querySelector('.trip__details')).toBeNull();
  });
});

describe('summarizeRoute', () => {
  let t: Translate;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: provideTestI18n() });
    const translate = TestBed.inject(TranslateService);
    await firstValueFrom(translate.use('fr'));
    t = (key, params) => translate.instant(key, params);
  });

  it('formats the coordinates in French with a semicolon between them', () => {
    expect(formatPoint({ lat: -33.8688, lng: 151.2093 })).toBe('(-33,8688 ; 151,2093)');
  });

  it('uses the singular for a single point', () => {
    expect(summarizeRoute(t, [{ lat: 1, lng: 2 }])).toBe(
      'Trajet de 1 point, de (1 ; 2) à (1 ; 2).',
    );
  });

  it('counts the points when the API sends no distance', () => {
    expect(
      summarizeRoute(t, [
        { lat: 1, lng: 2 },
        { lat: 3, lng: 4 },
      ]),
    ).toBe('Trajet de 2 points, de (1 ; 2) à (3 ; 4).');
  });

  it('prefers the distance to the number of points, and adds the duration', () => {
    expect(summarizeRoute(t, [{ lat: 1, lng: 2 }], 850)).toBe(
      'Trajet de 850 m, de (1 ; 2) à (1 ; 2).',
    );
    expect(summarizeRoute(t, [{ lat: 1, lng: 2 }], 850, 600)).toBe(
      'Trajet de 850 m, durée estimée 10 min, de (1 ; 2) à (1 ; 2).',
    );
  });

  it('formats short and long distances', () => {
    expect(formatDistance(t, 42)).toBe('40 m');
    expect(formatDistance(t, 999)).toBe('1000 m');
    expect(formatDistance(t, 1000)).toBe('1 km');
    expect(formatDistance(t, 12_345)).toBe('12,3 km');
  });

  it('formats durations in minutes, then hours', () => {
    expect(formatDuration(t, 20)).toBe('moins d’une minute');
    expect(formatDuration(t, 899.6)).toBe('15 min');
    expect(formatDuration(t, 3900)).toBe('1 h 05');
  });
});
