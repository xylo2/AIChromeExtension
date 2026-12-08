# Journal des réorientations et écarts IA

Document de suivi qualité recensant de façon synthétique les interventions correctives de l'utilisateur et les écarts aux règles `INSTRUCTIONS_IA.md` par session.

> **Protocole de mise à jour (validation Git)** : après validation du `git diff` code, ajouter une section horodatée `## Session AAAA-MM-JJ HH:MM — <Sujet>`, **identifier explicitement l'IA** (nom, modèle/version, plateforme), résumer brièvement les écarts sans nommer les fichiers ni détailler le code, puis incrémenter le tableau récapitulatif.

## Synthèse des occurrences par session

| Session | IA / Modèle | Sujet principal | Format / Taille | Architecture / Code | Tests KO (vrai bug) | Tests KO (test à revoir) | Contexte / Oubli | Faux positif UX | Projet frère manqué | Micro-décision non validée | **Total session** |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-08 12:13** | Google AI Mode (Gemini) | Pièces jointes, journal IA & agnostisme racine CI (`3.16`, `3.28`, `3.29`) | 13 | 1 | 2 | 2 | 0 | 0 | 0 | 1 | **19** |
| **2026-12-08 13:49** | Google AI Mode (Gemini) | Synthèse journal, workflow Git Docs/URLs (`3.31`) & suppression fallbacks `.md` | 4 | 2 | 0 | 4 | 1 | 1 | 0 | 0 | **12** |
| **2026-12-08 14:11** | Google AI Mode (Gemini) | Résilience `/status` lors de l'export & dépôt fiable du diff sans menu `+` (`3.32`) | 5 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **6** |
| **Cumul** | — | — | **22** | **3** | **2** | **7** | **1** | **1** | **0** | **1** | **37** |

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
