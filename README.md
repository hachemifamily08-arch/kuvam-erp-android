# Kuvam ERP (Cloudflare)

ERP de Kuvam Décoration : commandes, clients, matières, produits (nomenclature + étapes), **planification automatique de l'atelier** et écran par poste. Relié en lecture à la base de la boutique `kuvam-decoration.com`.

- Site React (Vite) + API Hono dans un Cloudflare Worker, base **D1** `kuvam-erp`.
- `worker/planner.ts` : moteur de planification (testé, `npm test`).
- Migrations : `migrations/`. Appliquer en ligne : `npm run db:migrate`.
- Premier lancement : la page de connexion propose de créer le compte patron.

## Comment une commande confirmée est traitée
1. Produits finis en stock → la commande est **Prête**.
2. Sinon, besoins en matières (nomenclature × quantité) comparés au stock **moins les réservations** des autres commandes. Manque → **En attente matière** (relance automatique à la réception de la matière).
3. Sinon, chaque étape est placée sur son poste au premier créneau libre (horaires de l'atelier, jours de fermeture, capacité du poste). Si un poste (ex. CNC) fait attendre plus d'une heure → **En attente** avec la date ; sinon **Planifiée**. Les matières sont réservées.
4. À la dernière tâche faite : matières sorties du stock, commande **Prête**.
