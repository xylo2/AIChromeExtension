# Tâches à réaliser — `tools` (`ChromeAI` & `watch_clipboard`)

## 1. Switch dynamique de projet actif depuis la page web (watcher unique sur la racine)

### Objectif
Démarrer `watch_clipboard` une seule fois sur la racine du workspace (ex. `C:\git`) et permettre de basculer à chaud d'un projet à l'autre (y compris `tools`) directement depuis la barre flottante de la page web.

### 1.1 Configuration & Popup (`ChromeAI/popup.html`, `popup.js`, `popup_view.js`, `background.js`, `bg_routes.js`)
- [x] Retirer le sélecteur de projet cible (`targetDirSelect`) de `popup.html` et de `popup_view.js`.
- [x] Démarrer systématiquement `watch_clipboard` sur `rootDir` (`.` relatif à `rootDir`).
- [x] Exposer `GET /workspace-projects` sur `status_server.py` listant les sous-dossiers projets du workspace (en incluant `tools` et en ignorant `.git`, `.venv`, `.watch_clipboard`, `.watch_clipboard_runtime`, etc.).

### 1.2 Sélecteur de projet dans la barre flottante (`ChromeAI/content.js`, `content_events.js`, `styles.css`)
- [x] Ajouter un menu déroulant `<select class="gmc-project-select">` dans la barre flottante, alimenté par `GET /workspace-projects` et persisté dans `chrome.storage.local` (`activeWorkspaceProject`).
- [x] Lors d'un changement de projet dans le sélecteur web :
  - Réinitialiser l'état des tests (`lastFailedTests`, `lastTestsPassed`, couverture) et le drapeau `canRequestCommitMsg`.
  - Rafraîchir immédiatement `REFRESH_STATUS` avec le projet actif pour mettre à jour les boutons (`hasGit`, `hasRunTestsClip`, `hasBuildPackage`).

### 1.3 Ciblage par projet côté serveur local (`watch_clipboard/clipboard_watcher/`)
- [x] Accepter un paramètre `project` (validé par `_is_within_allowed_roots`) sur les routes `/status`, `/test-runner-args`, `/run-tests`, `/build-package`, `/export-*` et `/git-*`.
### 1.4 Assemblage, cache miroir & Tolérance au renumérotage (`clipboard_watcher/assembler.py`, `part_assembler.py`)
- [ ] Vérifier que `=== FILE: <Projet>/chemin/fichier.ext ===` écrit dans `<root>/<Projet>/chemin/fichier.ext` et que `READ_SAVED_FILE` / `SyntaxChecker` restent cohérents.
- [ ] Vérifier que `<root>/.watch_clipboard/` reproduit l'arborescence relative complète (`<root>/.watch_clipboard/<Projet>/chemin/fichier.ext.partN`) pour éviter toute collision entre projets et ne polluer aucun `git status` enfant.
- [ ] **Tolérance au renumérotage en cours de lot (`part_assembler.py`)** : conserver les fragments déjà reçus (`part1`, `part2`) si `part_num > 1` et tenter l'assemblage des `4` parties lorsque l'IA renumérote en cours de lot.
- [x] Finaliser `ChromeAI/tests/extension_popup_folders.test.js` et valider la suite de tests.

---

## 2. Sécurisation des modifications de `tools` à chaud (éviter l'auto-cassure)

### 2.1 Exécution isolée (« Shadow Copy ») du serveur Python (`native_host.py`, `status_server.py`)
- [ ] Au démarrage, copier `tools/watch_clipboard` et `tools/export` dans un dossier runtime isolé (`<root>/.watch_clipboard_runtime/`, ignoré dans `.gitignore` et `config.ini`) et exécuter le processus depuis cette copie.
- [ ] Détecter les modifications validées sous `tools/watch_clipboard/` ou `tools/export/` (`has_pending_watcher_restart` dans `/status`, bloqué si `[ATTENTE]` ou `[SYNTAXE]`).
- [ ] Ajouter un bouton **« 🔄 Redémarrer watcher »** dans la barre flottante (et/ou redémarrage automatique après passage au vert des tests de `tools`) qui resynchronise le miroir et relance le service proprement.

### 2.2 Rechargement sécurisé de l'extension `ChromeAI` (`background.js`, `content.js`, `content_events.js`)
- [ ] Signaler via `/status` (`has_pending_extension_reload`) lorsque des fichiers de `tools/ChromeAI/` ont été modifiés et validés syntaxiquement (aucun `[ATTENTE]` ni `[SYNTAXE]`).
- [ ] Afficher un bouton **« 🔄 Recharger extension »** dans la barre flottante déclenchant `chrome.runtime.reload()`, suivi de `reinjectContentScripts()` dans `onInstalled` pour restaurer l'UI sur l'onglet actif sans perdre la conversation.

---

## 3. Robustesse d'affichage & prévention des plantages IA (`INSTRUCTIONS_IA.md`, `ChromeAI/spill_detector.js`)
- [ ] **Découper les fichiers trop volumineux** (> ~180 lignes, ex. `ChromeAI/content.js`, `ChromeAI/content_events.js`, `watch_clipboard/clipboard_watcher/http_routes.py`) en sous-modules ciblés afin d'éviter l'assemblage multi-parties complexe et les plantages en conversation longue.
- [ ] **Consignes anti-plantage dans `INSTRUCTIONS_IA.md`** :
  - Limiter à **1 seul bloc Markdown de ≤ 45 lignes** par réponse lorsque la conversation dépasse ~15 échanges.
  - Interdire les template literals imbriqués en JS (utiliser la concaténation `+` au lieu de `` `${...}` `` imbriqués).
  - Limiter la largeur des lignes à ≤ 88 caractères (aérer le code au lieu de condenser sur une ligne).
- [ ] **Workflow d'export allégé (`ChromeAI/export_menu.js`, `INSTRUCTIONS_IA.md`)** :
  - Privilégier les exports ciblés (**Modifiés Git**, **Code uniquement** ou sélection de sous-dossier) et déclencher **« 🆕 Nouveau chat »** après chaque commit ou tous les ~15 échanges.
- [ ] **Correction de la duplication lors de la récupération de débordement (`spill_detector.js`)** : dédupliquer les lignes en chevauchement entre la fin du `<pre>` et le début du fragment débordé hors carte.
