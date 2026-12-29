# Guide d'utilisation de l'alias `export`

Voici comment utiliser la commande `export` pour exporter le code source ou les différences Git d'un ou plusieurs projets.

## 1. Syntaxe générale

Depuis le dossier de travail contenant les différents dépôts (ex. `c:\git`) :
`export <DossierCible|-All> [options]`

- `<DossierCible>` : nom du projet (ex. `ProjectExporter`), chemin relatif imbriqué (ex. `rep1/rep2`, qui génère automatiquement `rep1_rep2_export.txt`) ou `.` pour le dossier courant.
- `-All` (ou `-a`) : traite automatiquement tous les sous-répertoires directs du dossier courant (en ignorant automatiquement les dossiers sans `.git` lors d'un export Git).
- `-h`, `/h`, `--help`, `-?`, `/?` : affiche l'aide de la commande.

## 2. Modes d'export
- `export ProjectExporter` : export complet (code + tests + contrats d'interface des dépôts frères).
- `-m` / `--mode <full|code|tests|skeleton>` : périmètre d'export (`full` par défaut, `code` pour l'applicatif seul, `tests` pour les suites de tests seules, `skeleton` pour les imports et signatures Python / JS / TS).
- `-Diff` : exporte le statut Git (`git status`), le diff courant (`git diff -U2`) et le contenu intégral des nouveaux fichiers non suivis vers `<Projet>_diff.txt`.
- `-Commits [-CommitDetail files|methods|full] [-n <N>]` : exporte l'historique des commits vers `<projet>_commits.txt` :
  - `files` *(défaut)* : hash, date ISO, message et liste des fichiers modifiés (`M/A/D`).
  - `methods` *(ou `-cd methods`)* : ajoute les compteurs `+lignes/-lignes` par fichier et les **signatures des fonctions/méthodes modifiées** (idéal pour analyser la stabilité et les refontes répétées d'un projet).
  - `full` *(ou `-cd full`)* : inclut les patchs complets (`-U2`).
  - `-n` / `-Limit <N>` : limite l'export aux `N` derniers commits.
- `-Commit <hash>` : exporte les commits, statistiques et diff complet de `<hash>` jusqu'à `HEAD` vers `<Projet>_commit_diff.txt`.

## 3. Détail des options de filtrage et de sortie
- `-o` / `--output <chemin>` : définit le chemin personnalisé du fichier de sortie généré (défaut : `<projet>_export.txt` dans le répertoire courant).
- `-c <config.ini>` : spécifie un fichier de configuration alternatif à `config.ini` (transmis à `export_project.py`).
- `-s` / `--subpaths <chemin1> [chemin2 ...]` : restreint l'export aux seuls sous-dossiers ou fichiers relatifs indiqués (prioritaire sur l'inclusion automatique des fichiers racine).
- `--from-log <fichier_log>` : filtre uniquement les fichiers du projet cités dans un fichier de log ou rapport d'erreur.
- `-i` / `--include <ext1,ext2>` : force l'inclusion d'extensions supplémentaires (ex. `py,md` ou `.log`).
- `-e` / `--exclude <glob1,glob2>` : ajoute des motifs glob d'exclusion supplémentaires (ex. `*.bak,*.tmp`).
- `--no-gitignore` : désactive la prise en compte des règles `.gitignore` (les règles `.exportignore` restent actives).
- `--include-shared` : embarque également les fichiers `.md` situés à la racine de `shared_docs_dir` (`c:\git\shared` par défaut dans `config.ini`).
- `-v` / `--verbose` : active les journaux détaillés d'exécution de `ProjectExporter`.
## 4. Exemples d'utilisation

- Export complet d'un projet : `export ProjectExporter`
- Export d'un sous-dossier avec instructions partagées : `export tools/watch_clipboard --include-shared`
- Squelette léger de tous les projets : `export -All -m skeleton`
- Export ciblé sur certains dossiers et extensions : `export AnonVault -s src tests -i py,md -e "*.bak"`
- Export des fichiers mentionnés dans un log d'erreur : `export TestsRunner --from-log tests_error.log`
- Diff Git en cours et fichiers non suivis : `export tools -Diff`
- Historique détaillé des méthodes d'un projet : `export AnonVault -Commits -CommitDetail methods`
- Historique détaillé des méthodes de **tous** les dépôts : `export -All -Commits -cd methods`
- Les 20 derniers commits avec méthodes d'un projet : `export tools -Commits -cd methods -n 20`
- Diff et commits depuis un hash précis : `export ProjectExporter -Commit a1b2c3d`
