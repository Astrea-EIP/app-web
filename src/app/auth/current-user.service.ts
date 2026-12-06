import { Injectable, effect, inject, signal, untracked } from '@angular/core';

import { ApiClient } from '../core/http/api-client';
import { ApiError } from '../core/http/api-error';
import { SessionService } from './session.service';

/** Compte connecté, tel que l'affiche l'en-tête. */
export interface CurrentUser {
  readonly name: string;
  readonly email: string;
}

/** Réponse de `GET /v0/users/me` (api-back, `UserResponse`), réduite à ce que le Web affiche. */
interface UserResponse {
  readonly name: string;
  readonly email: string;
}

/**
 * Nom et e-mail du compte connecté, chargés depuis `GET /v0/users/me` à l'ouverture de la session.
 *
 * Tant que la réponse n'est pas arrivée (ou si elle échoue pour une autre raison qu'un 401),
 * `user` reste null : l'en-tête affiche alors « Mon compte » sans nom. Un 401 ferme la session.
 */
@Injectable({ providedIn: 'root' })
export class CurrentUserService {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionService);
  private readonly current = signal<CurrentUser | null>(null);

  readonly user = this.current.asReadonly();

  constructor() {
    effect(() => {
      const token = this.session.accessToken();
      untracked(() => {
        this.current.set(null);
        if (token) {
          this.load(token);
        }
      });
    });
  }

  private load(token: string): void {
    this.api.get<UserResponse>('v0/users/me', { headers: { 'access-token': token } }).subscribe({
      next: ({ name, email }) => {
        // Réponse d'une session déjà fermée ou remplacée : ignorée.
        if (this.session.accessToken() === token) {
          this.current.set({ name, email });
        }
      },
      error: (error: ApiError) => {
        if (error.kind === 'unauthorized' && this.session.accessToken() === token) {
          this.session.end();
        }
      },
    });
  }
}

/** Initiales affichées dans la pastille du compte : « Marie Dupont » → « MD ». */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase('fr');
}
