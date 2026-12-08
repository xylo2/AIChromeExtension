# Journal des réorientations et écarts IA

Document de suivi qualité recensant de façon synthétique les interventions correctives de l'utilisateur et les écarts aux règles `INSTRUCTIONS_IA.md` par session.

> **Protocole de mise à jour (validation Git)** : après validation du `git diff` code, mettre à jour `tools/JOURNAL_REORIENTATIONS_IA.md` en ajoutant une section horodatée `## Session AAAA-MM-JJ HH:MM — <Sujet>`, **identifier explicitement l'IA** (nom, modèle/version, plateforme), résumer brièvement les écarts sans nommer les fichiers ni détailler le code, puis incrémenter le tableau récapitulatif en précisant le **Projet** concerné.

## Synthèse des occurrences par session

| Session | IA / Modèle | Projet | Format / Taille | Architecture / Code | Tests KO (vrai bug) | Tests KO (test à revoir) | Contexte / Oubli | Faux positif UX | Projet frère manqué | Micro-décision non validée | **Total session** |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-08 12:13** | Google AI Mode (Gemini) | `tools` | 13 | 1 | 2 | 2 | 0 | 0 | 0 | 1 | **19** |
| **2026-12-08 13:49** | Google AI Mode (Gemini) | `tools` | 4 | 2 | 0 | 4 | 1 | 1 | 0 | 0 | **12** |
| **2026-12-08 14:11** | Google AI Mode (Gemini) | `tools` | 5 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **6** |
| **2026-12-08 14:19** | Google AI Mode (Gemini) | `tools` | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 14:45** | Google AI Mode (Gemini) | `tools` | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 15:00** | Google AI Mode (Gemini) | `AnonVault` | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **6** |
| **2026-12-08 15:11** | Google AI Mode (Gemini) | `tools` | 0 | 1 | 1 | 1 | 0 | 0 | 0 | 0 | **3** |
| **2026-12-08 15:23** | Google AI Mode (Gemini) | `tools` | 0 | 0 | 0 | 3 | 1 | 0 | 0 | 0 | **4** |
| **2026-12-08 15:36** | Google AI Mode (Gemini) | `tools` | 4 | 0 | 0 | 2 | 1 | 0 | 0 | 0 | **7** |
| **Cumul** | — | — | **35** | **4** | **3** | **14** | **3** | **1** | **0** | **1** | **61** |

## Taxonomie des catégories suivies

1. **Format / Taille** : fichier > 250 lignes (`.css` > 350), fonction > 35 lignes, bloc > 65 lignes, erreur de transport (`FILE_PART`), réponse vide/coupée, compression sur une ligne, omission d'en-tête GPL v3 ou de docstring FR.
2. **Architecture / Code** : choix technique incompatible avec l'existant, duplication de logique ou couplage OS.
3. **Tests KO (vrai bug)** : régression fonctionnelle ou cas limite non géré dans le code applicatif.
4. **Tests KO (test à revoir)** : mock/sandbox incomplet, assertion fragile ou non-respect de `mocks <= assertions`.
5. **Contexte / Oubli** : inférence sans demander l'export ciblé, suppression accidentelle de code existant ou oubli de mise à jour documentaire après validation.
6. **Faux positif UX** : confirmation visuelle sans vérification effective ou friction d'usage.
7. **Projet frère manqué** : code écrit dans le dépôt courant alors qu'il relevait d'un projet frère ou oubli de contrat `*_INTERFACE.md`.
8. **Micro-décision non validée** : choix UX ou fonctionnel tranché sans soumettre d'options nommées (A/B/C) à l'utilisateur.

## Détail chronologique par session

### Session 2026-12-08 15:36 — Fiabilisation premier prompt d'export, exclusion blocs livrés & consigne audit tests

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 7 occurrences** (`Format / Taille` : 4 | `Tests KO (test à revoir)` : 2 | `Contexte / Oubli` : 1)

1. **[Format / Taille] 2 dépassements du plafond de bloc (65l) et 2 dépassements légers du plafond fichier (251l / 255l)**
   - *Contexte* : deux fragments de code source ont dépassé 65 lignes lors du premier découpage et deux modules JS ont brièvement atteint 251 et 255 lignes avant allègement sous 245 lignes.
