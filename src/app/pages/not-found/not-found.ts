import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Button } from '../../shared/button/button';

/**
 * Page pleine largeur pour une adresse inconnue (404) ou une fonction pas encore ouverte
 * (Historique). Maquette : « Web — Page introuvable » (page 30 - Web).
 */
@Component({
  imports: [RouterLink, Button],
  selector: 'app-not-found',
  styleUrl: './not-found.css',
  templateUrl: './not-found.html',
})
export class NotFound {
  /**
   * Seules les données de la route (`heading`, `message`) remplacent les textes de la 404 : jamais
   * les paramètres de l'adresse, qui permettraient d'afficher n'importe quel texte sous la marque.
   */
  private readonly data = inject(ActivatedRoute).snapshot.data;

  protected readonly title: string = this.data['heading'] ?? 'Page introuvable';
  protected readonly text: string =
    this.data['message'] ?? 'Cette page n’existe pas ou a été déplacée.';
}
