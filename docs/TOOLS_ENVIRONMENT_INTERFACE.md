# Contrats d'interface `tools` (`ChromeAI` & `watch_clipboard`)

Document de référence embarqué automatiquement dans les exports des projets frères pour décrire l'outillage (initialisation de projet, assemblage presse-papiers, boutons de l'extension, commandes de tests, avancement console, couverture et Git).

## 1. Convention d'initialisation d'un nouveau projet
1. **Partage de `INSTRUCTIONS_IA.md` par lien physique (`HardLink`)** : tout nouveau dépôt créé dans l'espace de travail partage le fichier de référence `c:\git\shared\INSTRUCTIONS_IA.md` via un lien physique (sans privilèges administrateur sous Windows, synchronisation instantanée) :
   `New-Item -ItemType HardLink -Path "c:\git\<Projet>\INSTRUCTIONS_IA.md" -Target "c:\git\shared\INSTRUCTIONS_IA.md"`
2. **Renvoi Copilot** : créer `.github/copilot-instructions.md` renvoyant vers `INSTRUCTIONS_IA.md` à la racine.
3. **Outils qualité et tests obligatoires** : tout nouveau dépôt Python **doit** embarquer dès sa création :
   - **`tools/fix_docs_and_svg_urls.py`** : restaure automatiquement les URLs/sous-domaines et namespaces SVG potentiellement tronqués par l'interface web, et nettoie les fichiers temporaires.
   - **`tools/check_code_rules.py`** : audite SPDX GPL v3, docstrings françaises et absence de triples backticks littéraux sur les dossiers sources du projet.
   - **`tools/run_tests_clip.py`** : appelle automatiquement `fix_docs_and_svg_urls.py` puis `check_code_rules.py` au démarrage, lance la suite `unittest` en mode strict (échec sur warnings) et supporte `--report-file`, `--coverage-file` et `--failed-tests`.

## 2. Assemblage & validation syntaxique (`watch_clipboard`)
- Le service local `watch_clipboard` surveille le presse-papiers et assemble automatiquement les blocs conformes à `INSTRUCTIONS_IA.md` vers le dossier cible du projet actif.
- **Validation syntaxique automatique** : après chaque écriture d'un fichier `.py`, `.json` ou `.js`, `watch_clipboard` exécute un contrôle syntaxique (`compile`, `json.loads` ou `node --check`). En cas d'erreur, l'événement `[SYNTAXE] fichier (ligne N)` est émis et la bascule `⚡ Fix ON` transmet automatiquement l'extrait fautif à l'IA (jusqu'à 2 tentatives par fichier).

## 3. Boutons de tests, console d'avancement & couverture

### Résolution du script de tests (emplacement par défaut et surcharge)
- **Emplacement standard** : `tools/run_tests_clip.py` à la racine de chaque projet Python (ou résolu dans `workspace/tools/run_tests_clip.py` uniquement pour un sous-dossier non autonome).
- **Surcharge sur un projet spécifique** : dans la popup de l'extension (champ *Script de tests*), l'utilisateur peut configurer un chemin relatif personnalisé (ex. `scripts/run_custom_tests.py` ou `run_tests.py`) pour un projet donné. L'IA ne doit jamais créer de lanceur alternatif ailleurs que `tools/run_tests_clip.py` sauf demande explicite.

### Commandes exécutées, découverte des arguments CLI et suivi d'avancement en direct
1. **`🧪 Tests` (découverte interactive d'arguments CLI puis exécution)** :
   - Au clic sur `🧪 Tests`, l'extension interroge `GET /test-runner-args` : le serveur inspecte statiquement via `ast` les déclarations `argparse` (`add_argument`) et les drapeaux `sys.argv` du script configuré (en filtrant les options internes gérées automatiquement comme `--report-file`, `--coverage-file`, `--failed-tests`, `--no-clipboard`).
   - Si le script expose des paramètres configurables, une fenêtre flottante s'ouvre avec des **cases à cocher** pour les booléens (`store_true`, `store_false`, drapeaux `sys.argv`) et des **champs texte** pour les options à valeur, mémorisés par script dans `chrome.storage.local`, puis un bouton **`▶️ Démarrer les tests`** lance l'exécution avec les options sélectionnées. S'il n'y a aucun argument configurable (ou en mode `🧪 Auto ON` / bouton guidé `🧪 Vérifier tests`), l'exécution démarre immédiatement.
   - Exécute en streaming non tamponné la commande :
     `python -u [chemin_lanceur] [--no-clipboard --report-file ... --coverage-file ...] [arguments_choisis]`
   - **État d'avancement et traces d'échec dans la console** : le panneau flottant (`📋 Sortie tests`) s'ouvre automatiquement et affiche le flux stdout en direct avec défilement continu (`done/total` et nom du test courant). En cas d'échec, le rapport compacté avec les traces extraites (tronqué à 6 500 caractères max) est automatiquement inséré dans le chat.
2. **`🎯 Relancer KO (N)` (et bouton guidé `🎯 Relancer KO (N)`)** :
   - Apparaît après un échec et mémorise les identifiants des tests ayant échoué (`--failed-tests '["test_1", ...]'` et `--test-name-pattern` pour `node --test`).
3. **`📊 Couverture` / `✅ Couv. 100.0%`** :
   - Affiché uniquement lorsque **100 % des tests ont réussi**. Insère dans le chat le tableau des fichiers sous 100 % avec les plages de lignes non couvertes.
4. **`📋 Sortie tests` & bouton d'arrêt** :
   - Rouvre ou masque la console de sortie des tests et permet d'interrompre l'arbre de processus (`taskkill /F /T` sous Windows ou `SIGKILL` sur Unix).

## 4. Barre flottante accessible & autres boutons (`Build`, `Git`, `Exporter`, `TODO`)
- **Disposition compacte en 2 rangées + ARIA** :
  - **Rangée 1 (Contexte & Automatisation)** : `🟢 Watcher (<dossier>)`, sélecteur de projet, jauge de contexte (`📊 <N> tok`), `⚡ Fix ON/OFF` et `🧪 Auto ON/OFF` (`aria-pressed`, navigation clavier `:focus-visible`).
  - **Rangée 2 (Actions projet)** : `🆕 Chat`, `📝 TODO`, `📦 Exporter`, `🔨 Build`, `🔀 Git` et `🧪 Tests` (+ contrôles contextuels).
  - **Rangée 3 (Conditionnelle)** : affichée uniquement lorsqu'un événement récent (`aria-live="polite"`) ou `🧹 Purger DOM` est actif.
- **`🔨 Build`** : exécute `python -u tools/build_package.py` en streaming dans le dossier cible.
- **`🔀 Git` & `💬 Commit`** : exécute `git status --porcelain -uall` puis `git diff -U2 HEAD`, nettoie en pré-commit (LF, espaces traînants, URLs), `git add -A` et `git commit`, puis propose `🚀 git push origin HEAD`.
- **`📦 Exporter`** : appelle `ProjectExporter` (`export/project_exporter`) selon le périmètre choisi (`modified`, `skeleton`, `code`, `tests`, `full`) et embarque tous les fichiers `../[projet_frère]/doc(s)/*_interface.md`.
