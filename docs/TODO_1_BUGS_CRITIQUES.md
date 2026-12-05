# Lot 1 — Bugs fonctionnels & qualité code

- [x] **1.4 Détection des en-têtes cassés (`assembler.py`, `status_server.py`, `content_automation.js`)** : bloquer les balises `FILE` / `FILE_PART` malformées, émettre `[ENTÊTE CASSÉ]`, exposer `/last-header-error` et transmettre à l'IA si `⚡ Fix ON`.

## Sous-lot A — `SpillDetector` & Groupes de blocs (`1.5` + `1.6`)
- [ ] **1.5 Débordement `SpillDetector` & masquage `END_FILE` (`spill_detector.js`, `block_controls_ui.js`)** : rattacher les listes/paragraphes hors bloc avant `END_FILE`, colorer la ligne de groupe en rouge (`gmc-row-spilled`) et masquer les balises `END_FILE` résiduelles.
- [ ] **1.6 Bouton individuel `📋` sur blocs secondaires (`block_controls_ui.js`, `turn_grouper.js`)** : corriger la copie/purge individuelle du dernier membre d'un groupe multi-blocs et ajouter le test unitaire associé.

## Sous-lot B — Bouclier d'édition & Options de tests (`1.7` + `1.11`)
- [ ] **1.7 Verrouillage `--no-clipboard` dans `Options de tests` (`test_args_menu.js`, `test_runner_api.py`)** : afficher `--no-clipboard` coché et `disabled` avec mention obligatoire navigateur.
- [ ] **1.11 Bouclier anti-édition d'ancien prompt & ciblage du compositeur (`chat_injector.js`, `file_attacher.js`)** : lors de la fermeture d'une popin flottante, exclure dans `chat_injector.js::findChatInputElement` tout champ contenu dans un tour de l'historique (`user-query`, `model-response`, `[data-scope-id="turn"]`, `[data-aim-turn]`, `.mZJni`, `.ds-message`), ajouter `file_attacher.js::isEditPromptButton(el)` (boutons `aria-label`/`title` contenant `modifier`, `edit`, `éditer` dans un tour utilisateur) et le bloquer dans `blockNativeControls` (`armShield`) ainsi que dans `findSubmitButton`.

## Sous-lot C — Nettoyage technique & Qualité code (`1.8` + `1.9` + `1.10`)
- [ ] **1.8 Suppression du module mort `watch_clipboard/clipboard_watcher/test_session.py`** : supprimer le fichier et vérifier l'absence de référence.
- [ ] **1.9 Découpage des fonctions > 35 lignes (`watcher.py`, `exporter.py`)** : ramener `watcher.py::_poll_loop` et `exporter.py::__init__` à ≤ 35 lignes (`bg_routes.js::buildRoutes` déjà traité).
- [ ] **1.10 Élimination du `ResourceWarning`** : fermer proprement les sockets/serveurs HTTP ouverts dans les tests Python (`test_deep_branches.py` et suites HTTP).
