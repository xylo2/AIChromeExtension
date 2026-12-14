# Guide de découpage des fichiers ChromeAI > 250 lignes

## 1. État actuel du dépôt (14/12/2026 — 15h10)
* **Tests fonctionnels :** 175/175 au vert (Python, Node.js, E2E Chromium).
* **Déjà découpés ou passés sous 250 lignes (10/24) :** `background.js`, `bg_native_helper.js`, `bg_routes.js`, `block_controls_ui.js`, `todo_panel.js`, `git_scan_ui_helper.js`, `svg_preview.js`, `cycle_automation.js`, `git_panel.js`, `token_budget.js`.
* **Reste à découper :** **14 fichiers** dans `tools/ChromeAI/` + **3 fonctions longues** (> 50 lignes).

---

## 2. Règles strictes à appliquer sur chaque fichier
1. **Un seul fichier source traité par tour** (jamais plusieurs fichiers à la fois).
2. **Préservation absolue des contrats publics :**
   * Conserver exactement le nom de classe, la variable globale (`window.Gmc...` ou `globalThis.Gmc...`), la signature du constructeur et toutes les méthodes existantes.
   * Extraire uniquement des blocs internes cohérents vers un helper frère (`tools/ChromeAI/<domaine>_helper.js` ou `<domaine>_render.js`) et déléguer depuis la méthode d'origine.
   * **Repli local obligatoire :** dans le fichier d'origine, toujours garder un fallback (`if (window.GmcNouveauHelper) return ...;`) pour que les tests unitaires isolés passent sans modification.
3. **Contraintes qualité (`TestsRunner` / `tools/INSTRUCTIONS_IA.md`) :**
   * Tout fichier `.js` produit (original réduit + helper créé) doit faire **<= 250 lignes** (viser **<= 210 lignes**).
   * Toute fonction/méthode doit faire **<= 35 lignes** (plafond bloquant à 50 lignes).
   * **<= 88 caractères par ligne** (aucune ligne compactée, aucune instruction multiple sur une ligne).
   * En-tête `// SPDX-License-Identifier: GPL-3.0-or-later` + `// Copyright (C) 2026 Utilisateur_A` et **JSDoc `/** ... */` obligatoire** au-dessus de chaque classe et chaque méthode.
   * **Zéro triple backtick littéral** dans le code (utiliser `String.fromCharCode(96)`).
4. **Protocole de livraison :**
   * Blocs `=== FILE_PART: tools/ChromeAI/... | k/N ===` de **<= 55 lignes par bloc** (sans lignes vides en fin de bloc).
   * **Protection des URLs dans `tools/ChromeAI/manifest.json` :** mettre à jour uniquement le tableau `"js"` via `=== FILE_PART ===` pour préserver la clé `"matches"`.

---

## 3. Liste des 14 fichiers restants à découper (du plus petit au plus gros)

### Lot A : Ajustements fins (253 à 259 lignes — 4 fichiers)
1. `tools/ChromeAI/popup.js` (253 lignes) -> extraire la gestion des dossiers workspace et du sélecteur de projet dans `tools/ChromeAI/popup_workspace_ui.js`.
2. `tools/ChromeAI/file_attacher.js` (254 lignes) -> extraire la révélation de l'input caché et découpager `selectCompatibleFileInput` (174 lignes) dans `tools/ChromeAI/file_attacher_menu.js`.
3. `tools/ChromeAI/block_manager.js` (256 lignes) -> extraire les opérations de lot (`copyAndPurgeFrom`, `copyAndPurgeAll`, `purgeAll`) dans `tools/ChromeAI/block_batch_helper.js`.
4. `tools/ChromeAI/panel_drag_helper.js` (259 lignes) -> extraire le calcul géométrique des 8 bords de redimensionnement dans `tools/ChromeAI/panel_resize_math.js`.

### Lot B : Découpages moyens (300 à 360 lignes — 9 fichiers)
5. `tools/ChromeAI/cycle_directives.js` (300 lignes) -> extraire la détection des réponses IA (quota, questions, fin de tâche) dans `tools/ChromeAI/cycle_response_parser.js`.
6. `tools/ChromeAI/file_request_detector.js` (309 lignes) -> extraire le rendu de la barre flottante de fichiers demandés dans `tools/ChromeAI/file_request_bar_ui.js`.
7. `tools/ChromeAI/content_automation.js` (312 lignes) -> extraire le traitement des erreurs serveur (syntaxe, chemin, en-tête) dans `tools/ChromeAI/content_error_prompts.js`.
8. `tools/ChromeAI/export_menu.js` (321 lignes) -> extraire le rendu de la modale d'aperçu et sélection de dossiers dans `tools/ChromeAI/export_menu_ui.js`.
9. `tools/ChromeAI/composer_ui.js` (323 lignes) -> extraire la détection du conteneur de saisie et le placement DOM dans `tools/ChromeAI/composer_mount_helper.js`.
10. `tools/ChromeAI/event_history_panel.js` (325 lignes) -> extraire le rendu des lignes d'événements et boutons `.prev` dans `tools/ChromeAI/event_history_row_ui.js`.
11. `tools/ChromeAI/content_events.js` (335 lignes) -> extraire la gestion du streaming de build (`build_package.py`) dans `tools/ChromeAI/content_build_events.js`.
12. `tools/ChromeAI/chat_injector.js` (351 lignes) -> extraire la détection des champs de saisie et l'exclusion de l'historique dans `tools/ChromeAI/chat_input_finder.js`.
13. `tools/ChromeAI/spill_detector.js` (360 lignes) -> extraire le découpage des blocs fusionnés (`splitMergedBlocks`) et l'absorption jusqu'à `END_FILE` dans `tools/ChromeAI/spill_merge_helper.js`.

### Lot C : Gros fichier (> 650 lignes — 1 fichier)
14. `tools/ChromeAI/floating_bar_ui.js` (656 lignes) -> découper en 2 helpers : `tools/ChromeAI/floating_bar_widgets.js` (création des boutons/pastilles) et `tools/ChromeAI/floating_bar_state.js` (mise à jour des badges, verrouillage et nettoyage DOM).

### Correctifs annexes (fonctions > 50 lignes & suites de tests > 90 lignes)
* **Fonctions bloquantes :** `background.js::broadcastStateToTabs` (139 lignes), `file_attacher.js::selectCompatibleFileInput` (174 lignes), `tests/extension_grouping.test.js::createDomSandbox` (147 lignes).
* **Blocs `describe`/`test` > 90 lignes :** 14 suites dans `tools/ChromeAI/tests/*.test.js` (de 91 à 193 lignes) à scinder en sous-blocs `test(...)` plus courts.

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
