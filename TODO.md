# TODO — Outillage (`tools`)

Suivi centralisé des spécifications validées (consignées dans [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md)) et des chantiers restants.

## Ordre d'exécution des chantiers
1. **[`docs/TODO_3_POPINS_ET_WORKFLOW.md`](docs/TODO_3_POPINS_ET_WORKFLOW.md)** :
   - **3.26 [COPIE BLOC]** : fiabiliser le clic unique de copie d'un bloc individuel (zéro « bourrinage », capture immédiate du payload et repli HTTP rapide).
   - **3.25 [GIT WORKFLOW]** : sécuriser le périmètre exact du `git commit` (interdire `git add -A` involontaire lors d'un diff partiel).
   - **3.24 [WATCHER CLI & SUIVI]** : zéro erreur silencieuse, horodatage `HH:MM:SS` dans `Suivi d'assemblage` & logs console explicites (`[BLOQUÉ]`, `[ENTÊTE CASSÉ]`, `[TRUNC]`, `[VERROUILLÉ]`, rejets et numéro de partie reçue lors de `[COMPLET]`).
   - **3.22 [SPILL]** : récupération des débordements hors carte `<pre>` imbriquée dans Google AI Mode.
   - **3.18 [CYCLE ON]** : réponse autonome aux questions de renvoi/complément de parties en croisant les statuts `watch_clipboard`.
   - **3.19 [SPILL MD]** : récupération et réparation JS des débordements Markdown hors carte `<pre>`.
   - **3.20 [CYCLE ON UX]** : notification explicite des pauses volontaires anti-blocage IA avec raison et compte à rebours.
   - **3.21 [GIT CI]** : bouton `🔗 Voir CI GitHub` ouvrant `<repo_url>/actions` après un `git push` réussi.
   - **3.16 [CI]** : finaliser l'agnostisme racine (`export_api.py`, `prompt_templates_api.py`, `background.js`) et la CI Windows GitHub Actions (`.github/workflows/ci.yml`).
   - **3.4 à 3.15** : popin `Sortie tests`, harmonisation sombre des popins, lignes compactées, alerte `*_INTERFACE.md` + `📘 Diff + Specs + Commit`, seuil orange `35 %`, jauge `T6 ⚠️`, raccourcis `Alt+D`/`Alt+G` + compteur `📝 TODO (N)`, relance KO (3.12), calibration jauge tokens (3.13), détection invites & tests auto en `Cycle ON` (3.14) et latence `Cycle ON` (3.15).
2. **[`docs/TODO_4_DECOUPAGE_DEPOTS.md`](docs/TODO_4_DECOUPAGE_DEPOTS.md)** : découpage modulaire en 3 dépôts autonomes (`ChromeAI`, `WatchClipboard`, `ProjectExporter`) avec documentation complète (`README.md`, `*_INTERFACE.md`, URLs Git) et bilan final d'allègement.
