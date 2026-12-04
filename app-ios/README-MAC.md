# MatSafe — application iPhone (à faire sur ton Mac)

Ce dossier `app-ios/` est l'**application MatSafe** : une seule appli qui montre
l'interface **Fighter** (adhérent) ou **Club** (coach / gérant) selon le rôle choisi.
Elle « emballe » le code web existant avec **Capacitor** (aucune réécriture).

> Rien ici ne touche aux apps du Cube en ligne : c'est une copie, dans une branche séparée.

## Ce qu'il te faut une seule fois
1. **Node.js version 24 (ou plus récente)** — le moteur qui prépare l'appli.
   Installe-le depuis https://nodejs.org (prends la version « LTS » la plus récente,
   elle doit être au moins la **24**), puis redémarre le Terminal.
2. **Xcode** — tu l'as déjà (27.2).
3. Un **identifiant Apple** (gratuit) suffit pour tester sur ton propre iPhone.
   Le compte Apple Developer (99 $/an) ne sert qu'au moment de publier sur l'App Store.

## Lancer l'appli sur ton iPhone (étapes)
Ouvre le **Terminal** et copie-colle ces lignes, une par une :

```bash
cd chemin/vers/le/projet/app-ios     # place-toi dans ce dossier
npm install                          # télécharge les composants (1 fois)
npm run assets                       # génère l'icône et l'écran de démarrage MatSafe
npx cap add ios                      # crée le projet iPhone (1 fois)
npm run ios:perms                    # pose l'autorisation caméra (texte MatSafe)
npx cap sync ios                     # copie l'appli dans le projet iPhone
npx cap open ios                     # ouvre Xcode
```

Dans **Xcode** (qui vient de s'ouvrir) :
1. En haut, choisis ton **iPhone** (branché en USB) comme destination.
2. Clique sur le projet « App » à gauche → onglet **Signing & Capabilities** →
   coche **Automatically manage signing** → choisis ton **équipe** (ton identifiant Apple).
3. **Autorisation caméra** : déjà posée automatiquement par `npm run ios:perms`
   (texte montré à l'utilisateur : *« MatSafe utilise la caméra uniquement pour scanner les QR codes MatSafe. »*).
   Pour vérifier dans Xcode : onglet **Info** du projet « App » → la ligne
   **« Privacy - Camera Usage Description »** doit être présente.
   (Sans ce texte, Apple refuse l'accès caméra et le scan ne démarre pas.)
4. Clique sur le bouton **▶ (Run)**. L'appli s'installe et se lance sur ton iPhone.
   - La première fois, iPhone demandera d'« autoriser le développeur » :
     Réglages → Général → VPN et gestion de l'appareil → autorise ton compte.

## Quand tu modifies l'appli plus tard
À chaque changement du contenu web, refais :
```bash
npx cap sync ios
```
puis relance avec ▶ dans Xcode.

## Ce qui est déjà en place
- Écran d'accueil MatSafe (choix du rôle : adhérent / coach-gérant) avec le **vrai logotype**
  (rouge en mode clair, blanc en mode sombre).
- **Icône + écran de démarrage** MatSafe (icône rouge au « M », splash crème au logo rouge /
  splash sombre au logo blanc).
- Fighter et Club embarqués dans l'appli (copies).
- **Scan QR intégré** (bouton « Scanner un QR du tatami » sur l'accueil et écran `scan.html`) :
  - utilise l'appareil photo via la WebView et un décodeur QR intégré (jsQR) — **sans plugin natif ni CocoaPods**, compatible Swift Package Manager ;
  - **reconnaît les QR déjà imprimés** (`…/valider.html?z=…` et `…/q/…`) et ouvre
    directement la validation du nettoyage, sans rien changer aux QR existants ;
  - repli par saisie manuelle du code si besoin.

## Ce qui vient ensuite (prochaines étapes, avec ton accord)
- Connexion coach/gérant + rôles (changements Supabase montrés **avant** d'être appliqués).
- Parcours « rejoindre un club » côté adhérent (une fois le format du QR club confirmé).
- Notifications (nouveau message, nettoyage en retard) — nécessite le compte Apple Developer.
- Préparation App Store (captures, description, confidentialité).

## Détails techniques (pour information)
- Capacitor **9** (dernière version stable). Plugins : App, Preferences, SplashScreen,
  StatusBar. Le scan QR est fait **dans la WebView** (caméra + jsQR), **sans plugin natif**
  (compatible Swift Package Manager, pas besoin de CocoaPods).
- `appId` : `fr.matsafe.app` · `appName` : `MatSafe` · dossier web : `www/`.
- Aucun mot de passe ni clé secrète dans le code (les pages utilisent uniquement la clé
  **publique** Supabase, comme les apps web actuelles).
