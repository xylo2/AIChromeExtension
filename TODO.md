# TODO — `tools` (ChromeAI, ChromeAI-Assistant & watch_clipboard)

> **Export complet avec documentation partagée** : `export tools -s TODO.md --include-shared -o tools_todo_shared.txt`
> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

Pour chaque tâche de ce fichier, ajouter la ligne de commande à utiliser pour faire un export optimal à destination d'une nouvelle session.

## Priorité 0 — Refonte architecturale & stabilisation E2E
- [x] **0.1 [CORRECTION KO E2E `ChromeAI-Assistant` & NETTOYAGE RUSTINES `run_e2e_chromium.py`]** *(Validé — E2E Chromium `ChromeAI-Assistant` + `ChromeAI` 35 scénarios OK, code mort retiré de `ChromeAI-Assistant`)*
- [ ] **0.1b [DIAGNOSTIC E2E ENRICHI DANS `TestsRunner` (`<stem>.summary.log`)]** *(Export : `export TestsRunner -s src/tests_runner/e2e_runner.py src/tests_runner/diagnostic_compact.py src/tests_runner/console_tee.py docs/TESTS_RUNNER_INTERFACE.md;export tools -s run_e2e_chromium.py`)* :
  - Enrichir `TestsRunner` et `run_e2e_chromium.py` pour que `<stem>.summary.log` remonte systématiquement la stacktrace complète d'échec E2E, les erreurs JS navigateur (`pageerror`, `console.error`) et un extrait DOM ciblé sans avoir à relancer manuellement.
- [ ] **0.2 [HOOKS E2E CONDITIONNELS PAR SUITE DANS `TestsRunner`]** *(Export : `export TestsRunner -s src/tests_runner/stage_tracker.py src/tests_runner/e2e_runner.py src/tests_runner/runner.py src/tests_runner/config_loader.py docs/TESTS_RUNNER_INTERFACE.md;export tools -s pyproject.toml run_e2e_chromium.py run_tests_clip.py`)* :
  - Permettre de déclarer des hooks E2E par suite dans `pyproject.toml` afin que `TestsRunner` exécute l'E2E de `ChromeAI-Assistant` dès que ses tests Node sont OK, et l'E2E de `ChromeAI` dès que Python + Node `ChromeAI` sont OK, en conservant la numérotation `[idx/total]` et le résumé unifié dans `tools_tests.log`.
- [ ] **0.3 [FACTORISATION `tools/shared_extension/` (ADAPTERS, PARSER, COMPOSER)]** *(Export : `export tools\ChromeAI-Assistant -s build.mjs tsconfig.json src/content/;export tools\ChromeAI -s build.mjs tsconfig.json src/content/adapters/ src/content/parser/spill_detector.ts src/content/parser/spill_heuristics.ts src/content/composer/`)* :
  - Privilégier un script PowerShell unique pour déplacer les briques communes (`adapters/`, `parser/spill_*`, `composer_ui_helper.ts`) dans `tools/shared_extension/` et mettre à jour les imports dans `ChromeAI` et `ChromeAI-Assistant`.
