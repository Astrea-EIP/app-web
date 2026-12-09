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

import {
  ITINERARY_SERVICE,
  ItineraryError,
  ItineraryErrorKind,
  ItineraryPoint,
} from '../../itinerary/itinerary.service';
import { RecentTrips } from '../../history/recent-trips/recent-trips';
import { TripHistoryEntry, TripHistoryService } from '../../history/trip-history.service';
import { formatWidth, PROFILE_OPTIONS } from '../../profile/mobility-profile.models';
import { MobilityProfileService } from '../../profile/mobility-profile.service';
import { Alert } from '../../shared/alert/alert';
import { Button } from '../../shared/button/button';
import { TextField } from '../../shared/text-field/text-field';

type Field = 'origin' | 'destination';

export type TripEntryState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  /** Les points restent en mémoire de la page pour la future carte (#13). */
  | {
      readonly status: 'success';
      readonly points: readonly ItineraryPoint[];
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

/** « Trajet de 42 points, de (…) à (…). » */
export function summarizeRoute(points: readonly ItineraryPoint[]): string {
  const count = `${points.length} ${points.length > 1 ? 'points' : 'point'}`;
  return `Trajet de ${count}, de ${formatPoint(points[0])} à ${formatPoint(points[points.length - 1])}.`;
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
  imports: [ReactiveFormsModule, RouterLink, TextField, Button, Alert, RecentTrips],
  selector: 'app-trip-entry',
  styleUrl: './trip-entry.css',
  templateUrl: './trip-entry.html',
})
export class TripEntry {
  private readonly itinerary = inject(ITINERARY_SERVICE);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly mobilityProfile = inject(MobilityProfileService).profile;
  private readonly history = inject(TripHistoryService);

  /** Les 3 derniers trajets, relançables en un clic sous le formulaire (#18). */
  protected readonly recentTrips = computed(() => this.history.entries().slice(0, 3));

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
  private readonly submitted = signal(false);

  constructor() {
    // « Relancer » depuis l'historique : le trajet est repris et calculé dès l'ouverture.
    const pending = this.history.takePendingRelaunch();
    if (pending) void this.relaunch(pending);
  }

  /** Reprend un trajet de l'historique et le calcule. */
  protected relaunch(entry: TripHistoryEntry): Promise<void> {
    this.form.setValue({ origin: entry.origin, destination: entry.destination });
    return this.submit();
  }

  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly engineUsesProfile = ENGINE_USES_MOBILITY_PROFILE;
  protected readonly sessionExpired = computed(() => {
    const state = this.state();
    return state.status === 'success' && state.sessionExpired;
  });
  protected readonly summary = computed(() => {
    const state = this.state();
    return state.status === 'success' ? summarizeRoute(state.points) : '';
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
      if (result.points.length > 0) this.history.record(origin, destination);
      this.state.set(
        result.points.length > 0
          ? {
              status: 'success',
              points: result.points,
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

  /** « Modifier la recherche » : ramène le focus sur le départ. */
  protected editSearch(): void {
    this.state.set({ status: 'idle' });
    this.focusField('origin');
  }

  private focusField(field: Field): void {
    const index = field === 'origin' ? 0 : 1;
    // Après le rendu : le champ passe à l'état erreur, le focus fait annoncer son message.
    setTimeout(() => {
      this.host.nativeElement.querySelectorAll<HTMLInputElement>('input')[index]?.focus();
    });
  }
}
