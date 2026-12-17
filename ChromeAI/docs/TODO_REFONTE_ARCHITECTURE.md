# Plan de refonte architecturale — ChromeAI (Bundler & Modules)
Ce document structure la migration progressive de l'extension ChromeAI vers une architecture modulaire compilée avec **esbuild** et **TypeScript**, sans régression fonctionnelle sur les suites existantes (unitaires + E2E).

## Guide Node.js, Build & Tests (Outillage technique)

### 1. Installation initiale et scripts `postinstall`
* Se placer impérativement dans `tools/ChromeAI/` (où réside `package.json`) avant toute commande `npm`, ou utiliser `--prefix tools\ChromeAI`.
* Exécuter `npm install` (installe `esbuild`, `typescript` et `@types/chrome` dans `node_modules/`).
* Si npm bloque le binaire natif `esbuild` par politique de sécurité, autoriser explicitement son script d'installation :
  * `npm install-scripts approve esbuild`

### 2. Compilation des bundles (`dist/`)
* **Architecture de build (`build.mjs`)** : Génère 3 bundles autonomes au format **IIFE** (`dist/background.js`, `dist/content.js`, `dist/popup.js`) avec sourcemaps (`.map`), garantissant l'absence de fuite lexicale dans le contexte isolé des pages IA.
* **Commandes disponibles** :
  * `npm --prefix tools\ChromeAI run build` : Compilation unique rapide (< 100 ms).
  * `npm --prefix tools\ChromeAI run watch` : Surveillance continue des fichiers `src/` et recompilation automatique.
  * `npm --prefix tools\ChromeAI run typecheck` : Vérification statique TypeScript (`tsc --noEmit`, 0 erreur).
* **Précaution CommonJS / ESM** : Ne pas ajouter `"type": "module"` dans `package.json` tant que les suites de tests existantes (`tests/*.test.js`) utilisent `require(...)` et `vm.runInContext`.

### 3. Exécution des tests Node.js (PowerShell)
* **Via le lanceur unifié (recommandé)** : `python tools/run_tests_clip.py --no-clipboard --e2e --console-log-file tools_tests.txt` (nécessite que `dist/` soit compilé au préalable).
* **Tests unitaires JS seuls via le lanceur** : `python tools/run_tests_clip.py --no-clipboard --failed-tests '["test_chrome_ai_js"]' --console-log-file tools_tests.txt`
* **Tests unitaires JS directs avec sortie immédiate** : `node --test-force-exit --test --test-reporter=spec tools/ChromeAI/tests/*.test.js`
* **Tests unitaires JS directs avec sortie immédiate et stockage dans un fichier** : `node --test-force-exit --test --test-reporter=tap tools/ChromeAI/tests/*.test.js 2>&1 | Tee-Object -FilePath chromeAI_tests.log`

---

## Tâche prioritaire : Correction CI GitHub Actions (run #50171545584, commit `3d65d8d`)
* [ ] **Corriger l'échec de l'étape « Lancer les tests et mesurer la couverture »** (`tests (ubuntu-latest, 3.12)` / `windows-latest`, exit code 1 après ajout de `src/background/tab_project_store.ts` et `tests/extension_tab_project_isolation.test.js`) :
  * *Export à lancer dans la prochaine session (avec le log d'erreur `gh run view 50171545584 --log-failed` ou le contenu de l'étape 6)* :
    `export tools\ChromeAI -s docs/TODO_REFONTE_ARCHITECTURE.md .github/workflows/ tests/test_chrome_ai_js.py tests/extension_tab_project_isolation.test.js src/background/tab_project_store.ts src/background/service.ts`

---

## Phase 1 : Amorçage du bundler et isolation des contextes (Terminé)
* [x] **1.1 Outillage de build (`esbuild` + TypeScript)** : `package.json`, `tsconfig.json`, `build.mjs` et génération des 3 bundles IIFE dans `dist/`.
* [x] **1.2 Points d'entrée uniques et simplification du Manifest** : `manifest.json`, `popup.html`, `bg_tab_reinjector.js` et adaptation des tests.

## Phase 2 : Contrat de communication typé (`src/shared/`) (Terminé)
* [x] **2.1 Bus de messages centralisé** : `src/shared/messages.ts` (union discriminée `ExtensionMessage`, `TabPushMessage` et wrapper `sendRuntimeMessage`).
* [x] **2.2 Typage du stockage et de l'état** : `src/shared/storage.ts` (`WatcherState`, `ExtensionStorageSchema`, `getStorage`, `setStorage`, vérifié avec `tsc --noEmit` à `0` erreur).

## Phase 3 : Élimination des globaux `window.Gmc*` et découplage (Terminé)
* [x] **3.1 Migration du Service Worker (`src/background/`) & Popup (`src/popup/`)** : `tab_reinjector.ts`, `native_host.ts`, `status_poller.ts`, `message_router.ts`, `service.ts`, `index.ts` et `src/popup/index.ts`.
* [x] **3.2 Conversion complète du Content Script (`src/content/`)** : tous les modules migrés vers TypeScript pur et raccordés dans `src/content/index.ts`.
* [x] **3.3 Bascule des tests unitaires et assainissement anti-sur-mocking** : suites migrées sur `src/` et `tests/helpers/dom_stub.js`.

## Phase 4 : Isolation des adaptateurs de plateformes IA (`src/content/adapters/`) (Terminé)
* [x] **4.1 Interface `SiteAdapter`**, **4.2 Implémentations dédiées** (`google_ai.ts`, `deepseek.ts`, `index.ts`) et **4.3 Branchement dans le Content Script**.

## Phase 5 : Stabilisation de l'état et de l'interface (En cours)
* [x] **5.1 Source unique de vérité pour l'état par onglet** : registre `tabId -> activeProject` dans `chrome.storage.session` (`src/background/tab_project_store.ts`), diffusion scopée par onglet et suppression de `sessionStorage` / `mergePinnedProjectState` côté Content Script.
* [ ] **5.2 Déport des panneaux complexes vers le Side Panel Chrome** *(Export : `export tools\ChromeAI -s docs/TODO_REFONTE_ARCHITECTURE.md manifest.json build.mjs popup.html src/background/service.ts src/content/panels/ src/content/git/ src/content/tests/`)* :
  * Déplacer les popins lourdes (Git diff, Historique d'assemblage, TODO.md, Logs de tests) vers `chrome.sidePanel`.
