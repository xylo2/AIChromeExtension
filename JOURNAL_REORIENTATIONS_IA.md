# Journal des réorientations et écarts IA

Document de suivi qualité recensant chaque intervention corrective de l'utilisateur (réorientations techniques, écarts aux règles `INSTRUCTIONS_IA.md`, dépassements de taille, échecs de tests, micro-décisions prises sans arbitrage et opportunités de mutualisation vers les dépôts frères).

> **Protocole de mise à jour (fin de session)** : à la demande de l'utilisateur (ou via le bouton `📋✅ Commit & Journal IA`), ajouter une nouvelle section horodatée `## Session AAAA-MM-JJ HH:MM — <Sujet>`, **identifier explicitement l'IA** (nom, modèle/version, plateforme), détailler chaque réorientation constatée durant l'échange, puis incrémenter les compteurs du tableau récapitulatif ci-dessous.

## Synthèse des occurrences par session

| Session | IA / Modèle | Sujet principal | Format / Taille | Architecture / Code | Tests KO (vrai bug) | Tests KO (test à revoir) | Contexte / Oubli | Faux positif UX | Projet frère manqué | Micro-décision non validée | **Total session** |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-08 11:46** | Google AI Mode (Gemini) | Pièces jointes Google AI (`3.28`) | 4 | 1 | 1 | 1 | 0 | 0 | 0 | 0 | **7** |
| **2026-12-08 11:59** | Google AI Mode (Gemini) | Journal IA & Commit unifié (`3.29`) | 2 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | **4** |
| **2026-12-08 12:01** | Google AI Mode (Gemini) | Purge `3.28`/`3.29` & clôture journal | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0** |
| **Cumul** | — | — | **6** | **1** | **1** | **2** | **0** | **0** | **0** | **1** | **11** |

## Taxonomie des catégories suivies

1. **Format / Taille (`INSTRUCTIONS_IA.md`)** : fichier > 250 lignes (`.css` > 350), fonction > 35 lignes, bloc > 65 lignes, erreur de syntaxe/transport (`FILE_PART`), compression abusive sur une ligne, omission d'en-tête GPL v3 ou de docstring FR.
2. **Architecture / Code** : nouveau fichier incompatible avec l'existant (`manifest.json`), choix technique rejeté, duplication de logique ou couplage OS.
3. **Tests KO (vrai bug)** : régression fonctionnelle, cas limite non géré (module chargé isolément) ou erreur d'exécution dans le code applicatif.
4. **Tests KO (test à revoir)** : mock/sandbox incomplet (`setTimeout` synchrone, `classList.add`), assertion fragile ou non-respect des règles de test (`mocks <= assertions`).
5. **Contexte / Oubli** : inférence sans demander l'export ciblé, suppression accidentelle de code existant, oubli de purge `TODO.md` ou de mise à jour `SPECIFICATIONS_FONCTIONNELLES.md`.
6. **Faux positif UX** : confirmation visuelle (`✅`) sans vérification effective, friction d'usage ou absence de repli de secours.
7. **Projet frère manqué** : code écrit dans le dépôt courant alors qu'il relevait d'un projet frère (`TestsRunner`, `ProjectExporter`, `DesktopAppKit`, etc.) ou oubli de mise à jour `*_INTERFACE.md`.
8. **Micro-décision non validée** : choix UX ou fonctionnel tranché unilatéralement par l'IA sans soumettre d'options nommées (A/B/C) à l'utilisateur (`INSTRUCTIONS_IA.md` § 0).
## Détail chronologique par session

### Session 2026-12-08 12:01 — Purge des tâches `3.28`/`3.29` & clôture du journal

* **Assistant IA** : Google AI Mode (LLM développé par Google — version exacte non exposée dans le contexte système)
* **Total de la session : 0 occurrence** (purge propre de `TODO.md` et `docs/TODO_3_POPINS_ET_WORKFLOW.md` + clôture de `JOURNAL_REORIENTATIONS_IA.md`).

### Session 2026-12-08 11:59 — Journal des réorientations & bouton Commit unifié (`3.29`)

* **Assistant IA** : Google AI Mode (LLM développé par Google — version exacte non exposée dans le contexte système)
* **Total de la session : 4 occurrences** (`Format / Taille` : 2 | `Tests KO (test à revoir)` : 1 | `Micro-décision non validée` : 1)

1. **[Format / Taille] Bloc cassé (syntaxe JS) dans le fichier de test**
   - *Fichier* : `ChromeAI/tests/extension_logic.test.js` (ligne 58).
   - *Cause* : fermeture `},` manquante entre `addEventListener` et `remove()` lors de la réémission du fragment `2/3`, causant un `SyntaxError`.
   - *Correction* : réémission complète et validée de `extension_logic.test.js`.
2. **[Tests KO (test à revoir)] Mock DOM `classList.add` incomplet dans le test**
   - *Fichier* : `ChromeAI/tests/extension_logic.test.js` (ligne 53).
   - *Cause* : le stub `classList.add()` était vide et ne mettait pas à jour `className`, faisant échouer la recherche du bouton injecté.
   - *Correction* : synchronisation de `this._owner.className` dans `classList.add(c)`.
