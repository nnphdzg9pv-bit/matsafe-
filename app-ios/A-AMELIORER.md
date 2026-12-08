# MatSafe — À améliorer (phase 2)

> Points **esthétiques** et de **prise en main** repérés pendant la revue de la phase 1.
> **Rien n'est corrigé ici** : on traite tout ça en **phase 2**, après que l'appli soit 100 % fonctionnelle.
> Chaque point indique le **fichier / écran** concerné et une **priorité** indicative (P1 = gênant, P2 = moyen, P3 = cosmétique).

## Cohérence du nom de salle (multi-salles)
- **[P1] Pied de page figé sur « Le Cube Fight Club ».** `index.html` — le bas de l'accueil affiche
  « Le Cube Fight Club · réseau MatSafe » en dur : il **ne suit pas** la salle sélectionnée (seule la
  pastille se met à jour). Après avoir basculé sur une autre salle, le pied reste « Le Cube Fight Club ».
  → Faire suivre le nom de la salle active (ou retirer le nom du pied).
- **[P3] Nom de salle « joli » générique.** `index.html` / `club.html` — une salle inconnue est affichée en
  transformant le slug (`ma-salle` → « Ma Salle »). Acceptable en dépannage, mais à remplacer par le vrai
  nom renvoyé par le serveur dès que possible.

## Formulations / conformité (à relire avant publication)
- **[P1] Mot « label ».** `index.html` (slogan + écran de bienvenue) : « Le **label** d'hygiène des sports
  de combat ». La règle interdit « label officiel » et « certifié » ; « label » seul peut encore laisser
  croire à une certification. → Reformuler (ex. « Le suivi d'hygiène… », « L'app d'hygiène… ») et
  **valider le texte public avant diffusion**.
- **[P2] « QR du tatami ».** `scan.html`, `index.html` — on parle de « tatami » alors que le protocole
  couvre d'autres zones (vestiaires, douches, matériel…). → Formulation plus neutre (« QR de la zone »).
- **[P2] Téléconsultation (Kry).** `fighter.html` — en France, Kry opère sous la marque **Livi**
  (kry.fr redirige). Vérifier le **lien** et le **nom affiché** du partenaire, et que le lien est actif,
  avant publication. (Le texte reste conforme : aucune promesse de gratuité ni d'efficacité.)

## Résidus de développement
- **[P1] Numéro de version « brut ».** `club.html` — le panneau latéral affiche
  « MatSafe Club · v13.20-17h11 » (horodatage de dev). → Retirer ou remplacer par une vraie version
  d'appli (ex. v1.0).
- **[P2] En-tête « Espace coach / MatSafe » + libellé photo.** `club.html` (panneau latéral) — l'intitulé
  est générique et l'aperçu de profil garde l'`aria-label` « Agrandir la photo du référent » alors que la
  photo a été retirée. → Nettoyer le libellé.

## États vides & remplissage
- **[P2] « Dernier nettoyage — » très vide.** `club.html` (accueil coach) — quand il n'y a pas encore de
  nettoyage, la carte n'affiche qu'un tiret et laisse un **grand vide**. → État vide plus clair
  (« Aucun nettoyage enregistré pour l'instant »).
- **[P2] Carte « Faire un retour » trop haute.** `fighter.html` — beaucoup d'espace vide avant le bouton
  « Commencer ». → Resserrer la hauteur de la carte.
- **[P2] Accueil coach non activé = lectures serveur refusées (403).** `club.html` — tant que le poste
  n'est **pas activé**, plusieurs lectures serveur renvoient 403 et l'accueil reste vide (placeholders).
  → Afficher un message clair invitant à **activer le poste** (au lieu de cartes vides), et vérifier que
  tout se remplit **après activation**.

## Mise en page mobile
- **[P2] Bouton flottant « M » qui chevauche l'en-tête.** `rolebar.js` — le bouton rouge (haut-droite,
  z-index 50) peut recouvrir le coin du logo (Fighter) et les icônes aide/cloche (Club). → Décaler ou
  prévoir une marge de sécurité dans les en-têtes.
- **[P3] Zoom désactivé.** `index.html`, `scan.html`, `gerant.html` — `maximum-scale=1` empêche le
  zoom à deux doigts (accessibilité). → Autoriser le zoom ou fournir une alternative.
- **[P2] Interfaces « bureau d'abord ».** `club.html` possède un panneau latéral (rail) masqué sur
  téléphone + une barre d'onglets mobile. → Vérifier que **chaque action du rail** a bien un équivalent
  accessible sur iPhone.

## Données spécifiques au Cube encore en dur
- **[P2] Planning des cours du Cube codé en dur.** `valider.html` (et planning de `club.html`) — la grille
  des cours (JJB, MMA, etc.) est celle du Cube, utilisée en arrière-plan pour rattacher le cours au
  nettoyage. Pour une autre salle, c'est inexact. → Rendre le planning **propre à chaque salle**.

## Scan — confort
- **[P3] Pas d'arrêt explicite du scan.** `scan.html` — une fois lancé, le bouton devient « Scan en
  cours… » ; le retoucher relance `getUserMedia`. → Ajouter un vrai bouton « Arrêter », éviter le
  redémarrage caméra.

## Robustesse / fonctionnel (relevé en revue de code — phase 2)
- **[P2] Validation depuis le planning Club = optimiste.** `club.html` (`confirmVal`) — l'écran
  « Nettoyage enregistré » s'affiche **même si l'écriture serveur échoue** (envoi « au mieux », sans
  attente du résultat). Le chemin principal (Scanner → `valider.html`) attend, lui, la réponse et
  affiche une erreur en cas d'échec. → Attendre le résultat serveur ici aussi et signaler l'échec.
- **[P3] `callFunction` renvoie un champ interne au serveur.** `club.html` (module auth) — lors d'un
  retry après 401, le drapeau `__retried:true` part dans le corps JSON de la requête réessayée
  (inoffensif, ignoré côté serveur). → Le retirer du corps avant l'envoi.

---

> Rappel méthode : **phase 1** = tout fonctionne ; **phase 2** = esthétique & prise en main (cette liste) ;
> **phase 3** = publication App Store. Les textes **publics** (slogans, fiche App Store, notes Apple) et
> toute modif de `/docs` ou de Supabase restent soumis à validation avant diffusion.
