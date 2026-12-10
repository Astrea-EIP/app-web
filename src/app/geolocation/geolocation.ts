import { InjectionToken } from '@angular/core';

/** Position de l'appareil, arrondie au mètre près (5 décimales). */
export interface DevicePosition {
  readonly lat: number;
  readonly lng: number;
  /** Rayon d'incertitude donné par le navigateur, en mètres. */
  readonly accuracyM: number;
}

/** Raison d'un échec : refus de la personne, ou position introuvable (signal, délai). */
export type PositionFailure = 'denied' | 'unavailable';

/** API de géolocalisation du navigateur ; `null` si elle n'existe pas (ou en test). */
export const GEOLOCATION = new InjectionToken<Geolocation | null>('GEOLOCATION', {
  providedIn: 'root',
  factory: () => globalThis.navigator?.geolocation ?? null,
});

/** Délai au-delà duquel on abandonne : la personne peut toujours saisir une adresse. */
export const POSITION_TIMEOUT_MS = 10_000;

/** Demande la position une fois (pas de suivi continu). Rejette avec une `PositionFailure`. */
export function currentPosition(geolocation: Geolocation): Promise<DevicePosition> {
  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          lat: Math.round(coords.latitude * 1e5) / 1e5,
          lng: Math.round(coords.longitude * 1e5) / 1e5,
          accuracyM: Math.round(coords.accuracy),
        }),
      (error) => reject(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: POSITION_TIMEOUT_MS, maximumAge: 60_000 },
    );
  });
}

/** « 47.21838,-1.55355 » : le format « lat,lng » que l'API accepte sans géocodage. */
export function toLatLng({ lat, lng }: DevicePosition): string {
  return `${lat},${lng}`;
}
