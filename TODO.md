# Liste des tâches (`tools`)

> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

Pour chaque tâche de ce fichier, ajouter la ligne de commande à utiliser pour faire un export optimal à destination d'une nouvelle session.

## Priorité 1 — Qualité code & fiabilité immédiate
- [ ] **3.110 [LENTEUR EXTRÊME EXTENSION & TIMEOUTS `/resolve-requested-files`]** *(Export : `export tools\ChromeAI -s docs src/background/status_poller.ts src/background/message_router.ts src/content/runtime/content_lifecycle.ts tests/e2e/e2e_popup_scenarios.py tests/e2e/e2e_ui_and_stop_scenarios.py;export tools\watch_clipboard -s clipboard_watcher/file_request_resolver.py`)* :
  - **État d'avancement (Point 1 réalisé, `tsc` 0 erreur, unitaires Python 108/108 & JS 71/71 OK)** :
    - Parallélisation de `StatusPoller.resolveAvailablePort` (`Promise.all`, timeout `450 ms`), cache court `setAlive`/`lastAliveAt` (`2,5 s`) et mutualisation `activeCheckPromise` dans `status_poller.ts` / `service.ts`.
    - Typage explicite `ctrl.abort(new DOMException("Timeout HTTP", "TimeoutError"))` et filtrage silencieux des aborts dans `message_router.ts` (`WAKEUP_WATCHER` saute le double sondage via `skipPortProbe = true`).
    - Extraction de `content_lifecycle.ts` (verrou *leading-edge* `150 ms` sur `onTabFocus`), export de `WatcherState` dans `src/shared/storage.ts` (0 erreur `tsc`), persistance `m.hasSpill` dans `turn_group_renderer.ts` et cache global workspace dans `file_request_resolver.py`.
  - **Piste pour la suite immédiate (1 seul test E2E KO sur 180 : `e2e_popup_scenarios.py::_assert_popup_stop_and_start_cycle`)** :
    - `swDiag` montre `starts: 0` après clic sur `#startBtn` : `probeWakeupPort` résout `18765/wakeup` à `"ok"` malgré `watcher_stopped=True` car le démon réel du workspace tourne déjà sur `127.0.0.1:18765` ou le spy `globalThis.fetch` installé dans `e2e_ui_and_stop_scenarios.py` est contourné/écrasé lors du recyclage du Service Worker entre `test_04` et `test_05`.
    - **Action ciblée** : vérifier dans `e2e_ui_and_stop_scenarios.py::_install_stop_spy_in_sw` et `e2e_popup_scenarios.py` que le spy `fetch` + `sendNativeMessage` est réinstallé sur le Service Worker actif juste avant `stop_btn.click()` (ou via `ctx.route("http://127.0.0**", ...)` au niveau Playwright `BrowserContext`, qui intercepte toutes les requêtes SW même après recyclage).
  - **2. Optimiser le scanning DOM et la résolution de fichiers** :
    - Côté `content_lifecycle.ts` / `floating_bar_ui.ts` : court-circuiter `isExternalMutation(records)` dès la première mutation externe trouvée et espacer le scan intermédiaire pendant le streaming (`1200–1500 ms` au lieu de `300 ms`).
    - Côté `file_request_resolver.py` : remplacer `os.walk` + `os.path.realpath` par fichier par un parcours `os.scandir(..., follow_symlinks=False)` avec filtrage par préfixe (`.venv`, `venv`, `.pytest`, `.mypy`, `.ruff`, `.tox`, `.next`, `.cache`, `.idea`, `.vscode`).
