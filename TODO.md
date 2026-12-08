# TODO — Plan de consolidation et d'évolution (`ChromeAI` & `watch_clipboard`)

Suivi centralisé des spécifications validées (consignées dans [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md)).

## Ordre d'exécution des chantiers
1. **[`docs/TODO_3_POPINS_ET_WORKFLOW.md`](docs/TODO_3_POPINS_ET_WORKFLOW.md)** :
   - **3.45 [RECHERCHE INTER-PROJETS FICHIERS CITES — PRIORITAIRE]** : lorsqu'un ou plusieurs fichiers cités par l'IA sont introuvables dans le projet actif du menu déroulant (ex. menu resté sur `tools` alors que l'IA demande des fichiers d'`AnonVault`), rechercher automatiquement les correspondances dans les autres projets du workspace (`c:\git\<AutreProjet>`), proposer de basculer automatiquement sur le projet correspondant ou joindre directement les fichiers trouvés avec leur préfixe projet exact, et purger les anciens noms introuvables du cache lors d'un changement de projet.
   - **3.46 [EXCLURE FICHIERS LIVRÉS PAR L'IA]** : ne jamais afficher la pastille `📎 Joindre N fichier(s)` pour un fichier que l'assistant vient lui-même de livrer dans le même message via `=== FILE: ... ===` ou `=== FILE_PART: ... ===`, même après que le bloc de code a été remplacé dans le DOM par le bandeau `✅ <fichier> — Contenu copié et purgé` (mémoriser les chemins livrés par message).
   - **3.47 [STABILITÉ WATCHER LORS D'EXPORTS MULTI-LOTS]** : éviter l'arrêt/redémarrage involontaire de `watch_clipboard` lors de l'exécution et de l'envoi d'exports multi-lots volumineux (`ProjectExporter` / `POST /export-project`).
   - **3.48 [DETECTION FICHIERS CITES — NOUVEAUX CAS & RÉPÉTITIONS]** : détecter systématiquement les listes de fichiers citées par l'assistant même lorsque la liste est répétée dans un message ultérieur de la même conversation, lorsqu'un saut de ligne sépare l'introduction de la liste à puces ou lorsque la formulation utilise d'autres verbes que « transmettre » (ex. « voici la liste des fichiers attendus »).
   - **3.49 [BOUTON AFFICHER APRÈS PURGE DOM]** : une fois un bloc copié et purgé du DOM (`✅ <fichier> — Contenu copié et purgé`), le bouton `Afficher` actuel n'a plus de sens puisqu'il ne révèle plus le code d'origine : soit le masquer/retirer après purge, soit le transformer en aperçu lisant le contenu réellement stocké sur disque (ou en cache `.partK` via `GET /read-file`) dans une popin mobile.
   - **3.34 [SUPPRESSION BOUTON COMMIT COMPOSER]** : supprimer complètement le bouton guidé `💬 Générer commit` de la barre de conversation (en doublon avec `💬 Message de commit` de la barre flottante, et source d'encombrement près du micro).
   - **3.6 [DÉTECTION LIGNES COMPACTÉES JS/PY]** : faire détecter et bloquer pendant les tests (`TestsRunner` / `check_code_rules.py`) le code horizontalement compressé/tassé sur une ligne (JS et Python, notamment fichiers comme `floating_bar_ui.js` et `widgets.py`).
   - **3.42 [DETECTION FICHIERS CITES]** : fiabiliser la barre `📎 Joindre N fichier(s)` lorsque l'assistant demande des fichiers en liste à puces (ex. après fermeture d'un onglet).
   - **3.43 [DETECTION PUCES RONDES FICHIERS]** : étendre le détecteur de fichiers cités de l'extension Chrome pour reconnaître les puces rondes (`• chemin/fichier.py`) et les paires `• fichier_a.py et fichier_b.py` (en plus des puces `-` / `*`), afin d'afficher la pastille `📎 Joindre N fichier(s)` dans le compositeur.
   - **3.44 [CHEMIN FICHIER BOUTON TODO]** : lors de l'envoi d'un fichier TODO à l'IA depuis la popin `📝 TODO`, inclure explicitement le préfixe exact `<projet>/<chemin_relatif>` (ex. `tools/TODO.md`) dans le message ou l'en-tête joint afin que l'assistant ne devine pas un mauvais nom de dépôt.
   - **3.40 [CYCLE ON CONTINUER]** : discussion sur le workflow `Cycle ON` quand l'IA demande *« Répondez Continuer pour recevoir <fichier>... »* (lancement prématuré des tests ou blocage au lieu d'envoyer `Continue`).
   - **3.38 [HTTP DIRECT]** : transmettre les blocs assemblés via `POST /process-clipboard` uniquement (sans basculer sur le presse-papiers).
   - **3.39 [PROJET PAR ONGLET]** : isoler le projet sélectionné par onglet (`sessionStorage`) et ne le transmettre que sur les actions ciblées (Export, Git, Tests, TODO, Build).
   - **3.33 [COMPOSER CHEVAUCHEMENT]** : éviter le chevauchement de la pastille budget et des boutons rapides (`Excuse`, `Consignes`) sur le micro et `Canvas ×` après re-rendu du compositeur.
   - **3.27 [TESTS CIBLÉS]** : bouton dans `Suivi d'assemblage` pour exécuter uniquement un fichier de tests reçu/assemblé.
   - **3.25 [GIT WORKFLOW]** : sécuriser le périmètre exact du `git commit` (interdire `git add -A` involontaire lors d'un diff partiel).
   - **3.20 [CYCLE ON UX]** : notification explicite des temporisations volontaires (raison + compte à rebours).
   - **3.21 [CI GITHUB]** : bouton `🔗 Voir CI GitHub` après un `git push` réussi.
   - **3.4 – 3.13** : ergonomie des popins, relance KO simplifiée, calibration tokens et raccourcis clavier.
2. **[`docs/TODO_2_QUALITE_ET_TESTS.md`](docs/TODO_2_QUALITE_ET_TESTS.md)** :
   - **2.2 [ARCHITECTURE TESTS QUALITÉ]** : discussion à mener sur le bon emplacement des tests/contrôles de qualité (`TestsRunner` vs chaque dépôt vs pré-commit/watcher).