- [ ] **0.3b [AUDIT COMPARATIF `ChromeAI` vs `ChromeAI-Assistant` — BLOCS, DOUBLONS & BARRE COMPOSITEUR]** *(Export : `export tools\ChromeAI-Assistant -s manifest.json background.js src/content/index.ts src/content/block_grouper.ts src/content/composer/;export tools\ChromeAI -s manifest.json src/content/blocks/ src/content/composer/`)* :
  - **1. Comparer `ChromeAI` (`turn_grouper.ts` / `turn_group_renderer.ts` / `block_purge_helper.ts`) vs `ChromeAI-Assistant` (`block_grouper.ts`)** : aligner la détection du conteneur de tour unique (`turnSelector`), le masquage des balises `=== END_FILE ===` résiduelles, des cadres natifs vides et la récupération du texte débordé après `=== END_FILE ===`.
  - **2. Corriger la duplication persistante de `.gmc-assistant-card` sur Google AI Mode** :
    - Piste A : `findTurn` dans `block_grouper.ts` résout parfois deux conteneurs imbriqués distincts (`[data-scope-id="turn"]` vs `.mZJni`), créant 2 cartes dans le même tour ; verrouiller la recherche d'unicité sur le tour racine le plus haut (`el.closest("[data-scope-id='turn'], [data-aim-turn]") || findTurn(el)`).
    - Piste B : Google AI Mode maintient des clones `<pre>` cachés (`display: none` / `aria-hidden="true"` / `offsetParent === null`) pour l'accessibilité ou les animations ; ignorer les `<pre>` non visibles dans `scan()`.
    - Piste C : un ancien `MutationObserver` d'une exécution précédente peut rester actif après rechargement si `window.__gmcAssistantInit` est réinitialisé ; stocker l'instance `MutationObserver` active sur `window.__gmcAssistantObserver` et la déconnecter (`disconnect()`) avant toute réinjection.
  - **3. Comparer le positionnement compositeur et sécuriser `manifest.json`** : aligner `ChromeAI` et `ChromeAI-Assistant` sur la grille `div.esoFne` / `div.o8Wipc` de Google AI Mode et restreindre `host_permissions` dans `ChromeAI-Assistant/manifest.json` aux seuls domaines cibles Google et DeepSeek.
- [ ] **0.4 [JALON 2 `ChromeAI-Assistant` — BUDGET TOKENS & APERÇU SVG]** *(Export : `export tools\ChromeAI-Assistant;export tools\ChromeAI -s src/content/budget/ src/content/svg/ styles.css`)* :
  - Migrer le compteur de budget tokens et l'aperçu/téléchargement SVG dans `ChromeAI-Assistant` (100 % autonome sans `watch_clipboard`).
- [ ] **0.5 [ALLÈGEMENT `ChromeAI` — GREFFE « COPIER & PURGER » (DIFFÉRÉ)]** *(Export : `export tools\ChromeAI -s docs/TODO_REFONTE_ARCHITECTURE.md manifest.json src/content/index.ts src/content/blocks/`)* :
  - Greffer uniquement le bouton **« Copier & purger »** sur `.gmc-assistant-card` et coordonner l'insertion via `CustomEvent("gmc-chat-insert")`.
## Priorité 1 — Qualité code & fiabilité immédiate
- [ ] **3.110 [LENTEUR EXTRÊME EXTENSION & TIMEOUTS `/resolve-requested-files`]** *(Export : `export tools\ChromeAI -s src/content/runtime/content_lifecycle.ts src/content/ui/floating_bar_ui.ts tests/e2e/e2e_popup_scenarios.py tests/e2e/e2e_ui_and_stop_scenarios.py;export tools\watch_clipboard -s clipboard_watcher/file_request_resolver.py`)* :
  - **1. Validation E2E `_assert_popup_stop_and_start_cycle`** : recompiler `dist/background.js` (`npm --prefix tools\ChromeAI run build`) et valider le scénario E2E d'arrêt/réveil popup (`35/35`).
  - **2. Optimiser le scanning DOM et la résolution de fichiers** :
    - Côté `content_lifecycle.ts` / `floating_bar_ui.ts` : court-circuiter `isExternalMutation(records)` dès la première mutation externe trouvée et espacer le scan intermédiaire pendant le streaming (`1200–1500 ms` au lieu de `300 ms`).
    - Côté `file_request_resolver.py` : remplacer `os.walk` + `os.path.realpath` par fichier par un parcours `os.scandir(..., follow_symlinks=False)` avec filtrage par préfixe (`.venv`, `venv`, `.pytest`, `.mypy`, `.ruff`, `.tox`, `.next`, `.cache`, `.idea`, `.vscode`).
