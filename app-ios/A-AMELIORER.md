# MatSafe — À améliorer (phase 2)

> Points **esthétiques** et de **prise en main** repérés pendant la revue de la phase 1.
> **Rien n'est corrigé ici** : on traite tout ça en **phase 2**, après que l'appli soit 100 % fonctionnelle.
> Chaque point indique le **fichier / écran** concerné et une **priorité** indicative (P1 = gênant, P2 = moyen, P3 = cosmétique).

## Cohérence du nom de salle (multi-salles)
- ~~**[P1] Pied de page figé sur « Le Cube Fight Club ».**~~ ✅ **Fait** (`52f33f8`) — le pied de page
  suit maintenant la salle active, en cohérence avec la pastille.
- **[P3] Nom de salle « joli » générique.** `index.html` / `club.html` — une salle inconnue est affichée en
  transformant le slug (`ma-salle` → « Ma Salle »). Acceptable en dépannage, mais à remplacer par le vrai
  nom renvoyé par le serveur dès que possible.

## Formulations / conformité (à relire avant publication)
- **[DÉCISION 10/12/2026 — le mot « label » / « labellisé » est AUTORISÉ.** C'est le **positionnement**
  assumé de MatSafe (« Club labellisé MatSafe », badge « ✅ Labellisé MatSafe »). Le slogan « **Le suivi
  d'hygiène des sports de combat** » reste un **choix de slogan**, pas une interdiction du mot « label ».
  **Interdits stricts** (jamais, nulle part) : « **certifié** », « **certification** », « **label
  officiel** », « **label national** ». → À faire respecter dans l'appli, sur `/docs` et la fiche App Store.
- ~~**[P2] « QR du tatami ».**~~ ✅ **Fait** — remplacé par « **QR de la zone** » dans Scanner, l'accueil,
  l'Aide et le message d'erreur de validation.
- ~~**[P2] « QR du tatami ».**~~ ✅ **Fait** — remplacé par « **QR de la zone** » dans Scanner, l'accueil,
  l'Aide et le message d'erreur de validation.
- ~~**[P2] Téléconsultation (Kry).**~~ ✅ **Vérifié — rien à changer.** Depuis **septembre 2026**,
  « Livi » a été **rebaptisé Kry** en France. Le nom affiché par l'appli (« Kry ») et le lien
  (`kry.fr`) sont donc **corrects et à jour**. Le texte reste conforme (aucune promesse de gratuité
  ni d'efficacité). *(À confirmer une fois sur l'appareil : que le lien ouvre bien la page partenaire.)*

## Résidus de développement
- ~~**[P1] Numéro de version « brut ».**~~ ✅ **Fait** (`52f33f8`) — l'horodatage de dev retiré de
  l'affichage (« MatSafe Club »). Le marqueur interne de détection de mise à jour est conservé.
- **[P2] En-tête « Espace coach / MatSafe » + libellé photo.** `club.html` (panneau latéral) — l'intitulé
  est générique et l'aperçu de profil garde l'`aria-label` « Agrandir la photo du référent » alors que la
  photo a été retirée. → Nettoyer le libellé.

## États vides & remplissage
- **[P2] « Dernier nettoyage — » très vide.** `club.html` (accueil coach) — quand il n'y a pas encore de
  nettoyage, la carte n'affiche qu'un tiret et laisse un **grand vide**. → État vide plus clair
  (« Aucun nettoyage enregistré pour l'instant »).
- ~~**[P2] Carte « Faire un retour » trop haute.**~~ ✅ **Fait** (`fcb8c9f`) — `.tile.big` min-height
  290px → 200px, plus de grand vide avant « Commencer ». *(Version brute de Fighter aussi nettoyée.)*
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
  - **[DÉCISION 10/12/2026 — planning par club côté serveur.** À faire **après la revue Apple**.
    Objectif : plus aucune grille du Cube codée en dur servie à toutes les salles.
    **Périmètre** : `club.html` (planning coach), `valider.html` (rattachement cours↔nettoyage) et
    la refonte `app.html` (Emploi du temps — aujourd'hui alimenté par un planning d'**illustration de la
    Salle de démo**, en attendant le serveur).
    **Plan proposé** (à valider) :
    1. Table `club_schedule` (par `club_id` / `slug`) : `weekday` (0–6), `start_time`, `duration_min`,
       `discipline`, `level`, `intensity` (1–3), `zone` (ex. Tatami). Lecture publique par slug via une
       RPC `get_club_schedule(p_slug)`, écriture réservée au gérant (auth).
    2. Les clients lisent ce planning au lieu de la grille en dur ; `intensity`/`level` deviennent des
       **champs saisis** (plus de déduction depuis le nom du cours).
    3. Back-office gérant pour éditer le planning (ultérieur).
    - **SQL** : **additif uniquement** (nouvelle table + RPC, aucune donnée existante modifiée), **montré
      et validé avant exécution**, **jamais** pendant la revue Apple, et **sans** toucher à la Salle de
      démo ni au compte `apple.review`.

## Scan — confort
- **[P3] Pas d'arrêt explicite du scan.** `scan.html` — une fois lancé, le bouton devient « Scan en
  cours… » ; le retoucher relance `getUserMedia`. → Ajouter un vrai bouton « Arrêter », éviter le
  redémarrage caméra.

## Mises à jour en direct (en attente d'une dépendance externe)
- **[EN ATTENTE] Capgo — mises à jour « en direct » (OTA) sans repasser par Apple.** Décision client
  (09/12/2026) : **attendre le support Capacitor 9** du plugin `@capgo/capacitor-updater` (officiellement
  Capacitor 4 → 8 à cette date). Revérifier avec `npm view @capgo/capacitor-updater peerDependencies`.
  Dès que la 9 est prise en charge : intégrer le plugin dans un build soumis à Apple (idéalement le build
  1.1), avec un canal `test` (iPhone du gérant) + `production`, et la **clé API hors dépôt** (secret).
  Règle Apple : uniquement du contenu web (HTML/JS/CSS), pas de code natif, pas de changement de finalité.
  Plan détaillé déjà établi (voir conversation).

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
