# Journal des réorientations et écarts de l'IA

## Consignes de rédaction pour l'IA
- Placer la session la plus récente tout en haut, juste sous cet en-tête.
- Ne jamais ajouter de tableau récapitulatif ni de rubrique de leçons retenues.
- Omettre toute ligne (ou champ d'IA) dont la donnée n'est pas connue.
- Sur `IA`, indiquer dans l'ordre : service | Web ou CLI | version (si connue).
- Sur `Tests`, indiquer l'état en début puis en fin de session (`ok`, `ko` ou `nc`) sous la forme `début -> fin`.
- Sur `Accompli`, résumer en 2 lignes maximum.
- Sur `RAF session`, noter uniquement ce qui reste ouvert sur le travail entamé pendant la session (pas de backlog général), ou `aucun`.
- Regrouper les écarts par étiquette avec leur nombre d'occurrences `(xN)`, en une ligne courte et une explication brève, sans jamais citer de détail de fichier ni expliquer comment l'écart a été rattrapé.
- Lorsqu'un test a nécessité plus de 2 allers-retours pour être corrigé, mentionner explicitement le nombre d'allers-retours dans l'explication de l'écart (ex. `3 allers-retours`).
- Utiliser uniquement les étiquettes autorisées ci-dessous ; si un écart n'y entre pas, demander validation à l'utilisateur pour créer une nouvelle étiquette avant de l'ajouter.
Étiquettes autorisées : `défaut produit`, `contrôle à revoir`, `bloc trop long`, `dérive / oubli de contexte`, `plantage IA`, `code tassé`, `contournement de contrôle`, `décision non validée`.

- bien émettre le journal dans un bloc de code
- ne pas oublier la durée de la session, le nombre de tokens estimé, le détails des tests

Gabarit d'une session :
## AAAA-MM-JJ HH:MM (durée : X min)
- IA : <service> | <Web ou CLI> | <version>
- Projet : <projet>
- Échanges : <nombre> dont <nombre de fragments livrés ok> fragments livrés ok et <nombre de fragments livrés cassés ou non fonctionnels> ko ou non fonctionnels
- Tokens : <volume estimé>
- Tests : <ok|ko|nc> -> <ok|ko|nc>
- Accompli : <2 lignes max>
- RAF session : <reste sur la session ou aucun>
- Écarts :
  - [<étiquette>] (x<N>) <explication courte>
