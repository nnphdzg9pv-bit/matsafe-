# MatSafe — Checklist de test (iPhone / Simulateur)

> Phase 1 : vérifier que **tous les parcours fonctionnent**. Coche chaque case.
> Si une case échoue, note le numéro à côté — on corrigera.

## Avant de commencer
- **Salle de test** : sur l'accueil, touche la pastille du nom de salle et entre **`demo-matsafe`**.
  Ne teste **jamais** avec la salle du Cube.
- **Compte gérant de démo** : `apple.review@matsafe.fr` (mot de passe communiqué à part, hors dépôt).
- ⚠️ **Simulateur = pas de caméra.** Sur le simulateur iOS, le scan par caméra **ne peut pas**
  fonctionner (aucune caméra) : l'appli affiche « Caméra indisponible » et ouvre la **saisie manuelle**.
  C'est le comportement attendu. Le **scan par caméra se teste sur un vrai iPhone**.

---

## 1. Installation & lancement
- [ ] **1.1** L'appli se lance sans écran blanc ni crash.
- [ ] **1.2** Premier lancement : l'écran d'accueil de bienvenue (rouge, « Commencer ») s'affiche **une seule fois**.
- [ ] **1.3** Après « Commencer », l'écran de choix du rôle s'affiche.
- [ ] **1.4** Le logo MATSAFE s'affiche net (clair) ; en mode sombre, le logo passe en blanc.

## 2. Accueil & navigation
- [ ] **2.1** Les deux cartes sont visibles : **Je suis adhérent** / **Coach / Gérant**.
- [ ] **2.2** La pastille de salle affiche bien **Salle de démo** après avoir entré `demo-matsafe`.
- [ ] **2.3** Le bouton **Scanner un QR du tatami** ouvre l'écran de scan.
- [ ] **2.4** Les liens **Aide** et **À propos** en bas s'ouvrent et reviennent en arrière.
- [ ] **2.5** Après avoir choisi un rôle, le bandeau **« Reprendre en tant que… »** apparaît au retour sur l'accueil.
- [ ] **2.6** Le petit bouton rouge **« M »** (haut-droite) ramène à l'accueil depuis Fighter et Club.

## 3. Adhérent (MatSafe Fighter)
- [ ] **3.1** Accueil → **Je suis adhérent** ouvre Fighter, titre **MATSAFE FIGHTER** + nom de la salle.
- [ ] **3.2** Carte **Infos du club** visible (vide = « Aucune info publiée… »).
- [ ] **3.3** Carte **Dernier nettoyage** visible (vide = « En attente du premier nettoyage »).
- [ ] **3.4** **Faire un retour à mon club** → « Commencer » ouvre le formulaire de retour.
- [ ] **3.5** Envoyer un retour (ressenti + type + message) → confirmation affichée.
- [ ] **3.6** **Suivre mes retours** affiche le(s) retour(s) envoyé(s) depuis cet appareil.
- [ ] **3.7** Carte **santé / avis médical** (Kry) : le bouton ouvre le lien partenaire (ou « bientôt » si non configuré).
- [ ] **3.8** La barre d'onglets du bas fonctionne (chaque onglet change d'écran).

## 4. Coach (espace équipe — MatSafe Club)
- [ ] **4.1** Accueil → **Coach / Gérant** → **Je suis coach — espace équipe** ouvre Club.
- [ ] **4.2** Accueil Club : **Bonjour !**, tuile **série de nettoyage**, dernier nettoyage.
- [ ] **4.3** Barre du bas : **Accueil / Planning / Retours / Infos / Plus** changent bien d'écran.
- [ ] **4.4** **Plus** ouvre : **Série de nettoyage** et **Historique**.
- [ ] **4.5** **Planning** affiche la semaine ; un créneau peut être ouvert.
- [ ] **4.6** **Retours** affiche les retours adhérents (et la pastille de compteur si présents).
- [ ] **4.7** **Réglages** → **Équipe autorisée à valider** (Gérer) et **Authentification du poste**.

