# TODO — Ergonomie & harmonisation des popins (`ChromeAI`)

## 1. Redimensionnement, prompts configurables & rapports de tests (à arbitrer 1 choix à la fois)
- [ ] **Permettre de personnaliser facilement tous les textes/prompts auto-envoyés par l'extension (`prompt_templates.js` / `styles.css` / `chrome.storage.local`)** :
  - Centraliser l'ensemble des messages générés automatiquement par `ChromeAI` (échec de tests, erreur de syntaxe, emplacement hors workspace, `Continue`, demande de message de commit, diff seul, vérification de jauge tokens, alerte au 4e échec consécutif, etc.) dans un registre unique avec variables substituables (`{file}`, `{report}`, `{snippet}`, `{project}`).
  - Exposer un bouton / popin d'édition permettant de modifier librement chaque modèle de message depuis l'interface web (sauvegardé dans `chrome.storage.local`), avec aperçu des variables disponibles et bouton de restauration par défaut par message ou globalement.
- [ ] **Corriger le redimensionnement des popins depuis le coin haut-gauche (`panel_drag_helper.js` / `styles.css`)** :
  - Ajouter une poignée de redimensionnement en **haut à gauche** (et/ou bords haut et gauche) qui étire la fenêtre vers le haut et la gauche en maintenant le coin bas-droite fixe.
- [ ] **Bandeau de synthèse visuelle par pictos/compteurs + onglets `Résumé` / `Log complet` dans `Sortie tests` (`test_panel.js` / `styles.css`)** :
  - Afficher en haut de la popin `Sortie tests` un bandeau de badges avec pictogrammes et compteurs (**💥 Erreurs critiques / crashes**, **❌ Tests KO**, **📐 Erreurs qualité code**, **⚠️ Avertissements**) et remplacer le bouton bascule discret par de vrais onglets visibles (**`📋 Résumé`** / **`📜 Log complet`**).
- [ ] **Consultation et transmission facile à l'IA des fichiers générés via `--report-file` et `--coverage-file` (`test_process_utils.py` / `test_actions.js` / `test_panel.js`)** :
  - Corriger `read_runner_reports` pour lire les chemins personnalisés `--report-file` et `--coverage-file` et afficher des boutons d'action dédiés dans `Sortie tests` pour consulter et joindre chaque fichier à l'IA.

## 2. Harmonisation des popins `Périmètre d'export` & `Options de tests` (à arbitrer 1 choix à la fois)
- [ ] **Supprimer l'option d'export « Fichiers modifiés Git uniquement » (`export_menu.js` / `token_budget.js`)** :
  - Retirer le mode `modified` des options affichées dans la popin d'export de `ChromeAI` ainsi que sa recommandation automatique dans `getRecommendedExportMode()`.
- [ ] **Harmoniser complètement le design de la popin `Périmètre d'export` (`export_menu.js` / `styles.css`)** :
  - Aligner la palette sur le thème sombre unifié (`#0f172a` / `#1e293b`, bordures `#334155`, `accent-color: #38bdf8`), remplacer les fonds pleins criards par des cartes sombres sobres avec indicateur discret, badge `⭐ Recommandé` et colonne chiffrée alignée à droite.
- [ ] **Harmoniser la popin `Options de run_tests_clip.py` et garantir des descriptions pertinentes sur 100 % des paramètres (`script_args_inspector.py` / `test_args_menu.js` / `styles.css`)** :
  - Supprimer les noms techniques bruts (`no_clipboard`, `fix`, `failed_tests`, `min_coverage`), afficher `--no-clipboard` coché et verrouillé obligatoire dans le navigateur avec description française complète, et harmoniser le thème sombre des champs texte et cases à cocher.
