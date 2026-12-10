import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { TripHistoryEntry } from '../trip-history.service';

/** « Trajets récents » sous le formulaire de la page Itinéraire : relance en un clic (#18). */
@Component({
  imports: [RouterLink, TranslatePipe],
  selector: 'app-recent-trips',
  templateUrl: './recent-trips.html',
  styleUrl: './recent-trips.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecentTrips {
  readonly trips = input<readonly TripHistoryEntry[]>([]);
  /** Pendant un calcul, les boutons sont désactivés. */
  readonly disabled = input(false);
  readonly relaunch = output<TripHistoryEntry>();
}
