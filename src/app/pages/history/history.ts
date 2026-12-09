import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import {
  TripHistoryEntry,
  TripHistoryService,
  formatSearchedAt,
} from '../../history/trip-history.service';
import { Button } from '../../shared/button/button';

/**
 * Historique des trajets (#18) : les derniers trajets calculés sur cet appareil, relançables en un
 * clic. Chaque trajet peut être retiré, et l'historique effacé.
 */
@Component({
  imports: [RouterLink, Button],
  selector: 'app-history',
  styleUrl: './history.css',
  templateUrl: './history.html',
})
export class History {
  private readonly history = inject(TripHistoryService);
  private readonly router = inject(Router);

  protected readonly entries = this.history.entries;
  protected readonly formatSearchedAt = formatSearchedAt;
  /** Annonce polie après un retrait ou un effacement. */
  protected readonly status = signal('');

  protected relaunch(entry: TripHistoryEntry): void {
    this.history.requestRelaunch(entry);
    void this.router.navigateByUrl('/trip-entry');
  }

  protected remove(entry: TripHistoryEntry): void {
    this.history.remove(entry);
    this.status.set(`Trajet de ${entry.origin} à ${entry.destination} retiré de l’historique.`);
  }

  protected clear(): void {
    this.history.clear();
    this.status.set('Historique effacé.');
  }
}
