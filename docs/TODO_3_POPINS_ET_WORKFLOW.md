# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.33 [COMPOSER CHEVAUCHEMENT] Éviter le chevauchement de la pastille budget et des boutons rapides après re-rendu du compositeur**
  (`ChromeAI/composer_ui.js`, `ChromeAI/styles.css`,
  `ChromeAI/tests/extension_composer_attacher.test.js`) :
  - *Problème constaté* : après l'envoi d'un message ou l'apparition d'une puce native (`Canvas ×`) dans la barre inférieure du compositeur, le conteneur du compositeur se rétrécit ou se re-rend, faisant chevaucher `📊 ~120.4k / 1M tok` sur le bouton `🎲 Excuse` et l'icône micro/envoi.
  - *Attendus* :
    1. Détecter le manque de largeur disponible dans la ligne inférieure du compositeur (`flex-wrap: wrap` / `gap` propre ou bascule automatique en rangée dédiée `.gmc-composer-below` sous le compositeur dès que la largeur est contrainte ou qu'une puce native `Canvas ×` est présente).
    2. Empêcher tout `position: absolute` ou débordement négatif (`margin-left`) sur `.gmc-budget-pill` et `.gmc-composer-quick-group`, et couvrir ce cas de re-rendu par un test unitaire.
- [ ] **3.32 [MENU + GIT DIFF] Empêcher l'ouverture inopinée du menu natif `+` lors du clic sur `📝 Diff -> Docs & Commit`**
  (`ChromeAI/git_panel.js`, `ChromeAI/file_attacher.js`,
  `ChromeAI/tests/extension_composer_attacher.test.js`) :
  - *Problème constaté* : après clic sur `📝 Diff -> Docs & Commit`, la popin `Modifications Git` se ferme avant le rappel asynchrone `GIT_DIFF_SELECTED` ; lorsque `this.chat.dropFile(diffName, diffContent, false)` est appelé ensuite, le menu natif `+` (`Ajouter des images / Ajouter des fichiers`) s'ouvre et reste affiché par-dessus le compositeur.
  - *Attendus* :
    1. Attacher le diff sans ouvrir le menu déroulant natif `+` (utiliser `dropFileVerified` / dépôt direct sur `<input type="file">` ou `DragEvent` sans cliquer sur le bouton `+`, ou refermer immédiatement le menu `+` via `Escape` / bouclier `plusMenuGuardUntil`).
    2. Couvrir ce scénario par un test unitaire dans `extension_composer_attacher.test.js`.
- [ ] **3.30 [FICHIERS CITÉS UX] Liste visible des fichiers détectés & nettoyage instantané à l'envoi**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/content.js`,
  `ChromeAI/tests/extension_file_request.test.js`) :
  - *Problème constaté* :
    1. La barre d'action affiche uniquement un compteur (`📄 3 fichier(s) cité(s)`) sans montrer directement les noms des fichiers identifiés (ex. `INSTRUCTIONS_IA.md` inclus à tort aux côtés des fichiers demandés).
    2. Après soumission d'un message ou d'une pièce jointe, la barre d'action et l'état visuel de la fenêtre mettent du temps à redevenir propres (persistance jusqu'au prochain cycle de scan complet).
  - *Attendus* :
    1. Afficher explicitement la liste des noms de fichiers identifiés directement dans la barre (ex. `📄 3 fichier(s) : a.js, b.js, c.md`, tronquée proprement avec infobulle complète au survol) et filtrer les fichiers de consignes génériques (`INSTRUCTIONS_IA.md`) sauf demande explicite.
    2. Purger immédiatement la barre d'action (`.gmc-file-req-bar`) dès la soumission d'un message (`submit` / `Enter` / clic envoi) ou dès que l'utilisateur commence un nouveau tour, sans attendre le timer de scan.
- [ ] **3.27 [TESTS CIBLÉS] Bouton d'exécution unitaire d'un fichier de tests depuis le suivi du watcher**
  (`ChromeAI/event_history_panel.js`, `ChromeAI/test_actions.js`,
  `watch_clipboard/clipboard_watcher/test_runner_api.py`, `TestsRunner`) :
  - *Besoin* : dans le suivi/statut du watcher (`Suivi d'assemblage`), lorsqu'un fichier assemblé est un fichier de tests (ex. `test_*.py`, `*_test.py`, `*.test.js`, `*.spec.js`), afficher un bouton dédié (ex. `🧪 Tester ce fichier`) permettant d'exécuter **uniquement** ce fichier de tests (sans lancer toute la suite ni le contrôle de couverture globale).
  - *Attendus* :
    1. Détecter les chemins de fichiers de tests dans `event_history_panel.js` et afficher un bouton d'action rapide à côté du fichier dans `Suivi d'assemblage`.
    2. Transmettre ce fichier cible à `POST /run-tests` (`test_actions.js` -> `test_runner_api.py`) pour n'exécuter que les tests de ce module (sans `--min-coverage`).
- [ ] **3.20 Notification explicite des pauses volontaires de `Cycle ON`**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/suite_banner.js`,
  `ChromeAI/content_automation.js`) :
  - *Besoin* : lorsque `Cycle ON` temporise volontairement (délai anti-spam / anti-blocage IA avant l'envoi automatique de `Continue` ou du prompt suivant, attente de fin de streaming ou temporisation inter-tours), afficher clairement à l'utilisateur la raison et le compte à rebours restant (sur la bannière flottante ou le bouton `🔄 Cycle ON` avec bouton d'envoi immédiat / annulation).
- [ ] **3.21 Bouton `🔗 Voir CI GitHub` après un `git push` réussi**
  (`watch_clipboard/clipboard_watcher/git_api.py`,
  `ChromeAI/git_commit_ui.js`, `ChromeAI/bg_routes.js`) :
  - *Besoin* : après `✅ Push origin OK`, afficher un bouton dans la barre d'action du bloc `COMMIT_MESSAGE` ouvrant un nouvel onglet sur la page Actions/CI du dépôt distant (`<url_repo>/actions`).
  - *Pistes* : dans `GitOperations._execute_push`, extraire l'URL du remote (`git remote get-url <remote>`), la normaliser en HTTPS (conversion SSH `git@host:user/repo.git` -> `https://host/user/repo` et retrait `.git`), retourner `ci_url` (`<repo_url>/actions`) dans la réponse JSON de `POST /git-push`, puis créer le bouton dans `GitCommitUiHelper.createPushButton` (`window.open(res.ci_url, "_blank", "noopener")`).
- [ ] **3.4 Popin `Sortie tests` avec pictos, onglets & contexte minimal**
  (`test_panel.js`, `test_actions.js`, `test_process_utils.py`) :
  bandeau pictos/compteurs (💥/❌/📐/⚠️), onglets `📋 Résumé` / `📜 Log complet`, boutons `📄 Voir <fichier>` et export ciblé `🎯 Contexte minimal` avec tooltip des fichiers envoyés.
- [ ] **3.5 Clarifier les options d'export & harmoniser `Options de tests`**
  (`export_menu.js`, `export_prompt_helper.js`, `export_discovery.py`,
  `test_args_menu.js`, `styles.css`) :
  - *Problème* : la combinaison entre les dossiers cochés (`ChromeAI`, `tests`, `watch_clipboard`...) et les boutons de périmètre (`Code uniquement`, `Tests uniquement`, `Squelette`, `Complet`) est ambiguë. De plus, lorsque `TODO.md` / `docs/TODO_*.md` ne sont **pas** dans `.gitignore`, ils sont déjà exportés par défaut, rendant la case `TODO` décochée trompeuse. Enfin, un dossier supprimé (`export`) peut subsister localement s'il reste vide.
  - *Attendus* :
    1. Expliciter la règle de filtrage dans la popin (`Filtre dossiers (appliqué en intersection avec le type ci-dessous)`), afficher un sous-titre clair sous chaque mode (ex. `Tests uniquement : fichiers de tests situés dans les dossiers cochés`) et désactiver (`0 fic.`) un mode lorsque l'intersection est vide.
    2. N'afficher l'option/case `TODO` (`export_discovery.py` / `ProjectExporter`) **que** pour les fichiers `TODO` effectivement exclus par `.gitignore` (si aucun fichier `TODO` n'est gitignoré, ne pas afficher cette case puisqu'ils sont inclus d'office dans l'export).
    3. Ignorer les dossiers vides dans `list_top_folders` (`export_discovery.py`), aligner les compteurs à droite, afficher le badge `⭐ Recommandé` et cocher `--fail-on-warnings` par défaut dans `Options de tests`.
- [ ] **3.6 Détection des lignes compactées/minifiées**
  (`tests_runner` / `check_code_rules.py`) : émettre un `WARNING` sur toute ligne compactant plusieurs instructions.
- [ ] **3.7 Alerte `*_INTERFACE.md` & `📘 Diff + Specs + Commit`**
  (`git_panel.js`, `composer_ui.js`, `assembler.py`) : alerter sur changement de signatures publiques sans maj `*_INTERFACE.md` et ajouter le workflow `📘 Diff + Specs + Commit`.
- [ ] **3.8 Verrous anti-dérive IA & seuil orange à `35 %`**
  (`token_budget.js`, `event_history_panel.js`, `INSTRUCTIONS_IA.md`) : abaisser le seuil orange à `35 %` et alerter dans `Suivi d'assemblage` au-delà de 2 fichiers modifiés dans un tour.
- [ ] **3.10 Jauge pondérée de fraîcheur `T6 ⚠️`**
  (`token_budget.js`, `composer_ui.js`) : afficher `📊 ~N / Max · T6 ⚠️` (`+0.5` tour court, `+1` tour avec code, alerte dès `6` tours).
- [ ] **3.11 Raccourcis `Alt+D`/`Alt+G` & compteur `📝 TODO (N)`**
  (`content_events.js`, `http_routes.py`, `floating_bar_ui.js`) : exposer `todoOpenCount` dans `/status` et câbler `Alt+D` / `Alt+G`.
- [ ] **3.12 Simplification de « 🎯 Relancer les tests KO »**
  (`test_actions.js`, `test_args_menu.js`, `test_runner_api.py`, `TestsRunner`) : revoir `extractFailedTestNames`, `--failed-tests` et la désactivation de `--min-coverage` sur run partiel KO.
- [ ] **3.13 Calibration de la jauge de tokens**
  (`token_budget.js`, `composer_ui.js`) : compter pièces jointes `drop`/`paste`, images vision (`~1,2k` tok) et calibrer le ratio caractères/token autour de `2.9`.
- [ ] **3.14 Détection générique des invites & tests auto en `Cycle ON`**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`) : auto-`Continue` concis sur question finale mentionnant un fichier et lancement auto des tests complets quand tous les blocs sont `[OK]`.
- [ ] **3.15 Optimisation de la latence entre 1er bloc et lot suivant**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/cycle_directives.js`, `ChromeAI/block_ack_helper.js`) : réduire l'attente streaming/debounce de `650 ms` entre la 1re copie manuelle et le lot suivant.
