# TODO — Plan de consolidation et d'évolution (`ChromeAI` & `watch_clipboard`)

Suivi centralisé des spécifications validées (consignées dans [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md)) et regroupées par **lots cohérents d'exécution** afin d'éviter les allers-retours dispersés sur les mêmes fichiers.

## Ordre d'exécution des lots regroupés
1. **Lot A — Urgences Extension & Watcher (`ChromeAI/file_request_detector.js`, `watcher.py`, `background.js`, `popup.js`)** ✅ *(traité le 10/12/2026)* :
   - [x] **3.69 [EXTENSION KO — BARRE `📎 JOINDRE` ABSENTE]** : rétablir l'affichage de la barre `📎 Joindre N fichier(s)` lorsque l'assistant liste des fichiers en puces (`*`/`-`/•) sans balise `<code>` ni slash.
   - [x] **3.70 [REDÉMARRAGE INTEMPESTIF DU WATCHER À LA COPIE]** : corriger la signature `ctypes` 64-bit Win32 (`browser_monitor.py`, `win32_process_helper.py`), enrichir `KNOWN_BROWSERS` et isoler `stdin`/`CREATE_NO_WINDOW` dans `git_api.py`.
   - [x] **3.71 [BOUTON « ARRÊTER » SANS EFFET DANS LA POPUP]** : verrouiller `isStopping` dans `background.js`, remonter l'erreur dans `popup.js` et forcer l'arrêt propre dans `/shutdown` (`http_routes_post.py`).
2. **Lot B — Assemblage partiel & Garde-fou `[ATTENTE]` (`part_assembler.py`, `test_actions.js`, `win32_process_helper.py`)** ✅ *(traité le 10/12/2026)* :
   - [x] **3.68 [NE PLUS PURGER LES `.partK` SUR `1/N` À `N` CONSTANT]** : ne purger que les fragments excédentaires (`K > N`) lorsque `N` diminue.
   - [x] **3.67 [BLOQUER LANCEMENT TESTS SI FICHIERS EN `[ATTENTE]`]** : désactiver et bloquer tout lancement de tests tant qu'au moins un fichier est en `[ATTENTE]` dans l'historique du watcher.
3. **Lot C — Détection fichiers cités & Pièces jointes (`file_request_detector.js`, `file_attacher.js`)** ✅ *(traité le 10/12/2026)* :
   - [x] **3.42 / 3.43 / 3.48** : fiabiliser la détection après fermeture d'onglet, sur puces rondes (`•`), paires (`a.py et b.py`), répétitions et formulations variées.
   - [x] **3.46** : exclure les fichiers déjà livrés par l'IA dans le même message (même après purge DOM).
   - [x] **3.54** : empêcher la double pièce jointe lors du tout premier dépôt de la session.
4. **Lot D — Workflow Git, Journal transactionnel & Commit (`git_panel.js`, `git_commit_ui.js`, `git_api.py`, `todo_panel.js`)** ✅ *(traité le 10/12/2026)* :
   - [x] **3.72 [JOURNAL TRANSACTIONNEL IDEMPOTENT DANS WORKFLOW GIT]** : reconnaître `=== JOURNAL_ENTRY ===` (bouton `📊 Insérer dans le journal`, mise à jour idempotente par horodatage de début de session avec calcul auto de la durée et recalcul `Cumul`), puis revalidation de la doc avant génération de `=== COMMIT_MESSAGE ===`.
   - [x] **3.50 / 3.25 / 3.21 / 3.44** : encadrer `=== COMMIT_MESSAGE ===` en bloc de code (`INSTRUCTIONS_IA.md` allégé), sécuriser le périmètre `git commit`, bouton `🔗 Voir CI GitHub` après push et préfixe `<projet>/<chemin>` dans `TODO`.
   - [x] **3.75 [ACCÉLÉRER `git diff` GROUPÉ DANS `git_api.py`]** : remplacer la boucle `git ls-files --others` fichier par fichier par un seul appel groupé sur `diffable`.
5. **Lot E — Qualité statique, comptage de lignes & `TestsRunner` (`SyntaxChecker`, `TestsRunner`, `test_actions.js`, `test_args_menu.js`)** ✅ *(traité le 10/12/2026)* :
   - [x] **3.73 / 2.2 [OPTION A VALIDÉE : ALERTE `210` LIGNES + MÉTHODE COMPTAGE]** : avertissement doux dès `210` lignes imposant à l'IA de vérifier sa méthode de comptage (sauts de ligne / outil Python) + blocage dur à `250` lignes ; règles génériques centralisées dans `TestsRunner` et contrôles immédiats dans `watch_clipboard`.
   - [x] **3.58 / 3.6 / 3.63 / 3.57 / 3.27** : demander la cause si `> 250` lignes (et rappeler le découpage en classes), bloquer les lignes compactées JS/PY, relance KO avec noms techniques et sans `--coverage-file` parasite, cas échec couverture et bouton `🧪 Tester ce fichier`.
6. **Lot F — Automatisation `Cycle ON` & Quota horaire (`cycle_directives.js`, `cycle_automation.js`, `suite_banner.js`)** ✅ *(traité le 10/12/2026)* :
   - [x] **3.59 / 3.55 / 3.56 / 3.20** : reprise auto à `HH:MM` sur quota horaire + délai min `2 s`, consigne `Continue` au 1er tour, question de pertinence des tests au vert avant `Cycle OFF`, et notifications de pause avec compte à rebours.
7. **Lot G — Tests d'intégration E2E, Onglets & UI (`ChromeAI/tests/`, `content.js`, `token_budget.js`, `block_controls_ui.js`)** :
   - **3.66 [OPTION C VALIDÉE : HARNAIS NODE MULTI-CONTEXTES + PLAYWRIGHT E2E]** : chargement réel de `manifest.json` + serveur HTTP en CI et suite Chromium réel avant commit.
   - **3.39 / 3.49 / 3.13 / 3.4–3.12** : projet isolé par onglet (`sessionStorage`), aperçu disque après purge DOM, calibration tokens + pièces jointes et ergonomie des popins.