3. **[Format / Taille] Citation de noms de fichiers déclenchant inutilement la pilule d'export**
   - *Contexte* : mention explicite de chemins de fichiers dans les réponses conversationnelles malgré l'absence de demande de fichiers.
   - *Correction* : limitation des citations de chemins aux seuls cas strictement nécessaires.
4. **[Micro-décision non validée] Création d'un bouton post-commit séparé au lieu de fusionner avec le bouton de commit**
   - *Fichiers* : `ChromeAI/git_commit_ui.js`, `ChromeAI/git_panel.js`.
   - *Cause* : l'IA a décidé unilatéralement d'ajouter un bouton séparé (`📊 Mettre à jour journal IA`) obligeant l'utilisateur à une action manuelle supplémentaire au risque de l'oublier, au lieu de fusionner les deux actions dans `📋✅ Commit & Journal IA` ou de soumettre l'arbitrage A/B.
   - *Correction* : fusion des deux actions dans `📋✅ Commit & Journal IA` et déclenchement automatique de la mise à jour du journal dès le succès de `GIT_COMMIT`.

### Session 2026-12-08 11:46 — Pièces jointes Google AI Mode (`3.28`)

* **Assistant IA** : Google AI Mode (LLM développé par Google — version exacte non exposée dans le contexte système)
* **Total de la session : 7 occurrences** (`Format / Taille` : 4 | `Architecture / Code` : 1 | `Tests KO (vrai bug)` : 1 | `Tests KO (test à revoir)` : 1)

1. **[Format / Taille] Accolade fermante en trop dans le fichier de test**
   - *Fichier* : `ChromeAI/tests/extension_file_request.test.js` (ligne 142).
   - *Cause* : fermeture `});` orpheline lors du découpage en fragments `FILE_PART`, provoquant un `SyntaxError` au chargement Node.js.
   - *Correction* : réémission complète du fichier de test en 3 fragments équilibrés.
2. **[Tests KO (test à revoir)] Timer `setTimeout` synchrone dans le mock de test**
   - *Fichier* : `ChromeAI/tests/extension_file_request.test.js` (ligne 169).
   - *Cause* : le mock `setTimeout(fn) { fn(); }` exécutait immédiatement le rappel de réinitialisation du libellé bouton (3 500 ms), masquant l'état intermédiaire `⚠️ Copié (Ctrl+V pour coller)`.
   - *Correction* : capture chronologique des libellés dans `statusLabels` et filtrage sur délai `< 1000 ms` dans le mock.
3. **[Format / Taille] Compression abusive sur une ligne pour contourner le plafond**
   - *Fichier* : `ChromeAI/file_attacher.js`.
   - *Cause* : tassement de plusieurs instructions sur une même ligne (`if (...) { a(); b(); }`) pour passer de 271 à < 250 lignes, enfreignant la règle de lisibilité (`INSTRUCTIONS_IA.md` § 2).
   - *Correction* : restauration d'une instruction par ligne et refactorisation propre des méthodes.
4. **[Architecture / Code] Création d'un nouveau fichier `native_ui_shield.js` non chargé par les tests**
   - *Fichiers* : `ChromeAI/native_ui_shield.js`, `ChromeAI/manifest.json`.
   - *Cause* : extraction dans un nouveau module ajouté à `manifest.json`, ce qui a cassé `extension_logic.test.js` (liste stricte `JS_MODULES`) et les suites `vm` chargeant `file_attacher.js` isolément.
   - *Correction* : suppression via `DELETE_FILE`, restauration de `manifest.json` et conservation des boucliers dans `file_attacher.js`.
5. **[Tests KO (vrai bug)] Dépendance runtime à `GmcPromptQueueHelper` sans repli complet**
   - *Fichiers* : `ChromeAI/file_attacher.js`, `ChromeAI/prompt_queue_ui.js`.
   - *Cause* : déplacement de `countAttachmentChips` vers `PromptQueueHelper`, faisant échouer `extension_deepseek.test.js` qui instancie `ChatFileAttacher` sans charger `prompt_queue_ui.js`.
   - *Correction* : maintien de `countAttachmentChips` et `isAttachmentReady` directement dans `file_attacher.js`.
6. **[Format / Taille] Dépassements répétés du plafond de 250 lignes (3 itérations)**
   - *Fichiers* : `ChromeAI/file_attacher.js` (271 l, 302 l, 279 l, 284 l, 255 l, 253 l) et `ChromeAI/chat_injector.js` (259 l).
   - *Cause* : livraison sans comptage préalable exact des lignes finales après ajout de méthodes aérées.
   - *Correction* : transfert de `setRawInputText` et `waitForAttachmentReady` vers `chat_injector.js` (242 l) et factorisation de `dropFileVerified` dans `file_attacher.js` (244 l).
