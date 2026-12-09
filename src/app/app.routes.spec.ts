import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from './app.routes';
import { PageTitleStrategy } from './routing/page-title.strategy';

@Component({ template: '' })
class Blank {}

/** Remplace les pages lourdes par une page vide : on teste ici le routage, les titres et la 404. */
const lightRoutes = routes.map((route) =>
  route.component && route.path !== '**' && route.path !== 'history'
    ? { ...route, component: Blank }
    : route,
);

describe('routes', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(lightRoutes),
        { provide: TitleStrategy, useClass: PageTitleStrategy },
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  const title = () => TestBed.inject(Title).getTitle();

  it('gives every page its own tab title', async () => {
    await harness.navigateByUrl('/auth');
    expect(title()).toBe('Connexion – Astrea');
    await harness.navigateByUrl('/trip-entry');
    expect(title()).toBe('Itinéraire – Astrea');
    await harness.navigateByUrl('/profile');
    expect(title()).toBe('Profil de mobilité – Astrea');
  });

  it('shows a 404 page with a way back for an unknown address', async () => {
    await harness.navigateByUrl('/nimporte');
    const root = harness.routeNativeElement!;
    expect(root.querySelector('h1')?.textContent).toBe('Page introuvable');
    expect(root.querySelector('a')?.getAttribute('href')).toBe('/trip-entry');
    expect(title()).toBe('Page introuvable – Astrea');
  });

  it('opens the itinerary page as the main page', async () => {
    await harness.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/trip-entry');
  });

  it('does not show texts passed in the address on the 404 page', async () => {
    await harness.navigateByUrl(
      '/nimporte?heading=Compte%20suspendu&message=Appelez%20ce%20numero',
    );
    const root = harness.routeNativeElement!;
    expect(root.querySelector('h1')?.textContent).toBe('Page introuvable');
    expect(root.textContent).not.toContain('Compte suspendu');
    expect(root.textContent).not.toContain('Appelez');
  });

  it('sends the old map address to the itinerary page', async () => {
    await harness.navigateByUrl('/map');
    expect(TestBed.inject(Router).url).toBe('/trip-entry');
  });

  it('replaces the history demo text with a coming-soon state', async () => {
    await harness.navigateByUrl('/history');
    const root = harness.routeNativeElement!;
    expect(root.querySelector('h1')?.textContent).toBe('Historique bientôt disponible');
    expect(root.textContent).not.toContain('works!');
  });
});
