# Spécifications fonctionnelles — `tools` (`ChromeAI-Assistant`, `watch_clipboard` & future extension PC)

## 1. Architecture générale & état des extensions
- **Base de référence `ChromeAI/`** : l'extension historique `ChromeAI/` est instable et **n'est plus utilisée**. Elle est conservée intacte uniquement comme base de travail de référence tant que les deux extensions cibles ne sont pas toutes les deux complètement opérationnelles.
- **Extension 1 — `ChromeAI-Assistant` (active, 100 % autonome)** : extension légère fonctionnant directement dans l'onglet Google AI Mode ou DeepSeek **sans aucun lien avec `watch_clipboard`** (préfixes réservés : `.gmc-*`, `window.__gmc*`, clés `gmc*`). Elle prend en charge l'ergonomie de conversation (repliage et regroupement immédiat des blocs de code, détection des blocs coupés ou décalés avec bouton **Corriger**, boutons rapides `Oui`, `Continue`, `Consignes`, `Excuse`, file d'attente anti-écrasement de brouillon, compteur de contexte et aperçu SVG).
- **Extension 2 — Nouvelle extension PC dédiée (à créer proprement)** : une nouvelle extension construite à neuf viendra brancher dans le même onglet uniquement les actions liées au service local `watch_clipboard` (copie/purge vers le disque, fichiers demandés par l'IA, panneaux Git, Tests, Export et TODO), en utilisant des préfixes strictement isolés (`.wc-*`, `window.__wc*`) pour éviter toute collision avec `ChromeAI-Assistant`.

## 2. Démon d'assemblage & API locale (`watch_clipboard`)
- **Surveillance du presse-papiers** : détection des blocs encadrés par `=== FILE: chemin ===`, `=== FILE_PART: chemin | k/N ===` et `=== DELETE_FILE: chemin ===` suivis de `=== END_FILE ===`, avec restauration du contenu texte précédent.
- **Validation & garde-fous à l'écriture** :
  - Contrôle syntaxique immédiat (`.py`, `.json`, `.js`), détection des troncatures (`[TRUNC]`), vérification des en-têtes (`[ENTÊTE CASSÉ]`) et restriction stricte aux répertoires racines existants du workspace (`[BLOQUÉ]`).
  - Alerte douce au-delà de `210` lignes et rejet au-delà de `250` lignes (`[TAILLE]`).
- **Serveur HTTP local (`StatusServer`)** :
  - Authentification par jeton de session (`X-Watcher-Token`) transmis via Native Messaging (`com.watch_clipboard.host`).
  - Exécution concurrente par projet : `LiveTestManager` (`test_runner_api.py`) et `PackageBuildRunner` (`build_api.py`) indexent leurs états de streaming par projet (`_states[project]`) pour permettre le lancement simultané sur plusieurs projets distincts.
  - Résolution des fichiers demandés : `file_request_resolver.py` résout les chemins complets, les noms courts uniques (avec repli automatique sur un cache global workspace de `5 s` invalidé sur événement `FileAssembler`, restriction des tests associés aux projets effectivement résolus et détection de `suggested_project`), puis génère des lots autonomes (`<= 22k` tokens par lot).
- **Cycle de vie à la demande (`GET /wakeup`) & extinction sur inactivité** :
  - `watch_clipboard` fonctionne en instance unique (`InstanceLock`) sans surveillance des processus navigateurs et s'arrête automatiquement après `idle_shutdown_sec = 1800` (30 min sans requête HTTP ni changement presse-papiers), avec bascule séquentielle de port `18765..18770`.
- **Orchestration unifiée des tests & E2E Chromium (`TestsRunner`)** :
  - `watch_clipboard` et `ChromeAI-Assistant` disposent chacun de leur configuration autonome (`pyproject.toml` et `tools/run_tests_clip.py`), tandis que `tools/pyproject.toml` et `tools/run_tests_clip.py` orchestrent les deux suites dans un résumé unique et ne déclenchent l'E2E Chromium (`ChromeAI-Assistant/run_e2e_chromium.py` via `--e2e`) que lorsque toutes les suites unitaires sont au vert.

## 3. Fonctionnalités & validation autonome de `ChromeAI-Assistant`
- **Repliage immédiat, regroupement & alertes d'anomalies** : repliage dès l'apparition de `=== FILE: ===` ou `=== FILE_PART: ===` en cartes compactes par tour, détection des en-têtes décalés, blocs coupés sans `=== END_FILE ===` ou débordements hors cadre avec surlignage rouge/orange et bouton **Corriger** en un clic, copie brute et réintégration du texte débordé à l'affichage.
- **Aide à la conversation** : boutons rapides (`Oui`, `Continue`, menu déroulant `Consignes` chargé depuis `prompts/*.md`, `Excuse`) ancrés près du champ de saisie sans bloquer la frappe, protection contre l'écrasement de brouillon, jauge de contexte persistée sur 40 fils avec remise à zéro lors des navigations SPA, aperçu/téléchargement SVG assaini et arrêt net dès la désactivation depuis la popup.
- **Validation automatisée autonome** : suite unitaire Node.js (`20` tests couvrant la jauge de tokens, les sélecteurs DeepSeek/Google AI Mode, le chargement dynamique des consignes, l'assainissement SVG et la popup, couverture V8 ≥ `85,0 %`) complétée par le hook E2E Chromium dédié (`ChromeAI-Assistant/run_e2e_chromium.py`).
