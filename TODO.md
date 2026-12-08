# TODO — Plan de consolidation et d'évolution (`ChromeAI` & `watch_clipboard`)

Suivi centralisé des spécifications validées (consignées dans [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md)).

## Ordre d'exécution des chantiers
1. **[`docs/TODO_3_POPINS_ET_WORKFLOW.md`](docs/TODO_3_POPINS_ET_WORKFLOW.md)** :
   - **3.35 [ARRÊT AUTO WATCHER]** : ne pas laisser `watch_clipboard` actif lorsque l'extension / le navigateur est fermé.
   - **3.34 [BOUTON COMMIT INVALIDATION]** : masquer/retirer le bouton guidé `💬 Générer commit` dès lors que les tests ont dû être réexécutés après l'envoi du diff.
   - **3.33 [COMPOSER CHEVAUCHEMENT]** : éviter le chevauchement de la pastille budget et des boutons rapides (`Excuse`, `Consignes`) sur le micro et `Canvas ×` après re-rendu du compositeur.
   - **3.30 [FICHIERS CITÉS UX]** : afficher la liste explicite des fichiers identifiés dans la barre de détection et nettoyer instantanément la fenêtre à l'envoi.
   - **3.27 [TESTS CIBLÉS]** : bouton dans `Suivi d'assemblage` pour exécuter uniquement un fichier de tests reçu/assemblé.
   - **3.25 [GIT WORKFLOW]** : sécuriser le périmètre exact du `git commit` (interdire `git add -A` involontaire lors d'un diff partiel).
   - **3.18 [CYCLE ON]** : réponse autonome aux questions de renvoi/complément de parties en croisant les statuts `watch_clipboard`.
   - **3.20 [CYCLE ON UX]** : notification explicite des temporisations volontaires (raison + compte à rebours).
   - **3.21 [CI GITHUB]** : bouton `🔗 Voir CI GitHub` après un `git push` réussi.
   - **3.4 – 3.15** : ergonomie des popins, relance KO simplifiée, calibration tokens, raccourcis clavier et latence.
2. **[`docs/TODO_2_QUALITE_ET_TESTS.md`](docs/TODO_2_QUALITE_ET_TESTS.md)** :
   - **2.2 [ARCHITECTURE TESTS QUALITÉ]** : discussion à mener sur le bon emplacement des tests/contrôles de qualité (`TestsRunner` vs chaque dépôt vs pré-commit/watcher).
