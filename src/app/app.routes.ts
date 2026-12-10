import { Routes } from '@angular/router';

import { Auth } from './pages/auth/auth';
import { History } from './pages/history/history';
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
  { path: 'history', component: History, title: 'Historique' },
  { path: '**', component: NotFound, title: 'Page introuvable' },
];
