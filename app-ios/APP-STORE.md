# MatSafe — à coller dans App Store Connect

> Document de référence : tout est déjà rédigé et vérifié. Copie-colle directement dans App Store Connect.
>
> ℹ️ Le **mot de passe du compte de démonstration n'est pas stocké ici** (dépôt public). Il est communiqué à part. Reporte-le dans App Store Connect au moment de la soumission.

---

## 1. Identité de l'app
- **Nom** : MatSafe
- **Identifiant (bundle id)** : `fr.matsafe.app`
- **Langue principale** : Français (France)
- **Catégorie** : Sport

## 2. Sous-titre (30 caractères max)
```
Hygiène des sports de combat
```

## 3. Texte promotionnel (170 caractères max)
```
Suivez la propreté de votre salle : nettoyages validés par QR code, visibles de tous. Pour les adhérents, les coachs et la direction.
```

## 4. Mots-clés (100 caractères max, séparés par des virgules)
```
hygiène,nettoyage,tatami,club,combat,judo,jjb,mma,lutte,grappling,coach,salle,QR
```

## 5. Description
```
MatSafe accompagne les clubs de sports de combat dans le suivi de la propreté de leurs
salles. Les nettoyages sont validés par QR code et visibles de tous : adhérents, coachs
et direction.

POUR LES ADHÉRENTS
• Consultez l'état de propreté des zones de votre salle : tatamis (ou surface de combat),
  vestiaires, douches, sanitaires, matériel partagé, accueil et parties communes,
  zone de premiers secours.
• Retrouvez les infos de votre club : actualités, échéances, compétitions.
• Accédez à un lien vers un service de téléconsultation assuré par un partenaire externe
  (Kry). Service facultatif, soumis aux conditions du partenaire.

POUR LES COACHS ET LA DIRECTION
• Validez un nettoyage en scannant le QR code de la zone.
• Suivez l'historique des nettoyages et la régularité.
• Gérez votre équipe et activez l'accès de vos coachs avec un QR code à usage unique.
• Publiez des informations à destination de vos adhérents.

RESPECT DE LA VIE PRIVÉE
• La caméra sert uniquement à lire les QR codes. Aucune photo n'est enregistrée ni
  transmise.
• Nous ne revendons pas vos données.

MatSafe est édité par MatSafe SASU.
```

## 6. URL de la politique de confidentialité
```
https://nnphdzg9pv-bit.github.io/matsafe-/docs/confidentialite.html
```

## 7. Captures d'écran
Fichiers envoyés dans la conversation. Téléverser **le jeu 6,9″ (1320×2868)** — obligatoire —
et, si proposé, le jeu 6,7″ (1290×2796). Ordre recommandé :

1. **Accueil** — « Le suivi d'hygiène de votre club »
2. **Adhérent** — « La propreté de votre salle, en un coup d'œil »
3. **Scanner** — « Validez un nettoyage en un scan »
4. **Coach** — « Pilotez l'hygiène de votre club »
5. **Activer un coach** — « Activez vos coachs avec un QR à usage unique »

## 8. Informations pour l'examen Apple (App Review Information)

### Compte de démonstration (salle de démo uniquement — aucune donnée réelle)
- **Email** : `apple.review@matsafe.fr`
- **Mot de passe** : voir mes notes (communiqué séparément — non stocké dans le dépôt)

### Notes pour le testeur (à coller dans « Notes », en anglais)
```
MatSafe helps combat-sports clubs track the cleanliness of their rooms. Cleanings are
validated by scanning a QR code. From the home screen you choose one of two sides:
"Adhérent" (member) or "Coach / Gérant" (coach / manager).

USE THE DEMO CLUB (test data only — no real club data)
Tap the club-name chip, then tap "Salle de démo" — one tap, no code to type.
(The member side also opens on the demo club by default. The code demo-matsafe
can still be typed in the "Autre salle" field if needed.)

DEMO MANAGER ACCOUNT (test club only)
Home screen → "Je suis coach / gérant" → "Espace gérant" → log in with:
  Email:    apple.review@matsafe.fr
  Password: (see my private notes)

HOW TO TEST ON A SINGLE DEVICE
1) Member side: home screen → "Adhérent". Browse the club's cleanliness status and
   info. No login required (anonymous).
2) Manager side: home screen → "Coach / Gérant" → "Espace gérant" → log in (above).
   You can manage the team and activate a coach.
3) Activate a coach (single device): "Espace gérant" → "Activer un coach" → pick a
   member → "Générer le QR". A 6-digit backup code is shown. Then go to
   "Scanner un QR" → "Saisir le code à la main" → enter that 6-digit code. The device
   is activated as that coach. The QR/code is single-use and expires after 10 minutes.
4) Cleaning validation (QR): "Scanner un QR" → "Saisir le code à la main" → enter:
   demo-matsafe-tatami-0001  → the cleaning validation screen opens.
   (Printed room QR codes also work with the camera.)

CAMERA
The camera is used only to scan MatSafe QR codes (cleaning validation and coach
activation). No photos are taken, stored or transmitted.

ACCOUNT DELETION
Managers can request account deletion in-app: "Espace gérant" → "Supprimer mon
compte" → confirm. The app submits the request, signs the user out, and shows
"Votre demande a été prise en compte". The account and its data are then deleted
by MatSafe.

TELECONSULTATION
The member side links to a teleconsultation service provided by an external partner
(Kry). It is optional and governed by the partner's own terms. MatSafe does not
transmit or store health data.

PRIVACY POLICY
https://nnphdzg9pv-bit.github.io/matsafe-/docs/confidentialite.html
```

