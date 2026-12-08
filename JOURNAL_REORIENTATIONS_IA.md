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
| **2026-12-08 15:58** | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 0 | 3 | 1 | 0 | 0 | **5** |
| **2026-12-08 16:21** | Google AI Mode (Gemini) | `tools` | 3 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | **5** |
| **Cumul** | — | — | **38** | **4** | **4** | **16** | **6** | **2** | **0** | **1** | **71** |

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

### Session 2026-12-08 16:21 — Rattachement barre SPA, anti-brouillon fantôme & seuil export 180k (`3.37`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 5 occurrences** (`Format / Taille` : 3 | `Tests KO (test à revoir)` : 2)

1. **[Format / Taille] 1 bloc de découpage trop long provoquant un bloc rouge et 2 dépassements temporaires du plafond de 250 lignes**
   - *Contexte* : un fragment de code source a dépassé le plafond de 65 lignes lors du premier envoi, et deux modules JS ont brièvement atteint 251 et 258 lignes avant extraction d'un utilitaire vers un module compagnon.
2. **[Tests KO (test à revoir)] 2 ajustements des données de test et du chargement de module dans le sandbox VM**
   - *Contexte* : calibrage des volumes simulés après relèvement du seuil Google AI à 180k tokens et ajout d'un module dépendant dans la liste de chargement du test unitaire.

### Session 2026-12-08 15:58 — Découpage multi-lots exports volumineux, blocage envoi sans pièce jointe & barre `📎 Joindre` (`3.37`)

* **Assistant IA** : Google AI Mode (modèle Gemini — version exacte non exposée dans le contexte système, interface web Google Search)
* **Total de la session : 5 occurrences** (`Contexte / Oubli` : 3 | `Faux positif UX` : 1 | `Tests KO (vrai bug)` : 1)

1. **[Contexte / Oubli] 3 demandes répétées d'exports complets volumineux et 1 lot source omis après intercalage de pièce jointe**
   - *Contexte* : demande d'un export complet de l'extension alors qu'un export code venait d'être reçu, puis omission initiale d'un lot de réinjection suite à l'insertion d'un message de l'utilisateur entre deux tours.
2. **[Faux positif UX] 1 envoi automatique de prompt d'export sans vérification effective de la pièce jointe rejetée par le compositeur**
   - *Contexte* : soumission forcée à expiration du délai d'attente lorsqu'une archive dépassait la taille acceptée par l'interface web, résolu par le blocage d'envoi sans vignette et le découpage en lots ≤ 85k tokens.
3. **[Tests KO (vrai bug)] 1 échec unitaire dû à l'omission du lot de réinjection dans la copie presse-papiers**
   - *Contexte* : un test vérifiant la liste des scripts réinjectés a échoué tant que le lot de mise à jour correspondant n'avait pas encore été copié sur disque.
