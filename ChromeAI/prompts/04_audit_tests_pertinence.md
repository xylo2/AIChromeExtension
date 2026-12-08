# 🧪 Audit de pertinence des tests
Évalue de façon critique si les tests unitaires et d'intégration sont réellement pertinents :
1. **Valeur métier & cas limites** : vérifient-ils des comportements réels et des cas limites plutôt que d'exécuter du code uniquement pour la couverture ?
2. **Qualité des assertions & mocks** : les assertions valident-elles de vrais effets observables (sans tautologies ni sur-mocking masquant les régressions) ?
3. **Propositions concrètes** : liste les tests superflus/fragiles à alléger et les scénarios critiques manquants à ajouter.
