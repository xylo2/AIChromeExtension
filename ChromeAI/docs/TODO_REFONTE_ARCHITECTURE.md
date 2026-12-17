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
  * `npm --prefix tools\ChromeAI run typecheck` : Vérification statique TypeScript (`tsc --noEmit`).
* **Précaution CommonJS / ESM** : Ne pas ajouter `"type": "module"` dans `package.json` tant que les suites de tests existantes (`tests/*.test.js`) utilisent `require(...)` et `vm.runInContext`.

### 3. Exécution des tests Node.js (PowerShell)
* **Via le lanceur unifié (recommandé)** : `python tools/run_tests_clip.py --no-clipboard --e2e --console-log-file tools_tests.txt` (nécessite que `dist/` soit compilé au préalable).
* **Tests unitaires JS seuls via le lanceur** : `python tools/run_tests_clip.py --no-clipboard --failed-tests '["test_chrome_ai_js"]' --console-log-file tools_tests.txt`
* **Tests unitaires JS directs avec sortie immédiate** : `node --test-force-exit --test --test-reporter=spec tools/ChromeAI/tests/*.test.js`
* **Tests unitaires JS directs avec sortie immédiate et stockage dans un fichier** : `node --test-force-exit --test --test-reporter=tap tools/ChromeAI/tests/*.test.js 2>&1 | Tee-Object -FilePath chromeAI_tests.log`

---

## Phase 1 : Amorçage du bundler et isolation des contextes (Terminé)
* [x] **1.1 Outillage de build (`esbuild` + TypeScript)** : `package.json`, `tsconfig.json`, `build.mjs` et génération des 3 bundles IIFE dans `dist/`.
* [x] **1.2 Points d'entrée uniques et simplification du Manifest** : `manifest.json`, `popup.html`, `bg_tab_reinjector.js` et adaptation des tests.

## Phase 2 : Contrat de communication typé (`src/shared/`) (Terminé)
* [x] **2.1 Bus de messages centralisé** : `src/shared/messages.ts` (union discriminée `ExtensionMessage`, `TabPushMessage` et wrapper `sendRuntimeMessage`).
* [x] **2.2 Typage du stockage et de l'état** : `src/shared/storage.ts` (`WatcherState`, `ExtensionStorageSchema`, `getStorage`, `setStorage`).

## Phase 3 : Élimination des globaux `window.Gmc*` et découplage (Terminé)
* [x] **3.1 Migration du Service Worker (`src/background/`) & Popup (`src/popup/`)**
  * [x] Modules ES propres créés : `src/background/tab_reinjector.ts`, `native_host.ts`, `status_poller.ts`, `message_router.ts`, `service.ts`, `index.ts`.
  * [x] Popup migrée vers `src/popup/index.ts` avec typage strict des messages et du stockage.
* [x] **3.2 Conversion complète du Content Script (`src/content/`)**
  * [x] Chargeur VM hybride esbuild créé : `tests/helpers/vm_loader.js`.
  * [x] Parsers purs et automatisation migrés : `src/content/parser/*` et `src/content/automation/*`.
  * [x] Modules UI, budget, prompts, compositeur, export, Git, panneaux, tests, SVG, blocs et runtime migrés (`src/content/budget/*`, `prompts/*`, `composer/*`, `export/*`, `git/*`, `panels/*`, `tests/*`, `svg/*`, `blocks/*`, `ui/*`, `runtime/*`) et raccordés dans `src/content/index.ts`.
  * [x] Expositions globales transitoires `window.Gmc*` retirées de tous les modules TypeScript sous `src/` (exports ES purs).
* [x] **3.3 Bascule des tests unitaires et assainissement anti-sur-mocking (Option A retenue)**
  * **Directive de pertinence des tests (critique initiale)** :
    1. **Éliminer le sur-mocking DOM répétitif** : helper DOM partagé `tests/helpers/dom_stub.js` créé et branché.
    2. **Tests unitaires ciblés sur la logique pure et les règles métier complexes** : `SpillDetector`, `FileRequestParser`, `TokenBudgetManager`, `ExportPromptHelper`, `CycleDirectivesHelper`, `SvgSanitizerHelper`, `StatusPoller`, `TestActionsHelper`.
    3. **Scénarios d'intégration réelle** : privilégier `tests/business_workflows_e2e.test.js` (vrai serveur HTTP Python `StatusServer`) et `tests/e2e/` (vrai navigateur Chromium) plutôt que des mocks artificiels d'événements ou de sélecteurs CSS.
    4. **Note qualité** : ne pas s'attarder sur les seuils de taille (lignes/fonctions/fichiers) pendant cette bascule.
  * [x] Toutes les suites unitaires migrées sur `src/` et `tests/helpers/dom_stub.js`.
  * [x] Tous les anciens fichiers `.js` racine devenus obsolètes supprimés.

## Phase 4 : Isolation des adaptateurs de plateformes IA (`src/content/adapters/`) (Terminé)
* [x] **4.1 Interface `SiteAdapter`** : contrat créé dans `src/content/adapters/site_adapter.ts`.
* [x] **4.2 Implémentations dédiées** : `src/content/adapters/google_ai.ts`, `src/content/adapters/deepseek.ts` et usine `src/content/adapters/index.ts` (`resolveSiteAdapter`) créés.
* [x] **4.3 Branchement dans le Content Script** : sélecteurs et plafonds de tokens de `SiteAdapter` branchés dans tous les gestionnaires clés.

## Phase 5 : Stabilisation de l'état et de l'interface (Moyen terme)
* [ ] **5.1 Source unique de vérité pour l'état par onglet** : gérer `tabId -> activeProject` dans le Service Worker (`chrome.storage.session`) plutôt que via `sessionStorage` + fusion heuristique (`mergePinnedProjectState`).
* [ ] **5.2 Déport des panneaux complexes vers le Side Panel Chrome** : déplacer les popins lourdes (Git diff, Historique d'assemblage, TODO.md, Logs de tests) vers `chrome.sidePanel`.
