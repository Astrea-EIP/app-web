import { TestBed } from '@angular/core/testing';

import {
  TRIP_HISTORY_KEY,
  TRIP_HISTORY_MAX,
  TRIP_HISTORY_STORAGE,
  TripHistoryService,
  formatSearchedAt,
} from './trip-history.service';

/** Stockage en mémoire, comme `localStorage`. */
class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

describe('TripHistoryService', () => {
  let storage: MemoryStorage;

  function create(storageValue: Storage | null = storage): TripHistoryService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: TRIP_HISTORY_STORAGE, useValue: storageValue }],
    });
    return TestBed.inject(TripHistoryService);
  }

  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('records trips from the most recent, trimmed, and keeps them for the next visit', () => {
    const history = create();
    history.record(' Mairie ', 'Gare', new Date('2026-12-09T10:00:00Z'));
    history.record('Maison', 'Médiathèque', new Date('2026-12-09T11:00:00Z'));

    expect(history.entries().map((e) => `${e.origin} → ${e.destination}`)).toEqual([
      'Maison → Médiathèque',
      'Mairie → Gare',
    ]);
    expect(create().entries()).toHaveLength(2);
  });

  it('moves a trip searched again to the top instead of duplicating it', () => {
    const history = create();
    history.record('Mairie', 'Gare');
    history.record('Maison', 'Médiathèque');
    history.record('mairie ', 'GARE', new Date('2026-12-10T08:00:00Z'));

    expect(history.entries()).toHaveLength(2);
    expect(history.entries()[0]).toEqual({
      origin: 'mairie',
      destination: 'GARE',
      searchedAt: '2026-12-10T08:00:00.000Z',
    });
  });

  it(`keeps at most ${TRIP_HISTORY_MAX} trips`, () => {
    const history = create();
    for (let i = 0; i < TRIP_HISTORY_MAX + 3; i++) history.record(`A${i}`, 'B');
    expect(history.entries()).toHaveLength(TRIP_HISTORY_MAX);
    expect(history.entries()[0].origin).toBe(`A${TRIP_HISTORY_MAX + 2}`);
  });

  it('ignores blank trips', () => {
    const history = create();
    history.record('  ', 'Gare');
    expect(history.entries()).toEqual([]);
  });

  it('removes one trip, and clears everything from the storage', () => {
    const history = create();
    history.record('Mairie', 'Gare');
    history.record('Maison', 'Médiathèque');
    history.remove(history.entries()[1]);
    expect(history.entries().map((e) => e.origin)).toEqual(['Maison']);

    history.clear();
    expect(history.entries()).toEqual([]);
    expect(storage.getItem(TRIP_HISTORY_KEY)).toBeNull();
  });

  it('ignores a corrupted or unknown stored value', () => {
    storage.setItem(TRIP_HISTORY_KEY, '{not json');
    expect(create().entries()).toEqual([]);
    storage.setItem(TRIP_HISTORY_KEY, JSON.stringify({ version: 2, entries: [] }));
    expect(create().entries()).toEqual([]);
    storage.setItem(
      TRIP_HISTORY_KEY,
      JSON.stringify({
        version: 1,
        entries: [{ origin: 'A', destination: 'B', searchedAt: 'x' }, { origin: 1 }],
      }),
    );
    expect(create().entries()).toHaveLength(1);
  });

  it('works in memory when the browser refuses the storage', () => {
    const history = create(null);
    history.record('Mairie', 'Gare');
    expect(history.entries()).toHaveLength(1);

    const failing = new MemoryStorage();
    failing.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const full = create(failing);
    full.record('Mairie', 'Gare');
    expect(full.entries()).toHaveLength(1);
  });

  it('hands over a trip to relaunch only once', () => {
    const history = create();
    const entry = { origin: 'A', destination: 'B', searchedAt: '2026-12-09T10:00:00Z' };
    history.requestRelaunch(entry);
    expect(history.takePendingRelaunch()).toBe(entry);
    expect(history.takePendingRelaunch()).toBeNull();
  });
});

describe('formatSearchedAt', () => {
  it('formats the date in French, and ignores an invalid date', () => {
    expect(formatSearchedAt('2026-12-09T10:00:00Z')).toMatch(/^\d+ décembre à \d{2}:\d{2}$/);
    expect(formatSearchedAt('nope')).toBe('');
  });
});
