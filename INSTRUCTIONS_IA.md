# Instructions de génération de code

**Interface Web** : blocs `<= 65` lignes (viser 40–55), `=== END_FILE ===` hors clôture.
Tout `.md`, journal ou extrait à copier doit être dans un bloc Markdown `text` brut.
Consulter la doc d'environnement partagée pour le dépôt, les tests, la couverture et Git.
## 0. Protocoles de travail & revue des spécifications
* **Ordre & tests** : lire ce fichier à chaque fil ; traiter `TODO.md` par criticité.
  Ne jamais enchaîner sur un lot suivant tant que les tests modifiés ne sont pas verts.
* **Intégrité & contexte** : ne jamais modifier ou supprimer un test pour masquer un bug.
  N'utiliser que des chemins vus dans l'export ; si un fichier manque, le demander.
* **Micro-décisions & doc** : une seule micro-décision à la fois (A, B, C... et choix
  recommandé), puis mettre à jour la doc fonctionnelle et purger le TODO validé.
* **Audit Git** : lors d'une revue de diff, appliquer la checklist d'audit du dépôt.
* **Style de réponse** : aller directement au code ou au diagnostic court.
## 1. Qualité, architecture & tests (tous environnements)
* **Seuils** : `.py`/`.js` <= 250l (avert. 210), `.css` <= 350l (avert. 300),
  fonctions <= 35l recommandées (50l bloquant), code <= 88 car./ligne, sans tassement.
* **Outillés** : SPDX GPL v3, docstrings/commentaires, zéro triple backtick littéral,
  identifiants anglais, commits français, `mocks <= assertions`, couverture >= 85 %.
## 2. Mode Agent / CLI
* Avant toute lecture ou édition, expliquer en une phrase courte ce qui change et pourquoi.
* Sur un chantier multi-fichiers, proposer un plan court et attendre validation avant d'éditer.
* Si l'édition directe sur disque est disponible, ignorer la section 3.

## 3. Format des blocs (interface Web uniquement)
* Balise en 1re ligne (préfixe racine exact) : `=== FILE: Projet/chemin.ext ===` ou
  `=== FILE_PART: Projet/chemin.ext | k/N ===` (2 à 3 blocs max, de `1/N` à `N/N`, sans `...`).
