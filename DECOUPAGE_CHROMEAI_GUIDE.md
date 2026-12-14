# Guide de découpage des 20 fichiers ChromeAI > 250 lignes

## 1. État actuel du dépôt
* **Tests fonctionnels :** 175/175 au vert (Python, Node.js, E2E Chromium).
* **Déjà découpés avec succès (4/24) :** `tools/ChromeAI/background.js`, `tools/ChromeAI/bg_native_helper.js`, `tools/ChromeAI/bg_routes.js`, `tools/ChromeAI/block_controls_ui.js`.
* **Reste à découper :** **20 fichiers** dans `tools/ChromeAI/`.

---

## 2. Règles strictes à appliquer sur chaque fichier
1. **Un seul fichier source traité par tour** (jamais plusieurs fichiers à la fois).
2. **Préservation absolue des contrats publics :**
   * Conserver exactement le nom de classe, la variable globale (`window.Gmc...` ou `globalThis.Gmc...`), la signature du constructeur et toutes les méthodes existantes du fichier d'origine.
   * Extraire uniquement des blocs internes cohérents vers un helper frère (`tools/ChromeAI/<domaine>_helper.js` ou `tools/ChromeAI/<domaine>_render.js`) et déléguer depuis la méthode d'origine.
   * **Repli local obligatoire :** dans le fichier d'origine, toujours garder un fallback (`if (window.GmcNouveauHelper) return ...;`) afin que les tests unitaires qui chargent le fichier isolément continuent de passer sans modification.
3. **Contraintes qualité (`TestsRunner` / `tools/INSTRUCTIONS_IA.md`) :**
   * Tout fichier `.js` produit (original réduit + helper créé) doit faire **<= 250 lignes** (viser **<= 210 lignes**).
   * Toute fonction/méthode doit faire **<= 35 lignes** (plafond bloquant à 50 lignes).
   * **<= 88 caractères par ligne** (aucune ligne compactée, aucune instruction multiple sur une ligne).
   * En-tête `// SPDX-License-Identifier: GPL-3.0-or-later` + `// Copyright (C) 2026 Utilisateur_A` et **JSDoc `/** ... */` obligatoire** au-dessus de chaque classe et chaque méthode.
   * **Zéro triple backtick littéral** dans le code (utiliser `String.fromCharCode(96)`).
