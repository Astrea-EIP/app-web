import { Injectable, InjectionToken, inject, signal } from '@angular/core';

/** Un trajet déjà recherché : le texte saisi, tel qu'envoyé au calcul. */
export interface TripHistoryEntry {
  readonly origin: string;
  readonly destination: string;
  /** Date ISO de la dernière recherche réussie de ce trajet. */
  readonly searchedAt: string;
}

interface StoredHistory {
  readonly version: 1;
  readonly entries: readonly TripHistoryEntry[];
}

export const TRIP_HISTORY_KEY = 'astrea.trip-history';
/** Au-delà, les trajets les plus anciens sont oubliés. */
export const TRIP_HISTORY_MAX = 10;

/**
 * Stockage de l'historique : `localStorage` par défaut (décision 0008), pour retrouver ses trajets
 * d'une visite à l'autre. `null` si le navigateur le refuse : l'historique vit alors en mémoire.
 */
export const TRIP_HISTORY_STORAGE = new InjectionToken<Storage | null>('TRIP_HISTORY_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

/** Même trajet si départ et arrivée sont identiques, sans tenir compte de la casse ni des espaces. */
function sameTrip(a: Pick<TripHistoryEntry, 'origin' | 'destination'>, b: typeof a): boolean {
  const key = (t: typeof a) =>
    `${t.origin.trim().toLocaleLowerCase('fr')}\u0000${t.destination.trim().toLocaleLowerCase('fr')}`;
  return key(a) === key(b);
}

function isEntry(value: unknown): value is TripHistoryEntry {
  const v = value as Partial<TripHistoryEntry> | null;
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.origin === 'string' &&
    typeof v.destination === 'string' &&
    typeof v.searchedAt === 'string'
  );
}

/**
 * Historique des trajets recherchés sur cet appareil (#18).
 *
 * - L'API n'a pas encore d'historique (api-back#58) : il est gardé dans le navigateur seulement.
 * - Seuls les trajets calculés avec succès sont gardés, du plus récent au plus ancien, sans doublon.
 * - « Relancer » passe par `requestRelaunch` : la page Itinéraire reprend le trajet et le calcule.
 */
@Injectable({ providedIn: 'root' })
export class TripHistoryService {
  private readonly storage = inject(TRIP_HISTORY_STORAGE);
  private readonly state = signal<readonly TripHistoryEntry[]>(this.load());
  private pendingRelaunch: TripHistoryEntry | null = null;

  /** Trajets du plus récent au plus ancien. */
  readonly entries = this.state.asReadonly();

  record(origin: string, destination: string, now: Date = new Date()): void {
    const entry: TripHistoryEntry = {
      origin: origin.trim(),
      destination: destination.trim(),
      searchedAt: now.toISOString(),
    };
    if (!entry.origin || !entry.destination) return;
    this.update([entry, ...this.state().filter((e) => !sameTrip(e, entry))]);
  }

  remove(entry: TripHistoryEntry): void {
    this.update(this.state().filter((e) => !sameTrip(e, entry)));
  }

  clear(): void {
    this.update([]);
  }

  /** Demande à la page Itinéraire de recalculer ce trajet à son ouverture. */
  requestRelaunch(entry: TripHistoryEntry): void {
    this.pendingRelaunch = entry;
  }

  /** Trajet à relancer, une seule fois. */
  takePendingRelaunch(): TripHistoryEntry | null {
    const entry = this.pendingRelaunch;
    this.pendingRelaunch = null;
    return entry;
  }

  private update(entries: readonly TripHistoryEntry[]): void {
    const kept = entries.slice(0, TRIP_HISTORY_MAX);
    this.state.set(kept);
    try {
      if (kept.length === 0) {
        this.storage?.removeItem(TRIP_HISTORY_KEY);
      } else {
        const stored: StoredHistory = { version: 1, entries: kept };
        this.storage?.setItem(TRIP_HISTORY_KEY, JSON.stringify(stored));
      }
    } catch {
      // Stockage plein ou refusé : l'historique reste valable pour cette visite.
    }
  }

  private load(): readonly TripHistoryEntry[] {
    try {
      const raw = this.storage?.getItem(TRIP_HISTORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<StoredHistory> | null;
      if (parsed?.version !== 1 || !Array.isArray(parsed.entries)) return [];
      return parsed.entries.filter(isEntry).slice(0, TRIP_HISTORY_MAX);
    } catch {
      return [];
    }
  }
}

const DATE = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

/** « 9 décembre à 18:30 ». */
export function formatSearchedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE.format(date);
}
