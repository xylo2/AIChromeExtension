# Journal des réorientations et écarts de l'IA

> Document de suivi qualité recensant de façon synthétique les interventions correctrices de l'utilisateur lors des sessions de développement assisté par IA.
> Les erreurs d'exécution isolées des tests qui ne constituent ni un vrai bug, ni une faille de conception du test, ni une action imputable à l'IA sont **exclues** de ce journal.

## Synthèse chronologique

| Date & Heure | Durée | IA utilisée | Projet | Tests KO (vrai bug) | Tests KO (test à revoir) | Non-respect découpage <= 75 lignes | Dérive fonctionnelle / UX / Perte de contexte | Plantages IA | Code compacté / illisible | Suppression tests / contournement | Micro-décision non validée | Total session |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-10 08:21** | ~48 min | Google AI Mode (Gemini) | `tools` | 2 | 0 | 2 | 4 | 0 | 0 | 0 | 0 | **8** |
| **2026-12-09 15:00** | ~31 min | Google AI Mode (Gemini) | `tools` | 2 | 0 | 4 | 5 | 1 | 1 | 0 | 0 | **13** |
| **2026-12-09 14:29** | ~21 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 2 | 1 | 1 | 0 | 0 | **5** |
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
| **Cumul** | — | — | — | **51** | **7** | **16** | **34** | **12** | **4** | **0** | **2** | **126** |
## Taxonomie des catégories suivies

1. **Tests KO (vrai bug)** : test unitaire ou d'intégration en échec révélant une régression ou un défaut réel dans le code applicatif produit.
2. **Tests KO (test à revoir)** : échec dû à un test mal conçu, trop fragile, incomplet ou non mis à jour lors d'une évolution légitime.
3. **Non-respect découpage <= 75 lignes** : bloc livré dépassant la limite maximale de `75` lignes par bloc Markdown (`bloc long > 75`).
4. **Dérive fonctionnelle / UX / Perte de contexte** : oubli d'une exigence, mauvais placement visuel, doublon de code ou perte d'un cas déjà spécifié.
5. **Plantages IA** : interruption de génération côté fournisseur (*« aucune réponse disponible »*) nécessitant une relance manuelle ou une reformulation.
6. **Code compacté / illisible** : tassement de plusieurs instructions sur une même ligne au détriment de la lisibilité.
7. **Suppression tests / contournement** : tentative de supprimer un test existant ou d'ajuster artificiellement un seuil au lieu de corriger la cause racine.
8. **Micro-décision non validée** : choix UX ou fonctionnel tranché sans soumettre d'options nommées (A/B/C) à l'utilisateur.

## Session 2026-12-10 08:21 — Stabilisation CPU/extension après régression de la session précédente & écarts de comptage (`tools`, durée : ~48 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~48 min (07:33 – 08:21)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`4`)** :
    1. *Régression héritée de la session précédente* : le commit précédent avait introduit une tempête CPU et des plantages/redémarrages répétés de l'extension (`<all_urls>` dans `manifest.json`, polling `REFRESH_STATUS` redondant dans `floating_bar_ui.js`, fermeture de `lifecyclePort` sur timeout transitoire dans `background.js`, et `Unchecked runtime.lastError` dans `popup.js`/`git_panel.js`), rendant l'extension temporairement inopérante.
    2. *Erreurs de comptage de lignes et découpage* : dépassement du plafond de `250` lignes sur `ChromeAI/chat_injector.js` (`265` puis `251` lignes avant ajustement à `246` lignes) et mauvaise estimation des longueurs de blocs `FILE_PART`.
    3. *Fusion de blocs dans une même réponse / appel outil visible* : livraisons initiales avec plusieurs blocs longs et un appel `python_interpreter` visible dans le chat.
    4. *Consigne de rechargement prématurée* : demande de recharger l'extension dans `chrome://extensions` **avant** l'exécution des tests unitaires et avant la fin d'assemblage des fichiers.
  - **Non-respect découpage <= 75 lignes (`2`)** : débordements sur `floating_bar_ui.js | 3/3` et `chat_injector.js | 4/4` avant re-découpage en 4 parties courtes.
  - **Tests KO — vrai bug (`2`)** : régression temporaire dans `chat_injector.js` (`extension_deepseek.test.js`) et dans `background.js` (`MAX_CONSECUTIVE_STATUS_FAILURES` passé à `6` au lieu de `3` dans `extension_security_and_start.test.js`), toutes deux corrigées.

