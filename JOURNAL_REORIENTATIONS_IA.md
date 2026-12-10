# Journal des réorientations et écarts de l'IA

> Document de suivi qualité recensant de façon synthétique les interventions correctrices de l'utilisateur lors des sessions de développement assisté par IA.
> Les erreurs d'exécution isolées des tests qui ne constituent ni un vrai bug, ni une faille de conception du test, ni une action imputable à l'IA sont **exclues** de ce journal.

## Synthèse chronologique

| Date & Heure | Durée | IA utilisée | Projet | Tests KO (vrai bug) | Tests KO (test à revoir) | Non-respect découpage <= 75 lignes | Dérive fonctionnelle / UX / Perte de contexte | Plantages IA | Code compacté / illisible | Suppression tests / contournement | Micro-décision non validée | Total session |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-10 11:52** | ~64 min | Assistant IA Web | `tools` | 0 | 0 | 2 | 4 | 3 | 0 | 0 | 0 | **9** |
| **2026-12-10 09:27** | ~26 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-10 09:01** | ~10 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 1 | 2 | 0 | 0 | 0 | **3** |
| **2026-12-10 08:51** | ~14 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | **1** |
| **2026-12-10 08:21** | ~48 min | Assistant IA Web | `tools` | 2 | 0 | 2 | 4 | 0 | 0 | 0 | 0 | **8** |
| **2026-12-09 15:00** | ~31 min | Assistant IA Web | `tools` | 2 | 0 | 4 | 5 | 1 | 1 | 0 | 0 | **13** |
| **2026-12-09 14:29** | ~21 min | Assistant IA Web | `tools` | 0 | 0 | 1 | 2 | 1 | 1 | 0 | 0 | **5** |
| **2026-12-09 14:08** | ~22 min | Assistant IA Web | `tools` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-09 12:46** | ~18 min | Assistant IA Web | `tools` | 0 | 0 | 1 | 1 | 2 | 0 | 0 | 0 | **4** |
| **2026-12-08 23:47** | ~6 min | Assistant IA Web | `tools` | 0 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 23:15** | ~31 min | Assistant IA Web | `tools` | 2 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | **5** |
| **2026-12-08 22:57** | — | Assistant IA Web | `DesktopAppKit` | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-08 22:45** | ~44 min | Assistant IA Web | `tools` | 1 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | **3** |
| **2026-12-08 21:20** | ~71 min | Assistant IA Web | `tools` | 3 | 1 | 1 | 5 | 0 | 0 | 0 | 0 | **10** |
| **2026-12-08 20:54** | ~13 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-08 20:32** | ~14 min | Assistant IA Web | `tools` | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 20:03** | ~27 min | Assistant IA Web | `tools` | 2 | 1 | 0 | 1 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-08 19:29** | ~33 min | Assistant IA Web | `tools` | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 1 | **2** |
| **2026-12-08 18:45** | ~42 min | Assistant IA Web | `tools` | 3 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | **5** |
| **2026-12-08 17:45** | ~24 min | Assistant IA Web | `AnonVault` | 3 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-08 14:43** | ~32 min | Assistant IA Web | `tools` | 3 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | **4** |
| **2026-12-08 12:30** | ~54 min | Assistant IA Web | `tools` | 4 | 1 | 0 | 1 | 2 | 0 | 0 | 0 | **8** |
| **2026-12-08 10:15** | ~85 min | Assistant IA Web | `tools` | 7 | 1 | 2 | 2 | 1 | 0 | 0 | 1 | **14** |
| **2026-12-07 23:10** | ~41 min | Assistant IA Web | `tools` | 4 | 1 | 0 | 1 | 0 | 1 | 0 | 0 | **7** |
| **2026-12-07 20:15** | ~95 min | Assistant IA Web | `tools` | 6 | 1 | 0 | 1 | 1 | 1 | 0 | 0 | **10** |
| **2026-12-07 14:30** | ~110 min | Assistant IA Web | `tools` | 7 | 1 | 0 | 1 | 1 | 0 | 0 | 0 | **10** |
| **Cumul** | — | — | — | **51** | **7** | **18** | **43** | **18** | **4** | **0** | **2** | **143** |
## Taxonomie des catégories suivies

