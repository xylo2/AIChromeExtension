# Spécifications Cibles Validées — Revue en cours (`tools`)

Ce document consigne uniquement les décisions **explicitement validées** lors de la revue critique, ainsi que la liste des micro-décisions restant à arbitrer avant fusion finale dans `docs/SPECIFICATIONS_FONCTIONNELLES.md`.

## 1. Décisions validées (Points 1 à 13)

1. **Sauvegarde avant écrasement (`.prev`) et restauration (`watch_clipboard` & `ChromeAI`)** : sauvegarde dans `.watch_clipboard/<chemin>.prev` avant écrasement et bouton **`↩️ Restaurer`** dans `Suivi d'assemblage`.
2. **Blocage préventif des troncatures IA (`[TRUNC]`)** : détection avant écriture (`// ... rest of code`, `# ... existing code`, `/* ... */`), purge du cache partiel et réclamation du fichier intégral si `⚡ Fix ON`.
3. **Plafonds de lignes et écriture non bloquante avec alerte (`[TAILLE]`)** : **250 lignes** (code applicatif hors tests) et **350 lignes** (`.css`), écriture autorisée avec alerte `[TAILLE]`.
4. **Détection de changement de signatures non bloquante (`[DIFF SIGNATURES]`)** : badge informatif non bloquant dans `Suivi d'assemblage`.
5. **Verrouillage manuel 🔒 avec mise en attente `.staged`** : cadenas **🔒 / 🔓** persisté dans `.watch_clipboard/locked.txt`, mise en attente `.staged` et application immédiate sur disque au déverrouillage **🔓**.
6. **Protection de la saisie utilisateur et file d'attente interactive (`ChromeAI`)** : blocage strict des envois/modifications automatiques en présence d'un brouillon ou d'une frappe récente, avec pastille **`📥 1 message en attente`**.
7. **Gestion multi-TODO par onglets, sauvegarde `.bak` et inclusion Git/Export** : découverte de `TODO.md` et `docs/TODO_*.md` (exclus dans `.gitignore`), onglets dans `📝 TODO` avec `.bak`, inclusion dans Git et case à cocher dans `Périmètre d'export`.
8. **Survie SPA et rechargement (`F5`) de l'état purgé** : indexation **`(turnIndex, blockSig)`** persistée dans `chrome.storage.local` par **`conversationKey`** (plafond glissant de **30 conversations**, sans effacement au clic sur `🆕 Nouveau chat`).
9. **Option `--no-clipboard` verrouillée dans `Options de tests` & nettoyage technique** : case `--no-clipboard` cochée et verrouillée (`disabled`) obligatoire dans le navigateur, suppression de `test_session.py`, découpage des 3 fonctions > 35 lignes et élimination du `ResourceWarning`.
10. **Suppression complète du mode d'export `modified` partout (`Option B`)** : retrait du mode `modified` dans `ChromeAI` (`export_menu.js`, `export_prompt_helper.js`, `token_budget.js`), dans `watch_clipboard` (`export_api.py`) et dans `export` (`project_exporter/exporter.py`, `skeleton.py`, `export_project.py`), ne conservant que les 4 modes `full`, `code`, `tests` et `skeleton`.
11. **Redimensionnement omnidirectionnel des popins par bords et coins sans poignée (`Option D` — `PanelDragHelper`)** : suppression de la poignée visuelle bas-droite ; redimensionnement direct au survol/glisser des **4 bords et 4 coins** de chaque popin (curseurs `ns-resize`, `ew-resize`, `nwse-resize`, `nesw-resize`) en maintenant le coin opposé fixe.
12. **Prompts auto-envoyés configurables dans la popup (`Option B` — `prompt_templates.js`)** : centralisation de tous les messages automatiques de `ChromeAI` dans un registre unique `prompt_templates.js` avec variables substituables (`{file}`, `{report}`, `{snippet}`, `{project}`...), persisté dans `chrome.storage.local` et éditable directement depuis la **popup** de l'extension (avec réinitialisation par défaut par modèle ou globalement) sans ajouter de bouton dans la barre flottante.
13. **Popin `Sortie tests` avec pictos, onglets et rapports personnalisés (`Option A` — `TestOutputPanelManager` & `test_process_utils.py`)** : bandeau de badges pictos/compteurs (**💥 Crashs**, **❌ Tests KO**, **📐 Qualité code**, **⚠️ Avertissements**), vrais onglets visibles (**`📋 Résumé`** / **`📜 Log complet`**), correction de `read_runner_reports` pour lire les chemins personnalisés `--report-file` et `--coverage-file` et boutons **`📄 Voir <fichier>`** permettant de consulter et joindre chaque rapport à l'IA.

## 2. Micro-décisions restant à arbitrer (1 choix à la fois, options A/B/C)

- **Point 14 — Harmonisation sombre des popins `Périmètre d'export` & `Options de tests`** : suppression des noms techniques Python bruts et descriptions françaises complètes.
- **Point 15 — Arbitrage final sur `TODO_AMELIORATIONS_IA.md`** : une micro-décision à la fois.
