# 📰 Journal

Donne-moi le journal de cette session sous le gabarit exact suivant, dans un bloc de code texte (sans aucun backtick interne) :

## AAAA-MM-JJ HH:MM (durée : <X> min)
- IA : <service> | <Web ou CLI> | <version>
- Projet : <nom du dépôt ou projet>
- Échanges : <nombre total de messages utilisateur> (<nombre de tours perdus en corrections et allers-retours> tours perdus | <nombre de plantages ou réponses vides de l'IA> plantages IA)
- Fragments de fichiers : <X> ok | <Y> buggés (erreur de code ou de balisage IA) | <Z> cassés (coupure ou altération par l'interface Web) | <W> trop longs (dépassement plafond de lignes)
- Tokens : ~<X>k estimés (extension : <Y>k — demander ce chiffre à l'utilisateur s'il n'a pas été donné)
- Tests : <ok>/<total> -> <ok>/<total> (ou nc si non exécutés)
- Qualité de code : <nombre total de fichiers en erreur au début> -> <nombre total de fichiers en erreur à la fin> (<nombre de fichiers touchés pendant la session encore en erreur> sur fichiers touchés | <N> alertes de code tassé)
- Bugs : <X> détectés par l'IA sur de l'ancien code | <Y> détectés par les tests sur le nouveau code fourni dans la session | <Z> détectés par les tests sur de l'ancien code
- Accompli : <résumé purement factuel en 2 lignes maximum>
- RAF : <reste à faire pour la prochaine session en 1 à 2 lignes maximum, ou "aucun">
- Propositions d'améliorations techniques ou fonctionnelle : <nombre d'améliorations proposées par l'IA et acceptées par l'utilisateur> de l'IA et <nombre d'améliorations techniques proposées par l'utilisateur à l'IA> de l'utilisateur.
	<ci dessous, tu dois mettre une amélioration proposée à la fois>
	- Par l'IA : <Résumé métier -si possible sinon technique - de la proposition IA qui a été explicitement validée par l'humain en 2 lignes maximum>
	- Par l'humain : <Résumé métier - si possible sinon technique - de la proposition humaine validée par l'IA en 2 lignes maximum>
	- Refus : <Résumé de la proposition IA refusée, non déjà décrite au dessus, en 1 ligne maximum>
- Écarts :
  - [<étiquette>] (x<N>) : <mots-clés séparés par des virgules, style télégraphique, 10 mots maximum>

## Consignes strictes
- **Données manquantes** : omettre toute ligne (ou sous-champ entre parenthèses/barres verticales `|`) dont la valeur est nulle ou inconnue. Tout le reste est obligatoire.
- **Tokens extension** : si l'utilisateur n'a pas encore communiqué le compteur de tokens de son extension navigateur, lui demander avant ou pendant la génération du journal (ou omettre la mention s'il ne l'a pas).
- **Écarts sans narration** : regrouper les écarts par étiquette avec leur nombre d'occurrences `(xN)`. Utiliser uniquement des mots-clés bruts (causes factuelles), sans phrases complètes, sans citer de nom de fichier et sans expliquer comment le problème a été résolu.
- **Étiquettes autorisées** : utiliser exclusivement la liste ci-dessous (les plantages IA, blocs trop longs et codes tassés sont déjà comptés en en-tête et ne doivent pas apparaître ici). Si un écart n'entre dans aucune catégorie, demander validation à l'utilisateur avant d'en créer une nouvelle :
  `défaut produit`, `contrôle à revoir`, `dérive / oubli de contexte`, `contournement de contrôle`.
- Sur RAF, ne jamais mentionner le commit ou le push Git.
- Ne pas indiquer qu'une amélioration est actée côté humain puis son équivalent contraire dans refus. Refus ne doit traiter que des points non indiqués précédemment.
- Extraire des sous-modules dédiés n'est pas une amélioration proposée par l'IA, c'est ce que mes prompts demandent pour ne pas tasser et conserver des fichiers courts et lisibles.
- Exécuter une consigne demandée par un prompt (extraire un sous-module, ajouter ou scinder des tests, corriger un bug signalé) n'est jamais une proposition d'amélioration ; ne compter ici que les initiatives spontanées hors consigne explicite.
- Dans un bloc de code texte, n'inclure aucun backtick (ni simple, ni triple) autour des noms de fichiers, commandes ou identifiants.
