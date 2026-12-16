# Liste des tâches (`tools`)

> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

## Priorité 1 — Ultra prioritaire (Qualité code & double sauvegarde `.prev`)
- [ ] **3.107 [QUALITÉ CODE CHROMEAI — 31 ERREURS STATIQUES]** (`ChromeAI/*.js`, `ChromeAI/tests/*.test.js`) :
  - **1. Décompacter les 3 lignes JS longues** (`bg_routes.js:226`, `block_ack_helper.js:191`, `content_events.js:233`).
  - **2. Scinder les 3 fonctions > 50 lignes** (`background.js::broadcastStateToTabs` 126l, `file_attacher.js::selectCompatibleFileInput` 174l, `ChromeAI/tests/extension_grouping.test.js::createDomSandbox` 147l).
  - **3. Découper les 11 fichiers source > 250 lignes** (`spill_detector.js` 360l, `chat_injector.js` 351l, `event_history_panel.js` 325l, `composer_ui.js` 323l, `export_menu.js` 321l, `content_automation.js` 312l, `cycle_directives.js` 300l, `floating_bar_ui.js` 267l, `popup.js` 258l, `block_manager.js` 256l, `file_attacher.js` 254l).
  - **4. Découper les 14 blocs `test(...)` > 90 lignes** dans `ChromeAI/tests/*.test.js` (voir `tools/export.md` — Sessions 2 et 3).
- [ ] **3.97 [EXPORT VERROUILLÉ, PERSISTANCE DES LOTS & E2E CHROMIUM — OPTION A VALIDÉE]** (`ChromeAI/content_events.js`, `ChromeAI/export_menu.js`, `ChromeAI/export_chunk_sender.js`, `ChromeAI/tests/e2e/`) :
  - Désactiver immédiatement `els.exportBtn` (`⏳ Dossiers...`) au clic dans `openExportMenu()` et supprimer toute popin `.gmc-export-menu-panel` existante avant ouverture pour bloquer les clics multiples.
  - Persister `pendingChunks` et `lastAckedPart` dans `chrome.storage.local` par conversation/onglet afin de reprendre automatiquement l'envoi du `Lot 2/2` (`📤 Lot suivant`) même après arrêt/relance de `watch_clipboard` ou réinjection de l'extension.
  - **Test E2E Chromium dédié** : simuler plusieurs clics rapides sur `📦 Exporter` pendant une réponse lente `GET /export-folders`, déclencher un export en 2 lots (`Lot 1/2`), simuler un redémarrage/réinjection de l'extension, puis vérifier la restauration de `📤 Lot suivant` et l'envoi automatique du `Lot 2/2`.
- [ ] **3.104 [EMPLACEMENT CONFIGURABLE DU JOURNAL IA (`c:\git\shared`)]** (`watch_clipboard/config_watch_clipboard.ini`, `watch_clipboard/clipboard_watcher/config.py`, `watch_clipboard/clipboard_watcher/http_routes_post.py`, `watch_clipboard/clipboard_watcher/git_precommit_docs.py`, `ChromeAI/popup.html`, `ChromeAI/popup.js`) :
  - Rendre le chemin de stockage de `JOURNAL_REORIENTATIONS_IA.md` configurable (`journal_path = c:\git\shared\JOURNAL_REORIENTATIONS_IA.md` dans `config_watch_clipboard.ini` et champ dans la popup) afin qu'il ne réside plus dans le dépôt `tools`.
- [ ] **3.105 [MODE DÉMON EXTERNE (CONSOLE) & ISOLATION DU LANCEUR NATIF]** (`ChromeAI/native_launcher/`, `watch_clipboard/native_launcher/`, `ChromeAI/popup.js`, `watch_clipboard/clipboard_watcher/http_routes_status.py` — *soumettre une micro-décision avant implémentation*) :
  - Permettre de démarrer l'extension en mode **« Observateur / Démon externe »** (détection `launched_by: "console"` sur `GET /status`) sans arrêts/relances automatiques, et isoler le lanceur Native Messaging dans `native_launcher/`.
- [ ] **3.90 [E2E CHROMIUM — BANNIÈRE COMMIT & JOURNAL]** — Ajouter les scénarios E2E dans `ChromeAI/tests/e2e/` (et relayer `POST /journal-entry` dans `e2e_mock_server.py`) :
  - Échec `POST /git-commit` -> affichage de `.gmc-git-top-banner`, copie d'erreur, envoi à l'IA, puis disparition automatique au commit réussi (Micro-décision 1 : Option A).
  - Clic sur `📊 Insérer dans le journal` (`POST /journal-entry`) -> affichage de la durée calculée `✅ Journal mis à jour (~X min)` ; clic sur `🔄 Revalider la doc` -> appel `POST /git-commit-context` et injection du prompt de commit.
