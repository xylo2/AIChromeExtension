# Spécifications Cibles Validées — Revue en cours (`tools`)

Ce document consigne uniquement les décisions **explicitement validées** lors de la revue critique, ainsi que la liste des points restant à arbitrer avant fusion finale dans `docs/SPECIFICATIONS_FONCTIONNELLES.md`.

## 1. Décisions validées (Points 1 à 7)

1. **Sauvegarde avant écrasement (`.prev`) et restauration (`watch_clipboard` & `ChromeAI`)** :
   - Avant chaque écriture d'un fichier existant, sauvegarder automatiquement sa version précédente dans `.watch_clipboard/<chemin>.prev`.
   - Exposer un bouton **`↩️ Restaurer`** dans `Suivi d'assemblage` permettant de restaurer en un clic l'état précédent.
2. **Blocage préventif des troncatures IA (`[TRUNC]`) avant écriture (`watch_clipboard`)** :
   - Détecter les marqueurs de troncature IA (`// ... rest of code`, `# ... existing code`, `/* ... */`) avant écriture sur disque : bloquer l'écriture (`[TRUNC]`), purger le cache partiel et réclamer le fichier intégral lorsque `⚡ Fix ON` est actif.
3. **Plafonds de lignes et écriture non bloquante avec alerte (`watch_clipboard` & `TestsRunner`)** :
   - Plafond fixé à **250 lignes** pour le code applicatif (`.py`, `.js`, `.html`, hors tests) et **350 lignes** pour les feuilles de style (`.css`).
   - En cas de dépassement lors de l'assemblage, **écrire quand même le fichier** sur disque tout en émettant l'alerte `[TAILLE]` (le blocage strict reste réservé à l'audit qualité `TestsRunner`).
4. **Détection de changement de signatures non bloquante (`[DIFF SIGNATURES]`)** :
   - Pas de blocage AST avant écriture (pour ne pas freiner les refactorings légitimes).
   - Afficher un simple badge informatif non bloquant **`[DIFF SIGNATURES]`** dans `Suivi d'assemblage`, appuyé sur les tests unitaires existants et la sauvegarde `.prev` + `↩️ Restaurer`.
5. **Verrouillage manuel 🔒 avec mise en attente `.staged` (`watch_clipboard` & `ChromeAI`)** :
   - Icône cadenas **🔒 / 🔓** sur chaque fichier dans `Suivi d'assemblage` (persistée dans `.watch_clipboard/locked.txt`).
   - Si un fichier verrouillé est reçu, bloquer l'écriture sur disque (`[VERROUILLÉ]`) tout en conservant le contenu assemblé dans `.watch_clipboard/<chemin>.staged` ; au clic sur **🔓** pour déverrouiller, appliquer immédiatement le `.staged` sur disque sans redemander le code à l'IA.
6. **Protection de la saisie utilisateur et file d'attente interactive (`ChromeAI`)** :
   - Bloquer strictement toute soumission ou modification automatique tant que la zone de saisie du chat contient un brouillon non vide ou vient de recevoir une frappe clavier.
   - Afficher une pastille cliquable **`📥 1 message en attente`** près du compositeur pour envoyer dès que le champ est libre, fusionner avec le brouillon ou annuler.
7. **Gestion multi-TODO par onglets, sauvegarde `.bak` et inclusion Git/Export** :
   - Découverte automatique de `TODO.md` et de tous les fichiers `docs/TODO_*.md` (exclus de Git dans `.gitignore`), affichés en onglets navigables dans la popin `📝 TODO` avec sauvegarde `.bak` avant écriture.
   - Inclusion automatique du contenu des fichiers TODO du projet actif lors des actions Git **`Diff seul`** et **`Diff + Commit`**.
   - Case à cocher dédiée dans la popin **`Périmètre d'export`** pour inclure tous les fichiers TODO du projet actif.
## 2. Points restant à arbitrer (prochaines sessions, 1 question à la fois)

- **Point 8 — Survie SPA de l'état purgé (`TurnBlockGrouperHelper`)** : indexation par `(turnIndex, blockSig)` au lieu de `WeakMap` DOM.
- **Point 9 — Bugs CLI et nettoyage (`watch_clipboard`)** : respect du décochage de `--no-clipboard`, lecture des chemins personnalisés `--report-file`/`--coverage-file`, suppression de `test_session.py` et correction du `ResourceWarning`.
- **Point 10 — Suppression du mode d'export `modified`** dans `ChromeAI` (`skeleton`, `code`, `tests`, `full` uniquement).
- **Point 11 — Redimensionnement haut-gauche des popins (`PanelDragHelper`)** : coin bas-droite fixe.
- **Point 12 — Prompts auto-envoyés configurables (`prompt_templates.js`)** : édition dans l'interface web (`chrome.storage.local`).
- **Point 13 — Popin `Sortie tests` (`TestOutputPanelManager`)** : bandeau de pictos/compteurs (`💥`, `❌`, `📐`, `⚠️`), onglets `Résumé` / `Log complet` et consultation/envoi des rapports personnalisés.
- **Point 14 — Harmonisation sombre des popins `Périmètre d'export` & `Options de tests`** : suppression des noms techniques Python bruts et descriptions françaises complètes.
- **Point 15 — Arbitrage final sur `TODO_AMELIORATIONS_IA.md`** : détection compression de lignes (`TestsRunner`), vérification `*_INTERFACE.md` avant commit, seuil budget `35 %` / jauge `Tour X/8`, boutons `⚡ Tester ce fichier` / `🎯 Contexte minimal` / `📘 Mettre à jour les specs` et découpage modulaire éventuel.
