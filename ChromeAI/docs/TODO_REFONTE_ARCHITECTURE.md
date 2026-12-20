# Plan de refonte architecturale — Scission en 2 extensions Chrome
Ce document structure le découpage de **ChromeAI** en deux extensions Chrome indépendantes agissant dans le même onglet (Google AI / DeepSeek), afin de réduire de moitié le volume des exports IA et d'isoler la passerelle PC de l'assistant de chat.

## Règle d'exécution : privilégier les scripts PowerShell
* Pour tout déplacement massif de fichiers, copie de structure, renommage ou mise à jour d'imports relatifs, livrer **un seul script PowerShell** (temporaire puis supprimé via `DELETE_FILE` si besoin) plutôt que de multiplier les blocs de code individuels.

## Priorité 0 : Scission en 2 extensions Chrome dans le même onglet
* [ ] **0.1 Remettre `tools/` propre depuis Git (annuler l'essai `LocalDashboard` en onglet séparé)** :
  * Exécuter depuis `c:\git\tools` :
    `git checkout -- . ; Remove-Item -Recurse -Force LocalDashboard, shared_tests, ChromeAI\src\content\ui\micro_bar_ui.ts, watch_clipboard\clipboard_watcher\dashboard_api.py -ErrorAction SilentlyContinue`
  * Garder `shared/test_tools.ps1` (alias PowerShell `test-tools`) et adapter ses chemins dès que `ChromeAI-Assistant` est créé.
* [ ] **0.2 Créer l'Extension 2 `tools/ChromeAI-Assistant` (100 % autonome, ZÉRO watcher / Native Messaging)** :
  * *Rôle métier* : pilotage du chat directement dans la page Google AI / DeepSeek (`Oui`, `Continue`, `Consignes`, `Excuse`, file d'attente anti-écrasement de brouillon, compteur de budget tokens, aperçu SVG et cycle automatique).
  * *Modules à déplacer via script PowerShell* : `src/content/composer/`, `src/content/budget/`, `src/content/svg/`, `src/content/automation/`, `src/content/adapters/` et les tests unitaires associés.
  * *Manifeste dédié (`tools/ChromeAI-Assistant/manifest.json`)* : permissions minimales (`storage`), aucun `nativeMessaging`, aucun accès `127.0.0.1:18765`.
* [ ] **0.3 Alléger l'Extension 1 `tools/ChromeAI` (Passerelle Code & PC — seule connectée à `watch_clipboard`)** :
  * *Rôle métier* : lecture/purge des blocs `=== FILE: ===`, pièces jointes demandées (`file_request_detector`), panneaux Git, Tests, Export, TODO et Historique d'assemblage.
  * *Coordination sans dépendance d'ID Chrome* : événement DOM standard (`window.dispatchEvent(new CustomEvent("gmc-chat-insert", { detail: { prompt, autoSubmit } }))`) intercepté par `ChromeAI-Assistant` (avec repli direct sur le DOM si absente).
* [ ] **0.4 Mettre à jour `pyproject.toml`, `shared/test_tools.ps1` et `.github/workflows/ci.yml`** :
  * Déclarer `ChromeAI-Assistant` dans `suites` et `source_dirs` de `tools/pyproject.toml`.
  * Ajouter `npm --prefix tools\ChromeAI-Assistant run typecheck` et `run build` dans `shared/test_tools.ps1` et `.github/workflows/ci.yml`.
  * Centraliser via script PowerShell les helpers de tests communs dans `tools/shared_tests/` (compatible GitHub).

## Rappel : Lancement rapide des tests (`test-tools`)
* Depuis `c:\git`, exécuter simplement **`test-tools`** (script `shared/test_tools.ps1` : `Clear-Host` + `typecheck` + `build` + `python tools\run_tests_clip.py --no-clipboard --e2e --console-log tools_tests.log`).
