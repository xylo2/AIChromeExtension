# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.35 [ARRÊT AUTO WATCHER] Arrêter automatiquement `watch_clipboard` à la fermeture de l'extension / du navigateur**
  (`watch_clipboard/config_watch_clipboard.ini`,
  `watch_clipboard/clipboard_watcher/native_host.py`,
  `watch_clipboard/clipboard_watcher/watcher.py`,
  `ChromeAI/background.js`) :
  - *Problème* : lorsque l'extension est désactivée/supprimée ou que le navigateur
    est fermé, le processus `watch_clipboard` reste actif en arrière-plan
    (`auto_exit_on_browser_close = false` dans `config_watch_clipboard.ini`).
  - *Attendus* :
    1. Activer l'arrêt automatique à la fermeture du navigateur / de l'extension
       (surveillance du processus navigateur parent et/ou arrêt via cycle de vie
       du service worker / port Native Messaging).
    2. Couvrir ce comportement par des tests unitaires Python et JS.
- [ ] **3.34 [BOUTON COMMIT INVALIDATION] Masquer `💬 Générer commit` si tests relancés**
  (`ChromeAI/content.js`, `ChromeAI/test_actions.js`, `ChromeAI/composer_ui.js`,
  `ChromeAI/tests/extension_git_docs_workflow.test.js`) :
  - *Problème* : après `📝 Diff -> Docs & Commit`, le bouton `💬 Générer commit`
    reste affiché même si des corrections ont exigé de relancer les tests.
  - *Attendus* :
    1. Remettre `canRequestCommitMsg = false` dès qu'une exécution de tests démarre
       ou que de nouveaux fichiers code sont modifiés après l'envoi du diff.
    2. Couvrir ce cas par un test unitaire dans `extension_git_docs_workflow.test.js`.
- [ ] **3.33 [COMPOSER CHEVAUCHEMENT] Éviter le chevauchement pastille / boutons rapides**
  (`ChromeAI/composer_ui.js`, `ChromeAI/styles.css`,
  `ChromeAI/tests/extension_composer_attacher.test.js`) :
  - *Problème* : après envoi ou apparition d'une puce `Canvas ×`, la pastille budget
    chevauche `🎲 Excuse` et le micro/envoi.
  - *Attendus* :
    1. Basculer automatiquement en rangée dédiée `.gmc-composer-below` dès que la
       largeur est contrainte ou qu'une puce native est présente (`flex-wrap: wrap`).
    2. Bannir tout débordement négatif et couvrir par un test unitaire.
- [ ] **3.30 [FICHIERS CITÉS UX] Liste visible & nettoyage instantané à l'envoi**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/content.js`,
  `ChromeAI/tests/extension_file_request.test.js`) :
  - *Problème* : la barre n'affiche qu'un compteur (en incluant `INSTRUCTIONS_IA.md`)
    et persiste jusqu'au prochain cycle de scan après l'envoi.
  - *Attendus* :
    1. Afficher explicitement les noms identifiés (avec infobulle complète) et
       filtrer `INSTRUCTIONS_IA.md` par défaut.
    2. Purger immédiatement `.gmc-file-req-bar` dès la soumission d'un message.
- [ ] **3.27 [TESTS CIBLÉS] Bouton d'exécution unitaire depuis le suivi watcher**
  (`ChromeAI/event_history_panel.js`, `ChromeAI/test_actions.js`,
  `watch_clipboard/clipboard_watcher/test_runner_api.py`, `TestsRunner`) :
  - *Besoin* : lorsqu'un fichier assemblé est un fichier de tests (`test_*.py`,
    `*.test.js`, etc.), afficher un bouton `🧪 Tester ce fichier` dans `Suivi
    d'assemblage` pour exécuter uniquement ce module sans `--min-coverage`.
