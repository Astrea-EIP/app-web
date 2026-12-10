# 0007 — Carte de l'itinéraire avec MapLibre GL JS et le fond CARTO Positron

- Date : 2026-12-10
- Statut : proposée
- Décideurs : Carlos (à valider avec l'équipe)
- Tickets liés : #13 ; api-back#142 (distance et durée)

## Contexte

La page Itinéraire affichait une illustration statique à la place de la carte. `POST /v0/itinerary`
renvoie les points du trajet ; api-back#142 (pas encore fusionnée) ajoute `distance` (mètres) et
`duration` (secondes). L'application mobile affiche déjà une carte avec MapLibre (`maplibre_gl`) et
le style CARTO Positron (`https://basemaps.cartocdn.com/gl/positron-gl-style/style.json`).

Contraintes : WCAG 2.2 AA (la carte ne doit pas être la seule source d'information, navigation au
clavier, libellés visibles), aucune couleur écrite en dur, bundle initial sous 500 ko.

## Options envisagées

**Bibliothèque**

- A : Leaflet avec des tuiles raster. Légère et simple, mais un rendu différent du mobile et des
  tuiles raster OSM dont la politique d'usage exclut une application en production.
- B : MapLibre GL JS (licence BSD, la même famille que le mobile). Plus lourde (~1,1 Mo, 255 ko
  compressés), WebGL obligatoire. **Retenue** : même rendu et même style que le mobile, tracé
  vectoriel net à tous les zooms.
- C : Google Maps ou Mapbox. Refusées : clé d'API, coût et compte à gérer.

**Fond de carte**

- A : le style CARTO Positron, comme le mobile. **Retenue** : clair, peu chargé, le tracé vert ressort.
- B : OpenFreeMap ou un serveur de tuiles à nous. À envisager si les conditions de CARTO ne
  conviennent pas (voir Conséquences).

**Chargement**

- MapLibre et sa feuille de style sont chargés à la demande, quand la carte s'affiche
  (`MAPLIBRE_LOADER`, `import()` dynamique). Le bundle initial ne grossit pas (434 ko).
- Le worker (`maplibre-gl-worker.mjs`) et la feuille de style sont copiés tels quels dans
  `maplibre/` (`angular.json`, assets) : le bundler ne résout pas le worker.

## Décision

- `RouteMap` (`src/app/map/route-map/`) affiche le tracé (liseré `--color-surface`, ligne
  `--color-primary-strong`) et deux repères écrits « Départ » et « Arrivée » (fonds
  `--color-primary-strong` et `--color-accent-strong`, texte blanc, contraste ≥ 5:1). Les couleurs
  sont lues dans les tokens CSS.
- Alternative textuelle : la légende de la figure reprend le résumé du trajet (« Trajet de 2,2 km,
  durée estimée 26 min, de (…) à (…) »), la même phrase que le résultat du panneau. Les repères sont
  `aria-hidden` pour ne pas être annoncés deux fois.
- Clavier : la carte reçoit le focus (nom explicite, contour visible) et garde le clavier natif de
  MapLibre (flèches, + et −) ; trois boutons à libellé visible : « Zoomer », « Dézoomer », « Voir
  tout le trajet » (ou « Revenir sur Nantes » sans trajet). Animations coupées si l'utilisateur
  demande moins d'animations.
- Sans WebGL, sans réseau ou si le style n'arrive pas en 20 s : message « La carte n'a pas pu
  s'afficher… », le résumé textuel reste.
- Distance et durée : lues si l'API les renvoie (api-back#142), ignorées sinon ; le résumé retombe
  alors sur le nombre de points.

## Conséquences

- nginx doit servir `.mjs` en JavaScript, sinon le navigateur refuse le worker : règle ajoutée dans
  `nginx.conf` (modification du déploiement, à valider par un référent).
- Dépendance au service de CARTO : son usage gratuit est soumis à ses conditions (attribution,
  volume). À vérifier avant la bêta publique ; l'attribution « © OpenStreetMap contributors ©
  CARTO » est affichée.
- La durée est celle estimée par le moteur pour son profil : elle peut s'écarter de la réalité
  pour un fauteuil ou une marche assistée.
- Hors périmètre : légende des points d'accessibilité (aucune donnée), suivi de position.
