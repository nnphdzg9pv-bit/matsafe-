# MatSafe — application iPhone (à faire sur ton Mac)

Ce dossier `app-ios/` est l'**application MatSafe** : une seule appli qui montre
l'interface **Fighter** (adhérent) ou **Club** (coach / gérant) selon le rôle choisi.
Elle « emballe » le code web existant avec **Capacitor** (aucune réécriture).

> Rien ici ne touche aux apps du Cube en ligne : c'est une copie, dans une branche séparée.

## Ce qu'il te faut une seule fois
1. **Node.js** (le moteur qui prépare l'appli) — installe la version « LTS » depuis https://nodejs.org (bouton de gauche), puis redémarre le Terminal.
2. **Xcode** — tu l'as déjà (27.2).
3. Un **identifiant Apple** (gratuit) suffit pour tester sur ton propre iPhone. Le compte Apple Developer (99 $/an) ne sert qu'au moment de publier sur l'App Store.

## Lancer l'appli sur ton iPhone (étapes)
Ouvre le **Terminal** et copie-colle ces lignes, une par une :

```bash
cd chemin/vers/le/projet/app-ios     # place-toi dans ce dossier
npm install                          # télécharge les composants (1 fois)
npm run assets                       # génère l'icône et l'écran de démarrage MatSafe
npx cap add ios                      # crée le projet iPhone (1 fois)
npx cap sync ios                     # copie l'appli dans le projet iPhone
npx cap open ios                     # ouvre Xcode
```

Dans **Xcode** (qui vient de s'ouvrir) :
1. En haut, choisis ton **iPhone** (branché en USB) comme destination.
2. Clique sur le projet « App » à gauche → onglet **Signing & Capabilities** → coche **Automatically manage signing** → choisis ton **équipe** (ton identifiant Apple).
3. Clique sur le bouton **▶ (Run)**. L'appli s'installe et se lance sur ton iPhone.
   - La première fois, iPhone demandera d'« autoriser le développeur » :
     Réglages → Général → VPN et gestion de l'appareil → autorise ton compte.

## Quand tu modifies l'appli plus tard
À chaque changement du contenu web, refais :
```bash
npx cap sync ios
```
puis relance avec ▶ dans Xcode.

## Ce qui est déjà en place
- Écran d'accueil MatSafe (choix du rôle : adhérent / coach-gérant).
- Fighter et Club embarqués dans l'appli (copies).
- Icône + écran de démarrage MatSafe (rouge #C83F32, « M » / « MATSAFE »).

## Ce qui vient ensuite (prochaines étapes, avec ton accord)
- Scan QR intégré + compatibilité des QR déjà imprimés (`…/valider.html?z=…`).
- Connexion coach/gérant + rôles (changements Supabase montrés avant d'être appliqués).
- Notifications (nouveau message, nettoyage en retard) — nécessite le compte Apple Developer.
- Préparation App Store (captures, description, confidentialité).