4. **Protocole de livraison :**
   * Blocs `=== FILE_PART: tools/ChromeAI/... | k/N ===` de **<= 55 lignes par bloc** (sans lignes vides en fin de bloc pour éviter tout décalage d'assemblage).
   * **Protection des URLs dans `tools/ChromeAI/manifest.json` :** les filtres web réécrivent parfois les motifs `*://...` de la clé `"matches"` en `about:sanitized` lors d'une réécriture complète. Mettre à jour uniquement le tableau `"js"` via `=== FILE_PART ===` (ou vérifier via `git diff tools/ChromeAI/manifest.json` que `"matches"` garde intactes ses 4 entrées `*://*about:sanitized*`, `*://*.google.fr/*`, `*://https://deepseek.com*`, `*://*about:sanitized*`).

---

## 3. Liste des 20 fichiers à découper (classés du plus simple au plus gros)

### Lot A : Découpages rapides (< 305 lignes — 10 fichiers)
1. `tools/ChromeAI/todo_panel.js` (252 lignes) -> extraire le rendu du sélecteur d'onglets et des boutons dans `tools/ChromeAI/todo_panel_ui.js`.
2. `tools/ChromeAI/git_scan_ui_helper.js` (253 lignes) -> extraire le rendu de la barre d'actions post-commit / journal dans `tools/ChromeAI/git_post_commit_ui.js`.
3. `tools/ChromeAI/svg_preview.js` (264 lignes) -> extraire la modale/infobulle plein écran dans `tools/ChromeAI/svg_preview_tooltip.js`.
4. `tools/ChromeAI/cycle_automation.js` (275 lignes) -> extraire le calcul d'attente et la gestion du quota horaire dans `tools/ChromeAI/cycle_wait_helper.js`.
5. `tools/ChromeAI/popup.js` (284 lignes) -> extraire la gestion des dossiers workspace et du sélecteur de projet dans `tools/ChromeAI/popup_workspace_ui.js`.
6. `tools/ChromeAI/git_panel.js` (285 lignes) -> extraire la construction du prompt de commit et l'extraction du message dans `tools/ChromeAI/git_commit_prompt.js`.
7. `tools/ChromeAI/panel_drag_helper.js` (289 lignes) -> extraire le calcul géométrique des 8 bords de redimensionnement dans `tools/ChromeAI/panel_resize_math.js`.
8. `tools/ChromeAI/token_budget.js` (298 lignes) -> extraire le calcul des seuils et de la jauge par fournisseur dans `tools/ChromeAI/token_budget_calc.js`.
9. `tools/ChromeAI/file_attacher.js` (302 lignes) -> extraire l'ouverture du menu `+` et la révélation de l'input caché dans `tools/ChromeAI/file_attacher_menu.js`.
10. `tools/ChromeAI/block_manager.js` (304 lignes) -> extraire les opérations de lot (`copyAndPurgeFrom`, `copyAndPurgeAll`, `purgeAll`) dans `tools/ChromeAI/block_batch_helper.js`.

### Lot B : Découpages moyens (340 à 400 lignes — 7 fichiers)
11. `tools/ChromeAI/cycle_directives.js` (344 lignes) -> extraire la détection des réponses IA (quota, questions, fin de tâche) dans `tools/ChromeAI/cycle_response_parser.js`.
12. `tools/ChromeAI/file_request_detector.js` (344 lignes) -> extraire le rendu de la barre flottante de fichiers demandés dans `tools/ChromeAI/file_request_bar_ui.js`.
13. `tools/ChromeAI/content_automation.js` (354 lignes) -> extraire le traitement des erreurs serveur (syntaxe, chemin, en-tête) dans `tools/ChromeAI/content_error_prompts.js`.
14. `tools/ChromeAI/export_menu.js` (357 lignes) -> extraire le rendu de la modale d'aperçu et sélection de dossiers dans `tools/ChromeAI/export_menu_ui.js`.
15. `tools/ChromeAI/composer_ui.js` (360 lignes) -> extraire la détection du conteneur de saisie et le placement DOM dans `tools/ChromeAI/composer_mount_helper.js`.
16. `tools/ChromeAI/event_history_panel.js` (362 lignes) -> extraire le rendu des lignes d'événements et boutons `.prev` dans `tools/ChromeAI/event_history_row_ui.js`.
17. `tools/ChromeAI/content_events.js` (378 lignes) -> extraire la gestion du streaming de build (`build_package.py`) dans `tools/ChromeAI/content_build_events.js`.

### Lot C : Gros fichiers (> 395 lignes — 3 fichiers)
18. `tools/ChromeAI/spill_detector.js` (397 lignes) -> extraire le découpage des blocs fusionnés (`splitMergedBlocks`) et l'absorption jusqu'à `END_FILE` dans `tools/ChromeAI/spill_merge_helper.js`.
19. `tools/ChromeAI/chat_injector.js` (421 lignes) -> extraire la détection des champs de saisie et l'exclusion de l'historique dans `tools/ChromeAI/chat_input_finder.js`.
20. `tools/ChromeAI/floating_bar_ui.js` (682 lignes) -> découper en 2 helpers : `tools/ChromeAI/floating_bar_widgets.js` (création des boutons/pastilles) et `tools/ChromeAI/floating_bar_state.js` (mise à jour des badges, verrouillage et nettoyage DOM).

---

## 4. Fichiers contenant des listes manuelles de scripts `.js` à maintenir synchronisées
Chaque fois qu'un nouveau fichier `.js` est créé dans `tools/ChromeAI/`, vérifier ces emplacements :

### Fichiers de production (obligatoires pour l'extension)
1. **`tools/ChromeAI/manifest.json`** (`content_scripts[0].js`) : déclarer tout nouveau content script **juste avant** le module qui l'appelle.
2. **`tools/ChromeAI/popup.html`** (`<script src="...">`) : déclarer tout helper utilisé par `tools/ChromeAI/popup.js` avant `<script src="popup.js">`.
3. **`tools/ChromeAI/background.js`** (`importScripts(...)`) : uniquement si un helper background est ajouté.

### Fichiers de tests qui chargent des listes manuelles de `.js`
*(Remarque : `tools/ChromeAI/tests/helpers/real_server_harness.js` lit `tools/ChromeAI/manifest.json` dynamiquement pour les content scripts, mais liste manuellement les scripts `bg_*.js`.)*
1. **`tools/ChromeAI/tests/extension_logic.test.js`** :
   * Constante `JS_MODULES` (lignes 12-38) : doit être strictement identique à `tools/ChromeAI/manifest.json -> content_scripts[0].js`.
   * Tableau `extra` dans le test `"chaque module respecte les règles d'affichage web"` (lignes 50-55) : liste les scripts `bg_*.js` et `popup*.js`.
   * Boucle `for (const mod of [...])` du 3e test (lignes 135-153).
2. **`tools/ChromeAI/tests/block_ack_helper.test.js`** (ligne 126) : charge manuellement la chaîne `block_*.js` / `turn_*.js`.
3. **`tools/ChromeAI/tests/extension_delete_file.test.js`** (ligne 30) : charge manuellement `spill_*.js`, `block_*.js`, `floating_bar_ui.js`.
4. **`tools/ChromeAI/tests/extension_grouping.test.js`** (lignes 108-115) : charge manuellement `spill_*.js`, `block_*.js`, `turn_*.js`.
5. **`tools/ChromeAI/tests/extension_panels.test.js`** (lignes 58, 121, 200) : charge manuellement `file_attacher.js`, `chat_injector.js`, `svg_*.js`, `block_*.js`, `git_*.js`, `bg_*.js`.
6. **`tools/ChromeAI/tests/extension_popup_folders.test.js`** (lignes 69-74) : charge manuellement `popup_view.js`, `popup.js`, `bg_*.js`, `content_events.js`.
7. **`tools/ChromeAI/tests/extension_project_switch.test.js`** (lignes 73, 155) : charge manuellement `bg_*.js` et `content_*.js`.
8. **`tools/ChromeAI/tests/extension_security_and_start.test.js`** (lignes 41, 86, 129) : charge manuellement `svg_*.js`, `bg_*.js`, `background.js`.
9. **`tools/ChromeAI/tests/helpers/real_server_harness.js`** (lignes 206-216) : liste manuellement les scripts `bg_*.js`.
