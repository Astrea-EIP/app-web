import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTestI18n } from '../../i18n/testing';
import { DevicePosition, GEOLOCATION, toLatLng } from '../geolocation';
import { MyPosition } from './my-position';

type Answer =
  { coords: { latitude: number; longitude: number; accuracy: number } } | { code: number };

/** Fausse géolocalisation : répond ce qu'on lui dit, au prochain tour. */
function fakeGeolocation(answer: Answer): Geolocation {
  return {
    getCurrentPosition: (ok: PositionCallback, ko?: PositionErrorCallback | null) =>
      setTimeout(() =>
        'coords' in answer
          ? ok(answer as unknown as GeolocationPosition)
          : ko?.({ code: answer.code, PERMISSION_DENIED: 1 } as GeolocationPositionError),
      ),
  } as unknown as Geolocation;
}

@Component({
  imports: [MyPosition],
  template: `<app-my-position (located)="located.set($event)" (typeAddress)="typed.set(true)" />`,
})
class Host {
  readonly located = signal<DevicePosition | null>(null);
  readonly typed = signal(false);
}

describe('MyPosition', () => {
  let fixture: ComponentFixture<Host>;
  let el: HTMLElement;

  async function setup(geolocation: Geolocation | null) {
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideTestI18n(), { provide: GEOLOCATION, useValue: geolocation }],
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  async function click(label: string) {
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(label));
    button!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  }

  it('is hidden when the browser has no geolocation', async () => {
    await setup(null);
    expect(el.querySelector('button')).toBeNull();
  });

  it('gives the rounded position to the parent', async () => {
    await setup(
      fakeGeolocation({ coords: { latitude: 47.218371234, longitude: -1.553621, accuracy: 23.6 } }),
    );
    await click('Utiliser ma position');
    const position = fixture.componentInstance.located()!;
    expect(position).toEqual({ lat: 47.21837, lng: -1.55362, accuracyM: 24 });
    expect(toLatLng(position)).toBe('47.21837,-1.55362');
    expect(el.querySelector('app-alert')).toBeNull();
  });

  it('explains a refusal and offers to type an address', async () => {
    await setup(fakeGeolocation({ code: 1 }));
    await click('Utiliser ma position');
    expect(el.querySelector('[role="alert"]')!.textContent).toContain(
      'Autorisez la localisation dans les réglages de votre navigateur',
    );
    await click('Saisir une adresse');
    expect(fixture.componentInstance.typed()).toBe(true);
    expect(el.querySelector('app-alert')).toBeNull();
  });

  it('explains a position that cannot be found', async () => {
    await setup(fakeGeolocation({ code: 3 }));
    await click('Utiliser ma position');
    expect(el.textContent).toContain('Votre position n’a pas pu être déterminée');
  });
});
