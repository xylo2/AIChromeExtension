# TODO — `tools` (ChromeAI-Assistant, watch_clipboard & future extension PC)

> **Export complet avec documentation partagée** : `export tools -s TODO.md --include-shared -o tools_todo_shared.txt`
> **Stratégie produit** : `ChromeAI` est instable et n'est plus utilisée. `ChromeAI-Assistant` reprend uniquement les fonctions autonomes de discussion (sans service local). Une **nouvelle extension propre** sera créée ultérieurement pour brancher les actions liées à `watch_clipboard` (au lieu de tenter de purger `ChromeAI`).
> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

## Priorité 0 — Stabilisation `ChromeAI-Assistant` & future extension PC
- [x] **0.1 [CORRECTION KO E2E `ChromeAI-Assistant` & NETTOYAGE RUSTINES `run_e2e_chromium.py`]** *(Validé — E2E Chromium `ChromeAI-Assistant` 35 scénarios OK, code mort retiré)*
- 0.2 déplacé dans le todo de TestsRunner
- [x] **0.3 [FIABILISER LE REGROUPEMENT & LE PLACEMENT COMPOSITEUR DANS `ChromeAI-Assistant`]** *(Validé — 184/184 tests OK + E2E Chromium : carte unique par tour racine, absorption des blocs `.md` avec sous-blocs de code internes, masquage de tous les `END_FILE` résiduels et restriction `host_permissions` à Google et DeepSeek)*
- [ ] **0.4 [JALON 2 `ChromeAI-Assistant` — COMPTEUR DE CONTEXTE & APERÇU SVG]** *(Export : `export tools\ChromeAI-Assistant;export tools\ChromeAI -s src/content/budget/ src/content/svg/ styles.css`)* :
  - Reprendre dans `ChromeAI-Assistant` la jauge de consommation de conversation et l'aperçu/téléchargement des images SVG (100 % autonome sans service local).
- [ ] **0.5 [CRÉATION D'UNE NOUVELLE EXTENSION PROPRE POUR `watch_clipboard`]** *(Export : `export tools\watch_clipboard;export tools\ChromeAI-Assistant`)* :
  - Créer une nouvelle extension dédiée (en s'appuyant uniquement sur le code propre repris, sans réutiliser ni purger `ChromeAI` qui reste gelée) pour piloter `watch_clipboard` : copie/purge vers le disque, fichiers demandés par l'IA, panneaux Git, Tests, Export et TODO.

## Priorité 1 — Qualité code & fiabilité `watch_clipboard`
- [ ] **3.110 [LENTEUR & TIMEOUTS `/resolve-requested-files` DANS `watch_clipboard`]** *(Export : `export tools\watch_clipboard -s clipboard_watcher/file_request_resolver.py`)* :
  - Accélérer la recherche de fichiers demandés en remplaçant le parcours complet par un balayage rapide filtrant dès l'entrée les dossiers techniques (`.venv`, `venv`, `.pytest`, `.mypy`, `.ruff`, `.tox`, `.next`, `.cache`, `.idea`, `.vscode`).
- [ ] **3.109 [AUDIT PERTINENCE TESTS NODE.JS `ChromeAI-Assistant`]** *(Export : `export tools\ChromeAI-Assistant -m tests`)* :
  - Vérifier que les tests de `ChromeAI-Assistant` contrôlent uniquement des comportements visibles réels sans couplage interne fragile.

## Priorité 2 — Outillage quotidien, CI & hygiène du code
- [ ] **2.5 [AUDIT DE PERTINENCE, DIAGNOSTIC D'ÉCHECS & RAPATRIEMENT E2E -> NODE.JS]** *(Export : `export tools\ChromeAI-Assistant -m tests -s ChromeAI-Assistant/tests watch_clipboard/tests`)* :
  - Vérifier la pertinence métier des tests, la richesse des messages d'erreur et limiter les tests navigateur E2E aux seuls cas nécessitant un vrai navigateur.
- [ ] **3.104 [EMPLACEMENT CONFIGURABLE DU JOURNAL IA (`c:\git\shared`)]** *(Export : `export tools\watch_clipboard -s config_watch_clipboard.ini clipboard_watcher/config.py clipboard_watcher/http_routes_post.py clipboard_watcher/git_precommit_docs.py`)* :
  - Rendre le chemin de stockage de `JOURNAL_REORIENTATIONS_IA.md` configurable (`journal_path = c:\git\shared\JOURNAL_REORIENTATIONS_IA.md`).
- [ ] **3.103 [ENVOI DES LOGS CI GITHUB KO À L'IA]** *(Export : `export tools\watch_clipboard -s clipboard_watcher/script_args_inspector.py`)* :
  - Exposer l'option `--ci-logs` de `TestsRunner` lors du lancement des tests pour la future extension PC.
- [ ] **3.87 [OPTIONS `--python-only`, `--node-only` & STREAMING NODE.JS]** *(Export : `export tools\watch_clipboard -s tools/run_tests_clip.py`)* (*soumettre une micro-décision avant implémentation*) :
  - Ajouter `--python-only` et `--node-only`, afficher `[index/total]` sur Python et diffuser les tests Node.js en direct.
- [ ] **3.101 [UNIFICATION VERROU `watcher_<port>.lock` & SCRUTATION PRESSE-PAPIERS]** *(Export : `export tools\watch_clipboard -s watch_clipboard.py clipboard_watcher/native_host.py clipboard_watcher/watcher.py`)* :
  - Unifier le chemin unique du verrou `watcher_<port>.lock` et éviter la double lecture du presse-papiers.
- [ ] **3.102 [HISTORIQUE D'ASSEMBLAGE — COMPTEUR DE BLOCS REÇUS (`×N`)]** *(Export : `export tools\watch_clipboard -s clipboard_watcher/assembler.py clipboard_watcher/status_server.py`)* (*soumettre une micro-décision avant implémentation*) :
  - Afficher le compteur de mises à jour `×N` dans le suivi d'assemblage.
- [ ] **3.105 [ISOLATION DU LANCEUR NATIVE MESSAGING]** *(Export : `export tools\watch_clipboard -s install_native_host.py`)* (*soumettre une micro-décision avant implémentation*) :
  - Isoler physiquement les scripts du lanceur Native Messaging dans un sous-dossier dédié `native_launcher/`.
