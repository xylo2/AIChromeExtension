# TODO — Plan de consolidation et d'évolution (`ChromeAI` & `watch_clipboard`)

Suivi centralisé des spécifications validées (consignées dans [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md)).

## Ordre d'exécution des chantiers
1. **[`docs/TODO_3_POPINS_ET_WORKFLOW.md`](docs/TODO_3_POPINS_ET_WORKFLOW.md)** :
   - **3.27 [TESTS CIBLÉS]** : bouton dans `Suivi d'assemblage` pour exécuter uniquement un fichier de tests reçu/assemblé.
   - **3.26 [COPIE BLOC]** : fiabiliser le clic unique de copie d'un bloc individuel (zéro « bourrinage », capture immédiate du payload et repli HTTP rapide).
   - **3.25 [GIT WORKFLOW]** : sécuriser le périmètre exact du `git commit` (interdire `git add -A` involontaire lors d'un diff partiel).
   - **3.24 [WATCHER CLI & SUIVI]** : zéro erreur silencieuse, horodatage `HH:MM:SS` dans `Suivi d'assemblage` & logs console explicites (`[BLOQUÉ]`, `[ENTÊTE CASSÉ]`, `[TRUNC]`, `[VERROUILLÉ]`, rejets et numéro de partie reçue lors de `[COMPLET]`).
   - **3.22 [SPILL]** : récupération des débordements hors carte `<pre>` imbriquée dans Google AI Mode.
   - **3.18 [CYCLE ON]** : réponse autonome aux questions de renvoi/complément de parties en croisant les statuts `watch_clipboard`.
   - **3.19 [SPILL MD]** : récupération et réparation JS des débordements Markdown hors carte `<pre>`.
   - **3.20 [CYCLE ON UX]** : notification explicite des temporisations volontaires (raison + compte à rebours).
   - **3.21 [CI GITHUB]** : bouton `🔗 Voir CI GitHub` après un `git push` réussi.
   - **3.16 [CI]** : agnostisme racine complet et stabilisation CI Windows.
   - **3.4 – 3.15** : ergonomie des popins, relance KO simplifiée, calibration tokens, raccourcis clavier et latence.
2. **[`docs/TODO_2_QUALITE_ET_TESTS.md`](docs/TODO_2_QUALITE_ET_TESTS.md)** :
   - **2.2 [ARCHITECTURE TESTS QUALITÉ]** : discussion à mener sur le bon emplacement des tests/contrôles de qualité (`TestsRunner` vs chaque dépôt vs pré-commit/watcher).
   - **2.1 [QUALITY]** : correction des `WARNING` de fonctions > 35 lignes (`http_routes.py`, `prompt_templates_api.py`).