2. **[Tests KO (test à revoir)] 2 échecs de compatibilité sandbox DOM/événements dans les tests JS**
   - *Contexte* : absence initiale d'un constructeur d'événement dans le contexte VM et appel à une méthode DOM non simulée dans un mock minimal.
3. **[Contexte / Oubli] 1 tentative de modification avant export ciblé d'un module de détection**
   - *Contexte* : demande d'export du fichier cible effectuée avant écriture afin de respecter le protocole de relecture intégrale.
### Session 2026-12-08 15:23 — Barre compacte des fichiers cités & suppression à l'envoi (`3.30`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 4 occurrences** (`Tests KO (test à revoir)` : 3 | `Contexte / Oubli` : 1)

1. **[Contexte / Oubli] 1 mauvaise interprétation initiale de la première pièce jointe expirée**
   - *Contexte* : reprise erronée d'un contexte de projet frère à l'ouverture de conversation avant réinitialisation explicite sur le projet courant.
2. **[Tests KO (test à revoir)] 3 ajustements successifs du mock DOM dans le nouveau test unitaire JS**
   - *Contexte* : simulation incomplète des sélecteurs de bulle de tour et des balises de code en ligne dans le sandbox Node avant passage intégral des tests au vert.
### Session 2026-12-08 15:11 — Résolution multi-projet & détection des fichiers cités (`3.35`, `3.36`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 3 occurrences** (`Architecture / Code` : 1 | `Tests KO (vrai bug)` : 1 | `Tests KO (test à revoir)` : 1)

1. **[Architecture / Code] 1 écouteur DOM ajouté sans chaînage optionnel dans les sandboxes minimaux**
   - *Contexte* : ajout d'écouteurs globaux de nettoyage à l'envoi ayant cassé trois tests existants dont le mock `document` n'exposait pas `addEventListener`, corrigé via chaînage optionnel.
2. **[Tests KO (vrai bug)] 1 mot-clé `new` omis lors de l'instanciation d'une classe ES6**
   - *Contexte* : omission de `new` sur un constructeur de classe lors d'une mise à jour du point d'entrée JS, détectée immédiatement par les tests unitaires.
3. **[Tests KO (test à revoir)] 1 comparaison de tableau cross-realm VM dans le nouveau test JS**
   - *Contexte* : comparaison stricte de référence de prototype entre le contexte VM et Node hôte corrigée via `Array.from`.
### Session 2026-12-08 15:00 — Réactivité UI, tâches asynchrones & cache d'audit (`AnonVault`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 6 occurrences** (`Format / Taille` : 6)

1. **[Format / Taille] 2 réponses bloquées par blocs > 65 lignes, 2 interruptions silencieuses et 2 découpages `FILE_PART` réajustés**
   - *Contexte* : deux envois initiaux ont dépassé le plafond de 65 lignes par bloc avant découpage strict, deux réponses se sont interrompues en cours de flux, et deux fichiers découpés ont nécessité un réalignement complet des numéros de fragments avant validation intégrale des tests.

### Session 2026-12-08 14:45 — Stabilisation watcher & arrêt automatique (`3.35`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 2 occurrences** (`Format / Taille` : 1 | `Tests KO (test à revoir)` : 1)

1. **[Format / Taille] 1 dépassement temporaire du plafond de 250 lignes (265l)**
   - *Contexte* : estimation manuelle erronée du nombre de lignes avant extraction vers un module compagnon.
2. **[Tests KO (test à revoir)] 1 mock `chrome.runtime.id` incomplet dans le nouveau test JS**
   - *Contexte* : déclenchement automatique de `start()` lors du chargement VM avant retrait de `chrome.runtime.id` dans le sandbox.
### Session 2026-12-08 14:19 — Ajout tâche `3.35` & allègement ciblé de `INSTRUCTIONS_IA.md`

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 2 occurrences** (`Format / Taille` : 2)

1. **[Format / Taille] 2 réponses vides consécutives lors de la génération du message de commit**
   - *Contexte* : deux interruptions silencieuses avant production effective du bloc de commit final.
### Session 2026-12-08 14:11 — Résilience `/status` lors de l'export & dépôt fiable du diff sans menu `+` (`3.32`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 6 occurrences** (`Format / Taille` : 5 | `Tests KO (test à revoir)` : 1)

