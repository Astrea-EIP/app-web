import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { SessionService } from '../auth/session.service';
import { provideTestI18n } from '../i18n/testing';
import { MobilityProfileService } from '../profile/mobility-profile.service';
import { Layout } from './layout';

@Component({ template: '<h1>Page de test</h1>' })
class TestPage {}

describe('Layout', () => {
  let fixture: ComponentFixture<Layout>;
  let root: HTMLElement;
  let http: HttpTestingController;
  let session: SessionService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Layout],
      providers: [
        provideRouter([
          { path: 'auth', component: TestPage },
          { path: 'profile', component: TestPage },
          { path: 'trip-entry', component: TestPage },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    fixture = TestBed.createComponent(Layout);
    root = fixture.nativeElement;
    await fixture.whenStable();
  });

  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const texts = (selector: string) =>
    Array.from(root.querySelectorAll(selector), (el) => el.textContent?.trim());

  /** Ouvre une session et répond à `GET /v0/users/me`, en ignorant les autres requêtes. */
  async function signIn(name = 'Marie Dupont'): Promise<void> {
    session.start('jeton');
    TestBed.tick();
    http.expectOne((req) => req.url.endsWith('/v0/users/me')).flush({ name, email: 'm@d.fr' });
    http.match(() => true);
    await fixture.whenStable();
  }

  it('commence par le lien d’évitement', () => {
    const first = root.querySelector('a, button');
    expect(first?.textContent?.trim()).toBe('Aller au contenu principal');
    expect(first?.getAttribute('href')).toBe('#contenu');
    expect($('main#contenu')).toBeTruthy();
  });

  it('affiche la navigation principale traduite, avec Historique et sans Carte', () => {
    expect(texts('.top-nav a')).toEqual(['Itinéraire', 'Historique', 'Profil de mobilité']);
    expect(texts('.bottom-nav .bottom-nav__label')).toEqual(['Itinéraire', 'Historique', 'Profil']);
    const navs = Array.from(root.querySelectorAll('nav'), (n) => n.getAttribute('aria-label'));
    expect(navs).toEqual(['Navigation principale', 'Navigation principale']);
  });

  it('marque la page courante avec aria-current', async () => {
    await TestBed.inject(Router).navigateByUrl('/profile');
    await fixture.whenStable();
    expect($('.top-nav a[aria-current="page"]')?.textContent?.trim()).toBe('Profil de mobilité');
  });

  it('propose « Se connecter » à un visiteur', () => {
    expect($('.account__sign-in')?.textContent?.trim()).toBe('Se connecter');
    expect($('.account__button')).toBeNull();
  });

  it('ne répète pas « Se connecter » dans l’en-tête de la page de connexion', async () => {
    await TestBed.inject(Router).navigateByUrl('/auth');
    await fixture.whenStable();
    expect($('.account__sign-in')).toBeNull();
    await TestBed.inject(Router).navigateByUrl('/profile');
    await fixture.whenStable();
    expect($('.account__sign-in')).toBeTruthy();
  });

  it('affiche le compte connecté avec son nom et ses initiales', async () => {
    await signIn();
    expect($('.account__sign-in')).toBeNull();
    expect($('.account__name')?.textContent?.trim()).toBe('Marie Dupont');
    expect($('.account__avatar')?.textContent?.trim()).toBe('MD');
  });

  it('ouvre et ferme le menu du compte au clavier', async () => {
    await signIn();
    const button = $<HTMLButtonElement>('.account__button')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(texts('#account-menu .account__item')).toEqual([
      'Mon profil de mobilité',
      'Se déconnecter',
    ]);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect($('#account-menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('se déconnecter ferme la session, oublie le profil local et ramène à /auth', async () => {
    const profile = TestBed.inject(MobilityProfileService);
    const forget = vi.spyOn(profile, 'forgetLocal');
    const clear = vi.spyOn(profile, 'clear');
    await signIn();
    $<HTMLButtonElement>('.account__button')!.click();
    await fixture.whenStable();
    const signOut = Array.from(
      root.querySelectorAll<HTMLButtonElement>('button.account__item'),
    ).find((b) => b.textContent?.includes('Se déconnecter'))!;
    signOut.click();
    await fixture.whenStable();

    expect(session.isAuthenticated()).toBe(false);
    expect(forget).toHaveBeenCalled();
    // La déconnexion ne retire pas le consentement : rien n'est supprimé sur le compte.
    expect(clear).not.toHaveBeenCalled();
    http.expectNone((req) => req.method === 'DELETE');
    expect(TestBed.inject(Router).url).toBe('/auth');
    expect($('.account__button')).toBeNull();
    // Sur la page de connexion, le lien « Se connecter » de l'en-tête ferait doublon.
    expect($('.account__sign-in')).toBeNull();
  });

  it('place le focus sur le titre de la page après une navigation', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/auth');
    await fixture.whenStable();
    await router.navigateByUrl('/profile');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.activeElement?.textContent).toBe('Page de test');
  });
});
