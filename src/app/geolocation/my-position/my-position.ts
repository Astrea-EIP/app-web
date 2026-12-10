import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { Alert } from '../../shared/alert/alert';
import { Button } from '../../shared/button/button';
import { DevicePosition, GEOLOCATION, PositionFailure, currentPosition } from '../geolocation';

type State = 'idle' | 'locating' | PositionFailure;

/**
 * « Utiliser ma position » : demande la position au navigateur (une seule fois, sur action de la
 * personne) et la renvoie au parent. Refus ou échec : message et « Saisir une adresse ».
 * Masqué si le navigateur n'a pas de géolocalisation.
 */
@Component({
  selector: 'app-my-position',
  imports: [Alert, Button, TranslatePipe],
  templateUrl: './my-position.html',
  styleUrl: './my-position.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyPosition {
  private readonly geolocation = inject(GEOLOCATION);

  /** Pendant un calcul d'itinéraire, le bouton est désactivé. */
  readonly disabled = input(false);
  readonly located = output<DevicePosition>();
  /** « Saisir une adresse » : le parent remet le focus dans le champ Départ. */
  readonly typeAddress = output<void>();

  protected readonly supported = this.geolocation !== null;
  protected readonly state = signal<State>('idle');

  protected async locate(): Promise<void> {
    if (!this.geolocation || this.state() === 'locating') return;
    this.state.set('locating');
    try {
      const position = await currentPosition(this.geolocation);
      this.state.set('idle');
      this.located.emit(position);
    } catch (failure) {
      this.state.set(failure === 'denied' ? 'denied' : 'unavailable');
    }
  }

  protected chooseAddress(): void {
    this.state.set('idle');
    this.typeAddress.emit();
  }
}