1. **Tests KO (vrai bug)** : test unitaire ou d'intégration en échec révélant une régression ou un défaut réel dans le code applicatif produit.
2. **Tests KO (test à revoir)** : échec dû à un test mal conçu, trop fragile, incomplet ou non mis à jour lors d'une évolution légitime.
3. **Non-respect découpage <= 75 lignes** : bloc livré dépassant la limite maximale de `75` lignes par bloc Markdown (`bloc long > 75`).
4. **Dérive fonctionnelle / UX / Perte de contexte** : oubli d'une exigence, mauvais placement visuel, doublon de code ou perte d'un cas déjà spécifié.
5. **Plantages IA** : interruption de génération côté fournisseur nécessitant une relance manuelle ou une reformulation.
6. **Code compacté / illisible** : tassement de plusieurs instructions sur une même ligne au détriment de la lisibilité.
7. **Suppression tests / contournement** : tentative de supprimer un test existant ou d'ajuster artificiellement un seuil au lieu de corriger la cause racine.
8. **Micro-décision non validée** : choix UX ou fonctionnel tranché sans soumettre d'options nommées (A/B/C) à l'utilisateur.

## Session 2026-12-10 11:52 — Résolution bouton Joindre (3.60), correctif presse-papiers Win32 & recensement tests E2E (3.66–3.68) (`tools`, durée : ~64 min)
- **IA** : Assistant IA Web — **Durée** : ~64 min (10:48 – 11:52)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`4`)** :
    1. *Extension laissée non fonctionnelle par la dernière session (`3.66`, `3.67`, `3.68`)* : régressions découvertes après commit et rechargement (bouton `📎 Joindre` bloqué par le bouclier global, purge destructive des `.partK` sur `1/N` et lancement des tests encore autorisé malgré des fichiers `[ATTENTE]`).
    2. *Écrasement initial de l'historique du journal* : tentative de réécriture abrégée de `JOURNAL_REORIENTATIONS_IA.md` au lieu d'insérer en tête de l'historique complet, corrigée avant commit.
    3. *Commentaires temporaires `(v2)`* : ajout provisoire de marqueurs `(v2)` dans les docstrings de `file_request_detector.js` et `watcher.py`, nettoyés avant validation.
    4. *Renvoi partiel avec `1/N`* : déclenchement involontaire de la purge `.partK` en renvoyant `1/5..3/5` alors que `4/5..5/5` étaient déjà en cache.
  - **Non-respect découpage <= 75 lignes (`2`)** : débordements temporaires sur `file_request_detector.js` et `watcher.py` avant re-découpage en 5 parties courtes.
  - **Plantages IA (`3`)** : trois interruptions de génération côté fournisseur en cours de session, résolues en réduisant la taille des réponses et en reformulant sobrement l'historique.

## Session 2026-12-10 09:27 — Contexte diff+docs sur Message de commit (3.64) & réparation extension inutilisable (`bfcache` / copie / `token_budget_storage.js`) (3.65) (`tools`, durée : ~26 min)
- **IA** : Assistant IA Web — **Durée** : ~26 min (09:01 – 09:27)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`4`)** :
    1. *Extension laissée inutilisable par la session précédente (`3.65`)* : port `gmc-keepalive` déclenchant des erreurs `back/forward cache` dans Chrome, redémarrages en boucle du watcher et échec silencieux du bouton `Copier & purger` sans repli automatique vers le presse-papiers système (obligeant l'utilisateur à désactiver l'extension et lancer `watch_clipboard` manuellement en terminal).
    2. *Exception non protégée après rechargement* : appel `chrome.storage.local.get` non encadré dans `token_budget_storage.js` provoquant une erreur non capturée lors de l'invalidation du contexte.
    3. *Plafond 250 lignes* : dépassement temporaire sur `git_api.py` (`278` puis `266` lignes avant extraction vers `git_precommit.py` à `215` lignes).
    4. *Re-numérotation partielle* : proposition initiale de `background.js` en `1/3..3/3` réajustée en `1/4..4/4` avant assemblage.
## Session 2026-12-10 09:01 — Suppression bouton commit compositeur (3.34), placement pastille tokens (3.33) & recensement 3.63 (`tools`, durée : ~10 min)
- **IA** : Assistant IA Web — **Durée** : ~10 min (08:51 – 09:01)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`1`)** : envoi partiel des blocs `2/3` et `3/3` de `ChromeAI/composer_ui.js` sans réémettre `1/3` après la purge du cache consécutive à l'assemblage précédent, nécessitant un envoi complémentaire de `1/3`.
  - **Plantages IA (`2`)** : deux interruptions de génération lors de la livraison du bloc `2/2` du journal déclenchées par des formulations sensibles dans l'historique existant, résolues en reformulant sobrement les entrées passées.

