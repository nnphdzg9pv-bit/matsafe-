# Boutique — version 1.1 de l'appli

Branche `boutique-app` (créée à partir de `app-ios`). À fusionner **après** la publication de la 1.0.

## Ce qui change
- `www/gerant.html` : carte « Boutique » sur l'accueil gérant + écran Boutique (produits, panier, paiement, mes commandes).
- `www/boutique.js` (nouveau) : toute la logique de la boutique.
- `package.json` / `package-lock.json` : ajout du module `@capacitor/browser` (page de paiement Stripe dans une fenêtre Safari par-dessus l'appli).

## À faire sur le Mac pour construire la 1.1
```
npm install
npx cap sync ios
```
Puis construire dans Xcode comme d'habitude.

## Réglages serveur à faire le jour de la 1.1
- Supabase → Edge Functions → Secrets : `SHOP_ALLOWED_ORIGINS` = `https://matsafe.fr,https://www.matsafe.fr,capacitor://localhost` (remplace `null`).
- Vérifier `SHOP_SUCCESS_URL_APPLI` / `SHOP_CANCEL_URL_APPLI` (page affichée après le paiement).
- Stripe en mode réel (clé `sk_live_…` + nouveau webhook en mode réel) seulement quand tout est validé.

## Fiche App Store (1.1)
- Confidentialité : déclarer « Achats » (historique d'achats, lié à l'identité, non utilisé pour le suivi publicitaire).
- Note pour la revue Apple : « La boutique vend des produits physiques (produits d'entretien) livrés aux salles. Paiement par Stripe, conformément aux règles App Store 3.1.3(e) / 3.1.5. »
- Prévoir un compte gérant de démonstration et un produit test pour la revue.

## Test sur iPhone (TestFlight)
1. Espace gérant → Boutique → choisir 1 produit test → Payer par carte.
2. La fenêtre Stripe s'ouvre par-dessus l'appli ; carte test `4242 4242 4242 4242`.
3. Fermer la fenêtre → la commande passe à « Payée » en quelques secondes.
