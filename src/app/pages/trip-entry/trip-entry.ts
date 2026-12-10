import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

import {
  ITINERARY_SERVICE,
  ItineraryError,
  ItineraryErrorKind,
  ItineraryPoint,
} from '../../itinerary/itinerary.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { DevicePosition, toLatLng } from '../../geolocation/geolocation';
import { MyPosition } from '../../geolocation/my-position/my-position';
import { RouteMap } from '../../map/route-map/route-map';
import { formatWidth, PROFILE_OPTIONS } from '../../profile/mobility-profile.models';
import { MobilityProfileService } from '../../profile/mobility-profile.service';
import { Alert } from '../../shared/alert/alert';
import { Button } from '../../shared/button/button';
import { TextField } from '../../shared/text-field/text-field';

type Field = 'origin' | 'destination';

export type TripEntryState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  /** Les points sont tracés sur la carte (#13). */
  | {
      readonly status: 'success';
      readonly points: readonly ItineraryPoint[];
      readonly distanceM?: number;
      readonly durationS?: number;
      /** La session du compte a expiré (401) : le trajet a été calculé sans le compte. */
      readonly sessionExpired: boolean;
    }
  | { readonly status: 'empty' }
  | {
      readonly status: 'error';
      readonly kind: ItineraryErrorKind;
      readonly errorId?: string;
      readonly retryAfterSeconds?: number;
    };

/**
 * Le moteur (core-moteur jusqu'à v0.3.1) ne tient pas encore compte du profil de mobilité :
 * limite documentée dans `docs/api.md` d'api-back. Passer à `true` quand ce sera le cas.
 */
export const ENGINE_USES_MOBILITY_PROFILE = false;

const COORDINATE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 5 });

/** « (48,8566 ; 2,3522) » : le point-virgule évite la confusion avec la virgule décimale. */
export function formatPoint({ lat, lng }: ItineraryPoint): string {
  return `(${COORDINATE.format(lat)} ; ${COORDINATE.format(lng)})`;
}

const KILOMETRES = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** Traduction d'une clé de `public/i18n/<langue>.json` (`TranslateService.instant` en pratique). */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

/** « 850 m », « 1,3 km ». */
export function formatDistance(t: Translate, metres: number): string {
  return metres < 1000
    ? t('tripRoute.units.metres', { value: Math.round(metres / 10) * 10 })
    : t('tripRoute.units.kilometres', { value: KILOMETRES.format(metres / 1000) });
}

/** « moins d’une minute », « 15 min », « 1 h 05 ». */
export function formatDuration(t: Translate, seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return t('tripRoute.units.lessThanMinute');
  if (minutes < 60) return t('tripRoute.units.minutes', { value: minutes });
  return t('tripRoute.units.hours', {
    hours: Math.floor(minutes / 60),
    minutes: String(minutes % 60).padStart(2, '0'),
  });
}

/**
 * Alternative textuelle du trajet, sous la carte et dans le résultat :
 * « Trajet de 1,3 km, durée estimée 15 min, de (…) à (…). » Sans distance (api-back avant #142) :
 * « Trajet de 42 points, de (…) à (…). »
 */
export function summarizeRoute(
  t: Translate,
  points: readonly ItineraryPoint[],
  distanceM?: number,
  durationS?: number,
): string {
  const ends = { from: formatPoint(points[0]), to: formatPoint(points[points.length - 1]) };
  if (distanceM === undefined) {
    return points.length > 1
      ? t('tripRoute.summary.points', { count: points.length, ...ends })
      : t('tripRoute.summary.onePoint', ends);
  }
  const distance = formatDistance(t, distanceM);
  return durationS === undefined
    ? t('tripRoute.summary.distance', { distance, ...ends })
    : t('tripRoute.summary.distanceDuration', {
        distance,
        duration: formatDuration(t, durationS),
        ...ends,
      });
}

/** Référence d'erreur montrée au support : les 8 premiers caractères suffisent à la retrouver dans les journaux. */
export function shortReference(errorId: string): string {
  return errorId.slice(0, 8);
}

/** Refuse les valeurs vides ou faites uniquement d'espaces. */
export function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return (control.value ?? '').trim() ? null : { required: true };
}

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TextField,
    Button,
    Alert,
    RouteMap,
    MyPosition,
    TranslatePipe,
  ],
  selector: 'app-trip-entry',
  styleUrl: './trip-entry.css',
  templateUrl: './trip-entry.html',
})
export class TripEntry {
  private readonly itinerary = inject(ITINERARY_SERVICE);
  private readonly translate = inject(TranslateService);
  private readonly t: Translate = (key, params) => this.translate.instant(key, params);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly mobilityProfile = inject(MobilityProfileService).profile;

