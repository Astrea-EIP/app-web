import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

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
  imports: [RouterLink, Button, TranslatePipe],
  selector: 'app-history',
  styleUrl: './history.css',
  templateUrl: './history.html',
})
export class History {
  private readonly history = inject(TripHistoryService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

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
    this.status.set(
      this.translate.instant('history.removed', {
        origin: entry.origin,
        destination: entry.destination,
      }),
    );
  }

  protected clear(): void {
    this.history.clear();
    this.status.set(this.translate.instant('history.cleared'));
  }
}