## 9. Confidentialité de l'app (questionnaire « App Privacy »)

**L'app collecte-t-elle des données ? → OUI**

Pour chaque type, cocher comme suit. Finalité : **Fonctionnement de l'app** (App Functionality).
**Aucune** donnée n'est utilisée pour le **suivi/tracking**, ni partagée avec des courtiers en données, ni utilisée pour la publicité.

| Type de donnée (Apple) | Collecté ? | Lié à l'identité | Finalité |
|---|---|---|---|
| Coordonnées → **Adresse e-mail** | Oui | Oui | Fonctionnement de l'app (comptes gérants) |
| Coordonnées → **Nom** (nom affiché / rôle) | Oui | Oui | Fonctionnement de l'app |
| Identifiants → **ID utilisateur** | Oui | Oui | Fonctionnement de l'app (session) |
| Identifiants → **ID appareil** | Oui | Oui | Fonctionnement de l'app (liaison appareil) |
| Contenu utilisateur → **Autre contenu** (validations de nettoyage, infos et retours du club) | Oui | Oui | Fonctionnement de l'app |
| Données d'utilisation → **Interaction avec le produit** (statistiques internes minimales) | Oui | Oui | Fonctionnement de l'app |

**Non collecté** : localisation, santé/forme, informations financières, contacts du téléphone,
historique de navigation/recherche, **photos/vidéos** (la caméra ne sert qu'à lire les QR,
aucune photo enregistrée), identifiants publicitaires, données sensibles, achats, audio.

**Suivi (Tracking)** : **Non** (aucune donnée utilisée pour suivre l'utilisateur entre apps/sites ;
aucun identifiant publicitaire).

---

## 10. Rappels techniques (pour la soumission depuis le Mac)
- Icône + écran de lancement : `npm run assets` (génère depuis `assets/`).
- Autorisation caméra : `npm run ios:perms` (après `npx cap add ios`).
- Build : Xcode → Product → Archive → Distribute → App Store Connect → Upload.
- Prérequis bloquant pour publier : **compte Apple Developer (99 $/an)**.

---

## 11. Réponse au Resolution Center (build 3 — si le build 2 a été rejeté)

> À coller dans le **Resolution Center** d'App Store Connect en répondant au rejet.
> Rédigée pour un rejet **Guideline 5.1.1(v) — Account deletion**. Si le motif réel
> était différent, adapter le 1er paragraphe.

```
Hello, and thank you for your review.

This build (version 1.0, build 3) adds an in-app account deletion option for
manager accounts, addressing Guideline 5.1.1(v).

How to find and test it:
1. From the home screen, choose "Coach / Gérant", then "Espace gérant".
2. Sign in with the demo manager account (see App Review Information):
   Email:    apple.review@matsafe.fr
   Password: (provided in App Review Information)
3. On the manager dashboard, tap "Supprimer mon compte" (Delete my account),
   then confirm in the dialog.
4. The app submits the deletion request, signs the user out, and shows
   "Votre demande a été prise en compte" (your request has been received).

Notes:
- Only manager accounts are account-based. The member side ("Adhérent") is
  anonymous and requires no account, so it has nothing to delete.
- Tapping "Supprimer mon compte" initiates deletion from within the app; the
  account and its associated data are then permanently deleted by MatSafe.

To browse test content without a real club, use the demo club: on the home
screen tap the club-name chip, then tap "Salle de démo" (one tap, no code to
type).

Thank you — please let us know if you need anything else.
```