## 5. Gérant (espace gérant)
- [ ] **5.1** Accueil → **Coach / Gérant** ouvre l'écran **Connexion gérant**.
- [ ] **5.2** Connexion avec le compte de démo → **tableau de bord gérant**.
- [ ] **5.3** Le bandeau affiche **Salle : Démo MatSafe · rôle Direction** et « Bonjour, … ».
- [ ] **5.4** **Équipe** : ajouter un coach (nom + rôle) → il apparaît dans la liste.
- [ ] **5.5** **Retirer** un coach → confirmation, puis il disparaît de la liste.
- [ ] **5.6** **Ouvrir l'espace Club** bascule vers l'interface Club.
- [ ] **5.7** **Se déconnecter** ramène à l'écran de connexion.

## 6. Activation d'un coach (QR à usage unique)
> Sur la **démo**, le poste **doit être activé** pour que l'espace Club affiche les données
> (c'est voulu : l'activation est réellement testée). Deux façons d'activer le poste :
> **Scanner** (code/QR) **ou** **Club → Réglages → Authentification du poste → Activer**
> (choisir le membre + saisir le code). *(Sur le Cube, mode pilote : cet écran reste masqué.)*

- [ ] **6.1** Gérant → **Activer un coach** → choisir un membre → **Générer le QR**.
- [ ] **6.2** Le **QR** s'affiche + un **code de secours à 6 chiffres** + un **compte à rebours (10 min)**.
- [ ] **6.3** **Régénérer** produit un nouveau code (l'ancien ne doit plus marcher).
- [ ] **6.4** Le compte à rebours passe en rouge sous 1 min, puis **« Expiré »** à 0.
- [ ] **6.5** **Sur le simulateur** : côté coach, **Scanner → Saisir le code à la main** → entrer les 6 chiffres
      → message **« Accès activé — … »** et le poste est relié.
- [ ] **6.6** **Sur un vrai iPhone** : côté coach, **Scanner** vise le QR → même résultat qu'en 6.5.
- [ ] **6.7** **Usage unique** : réutiliser le même code/QR une 2ᵉ fois → **refusé**.
- [ ] **6.8** **Bascule de salle** : activer avec un QR d'une autre salle fait **basculer l'affichage** sur cette salle.
- [ ] **6.9** Après activation, dans **Réglages → Authentification du poste**, le statut indique le poste **activé**.

## 7. Validation d'un nettoyage (QR tatami)
- [ ] **7.1** **Scanner → Saisir le code à la main** → entrer `demo-matsafe-tatami-0001`
      → la page **Valider un nettoyage** s'ouvre sur **Tatami**.
- [ ] **7.2** Choisir **qui a nettoyé** (un membre ou « Intervenant extérieur ») → **Valider**.
- [ ] **7.3** Écran de confirmation : **Nettoyage enregistré** + heure.
- [ ] **7.4** **Sur un vrai iPhone** : scanner un **QR imprimé** (`…/valider.html?z=…`) ouvre la même validation.
- [ ] **7.5** De retour côté adhérent/coach, le **dernier nettoyage** et la **série** se mettent à jour.
- [ ] **7.6** Un **QR non MatSafe** (autre site) affiche « QR non MatSafe » sans rien ouvrir.

## 8. Scan — comportement technique
- [ ] **8.1** Premier scan sur iPhone : iOS demande l'autorisation **caméra** (texte MatSafe).
- [ ] **8.2** Autorisation refusée → l'appli propose la **saisie manuelle** (ne bloque pas).
- [ ] **8.3** Bouton **Retour** (haut-gauche) revient à l'accueil.

## 9. Multi-salles
- [ ] **9.1** Changer de salle via la pastille de l'accueil met à jour le nom affiché.
- [ ] **9.2** Revenir sur `demo-matsafe` réaffiche bien la salle de démo partout.

## 10. Compte (exigence Apple)
- [ ] **10.1** Gérant → **Supprimer mon compte** demande une confirmation.
- [ ] **10.2** (⚠️ destructif — **ne pas** exécuter sur le compte de démo Apple) vérifier seulement que l'option existe et affiche l'avertissement d'irréversibilité.

---

### Notes de test (à remplir)
- Appareil / iOS :
- Build (date) :
- Cases en échec :
