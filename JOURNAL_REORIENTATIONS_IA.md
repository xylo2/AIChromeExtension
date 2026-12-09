# Journal des réorientations et écarts de l'IA

> Document de suivi qualité recensant de façon synthétique les interventions correctrices de l'utilisateur lors des sessions de développement assisté par IA.
> Les erreurs d'exécution isolées des tests qui ne constituent ni un vrai bug, ni une faille de conception du test, ni une action imputable à l'IA sont **exclues** de ce journal.

## Synthèse chronologique

| Date & Heure | Durée | IA utilisée | Projet | Tests KO (vrai bug) | Tests KO (test à revoir) | Non-respect découpage <= 75 lignes | Dérive fonctionnelle / UX / Perte de contexte | Plantages IA | Code compacté / illisible | Suppression tests / contournement | Micro-décision non validée | Total session |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-09 14:08** | ~22 min | Google AI Mode (Gemini) | `tools` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-09 12:46** | ~18 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 1 | 2 | 0 | 0 | 0 | **4** |
| **2026-12-08 23:47** | ~6 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 23:15** | ~31 min | Google AI Mode (Gemini) | `tools` | 2 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | **5** |
| **2026-12-08 22:57** | — | Google AI Mode (Gemini) | `DesktopAppKit` | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-08 22:45** | ~44 min | Google AI Mode (Gemini) | `tools` | 1 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | **3** |
| **2026-12-08 21:20** | ~71 min | Google AI Mode (Gemini) | `tools` | 3 | 1 | 1 | 5 | 0 | 0 | 0 | 0 | **10** |
| **2026-12-08 20:54** | ~13 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-08 20:32** | ~14 min | Google AI Mode (Gemini) | `tools` | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 20:03** | ~27 min | Google AI Mode (Gemini) | `tools` | 2 | 1 | 0 | 1 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-08 19:29** | ~33 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 1 | **2** |
| **2026-12-08 18:45** | ~42 min | Google AI Mode (Gemini) | `tools` | 3 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | **5** |
| **2026-12-08 17:45** | ~24 min | Google AI Mode (Gemini) | `AnonVault` | 3 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-08 14:43** | ~32 min | Google AI Mode (Gemini) | `tools` | 3 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | **4** |
| **2026-12-08 12:30** | ~54 min | Google AI Mode (Gemini) | `tools` | 4 | 1 | 0 | 1 | 2 | 0 | 0 | 0 | **8** |
| **2026-12-08 10:15** | ~85 min | Google AI Mode (Gemini) | `tools` | 7 | 1 | 2 | 2 | 1 | 0 | 0 | 1 | **14** |
| **2026-12-07 23:10** | ~41 min | Google AI Mode (Gemini) | `tools` | 4 | 1 | 0 | 1 | 0 | 1 | 0 | 0 | **7** |
| **2026-12-07 20:15** | ~95 min | Google AI Mode (Gemini) | `tools` | 6 | 1 | 0 | 1 | 1 | 1 | 0 | 0 | **10** |
| **2026-12-07 14:30** | ~110 min | Google AI Mode (Gemini) | `tools` | 7 | 1 | 0 | 1 | 1 | 0 | 0 | 0 | **10** |
| **Cumul** | — | — | — | **47** | **7** | **9** | **23** | **10** | **2** | **0** | **2** | **100** |

## Taxonomie des catégories suivies

1. **Tests KO (vrai bug)** : test unitaire ou d'intégration en échec révélant une régression ou un défaut réel dans le code applicatif produit.
2. **Tests KO (test à revoir)** : échec dû à un test mal conçu, trop fragile, incomplet ou non mis à jour lors d'une évolution légitime.
3. **Non-respect découpage <= 75 lignes** : bloc livré dépassant la limite maximale de `75` lignes par bloc Markdown (`bloc long > 75`).
4. **Dérive fonctionnelle / UX / Perte de contexte** : oubli d'une exigence, mauvais placement visuel, doublon de code ou perte d'un cas déjà spécifié.
5. **Plantages IA** : interruption de génération côté fournisseur (*« aucune réponse disponible »*) nécessitant une relance manuelle ou une reformulation.
6. **Code compacté / illisible** : tassement de plusieurs instructions sur une même ligne au détriment de la lisibilité.
7. **Suppression tests / contournement** : tentative de supprimer un test existant ou d'ajuster artificiellement un seuil au lieu de corriger la cause racine.
8. **Micro-décision non validée** : choix UX ou fonctionnel tranché sans soumettre d'options nommées (A/B/C) à l'utilisateur.
## Session 2026-12-09 14:08 — Déblocage complet de Cycle ON sur Google AI Mode et lots FILE_PART (3.40) (`tools`, durée : ~22 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~22 min (13:46 – 14:08)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : première version de `areBlocksStabilized()` retournant `false` sur les objets blocs simulés sans propriété `el` ni `virtualRawCode` et dépassements initiaux du plafond de `250` lignes sur `cycle_automation.js` (`279` -> `242` lignes), corrigés par extraction des messages de sécurité dans `cycle_directives.js`.

## Session 2026-12-09 12:46 — Recensement des cas de blocage Cycle ON (3.40), mise à jour des spécifications, prompt commit et plantages IA (`tools`, durée : ~18 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~18 min (12:28 – 12:46)
- **Réorientations & écarts constatés** :
  - **Plantages IA (`2`)** : deux interruptions consécutives de génération (*« Il semble qu'aucune réponse ne soit disponible pour cette recherche »*) lors de la livraison multi-blocs (`4/5` et `5/5`) de `docs/TODO_3_POPINS_ET_WORKFLOW.md` contenant des balises littérales en texte Markdown, nécessitant un découpage bloc par bloc.
  - **Non-respect découpage <= 75 lignes (`1`)** : livraison initiale de la partie `3/3` de `docs/TODO_3_POPINS_ET_WORKFLOW.md` sur `77` lignes (`> 75`), corrigée par un découpage en 4 puis 5 parties courtes.
  - **Dérive fonctionnelle / UX (`1`)** : génération du message de commit `=== COMMIT_MESSAGE ===` en texte brut au lieu d'un bloc de code Markdown (` ```text ... ``` `), nécessitant l'ajout de la consigne explicite dans le prompt de commit (tâche `3.50`) et son retrait de `INSTRUCTIONS_IA.md`.

## Session 2026-12-08 23:47 — Déblocage Cycle ON (3.40), transfert HTTP direct (3.38) et stabilité watcher multi-lots (3.47) (`tools`, durée : ~6 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~6 min (23:47 – 23:53)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : double vérification de fermeture du navigateur exigeant deux appels externes consécutifs au lieu d'être effectuée en interne lors d'un seul contrôle, mettant en échec le test unitaire existant.
  - **Tests KO — test à revoir (`1`)** : ajout d'un scénario supplémentaire dans un test cumulatif dépassant le plafond de 12 tours automatiques configuré sur l'instance partagée du contrôleur.

## Session 2026-12-08 23:15 — Presse-papiers Win32 natif sans Tk, keep-alive et stabilisation des tests (`tools`, durée : ~31 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~31 min (23:15 – 23:46)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`2`)** : conservation d'un sous-processus `python.exe` inutile pour le presse-papiers sous Windows et timeout prématuré lors des rafraîchissements `/status` répétés.
  - **Dérive fonctionnelle / UX (`3`)** : latence de copie via Tk, faux passage en `Watcher OFF` lors des exports lourds et nécessité de stabiliser le cycle de vie du démon lors de la fermeture du navigateur.