1. **[Format / Taille] 2 dépassements temporaires de plafond (250l / 35l) et 3 débordements de blocs**
   - *Contexte* : deux fichiers de l'extension ont brièvement dépassé le plafond de lignes ou de taille de fonction avant extraction, et trois blocs documentaires trop larges ont débordé à l'affichage avant découpage en lignes courtes.
2. **[Tests KO (test à revoir)] 1 appel asynchrone rompant le séquencement synchrone des tests Git**
   - *Contexte* : un `await` introduit dans le rappel de sélection Git a décalé l'ordre synchrone attendu par deux tests unitaires avant retour à une orchestration synchrone.

### Session 2026-12-08 13:49 — Synthèse journal, workflow Git Docs/URLs (`3.31`) & suppression fallbacks `.md`

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 12 occurrences** (`Format / Taille` : 4 | `Tests KO (test à revoir)` : 4 | `Architecture / Code` : 2 | `Contexte / Oubli` : 1 | `Faux positif UX` : 1)

1. **[Format / Taille] 3 dépassements du plafond de 250 lignes et 1 découpage `FILE_PART` désynchronisé**
   - *Contexte* : 3 fichiers sources ont dépassé temporairement 250 lignes avant factorisation et 1 en-tête de fragment mal numéroté a causé une erreur de syntaxe corrigée aussitôt.
2. **[Architecture / Code] 2 réajustements du flux Git et des templates `.md`**
   - *Contexte* : intégration silencieuse du nettoyage d'URLs directement dans la génération du diff (au lieu d'un bouton manuel) et suppression complète des textes de repli en dur au profit des fichiers `.md` avec alerte si absent.
3. **[Tests KO (test à revoir)] 4 ajustements de suites de tests existantes et sandboxes**
   - *Contexte* : alignement des tests unitaires existants sur le nouveau bouton Git, le nettoyage dans `/git-diff` et le chargement strict des templates `.md`.
4. **[Contexte / Oubli] 1 demande de fichiers de tests inexistants**
   - *Contexte* : noms de fichiers de tests devinés au lieu de vérifier leurs noms exacts dans le squelette.
5. **[Faux positif UX] 1 bouton guidé affiché à contretemps**
   - *Contexte* : bouton d'action intermédiaire resté visible sous un bloc de commit déjà généré avant correction.

### Session 2026-12-08 12:13 — Pièces jointes, journal IA & agnostisme racine CI (`3.16`, `3.28`, `3.29`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 19 occurrences** (`Format / Taille` : 13 | `Tests KO (vrai bug)` : 2 | `Tests KO (test à revoir)` : 2 | `Architecture / Code` : 1 | `Micro-décision non validée` : 1)

1. **[Format / Taille] Plantages silencieux et réponses coupées**
   - *Contexte* : 4 réponses vides consécutives après l'envoi de pièces jointes contenant des liens externes complets, 1 plantage lors de l'analyse d'un diff volumineux, 1 plantage lors de la mise à jour du journal, et plusieurs réponses tronquées par des blocs trop longs.
   - *Correction* : remplacement des adresses web explicites par des identifiants et découpage systématique en lots courts.
2. **[Format / Taille] Dépassements répétés du plafond de 250 lignes**
   - *Contexte* : 3 dépassements du plafond de 250 lignes sur des fichiers sources avant factorisation.
3. **[Tests KO (vrai bug)] 2 vrais bugs détectés lors des campagnes de tests**
   - *Contexte* : 2 anomalies fonctionnelles identifiées par les suites de tests puis corrigées dans le code applicatif.
4. **[Tests KO (test à revoir)] 2 ajustements de mocks/sandboxes dans les tests**
   - *Contexte* : simulation DOM/timers incomplète dans les tests unitaires.
5. **[Architecture / Code] 1 ajustement d'architecture de chargement de module**
   - *Contexte* : regroupement d'une aide dans un module déjà déclaré au lieu d'un fichier séparé.
6. **[Micro-décision non validée] 1 choix UX tranché sans arbitrage préalable**
   - *Contexte* : libellé et regroupement d'actions proposés directement avant validation de l'utilisateur.
