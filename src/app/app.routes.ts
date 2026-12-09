import { Routes } from '@angular/router';

import { Auth } from './pages/auth/auth';
import { NotFound } from './pages/not-found/not-found';
import { Profile } from './pages/profile/profile';
import { TripEntry } from './pages/trip-entry/trip-entry';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'trip-entry' },
  { path: 'auth', component: Auth, title: 'Connexion' },
  { path: 'profile', component: Profile, title: 'Profil de mobilité' },
  { path: 'trip-entry', component: TripEntry, title: 'Itinéraire' },
  // La carte fait partie de la page Itinéraire (#13) : l'ancienne adresse y mène.
  { path: 'map', pathMatch: 'full', redirectTo: 'trip-entry' },
  {
    // Historique pas encore disponible (#18) : un état clair plutôt qu'une page de démo.
    path: 'history',
    component: NotFound,
    title: 'Historique',
    data: {
      heading: 'Historique bientôt disponible',
      message: 'Vous retrouverez ici vos trajets récents. Cette fonction n’est pas encore ouverte.',
    },
  },
  { path: '**', component: NotFound, title: 'Page introuvable' },
];
