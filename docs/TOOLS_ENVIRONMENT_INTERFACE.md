# Contrats d'interface `tools` (`ChromeAI`, `watch_clipboard` & `export`)

Document de référence embarqué automatiquement dans les exports des projets frères pour décrire l'outillage (initialisation de projet, assemblage presse-papiers, boutons de l'extension, commandes de tests, avancement console, couverture, budget de tokens et Git).

## 1. Convention d'initialisation d'un nouveau projet
1. **Partage de `INSTRUCTIONS_IA.md` par lien physique (`HardLink`)** : tout nouveau dépôt créé dans l'espace de travail partage le fichier de référence `c:\git\shared\INSTRUCTIONS_IA.md` via un lien physique (sans privilèges administrateur sous Windows, synchronisation instantanée) :
   `New-Item -ItemType HardLink -Path "c:\git\<Projet>\INSTRUCTIONS_IA.md" -Target "c:\git\shared\INSTRUCTIONS_IA.md"`
2. **Renvoi Copilot** : créer `.github/copilot-instructions.md` renvoyant vers `INSTRUCTIONS_IA.md` à la racine.
3. **Outils qualité et tests obligatoires** : tout nouveau dépôt Python **doit** embarquer dès sa création :
   - **`tools/check_code_rules.py`** : audite SPDX GPL v3, docstrings françaises et absence de triples backticks littéraux sur les dossiers sources du projet.
   - **`tools/run_tests_clip.py`** : délègue intégralement à `tests_runner.run_cli` (assainissement URLs/SVG, audits, streaming coloré Python/Node/E2E, `--report-file`, `--coverage-file`, `--console-log-file` et `--failed-tests`).

## 2. Assemblage, sauvegarde `.prev` & validation syntaxique (`watch_clipboard`)
- Le service local `watch_clipboard` surveille le presse-papiers et assemble automatiquement les blocs conformes à `INSTRUCTIONS_IA.md` (`=== FILE: ... ===`, `=== FILE_PART: ... | k/N ===`) vers le dossier cible du projet actif.
- **Conservation des `.partK` et rehaussement dynamique (`part_assembler.py`)** : les fragments `.part1..partN` déjà reçus sont conservés en cache quel que soit leur ordre d'arrivée (y compris lors de la réception de `1/N` à `N` constant ou lors d'un rehaussement `1/3 -> 3/4, 4/4`) afin d'éviter toute perte de parties déjà copiées. Les fragments ne sont purgés que si `new_N < old_N`, sur réinitialisation explicite (`RESET_FILE_EVENT`) ou en cas d'erreur de syntaxe/troncature.
- **Sauvegarde avant écrasement (`.prev`), diff unifié & restauration** : avant chaque écriture, le fichier existant est sauvegardé dans `.watch_clipboard/<chemin>.prev` ; la popin `Suivi d'assemblage` affiche un diff unifié coloré (`±2` lignes via `GET /diff-file-prev`) et un bouton `↩️ Restaurer` (`POST /restore-file-prev`).
- **Validation syntaxique et taille automatique** : après chaque écriture d'un fichier `.py`, `.json` ou `.js`, `watch_clipboard` exécute un contrôle syntaxique (`compile`, `json.loads` ou `node --check`) et vérifie le plafond de 250 lignes par fichier applicatif. En cas d'erreur, l'événement `[SYNTAXE] fichier (ligne N)` est émis, le cache partiel `.watch_clipboard` du fichier est purgé et la bascule `⚡ Fix ON` transmet automatiquement l'extrait fautif à l'IA (jusqu'à 2 tentatives par fichier).
- **Contournement de réémission en interface Web** : si la livraison complète du fichier d'instructions échoue ou est coupée côté interface Web, le demander par petits `FILE_PART` de 5 à 10 lignes sous un nom temporaire (ex. `tools/toto.md`), puis renommer le fichier assemblé en local.
## 3. Boutons de tests, console d'avancement, artefacts & couverture

### Résolution du script de tests (emplacement par défaut et surcharge)
- **Emplacement standard** : `tools/run_tests_clip.py` à la racine de chaque projet Python (ou résolu dans `workspace/tools/run_tests_clip.py` uniquement pour un sous-dossier non autonome).
- **Surcharge sur un projet spécifique** : dans la popup de l'extension (champ *Script de tests*), l'utilisateur peut configurer un chemin relatif personnalisé (ex. `scripts/run_custom_tests.py`). L'IA ne doit jamais créer de lanceur alternatif ailleurs que `tools/run_tests_clip.py` sauf demande explicite.