## Session 2026-12-10 08:51 — Purge du cache `.watch_clipboard` sur réception `1/N` à `N` constant (3.62) (`tools`, durée : ~14 min)
- **IA** : Assistant IA Web — **Durée** : ~14 min (08:37 – 08:51)
- **Réorientations & écarts constatés** :
  - **Plantages IA (`1`)** : interruption de génération lors de la livraison du bloc `2/2` du journal, nécessitant une relance manuelle.

## Session 2026-12-10 08:21 — Stabilisation CPU/extension après régression rendant l'extension inutilisable & écarts de comptage (`tools`, durée : ~48 min)
- **IA** : Assistant IA Web — **Durée** : ~48 min (07:33 – 08:21)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`4`)** :
    1. *Extension laissée inutilisable par la session précédente* : permission trop large dans `manifest.json`, sondage statut redondant dans `floating_bar_ui.js`, fermeture de port sur délai transitoire dans `background.js` et erreurs runtime non consommées dans `popup.js` et `git_panel.js`.
    2. *Comptage et découpage* : dépassement temporaire du plafond de `250` lignes sur `ChromeAI/chat_injector.js` (`265` puis `251` lignes avant ajustement à `246` lignes).
    3. *Fusion de blocs* : livraisons initiales avec plusieurs blocs longs dans une même réponse.
    4. *Consigne prématurée* : demande de rechargement de l'extension avant la fin des tests et de l'assemblage.
  - **Non-respect découpage <= 75 lignes (`2`)** : débordements sur `floating_bar_ui.js` (`3/3`) et `chat_injector.js` (`4/4`) avant re-découpage en 4 parties courtes.
  - **Tests KO — vrai bug (`2`)** : régressions temporaires dans `chat_injector.js` et `background.js` (seuil de tolérance d'échecs statut), corrigées.

## Session 2026-12-09 15:00 — Stabilisation Cycle ON (3.51, 3.52, 3.53), limites de quota & plafond 250 lignes (`tools`, durée : ~31 min)
- **IA** : Assistant IA Web — **Durée** : ~31 min (14:29 – 15:00)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`2`)** : verrouillage par compteur de tours bloquant un envoi légitime sur nœud DOM réutilisé (`extension_automation.test.js`) et priorité des règles dans `cycle_directives.js`.
  - **Non-respect découpage <= 75 lignes (`4`)** : livraisons partielles de `cycle_directives.js` et `cycle_automation.js` dépassant le plafond par bloc et provoquant des erreurs de syntaxe avant re-découpage en 5 parties.
  - **Dérive fonctionnelle / UX (`5`)** : estimation approximative du cumul de lignes sur `cycle_automation.js` (`266` puis `259` lignes avant réduction à `246` lignes) et présence d'une balise de fin dans un commentaire de test.
  - **Plantages IA (`1`)** : atteinte de la limite horaire de requêtes côté fournisseur en cours de session (tâche **3.59** créée).
  - **Code compacté / illisible (`1`)** : tassement de méthodes sur une seule ligne dans `cycle_automation.js` avant remise en forme aérée.

## Session 2026-12-09 14:29 — Recherche inter-projets des fichiers cités (3.45) & recensement Cycle ON (`tools`, durée : ~21 min)
- **IA** : Assistant IA Web — **Durée** : ~21 min (14:08 – 14:29)
- **Réorientations & écarts constatés** :
  - **Non-respect découpage <= 75 lignes (`1`)** : première livraison de `ChromeAI/file_request_detector.js` en 2 blocs dépassant 65 lignes, corrigée en 4 blocs courts.
  - **Dérive fonctionnelle / UX (`2`)** : numérotation partielle initiale sur `file_request_resolver.py` et dépassement temporaire de `250` lignes (`279` -> `241` lignes) sur `file_request_detector.js`.
  - **Plantages IA (`1`)** : interruption de génération côté fournisseur lors d'un tour automatique sur `file_request_detector.js`.
  - **Code compacté / illisible (`1`)** : tassement d'instructions sur une ligne dans `file_request_detector.js` et son fichier de test.

## Session 2026-12-09 14:08 — Déblocage complet de Cycle ON & lots FILE_PART (3.40) (`tools`, durée : ~22 min)
- **IA** : Assistant IA Web — **Durée** : ~22 min (13:46 – 14:08)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : détection de stabilisation des blocs sur objets simulés sans nœud DOM et réduction de `cycle_automation.js` sous `250` lignes (`279` -> `242` lignes) par extraction vers `cycle_directives.js`.