- [ ] **3.47 [DOUBLE SAUVEGARDE `.prev` — OPTION A VALIDÉE]** (`watch_clipboard/clipboard_watcher/`) :
  - Conserver une copie de sauvegarde avant écrasement de fichier (`*.prev` dans `.watch_clipboard/prev/`), exposer `GET /diff-file-prev?file=...` et `POST /restore-file-prev`, puis ajouter le bouton `↩️ Restaurer` dans *Suivi d'assemblage*.
- [ ] **3.74 [SUPPRESSION CODE MORT `watch_clipboard`]** (`watch_clipboard/clipboard_watcher/`) :
  - **Audit structurel automatisé** : vérification globale des plafonds (`<= 250` lignes/fichier, `<= 35` lignes/fonction) et absence de faux positifs regex.

## Priorité 2 — Robustesse runtime, nettoyage code mort & ergonomie quotidienne
- [ ] **3.103 [ENVOI DES LOGS CI GITHUB KO À L'IA DEPUIS L'EXTENSION]** (`ChromeAI/test_actions.js`, `ChromeAI/git_push_ui_helper.js`, `watch_clipboard/clipboard_watcher/script_args_inspector.py`) :
  - Exposer l'option `--ci-logs` de `TestsRunner` dans la fenêtre d'options de `🧪 Lancer les tests` et ajouter un bouton rapide `📥 Logs CI KO` dans la barre post-push / sortie de tests.
- [ ] **3.101 [UNIFICATION VERROU `watcher_18765.lock` & SCRUTATION PRESSE-PAPIERS]** (`watch_clipboard/watch_clipboard.py`, `watch_clipboard/clipboard_watcher/native_host.py`, `watch_clipboard/clipboard_watcher/watcher.py`) :
  - Unifier le chemin unique du verrou `watcher_<port>.lock` entre `ApplicationRunner` et `NativeMessagingHost` et éviter la double lecture presse-papiers dans `ClipboardWatcher._poll_once`.
- [ ] **3.102 [PURGE DU CODE MORT & DES LANCEURS DUPLIQUÉS]** (`ChromeAI/svg_preview.js`, `ChromeAI/prompt_queue_ui.js`, `ChromeAI/chat_injector.js`, `ChromeAI/block_manager.js`, `ChromeAI/popup_view.js`, `watch_clipboard/clipboard_watcher/syntax_checker.py`, `watch_clipboard/clipboard_watcher/status_server.py`, `watch_clipboard/tools/run_tests_clip.py`) :
  - Supprimer les méthodes mortes et l'alias dupliqué `watch_clipboard/tools/run_tests_clip.py`.
- [ ] **3.98 [NETTOYAGE ÉCOUTEURS DOCUMENT À LA RÉINJECTION À CHAUD]** (`ChromeAI/content_events_bindings.js`, `ChromeAI/suite_banner.js`, `ChromeAI/content_bootstrap.js`) :
  - Retirer proprement les écouteurs globaux (`keydown`, `beforeinput`, `input`, `paste`, `click`) dans `stopPrev()` lors du rechargement de l'extension.
- [ ] **3.99 [DEBOUNCE 300 MS & SÉLECTION RAPIDE `TOUT / AUCUN` DANS EXPORT & GIT]** (`ChromeAI/export_menu.js`, `ChromeAI/git_scan_ui_helper.js`) :
  - Ajouter un anti-rebond de `300 ms` sur `refreshDynamicEstimates()` et des boutons compacts `Tout / Aucun` dans les popins *Exporter* et *Modifications Git*.
- [ ] **3.100 [DEMANDE MANUELLE DES FRAGMENTS `[ATTENTE]` MANQUANTS]** (`ChromeAI/event_history_panel.js`, `ChromeAI/cycle_directives.js`) :
  - Exposer un bouton d'action rapide sur les entrées `[ATTENTE]` dans *Suivi d'assemblage* pour envoyer à l'IA la liste précise des fragments `.partK` manquants.

## Priorité 3 — Bugs fonctionnels & popins
- [ ] **3.76 [PERTE RAPPORT TESTS AU 1ER MESSAGE]** — Persister et restaurer le rapport de tests KO lors d'une redirection SPA initiale (`/search`).
- [ ] **3.78 [FERMETURE POPINS PAR TOUCHE `ÉCHAP`]** — Ajouter la fermeture clavier via `Escape` sur la popin active dans `ChromeAI/panel_drag_helper.js`.
