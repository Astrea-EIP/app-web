import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, skip } from 'rxjs';

import { CurrentUserService, initialsOf } from '../auth/current-user.service';
import { SessionService } from '../auth/session.service';
import { MobilityProfileService } from '../profile/mobility-profile.service';

type NavIcon = 'route' | 'history' | 'profile';

interface NavLink {
  readonly path: string;
  /** Libellé de l'en-tête (≥ 768 px). */
  readonly labelKey: string;
  /** Libellé court de la barre du bas (< 768 px). */
  readonly shortLabelKey: string;
  readonly icon: NavIcon;
}

/**
 * Coquille de l'application (maquette Figma « Navigation Web », page 30 - Web).
 *
 * - ≥ 768 px : en-tête avec la marque, la navigation principale et le compte (ou « Se connecter »).
 * - < 768 px : en-tête compact et barre de navigation en bas de l'écran.
 * - « Carte » n'est plus un onglet : la carte fait partie de l'écran Itinéraire.
 * - « Historique » liste les trajets gardés sur cet appareil (#18, décision 0008).
 */
@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslatePipe],
  selector: 'app-layout',
  styleUrl: './layout.css',
  templateUrl: './layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closeMenuFromKeyboard()',
    '(document:click)': 'closeMenuOnOutsideClick($event)',
  },
})
export class Layout {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly currentUser = inject(CurrentUserService);
  private readonly profile = inject(MobilityProfileService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly accountButton = viewChild<ElementRef<HTMLButtonElement>>('accountButton');
  private readonly accountArea = viewChild<ElementRef<HTMLElement>>('accountArea');

  protected readonly navLinks: readonly NavLink[] = [
    {
      path: '/trip-entry',
      labelKey: 'nav.tripEntry',
      shortLabelKey: 'nav.tripEntry',
      icon: 'route',
    },
    {
      path: '/history',
      labelKey: 'nav.history',
      shortLabelKey: 'nav.history',
      icon: 'history',
    },
    {
      path: '/profile',
      labelKey: 'nav.profile',
      shortLabelKey: 'nav.profileShort',
      icon: 'profile',
    },
  ];

  protected readonly signedIn = this.session.isAuthenticated;
  protected readonly user = this.currentUser.user;
  protected readonly initials = computed(() => {
    const user = this.user();
    return user ? initialsOf(user.name) : '';
  });
  protected readonly menuOpen = signal(false);
  /** Sur la page de connexion, le lien « Se connecter » de l'en-tête ferait doublon. */
  protected readonly onAuthPage = signal(false);

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((event) => {
        this.onAuthPage.set(event.urlAfterRedirects.split(/[?#]/)[0] === '/auth');
      });
    // Après chaque changement de page (pas au premier affichage), le focus va sur le titre de la
    // page : le lecteur d'écran annonce où l'on est arrivé, et la navigation au clavier repart du haut.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        skip(1),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => {
        this.menuOpen.set(false);
        this.focusPageTitle();
      });
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  protected closeMenuFromKeyboard(): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    this.accountButton()?.nativeElement.focus();
  }

  protected closeMenuOnOutsideClick(event: MouseEvent): void {
    const area = this.accountArea()?.nativeElement;
    if (this.menuOpen() && area && !area.contains(event.target as Node)) {
      this.menuOpen.set(false);
    }
  }

  /** Lien d'évitement : déplace le focus sur le contenu sans changer l'URL (routeur sans ancres). */
  protected skipToContent(): void {
    this.host.nativeElement.querySelector<HTMLElement>('#contenu')?.focus();
  }

  /** Ferme la session, oublie le profil gardé dans l'onglet et revient à la connexion. */
  protected signOut(): void {
    this.menuOpen.set(false);
    this.session.end();
    this.profile.forgetLocal();
    void this.router.navigate(['/auth']);
  }

  private focusPageTitle(): void {
    afterNextRender(
      () => {
        const main = this.host.nativeElement.querySelector<HTMLElement>('#contenu');
        const title = main?.querySelector<HTMLElement>('h1') ?? main;
        if (!title) return;
        if (!title.hasAttribute('tabindex')) {
          title.setAttribute('tabindex', '-1');
        }
        title.focus();
      },
      { injector: this.injector },
    );
  }
}