- [ ] **3.109 [SUITE AUDIT PERTINENCE TESTS NODE.JS & DÉCOUPAGE `extension_file_request.test.js`]** *(Export : `ChromeAI/tests/` uniquement)* (`ChromeAI/tests/extension_git_docs_workflow.test.js`, `ChromeAI/tests/extension_automation.test.js`, `ChromeAI/tests/extension_file_request.test.js`) :
  - *État d'avancement* : déjà assemblés sur disque -> `extension_deepseek.test.js` (`await reinjectContentScripts`), `extension_build_package.test.js` (`STOP_BUILD_PACKAGE`, reset 2,5 s, troncature 3200 car.) et `extension_event_history.test.js` (sélecteurs par texte/classe).
  - **1. `extension_git_docs_workflow.test.js`** : remplacer les accès positionnels fragiles `.children.at(i)` par des recherches par classe ou libellé (`findButtonByText`).
  - **2. `extension_automation.test.js`** : remplacer l'assertion couplée à `CLEAN_COPY_DEBOUNCE_MS` par une vérification comportementale sur le délai `setTimeout` et renforcer les assertions sur `bad.py` (`SyntaxError`).
  - **3. `extension_file_request.test.js` (384 lignes)** : découper/alléger sous le plafond de 350 lignes effectives, remplacer `setImmediate` par une attente déterministe de promesses et exécuter `python run_tests_clip.py --no-clipboard --e2e`.

- [ ] **3.108 [STABILISATION BARRE FICHIERS, COMPOSITEUR, TODO & TESTS NODE.JS]** *(Export : `export tools\ChromeAI -s manifest.json src/content/composer/composer_ui_helper.ts src/content/composer/composer_ui.ts src/content/parser/file_request_detector.ts src/content/parser/file_request_bar_ui.ts src/content/panels/todo_panel.ts src/content/runtime/content_events.ts`)* :
  - **1. Vérification `manifest.json` & rechargement extension** : vérifier que `matches` dans `ChromeAI/manifest.json` contient bien les domaines Google/DeepSeek intacts, recharger l'extension dans `chrome://extensions` et valider la stabilité des boutons rapides (`Oui`, `Continue`, `Consignes`, `Excuse`) et de la barre `📎 Joindre`.
  - **2. Synchronisation pastille d'état en mode console PowerShell** (`ChromeAI/content_bootstrap.js`, `ChromeAI/bg_status_poller.js`) : rafraîchir automatiquement la pastille d'événement (`REFRESH_STATUS`) lors d'une copie/assemblage détecté par le watcher même sans Native Messaging.
  - **3. Tests unitaires Node.js dédiés (zéro flakiness)** (`ChromeAI/tests/extension_file_request.test.js`, `ChromeAI/tests/extension_composer.test.js`, `ChromeAI/tests/extension_todo_panel.test.js`) : non-clignotement `.gmc-file-req-bar`, ancrage boutons rapides avec `Retirer`, attente `dropFileVerified()` dans `TodoPanelManager.sendToAi()`.
- [ ] **3.107 [QUALITÉ CODE CHROMEAI — ERREURS STATIQUES]** *(Export : `Structure + docs` + fichiers cibles / `ChromeAI/tests/`)* (`ChromeAI/*.js`, `ChromeAI/tests/*.test.js`) :
  - **1. Décompacter les lignes JS longues** (`bg_routes.js:226`, `block_ack_helper.js:191`).
  - **2. Scinder les fonctions > 50 lignes** (`background.js::broadcastStateToTabs` 126l, `ChromeAI/tests/extension_grouping.test.js::createDomSandbox` 147l).
  - **3. Découper les fichiers source > 250 lignes** (`spill_detector.js` 360l, `chat_injector.js` 351l, `event_history_panel.js` 325l, `export_menu.js` 321l, `content_automation.js` 312l, `cycle_directives.js` 300l, `popup.js` 258l, `block_manager.js` 256l).
  - **4. Découper les blocs `test(...)` > 90 lignes** dans `ChromeAI/tests/*.test.js` (voir `tools/export.md` — Sessions 2 et 3).
- [ ] **3.97 [EXPORT VERROUILLÉ, PERSISTANCE DES LOTS & E2E CHROMIUM — OPTION A VALIDÉE]** *(Export : `ChromeAI/` hors `tests/`)* (`ChromeAI/content_events.js`, `ChromeAI/export_menu.js`, `ChromeAI/export_chunk_sender.js`, `ChromeAI/tests/e2e/`) :
  - Désactiver immédiatement `els.exportBtn` (`⏳ Dossiers...`) au clic dans `openExportMenu()` et persister `pendingChunks` et `lastAckedPart` dans `chrome.storage.local` par conversation/onglet avec scénario E2E Chromium dédié.