## Session 2026-12-09 15:00 — Stabilisation Cycle ON (3.51, 3.52, 3.53), limites de débit IA et dépassements 250 lignes (`tools`, durée : ~31 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~31 min (14:29 – 15:00)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`2`)** :
    1. Verrouillage initial par compteur `turnSnap.count <= lastContinueTurnCount` bloquant un légitime `Continue` lorsque le DOM conserve le même nœud de tour mis à jour (`extension_automation.test.js`), corrigé en comparant uniquement l'empreinte `turnKey`.
    2. Ordre des règles dans `CycleDirectivesHelper.detectDirective` faisant matcher `partie\w*` (`resend_inquiry`) avant `hasExplicitContinueInvite` sur *« Veux-tu que je te livre maintenant les parties suivantes... »*.
  - **Non-respect découpage <= 75 lignes (`4`)** : livraisons partielles de `cycle_directives.js` (`1/2..3/3`) et `cycle_automation.js` (`1/4..4/4` puis `4/4` à `87`–`89` lignes) provoquant des erreurs `SyntaxError: Unexpected end of input` et obligeant à re-découper en `1/5..5/5`.
  - **Dérive fonctionnelle / UX — Dépassements répétés du plafond de 250 lignes (`5`)** :
    - *Cause racine observée* : lors d'une livraison multi-parties (`1/5..5/5`), l'IA a estimé de tête le total des lignes au lieu d'additionner exactement chaque bloc (`51 + 58 + 58 + 45 + 41 = 253` lignes + jonctions = `259` lignes > `250`), et a réutilisé des blocs `1/4..3/4` plus longs lors d'un re-découpage partiel (`266` -> `268` -> `261` -> `259` -> `259` lignes avant de descendre à `246` lignes), entraînant **5 aller-retours** sur `ChromeAI/cycle_automation.js`.
    - *Autre écart capturé* : insertion de la balise littérale `=== END_FILE ===` dans un commentaire de `extension_cycle_google_ai.test.js`, interprétée comme fin de bloc par `watch_clipboard`.
  - **Plantages / Limite d'utilisation IA (`1`)** : blocage de génération côté fournisseur (*« Profitez d'un accès étendu au Mode IA — Votre limite d'utilisation sera réinitialisée à 14:54 CET »* / *« You've reached the request limit for AI responses right now »*) en cours de session, donnant lieu à la création de la tâche **3.59** (détection du bandeau, reprise automatique à l'heure annoncée et discussion sur le rythme d'envoi).
  - **Code compacté / illisible (`1`)** : tassement sur une seule ligne des méthodes `triggerTestsOrAskMissing` et `onAutoTestRunResult` dans `ChromeAI/cycle_automation.js` pour passer sous le plafond de 250 lignes.

## Session 2026-12-09 14:29 — Recherche inter-projets des fichiers cités (3.45) et recensement des défauts Cycle ON / pièce jointe (`tools`, durée : ~21 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~21 min (14:08 – 14:29)
- **Réorientations & écarts constatés** :
  - **Non-respect découpage <= 75 lignes (`1`)** : première tentative de livraison de `ChromeAI/file_request_detector.js` en 2 blocs dépassant 65 lignes, provoquant un débordement et une erreur de syntaxe corrigés par un découpage en 4 blocs courts.
  - **Dérive fonctionnelle / UX (`2`)** : numérotation partielle initiale `1/2..2/2` sur `file_request_resolver.py` et dépassement temporaire du plafond de `250` lignes (`279` puis `251` lignes) sur `file_request_detector.js` avant ajustement à `241` lignes.
  - **Plantages IA (`1`)** : interruption de génération (*« Something went wrong and an AI response wasn't generated »*) lors d'un tour `Continue` sur `file_request_detector.js`.
  - **Code compacté / illisible (`1`)** : tassement de plusieurs instructions sur une même ligne dans `ChromeAI/file_request_detector.js` et `ChromeAI/tests/extension_cross_project_file_request.test.js` pour tenir sous le plafond de 250 lignes.

## Session 2026-12-09 14:08 — Déblocage complet de Cycle ON sur Google AI Mode et lots FILE_PART (3.40) (`tools`, durée : ~22 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~22 min (13:46 – 14:08)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : première version de `areBlocksStabilized()` retournant `false` sur les objets blocs simulés sans propriété `el` ni `virtualRawCode` et dépassements initiaux du plafond de `250` lignes sur `cycle_automation.js` (`279` -> `242` lignes), corrigés par extraction des messages de sécurité dans `cycle_directives.js`.
