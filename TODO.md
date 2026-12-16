# Liste des tâches (`tools`)

> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

## Priorité 1 — Qualité code & fiabilité immédiate
- [ ] **3.108 [STABILISATION BARRE FICHIERS, COMPOSITEUR, TODO & TESTS NODE.JS]** *(Export : `ChromeAI/` hors `tests/`)* (`ChromeAI/manifest.json`, `ChromeAI/composer_ui_helper.js`, `ChromeAI/composer_ui.js`, `ChromeAI/file_request_detector.js`, `ChromeAI/file_request_bar_ui.js`, `ChromeAI/todo_panel.js`, `ChromeAI/content_events.js`, `ChromeAI/tests/*.test.js`) :
  - **1. Vérification `manifest.json` & rechargement extension** : vérifier que `matches` dans `ChromeAI/manifest.json` contient bien les domaines Google/DeepSeek intacts, recharger l'extension dans `chrome://extensions` et valider visuellement la stabilité des boutons rapides (`Oui`, `Continue`, `Consignes`, `Excuse`) avec pièce jointe, de la barre `📎 Joindre` (`z-index: 35`, `margin-bottom: 52px`) et de la pastille `ℹ️ Prêt` en console PowerShell.
  - **2. Synchronisation pastille d'état en mode console PowerShell** (`ChromeAI/content_bootstrap.js`, `ChromeAI/bg_status_poller.js`) : rafraîchir automatiquement la pastille d'événement (`REFRESH_STATUS`) lors d'une copie/assemblage détecté par le watcher même sans Native Messaging.
  - **3. Tests unitaires Node.js dédiés (zéro flakiness)** (`ChromeAI/tests/extension_file_request.test.js`, `ChromeAI/tests/extension_composer.test.js`, `ChromeAI/tests/extension_todo_panel.test.js`) :
    - Non-clignotement de `.gmc-file-req-bar` lors d'un re-scan (`scanLastTurn`) et verrouillage pendant `isAttaching = true` (`file_request_detector.js`, `file_request_bar_ui.js`).
    - Ancrage des boutons rapides et de la pastille tokens en présence d'un bouton natif de suppression de vignette `Retirer` (`composer_ui_helper.js`, `composer_ui.js`).
    - Attente effective de `dropFileVerified()` avant `insertPrompt(..., { waitForFile })` dans `TodoPanelManager.sendToAi()` (`todo_panel.js`) et verrouillage anti-double-clic `⏳ TODO...` + bascule projet immédiate dans `ContentEventsController` (`content_events.js`).
- [ ] **3.107 [QUALITÉ CODE CHROMEAI — ERREURS STATIQUES]** *(Export : `Structure + docs` + fichiers cibles / `ChromeAI/tests/`)* (`ChromeAI/*.js`, `ChromeAI/tests/*.test.js`) :
  - **1. Décompacter les lignes JS longues** (`bg_routes.js:226`, `block_ack_helper.js:191`).
  - **2. Scinder les fonctions > 50 lignes** (`background.js::broadcastStateToTabs` 126l, `ChromeAI/tests/extension_grouping.test.js::createDomSandbox` 147l).
  - **3. Découper les fichiers source > 250 lignes** (`spill_detector.js` 360l, `chat_injector.js` 351l, `event_history_panel.js` 325l, `export_menu.js` 321l, `content_automation.js` 312l, `cycle_directives.js` 300l, `popup.js` 258l, `block_manager.js` 256l).
  - **4. Découper les blocs `test(...)` > 90 lignes** dans `ChromeAI/tests/*.test.js` (voir `tools/export.md` — Sessions 2 et 3).
- [ ] **3.97 [EXPORT VERROUILLÉ, PERSISTANCE DES LOTS & E2E CHROMIUM — OPTION A VALIDÉE]** *(Export : `ChromeAI/` hors `tests/`)* (`ChromeAI/content_events.js`, `ChromeAI/export_menu.js`, `ChromeAI/export_chunk_sender.js`, `ChromeAI/tests/e2e/`) :
  - Désactiver immédiatement `els.exportBtn` (`⏳ Dossiers...`) au clic dans `openExportMenu()` et supprimer toute popin `.gmc-export-menu-panel` existante avant ouverture pour bloquer les clics multiples.
  - Persister `pendingChunks` et `lastAckedPart` dans `chrome.storage.local` par conversation/onglet afin de reprendre automatiquement l'envoi du `Lot 2/2` (`📤 Lot suivant`) même après arrêt/relance de `watch_clipboard` ou réinjection de l'extension, avec scénario E2E Chromium dédié.
- [ ] **3.76 [PERTE DU RAPPORT DE TESTS KO AU 1ER MESSAGE SPA]** *(Export : `Structure + docs` + 3 fichiers cibles)* (`ChromeAI/test_actions.js`, `ChromeAI/test_panel.js`, `ChromeAI/chat_injector.js`) :
  - Persister le dernier rapport d'échec dans `chrome.storage.local` et rouvrir/réinjecter `📋 Sortie tests` après la redirection SPA initiale (`/search` -> fil de discussion) afin de ne jamais perdre la trace des tests KO.
