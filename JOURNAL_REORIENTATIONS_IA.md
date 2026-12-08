# Journal des réorientations et écarts IA

Document de suivi qualité recensant de façon synthétique les interventions correctives de l'utilisateur et les écarts aux règles `INSTRUCTIONS_IA.md` par session.

> **Protocole de mise à jour (validation Git)** : après validation du `git diff` code, mettre à jour `tools/JOURNAL_REORIENTATIONS_IA.md` en ajoutant une section horodatée `## Session AAAA-MM-JJ HH:MM — <Sujet> (durée : <durée>)`, **identifier explicitement l'IA** (nom, modèle/version, plateforme), préciser la **durée de la session**, résumer brièvement les écarts sans nommer les fichiers ni détailler le code, puis incrémenter le tableau récapitulatif en précisant le **Projet** et la **Durée**.

## Synthèse des occurrences par session

| Session | Durée | IA / Modèle | Projet | Format / Taille | Architecture / Code | Tests KO (vrai bug) | Tests KO (test à revoir) | Contexte / Oubli | Faux positif UX | Projet frère manqué | Micro-décision non validée | **Total session** |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-08 12:13** | — | Google AI Mode (Gemini) | `tools` | 13 | 1 | 2 | 2 | 0 | 0 | 0 | 1 | **19** |
| **2026-12-08 13:49** | — | Google AI Mode (Gemini) | `tools` | 4 | 2 | 0 | 4 | 1 | 1 | 0 | 0 | **12** |
| **2026-12-08 14:11** | — | Google AI Mode (Gemini) | `tools` | 5 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **6** |
| **2026-12-08 14:19** | — | Google AI Mode (Gemini) | `tools` | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 14:45** | — | Google AI Mode (Gemini) | `tools` | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 15:00** | — | Google AI Mode (Gemini) | `AnonVault` | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **6** |
| **2026-12-08 15:11** | — | Google AI Mode (Gemini) | `tools` | 0 | 1 | 1 | 1 | 0 | 0 | 0 | 0 | **3** |
| **2026-12-08 15:23** | — | Google AI Mode (Gemini) | `tools` | 0 | 0 | 0 | 3 | 1 | 0 | 0 | 0 | **4** |
| **2026-12-08 15:36** | — | Google AI Mode (Gemini) | `tools` | 4 | 0 | 0 | 2 | 1 | 0 | 0 | 0 | **7** |
| **2026-12-08 15:58** | — | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 0 | 3 | 1 | 0 | 0 | **5** |
| **2026-12-08 16:21** | — | Google AI Mode (Gemini) | `tools` | 3 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | **5** |
| **2026-12-08 20:39** | — | Google AI Mode (Gemini) | `tools` | 4 | 0 | 2 | 2 | 1 | 0 | 0 | 0 | **9** |
| **2026-12-08 20:54** | — | Google AI Mode (Gemini) | `tools` | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 1 | **5** |
| **2026-12-08 22:46** | — | Google AI Mode (Gemini) | `DesktopAppKit` | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | **2** |
| **2026-12-08 22:57** | — | Google AI Mode (Gemini) | `DesktopAppKit` | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-08 23:15** | ~31 min | Google AI Mode (Gemini) | `tools` | 2 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | **5** |
| **Cumul** | — | — | — | **46** | **7** | **7** | **21** | **8** | **2** | **0** | **2** | **93** |
## Taxonomie des catégories suivies