### Découverte des arguments CLI, suivi en direct et artefacts générés
1. **`🧪 Lancer les tests` (fenêtre d'options CLI puis exécution)** :
   - Au clic sur `🧪 Lancer les tests`, l'extension interroge `GET /test-runner-args` : le serveur inspecte statiquement via `ast` les déclarations `argparse` et drapeaux `sys.argv` du script (y compris lorsqu'il délègue à `tests_runner`).
   - Une fenêtre flottante déplaçable (`Options de <script> [<projet>]`) présente des cases à cocher pour les booléens (`--no-clipboard` coché et verrouillé obligatoire, `--e2e`, `--e2e-strict`), une liste cochable pour `--failed-tests` et des champs texte pour les options à valeur (`--report-file`, `--coverage-file`, `--console-log-file` avec `<auto>` par défaut).
   - Exécute en streaming non tamponné : `python -u [chemin_lanceur] [--no-clipboard --report-file ... --coverage-file ... --console-log-file ...] [arguments_choisis]`.
   - **Console de sortie (`📋 Sortie tests`)** : affiche le flux unifié en direct (`[idx/total]` coloré avec pictos `✔`/`✖`/`⚠` et récapitulatif final des échecs portés par `TestsRunner`), bascule entre **Synthèse** (`📋 Voir synthèse`) et **Détail** (`🔍 Voir détail`), et propose un bouton **`📄 Voir <fichier>`** pour chaque artefact généré (`--report-file`, `--coverage-file`, `--console-log-file`).
2. **`🎯 Relancer les tests KO (N)`** :
   - Apparaît après un échec et pré-coche les identifiants des tests en échec dans `--failed-tests`.
3. **`📊 Couverture de tests` / `✅ Couv. 100.0%`** :
   - Affiché uniquement lorsque **100 % des tests ont réussi**. Insère dans le chat le tableau des fichiers sous 100 % avec les plages de lignes non couvertes.

## 4. Barre flottante, jauge de tokens, file d'attente & outils (`Build`, `Git`, `Exporter`, `TODO`)
- **Protection de la saisie & file d'attente (`PromptQueueHelper`)** : tout envoi automatique est différé si un brouillon est en cours de frappe, avec pastille interactive `📥 N message(s) en attente` (`Envoyer`, `Fusionner`, `Annuler`).
- **Jauge de contexte monotone (`📊 ~N / Max`)** : suit la consommation de tokens par conversation dans `chrome.storage.local` (1M sur Google AI, 128k sur DeepSeek), survit aux transitions SPA et au repliage DOM, teinte le compositeur (vert / orange à 40 % / rouge à 70 %) et permet au clic de demander à l'IA de vérifier l'estimation.
- **Cycle automatique (`🔄 Cycle ON/OFF`)** : s'arme après la première copie manuelle d'un bloc, copie et purge rapidement (`180 ms`) les blocs propres après streaming, envoie `Continue` sur `[ATTENTE]` (même sans prose) ou question finale mentionnant un fichier, répond de manière autonome sur les fragments manquants, lance les tests dès que tout est `[OK]`, relance jusqu'à 4 plantages IA consécutifs et s'arrête automatiquement au vert (`Tests OK`), au 4e échec consécutif de tests, à 75 % du budget de contexte ou après 12 tours automatiques.
- **`🔨 Générer le package`** : exécute `python -u tools/build_package.py` en streaming avec arrêt possible et envoi automatique des erreurs à l'IA.
- **`🔀 Modifications Git` & `💬 Message de commit`** : exécute `git status --porcelain -uall` puis `git diff -U2 HEAD` (choix *Diff seul* ou *Diff + Commit*), nettoie en pré-commit (URLs, LF, espaces traînants), exécute `git add` / `git commit` et propose `🚀 git push origin HEAD` ainsi que `🆕 Nouveau chat & Exporter`.
- **`📝 TODO`** : découvre `TODO.md` et `doc(s)/TODO_*.md`, ouvre un éditeur à onglets avec sauvegarde disque directe (`POST /todo-file`) ou envoi à l'IA.
- **`📦 Exporter le projet`** : appelle `ProjectExporter` (`modified`, `skeleton`, `code`, `tests`, `full`), filtre par sous-dossiers, permet d'inclure les fichiers TODO (décoché par défaut) et les contrats `../[projet_frère]/doc(s)/*_interface.md` (cochés par défaut), découpe automatiquement en lots enchaînés (≤ `180k` tokens sur Google AI Mode, ≤ `22k` tokens sur DeepSeek, avec fusion des reliquats < 15 %) et bloque l'envoi automatique si la pièce jointe n'est pas confirmée dans le compositeur.

## 5. Tester de nouvelles IA
• DeepSeek Chat : chat.deepseek.com (accès gratuit aux modèles DeepSeek V4 / R1 avec téléversement de fichiers et mode raisonnement DeepThink).
• Qwen Chat (Alibaba) : chat.qwen.ai (accès gratuit aux modèles Qwen 3 / Qwen-Coder avec mode Artifacts et développement Web)