- [ ] **3.109 [SUITE AUDIT PERTINENCE TESTS NODE.JS & DÉCOUPAGE `extension_file_request.test.js`]** *(Export : `export tools\ChromeAI -m tests -s ChromeAI/tests/extension_git_docs_workflow.test.js ChromeAI/tests/extension_automation.test.js ChromeAI/tests/extension_file_request.test.js`)* :
  - **1. `extension_git_docs_workflow.test.js`** : remplacer les accès positionnels fragiles `.children.at(i)` par des recherches par classe ou libellé (`findButtonByText`).
  - **2. `extension_automation.test.js`** : remplacer l'assertion couplée à `CLEAN_COPY_DEBOUNCE_MS` par une vérification comportementale sur le délai `setTimeout` et renforcer les assertions sur `bad.py` (`SyntaxError`).
  - **3. `extension_file_request.test.js` (384 lignes)** : découper/alléger sous le plafond de 350 lignes effectives, remplacer `setImmediate` par une attente déterministe de promesses et exécuter `python run_tests_clip.py --no-clipboard --e2e`.
- [ ] **3.108 [STABILISATION BARRE FICHIERS, COMPOSITEUR, TODO & TESTS NODE.JS]** *(Export : `export tools\ChromeAI -s manifest.json src/content/composer/composer_ui_helper.ts src/content/composer/composer_ui.ts src/content/parser/file_request_detector.ts src/content/parser/file_request_bar_ui.ts src/content/panels/todo_panel.ts src/content/runtime/content_events.ts`)* :
  - **1. Vérification `manifest.json` & rechargement extension** : vérifier que `matches` dans `ChromeAI/manifest.json` contient bien les domaines Google/DeepSeek intacts, recharger l'extension dans `chrome://extensions` et valider la stabilité des boutons rapides (`Oui`, `Continue`, `Consignes`, `Excuse`) et de la barre `📎 Joindre`.
  - **2. Synchronisation pastille d'état en mode console PowerShell** (`src/content/runtime/content_bootstrap.ts`, `src/background/status_poller.ts`) : rafraîchir automatiquement la pastille d'événement (`REFRESH_STATUS`) lors d'une copie/assemblage détecté par le watcher même sans Native Messaging.
  - **3. Tests unitaires Node.js dédiés (zéro flakiness)** (`tests/extension_file_request.test.js`, `tests/extension_composer.test.js`, `tests/extension_todo_panel.test.js`) : non-clignotement `.gmc-file-req-bar`, ancrage boutons rapides avec `Retirer`, attente `dropFileVerified()` dans `TodoPanelManager.sendToAi()`.