1. **Format / Taille** : fichier > 250 lignes (`.css` > 350), fonction > 35 lignes, bloc > 65 lignes, erreur de transport (`FILE_PART`), réponse vide/coupée, compression sur une ligne, omission d'en-tête GPL v3 ou de docstring FR.
2. **Architecture / Code** : choix technique incompatible avec l'existant, duplication de logique ou couplage OS.
3. **Tests KO (vrai bug)** : régression fonctionnelle ou cas limite non géré dans le code applicatif.
4. **Tests KO (test à revoir)** : mock/sandbox incomplet, assertion fragile ou non-respect de `mocks <= assertions`.
5. **Contexte / Oubli** : inférence sans demander l'export ciblé, suppression accidentelle de code existant ou oubli de mise à jour documentaire après validation.
6. **Faux positif UX** : confirmation visuelle sans vérification effective ou friction d'usage.
7. **Projet frère manqué** : code écrit dans le dépôt courant alors qu'il relevait d'un projet frère ou oubli de contrat `*_INTERFACE.md`.
8. **Micro-décision non validée** : choix UX ou fonctionnel tranché sans soumettre d'options nommées (A/B/C) à l'utilisateur.

## Session 2026-12-08 23:15 — Presse-papiers Win32 natif sans Tk, keep-alive et stabilisation des tests (`tools`, durée : ~31 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~31 min (23:15 – 23:46)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`2`)** : livraison initiale de fragments > 65 lignes (doublon de découpage avant correction) et dépassement ponctuel à `251` lignes sur un module JS ramené sous `250` lignes.
  - **Tests KO — test à revoir (`3`)** : boucle infinie sur itérateur fini dans un mock de scrutation presse-papiers, patch de `__file__` au lieu de `_SCRIPT_DIR` sur la lecture du jeton de session et assertion obsolète sur un compteur de tentatives Tk supprimé.

## Session 2026-12-08 22:57 — Correctif multi-lecteurs Windows CI (`DesktopAppKit`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : calcul de chemin relatif entre lecteurs Windows distincts (`C:` pour le répertoire temporaire et `D:` pour le dépôt sous GitHub Actions) provoquant une exception `ValueError` dans l'outil d'audit qualité, corrigé par repli vers le chemin absolu.

## Session 2026-12-08 22:46 — Audit diff harmonisation UI & zoom (`DesktopAppKit`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`1`)** : compression horizontale d'appels constructeurs et d'une compréhension de liste sur une seule ligne (> 180 caractères) dans le module de widgets, corrigée par remise en forme aérée multi-lignes.
  - **Contexte / Oubli (`1`)** : mise à jour différée du contrat d'interface lors de l'ajout de nouvelles fonctions publiques de thème et du paramètre optionnel de hauteur de bouton, alignée lors de la revue du diff.

## Session 2026-12-08 20:54 — Revue d'architecture et micro-décisions 3.38 à 3.40 (`tools`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Architecture / Code (`3`)** : trois propositions initiales erronées recadrées par l'utilisateur : repli inutile vers le presse-papiers si le serveur HTTP est injoignable, centralisation d'un projet global unique incompatibles avec le multi-onglets (alors que l'assemblage repose déjà sur les chemins préfixés), et alerte pré-export sans objet sur `.watch_clipboard/` ou des blocages avant écriture disque.
  - **Format / Taille (`1`)** : plantage/coupure d'une réponse lors de la synthèse de l'historique des commits.
  - **Micro-décision non validée (`1`)** : écriture anticipée dans les fichiers `TODO` avant validation explicite des options par l'utilisateur.

## Session 2026-12-08 20:39 — Cycle ON autonome, latence réduite et reprise après plantage IA (`tools`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`4`)** : dépassement ponctuel du plafond de `250` lignes sur `cycle_automation.js` (`252` lignes avant allègement) et 3 débordements lors de la copie de blocs Markdown contenant un tableau large.
  - **Tests KO — vrai bug (`2`)** : double déclenchement des tests dans le même tick d'évaluation d'état et remise à zéro prématurée du compteur de plantages IA sur rejeu d'un ancien événement `[OK]`.
  - **Tests KO — test à revoir (`2`)** : assertion en double conservée lors de la mise à jour d'un fragment de test et rejeu du même objet d'état dans une boucle de simulation.
  - **Contexte / Oubli (`1`)** : oubli initial du cas sans prose finale derrière un bloc découpé en `[ATTENTE]` avant rappel de l'utilisateur.
