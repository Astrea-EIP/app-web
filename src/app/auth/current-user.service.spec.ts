import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { CurrentUserService, initialsOf } from './current-user.service';
import { SessionService } from './session.service';

describe('CurrentUserService', () => {
  let http: HttpTestingController;
  let session: SessionService;
  let service: CurrentUserService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    service = TestBed.inject(CurrentUserService);
    TestBed.tick();
  });

  afterEach(() => http.verify());

  it('ne demande rien sans session', () => {
    expect(service.user()).toBeNull();
  });

  it('charge le compte avec le jeton de la session', () => {
    session.start('jeton');
    TestBed.tick();
    const req = http.expectOne((r) => r.url.endsWith('/v0/users/me'));
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('access-token')).toBe('jeton');
    req.flush({
      id: '1',
      name: 'Camille',
      email: 'c@e.fr',
      birth_date: '1998-04-12',
      created_at: '',
    });
    expect(service.user()).toEqual({ name: 'Camille', email: 'c@e.fr' });
  });

  it('ferme la session sur un 401', () => {
    session.start('jeton');
    TestBed.tick();
    http
      .expectOne((r) => r.url.endsWith('/v0/users/me'))
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(session.isAuthenticated()).toBe(false);
    expect(service.user()).toBeNull();
  });

  it('garde la session sur une autre erreur, sans nom affiché', () => {
    session.start('jeton');
    TestBed.tick();
    http
      .expectOne((r) => r.url.endsWith('/v0/users/me'))
      .flush(null, { status: 500, statusText: 'Server Error' });
    expect(session.isAuthenticated()).toBe(true);
    expect(service.user()).toBeNull();
  });

  it('oublie le compte à la déconnexion et ignore une réponse arrivée trop tard', () => {
    session.start('jeton');
    TestBed.tick();
    const req = http.expectOne((r) => r.url.endsWith('/v0/users/me'));
    session.end();
    TestBed.tick();
    req.flush({ name: 'Camille', email: 'c@e.fr' });
    expect(service.user()).toBeNull();
  });
});

describe('initialsOf', () => {
  it.each([
    ['Marie Dupont', 'MD'],
    ['camille', 'C'],
    ['  Jean  Paul  Sartre ', 'JS'],
    ['Élodie Ünal', 'ÉÜ'],
    ['', ''],
  ])('%s → %s', (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });
});
