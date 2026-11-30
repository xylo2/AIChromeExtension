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
- **Validation syntaxique automatique** : après chaque écriture d'un fichier `.py`, `.json` ou `.js`, `watch_clipboard` exécute un contrôle syntaxique (`compile`, `json.loads` ou `node --check`). En cas d'erreur, l'événement `[SYNTAXE] fichier (ligne N)` est émis et le bouton `⚡ Auto-fix` transmet automatiquement l'extrait fautif à l'IA.

## 3. Boutons de tests, console d'avancement & couverture

### Résolution du script de tests (emplacement par défaut et surcharge)
- **Emplacement standard** : `tools/run_tests_clip.py` à la racine de chaque projet Python (ou résolu dans `workspace/tools/run_tests_clip.py` uniquement pour un sous-dossier non autonome).
- **Surcharge sur un projet spécifique** : dans la popup de l'extension (champ *Script de tests*), l'utilisateur peut configurer un chemin relatif personnalisé (ex. `scripts/run_custom_tests.py` ou `run_tests.py`) pour un projet donné. L'IA ne doit jamais créer de lanceur alternatif ailleurs que `tools/run_tests_clip.py` sauf demande explicite.
### Commandes exécutées et suivi d'avancement en direct
1. **`🧪 Lancer les tests` (et bouton guidé `🧪 Vérifier tests` ou raccourci `Alt+T`)** :
   - Exécute en streaming non tamponné la commande :
     `python -u [chemin_lanceur] --no-clipboard --report-file [tmp]/compact_report.txt --coverage-file [tmp]/coverage_report.txt`
   - **État d'avancement et traces d'échec dans la console** : lors du lancement, le panneau flottant (`📋 Sortie tests`) s'ouvre automatiquement et affiche le flux stdout en direct avec défilement continu. Le serveur parse chaque ligne (`[suite] Démarrage (N test(s))...`, `test_nom ... ok/FAIL/ERROR`, ou résultats `node --test`) pour mettre à jour en temps réel le compteur `done/total` et le nom du test courant sur le bouton et dans l'en-tête de la console. Tout script de test (standard ou personnalisé) doit donc émettre sa progression au fil de l'exécution (`flush=True` ou `verbosity=2`) et **imprimer les traces complètes d'erreur (`FAIL:` / `ERROR:` + stack trace Python/JS)** en cas d'échec.
   - Si `[chemin_lanceur]` est `run_tests_clip.py` (ou `run_all_tests.py`), le runner répare automatiquement les URLs (`fix_docs_and_svg_urls.py`), vérifie les règles de code (`check_code_rules.py`), exécute les suites `unittest` en échouant sur tout warning Python (`DeprecationWarning`, `ResourceWarning`, etc.) et produit le rapport compacté ainsi que la couverture ligne par ligne.
   - En cas d'échec, le rapport compacté avec les traces extraites (tronqué à 6 500 caractères max) est automatiquement inséré dans le chat.
2. **`🎯 Relancer KO (N)` (et bouton guidé `🎯 Relancer KO (N)`)** :
   - Apparaît après un échec et mémorise les identifiants des tests ayant échoué.
   - Exécute uniquement les tests KO :
     `python -u [chemin_lanceur] --no-clipboard --report-file [tmp]/compact_report.txt --coverage-file [tmp]/coverage_report.txt --failed-tests '["test_1", ...]'`
   - Pour les suites Node.js (`ChromeAI`), ajoute `--test-name-pattern "test_1|..."` à `node --test`.

3. **`📊 Couverture` / `✅ Couv. 100.0%`** :
   - Affiché uniquement lorsque **100 % des tests ont réussi**.
   - Lit le fichier `coverage_report.txt` généré lors du lancement (lignes exécutables Python analysées via `ast` + `tokenize`, hors docstrings, déclarations `def`/`class` et dossiers `tests/`).
   - Au clic, insère dans le chat le tableau des fichiers sous 100 % avec les plages de lignes non couvertes (`fichier.py -> lignes 12-15, 28`) pour demander l'ajout de tests unitaires ciblés.

4. **`📋 Sortie tests` & bouton d'arrêt** :
   - Rouvre ou masque la console de sortie des tests affichant l'avancement en direct puis le rapport complet, et permet d'interrompre l'arbre de processus (`taskkill /F /T` sous Windows ou `SIGKILL` sur le groupe de processus Unix).

## 4. Autres boutons d'intégration (`Build`, `Git`, `Exporter`)
- **`🔨 Build`** : exécute `python -u tools/build_package.py` en streaming dans le dossier cible. Si le script échoue, la trace tronquée (<= 3 200 car.) est insérée dans le chat.
- **`🔀 Git status` & `💬 Commit`** :
  - Exécute `git status --porcelain -uall` puis `git diff -U2 HEAD` (en excluant les fichiers verrous/minifiés comme `package-lock.json`, `*.min.js`, `*.map`) et joint `git_changes.diff.txt` pour demander vérification et génération d'un bloc `=== COMMIT_MESSAGE ===`.
  - Au clic sur `📋✅ Copier & git commit`, exécute un nettoyage pré-commit (fins de ligne LF, suppression des espaces traînants et réparation des URLs), puis `git add -A` et `git commit -m "[message]"`.
  - Le bouton **`🚀 git push origin HEAD`** exécute ensuite `git push -u origin HEAD`.
- **`📦 Exporter`** : appelle `ProjectExporter` (`export/project_exporter`) selon le périmètre choisi (`modified`, `skeleton`, `code`, `tests`, `full`) et embarque automatiquement tous les fichiers `../[projet_frère]/doc(s)/*_interface.md` présents dans le workspace.