## Priorité 2 — Outillage quotidien, CI & hygiène du code
- [ ] **2.5 [AUDIT DE PERTINENCE, DIAGNOSTIC D'ÉCHECS & RAPATRIEMENT E2E -> NODE.JS]** *(Export : `export tools\ChromeAI -m tests -s ChromeAI/tests watch_clipboard/tests`)* :
  - **Pertinence métier** : supprimer/fusionner les tests tautologiques ou doublures internes sans valeur réelle.
  - **Richesse des messages d'échec** : vérifier que chaque assertion (`assert*`) produit un diagnostic explicite (contexte, état attendu vs observé, extrait DOM/HTTP).
  - **Rapatriement E2E -> Node.js** : migrer les scénarios E2E Chromium purement logiques/DOM vers Node.js et ne garder en E2E que ce qui dépend réellement du navigateur (Service Worker MV3, Native Messaging, clipboard, rendu réel).
- [ ] **3.104 [EMPLACEMENT CONFIGURABLE DU JOURNAL IA (`c:\git\shared`)]** *(Export : `export tools\ChromeAI -s watch_clipboard/config_watch_clipboard.ini watch_clipboard/clipboard_watcher/config.py watch_clipboard/clipboard_watcher/http_routes_post.py watch_clipboard/clipboard_watcher/git_precommit_docs.py ChromeAI/popup.html ChromeAI/src/popup/index.ts`)* :
  - Rendre le chemin de stockage de `JOURNAL_REORIENTATIONS_IA.md` configurable (`journal_path = c:\git\shared\JOURNAL_REORIENTATIONS_IA.md`).
- [ ] **3.90 [E2E CHROMIUM — BANNIÈRE COMMIT & JOURNAL]** *(Export : `export tools\ChromeAI -m tests -s ChromeAI/tests/e2e`)* :
  - Ajouter les scénarios E2E couvrant `.gmc-git-top-banner` sur échec `POST /git-commit`, `📊 Insérer dans le journal` (`POST /journal-entry`) et `🔄 Revalider la doc`.
- [ ] **3.103 [ENVOI DES LOGS CI GITHUB KO À L'IA DEPUIS L'EXTENSION]** *(Export : `export tools\ChromeAI -s src/content/tests/test_actions.ts src/content/git/git_push_ui_helper.ts;export tools\watch_clipboard -s clipboard_watcher/script_args_inspector.py`)* :
  - Exposer l'option `--ci-logs` de `TestsRunner` dans la fenêtre d'options de `🧪 Lancer les tests` et ajouter un bouton rapide `📥 Logs CI KO`.
- [ ] **3.87 [OPTIONS `--python-only`, `--node-only` & STREAMING NODE.JS]** *(Export : `export tools\watch_clipboard -s tools/run_tests_clip.py`)* (*soumettre une micro-décision avant implémentation*) :
  - Ajouter `--python-only` et `--node-only`, afficher `[index/total]` sur Python et diffuser les tests Node.js en streaming temps réel.
- [ ] **3.101 [UNIFICATION VERROU `watcher_<port>.lock` & SCRUTATION PRESSE-PAPIERS]** *(Export : `export tools\watch_clipboard -s watch_clipboard.py clipboard_watcher/native_host.py clipboard_watcher/watcher.py`)* :
  - Unifier le chemin unique du verrou `watcher_<port>.lock` entre `ApplicationRunner` et `NativeMessagingHost` et éviter la double lecture presse-papiers dans `ClipboardWatcher._poll_once`.
- [ ] **3.102 [HISTORIQUE D'ASSEMBLAGE — COMPTEUR DE BLOCS REÇUS (`×N`)]** *(Export : `export tools\watch_clipboard -s clipboard_watcher/assembler.py clipboard_watcher/status_server.py;export tools\ChromeAI -s src/content/panels/event_history_panel.ts`)* (*soumettre une micro-décision avant implémentation*) :
  - Afficher le compteur de mises à jour `×N` dans la popin *Suivi d'assemblage*.
- [ ] **3.105 [ISOLATION DU LANCEUR NATIVE MESSAGING]** *(Export : `export tools\ChromeAI -s manifest.json;export tools\watch_clipboard -s install_native_host.py`)* (*soumettre une micro-décision avant implémentation*) :
  - Isoler physiquement les artefacts et scripts du lanceur Native Messaging dans un sous-dossier dédié `native_launcher/`.

## Priorité 3 — Ergonomie des popins & barre flottante
- [ ] **3.77 [ERGONOMIE BARRE FLOTTANTE — DÉPLACEMENT / REPLI COMPACT]** *(Export : `export tools\ChromeAI -s src/content/ui/floating_bar_ui.ts styles.css`)* (*soumettre une micro-décision avant implémentation*) :
  - Ajouter un mode repliable compact (`−` / `+`) et/ou une poignée de déplacement avec mémorisation de position.
- [ ] **3.78 [ERGONOMIE POPINS — FERMETURE `ÉCHAP`, CASCADE & DENSITÉ DES LIGNES]** *(Export : `export tools\ChromeAI -s src/content/ui/panel_drag_helper.ts src/content/panels/event_history_panel.ts styles.css`)* (*soumettre une micro-décision avant implémentation*) :
  - Ajouter la fermeture clavier via `Escape` sur la popin active, un décalage en cascade (`+24px`) à l'ouverture multiple et l'allègement horizontal des actions par ligne dans *Suivi d'assemblage*.
