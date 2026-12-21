# Plan de refonte architecturale — Abandon de `ChromeAI` & répartition en 2 extensions

> **Statut de `ChromeAI`** : Cette extension est instable et **n'est plus utilisée**. Elle est conservée uniquement comme référence de lecture pendant la reconstruction et ne sera ni purgée ni maintenue.

## Répartition cible en 2 extensions distinctes dans le même onglet
1. **Extension 1 — `tools/ChromeAI-Assistant` (active, 100 % autonome sans service local)** :
   - Reprend uniquement les fonctions autonomes d'aide à la conversation sur Google AI Mode et DeepSeek (repliage/regroupement des blocs de code, boutons rapides de conversation, file d'attente anti-écrasement de brouillon, puis compteur de contexte et aperçu SVG).
   - Ne partage aucun bouton ni dépendance avec le service local `watch_clipboard`.
2. **Extension 2 — Nouvelle extension PC dédiée (à créer proprement)** :
   - Plutôt que d'alléger ou purger `ChromeAI`, création à neuf d'une extension propre qui viendra brancher uniquement les actions liées à `watch_clipboard` (copie/purge vers le disque, fichiers demandés par l'IA, panneaux Git, Tests, Export et TODO), en s'appuyant sur les briques propres validées.
