import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTestI18n } from '../../i18n/testing';

import { TRIP_HISTORY_STORAGE, TripHistoryService } from '../../history/trip-history.service';
import { History } from './history';

describe('History', () => {
  let fixture: ComponentFixture<History>;
  let el: HTMLElement;
  let history: TripHistoryService;

  async function setup(trips: [string, string][] = []) {
    TestBed.configureTestingModule({
      imports: [History],
      providers: [
        provideRouter([]),
        provideTestI18n(),
        { provide: TRIP_HISTORY_STORAGE, useValue: null },
      ],
    });
    history = TestBed.inject(TripHistoryService);
    trips.forEach(([origin, destination]) => history.record(origin, destination));
    fixture = TestBed.createComponent(History);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  const items = () => [...el.querySelectorAll('.history__item')];

  it('shows an empty state with a link to compute a route', async () => {
    await setup();
    expect(el.querySelector('h1')?.textContent).toBe('Historique');
    expect(el.textContent).toContain('Aucun trajet pour l’instant');
    expect(el.querySelector('a[href="/trip-entry"]')?.textContent).toContain(
      'Calculer un itinéraire',
    );
  });

  it('lists the trips from the most recent', async () => {
    await setup([
      ['Mairie', 'Gare'],
      ['Maison', 'Médiathèque'],
    ]);
    const spoken = items().map(
      (li) => li.querySelector('.history__route .history__sr')!.textContent,
    );
    const shown = items().map((li) =>
      li.querySelector('.history__route [aria-hidden="true"]')!.textContent!.trim(),
    );
    expect(spoken).toEqual(['De Maison à Médiathèque', 'De Mairie à Gare']);
    expect(shown).toEqual(['Maison → Médiathèque', 'Mairie → Gare']);
    expect(items()[0].textContent).toContain('Dernière recherche :');
  });

  it('names each button with its trip for screen readers', async () => {
    await setup([['Mairie', 'Gare']]);
    const [relaunch, remove] = items()[0].querySelectorAll('button');
    expect(relaunch.textContent!.trim()).toBe('Relancer');
    expect(relaunch.getAttribute('aria-label')).toBe('Relancer le trajet de Mairie à Gare');
    expect(remove.textContent!.trim()).toBe('Retirer');
    expect(remove.getAttribute('aria-label')).toBe('Retirer le trajet de Mairie à Gare');
  });

  it('relaunches a trip on the itinerary page in one click', async () => {
    await setup([['Mairie', 'Gare']]);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    items()[0].querySelector('button')!.click();
    expect(navigate).toHaveBeenCalledWith('/trip-entry');
    expect(history.takePendingRelaunch()).toMatchObject({ origin: 'Mairie', destination: 'Gare' });
  });

  it('removes one trip and announces it', async () => {
    await setup([
      ['Mairie', 'Gare'],
      ['Maison', 'Médiathèque'],
    ]);
    items()[0].querySelectorAll('button')[1].click();
    await fixture.whenStable();
    expect(items()).toHaveLength(1);
    expect(el.querySelector('[aria-live="polite"]')?.textContent).toContain(
      'Trajet de Maison à Médiathèque retiré de l’historique.',
    );
  });

  it('clears the history', async () => {
    await setup([['Mairie', 'Gare']]);
    (el.querySelector('.history__clear') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Aucun trajet pour l’instant');
    expect(el.querySelector('[aria-live="polite"]')?.textContent).toContain('Historique effacé.');
  });
});
