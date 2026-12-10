# 0008 — Historique des trajets gardé dans le navigateur

- Date : 2026-12-10
- Statut : proposée
- Décideurs : Carlos (à valider avec l'équipe)
- Tickets liés : #18 ; api-back#58 (historique côté API, pas commencé)

## Contexte

#18 demande la liste des derniers trajets et leur relance en un clic. api-back n'a pas encore
d'historique (api-back#58). Les trajets saisis révèlent des lieux fréquentés (domicile, travail,
soins) : ce sont des données personnelles, sans être des données de santé comme le profil.

## Options envisagées

- A : attendre api-back#58. Refusée pour ce sprint : #18 resterait bloqué.
- B : `sessionStorage`, comme le profil d'un visiteur. Sûr, mais l'historique disparaît à la
  fermeture de l'onglet : inutile pour l'utilisateur régulier que vise #18.
- C : `localStorage`, limité et effaçable. **Retenue**.

## Décision

- `TripHistoryService` garde les 10 derniers trajets **calculés avec succès** (texte saisi pour le
  départ et l'arrivée, date), du plus récent au plus ancien, sans doublon (casse et espaces ignorés).
- Rien n'est envoyé au serveur. La page Historique le dit et propose « Retirer » par trajet et
  « Effacer l'historique ».
- Relance : depuis la page Historique (« Relancer » ouvre l'Itinéraire et calcule) ou depuis les
  3 « Trajets récents » sous le formulaire. Le trajet est recalculé avec le profil **actuel**.
- Le trajet passe par le service, pas par l'adresse : aucun lieu dans l'URL ni dans l'historique du
  navigateur.
- « Historique » revient dans la navigation (en-tête et barre du bas).

## Conséquences

- L'historique est propre à l'appareil et au navigateur, partagé entre les comptes qui s'y
  connectent : il n'est pas effacé à la déconnexion. À revoir si l'équipe préfère l'effacer avec la
  session, et à remplacer par l'API quand api-back#58 existera.
- Données personnelles dans le stockage du navigateur : à mentionner dans la politique de
  confidentialité (pages légales de #103).