- [ ] **3.76 [PERTE DU RAPPORT DE TESTS KO AU 1ER MESSAGE SPA]** *(Export : `Structure + docs` + 3 fichiers cibles)* (`ChromeAI/test_actions.js`, `ChromeAI/test_panel.js`, `ChromeAI/chat_injector.js`) :
  - Persister le dernier rapport d'échec dans `chrome.storage.local` et rouvrir/réinjecter `📋 Sortie tests` après la redirection SPA initiale (`/search` -> fil de discussion).
## Priorité 2 — Outillage quotidien, CI & hygiène du code
- [ ] **2.5 [AUDIT DE PERTINENCE, DIAGNOSTIC D'ÉCHECS & RAPATRIEMENT E2E -> NODE.JS]** *(Export : `ChromeAI/tests/` puis `watch_clipboard/tests/`)* (`watch_clipboard/tests/*.py`, `ChromeAI/tests/*.test.js`, `ChromeAI/tests/e2e/*.py`) : `export tools\ChromeAI -m tests -s ChromeAI/tests watch_clipboard/tests`
  - **Pertinence métier** : supprimer/fusionner les tests tautologiques ou doublures internes sans valeur réelle.
  - **Richesse des messages d'échec** : vérifier que chaque assertion (`assert*`) produit un diagnostic explicite (contexte, état attendu vs observé, extrait DOM/HTTP).
  - **Rapatriement E2E -> Node.js** : migrer les scénarios E2E Chromium purement logiques/DOM vers Node.js et ne garder en E2E que ce qui dépend réellement du navigateur (Service Worker MV3, Native Messaging, clipboard, rendu réel).
- [ ] **3.104 [EMPLACEMENT CONFIGURABLE DU JOURNAL IA (`c:\git\shared`)]** *(Export : `watch_clipboard/`)* (`watch_clipboard/config_watch_clipboard.ini`, `watch_clipboard/clipboard_watcher/config.py`, `watch_clipboard/clipboard_watcher/http_routes_post.py`, `watch_clipboard/clipboard_watcher/git_precommit_docs.py`, `ChromeAI/popup.html`, `ChromeAI/popup.js`) : `export tools\ChromeAI -s watch_clipboard/config_watch_clipboard.ini watch_clipboard/clipboard_watcher/config.py watch_clipboard/clipboard_watcher/http_routes_post.py watch_clipboard/clipboard_watcher/git_precommit_docs.py ChromeAI/popup.html ChromeAI/popup.js`
  - Rendre le chemin de stockage de `JOURNAL_REORIENTATIONS_IA.md` configurable (`journal_path = c:\git\shared\JOURNAL_REORIENTATIONS_IA.md`).
- [ ] **3.90 [E2E CHROMIUM — BANNIÈRE COMMIT & JOURNAL]** *(Export : `ChromeAI/tests/e2e/`)* (`ChromeAI/tests/e2e/`) :
  - Ajouter les scénarios E2E couvrant `.gmc-git-top-banner` sur échec `POST /git-commit`, `📊 Insérer dans le journal` (`POST /journal-entry`) et `🔄 Revalider la doc`.
- [ ] **3.103 [ENVOI DES LOGS CI GITHUB KO À L'IA DEPUIS L'EXTENSION]** *(Export : `Structure + docs` + 3 fichiers cibles)* (`ChromeAI/test_actions.js`, `ChromeAI/git_push_ui_helper.js`, `watch_clipboard/clipboard_watcher/script_args_inspector.py`) :
  - Exposer l'option `--ci-logs` de `TestsRunner` dans la fenêtre d'options de `🧪 Lancer les tests` et ajouter un bouton rapide `📥 Logs CI KO`.
- [ ] **3.87 [OPTIONS `--python-only`, `--node-only` & STREAMING NODE.JS]** *(Export : `Structure + docs` + `run_tests_clip.py`)* (`tools/run_tests_clip.py`, `TestsRunner/src/tests_runner/`, `ChromeAI/test_actions.js` — *soumettre une micro-décision avant implémentation*) :
  - Ajouter `--python-only` et `--node-only`, afficher `[index/total]` sur Python et diffuser les tests Node.js en streaming temps réel.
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
  - Ajouter un mode repliable compact (`−` / `+`) et/ou une poignée de déplacement avec mémorisation de position.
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