## Priorité 2 — Outillage quotidien, CI & hygiène du code
- [ ] **2.5 [AUDIT DE PERTINENCE, DIAGNOSTIC D'ÉCHECS & RAPATRIEMENT E2E -> NODE.JS]** *(Export : `ChromeAI/tests/` puis `watch_clipboard/tests/`)* (`watch_clipboard/tests/*.py`, `ChromeAI/tests/*.test.js`, `ChromeAI/tests/e2e/*.py`) :
  - **Pertinence métier** : identifier et supprimer/fusionner les tests tautologiques ou qui ne testent que des doublures internes sans valeur réelle.
  - **Richesse des messages d'échec** : vérifier que chaque assertion (`assert*`) produit un diagnostic explicite (contexte, état attendu vs observé, extrait DOM/HTTP) permettant de corriger immédiatement un KO sans instrumentation supplémentaire.
  - **Rapatriement E2E -> Node.js** : identifier les scénarios E2E Chromium purement logiques/DOM qui peuvent être exécutés beaucoup plus vite et sans flakiness en tests unitaires/intégration Node.js, et ne garder en E2E que ce qui dépend réellement du navigateur (Service Worker MV3, Native Messaging, clipboard, rendu réel).
- [ ] **3.104 [EMPLACEMENT CONFIGURABLE DU JOURNAL IA (`c:\git\shared`)]** *(Export : `watch_clipboard/`)* (`watch_clipboard/config_watch_clipboard.ini`, `watch_clipboard/clipboard_watcher/config.py`, `watch_clipboard/clipboard_watcher/http_routes_post.py`, `watch_clipboard/clipboard_watcher/git_precommit_docs.py`, `ChromeAI/popup.html`, `ChromeAI/popup.js`) :
  - Rendre le chemin de stockage de `JOURNAL_REORIENTATIONS_IA.md` configurable (`journal_path = c:\git\shared\JOURNAL_REORIENTATIONS_IA.md` dans `config_watch_clipboard.ini` et champ dans la popup) afin qu'il ne réside plus dans le dépôt `tools`.
- [ ] **3.90 [E2E CHROMIUM — BANNIÈRE COMMIT & JOURNAL]** *(Export : `ChromeAI/tests/e2e/`)* (`ChromeAI/tests/e2e/`) :
  - Ajouter les scénarios E2E couvrant `.gmc-git-top-banner` sur échec `POST /git-commit` (copie, envoi à l'IA, disparition au commit réussi) ainsi que `📊 Insérer dans le journal` (`POST /journal-entry`) et `🔄 Revalider la doc`.
- [ ] **3.103 [ENVOI DES LOGS CI GITHUB KO À L'IA DEPUIS L'EXTENSION]** *(Export : `Structure + docs` + 3 fichiers cibles)* (`ChromeAI/test_actions.js`, `ChromeAI/git_push_ui_helper.js`, `watch_clipboard/clipboard_watcher/script_args_inspector.py`) :
  - Exposer l'option `--ci-logs` de `TestsRunner` dans la fenêtre d'options de `🧪 Lancer les tests` et ajouter un bouton rapide `📥 Logs CI KO` dans la barre post-push / sortie de tests.
- [ ] **3.87 [OPTIONS `--python-only`, `--node-only` & STREAMING NODE.JS]** *(Export : `Structure + docs` + `run_tests_clip.py`)* (`tools/run_tests_clip.py`, `TestsRunner/src/tests_runner/`, `ChromeAI/test_actions.js` — *soumettre une micro-décision avant implémentation*) :
  - Ajouter `--python-only` et `--node-only` (cochables dans la popin d'options), afficher `[index/total]` sur Python et diffuser les tests Node.js en streaming temps réel avec en-tête par test.
- [ ] **3.101 [UNIFICATION VERROU `watcher_<port>.lock` & SCRUTATION PRESSE-PAPIERS]** *(Export : `watch_clipboard/`)* (`watch_clipboard/watch_clipboard.py`, `watch_clipboard/clipboard_watcher/native_host.py`, `watch_clipboard/clipboard_watcher/watcher.py`) :
  - Unifier le chemin unique du verrou `watcher_<port>.lock` entre `ApplicationRunner` et `NativeMessagingHost` et éviter la double lecture presse-papiers dans `ClipboardWatcher._poll_once`.
- [ ] **3.102 [PURGE DU CODE MORT & DES LANCEURS DUPLIQUÉS]** *(Export : `Structure + docs` + fichiers cibles à la demande)* (`ChromeAI/*.js`, `watch_clipboard/clipboard_watcher/*.py`, `watch_clipboard/tools/run_tests_clip.py`) :
  - Supprimer les méthodes mortes (`svg_preview.js`, `prompt_queue_ui.js`, `chat_injector.js`, `block_manager.js`, `popup_view.js`, `syntax_checker.py`, `status_server.py`) et l'alias dupliqué `watch_clipboard/tools/run_tests_clip.py`.
- [ ] **3.98 [NETTOYAGE ÉCOUTEURS DOCUMENT À LA RÉINJECTION À CHAUD]** *(Export : `Structure + docs` + 3 fichiers cibles)* (`ChromeAI/content_events_bindings.js`, `ChromeAI/suite_banner.js`, `ChromeAI/content_bootstrap.js`) :
  - Retirer proprement les écouteurs globaux (`keydown`, `beforeinput`, `input`, `paste`, `click`) dans `stopPrev()` lors du rechargement de l'extension.
- [ ] **2.4 [CHARGEMENT DYNAMIQUE `manifest.json` & ALLÈGEMENT DES TESTS `ChromeAI`]** *(Export : `ChromeAI/tests/`)* (`ChromeAI/tests/*.test.js`, `ChromeAI/tests/helpers/`) :
  - Remplacer les listes manuelles de scripts `.js` codées en dur dans les 9 fichiers de tests par un chargeur partagé lisant `ChromeAI/manifest.json` et factoriser les doublures DOM.
- [ ] **3.105 [ISOLATION DU LANCEUR NATIVE MESSAGING]** *(Export : `Structure + docs`)* (`ChromeAI/native_launcher/`, `watch_clipboard/native_launcher/` — *soumettre une micro-décision avant implémentation*) :
  - Isoler physiquement les artefacts et scripts du lanceur Native Messaging dans un sous-dossier dédié `native_launcher/`.
## Priorité 3 — Ergonomie des popins & barre flottante
- [ ] **3.77 [ERGONOMIE BARRE FLOTTANTE — DÉPLACEMENT / REPLI COMPACT]** *(Export : `Structure + docs` + `floating_bar_ui.js`)* (`ChromeAI/floating_bar_ui.js`, `ChromeAI/styles.css` — *soumettre une micro-décision avant implémentation*) :
  - Ajouter un mode repliable compact (`−` / `+`) et/ou une poignée de déplacement avec mémorisation de position pour éviter de masquer les contrôles natifs sur écran réduit.
- [ ] **3.78 [ERGONOMIE POPINS — FERMETURE `ÉCHAP`, CASCADE & DENSITÉ DES LIGNES]** *(Export : `Structure + docs` + 3 fichiers cibles)* (`ChromeAI/panel_drag_helper.js`, `ChromeAI/event_history_panel.js`, `ChromeAI/styles.css` — *soumettre une micro-décision avant implémentation*) :
  - Ajouter la fermeture clavier via `Escape` sur la popin active, un décalage en cascade (`+24px`) à l'ouverture multiple et l'allègement horizontal des actions par ligne dans *Suivi d'assemblage*.
- [ ] **3.99 [DEBOUNCE 300 MS & SÉLECTION RAPIDE `TOUT / AUCUN` DANS EXPORT & GIT]** *(Export : `Structure + docs` + 2 fichiers cibles)* (`ChromeAI/export_menu.js`, `ChromeAI/git_scan_ui_helper.js` — *soumettre une micro-décision avant implémentation*) :
  - Ajouter un anti-rebond de `300 ms` sur `refreshDynamicEstimates()` et des boutons compacts `Tout / Aucun` dans les popins *Exporter* et *Modifications Git*.
- [ ] **3.100 [DEMANDE MANUELLE DES FRAGMENTS `[ATTENTE]` MANQUANTS]** *(Export : `Structure + docs` + 2 fichiers cibles)* (`ChromeAI/event_history_panel.js`, `ChromeAI/cycle_directives.js` — *soumettre une micro-décision avant implémentation*) :
  - Exposer un bouton compact sur les lignes `[ATTENTE]` dans *Suivi d'assemblage* pour envoyer à l'IA la liste précise des fragments `.partK` manquants.
- [ ] **3.39 / 3.13 [ISOLATION ONGLET & CALIBRATION TOKENS]** *(Export : `ChromeAI/` hors `tests/`)* (`ChromeAI/content.js`, `ChromeAI/token_budget.js`) :
  - Finaliser l'isolation multi-onglets (`3.39`) et affiner la calibration de la jauge de tokens multi-langages (`3.13`).

## Priorité 4 — Bilan final
- [ ] **4.3 [BILAN FINAL D'ALLÈGEMENT & VALIDATION 100 %]** *(Export : `Structure + docs` puis `Projet complet`)* :
  - Auditer globalement la taille des fichiers (`<= 250l`) et fonctions (`<= 35l` Python / `<= 50l` JS), vérifier `0` warning, `>= 85 %` de couverture et valider `python run_tests_clip.py --no-clipboard --e2e` avant commit final.