  /** « Fauteuil manuel, 0,70 m », ou « aucun » tant que le profil n'est pas renseigné. */
  protected readonly profileSummary = computed(() => {
    const data = this.mobilityProfile();
    if (!data) return 'aucun';
    const label = PROFILE_OPTIONS.find((option) => option.id === data.profile)?.label ?? '';
    return 'wheelchairWidthM' in data ? `${label}, ${formatWidth(data.wheelchairWidthM)}` : label;
  });
  protected readonly copied = signal(false);
  protected readonly shortReference = shortReference;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    origin: ['', [Validators.required, notBlank]],
    destination: ['', [Validators.required, notBlank]],
  });

  protected readonly state = signal<TripEntryState>({ status: 'idle' });
  /** Dernière position donnée par « Utiliser ma position » (#13). */
  protected readonly located = signal<DevicePosition | null>(null);
  private readonly originValue = toSignal(this.form.controls.origin.valueChanges, {
    initialValue: '',
  });
  /** Le départ est encore la position de l'appareil (pas modifié à la main depuis). */
  protected readonly positionUsed = computed(() => {
    const position = this.located();
    return position !== null && this.originValue() === toLatLng(position);
  });
  private readonly submitted = signal(false);

  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly engineUsesProfile = ENGINE_USES_MOBILITY_PROFILE;
  protected readonly sessionExpired = computed(() => {
    const state = this.state();
    return state.status === 'success' && state.sessionExpired;
  });
  protected readonly summary = computed(() => {
    const state = this.state();
    return state.status === 'success'
      ? summarizeRoute(this.t, state.points, state.distanceM, state.durationS)
      : '';
  });
  /** Tracé affiché sur la carte : vide hors succès (la carte reste centrée sur Nantes). */
  protected readonly routePoints = computed(() => {
    const state = this.state();
    return state.status === 'success' ? state.points : [];
  });
  /**
   * Texte lu par les lecteurs d'écran (zone `aria-live` polie) : chargement et copie de la
   * référence. Résultat et erreurs sont annoncés par leurs propres zones (`.trip__results`,
   * `.trip__errors`), présentes avant le calcul.
   */
  protected readonly liveMessage = computed(() => {
    if (this.state().status === 'loading') return 'Calcul de l’itinéraire en cours…';
    return this.copied() ? 'Référence copiée.' : '';
  });

  protected fieldError(field: Field): string | null {
    const control = this.form.controls[field];
    if ((control.touched || this.submitted()) && control.invalid) {
      return field === 'origin'
        ? 'Indiquez votre point de départ.'
        : 'Indiquez votre point d’arrivée.';
    }
    return null;
  }

  protected errorState() {
    const state = this.state();
    return state.status === 'error' ? state : null;
  }

  protected async submit(): Promise<void> {
    if (this.loading()) return;
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.state.set({ status: 'idle' });
      this.focusField(this.form.controls.origin.invalid ? 'origin' : 'destination');
      return;
    }
    const { origin, destination } = this.form.getRawValue();
    this.state.set({ status: 'loading' });
    try {
      const result = await this.itinerary.compute({
        origin: origin.trim(),
        destination: destination.trim(),
      });
      this.state.set(
        result.points.length > 0
          ? {
              status: 'success',
              points: result.points,
              distanceM: result.distanceM,
              durationS: result.durationS,
              sessionExpired: result.sessionExpired === true,
            }
          : { status: 'empty' },
      );
    } catch (error) {
      const known = error instanceof ItineraryError ? error : null;
      this.state.set({
        status: 'error',
        kind: known?.kind ?? 'server',
        errorId: known?.details.errorId,
        retryAfterSeconds: known?.details.retryAfterSeconds,
      });
    }
    this.copied.set(false);
    this.revealResult();
  }

  protected async copyReference(errorId: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(shortReference(errorId));
      this.copied.set(true);
    } catch {
      // Presse-papiers refusé : la référence reste affichée et sélectionnable.
    }
  }

  /**
   * Petit écran : le message (résultat ou erreur) peut s'afficher sous la carte, hors de la vue.
   * On le fait défiler juste assez pour qu'il soit visible, au-dessus de la barre du bas.
   */
  private revealResult(): void {
    afterNextRender(
      () => {
        // Le résultat (ou « Aucun résultat ») suit l'éventuel avis de session expirée.
        const target =
          this.state().status === 'error'
            ? '.trip__message'
            : '.trip__results app-alert:last-of-type';
        this.host.nativeElement.querySelector<HTMLElement>(target)?.scrollIntoView?.({
          block: 'nearest',
        });
      },
      { injector: this.injector },
    );
  }

  /** « Utiliser ma position » : le départ devient la position de l'appareil, en « lat,lng ». */
  protected useMyPosition(position: DevicePosition): void {
    this.located.set(position);
    this.form.controls.origin.setValue(toLatLng(position));
    this.form.controls.origin.markAsDirty();
  }

  /** « Modifier la recherche » : ramène le focus sur le départ. */
  protected editSearch(): void {
    this.state.set({ status: 'idle' });
    this.focusField('origin');
  }

  protected focusField(field: Field): void {
    const index = field === 'origin' ? 0 : 1;
    // Après le rendu : le champ passe à l'état erreur, le focus fait annoncer son message.
    setTimeout(() => {
      this.host.nativeElement.querySelectorAll<HTMLInputElement>('input')[index]?.focus();
    });
  }
}
