# Lot 1 — Bugs fonctionnels & qualité code

- [ ] **1.1 Ciblage conteneur compositeur (`composer_ui.js`)** : remonter dans `findFullComposerBox` jusqu'au conteneur englobant saisie + bouton `+` + bouton micro/envoi afin d'appliquer la teinte sur toute la largeur et placer la pastille tokens à droite près du micro (`mountBudgetPillNearMic`).
- [ ] **1.2 État transitoire « ⏳ En attente du watcher... » (`block_ack_helper.js`, `block_controls_ui.js`)** : mettre à jour immédiatement au clic sur `📋 Copier & purger` le bouton cliqué et l'en-tête visible (`groupTitleEl` / `labelEl`), puis passer à l'état purgé ou afficher `⚠️ Non reçu par le watcher (réessayer)`.
- [ ] **1.3 Seuil de confirmation de saturation à l'export (`token_budget.js`, `export_chunk_sender.js`)** : déclencher `confirm()` uniquement lorsque la projection totale dépasse réellement le seuil de risque du modèle actif (jamais sur un export validé en vert).
- [ ] **1.4 Détection des en-têtes cassés (`assembler.py`, `status_server.py`, `content_automation.js`)** : bloquer les balises `FILE` / `FILE_PART` malformées, émettre `[ENTÊTE CASSÉ]`, exposer `/last-header-error` et transmettre à l'IA si `⚡ Fix ON`.
- [ ] **1.5 Débordement `SpillDetector` & masquage `END_FILE` (`spill_detector.js`, `block_controls_ui.js`)** : rattacher les listes/paragraphes hors bloc avant `END_FILE`, colorer la ligne de groupe en rouge (`gmc-row-spilled`) et masquer les balises `END_FILE` résiduelles.
- [ ] **1.6 Bouton individuel `📋` sur blocs secondaires (`block_controls_ui.js`, `turn_grouper.js`)** : corriger la copie/purge individuelle du dernier membre d'un groupe multi-blocs et ajouter le test unitaire associé.
- [ ] **1.7 Verrouillage `--no-clipboard` dans `Options de tests` (`test_args_menu.js`, `test_runner_api.py`)** : afficher `--no-clipboard` coché et `disabled` avec mention obligatoire navigateur.
- [ ] **1.8 Suppression du module mort `watch_clipboard/clipboard_watcher/test_session.py`** : supprimer le fichier et vérifier l'absence de référence.
- [ ] **1.9 Découpage des fonctions > 35 lignes** : ramener `watcher.py::_poll_loop`, `exporter.py::__init__` et `bg_routes.js::buildRoutes` à ≤ 35 lignes.
- [ ] **1.10 Élimination du `ResourceWarning`** : fermer proprement les sockets/serveurs HTTP ouverts dans les tests Python.