- [ ] **3.20 Notification explicite des pauses volontaires de `Cycle ON`**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/suite_banner.js`,
  `ChromeAI/content_automation.js`) :
  - *Besoin* : afficher la raison et le compte à rebours lors des temporisations
    volontaires de `Cycle ON`, avec bouton d'envoi immédiat ou annulation.
- [ ] **3.21 Bouton `🔗 Voir CI GitHub` après un `git push` réussi**
  (`watch_clipboard/clipboard_watcher/git_api.py`,
  `ChromeAI/git_commit_ui.js`, `ChromeAI/bg_routes.js`) :
  - *Besoin* : retourner `ci_url` (`<repo_url>/actions`) depuis `POST /git-push` et
    afficher `🔗 Voir CI GitHub` dans la barre post-commit.
- [ ] **3.4 Popin `Sortie tests` avec pictos, onglets & contexte minimal**
  (`test_panel.js`, `test_actions.js`, `test_process_utils.py`) :
  bandeau pictos/compteurs (💥/❌/📐/⚠️), onglets `📋 Résumé` / `📜 Log complet`,
  boutons `📄 Voir <fichier>` et export ciblé `🎯 Contexte minimal`.
- [ ] **3.5 Clarifier les options d'export & harmoniser `Options de tests`**
  (`export_menu.js`, `export_prompt_helper.js`, `export_discovery.py`,
  `test_args_menu.js`, `styles.css`) :
  - *Attendus* :
    1. Expliciter l'intersection dossiers × type d'export et griser les modes à `0 fic.`.
    2. N'afficher la case `TODO` que si des fichiers `TODO` sont exclus par `.gitignore`.
    3. Ignorer les dossiers vides dans `list_top_folders`, badge `⭐ Recommandé` et
       cocher `--fail-on-warnings` par défaut.
- [ ] **3.6 Détection des lignes compactées/minifiées**
  (`tests_runner` / `check_code_rules.py`) : émettre un `WARNING` sur toute ligne
  compactant plusieurs instructions.
- [ ] **3.7 Alerte `*_INTERFACE.md` & `📘 Diff + Specs + Commit`**
  (`git_panel.js`, `composer_ui.js`, `assembler.py`) : alerter sur changement de
  signatures publiques sans maj `*_INTERFACE.md` et ajouter `📘 Diff + Specs + Commit`.
- [ ] **3.8 Verrous anti-dérive IA & seuil orange à `35 %`**
  (`token_budget.js`, `event_history_panel.js`, `INSTRUCTIONS_IA.md`) : abaisser le
  seuil orange à `35 %` et alerter au-delà de 2 fichiers modifiés dans un tour.
- [ ] **3.10 Jauge pondérée de fraîcheur `T6 ⚠️`**
  (`token_budget.js`, `composer_ui.js`) : afficher `📊 ~N / Max · T6 ⚠️` (`+0.5` tour
  court, `+1` tour avec code, alerte dès `6` tours).
- [ ] **3.11 Raccourcis `Alt+D`/`Alt+G` & compteur `📝 TODO (N)`**
  (`content_events.js`, `http_routes.py`, `floating_bar_ui.js`) : exposer
  `todoOpenCount` dans `/status` et câbler `Alt+D` / `Alt+G`.
- [ ] **3.12 Simplification de « 🎯 Relancer les tests KO »**
  (`test_actions.js`, `test_args_menu.js`, `test_runner_api.py`, `TestsRunner`) :
  revoir `extractFailedTestNames`, `--failed-tests` et le retrait de `--min-coverage`.
- [ ] **3.13 Calibration de la jauge de tokens**
  (`token_budget.js`, `composer_ui.js`) : compter pièces jointes `drop`/`paste`,
  images vision (`~1,2k` tok) et calibrer le ratio autour de `2.9`.
- [ ] **3.14 Détection générique des invites & tests auto en `Cycle ON`**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`) : auto-`Continue`
  concis sur question finale mentionnant un fichier et tests auto quand tout est `[OK]`.
- [ ] **3.15 Optimisation de la latence entre 1er bloc et lot suivant**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/cycle_directives.js`,
  `ChromeAI/block_ack_helper.js`) : réduire l'attente streaming/debounce de `650 ms`.
