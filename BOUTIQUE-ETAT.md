# Boutique & stock MatSafe : état du projet

> Document de reprise. Dernière mise à jour : 08/12/2026.
> Convention : **[FAIT]** vérifié · **[À FAIRE]** · **[TEMPORAIRE]** réglage à retirer · **[DÉCISION]** choix acté.

---

## 1. Le besoin (rappel)

- MatSafe achète son stock (ex. palette de 126 bidons de 5 L) et le revend aux clubs.
- Les gérants commandent depuis l'appli MatSafe Club **et** depuis matsafe.fr : une seule boutique, une seule base (Supabase).
- Paiement Stripe (pas d'achat intégré Apple : produit physique).
- Paiement validé → stock décrémenté ; annulation / remboursement → remise en stock ; tout mouvement est tracé.
- Les clubs voient seulement « Disponible » ou un délai, jamais le chiffre du stock.
- V2 : prévisions de consommation par club + alertes de rachat de palette.
- Tout est visible dans le CRM MatSafe.

## 2. Règles de travail (du client)

- Rien dans Supabase sans montrer le SQL exact avant.
- Aucune clé Stripe secrète dans le code. **Le dépôt GitHub est public.**
- Ne pas toucher au site matsafe.fr ni aux QR du Cube sans accord.
- Expliquer sans jargon, en français.

## 3. Décisions prises

- **[DÉCISION]** Pas de précommande : un produit épuisé ne peut pas être commandé (affiché « Épuisé, de retour dans environ N jours »).
- **[DÉCISION]** Le stock est **bloqué au clic sur « Payer »** (35 min), puis décompté au paiement, ou rendu si le paiement est abandonné.
- **[DÉCISION]** Remboursement : avant expédition → remise en stock automatique. Après expédition → signalé dans le CRM, remise en stock seulement au clic « Retour reçu ».
- **[DÉCISION]** Seuls les gérants (rôle `club_direction` dans `club_members`) peuvent commander.
- **[DÉCISION]** Paiement V1 : carte, Apple Pay, Google Pay (pas de SEPA).
- **[DÉCISION]** Le CRM reste la page Claude privée « MatSafe CRM » (onglet Boutique ajouté).

---

## 4. Ce qui est fait

### Supabase (projet « Matsafe Club app », `enhyrejspgjywnqgmoth`)

- **[FAIT]** Migration `shop_v1_boutique_stock` appliquée (08/12) : 9 tables `shop_…`, règles, fonctions, droits.
  SQL : `supabase/migrations/shop_v1_boutique_stock.sql`.
- **[FAIT]** Migration `shop_v1_fix_record_refund` appliquée (08/12) : une 2e notification Stripe pour le même remboursement ne change plus rien.
  SQL : `supabase/migrations/shop_v1_fix_record_refund.sql`.
- **[FAIT]** Aucune table existante modifiée (appli et QR non touchés).
- **[FAIT]** Droits vérifiés : visiteur anonyme → rien ; compte connecté → seulement `shop_catalog()` et `shop_my_orders()` ; écritures → serveur et CRM uniquement.
- **[FAIT]** Garanties testées (base locale jetable, supprimée) : pas de stock négatif, 2 commandes simultanées (une acceptée, une refusée avant paiement), 40 commandes simultanées (33 × 3 = 99 réservés, 7 refusées), notification Stripe en double (décompte une seule fois), journal non effaçable, coach refusé, club A ne voit pas les commandes du club B.

Tables : `shop_products` (catalogue), `shop_stock` (un compteur par produit : en stock / bloqués),
`shop_purchases` (palettes fournisseur), `shop_club_accounts` (facturation / livraison),
`shop_orders`, `shop_order_lines`, `shop_payments`, `shop_stripe_events` (anti-doublon),
`shop_stock_movements` (journal, non modifiable).

### Fonctions serveur (Edge Functions), en ligne depuis le 08/12

- **[FAIT]** `shop-checkout` (connexion obligatoire) : vérifie le gérant, crée la commande, bloque le stock, ouvre la page Stripe avec les prix lus dans la base. Code : `supabase/functions/shop-checkout/index.ts`.
- **[FAIT]** `stripe-webhook` (sans connexion, protégé par la signature Stripe) : paiement → `shop_mark_paid`, expiration → `shop_release`, remboursement → `shop_record_refund`. Code : `supabase/functions/stripe-webhook/index.ts`.
- **[FAIT]** Essais de sécurité : webhook sans signature / fausse signature → refusé ; checkout sans connexion ou avec la seule clé publique → « Connexion requise ».
- **[FAIT]** Contrôle de signature testé sur 6 cas (bonne, rotation, corps modifié, mauvais secret, trop ancienne, vide).

### Données de test

- **[FAIT]** Produit `TEST-1EUR` « TEST paiement (ne pas commander) » : 0,83 € HT = 1,00 € TTC, max 3 par commande, **stock 10** (réception de test tracée au journal).

### CRM

- **[FAIT]** Onglet **Boutique** ajouté à la page Claude « MatSafe CRM » : compteurs, commandes (préparée / expédiée / livrée, annulation avec remise en stock, retour reçu, « marquer traité »), stock (palette commandée / reçue, correction d'inventaire), journal, paiements. Les 5 onglets existants sont inchangés.
- **[À VÉRIFIER]** L'affichage de l'onglet n'a pas pu être contrôlé dans un navigateur depuis la session : à confirmer par le client à l'ouverture.

### Page de test

- Fichier `matsafe-boutique-test.html` (envoyé au client, pas dans le dépôt) : connexion gérant, catalogue, panier, paiement, « mes commandes ». Contient seulement la clé **publique** du projet.

---

## 5. Test de paiement : PAS ENCORE ABOUTI

- **[MISE À JOUR]** Le client a précisé ensuite qu'il **n'avait pas encore fait le test** via `matsafe-boutique-test.html` : l'absence de commande est donc normale. Les hypothèses ci-dessous ne servent que si le test échoue. Vérification Stripe (clé `sk_test_`, Mode test, webhook) : **non encore communiquée**.
- **[CONSTAT 08/12, ~15h20 UTC]** Rien n'est arrivé côté Supabase :
  aucune commande dans `shop_orders`, aucun paiement, aucune notification Stripe, stock toujours **10 / 0**,
  et **aucun appel** à `shop-checkout` ni à `stripe-webhook` dans les journaux depuis 15h00 UTC.
- Comme une commande est créée dans la base **avant** l'ouverture de la page Stripe, un paiement fait via la page de test aurait forcément laissé une commande. Le paiement constaté par le client n'est donc pas passé par notre chemin. Hypothèses à vérifier :
  1. paiement fait ailleurs (lien ou produit créé directement dans le tableau de bord Stripe, autre compte Stripe) ;
  2. page de test jamais arrivée jusqu'à Stripe (réglage `SHOP_ALLOWED_ORIGINS` absent → message « Le service ne répond pas ») ;
  3. secrets `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` non enregistrés dans le bon projet Supabase.
- **[À FAIRE]** Demander au client : où exactement il a payé (capture), le numéro de commande « MS-2026-… » affiché par la page de test, et vérifier dans Stripe → Développeurs → Webhooks que l'adresse est bien
  `https://enhyrejspgjywnqgmoth.supabase.co/functions/v1/stripe-webhook`.
- Puis refaire le test : paiement (stock 10 → 8, une seule ligne « vente », paiement enregistré), abandon (bidon rendu après ~31 min), remboursement depuis Stripe (stock revient, commande « remboursée »).

---

### Simulation sur la vraie base (08/12, annulée à la fin, rien conservé)

- **[FAIT]** Scénario rejoué dans un bloc annulé (« SIMULATION_ANNULEE ») sur le projet réel, compte gérant du Cube Fight Club :
  départ 10/0 → commande de 2 (2,00 € TTC) : 10/2 bloqués → paiement : 8/0, statut « payée », 1 paiement, 1 seule vente au journal →
  même notification : « déjà traité » → autre notification : « déjà payée » → abandon d'une commande de 1 : 8/1 puis rendu 8/0 →
  remboursement total avant expédition : 10/0, « remboursée » → 2e avis du même remboursement : « déjà enregistré » →
  commande de 4 (max 3) : refusée.
- **[FAIT]** Vérifié après coup : 0 commande, 0 paiement, 0 notification, stock 10/0 (tout a été annulé).
- Effet visible : les numéros de commande MS-2026-00001 à 00003 ont été consommés par la simulation ; la première vraie commande portera le numéro **MS-2026-00004**.
- **Reste non testé** : la partie Stripe (page de paiement, notifications réelles, signature). Elle demande un paiement fait par le client sur un **ordinateur** (la page de test ne fonctionne pas sur iPhone). Le client ne connaissait pas son mot de passe : il peut en définir un lui-même dans Supabase → SQL Editor (voir la conversation), ou attendre l'onglet Boutique de l'appli.

## 6. Réglages TEMPORAIRES à retirer

### `SHOP_ALLOWED_ORIGINS = null`  **[TEMPORAIRE]**

Sert uniquement à la page de test ouverte depuis l'ordinateur (le navigateur se présente alors sous le nom « null »).
À remplacer dès que la vraie page boutique existe.

**Comment le remplacer (dans Supabase, par le client) :**
1. supabase.com → projet **Matsafe Club app** → **Edge Functions** → **Secrets**.
2. Repérer `SHOP_ALLOWED_ORIGINS` → modifier (ou supprimer puis recréer).
3. Nouvelle valeur : `https://matsafe.fr,https://www.matsafe.fr`
   (adresses exactes séparées par une virgule, sans espace, sans « / » final ; ajouter seulement les adresses réellement utilisées).
4. Enregistrer. Effet immédiat, sans redéploiement.

**L'appli (CORRIGÉ après lecture du code) :** l'appli est une appli Capacitor : ses pages tournent dans une vue web dont l'adresse sur iPhone est `capacitor://localhost`. Ses appels à `shop-checkout` **sont donc soumis à ce réglage**. Il faut ajouter `capacitor://localhost` (et `http://localhost` si une version Android est publiée un jour).
Valeur finale recommandée : `https://matsafe.fr,https://www.matsafe.fr,capacitor://localhost`
(à mettre en place au plus tard avec la version 1.1 de l'appli ; la valeur `null` est retirée à ce moment-là).

Dans tous les cas, chaque commande exige la connexion d'un gérant : ce réglage n'est pas la protection principale.

### Adresses de retour Stripe  **[TEMPORAIRE]**

`SHOP_SUCCESS_URL_APPLI`, `SHOP_CANCEL_URL_APPLI`, `SHOP_SUCCESS_URL_SITE`, `SHOP_CANCEL_URL_SITE` = `https://matsafe.fr/` pour les tests.
À remplacer par les vraies pages de confirmation (page boutique du site ; lien de retour vers l'appli).

### Données de test  **[TEMPORAIRE]**

- Produit `TEST-1EUR` : à désactiver après les essais (`update shop_products set active = false where sku = 'TEST-1EUR';`, à montrer avant).
- Les commandes de test restent dans l'historique (journal non effaçable), reconnaissables au nom « TEST ».

---

## 7. Sécurité : clés et mode Stripe

- **[FAIT]** Aucune clé secrète dans le dépôt : recherche des formats `sk_live_`, `sk_test_`, `rk_live_`, `rk_test_`, `whsec_`, clé `service_role` → **aucun résultat** (08/12). Le code lit tout dans les secrets Supabase (`Deno.env`).
- La page de test et le CRM ne contiennent que la clé **publique** Supabase (prévue pour être visible).
- **Mode test Stripe : non vérifiable depuis la session** (les secrets ne sont pas lisibles, et Stripe n'est pas joignable d'ici). Pour le confirmer, le client vérifie :
  1. dans Supabase → Edge Functions → Secrets : `STRIPE_SECRET_KEY` a été créé avec une clé commençant par **`sk_test_`** ou **`rk_test_`** (jamais `sk_live_` / `rk_live_` à ce stade) ;
  2. dans Stripe : bouton **« Mode test »** activé en haut du tableau de bord, et le webhook créé **dans ce mode** ;
  3. au paiement, la page Stripe affiche le bandeau **« Mode test »** et accepte la carte 4242 4242 4242 4242.
- Une fois un vrai paiement test enregistré, l'identifiant de paiement en base commence par `pi_` et l'événement est visible dans Stripe en mode test.

---

## 8. Ce qui reste (plan)

### Version 1
1. **[À FAIRE]** Réussir le test de paiement de bout en bout (§5), puis abandon et remboursement.
2. **[FAIT 08/12, mode test]** Catalogue enregistré dans Supabase (aucun nom de fabricant affiché) :
   - `MS-DESINF-5L-EUCA` Désinfectant MatSafe 5 L Eucalyptus et `MS-DESINF-5L-PAMP` Désinfectant MatSafe 5 L Pamplemousse ;
   - 25,00 € HT, TVA 20 % (30,00 € TTC), max 10 bidons par commande, palette de 128, stock de départ 0, délai fournisseur 14 j + préparation 2 j.
   - ⚠️ **À valider avant la première vraie vente : le nom « Désinfectant MatSafe »** (produit en marque blanche Hagral). Ne pas vendre en réel tant que ce nom n'est pas validé.
   - Reste : retirer le produit `TEST-1EUR` après les tests (SQL à montrer avant).
3. **[À FAIRE]** Fiches de facturation / livraison des clubs (`shop_club_accounts`).
4. **[DÉCISION 08/12]** Onglet Boutique dans l'espace gérant de l'appli = **version 1.1**, publiée **après** la première version sur l'App Store.
   - Code de l'appli : dépôt `nnphdzg9pv-bit/matsafe-`, branche **`app-ios`**, dossier `app-ios/www` (`gerant.html` = espace gérant, `club.html` = coach, `fighter.html` = adhérent). Appli Capacitor 9, identifiant `fr.matsafe.app`.
   - **Ne pas modifier la branche `app-ios`** tant que la 1.0 n'est pas publiée.
   - **Ne jamais toucher au dossier `/docs`** (pages publiques des QR du Cube, sur une autre branche).
   - Travail préparé sur une branche séparée **`boutique-app`**, créée à partir de `app-ios`, après validation du plan par le client.
   - **[FAIT 08/12, en attente]** Onglet codé sur `boutique-app` (commit 405db0f) : carte « Boutique » + écran (produits, + / −, total TTC, « Payer par carte », Mes commandes). Paiement dans une fenêtre Safari par-dessus l'appli (module `@capacitor/browser`, option A choisie par le client). Testé dans un navigateur avec de fausses données : OK. Détails et étapes Mac dans `app-ios/BOUTIQUE-V1.1.md` sur cette branche. Reste : `npm install` + `npx cap sync ios` sur le Mac, test TestFlight.
   - À prévoir pour la 1.1 : `capacitor://localhost` dans `SHOP_ALLOWED_ORIGINS` ; mise à jour de la fiche App Store (confidentialité : « Achats / historique d'achats » ; note pour la revue Apple : produits physiques payés via Stripe, hors achat intégré).
5. **[À FAIRE, avec accord]** Page Boutique sur matsafe.fr (connexion gérant, même fonction `shop-checkout`, canal « site »).
6. **[À FAIRE]** Activer le filet de sécurité pg_cron (rend toutes les 10 min les réservations expirées si Stripe n'a pas prévenu), voir section 19 du SQL de migration (à montrer avant).
7. **[À FAIRE]** Frais de livraison / transporteur, CGV, mentions légales, factures (option Stripe `SHOP_STRIPE_INVOICES=1`, payante).
8. **[À FAIRE]** Passage en réel : clés `live`, webhook en mode réel, retirer les réglages temporaires (§6).

### Version 2
9. Prévision par club (fréquence des commandes + nettoyages validés `cleaning_validations`, coefficient « nettoyages par bidon » à fixer par le client) → suggestion « pensez à recommander » dans l'appli.
10. Alerte de rachat de palette (stock disponible + palettes attendues ≤ seuil ou consommation prévue pendant le délai fournisseur), vérification quotidienne, onglet Alertes du CRM (+ e-mail si souhaité).

### À noter (hors boutique, signalé par le contrôle de sécurité Supabase)
- 30 fonctions existantes de l'appli exécutables sans connexion, connexion anonyme activée, protection contre les mots de passe divulgués désactivée : antérieurs à la boutique, non modifiés, à revoir séparément si souhaité.
- `platform_admins` est vide : le compte du client n'est pas admin MatSafe (utile pour une future page d'administration avec connexion).

---

## 9. Limites rencontrées dans la session

- Stripe (checkout, API, docs) n'est pas joignable depuis l'environnement de travail.
- La création d'un compte de test et l'écriture de secrets Supabase par l'assistant ont été bloquées par la sécurité de la session : ces actions restent au client.
