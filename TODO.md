# TODO — Workspace `tools` (`watch_clipboard` & `ChromeAI`)

> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

## Priorité 1 — Stabilité du démon (arrêts, relances & protection)
- [ ] **3.2** — Étendre la liste des navigateurs dans `native_host.py` (`BROWSER_EXECUTABLES`) et `win32_process_helper.py` (`KNOWN_BROWSERS` : Zen, Floorp, Waterfox) pour éviter un arrêt prématuré du watcher.
- [ ] **3.82 [RÉSILIENCE]** — Rendre atomique l'écriture disque dans `assembler.py` et `file_lock_manager.py` via fichier temporaire adjacent + `os.replace()`.

## Priorité 2 — Tests E2E navigateur (`ChromeAI`)
- [ ] **3.90 [E2E CHROMIUM]** — Ajouter des scénarios E2E Chromium réels pour les parcours critiques (bascule projet sans clignotement, workflow Git diff/commit/push, persistance du rapport de tests KO au 1er message).

## Priorité 3 — Bugs fonctionnels
- [ ] **3.88 [STABILITÉ RÉINJECTION & GIT_COMMIT]** — Purger systématiquement les anciens écouteurs/intervalles à la réinjection ou au démarrage (clignotement `Modifications Git`), resynchroniser de force le projet actif avant `GIT_COMMIT` et afficher l'erreur `git commit` en bannière haute.
- [ ] **3.76 [PERTE RAPPORT TESTS AU 1ER MESSAGE]** — Persister et restaurer le rapport de tests KO lors d'une redirection SPA initiale (`/search`).
- [ ] **3.89 [JOURNAL IA]** — Adapter `watch_clipboard/clipboard_watcher/journal_api.py` (ainsi que `ChromeAI/git_scan_ui_helper.js` et `ChromeAI/prompts/git_verify.md`) au format actuel de `JOURNAL_REORIENTATIONS_IA.md`.
- [ ] **3.86 [RETOUR VISUEL GIT]** — Désactiver le bouton et afficher un retour visuel immédiat (`⏳` / `✅` / `❌`) sur `🔄 Revalider la doc` et `💬 Message de commit`.

## Priorité basse — Améliorations architecture & qualité
- [ ] **3.80 [ARCHITECTURE]** — Unifier le double parseur de balises `FILE` / `FILE_PART` / `DELETE_FILE` entre `parser.py` (`ClipboardBlockParser`) et `assembler.py` (`FileAssembler`).
- [ ] **3.81 [ARCHITECTURE]** — Centraliser les clés `chrome.storage.local` (`customRootDir`/`savedRootDir`, `gmcAutoCycle`, etc.) dans un module `ChromeAI/storage_schema.js`.
- [ ] **3.84 [PERFORMANCE]** — Remplacer le polling HTTP `/status` (`2,5 s`) par un flux Server-Sent Events (`/events`) dans `status_server.py` et `background.js` pour un retour instantané (`< 20 ms`).
- [ ] **3.85 [QUALITÉ & PRÉ-COMMIT]** — Vérifier les plafonds de taille (`250` lignes/fichier, `35` lignes/fonction) dans `git_precommit.py` avant commit et découper les suites de tests `> 250` lignes (`business_workflows_e2e.test.js`, `extension_file_request.test.js`, `real_server_harness.js`).
