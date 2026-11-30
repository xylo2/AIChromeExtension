# Tâches à venir

- [ ] **Nettoyage DOM à la désactivation de l'extension (`ChromeAI`)** : détecter l'invalidation du contexte (`!chrome.runtime?.id`) dans les *content scripts* pour retirer automatiquement `.gmc-collapsed-code`, `.gmc-spilled-hidden`, `.gmc-placeholder` et restaurer les blocs natifs sans recharger l'onglet (`F5`).
- [ ] **Désactiver le déclenchement involontaire du micro lors de `git status` (`ChromeAI`)** : empêcher l'activation automatique du bouton micro de la page hôte lorsqu'on déclenche `🔀 Git status` (ou lors de l'injection/focus autour du panneau Git).
- [ ] **Afficher l'état d'avancement des tests (`ChromeAI` & `watch_clipboard`)** : indiquer la progression en temps réel (ex. compteur de tests passés/total ou barre/étape en cours) pendant l'exécution de la suite de tests.
