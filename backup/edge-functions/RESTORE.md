# Sauvegarde des fonctions Edge — AVANT Phase QR (usage unique)

Date : 2026-12-03
Projet Supabase : enhyrejspgjywnqgmoth (eu-west-1)

## Versions sauvegardées (état live au moment de la sauvegarde)
- `activation-generate` : version 3 — fichier `activation-generate.index.ts`
- `activation-redeem`   : version 3 — fichier `activation-redeem.index.ts`
- partagé               : `_shared.util.ts` (NON modifié par la Phase QR)

Ces fichiers sont le code EXACT qui tournait avant le déploiement de la
Phase « QR d'activation à usage unique ».

## Revenir en arrière (rollback)
Dis simplement : « reviens à la sauvegarde des fonctions d'activation ».
Je redéploie alors `activation-generate` et `activation-redeem` depuis ces
deux fichiers (entrypoint `source/index.ts` + `_shared/util.ts`), ce qui les
ramène à l'identique de la version 3. Les colonnes SQL ajoutées
(`member_id`, `single_use`, `used_at`, `used_by`) peuvent rester sans gêne :
l'ancien code ne les lit pas. Si tu veux aussi les retirer, demande-le.
