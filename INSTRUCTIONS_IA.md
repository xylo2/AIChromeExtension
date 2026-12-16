# Instructions de travail pour l'IA (`tools`)

## 1. Architecture & Périmètre
- **`watch_clipboard/`** : Démon Python surveillant le presse-papiers, assemblant les balises `=== FILE: ... ===`, `=== FILE_PART: ... ===` et `=== DELETE_FILE: ... ===`, exposant le serveur HTTP local (`127.0.0.1:18765` par défaut, avec bascule séquentielle `+1..+5` et `GET /wakeup`).
- **`ChromeAI/`** : Extension Chrome Manifest V3 injectée sur Google AI Mode et DeepSeek (réveil à la demande sans polling permanent, barre flottante, suivi d'assemblage, popins Git/TODO/Export/Tests, Cycle ON).
- **`shared/`** : Utilitaires CLI transverses (`fetch_workspace_ci_logs.py`, etc.).

## 2. Plafonds & Qualité stricte (`TestsRunner`)
- **Taille des fichiers** : Maximum **250 lignes** par fichier source (`.py`, `.js`, `.css`).
- **Taille des fonctions** : Maximum **35 lignes** (Python) et **50 lignes** (JavaScript).
- **Taille des blocs de test Node.js** : Maximum **90 lignes** par bloc `test(...)`.
- **Longueur des lignes** : Maximum **88 caractères** par ligne ; aucune ligne compactée à plusieurs instructions (`;`).
- **Licence & Docstrings** : En-tête `# SPDX-License-Identifier: GPL-3.0-or-later` / `// SPDX-License-Identifier: GPL-3.0-or-later` et docstring française sur chaque fonction/classe/module.
- **Interdiction absolue** : Ne jamais inclure de triples backticks littéraux dans le corps des fichiers générés ou dans les blocs `=== JOURNAL_ENTRY ===` (utiliser `String.fromCharCode(96).repeat(3)` en JS ou des guillemets simples en Markdown).
## 3. Règles de livraison & diagnostic des tests
- **Périmètre des chemins** : Tous les chemins doivent être préfixés par `tools/` (ex. `tools/ChromeAI/bg_routes.js`). N'utiliser que des chemins vus dans l'export ; si un fichier manque, le demander avant de le modifier.
- **Un seul fichier source traité par tour** : Ne jamais mélanger plusieurs fichiers sources modifiés dans une même réponse.
- **Blocs multi-parties (`FILE_PART`)** : Découper tout fichier dépassant ~70 lignes en blocs `=== FILE_PART: chemin | k/N ===` de `<= 65` lignes et `<= 88` caractères/ligne, terminés par `=== END_FILE ===` hors clôture de code.
- **Diagnostic d'un test Node.js bloqué ou sans trace** : Lorsque `node --test` reste bloqué à la fin d'un fichier de test (à cause d'un handle ou minuteur ouvert) avant d'afficher le résumé final des erreurs, exécuter impérativement :
  `node --test-force-exit --test <chemin_du_test.test.js> > trace_node.txt 2>&1`
  Ce drapeau natif force la sortie immédiate après les assertions et écrit toutes les piles d'appels dans `trace_node.txt`.
- **Validation obligatoire** : Avant tout commit, exécuter `python run_tests_clip.py --no-clipboard --e2e` et viser **0 erreur test et 0 erreur qualité**.

## 4. TODO
- Quand tu écris une tâche à faire dans un TODO, indique le type d'export pertinent pour traiter la tâche
