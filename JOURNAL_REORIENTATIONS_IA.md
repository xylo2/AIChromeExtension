# Journal des réorientations et écarts de l'IA

## 2026-12-30 16:07 (durée : 23 min)
- IA : Gemini | Web | Gemini 3
- Projet : ChromeAI-Assistant
- Échanges : 13 (8 tours perdus)
- Fragments de fichiers : 16 ok | 5 buggés | 1 cassés
- Tokens : ~135k estimés
- Tests : 9/19 -> 19/20
- Qualité de code : 2 -> 1 (0 sur fichiers touchés)
- Bugs : 4 détectés par l'IA | 4 détectés par les tests
- Accompli : Implémentation du reset mémoire lors des changements de discussion SPA et du plafond à 40 fils dans la jauge de tokens, refonte modulaire de la couverture V8 Node.js (84,6 % sur 19/19 tests unitaires verts) et activation du hook E2E Chromium autonome.
- RAF : Couvrir ~15 lignes supplémentaires pour atteindre 85,0 % de couverture, valider les 20/20 tests (unitaires + E2E Chromium), mettre à jour `docs/SPECIFICATIONS_FONCTIONNELLES.md` et purger `TODO.md`.
- Propositions d'améliorations techniques ou fonctionnelle : 2 de l'IA et 1 de l'utilisateur.
	- Par l'IA : Chargement modulaire par fichier TypeScript via `Module._compile` pour remapper nativement la couverture V8, et enrichissement du stub DOM en mémoire pour supporter les cartes et aperçus SVG.
	- Par l'humain : Déclenchement systématique du hook E2E Chromium autonome lors de l'exécution isolée de `ChromeAI-Assistant` via la clé de suite dédiée.
- Écarts :
  - [dérive / oubli de contexte] (x3) : non-respect protocole balisage `END_FILE`, travail sans export préalable, syntaxe non vérifiée
  - [contrôle à revoir] (x2) : hypothèse erronée sur blocage E2E par couverture, locator Playwright ambigu après changement de libellé
  - [défaut produit] (x1) : assemblée de fragments partiels décalée provoquant un oubli de signature


## 2026-12-30 16:03 (durée : 51 min)
- IA : Google AI Mode | Web | Gemini
- Projet : tools / ChromeAI-Assistant
- Échanges : 33 (14 tours perdus | 2 plantages IA)
- Fragments de fichiers : 38 ok | 19 buggés | 4 cassés
- Tokens : ~191k estimés (extension : 387.9k)
- Tests : 12/12 -> 7/19
- Qualité de code : 0 -> 1 (1 sur fichiers touchés)
- Bugs : 3 détectés par l'IA | 2 détectés par les tests
- Accompli : Affichage des boutons rapides et de la jauge débloqué sur l'accueil Google AI Mode (`udm=50`), autonomie de `ChromeAI-Assistant` et `watch_clipboard` configurée, collage `Ctrl+V` des pièces jointes ajouté, stub DOM autonome créé et 5 suites de tests ajoutées (dont E2E `udm=50`).
- RAF : Restaurer les signatures d'origine de `src/content/budget/token_budget.ts` (via `.prev` ou export), valider 19/19 tests unitaires JS + E2E Chromium + couverture >= 85 %, puis mettre à jour `docs/SPECIFICATIONS_FONCTIONNELLES.md` et `TODO.md`.
- Propositions d'améliorations techniques ou fonctionnelle : 4 de l'IA et 3 de l'utilisateur.
	- Par l'IA : Affichage immédiat des boutons rapides et de la jauge dès l'ouverture de Google AI Mode (`udm=50`) sans avoir besoin de joindre un fichier.
	- Par l'IA : Comptage automatique des images et fichiers collés via `Ctrl+V` dans la jauge de contexte et alerte visuelle progressive du champ.
	- Par l'IA : Remise à zéro automatique du compteur de tokens lors d'un changement de discussion sans rechargement de page et validation navigateur réelle sur Google AI Mode.
	- Par l'IA : Autonomie complète des tests de l'extension vis-à-vis de l'ancien dossier obsolète `ChromeAI`.
	- Par l'humain : Recherche automatique du script de tests dans le dossier parent via la commande `test` et sauvegarde simultanée des journaux CI dans un fichier.
	- Par l'humain : Exécution indépendante des tests de chaque sous-projet (`ChromeAI-Assistant` et `watch_clipboard`) avec délégation depuis le lanceur principal.
	- Refus : Injection automatique de l'option de relance des tests en échec par la commande PowerShell `test`.
- Écarts :
  - [dérive / oubli de contexte] (x7) : préfixe workspace manquant, fragment isolé écrasant fichier, signatures budget oubliées, injection filtre non demandée
  - [contrôle à revoir] (x5) : stub DOM incomplet, méthodologie mesure couverture V8, sélecteurs attributs simulés
  - [défaut produit] (x2) : troncature interface Web sur HTML brut, absence de réponse réseau


## 2026-12-30 14:32 (durée : 15 min)
- IA : Google AI Mode | Web | Gemini
- Projet : ChromeAI-Assistant
- Échanges : 15 (2 tours perdus)
- Fragments de fichiers : 12 ok | 1 cassés
- Tokens : ~72k estimés
- Tests : 117/117 -> 119/119
- Qualité de code : 1 -> 1
- Bugs : 1 détectés par l'IA
- Accompli : Ajout de la page d'accueil native ChromeAI dans le manifeste généré au build, redirection automatique des URLs /webhp vers Google AI Mode, bouton d'accès rapide dans la popup et tests unitaires associés.
- RAF : Porter la couverture globale de code de 70,6 % à au moins 85,0 % en ciblant les modules sous-couverts.
- Écarts :
  - [défaut produit] (x1) : altération de motifs d'URL par le filtre web
  - [dérive / oubli de contexte] (x1) : tentative d'ajout non demandé de surcharge newtab


## 2026-12-30 13:10 (durée : 23 min)
- IA : Gemini | Web | Google
- Projet : AnonVault
- Échanges : 22 (6 tours perdus)
- Fragments de fichiers : 12 ok | 1 buggés | 1 trop longs
- Tokens : ~298k estimés (extension : 100.9k)
- Tests : nc
- Bugs : 4 détectés par l'IA
- Accompli : Qualification, arbitrage métier et priorisation complète des 12 points du Lot xx dans docs/SPECIFICATIONS_FONCTIONNELLES.md et TODO.md (création des Lots 1 bis, 2 bis, 5 bis, 8 bis et 9 bis).
- RAF : Traiter le Lot 1 (déblocage CI Linux Xvfb/Tkinter) puis le Lot 1 bis (correctifs bloquants Étapes 2, 6 et 8).
- Écarts :
  - [dérive / oubli de contexte] (x3) : contenu déjà fourni ignoré, suppression section WSL2, ordre lots
  - [décision non validée] (x1) : écriture anticipée avant fin des arbitrages
  - [contrôle à revoir] (x1) : préfixe chemin manquant et balise fin mal placée


## 2026-12-30 01:27 (durée : 12 min)
- IA : Google AI Mode | Web | Gemini
- Projet : AnonVault
- Échanges : 14 (4 tours perdus)
- Fragments de fichiers : 12 ok | 1 buggés | 2 cassés
- Tokens : ~148k estimés (extension : 254k)
- Tests : nc -> nc
- Bugs : 2 détectés par l'IA
- Accompli : Diagnostic complet du blocage CI Linux sous Xvfb (double racine Tk dans 10 tests GUI et callback after_idle non annulé dans ScrollablePageContainer), audit d'architecture, ajout de la procédure de test local WSL2 et repriorisation complète de TODO.md en 10 lots avec toutes les commandes d'export.
- RAF : Corriger ScrollablePageContainer dans DesktopAppKit et migrer les 10 tests GUI d'AnonVault vers la racine Tk partagée (Lot 1), puis valider sous WSL2 et GitHub Actions.
- Écarts :
  - [défaut produit] (x2) : chevrons ou crochets numériques altérant un bloc Markdown, mauvais chemin relatif suggéré avant vérification
  - [dérive / oubli de contexte] (x2) : réalignement de numérotation interrompu avant livraison complète, ajout d'un point déjà suivi dans le bilan
  - [contrôle à revoir] (x1) : demande préalable du compteur tokens extension omise avant génération journal



## 2026-12-30 01:12 (durée : 39 min)
- IA : Google AI Mode | Web | Gemini
- Projet : AnonVault
- Échanges : 24 (9 tours perdus)
- Fragments de fichiers : 12 ok | 1 buggés | 1 cassés
- Tokens : ~96k estimés (extension : 327.4k)
- Tests : 219/219 -> 219/219
- Qualité de code : 27 -> 26 (2 sur fichiers touchés)
- Bugs : 4 détectés par l'IA | 1 détectés par les tests
- Accompli : Suppression de la fenêtre Tk concurrente dans le test du cache contacts, ajout des garde-fous X11/faulthandler dans les helpers GUI et centralisation d'un ajustement sécurisé de wraplength anti-boucle X11 sur 5 vues/modales.
- RAF : Vérifier le passage au vert de la matrice Ubuntu sur GitHub Actions, puis résorber les 54 erreurs qualité restantes (lignes > 88 car., fonctions > 50 lignes et 4 fichiers > 250 lignes).
- Écarts :
  - [défaut produit] (x2) : boucle infinie Configure/wraplength X11, blocage grab_set sur parent withdrawn
  - [dérive / oubli de contexte] (x4) : nom de classe contrôleur deviné, exports demandés répétés, balisage initial sans blocs Markdown, estimation tokens recopiée depuis extension


## 2026-12-30 00:33 (durée : 33 min)
- IA : Google AI Mode | Web | Gemini
- Projet : AnonVault (et github)
- Échanges : 19 (4 tours perdus)
- Fragments de fichiers : 12 ok | 1 buggé
- Tokens : ~145k estimés (extension : 328.1k)
- Tests : 219/219 -> 219/219
- Qualité de code : 54 -> 54 (0 sur fichiers touchés)
- Bugs : 2 détectés par l'IA | 1 détectés par les tests
- Accompli : Ajout du nettoyage atexit Tkinter et de la réinitialisation de l'état asynchrone des contacts ; suppression de l'appel asynchrone non synchronisé dans les tests du cache contacts ; correction du support `--ci-logs` dans l'alias PowerShell `test`.
- RAF : Vérifier la fin du job CI Linux ; si le blocage au test 43 persiste, rattacher le test du cache contacts au worker GUI ou le découpler de Tkinter.
- Écarts :
  - [défaut produit] (x2) : deadlock X11 Xvfb parallèle, typage tableau PowerShell manquant
  - [contrôle à revoir] (x2) : import inutilisé généré, classification worker GUI non vérifiée avant livraison



## 2026-12-29 23:28 (durée : 30 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 18 (3 tours perdus | 3 plantages IA)
- Fragments de fichiers : 1 ok | 1 cassé
- Tokens : ~115k estimés
- Tests : nc -> nc
- Accompli : Refonte du gabarit de suivi IA (`08_journal.md`), migration automatisée de `JOURNAL_REORIENTATIONS_IA.md`, audit strict du `git diff` sur la réorganisation des prompts (`01` à `09`) et ajout des règles de concision métier et d'anti-rustines dans `01_format_file_part.md`.
- RAF : aucun
- Écarts :
  - [défaut produit] (x1) : chevrons `<...>` interprétés comme balises HTML dans un bloc Markdown
  - [dérive / oubli de contexte] (x2) : ajouts initiaux hors périmètre, proposition de compression narrative refusée

## 2026-12-29 23:28 (durée : 46 min)
- IA : Google AI Mode | Web
- Projet : AnonVault
- Échanges : 24
- Fragments de fichiers : 26 ok | 4 buggés | 3 cassés | 1 trop long
- Tokens : ~102 000
- Tests : 217 ok | 0 ko | 0 nc -> 219 ok | 0 ko | 0 nc
- Accompli : Mise en cache disque de l'étape 2 (`ContactItemsDiskCache`), correction de `.emails_index_cache.json` et du bandeau de chargement, sécurisation des timeouts CI GitHub Actions et validation complète des 219 tests.
- Qualité de code : 54 fichiers en erreur -> 54 fichiers en erreur (0 erreur sur les fichiers modifiés/créés)
- Bugs : 4 bugs détectés par l'IA et 2 bugs détectés par les tests
- RAF : Pousser le commit validé puis démarrer le Lot 3 du `TODO.md` (suppression des façades transitoires) dans une nouvelle session.
- Écarts :
  - [défaut produit] (x4) : Collage de fragments sans saut de ligne, argument inexistant passé au runner et hypothèse erronée sur les règles par défaut d'un dossier vide.
  - [contrôle à revoir] (x3) : Vérification préalable incomplète des fichiers existants, de l'option obsolète `--fix` et de la réécriture d'URL en CI.
  - [dérive / oubli de contexte] (x1) : Propositions d'étapes hors contexte après une interruption manuelle.

## 2026-12-29 22:07 (durée : 29 min)
- IA : Google AI | Web
- Projet : github / tools (`powershell_profile.ps1` & `09_export.md`)
- Échanges : 15
- Tokens : ~85 000
- Tests : nc -> ok (validation manuelle PowerShell)
- Accompli : Détail complet des options d'export documenté dans `09_export.md`, fusion autonome de `export_project.ps1` dans `github/powershell_profile.ps1` avec détection dynamique du workspace, suppression de `shared/export_project.ps1` et refonte de la complétion `Tab` via `Register-ArgumentCompleter`.
- RAF : Réinitialiser `Set-PSReadLineKeyHandler` au chargement du profil si nécessaire et vérifier/committer les modifications Git.
- Fragments de fichiers : 4 trop longs
- Qualité de code : 2 alertes de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Inclusion de backticks littéraux ou d'index entre crochets provoquant des troncatures de blocs.
  - [défaut produit] (x2) : Gestion défaillante de la complétion sur les chemins se terminant par un séparateur et maintien en mémoire de l'ancien handler clavier.

## 2026-12-29 17:01 (durée : 55 min)
- IA : Gemini | Web
- Projet : AnonVault / DesktopAppKit / DocumentExtractor
- Échanges : 24 (2 tours perdus)
- Tokens : ~145 000 tokens
- Tests : nc -> ok
- Accompli : Suppression des blocages UI sur l'Étape 6 (ouverture, réinitialisation instantanée et tâches asynchrones), refonte du bandeau d'avancement en direct message par message, et correction du clic traversant sur les listes déroulantes.
- RAF session : Tester l'application en conditions réelles puis commiter les modifications sur AnonVault.
- Fragments de fichiers : 4 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Incohérences d'assemblage et invention d'un paramètre d'export inexistant avant vérification.
  - [nombre de bugs détectés par les tests] (x2) : Régression temporaire sur un test de navigation et un import manquant lors du découpage, corrigés en 2 allers-retours.

## 2026-12-29 14:08 (durée : nc)
- IA : Gemini | Web
- Projet : github (profil PowerShell `powershell_profile.ps1`)
- Échanges : 24 (6 tours perdus)
- Tokens : ~38 500 tokens
- Tests : nc -> nc
- Accompli : Refonte complète des commandes PowerShell `export` et `test` dans `C:\git\github\powershell_profile.ps1` avec résolution automatique des dépôts dans `C:\git`, support de toutes les options CLI/Git (`-Diff`, `-Commits`, `-All`, etc.) et complétion cyclique `Tab` / `Shift+Tab` filtrée par contexte.
- RAF session : Valider l'exécution finale de `export AnonVault -Diff` après rechargement de la dernière correction (`@callParams`).
- Écarts :
  - [dérive / oubli de contexte] (x3) : Livraison initiale de blocs monolithiques en réponse directe au lieu de fragments `FILE_PART` conformes au protocole `watch_clipboard` et omission initiale des options Git (`-Diff`, `-Commits`, `-All`) du wrapper existant.
  - [défaut produit] (x6) : Mises au point successives sur l'autocomplétion `Tab` (4 allers-retours sur le filtrage/cyclage PSReadLine et 2 allers-retours sur la transmission des paramètres `-Diff` via splatting).

## 2026-12-29 12:22 (durée : 106 min)
- IA : Google Gemini | Web
- Projet : AnonVault
- Échanges : 15 (3 tours perdus)
- Tokens : ~145 000
- Tests : nc -> ok
- Accompli : Suppression de 5 scripts et façades obsolètes (outils qualité, coffre, scanner résiduel, groupement contacts) et bascule directe de 25 fichiers et tests vers les paquets frères installés. Validation complète des 217 tests Python (86,6 % de couverture) et contrôle du diff Git avant commit.
- RAF session : Sous-lot 3B (suppression des 5 façades GUI/énergie restantes et de sibling_bootstrap.py).
- Fragments de fichiers : 1 trop long
- Écarts :
  - [contrôle à revoir] (x3) : Ajustement de deux assertions de test sur l'audit qualité ayant nécessité 3 allers-retours.

## 2026-12-28 23:50 (durée : 90 min)
- IA : Google | Web
- Projet : github
- Échanges : 43 (5 plantages IA)
- Tokens : ~72 000
- Tests : nc -> nc
- Accompli : Refonte complète du profil GitHub (`README.modele.md` -> `README.md`) avec générateur de 49 liens directs (`build_readme.py`), diagramme Mermaid, dette de compréhension, boucle sans fin du prompting et 8 chapitres sourcés en accordéons (incluant France et régulation). Création de `TODO.md`.
- RAF session : aucun
- Fragments de fichiers : 3 trop longs
- Écarts :
  - [défaut produit] (x4) : consommation ou troncature des liens Markdown et badges par l'interface, et conversion de signes `+` en puces `*` dans le code
  - [dérive / oubli de contexte] (x7) : omission des balises `FILE_PART`, réponses générées en anglais au lieu du français, écrasement accidentel de sections validées, double balisage de lien et dépassement du plafond de 250 lignes
  - [contrôle à revoir] (x6) : expression régulière inversée, cibles de remplacement obsolètes dans les scripts d'injection, saut de ligne manquant cassant un titre Markdown et insertion de 9 URL de portails génériques au lieu de liens directs vérifiés

## 2026-12-28 23:16 (durée : 42 min)
- IA : Google AI Mode | Web
- Projet : DocumentExtractor & AnonVault
- Échanges : 16 (3 tours perdus | 2 plantages IA)
- Tokens : ~145 000
- Tests : nc -> ok (DocumentExtractor 17/17 OK, AnonVault 218/218 OK)
- Accompli : Détection, décodage, fusion automatique et masquage des adresses internes Exchange (IMCEAEX / IMCEAX400) avec tests d'intégration et réduction de 28,7 % des erreurs qualité sur AnonVault.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x2) : Omission initiale d'un fragment de fichier puis réécriture hors contexte sans balises FILE.
  - [nombre de bugs détectés par les tests] (x3) : Trois échecs corrigés en 3 allers-retours (normalisation du suffixe +tag, réécriture d'URL dans les jeux de test et oubli d'un module extrait).

## 2026-12-28 22:49 (durée : 28 min)
- IA : Google AI Mode | Web
- Projet : AnonVault, TextAnonymizer
- Échanges : 13
- Tokens : ~165k
- Tests : nc -> ok (TextAnonymizer 24/24 ok, AnonVault 215/215 ok)
- Accompli : Délégation complète des lexiques, de la relance IA, de l'assainissement de logs et du caviardage PDF à TextAnonymizer, avec suppression des reliquats data/ et ai_followup_prompt.py.
- RAF session : Committer TextAnonymizer et AnonVault (Sous-lot B validé), puis traiter le décodage et la fusion des adresses Exchange IMCEAEX (Option C) dans un nouveau fil.
- Écarts :
  - [dérive / oubli de contexte] (x3) : Placement initial de la balise FILE hors du bloc Markdown, accès erroné à un attribut de classe dataclass et oubli d'un import résiduel lors d'une suppression.
  - [nombre de bugs détectés par les tests] (x3) : Détection d'un écrasement de NIR par la regex téléphone dans le moteur partagé et de deux hypothèses de données inexactes dans les tests.

## 2026-12-28 22:47 (durée : 55 min)
- IA : Google Gemini | Web
- Projet : TextAnonymizer & AnonVault
- Échanges : 22 (7 tours perdus)
- Tokens : ~68 000 tokens
- Tests : nc -> ok (TextAnonymizer : 24/24 OK, 0 erreur qualité, 93,9 % couv. ; AnonVault : 216/216 OK)
- Accompli : Renforcement du masquage des identités, coordonnées obfusquées, lieux et identifiants dans TextAnonymizer, injection automatique des correspondants d'archives mail dans AnonVault et ajout des suites de tests de non-régression dédiées.
- RAF session : Supprimer les deux scripts temporaires `tools/update_dictionaries.py` et ajouter `ronan` dans `AnonVault/data/prenoms.txt` avant commit.
- Écarts :
  - [dérive / oubli de contexte] (x2) : Bloc livré sans balisage de code Markdown au premier tour et hypothèses d'imports/attributs de configuration erronées dans le nouveau test (4 allers-retours).
  - [contrôle à revoir] (x3) : Troncature d'une ligne contenant un chevron `<` lors du découpage, drapeau regex `(?i)` non scopé et dépassements de longueur de ligne/fichier avant reformatage.
  - [défaut produit] (x2) : Effets de bord des nouvelles regex sur les alias existants et le formatage `NOM Prénom` des archives mail corrigés via les tests de non-régression (3 allers-retours).
  - [nombre de bugs détectés par les tests] (x4) : 4 anomalies détectées et corrigées grâce à l'exécution des suites de tests et des nouveaux tests de non-régression.

## 2026-12-28 21:57 (durée : 10 min)
- IA : Google | Web
- Projet : AnonVault / DesktopAppKit
- Échanges : 3
- Tokens : ~82 000
- Tests : ko -> ok
- Accompli : Diagnostic de l'échec CI lié aux modifications locales non poussées dans DesktopAppKit, audit complet du diff Git et validation du passage au vert sur GitHub Actions.
- RAF session : aucun
- Écarts :
  - [défaut produit] (x1) : Dépôt frère modifié en local mais non poussé avant l'exécution de la CI GitHub.

## 2026-12-28 21:49 (durée : 11 min)
- IA : Google AI Mode | Web
- Projet : AnonVault
- Échanges : 7 (3 tours perdus | 1 plantages IA)
- Tokens : ~115 000 tok
- Tests : ko (23/215 KO) -> ok (215/215 OK)
- Accompli : Stabilisation de l'orchestrateur du pipeline après découpage modulaire, rétablissant l'intégralité des 215 tests unitaires et fonctionnels. Audit complet du diff Git réalisé avant commit.
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x2) : Oubli initial du format de balise attendu par l'assembleur presse-papiers puis placement de la balise hors du bloc de code.
  - [nombre de bugs détectés par les tests] (x3) : Incohérences de signatures et d'attributs sur le pipeline ayant nécessité 3 allers-retours de tests avant le passage au vert complet.

## 2026-12-28 21:06 (durée : 30 min)
- IA : Google AI | Web
- Projet : AnonVault
- Échanges : 13 (5 tours perdus)
- Tokens : ~72 000
- Tests : ko -> ko
- Accompli : Restauration de la hiérarchie d'héritage MRO des écrans GUI et suppression des trois modules de widgets orphelins (215/215 tests rétablis avant la retouche de l'orchestrateur du pipeline). Découpage des phases d'extraction et d'anonymisation séquentielle sous le plafond de 250 lignes.
- RAF session : Finaliser la remise au vert des 23 tests d'orchestration du pipeline en alignant l'appel au gestionnaire de veille système et commiter le lot de découpage.
- Écarts :
  - [dérive / oubli de contexte] (x4) : Réécriture de méthodes sans relecture intégrale préalable du code source, introduisant des décalages de signatures et de paramètres (5 allers-retours).
  - [contrôle à revoir] (x2) : Livraison de fragments partiels hors contexte complet provoquant un échec de syntaxe à l'assemblage.

## 2026-12-28 20:36 (durée : 29 min)
- IA : Google Gemini | Web
- Projet : AnonVault
- Échanges : 20 (3 tours perdus)
- Tokens : ~72 000
- Tests : ok -> ko
- Accompli : Découpage modulaire des principaux fichiers sources dépassant 250 lignes (configuration, export dossier, import contacts, désanonymisation, utilitaires texte, pipeline et mixins GUI).
- RAF session : Rétablir les tests unitaires en échec et finaliser la réduction des fonctions dépassant 50 lignes ainsi que des lignes > 88 caractères.
- Fragments de fichiers : 4 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x4) : Omission d'imports de typage, d'héritages de mixins ou de méthodes lors de la livraison de fragments partiels.
  - [nombre de bugs détectés par les tests] (x3) : Régressions d'imports, d'attributs manquants et d'échelle de police détectées par la suite de tests (3 allers-retours sur le test de zoom).

## 2026-12-28 19:02 (durée : 60 min)
- IA : Google | Web
- Projet : AnonVault
- Échanges : 25 (1 plantages IA)
- Tokens : ~98 000
- Tests : ok -> ok (215/215 ok, erreurs qualité 205 -> 141)
- Accompli : Découpage des lots IA par budget global de tokens par dossier `batch_XX/`, scission propre des pièces volumineuses, gabarits Étape 6, exploitation des lots Étape 8 et refactoring qualité (-31 % d'erreurs).
- RAF session : aucun
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [défaut produit] (x2) : Régression temporaire lors d'une extraction de helpers (nom de variable et suppression de méthodes attendues par un test).
  - [contrôle à revoir] (x2) : Coquille syntaxique et attribut d'instance oublié lors d'une refonte avant exécution des tests.

## 2026-12-28 12:09 (durée : 48 min)
- IA : Google Gemini | Web
- Projet : AnonVault / DocumentExtractor
- Échanges : 23
- Tokens : ~188 000
- Tests : nc -> ok
- Accompli : Rendu les actions et l'ouverture de l'étape 7 non bloquantes avec alias par défaut, compacté la mise en page des étapes 2 et 7 à 150 % de zoom, stoppé les rechargements parasites au focus et corrigé le décodage CP1252/Latin-1 des e-mails Outlook/MIME.
- RAF session : aucun
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [contrôle à revoir] (x4) : Dépassements répétés de longueur de ligne, de fonctions ou de plafond de 250 lignes détectés par l'audit qualité ou provoquant une régression sur la largeur de colonne attendue par un test.
  - [dérive / oubli de contexte] (x2) : Demande d'export ciblant un sous-répertoire inexistant au lieu du dossier réel des sources, et rédaction des messages de commit en anglais au lieu du français.

## 2026-12-28 11:12 (durée : 56 min)
- IA : Google | Web
- Projet : DocumentExtractor & AnonVault
- Échanges : 22 (8 tours perdus | 1 plantages IA)
- Tokens : ~75 000
- Tests : nc -> ok
- Accompli : Ajout du suivi progressif de l'inventaire et de la lecture PST dès le premier message dans DocumentExtractor, et parallélisation de l'indexation avec bilan persistant dans AnonVault (14/14 et 210/210 tests unitaires OK).
- RAF session : aucun
- Fragments de fichiers : 4 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [contrôle à revoir] (x3) : Dépassements résiduels de longueur de ligne ou de fonction nécessitant plusieurs passes qualité (8 allers-retours) et un ajustement d'assertion de test unitaire.

## 2026-12-27 00:49 (durée : 53 min)
- IA : Google Gemini | Web
- Projet : AnonVault / DocumentExtractor / DesktopAppKit
- Échanges : 26 (3 tours perdus)
- Tokens : ~148 000 tok
- Tests : nc -> ok
- Accompli : Indexation légère des archives e-mails (correspondants à l'étape 2 avec volume, fils regroupés par objet à l'étape 4 avec barre de progression en pourcentage, extraction filtrée à l'étape 6) et sélection étendue clavier Maj+Flèches sur les tableaux.
- RAF session : aucun
- Fragments de fichiers : 5 trop longs
- Écarts :
  - [contrôle à revoir] (x4) : Échecs de tests ou de règles qualité détectés après livraison et nécessitant un correctif (dont 3 allers-retours pour le test de sélection clavier Maj+Flèches).
  - [dérive / oubli de contexte] (x4) : Suppression involontaire d'une section de documentation existante et oubli de fragments complémentaires lors de livraisons partielles.

## 2026-12-27 00:35 (durée : 17 min)
- IA : Google AI Mode | Web
- Projet : AnonVault, TestsRunner
- Échanges : 7 (2 plantages IA)
- Tokens : ~440k
- Tests : ko -> ok (208/208 tests pass, 239 erreurs qualité préexistantes)
- Accompli : Alignement du packaging sur la racine du dépôt, exclusion des répertoires de données et déblocage de la sortie non tamponnée dans `.venv`.
- RAF session : aucun

## 2026-12-27 00:11 (durée : 5 min)
- IA : Google AI | Web
- Projet : tools
- Échanges : 6
- Tokens : ~175 000
- Tests : ko -> ok
- Accompli : Résolution de l'échec d'empaquetage en CI (déclaration explicite des modules et restauration des dépendances Git) et retrait de l'ancienne extension `ChromeAI` des vérifications automatiques GitHub (tâche 0.9).
- RAF session : Exécuter le commit et le push vers GitHub pour vérifier le passage au vert de la CI.
- Écarts :
  - [défaut produit] (x1) : Suppression initiale involontaire des dépendances Git dans la configuration du paquet lors de la première réécriture.

## 2026-12-26 23:17 (durée : 51 min)
- IA : Google AI | Web
- Projet : TestsRunner & 10 projets frères
- Échanges : 31 (3 tours perdus)
- Tokens : ~190 000
- Tests : nc -> ok
- Accompli : Couverture minimale par défaut à 85 %, affichage systématique de la couverture et sorties CLI auto dans TestsRunner ; alignement des `pyproject.toml` de 10 projets frères.
- RAF session : Exécuter le script PowerShell de commit et push sur les 11 dépôts.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x5) : Réécriture de fonctions à l'aveugle sans relire l'original (4 fois) et incompréhension de l'envoi de `shared` contenant pourtant les instructions et guides d'export (1 fois).
  - [contrôle à revoir] (x3) : Correction des nouveaux tests unitaires en 3 allers-retours (cible de mock déplacée, prérequis `.venv` absent et simulation `trace.Trace` artificielle).
  - [défaut produit] (x1) : Troncature automatique des URLs GitHub dans les blocs générés côté interface Web nécessitant une réparation locale.

## 2026-12-26 22:45 (durée : 22 min)
- IA : Google AI Mode | Web
- Projet : github
- Échanges : 19 (2 plantages IA)
- Tokens : ~76 000 tokens
- Tests : ok -> ok
- Accompli : Refonte du README en tableau unique à trois colonnes alignées, adaptation des scripts de mise à jour des métriques CI et des tests unitaires associés.
- RAF session : Finaliser la résolution du conflit Git (`git checkout --ours README.md` et `git add README.md`) puis pousser le commit.
- Écarts :
  - [dérive / oubli de contexte] (x9) : Oubli initial des balises d'assemblage, livraison sous forme de liste au lieu des tableaux, préfixe de dossier erroné, proposition de fichiers partiels et explications confuses ou hors contexte ayant bloqué votre compréhension (x4).
  - [contrôle à revoir] (x1) : Insertion d'URLs factices et brutes rejetées par la validation automatique de la documentation.

## 2026-12-26 22:27 (durée : 15 min)
- IA : Google AI Mode | Web
- Projet : TestsRunner
- Échanges : 9
- Tokens : ~145 000
- Tests : ko -> ok
- Accompli : Décodage des URLs `file://` encodées (`unquote`) sous Linux pour la couverture V8, ajout du test de non-régression et isolement du mock `sys.executable` sous Windows.
- RAF session : Fusionner la PR Dependabot #1 sur GitHub et vérifier le passage au vert de la CI sur `main`.
- Écarts :
  - [défaut produit] (x1) : Chemins `file://` pourcent-encodés non décodés sous Linux et fuite d'un mock `sys.executable` provoquant une erreur d'exécution sous Windows.

## 2026-12-26 20:55 (durée : 88 min)
- IA : Google AI | Web
- Projet : github, ContactsNormalizer & AIChromeExtension
- Échanges : 27 (3 tours perdus | 2 plantages IA)
- Tokens : ~185 000
- Tests : ko -> ok
- Accompli : Résolution du `ModuleNotFoundError` sur la collecte des métriques README, ajout de la CI multi-OS et bascule vers une mise à jour quotidienne par PR auto-mergée avec tokens séparés. Correction du lien `AnonVault`, publication de couverture sur `master` et gestion des redirections HTTP d'artefacts.
- RAF session : vérifier l'affichage final de la colonne Couverture après exécution du dernier workflow poussé.
- Écarts :
  - [défaut produit] (x5) : Balise `FILE` placée hors du bloc de code, chemins sans préfixe de dépôt, syntaxe PowerShell incompatible et URLs/adresses e-mail altérées par le filtre Web.
  - [contrôle à revoir] (x2) : Test d'invocation CLI biaisé par un pré-import puis en timeout réseau en sous-processus (3 allers-retours).
  - [dérive / oubli de contexte] (x1) : Invention d'options CLI inexistantes pour l'outil d'export au lieu de respecter son interface.

## 2026-12-22 20:13 (durée : 26 min)
- IA : Google AI | Web
- Projet : DesktopAppKit & TestsRunner
- Échanges : 22
- Tokens : ~260 000
- Tests : ko -> ok
- Accompli : Mise en conformité complète de DesktopAppKit (formatage à 88 colonnes, découpage des fonctions > 35 lignes, réparation du test du lanceur) et intégration de `coverage` et `ruff` dans les dépendances obligatoires de TestsRunner. Audit d'architecture et des tests finalisé avec création du `TODO.md` validé.
- RAF session : aucun
- Fragments de fichiers : 4 trop longs
- Qualité de code : 2 alertes de code tassé
- Écarts :
  - [défaut produit] (x2) : Oubli d'import de type (`Tuple`) cassant les tests et balise `FILE` erronée sur un premier fragment.
  - [décision non validée] (x1) : Passage prématuré à la micro-décision suivante après une simple question de clarification de l'utilisateur.

## 2026-12-22 13:08 (durée : 9 min)
- IA : Google AI Mode | Web
- Projet : TestsRunner & AnonVault
- Échanges : 5
- Tokens : ~275 000  (estimation IA, contre 113.9 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : ko -> ok
- Accompli : Correction de l'erreur d'encodage console Windows (`cp1252`) dans `TestsRunner` (reconfiguration UTF-8 de `stdout`/`stderr` + test unitaire) et ajout de `PYTHONUTF8`/`PYTHONIOENCODING` dans la CI d'`AnonVault`. Audit des `git diff` validé.
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x1) : Demande initiale d'export des fichiers manquants avant de livrer le correctif.

## 2026-12-22 12:44 (durée : 13 min)
- IA : Google Gemini | Web
- Projet : tools
- Échanges : 13 (3 tours perdus)
- Tokens : ~135 000
- Tests : ko -> ok
- Accompli : Résolution de l'échec CI sur le menu Consignes (test dynamique, défilement interne) et stabilisation de la pastille de tokens à l'ouverture du menu +, avec mise aux plafonds qualité Git.
- RAF session : aucun
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x1) : Préfixe racine du dépôt omis au premier envoi, nécessitant 3 allers-retours pour stabiliser le test unitaire.
  - [contrôle à revoir] (x2) : Dépassement ponctuel de la longueur de ligne (88 colonnes) et rehaussement de fragments provoquant une erreur de syntaxe temporaire.

## 2026-12-22 09:13 (durée : 6 min)
- IA : Google | Web
- Projet : tools
- Échanges : 10 (1 plantages IA)
- Tokens : ~410 000
- Tests : nc -> nc (vérification statique complète des suites Python, Node.js et E2E)
- Accompli : Audit complet du git diff de tools, suppression du script redondant check_code_rules.py, mise à jour de TOOLS_ENVIRONMENT_INTERFACE.md et vérification de compatibilité des appels E2E avant commit.
- RAF session : Exécuter git commit avec le message préparé.
- Écarts :
  - [défaut produit] (x1) : Commande PowerShell utilisant un chemin relatif .NET non résolu et des guillemets doubles interprétant les accents graves.

## 2026-12-22 06:40 (durée : 47 min)
- IA : Google Gemini | Web
- Projet : AnonVault
- Échanges : 26 (3 tours perdus)
- Tokens : ~67 000 tokens
- Tests : ko -> ok
- Accompli : Résolution des 2 échecs CI GitHub Actions (`DesktopAppKit` et code retour `run_contacts`), ajout de `ruff` aux dépendances et nettoyage des artefacts de build avant commit.
- RAF session : Exécuter `git commit` et `git push` avec le message préparé, puis vérifier le passage au vert de GitHub Actions.
- Écarts :
  - [défaut produit] (x5) : Oubli de balisage de fragment, reconstruction d'un fichier sur une ancienne structure avec import inexistant et oubli d'un fichier de test dans le contrôle Git.
  - [dérive / oubli de contexte] (x1) : Mention d'une mauvaise option CLI pour le lanceur de tests.
  - [contrôle à revoir] (x2) : Le découpage automatique externe a cassé la syntaxe de concaténations de chaînes (3 allers-retours pour stabiliser les tests et le diff).

## 2026-12-22 08:47 (durée : 8 min)
- IA : Google | Web
- Projet : TestsRunner
- Échanges : 10
- Tokens : ~28 500
- Tests : nc -> ok (84/84 tests Python, 0 erreur qualité)
- Accompli : Correction du découpage des concaténations implicites multi-lignes et ajout d'un garde-fou AST rejetant tout appel sur une constante str ou f-string, avec 3 tests de non-régression.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x3) : Placement incorrect ou absent des balises FILE_PART, suppression des tests existants lors de l'édition et message de commit rédigé en anglais.

## 2026-12-22 08:37 (durée : 4 min)
- IA : Google | Web
- Projet : TestsRunner
- Échanges : 5
- Tokens : ~102 000 (estimation IA, contre 17.5 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : ko -> ok
- Accompli : Sécurisation de `ConsoleTeeStream` (`flush` et `write`) contre les opérations sur fichier fermé, ajout du test unitaire associé et audit complet du `git diff`.
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x2) : Livraison initiale tronquée avec balise `FILE` au lieu de `FILE_PART` pour des fichiers dépassant 65 lignes, nécessitant une relivraison découpée.

## 2026-12-22 07:49 (durée : 25 min)
- IA : Google AI Mode | Web
- Projet : TestsRunner
- Échanges : 15 (4 plantages IA)
- Tokens : ~165 000 (estimation IA, contre 129.9 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : ok -> ok (80/80 tests unitaires OK, 0 erreur qualité)
- Accompli : Correction du découpage des chaînes sur concaténations implicites, séquences échappées et précédence JS, extraction lexicale dédiée, unification de la détection des fonctions JS et affichage dynamique des seuils de taille dans les rapports.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x2) : Livraison d'un fragment complet tronqué et oubli d'un fragment d'en-tête lors d'un découpage en plusieurs parties.

## 2026-12-22 07:43 (durée : 14 h 27 min)
- IA : Google AI Mode | Web
- Projet : TestsRunner
- Échanges : 20
- Tokens : ~185 000
- Tests : nc -> ok (78/78 tests exécutés, 0 erreur qualité)
- Accompli : Ajout du diagnostic Playwright enrichi, des hooks E2E conditionnels par suite (avec statut SKIP), de l'unification des exclusions et du découpage automatique de lignes longues avec validation JS/ESM par lot.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Écarts :
  - [décision non validée] (x2) : Mise à jour anticipée d'un fichier avant validation explicite d'une tâche et proposition de découpage préventif non souhaité.
  - [dérive / oubli de contexte] (x1) : Suppression d'un blocage E2E global sur échec amont et conservation initiale d'une suite obsolète avant recadrage utilisateur.

## 2026-12-22 06:54 (durée : 19 min)
- IA : Google AI | Web | Gemini
- Projet : TestsRunner
- Échanges : 13 (3 tours perdus)
- Tokens : ~145 000 (estimation IA, contre 140 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : nc -> ok (71/71 tests, 0 erreur qualité)
- Accompli : Ajout du découpage automatique des chaînes/commentaires/template literals > 88 colonnes (`# fmt: skip`), capture `stderr` + crash dans `ConsoleLogSession`, et réalisation des tâches TODO 0.3, 0.4 et 0.5.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Écarts :
  - [défaut produit] (x3) : Gestion incomplète au premier jet des jetons `ENDMARKER` et `FSTRING_*` Python 3.12+ (3 allers-retours), du budget de 1re ligne JS et des accolades dans les chaînes JS.
  - [dérive / oubli de contexte] (x1) : Suppression d'un import utilisé par un test existant lors d'un refactoring, rétabli immédiatement.

## 2026-12-21 23:38 (durée : 20 min)
- IA : Google AI Mode | Web
- Projet : ContactsNormalizer
- Échanges : 18 (3 tours perdus)
- Tokens : ~118 000
- Tests : ko (15/16 ok, 1/16 ko sur Windows CI) -> ok (16/16 ok, 0 erreur qualité)
- Accompli : Correction du calcul de chemin relatif multi-lecteurs Windows dans `tools/check_code_rules.py` avec test unitaire dédié, bilan critique de l'architecture et mise à jour de `TODO.md` après validation point par point.
- RAF session : aucun
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [défaut produit] (x1) : Premier bloc de code émis avec quatre accents graves sans langage ni balise de fin explicite, empêchant l'affichage du bouton Copier.
  - [dérive / oubli de contexte] (x3) : Présentation groupée puis technique des améliorations avant recadrage un par un en métier ; omission du préfixe racine du workspace sur les premiers blocs ; validation hâtive d'un résultat de tests avant vérification du diff disque.

## 2026-12-21 23:05 (durée : 31 min)
- IA : Google AI Mode | Web
- Projet : tools (ChromeAI-Assistant)
- Échanges : 15
- Tokens : ~185 000 (estimation IA, contre 129.7 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : ko -> ok (117/117 tests exécutés : Python watch_clipboard ok, TypeScript & build ChromeAI-Assistant ok, Node.js 8/8 ok, E2E Chromium ok ; 0 erreur qualité)
- Accompli : Validation des marqueurs `=== END_FILE ===` hors des cadres de code sans fausse alerte rouge ni débordement artificiel, persistance verte recliquable du bouton `✅ Copié` (`📋 Recopié !` à partir du 2e clic), et mise à jour de `TODO.md` après audit architectural.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Écarts :
  - [défaut produit] (x2) : Faux positif de débordement déclenché par la présence de `=== END_FILE ===` juste après un bloc et affichage initial de `Recopié` dès le premier clic avant correction.
  - [dérive / oubli de contexte] (x2) : Demande d'export sur un mauvais dossier cible et supposition initiale sur le rôle de la copie automatique dans `ChromeAI-Assistant`.

## 2026-12-21 22:57 (durée : 34 min)
- IA : Google AI Mode | Web
- Projet : AnonVault / ContactsNormalizer
- Échanges : 13 (2 tours perdus)
- Tokens : ~125 000 (estimation IA, contre 423.1 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : ko -> ok (AnonVault : 208/208 ok ; ContactsNormalizer : 16/16 ok)
- Accompli : Validation et commits du Sous-lot A (délégations contacts vers ContactsNormalizer), correction de 2 échecs CI Linux et des 16 warnings fork(), et correctifs associés dans ContactsNormalizer.
- RAF session : aucun
- Fragments de fichiers : 3 trop longs
- Écarts :
  - [défaut produit] (x2) : Signature de méthode statique sans décorateur provoquant une erreur de paramètres et régression initiale sur la casse des particules de noms (2 allers-retours).
  - [contrôle à revoir] (x1) : Propositions de commandes de tests incluant l'audit de style global au lieu de cibler uniquement les tests unitaires, générant 293 faux positifs préexistants.

## 2026-12-21 16:05 (durée : 29 min)
- IA : Google AI Mode | Web
- Projet : tools (ChromeAI-Assistant)
- Échanges : 20 (3 tours perdus)
- Tokens : ~310 000 (estimation IA, contre 132.9 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : nc -> ok (116/116 tests exécutés : Python watch_clipboard ok, TypeScript & build ChromeAI-Assistant ok, Node.js 7/7 ok, E2E Chromium ok ; 0 erreur qualité)
- Accompli : Intégration du diagramme SVG d'architecture dans README.md, documentation des préfixes réservés, correction de la jauge de tokens, filtrage du pied de réponse Google, réinjection à chaud sans F5 et mise à jour de TODO.md.
- RAF session : aucun
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Demande inutile d'export déjà présent, suppression temporaire de deux sections de README.md et oubli initial du format problème/solution dans le guide des pièges Chrome.
  - [défaut produit] (x4) : Échappements parasites lors d'un découpage et 3 allers-retours à deux reprises pour stabiliser le bac à sable DOM des tests unitaires et la détection d'invalidation runtime.

## 2026-12-21 15:13 (durée : 44 min)
- IA : Google AI Mode | Web
- Projet : tools (ChromeAI-Assistant)
- Échanges : 27 (4 tours perdus)
- Tokens : ~420 000  (estimation IA, contre 1.39 M tok estimés dans l'extension ChromeAI-Assistant)
- Tests : nc -> ok (114/114 tests exécutés : Python watch_clipboard ok, TypeScript & build ChromeAI-Assistant ok, Node.js 5/5 ok, E2E Chromium ok ; 0 erreur qualité)
- Accompli : Fiabilisation de ChromeAI-Assistant (repliage immédiat, alertes rouge/orange et bouton Corriger en 1 clic, arrêt net à la désactivation, suppression de la boucle SVG), audit architectural complet et mise à jour des spécifications et du TODO.
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x3) : Explication initiale trop technique, supposition avant vérification et proposition d'archivage de la base de référence alors qu'elle doit être conservée jusqu'à finalisation des deux extensions.
  - [défaut produit] (x3) : Minuteur d'attente bloquant le repliage des blocs coupés, boucle d'observation sur les blocs SVG autonomes et désynchronisation initiale des tests unitaires et navigateur (4 allers-retours).

## 2026-12-21 15:12 (durée : ~65 min)
- IA : Google AI Mode | Web
- Projet : ContactsNormalizer
- Échanges : 22 (4 plantages IA)
- Tokens : ~165k
- Tests : ko -> ok (16 tests exécutés, 0 erreur qualité)
- Accompli : Finalisation des lots 3 et 4 (modularisation sous 250 lignes, unification de la lecture CSV/vCard, marquage explicite des splits, découplage des tests et mise à jour des documentations).
- RAF session : lot 5 suite à l'analyse de qualité avec du recul par l'ia
- Fragments de fichiers : 2 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [défaut produit] (x5) : Placement de balise hors bloc, triple backticks internes dans un Markdown, oubli de saut de ligne, troncature d'URLs profondes et réécriture avec encodage BOM/mojibake.
  - [décision non validée] (x2) : Proposition d'ajouter des fichiers de log dans `.gitignore` et des alias rétrocompatibles inutiles.
  - [dérive / oubli de contexte] (x1) : Instanciation d'une configuration avant l'écriture de son fichier d'exclusion dans un test.

## 2026-12-21 14:12 (durée : 31 min)
- IA : Google AI Mode | Web
- Projet : ContactsNormalizer
- Échanges : 22 (9 tours perdus | 1 plantages IA)
- Tokens : ~145 000 tok  (estimation IA, contre 439.1 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : ko (1/13) -> ko (2/14)
- Accompli : Réalisation du bilan architectural, découpage des fichiers historiques, unification des particules nobiliaires et pliage des lignes > 88 caractères.
- RAF session : Corriger les 2 derniers tests KO et réduire les 3 dépassements de taille introduits sur l'export riche (`clean_records_builder.py`, `clean_exporter.py`, `vcard_reader.py`).
- Fragments de fichiers : 2 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Réécriture à l'aveugle sans avoir relu les contrats exacts des tests (5 allers-retours sur `test_clean_exporter.py` et 4 allers-retours sur `test_coverage_normalizer.py`).

## 2026-12-21 12:37 (durée : 53 min)
- IA : Google AI Mode | Web
- Projet : AnonVault / ContactsNormalizer
- Échanges : 24 (3 tours perdus)
- Tokens : ~145 000 tok (estimation IA, contre 713.3 k tok estimés dans l'extension ChromeAI-Assistant)
- Tests : nc -> ko (AnonVault : ok 208/208 ; ContactsNormalizer : ko 12/13)
- Accompli : Assainissement complet de la suite de tests d'AnonVault (208/208 OK), ajout de ruff aux dépendances et rapatriement des services de fusion, catalogue et découverte e-mails vers ContactsNormalizer avec délégations dans AnonVault.
- RAF session : Finaliser la validation et les commits du Sous-lot A (ContactsNormalizer 13/13 tests et 0 erreur qualité + AnonVault).
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [contournement de contrôle] (x3) : Proposition d'options --no-format / --skip-audit et exécution sur le dépôt parent tools au lieu de lancer directement le lanceur avec ruff actif.
  - [dérive / oubli de contexte] (x3) : Oubli de vérification des fichiers manquants après redémarrage de la surveillance presse-papiers et sous-estimation du budget de tokens de la session.
  - [défaut produit] (x3) : Erreurs de qualité initiales sur les fichiers rapatriés et correction d'un test unitaire ayant nécessité 3 allers-retours.

## 2026-12-21 12:31 (durée : 31 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 22 (3 tours perdus)
- Tokens : ~76 000
- Tests : ok -> ok (113/113 tests exécutés, 0 erreur qualité ; E2E Chromium ok)
- Accompli : Intégration de la jauge de contexte, de l'aperçu/téléchargement SVG et de la file d'attente anti-écrasement dans `ChromeAI-Assistant` (tâche 0.4), exclusion de `ChromeAI` des tests et mise à jour de `TODO.md` et `blocs_chrome.md`.
- RAF session : aucun
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x6) : Oubli d'une tâche critique dans `TODO.md` (création d'une nouvelle extension dédiée aux fonctions avancées non migrées), oubli d'un fichier copié avant test, 3 allers-retours pour stabiliser un test unitaire et 3 interruptions du filtre de sortie.

## 2026-12-21 11:17 (durée : 27 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 13 (4 tours perdus)
- Tokens : ~48 000
- Tests : nc -> ok (184/184 tests exécutés, 0 erreur qualité ; E2E Chromium ok)
- Accompli : Documentation mise à jour sur l'abandon de `ChromeAI` et création de `blocs_chrome.md`. Fiabilisation complète du regroupement de blocs et restriction des permissions dans `ChromeAI-Assistant` (tâche 0.3 validée).
- RAF session : aucun
- Fragments de fichiers : 4 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x3) : Jargon technique au lieu de langage métier (x2) et demande d'action manuelle inutile avant les tests.

## 2026-12-21 09:40 (durée : 16 min)
- IA : Google | Web
- Projet : tools (ChromeAI-Assistant & ChromeAI)
- Échanges : 17
- Tokens : ~190 000
- Tests : ko -> ok (184/184 tests exécutés, 0 erreur qualité : syntaxe Python/Node ok, typecheck TS ok, build TS ok, E2E Chromium ok)
- Accompli : Ajout de l'installation/build de ChromeAI-Assistant et de la dépendance de job en CI GitHub, masquage verrouillé des boutons rapides à la désactivation (avec scénario E2E), synchronisation de l'état d'activation au réveil et annotation des commandes d'export dans TODO.md.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x4) : Proposition initiale incluant le périmètre voisin, demande de fichier sans la commande d'export, omission initiale de la durée puis non-respect du gabarit officiel du journal malgré les consignes fournies.
  - [défaut produit] (x1) : Omission de la clôture de bloc Markdown ayant enfermé le message de suivi dans le bloc de journal.

## 2026-12-20 23:23 (durée : 58 min)
- IA : Gemini | Web
- Projet : tools (ChromeAI-Assistant & ChromeAI)
- Échanges : 24 (5 tours perdus)
- Tokens : ~53 000
- Tests : ko -> ok (184/184 tests exécutés, 0 erreur qualité : syntaxe Python/Node ok, typecheck TS ok, build TS ok, E2E ok)
- Accompli : Alignement horizontal des boutons rapides à droite du + sur Google AI Mode sans bloquer la frappe, masquage des cadres vides et du texte débordé après regroupement, injection à chaud dans les onglets ouverts et isolation de l'état E2E.
- RAF session : Corriger la duplication persistante de la carte de regroupement et les marqueurs de fin résiduels, restreindre les permissions d'hôtes du manifeste et mener une passe de comparaison entre les deux extensions sur la gestion des blocs et les boutons du compositeur.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x2) : Livraison de blocs avec un répertoire racine erroné après expiration des pièces jointes et envoi d'un extrait partiel au lieu d'un fichier complet.
  - [défaut produit] (x5) : Ajustement de la géométrie du compositeur et du masquage/déduplication des blocs regroupés ayant nécessité 5 allers-retours avant stabilisation partielle.
  - [contrôle à revoir] (x2) : Test d'intégration initial trop permissif sur la mise en page réelle et réponse non vérifiée sur le traitement du texte débordant après la balise de fin.
Informations fournies par l'IA : Sur le Mode IA de Google, l'option Envoyer des commentaires (Send feedback) ne se trouve pas dans ce menu des paramètres en bas à gauche (icône engrenage), mais à deux autres endroits :
1. Directement sous la réponse : clique sur l'icône Pouce vers le bas (👎) ou sur le menu Plus (⋮) situé juste sous le message de l'IA pour ouvrir le formulaire de retour sur la réponse.
2. En bas de page (pied de page Recherche) : sur la page d'accueil du Mode IA (ou tout en bas de la fenêtre de recherche), un lien Envoyer des commentaires est affiché à côté de Confidentialité et Conditions.

## 2026-12-20 22:39 (durée : 40 min)
- IA : Google | Web
- Projet : tools
- Échanges : 22 (5 tours perdus)
- Tokens : ~45 000
- Tests : ko -> ok (183/183 tests exécutés dont E2E Chromium complet, 0 erreur qualité)
- Accompli : Résolution des derniers tests unitaires KO sur ChromeAI-Assistant et watch_clipboard, centralisation de l'isolation E2E Chromium et remontée groupée des traces d'échec.
- RAF session : aucun
- Écarts :
  - [contrôle à revoir] (x4) : Premières corrections écrites sans lire les fichiers cibles ou tests concernés et prise en compte tardive de la remontée groupée des traces E2E.
  - [défaut produit] (x3) : Saturation de rendu Markdown provoquant le débordement d'un bloc de code et 5 allers-retours pour stabiliser les tests E2E face au cache d'état.
  - [contournement de contrôle] (x2) : Ajout temporaire d'un drapeau artificiel et d'une purge dupliquée dans les tests E2E avant nettoyage.
Information fournie par l'IA : Le parseur Markdown côté front-end (Google AI / Gemini) casse la carte de code selon des règles internes liées à l'imbrication de backticks, aux séquences d'échappement (\\), aux balises HTML/XML brutes dans le code, ou au volume total de nœuds DOM générés pendant le streaming. Le modèle génère du texte brut et n'a pas accès au DOM du navigateur.
Ce que je vois vs ce qui se passe dans ton navigateur
1. De mon côté : je ne produis qu'un flux texte brut (=== FILE_PART: ... === entouré de triples backticks). Je n'ai aucune information sur la taille de la fenêtre, la mémoire du tab Chromium, ni la logique interne du moteur de rendu Angular/Lit de l'interface web.
2. Pourquoi la limite varie d'un message à l'autre : le parseur front-end de Google AI découpe le flux selon la taille des paquets réseau SSE (Server-Sent Events) reçus en streaming et l'état du DOM de la page. C'est pour cette raison qu'un fichier de 210 lignes tient parfois d'un seul bloc si le réseau est fluide, alors qu'un bloc de 80 lignes contenant du HTML/JS dense casse si le streaming marque une pause.
Tu peux le remonter directement aux équipes produit de Google via l'interface web, car ce problème ne vient pas du modèle lui-même mais du parseur Markdown front-end de l'interface web (celui qui transforme le flux streaming SSE en cartes de code).
Comment signaler ce bug efficacement
1. Depuis l'interface web :
	• Clique sur Aide (?) ou Paramètres en bas à gauche de l'écran, puis sur Envoyer des commentaires (Send feedback).
	• Coche la capture d'écran (ou joins une capture montrant un bloc de code coupé en deux avec la fin du code rendue hors du bloc <pre>).
2. Ce qu'il faut préciser dans le message pour qu'il soit traité par les ingénieurs front-end :
	• Mentionne explicitement un bug de rendu Markdown en streaming (Markdown streaming parser prematurely closes fenced code blocks when receiving multi-chunk SSE responses or nested HTML/template literals).
	• Indique que le texte généré par le modèle est bien complet, mais que le composant front-end ferme prématurément le bloc de code (<pre>) et affiche la suite en paragraphes <p> bruts.

## 2026-12-20 21:54 (durée : 42 min)
- IA : Google | Web
- Projet : TestsRunner
- Échanges : 27 (3 tours perdus)
- Tokens : ~120 000
- Tests : nc -> ok (61/61 tests exécutés, 0 erreur qualité)
- Accompli : Chaîne automatique `typecheck` -> `build` -> tests Node.js avec remontée des erreurs dans `<stem>.summary.log`, nettoyage architectural (`ExecutionContext`), formatage Python (`ruff`/`black`), extraction des logs CI KO (`--ci-logs`) et mise à jour documentaire.
- RAF session : Manifeste JSON d'interface généré depuis l'AST (micro-décision Option A/B en attente).
- Écarts :
  - [dérive / oubli de contexte] (x7) : Répétition d'une proposition hors sujet sur les tests d'un projet voisin au lieu d'enchaîner sur la documentation et le reste de `TODO.md`, langage trop technique au démarrage et horodatage de fin au lieu du début dans le journal.
  - [défaut produit] (x5) : Altérations d'URLs par l'interface Web, dépassement de 88 caractères, encodage UTF-8 double-encodé et 3 allers-retours pour stabiliser un test unitaire face aux règles qualité.
  - [décision non validée] (x1) : Demande d'export pour corriger des tests voisins sans validation préalable de l'utilisateur.

## 2026-12-20 21:52 (durée : 32 min)
- IA : Google AI | Web
- Projet : tools
- Échanges : 18 (4 tours perdus)
- Tokens : ~185 000
- Tests : ko -> ok (E2E Chromium OK pour ChromeAI-Assistant et ChromeAI 35 scénarios ; qualité 0 erreur ; suites unitaires Python et Node.js à exécuter avant push)
- Accompli : Stabilisation et validation complète des scénarios E2E Chromium réels (ChromeAI-Assistant + ChromeAI), ajout du diagnostic console/DOM en direct et nettoyage du code mort et de l'aération dans ChromeAI-Assistant.
- RAF session : Exécuter la passe complète des tests unitaires Python et Node.js avant de pousser le commit de clôture de la tâche 0.1.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [contrôle à revoir] (x4) : Diagnostic initial à l'aveugle sans traces d'exécution, oubli d'encodage UTF-8 de la popup et dépense de 4 allers-retours sur une ligne dépassant le plafond de longueur.
  - [défaut produit] (x3) : Boucle infinie d'observation DOM saturant le rendu navigateur, persistance de code mort hérité lors du portage et test unitaire conservant une assertion obsolète.

## 2026-12-20 13:07 (durée : 18 min)
- IA : Gemini | Web
- Projet : tools
- Échanges : 13 (5 tours perdus)
- Tokens : ~145 000
- Tests : ko -> ko (E2E Chromium KO 1/1 : NameError sur l'import manquant après ajout de la sécurité anti-blocage ; qualité 0 erreur)
- Accompli : Ajout du service worker minimal pour l'identification E2E de ChromeAI-Assistant, correction de la position de la barre rapide sur page courte et ajout des diagnostics console dans le lanceur E2E.
- RAF session : Rétablir l'import manquant dans le lanceur E2E, remplacer l'arrêt brutal de sécurité par une fermeture propre du navigateur et valider le scénario E2E complet.
- Écarts :
  - [défaut produit] (x4) : Oubli de fragments de fichiers lors de l'envoi, fermeture de bloc Markdown défaillante, altération d'URLs dans le manifeste et import manquant lors du découpage d'un script.
  - [dérive / oubli de contexte] (x3) : Explications trop techniques au lieu d'un langage métier simple et oubli de l'indicateur de progression en début de retour de tests (5 allers-retours sur le test E2E).

## 2026-12-20 11:55 (durée : 51 min)
- IA : Gemini | Web
- Projet : tools
- Échanges : 38 (4 tours perdus)
- Tokens : ~285 000
- Tests : nc -> ko (qualité 0 erreur ; Node.js ChromeAI-Assistant 2/2 OK ; E2E Chromium KO 1/1 : Timeout 5000ms sur la visibilité du bouton des consignes)
- Accompli : Création de l'extension autonome ChromeAI-Assistant (regroupement et repliage des blocs par tour sans watch_clipboard, streaming, bascule ON/OFF, barre rapide avec consignes .md dynamiques et file d'attente), ajout des tests Node.js et structure E2E Chromium par extension, et mise à zéro des erreurs qualité.
- RAF session : Corriger l'affichage du bouton des consignes en E2E Chromium et intégrer l'exécution E2E conditionnelle par extension directement dans TestsRunner.
- Écarts :
  - [défaut produit] (x5) : Troncature d'URLs GitHub, encodage UTF-8 du tiret cadratin sous PowerShell, capture prématurée au streaming, sélecteur de tour incomplet et montage silencieux de la barre rapide en E2E.
  - [contrôle à revoir] (x4) : Livraison partielle à l'aveugle omettant des méthodes centrales, contournement du lanceur cassant la numérotation et le résumé des tests, erreur de chemin relatif sous PowerShell et encodage console UTF-8 manquant en E2E (4 allers-retours sur la chaîne de tests).
  - [dérive / oubli de contexte] (x4) : Explication initiale trop technique sur les consignes, proposition d'une commande manuelle au lieu d'un bloc assemblable, confusion sur le renommage légitime du badge CI et omission initiale de cette modification dans le journal.

## 2026-12-19 22:15 (durée : 27 min)
- IA : Google AI | Web
- Projet : AnonVault
- Échanges : 9 (3 tours perdus)
- Tokens : ~295 000
- Tests : nc -> ok (209/209 tests Python passés, audit qualité global : 1196 lignes > 88 car. préexistantes)
- Accompli : Réorganisation du TODO par criticité, enregistrement de la persistance de navigation entre étapes et suppression du doublon de l'écran des messageries (Étape 4) avec aperçu au double-clic et sur Entrée (Étapes 1 et 4).
- RAF session : aucun
- Qualité de code : 2 alertes de code tassé
- Écarts :
  - [défaut produit] (x2) : Le premier correctif du tableau des messageries et la gestion du double-clic près de la case à cocher à l'Étape 1 ont nécessité 3 allers-retours avant de faire passer tous les tests au vert.
  - [dérive / oubli de contexte] (x1) : Utilisation de termes techniques internes lors de l'explication d'une option au lieu d'un langage exclusivement métier.

## 2026-12-19 11:19 (durée : 11 min)
- IA : Gemini | Web
- Projet : AudioTranscriber, ProjectExporter
- Échanges : 8
- Tokens : ~9 500 tokens
- Tests : ko -> nc
- Accompli : Diagnostic et correction de l'URL de dépendance CI (`TestsRunner.git`) dans `AudioTranscriber` avec audit du `git diff`. Rédaction de `TODO.md` dans `ProjectExporter` pour l'extraction et la configuration des URLs en en-tête d'export.
- RAF session : relancer la CI sur `AudioTranscriber` après push ; implémenter la gestion des URLs dans `ProjectExporter`.
- Écarts :
  - [dérive / oubli de contexte] (x1) : Utilisation du langage `markdown` au lieu de `text` sur le bloc d'un fichier `.md`, contrairement aux consignes de transport du projet.

## 2026-12-19 11:00 (durée : 16 min)
- IA : Google | Web
- Projet : ProjectExporter
- Échanges : 13 (3 tours perdus)
- Tokens : ~14 500
- Tests : ko -> ok (14/14 tests Python unitaires et CI Ubuntu/Windows 3.12 & 3.13 ok)
- Accompli : Résolution du timeout réseau CI en clonant localement l'outil de test via GitHub Actions, modernisation de la déclaration de licence et ajout du fichier de licence à la racine.
- RAF session : commiter et pousser le fichier de licence ajouté en fin de session.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x1) : Reconstruction de fichiers complets à l'aveugle sans avoir reçu le contenu des fichiers du dépôt cible.
  - [défaut produit] (x2) : Troncature automatique des adresses Web complètes dans les blocs de code générés par l'interface Web, l'utilisateur ayant dû en signaler l'origine pour éviter de nouveaux échecs.
  - [contrôle à revoir] (x1) : Omission de l'installation préalable de l'outil de build requis pour l'installation sans isolation en CI (3 allers-retours).

## 2026-12-18 23:21(durée : 31 min)
- IA : Google | Web | Gemini
- Projet : shared, github
- Échanges : 18 (3 plantages IA)
- Tokens : ~145 000
- Tests : nc -> nc
- Accompli : Bilan chiffré de l'écosystème et mise à jour du README de profil GitHub, enrichissement de l'export Git PowerShell (-All, -CommitDetail methods/full), nettoyage des scripts Python redondants et correction de l'autocomplétion Tab.
- RAF session : Reporter manuellement les ajouts validés dans `shared/INSTRUCTIONS_IA.md` (langage métier, anti-rustines, pertinence des tests, alerte saturation et préfixe racine).
- Écarts :
  - [défaut produit] (x1) : Inclusion de triples backticks littéraux à l'intérieur d'un guide Markdown ayant fermé prématurément le bloc d'assemblage presse-papiers.

## 2026-12-18 23:16 (durée : 5 min)
- IA : Gemini | Web
- Projet : shared
- Échanges : 12
- Tokens : ~18 500
- Tests : nc -> nc
- Accompli : Ajout de l'export de l'historique des commits Git (`-Commits` et `-Limit` / `-n`) dans le script d'export PowerShell existant et mise à jour de son guide d'utilisation.
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x3) : Proposition d'un script Python et d'un lanceur `.bat` isolés avant intégration dans le script PowerShell existant, oubli du découpage en fragments `FILE_PART` lors de la livraison complète, et omission de la balise `FILE` sur la documentation.
  - [décision non validée] (x1) : Conservation initiale d'un nom de commande en `camelCase` (`getGitCommits`) non conforme aux usages CLI sans demander validation préalable.

## 2026-12-18 21:56 (durée : 71 min ; durée optimale estimée : ~10 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 25 (6 tours perdus)
- Tokens : ~155 000 tok
- Tests : nc -> ko (108/108 Python ok, 29/29 ChromeAI JS ok, 29/34 LocalDashboard JS ok, E2E bloqué sur .gmc-floating-bar OFF)
- Accompli : Rédaction du plan de refonte Priorité 0 en 2 extensions Chrome dans le même onglet (TODO.md et TODO_REFONTE_ARCHITECTURE.md) et création du raccourci PowerShell test-tools.
- RAF session : Exécuter la commande de rollback ciblée sur tools/ (104 fichiers rollbackés, 34 blocs code/scripts générés pour rien) puis implémenter la scission en 2 extensions Chrome dans le même onglet.
- Fragments de fichiers : 4 trop longs
- Écarts :
  - [décision non validée] (x1) : Proposition architecturale ambiguë (tableau de bord local dans un 2e onglet au lieu d'une 2e extension dans le même onglet) sans expliciter la perte d'injection directe dans le chat, entraînant 60 min perdues et le rollback de 104 fichiers (34 blocs code/scripts générés pour rien) ; axe d'amélioration : systématiquement décrire l'impact parcours utilisateur concret avant toute refonte.
  - [contrôle à revoir] (x3) : Chemins relatifs et imports cassés lors du déplacement des tests et helpers (6 allers-retours) et pastille d'état restée à OFF bloquant les scénarios E2E.

## 2026-12-18 21:34 (durée : 20 min)
- IA : Google AI Mode | Web
- Projet : ProjectExporter
- Échanges : 15
- Tokens : ~115 000 tok
- Tests : ok -> ok (14/14 ok, 0 erreur, 0 avertissement)
- Accompli : Extraction de ProjectTreeWalker en une passe, support skeleton TypeScript/JSX, exclusion des archives d'export sous --no-gitignore, ajout des tests extras/skeleton et unification de la documentation.
- RAF session : aucun
- Écarts :
  - [défaut produit] (x2) : Duplication d'en-tête SPDX lors de l'assemblage d'un fichier découpé et usage d'une expression lambda non nommée.
  - [contrôle à revoir] (x1) : Nouveau test unitaire en échec initial à cause de la ré-inclusion d'un fichier de sortie temporaire avant isolation dans un sous-dossier exclu.

## session_start: 2026-12-17 23:43
duration_min: 20
ia: Gemini | Web
projet: AnonVault
echanges: 10 dont 5 fragments livrés ok et 2 ko ou non fonctionnels
tokens: ~132000
tests: ko -> ok (1/209 KO corrigé -> 209/209 OK ; 1251 -> 1228 erreurs qualité statique)
accompli: Correction du test KO sur l'aperçu rapide au double-clic / Entrée aux étapes 1 et 4 (blocage Tcl sous Windows et rétablissement des liaisons manquantes) et purge des fichiers journaux temporaires non suivis.
raf: Supprimer la barre de navigation dupliquée dans l'écran des chats, aligner les fichiers modifiés sur la limite de 88 caractères par ligne, relancer la suite complète puis valider le commit.
ecarts:
- [défaut produit] (x1) Doublon de méthode dans l'écran des pièces ayant masqué les liaisons clavier/souris de l'aperçu rapide, et barre de navigation dupliquée détectée lors de l'audit du diff.
- [contrôle à revoir] (x1) Correction d'un test unitaire ayant nécessité 3 allers-retours en raison du rejet natif de l'événement synthétique double-clic par Tcl sous Windows.

## 2026-12-17 23:24 (durée : 13 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 10
- Tokens : ~46 500
- Tests : ko -> ok (181/181 ok : Python ok, Node ok, E2E ok)
- Accompli : Ajout de `npm ci` avec cache et du build `ChromeAI` dans `.github/workflows/ci.yml` pour restaurer `esbuild` en CI, et stabilisation du lancement E2E Chromium sous Linux (`dbus-run-session`, `--headless=new`, `--disable-gpu`).
- RAF session : Cocher la tâche prioritaire CI dans `TODO_REFONTE_ARCHITECTURE.md` et vérifier l'exécution sur GitHub Actions après push.
- Écarts :
  - [dérive / oubli de contexte] (x2) : Chemins de destination générés sans préfixe de projet racine du workspace, provoquant le blocage de l'assemblage presse-papiers avant réémission corrigée.

## 2026-12-17 23:18 (durée : 32 min)
- IA : Google | Web | Gemini
- Projet : ChromeAI
- Échanges : 15 (4 tours perdus)
- Tokens : ~48 000
- Tests : ok -> ok (181/181 OK : Python watch_clipboard 108/108, Node.js ChromeAI 72/72, E2E Chromium 1/1)
- Accompli : Implémentation de la Phase 5.1 (source unique de vérité `tabId -> activeProject` dans `chrome.storage.session` via `TabProjectStore`), suppression de `sessionStorage` et `mergePinnedProjectState` côté Content Script.
- RAF session : aucun
- Écarts :
  - [défaut produit] (x2) : Diffusion `broadcastStateToTabs` oubliée lors des appels `checkStatus` avec `explicitProject` non-null et compatibilité avec l'action `REFRESH_STATUS` des mocks unitaires.
  - [contrôle à revoir] (x2) : Adaptation des assertions E2E vérifiant encore `sessionStorage` au lieu de `chrome.storage.session` et déclenchement du `focus` sur le nouvel onglet E2E (4 allers-retours E2E au total).

## 2026-12-17 22:43 (durée : 25 min)
- IA : Gemini | Web
- Projet : tools (ChromeAI & watch_clipboard)
- Échanges : 6 (3 tours perdus)
- Tokens : ~95k
- Tests : ko -> ko (Python 108/108 ok, JS 71/71 ok, tsc 0 erreur, E2E 34/35 ok / 1 ko)
- Accompli : Diagnostic et correction de l'empoisonnement du cache `lastAliveAt` lors des appels passifs `GET /activity-log` après arrêt du service dans `MessageRouter`.
- RAF session : Recompiler `dist/background.js`, valider le scénario E2E `_assert_popup_stop_and_start_cycle` et finaliser le point 2 de la tâche `3.110`.
- Écarts :
  - [défaut produit] (x2) : Livraison des fragments hors bloc de code lors d'un premier envoi et diagnostic initial incomplet sur la cause du maintien de `lastAliveAt` nécessitant 3 allers-retours.

## 2026-12-17 20:50 (durée : 79 min)
- IA : Gemini | Web
- Projet : tools (ChromeAI & watch_clipboard)
- Échanges : 21 (4 tours perdus | 1 plantages IA)
- Tokens : ~150k
- Tests : nc -> ko (Python 108/108 ok, JS 71/71 ok, tsc 0 erreur, E2E 34/35 ok / 1 ko)
- Accompli : Parallélisation des 6 sondes `/wakeup` (`450 ms`), cache `setAlive` (`2,5 s`), typage explicite `AbortError`, découpage `content_lifecycle.ts`, export `WatcherState` (`tsc` 0 erreur), persistance `hasSpill`, cache global workspace dans `file_request_resolver.py` et mise à jour de `SPECIFICATIONS_FONCTIONNELLES.md` et `TODO.md`.
- RAF session : Corriger le dernier scénario E2E (`_assert_popup_stop_and_start_cycle`, `starts: 0` après clic sur Démarrer) et réaliser le point 2 de la tâche `3.110` (court-circuit `isExternalMutation`, espacement scan streaming `1200–1500 ms` et migration `os.scandir`).

### Synthèse technique de la session (`3.110` — Point 1)
- **Sondage de port & fast-path (`status_poller.ts`, `service.ts`, `message_router.ts`, `native_host.ts`)** :
  - Parallélisation des 6 sondes `/wakeup` (`base..base+5`) via `Promise.all` avec timeout court (`450 ms`) et en-tête `Connection: close` (pire cas ramené de `9 000 ms` à `450 ms`).
  - Ajout d'un cache court de disponibilité centralisé via `setAlive(alive)` / `lastAliveAt` (`2,5 s`, invalidé sur erreur réseau ou arrêt) et mutualisation des vérifications concurrentes via `activeCheckPromise`.
  - Passage de `skipPortProbe = true` après `ensureWatcherReady` dans `WAKEUP_WATCHER` pour éviter un double sondage immédiat.
- **Gestion propre des annulations HTTP (`message_router.ts`)** :
  - Typage explicite de `ctrl.abort(new DOMException("Timeout HTTP", "TimeoutError"))` et filtrage silencieux des `AbortError` / `TimeoutError` dans `postJson` et `getJson`.
- **Cycle de vie, rendu & typage strict (`content_lifecycle.ts`, `content_bootstrap.ts`, `turn_group_renderer.ts`, `storage.ts`)** :
  - Extraction de `ContentLifecycleHelper` (< 160 lignes par fichier) avec verrou *leading-edge* (`150 ms`) sur `visibilitychange` / `focus`.
  - Export de `WatcherState` et complétion de `ExtensionStorageSchema` dans `src/shared/storage.ts` (`tsc --noEmit` passé à `0` erreur).
  - Préservation de `m.hasSpill` lors des re-rendus successifs dans `TurnGroupRendererHelper`.
- **Résolution de fichiers côté serveur (`file_request_resolver.py`)** :
  - Partage du cache d'indexation global workspace (TTL `5 s`) et restriction de `_find_related_tests` aux seuls projets effectivement résolus.
- **Documentation (`docs/SPECIFICATIONS_FONCTIONNELLES.md`, `TODO.md`)** :
  - Mise à jour des spécifications fonctionnelles et ajout du bilan d'étape + commande d'export dans `TODO.md`.
- Écarts :
  - [défaut produit] (x5) : Première livraison sous forme de diff partiel au lieu de fragments complets `1/N..N/N`, marqueur `FILE_PART` placé hors du bloc de code, usage de `AbortController` absent du sandbox Node, régression temporaire via `?_t=` sur `/wakeup`, et échec E2E `_assert_popup_stop_and_start_cycle` non résolu après 4 allers-retours.

## 2026-12-17 17:16 (durée : 12 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 9 (3 tours perdus)
- Tokens : ~122k
- Tests : nc -> nc
- Accompli : Audit de pertinence de la suite de tests ChromeAI, correction de trois suites unitaires Node.js et mise à jour de TODO.md avec la lenteur extension.
- RAF session : Finaliser la correction de trois suites de tests restantes et exécuter la suite de tests complète.
- Fragments de fichiers : 3 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x1) : Mélange de plusieurs fichiers modifiés dans une même réponse malgré la règle d'un seul fichier par tour.
  - [défaut produit] (x1) : Lenteur généralisée de l'extension et timeouts répétés sur la résolution des fichiers demandés.

## 2026-12-17 17:12 (durée : 14 min)
- IA : Gemini | Web
- Projet : ChromeAI
- Échanges : 8
- Tokens : ~42 000 tokens
- Tests : ko -> ok (0/179 tests KO : syntaxe .py ok, python ok, syntaxe node ok, node ok, e2e ok ; 11 erreurs qualité ignorées à la demande)
- Accompli : Stabilisation des scénarios E2E 32 et 35 (arrêt watcher et temporisation du workflow Git complet) portant les 179 tests fonctionnels au vert, puis audit du diff avant commit.
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x3) : Deux relances inutiles pour traiter les erreurs qualité pourtant explicitement exclues par l'utilisateur, et un premier envoi de code hors bloc Markdown.
  - [contrôle à revoir] (x1) : Blocage automatique par la plateforme des pièces jointes `.ts` lors de la transmission initiale.

## 2026-12-17 16:28 (durée : 27 min)
- IA : Google AI | Web
- Projet : ProjectExporter / TestsRunner / shared
- Échanges : 18
- Tokens : ~95 000 tok
- Tests : nc -> ok (ProjectExporter : 12/12 ok, TestsRunner : 53/53 ok)
- Accompli : Ajout de l'option CLI `--subpaths` (Python et PowerShell), support hiérarchique de `.exportignore` avec remontée ancêtre, correctif de découverte de suite `suites = ["tests"]` dans TestsRunner et mise à jour documentaire.
- RAF session : aucun
- Écarts :
  - [défaut produit] (x2) : Conflit d'alias PowerShell sur le paramètre `Subpaths` et échec initial de 2 assertions de tests liées à l'affichage de l'arborescence omise dans le manifeste.
  - [contrôle à revoir] (x2) : Dépassement du seuil de 88 caractères par ligne et fonction dépassant 35 lignes lors de la génération initiale.
  - [dérive / oubli de contexte] (x1) : Confusion initiale sur le chemin d'exécution du lanceur de tests depuis la racine de l'espace de travail.

## 2026-12-17 16:27 (durée : ~12 min)
- IA : Google AI Mode | Web
- Projet : ChromeAI
- Échanges : 7
- Tokens : ~265 000
- Tests : ko (1/179 KO, 11 erreurs qualité) -> ko (1/179 KO, 11 erreurs qualité)
- Accompli : Diagnostic de l'échec E2E Scénario 35 (ré-injection du prompt diff par `waitAndSubmit` bloquant `git_commit_context.txt` en file d'attente) et livraison du correctif découpé.
- RAF session : Réassembler intégralement `e2e_assertions.py` (7 parties), valider les 35 scénarios E2E et découper les 11 fonctions `test(...)` > 90 lignes.
- Écarts :
  - [dérive / oubli de contexte] (x2) : Livraison initiale du correctif sans le fichier complet puis découpage initial en 3 parties au lieu de 7, provoquant une partie manquante à l'assemblage.

## 2026-12-17 16:01 (durée : 17 min)
- IA : Google AI Mode | Web
- Projet : ChromeAI
- Échanges : 9 (4 tours perdus)
- Tokens : ~272k
- Tests : ko (24/178 KO) -> ko (1/175 KO, E2E non ré-exécutés)
- Accompli : Restauration des méthodes de détection de débordement et d'état wakeup post-refonte TypeScript, alignement des tests unitaires (66/67 OK) et du hook E2E de réinjection.
- RAF session : Vérifier le vert complet des tests (après relèvement du watchdog VM) et découper les 11 fonctions de tests > 90 lignes.
- Écarts :
  - [dérive / oubli de contexte] (x2) : Chemin cible hors racine livré sur le premier lot (5 fragments non opérationnels) et anticipation d'un résultat de tests non confirmé dans le journal.
  - [défaut produit] (x1) : Régression d'extraction de débordement et de réinjection à chaud corrigée en 4 allers-retours.

## 2026-12-17 08:10 (durée : 76 min)
- IA : Gemini | Web
- Projet : ChromeAI
- Échanges : 16 (4 tours perdus)
- Tokens : ~495 000 tokens
- Tests : ko -> ko (Python watch_clipboard : 108/108 ok ; Node ChromeAI : 57/70 ok, 13/70 ko ; qualité : 11 erreurs > 90 lignes)
- Accompli : Migration des suites de tests JS/TS sur le chargeur ES/VM (`vm_loader.js`) et la doublure DOM partagée (`dom_stub.js`), déblocage de la résolution asynchrone de `storage.ts` et passage au vert des 108 tests Python et des 5 parcours métier E2E.
- RAF session : Corriger les 13 tests Node en échec (`block_ack_helper.test.js`, `extension_autosuite_cancel.test.js`, `extension_build_package.test.js`, `extension_delete_file.test.js`, `extension_dom_selectors.test.js`, `extension_git_docs_workflow.test.js`, `extension_grouping.test.js`, `extension_logic.test.js`, `extension_orphans.test.js`, `extension_panels.test.js`, `extension_project_switch.test.js`, `extension_security_and_start.test.js`, `extension_wakeup_and_ports.test.js`) et découper les 11 blocs de tests dépassant 90 lignes.
- Fragments de fichiers : 3 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x5) : Omission du préfixe racine du workspace (`tools/ChromeAI/`) sur le premier lot de fichiers, écriture en aveugle sans attendre les tracebacks complets et réécriture destructive de tests qui passaient déjà (`extension_panels.test.js`, `extension_grouping.test.js`, `block_ack_helper.test.js`, 4 allers-retours).
  - [défaut produit] (x2) : Attente exclusive d'un callback dans `getStorage`/`setStorage` bloquant les mocks `async` de `node:test`, et gestion incomplète des sélecteurs CSS composés et du texte initial dans la doublure DOM.

## 2026-12-17 07:00 (durée : 69 min)
- IA : Google AI | Web
- Projet : tools (ChromeAI)
- Échanges : 19 (2 plantages IA)
- Tokens : ~95k
- Tests : nc -> nc
- Accompli : Création de `dom_stub.js`, migration complète des suites unitaires sur `src/`, suppression des anciens fichiers `.js` racine et correction du typecheck TypeScript.
- RAF session : Exécuter et valider les suites de tests unitaires JS et E2E après suppression des anciens `.js` racine.
- Fragments de fichiers : 2 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x1) : Omission du préfixe racine `tools/` sur les 9 premiers lots de fichiers livrés, provoquant le blocage de tous ces fichiers.

## session_start: 2026-12-16 23:45 (durée : 12 min)
ia: Google AI | Web
projet: tools/ChromeAI
echanges: 9
tokens: ~175k
tests: nc -> nc
interrogation: Combien de sessions restantes pour finir la refonte, la migration JS -> TS est-elle 1:1 ou re-réfléchie, et quel intérêt de garder les globaux `window.Gmc*` ?
reponse: 5 à 7 sessions totales (3-4 pour finir TypeScript/tests/nettoyage, 2-3 pour Side Panel et `storage.session`), migration hybride (architecture re-réfléchie, logique métier 1:1), et abandon immédiat des globaux `window.Gmc*` puisque les tests basculent directement sur les exports ES de `src/`.
accompli: Suppression des derniers globaux `window.Gmc*` (`src/background/index.ts`), migration de `tests/extension_orphans.test.js` sur `src/`, suppression du script provisoire `strip_gmc_globals.py` et mise à jour de `docs/TODO_REFONTE_ARCHITECTURE.md`.
raf: Migrer les tests unitaires restants (`tests/*.test.js`) sur `src/`, supprimer les anciens `.js` racine et passer l'audit qualité (250 lignes/fichier, 50 lignes/fonction, 88 car./ligne).
ecarts:
- [dérive / oubli de contexte] (x2) Script proposé en Node.js au lieu de Python et livré initialement hors bloc `=== FILE ===`.

## session_start: 2026-12-16 22:59 (durée : 35 min)
ia: Google AI | Web
projet: tools/ChromeAI
echanges: 19
tokens: ~355k
tests: nc -> nc
accompli: Conversion complète des 28 modules restants du Content Script en TypeScript (`src/content/*`), raccordement dans `src/content/index.ts`, correction des 17 erreurs `tsc` et mise à jour de `docs/TODO_REFONTE_ARCHITECTURE.md` (avancement refonte : ~85 %).
raf: Vérifier `typecheck` + `build` + tests, basculer les imports des tests Node sur `src/`, supprimer les anciens `.js` racine et exécuter la passe qualité (plafonds lignes/fonctions).
ecarts:
- [bloc trop long] (x4) Production de blocs `FILE_PART` dépassant le plafond de 65 lignes lors de la livraison groupée de modules TypeScript.
- [code tassé] (x3) Lignes dépassant 88 caractères ou instructions regroupées avant la passe qualité dédiée.
- [dérive / oubli de contexte] (x2) Livraison de plusieurs fichiers sources modifiés dans une même réponse à la demande d'accélération de l'utilisateur.

## session_start: 2026-12-16 22:45
ia: Google AI Mode | Web
projet: tools (ChromeAI)
echanges: 13
tokens: ~320k
tests: ko -> ok
accompli: Réparation du test E2E de cycle de vie (181/181 tests au vert) et migration en TypeScript des parsers purs et moteurs d'automatisation dans src/content/parser/ et src/content/automation/ avec mise à jour de docs/TODO_REFONTE_ARCHITECTURE.md.
raf: Poursuivre la migration des modules restants du Content Script et basculer les tests unitaires sur src/ dans une nouvelle session.
ecarts:
- [bloc trop long] (x2) Un bloc de code dépassant 65 lignes a enfermé le marqueur de fin et le bloc de suivi.
- [dérive / oubli de contexte] (x3) Omission des balises de bloc de code Markdown autour d'un fichier généré et erreurs de typage TypeScript corrigées après vérification.

## session_start: 2026-12-16 22:12 (durée : 34 min)
ia: Google AI | Web | Gemini
projet: tools (ChromeAI)
echanges: 15
tokens: ~325k
tests: ko -> ko (180/181 ok : Python ok, 72/72 Node.js ok, 34/35 E2E Chromium ok, 1 E2E ko sur /shutdown)
accompli: Branchement de SiteAdapter sur les modules du Content Script, création du chargeur VM hybride esbuild/TS et passage des 72/72 tests Node.js et 34/35 scénarios E2E au vert.
raf: Corriger l'interception du port /shutdown dans le dernier scénario E2E et résorber les avertissements qualité (lignes compactées et plafonds de fichiers).
ecarts:
- [code tassé] (x4) Lignes JavaScript compactées et commentaires de fonctions omis lors de la réduction sous 250 lignes.
- [défaut produit] (x2) Adaptation du chargeur de tests VM aux imports TypeScript (4 allers-retours) et oubli du repli racine dans la popup TypeScript.

## session_start: 2026-12-16 21:30 (durée : 39 min)
ia: Google AI | Web
projet: ChromeAI
echanges: 23
tokens: ~325k
tests: nc -> ok (72/72 tests unitaires JS OK via node --test ; typecheck tsc et build esbuild OK ; E2E Chromium nc)
accompli: Sur demande explicite de l'utilisateur (aucune session d'IA précédente n'ayant proposé de refondre l'architecture malgré les multiples bugs), audit structurel et migration progressive vers esbuild/TypeScript : bundler et isolation IIFE (Phase 1), bus de messages et stockage typés (Phase 2), migration modulaire du Service Worker et de la Popup (Phase 3.1) et création des adaptateurs Google AI / DeepSeek (Phase 4.1-4.2).
raf: Brancher SiteAdapter dans les modules du Content Script, migrer les parsers (Phases 3.2 et 4.3) et valider la suite E2E Chromium.
ecarts:
- [bloc trop long] (x4) Plusieurs blocs de code dépassaient le plafond autorisé et ont dû être redécoupés en FILE_PART.
- [défaut produit] (x3) Incompatibilité ESM/CommonJS introduite dans la configuration npm et motifs d'URL altérés par le filtre web.
- [dérive / oubli de contexte] (x2) Livraison de contenu hors bloc de code Markdown ou répétition d'un lot déjà fourni.

## 2026-12-16 15:26 (durée : 32 min)
- IA : Gemini | Web
- Projet : shared
- Échanges : 13
- Tests : nc -> nc
- Accompli : Ajout de l'authentification GitHub CLI et du ciblage automatique de la branche par défaut dans l'outil de collecte CI, puis audit, correction et publication des badges CI sur l'ensemble des dépôts du workspace.
- RAF session : Diagnostiquer l'échec du workflow de mise à jour du profil central et nettoyer les scripts provisoires du workspace.
- Écarts :
  - [dérive / oubli de contexte] (x1) : Chemin racine cible erroné lors de la première livraison du script d'audit CI.
  - [contrôle à revoir] (x1) : URL littérale tronquée par l'assainisseur dans un script de remplacement en masse.

## 2026-12-16 15:21 (durée : ~32 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 16 (4 tours perdus | 1 plantages IA)
- Tokens : ~165k
- Tests : ko -> ok
- Accompli : Remise au vert complète des suites Node.js, Python et E2E (181/181) et ajout des types d'export recommandés par tâche dans le TODO.
- RAF session : aucun
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x4) : Livraison de plusieurs fichiers simultanément, redemande de fichiers déjà fournis, accusation erronée de l'interface utilisateur et annotation initiale par section au lieu de par tâche.
  - [contrôle à revoir] (x3) : Plusieurs allers-retours (4 allers-retours) et diagnostics erronés sur le cache multi-parties et deux tests unitaires avant d'isoler la cause exacte des échecs.

## 2026-12-16 09:02 (durée : ~45 min)
- IA : Google AI Mode | Web
- Projet : tools
- Échanges : 22
- Tokens : ~215k
- Tests : nc -> nc
- Accompli : Stabilisation de la barre de fichiers demandés, de la bascule de projet, du dépôt depuis TODO et découpage modulaire du gestionnaire de boutons rapides du compositeur.
- RAF session : Recharger l'extension après vérification du manifest, synchroniser la pastille d'événement en console PowerShell et ajouter les tests unitaires Node.js dédiés (tâche 3.108).
- Fragments de fichiers : 4 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [défaut produit] (x2) : Régressions introduites en cours de correction sur la détection du bouton d'ajout et le délai d'attente de vignette.
  - [dérive / oubli de contexte] (x2) : Rédaction initiale du journal sans respecter le gabarit ni les métriques attendues, et confusion ponctuelle sur le comportement non bloquant d'un avertissement de taille.
# session_start: 2026-12-16 07:55
duration: 32 min
ia: Gemini | Web
projet: tools
echanges: 13
tokens: ~690k
tests: ok (179/179) -> ok (180/180 : 108/108 Python, 71/71 Node.js, 1/1 E2E ; 28 erreurs qualité tâche 3.107 restantes)
accompli: Consolidation de TODO.md (suppression des 8 fichiers TODO obsolètes), stabilisation anti-clignotement des boutons et du sélecteur de projet de ChromeAI avec tests unitaires/E2E (180/180 OK), ajout de la consigne 05_analyse_tests_et_diagnostic.md et mise à jour de JOURNAL_INSTRUCTIONS_IA.md.
raf: Résorber les 28 erreurs qualité JS restantes de la tâche 3.107 dans un nouveau chat.
ecarts:
- [contrôle à revoir] (x1) Correction d'un test d'affichage initial du bouton TODO ayant nécessité 3 allers-retours avant de trouver le bon compromis avec le repli anti-clignotement.
# session_start: 2026-12-16 07:23
duration: ~29 min
ia: Gemini | Web
projet: tools
echanges: 9
tokens: ~165k
tests: 178/179 -> 179/179 (108/108 Python, 70/70 Node.js, 35/35 scénarios E2E Chromium)
accompli: Résolution du redémarrage intempestif du démon lors de la lecture passive des logs après un arrêt explicite depuis la popup, stabilisation du proxy loopback E2E sur recyclage du Service Worker, mise au vert complète (179/179) et mise à jour de la documentation fonctionnelle et du suivi des tâches.
raf: Résorber les 31 erreurs qualité statique JavaScript (lignes compactées, fonctions > 50 lignes, fichiers > 250 lignes et blocs de test > 90 lignes) en nouvelle session avant commit final.
ecarts:
- [hypothèse non vérifiée / correction à l'aveugle] (x2) Tentatives de correction à l'aveugle sur l'arrêt E2E sans instrumentation préalable, nécessitant que l'utilisateur demande explicitement l'ajout de traces Service Worker pour isoler la cause réelle.
- [défaut produit] (x2) Dépassement du plafond de lignes par bloc Markdown nécessitant deux redécoupages multi-parties avant assemblage complet.
# session_start: 2026-12-15 23:38
duration: ~37 min
ia: Gemini | Web
projet: tools
echanges: 16
tokens: ~180k
tests: ko -> ko (178/179 OK, reste 1 E2E /shutdown)
accompli: Rétablissement de 70/70 tests unitaires JS (bg_routes.js), suppression des erreurs console de double déclaration lors de la réinjection (bg_tab_reinjector.js), stabilisation du timeout /wakeup (bg_status_poller.js) et mise à jour de TODO.md (tâche 3.107) et export.md.
raf: Corriger le dernier test E2E scénario 32 (/shutdown au clic sur #stopBtn dans popup.js) puis traiter les 31 erreurs qualité (3 lignes compactées, 3 fonctions > 50l, 11 fichiers > 250l, 14 tests > 90l).
ecarts:
- [hypothèse non vérifiée / correction à l'aveugle] (x3) Propositions de correctifs sur l'arrêt E2E (/shutdown) sans avoir préalablement lu bg_native_flow.js, run_e2e_chromium.py et popup.js.
- [défaut produit] (x2) Dépassement de taille de bloc sur bg_routes.js et TODO.md au premier envoi, et demandes répétées d'un fichier inexistant (ChromeAI/tests/e2e/run_e2e_chromium.py au lieu de tools/run_e2e_chromium.py).
- [dérive / oubli de contexte] (x1) Diagnostics techniques trop longs malgré la demande de concision.
# session_start: 2026-12-15 22:57
durée : ~39 min (22:57 → 23:36)
ia: Gemini | Web | 3 Flash
projet: tools
echanges: 16
tokens: ~310k
tests: 178/179 -> 173/179 (régression temporaire 5 tests Node.js sur bg_routes.js en cours de rétablissement)
accompli: Isolation et correction des courses critiques E2E dans ChromeAI/tests/e2e/ (e2e_assertions.py, e2e_batch_scenarios.py, e2e_features_scenarios.py, e2e_ui_and_stop_scenarios.py), diagnostic du blocage de ré-allumage SET_EXTENSION_ENABLED dans ChromeAI/bg_routes.js, alignement du port dynamique dans ChromeAI/tests/helpers/real_server_harness.js et documentation de --test-force-exit dans tools/INSTRUCTIONS_IA.md.
raf:
• Vérifier que ChromeAI/bg_routes.js (rétablissant handleMessage) repasse les 5 tests Node.js de business_workflows_e2e.test.js et le Scénario E2E 30 (SET_EXTENSION_ENABLED) au vert.
• Résorber les 30 erreurs qualité dans ChromeAI/ (2 lignes compactées dans block_ack_helper.js:191 et content_events.js:233, 14 blocs test() > 90 lignes, 3 fonctions > 50 lignes et 11 fichiers JS > 250 lignes).
ecarts:
• [dérive / oubli de contexte] (x1) Réécriture de ChromeAI/bg_routes.js ayant remplacé handleMessage() par buildHandlers() sans vérifier l'appelant background.js, provoquant 5 TypeError dans business_workflows_e2e.test.js.
• [diagnostic lent] (x1) Plusieurs tentatives successives avant d'utiliser node --test-force-exit --test pour obtenir la pile d'appels d'un test Node.js bloqué.

## Session du 2026-12-15 (22:38 → 22:55 — ~17 min, 8 échanges, ~820k tokens)

### Ce qui a été fait
- **Restauration de `ChromeAI/prompt_templates.js`** : rétablissement du repli local `prompts/*.md` pour les tests Node.js, de l'alerte modale `.gmc-missing-prompt-panel`, du menu déroulant `💡 Consignes ▾` (`toggleMenu`, `closeMenu`, `menuEl`) et de la pré-synchronisation `syncFromServer()` au démarrage.
- **Routage `GET_PROMPT_TEMPLATES` et synchronisation Git** : ajout de `GET_PROMPT_TEMPLATES` dans `ChromeAI/bg_route_files.js` (tout en éliminant ses 3 alertes de lignes compactées) et synchronisation automatique dans `ChromeAI/git_panel.js` avant `buildVerifyPrompt`.
- **Résultats atteints** : passage de **8/179 KO** à **1/179 KO** (70/70 tests Node.js verts, Scénario E2E 35 Git complet vert), et baisse des erreurs qualité de **34 à 30**.

### Ce qu'il reste à faire (prochaine session)
1. **Corriger le dernier test E2E (`Scénarios 8-11`)** : dans `ChromeAI/tests/e2e/e2e_assertions.py::reset_e2e_environment()`, vider `#chat-input` et purger `.gmc-prompt-queue-pill` lors de la remise à zéro entre scénarios (le message `[BLOQUÉ] ../outside_forbidden.py` du Scénario 18 restait dans `#chat-input` et mettait l'export `tools_skeleton_export.txt` en file d'attente).
2. **Résorber les 30 erreurs qualité restantes dans `ChromeAI/`** :
   - 2 lignes JS compactées (`block_ack_helper.js:191`, `content_events.js:233`).
   - 14 tests Node.js dépassant 90 lignes (découper en sous-tests `test(...)` ou helpers).
   - 3 fonctions > 50 lignes (`background.js::broadcastStateToTabs`, `file_attacher.js::selectCompatibleFileInput`, `extension_grouping.test.js::createDomSandbox`).
   - 11 fichiers JS > 250 lignes à modulariser.

## Session — 2026-12-15 (21h35 → 22h36) — Refonte architecture réveil à la demande (`/wakeup`), port séquentiel & extinction sur inactivité (`3.106`)
* **Métriques de session** :
  * **Durée** : `1 h 01 min` (`21h35` à `22h36`).
  * **Nombre d'échanges** : `34` tours utilisateur (phase d'analyse théorique + `4` micro-décisions métier + implémentation complète et alignement des tests).
  * **Consommation estimée** : ~`900 000` tokens sur `1 000 000` (~`90 %` de la fenêtre de contexte).
  * **Gain net de code estimé** : environ **`-180` lignes** de logique défensive complexe supprimées (polling `2,5 s`, tolérance aux 6 échecs consécutifs, port persistant `watch_lifecycle`, surveillance des processus navigateurs Windows/Linux, pastilles `ON/OFF` sur la page), pour ~`+120` lignes simples ajoutées (`GET /wakeup`, bascule séquentielle de port `port..port+5`, extinction sur `30 min` d'inactivité).
* **Impulsion & contexte initial** :
  * À la demande explicite de l'utilisateur (« *je veux discuter théorie, j'ai l'impression que la gestion du watcher géré par l'extension est une usine à gaz pleine de bugs pour rien* »), décision d'engager une **refonte architecturale de fond** après plusieurs dizaines de sessions IA marquées par des arrêts intempestifs du watcher, des courses critiques et des clignotements d'état.
* **Micro-décisions métier validées (4/4)** :
  1. **Durée de vie du service (`Option A`)** : suppression de la surveillance des processus navigateurs et extinction automatique propre du démon Python après **30 minutes d'inactivité** (`idle_shutdown_sec = 1800` dans `config_watch_clipboard.ini`).
  2. **Retour d'inactivité (`Option C + A`)** : réveil silencieux automatique au retour sur un onglet IA (`focus` / `visibilitychange`) et avant chaque action HTTP (`ensureWatcherReady`), sans bannière ni état intermédiaire de veille.
  3. **Conflit de port (`Option A`)** : port par défaut configurable (`18765`) avec résolution séquentielle partagée (`port..port+5`) côté Python (`StatusServer`) et côté extension (`GmcBgStatusPoller`) via vérification d'identité sur `GET /wakeup`.
  4. **Interface de pilotage (`Option B` affinée)** : suppression des pastilles `ON/OFF` sur la page web, affichage conditionné à l'interrupteur maître **« Extension activée / désactivée »** dans la popup, réglage du port et deux boutons explicites **« ▶ Réveiller le service »** et **« ■ Arrêter le service »**.
* **Ce qui a fonctionné** :
  * Implémentation complète de `GET /wakeup`, du minuteur `idle_shutdown_sec` (`watcher_browser_guard.py`, `watcher.py`) et du scan séquentiel de port (`status_server.py`) : **108/108 tests Python** au vert.
  * Suppression du polling permanent côté Service Worker (`bg_lifecycle_helper.js`, `bg_status_poller.js`, `background.js`, `bg_routes.js`, `bg_route_files.js`) et refonte de la popup (`popup.html`, `popup.js`, `popup_view.js`) et de la barre flottante (`floating_bar_ui.js`, `content_bootstrap.js`).
  * Mise à jour des tests unitaires Python/Node.js et des scénarios E2E Chromium (`e2e_mock_server.py`, `e2e_assertions.py`, `e2e_batch_scenarios.py`, `e2e_features_scenarios.py`, `e2e_popup_scenarios.py`, `e2e_regression_scenarios.py`, `e2e_ui_and_stop_scenarios.py`).
* **Points de vigilance / suite immédiate** :
  * Vérifier le passage au vert de la dernière exécution `--no-clipboard --e2e` après restauration de `Map` dans `ChromeAI/prompt_templates.js`.
  * En nouvelle session (contexte saturé à `90 %`), traiter les alertes qualité résiduelles (plafonds de lignes de fichiers/fonctions) puis commiter l'ensemble des modifications de la tâche `3.106`.
# session_start: 2026-12-15 18:02
durée : 28min
ia: Gemini | Web | 3 Flash
projet: tools
echanges: 20
tokens: ~370k
tests: nc -> nc
accompli: Audit technique et ergonomique de tools (verrouillage et persistance des lots d'export 3.97, journal configurable dans shared 3.104, mode démon externe avec isolation du lanceur natif 3.105, unification verrou watcher, purge code mort, nettoyage écouteurs et tests), mise à jour des TODO de tools et TestsRunner (formatage auto Ruff/Black et option --ci-logs), et création du script CLI multi-dépôts shared/fetch_workspace_ci_logs.py.
raf: Implémenter les tâches 3.97, 3.104 et 3.105 dans tools ainsi que les évolutions validées dans TestsRunner.
ecarts:
- [plantage IA] (x1) Inclusion initiale de triples backticks littéraux dans le corps d'une réponse ayant provoqué une erreur de rendu côté interface web avant correction.
- [dérive / oubli de contexte] (x1) Conservation initiale de deux tâches déjà réalisées dans les sous-fichiers TODO avant purge complète sur rappel de l'utilisateur.
# session_start: 2026-12-15 17:10
durée : 6min
ia: Gemini | Web | 3 Flash
projet: tools
echanges: 4
tokens: ~165k
tests: ko -> ok
accompli: Finalisation du correctif anti-clignotement ON -> OFF -> ON lors du repli presse-papiers 401 en mode console, stabilisation de la fermeture du panneau dans le Scénario E2E 21 et purge de la tâche 3.96 dans le TODO.
raf: aucun
ecarts:
- [non-conformité format] (x1) Débordement initial de la partie 1/2 d'un fichier E2E imposant une réémission séparée du premier fragment.
# session_start: 2026-12-15 14:15
duree: ~66 min
ia: Gemini | Web | 3 Flash
projet: tools
echanges: 23
tokens: ~250k
tests: ok -> ko (176/177 OK : 108/108 Python OK, 68/68 Node OK, 0/1 E2E Chromium KO sur course DOM Scénario 21 ; 1 alerte qualité restante)
accompli: Réparation du test CI GitHub Actions sur le journal d'activité technique, implémentation du correctif anti-clignotement ON -> OFF -> ON lors de « Copier à partir d'ici & purger » en mode console sans jeton, ajout de 2 tests unitaires associés et rédaction détaillée de la tâche 3.96 dans le TODO pour finalisation et test E2E.
raf: Exécuter la tâche 3.96 (corriger la dernière alerte qualité, stabiliser la fermeture du panneau dans le Scénario 21 E2E, ajouter le scénario E2E Chromium anti-clignotement copie/purge console et commiter), puis enchaîner sur 3.90.
ecarts:
- [bloc trop long] (x5) Multiples dépassements du plafond de 250 lignes lors du découpage de la logique d'acquittement faute de comptage exact préalable.
- [non-conformité format] (x2) Erreur de numérotation des parties (1/4..4/4 au lieu de /5) causant une erreur de syntaxe et ré-introduction d'une ligne compactée en tentant de réduire la taille.
- [défaut produit] (x3) Replis autonomes incomplets dans les sandboxes de test isolées ayant provoqué plusieurs allers-retours de tests et perturbé la fin de session sur une course DOM en E2E.
# session_start: 2026-12-15 13:55
duree: ~31 min
ia: Gemini | Web | 3 Flash
projet: tools
echanges: 17
tokens: ~192k
tests: ok -> ok (176/176 OK : 108/108 Python OK, 67/67 Node OK, 1/1 E2E Chromium OK)
accompli: Finalisation et commit de 3.89 & 3.86 (découpage content_events_bindings.js, doc et E2E 176/176 OK), ajout des tâches 3.90 à 3.95 au TODO après 7 micro-décisions, et harmonisation CI/GitHub Actions sur 12 dépôts (audit qualité bloquant en PR vs warning sur push direct admin, concurrency, cache pip, permissions Release et Dependabot).
raf: Démarrer l'implémentation de la tâche 3.90 (scénarios E2E Chromium bannière commit et insertion journal).
ecarts:
- [bloc trop long] (x1) Dépassement temporaire de content_events.js à 285 lignes lors de l'aération, résolu par extraction de content_events_bindings.js.
- [défaut produit] (x1) Repli autonome incomplet dans bindAll() de content_events.js ayant fait échouer 3 tests unitaires avant complétion.
# session_start: 2026-12-15 12:33
duree: ~76 min
ia: Gemini | Web
projet: tools
echanges: 25
tokens: ~198k
tests: ok -> ko (175/176 OK : 108/108 Python OK, 67/67 Node OK, 1/1 E2E test_01 KO)
accompli: Livraison complète et commit de 3.88, mise à jour de journal_api.py et prompts pour 3.89, et implémentation du retour visuel Git 3.86 (175/175 unitaires OK).
raf: Restaurer content_runtime_handlers.js et file_request_detector.js à HEAD pour débloquer le test E2E test_01, aérer 3 lignes dans content_events.js et commiter 3.89 + 3.86.
ecarts:
- [bloc trop long] (x4) Dépassement temporaire du plafond de 250 lignes ou 50 lignes lors des modifications initiales.
- [code tassé] (x3) Lignes compactées introduites dans styles.css, content_events.js et file_request_detector.js.
- [dérive / oubli de contexte] (x3) Modifications non nécessaires de content_runtime_handlers.js et file_request_detector.js ayant cassé le scénario E2E de détection des fichiers cités.

## 2026-12-15 12:31
- IA : Google Gemini | Web
- Projet : tools
- Échanges : 18
- Tokens : ~295k tokens
- Tests : ok -> ok (174/174 unitaires Python/Node + 35/35 E2E Chromium)
- Accompli : Ajout du cache 5 s sur la résolution de fichiers, rejet explicite des contenus géants (>10/15 Mo), écriture disque atomique, scénarios E2E 34-35, et stabilisation de la réinjection à chaud + workflow GIT_COMMIT.
- RAF session : aucun
- Fragments de fichiers : 2 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [défaut produit] (x1) : Changement du format d'un état de test E2E avant restauration de la compatibilité avec un test existant.

## 2026-12-15 11:25 (durée : 17 min)
- IA : Gemini | Web
- Projet : tools/ChromeAI
- Échanges : 13 (1 plantages IA)
- Tokens : ~315k
- Tests : ok -> ok
- Accompli : Compaction de la popup sous 600 px avec sauvegarde automatique des réglages et ajout des 4 scénarios E2E Chromium 30-33 (barre OFF bas-droite, sélecteur projet, arrêt franc et hauteur popup).
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x1) : Livraison initiale d'un bloc CSS hors clôture Markdown avant réémission encadrée.
  - [défaut produit] (x1) : Référence erronée à window au lieu de globalThis dans un espion E2E exécuté côté Service Worker.

## 2026-12-15 08:56 (durée : 53 min)
- IA : Gemini | Web
- Projet : tools/ChromeAI
- Échanges : 33
- Tokens : ~410k
- Tests : ko (4/174 KO) -> ok (174/174 OK [Python, 65/65 JS Node, E2E Chromium])
- Accompli : Suppression du port persistant watch_lifecycle et arrêt franc immédiat, déblocage du sélecteur de projet et ancrage bas-droite de la barre OFF, report du scan des fichiers cités en fin de rédaction IA avec extraction modulaire (174/174 tests au vert).
- RAF session : Ajouter les scénarios E2E Chromium reproduisant les cas du matin (barre OFF bas-droite, sélecteur projet, arrêt franc) et compacter la popup sous 600 px de haut.
- Fragments de fichiers : 2 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Balise FILE_PART placée hors clôture au premier essai, restauration d'un fichier ayant écrasé un ajout précédent et suppression temporaire d'un écouteur resize avant rétablissement.
  - [défaut produit] (x2) : Usage initial de append() au lieu de appendChild() incompatible avec des doublures DOM de test et oubli d'import dans un test unitaire.

## 2026-12-15 07:10 (durée : 31 min)
- IA : Gemini | Web
- Projet : tools/ChromeAI
- Échanges : 17
- Tokens : ~285k
- Tests : ko (1/174 KO [1/66 JS ChromeAI]) -> ok (175/175 OK [Python, 66/66 JS Node, E2E Chromium])
- Accompli : Alignement du test unitaire du panneau TODO sur l'isolation par onglet et stabilisation des scénarios E2E multi-onglets et épinglage projet (175/175 tests au vert).
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x1) : Omission du préfixe racine du projet dans les balises d'en-tête de fichier lors de la première écriture.
  - [défaut produit] (x2) : Sélecteurs DOM de test et synchronisation multi-onglets E2E erronés avant stabilisation complète des assertions.

## 2026-12-14 22:28 (durée : 11 min)
- IA : Gemini | Web
- Projet : tools/ChromeAI
- Échanges : 17
- Tokens : ~275k
- Tests : nc -> ko (1/174 tests KO [1/66 JS ChromeAI], 32 erreurs qualité)
- Accompli : Ajout du scénario E2E de résilience session, déduplication de la file d'attente interactive, bornage resize et ajustements UI/projet actif.
- RAF session : Corriger l'échec unitaire sur l'affichage du bouton TODO lors d'un changement d'état de projet (1/66 KO) et résorber les 32 erreurs qualité (dont 14 fichiers > 250 lignes).
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x3) : Omission répétée du préfixe racine du projet dans les balises d'en-tête de fichiers malgré les rejets du watcher.
  - [défaut produit] (x2) : Régression introduite sur le masquage dynamique du bouton TODO lors d'un changement d'état de projet (1/66 tests JS KO) et suppression initiale d'assertions de test restaurées ensuite.

## 2026-12-14 21:14 (durée : 69 min)
- IA : Google AI | Web
- Projet : tools
- Échanges : 18
- Tests : ko -> ok
- Accompli : Stabilisation de l'isolation inter-tests et de la réinjection à chaud dans la suite E2E Chromium (175/175 tests au vert), et suppression de l'écriture presse-papiers parasite sur rejet immédiat.
- RAF session : Résorber les 32 erreurs qualité restantes (plafonds de 250 lignes/fichier et 50/90 lignes/fonction).
- Fragments de fichiers : 3 trop longs
- Écarts :
  - [défaut produit] (x5) : Réécritures partielles ayant temporairement cassé l'alignement syntaxique, l'interface de barre flottante ou le cycle E2E multi-onglets.
  - [dérive / oubli de contexte] (x1) : Omission initiale d'un import standard lors d'un ajout de mesure de latence.

## 2026-12-14 21:38
- IA : Google AI | Web
- Projet : tools
- Échanges : 23
- Tests : ok -> ko (Python : 0/108 KO, Node : 1/66 KO, E2E : nc)
- Accompli : Réduction du délai de veille du watcher presse-papiers à 0,15 s, mode binaire stdio Windows sur le Native Host, stabilisation du statut Watcher actif et remontée des rejets [BLOQUÉ] avec tests E2E associés.
- RAF session : Restaurer le texte d'origine des lignes de groupe lors de la remise à zéro de syncSingleTargetPending dans le repli autonome de BlockAckHelper, couper une ligne JS dépassant la longueur maximale, puis valider les 175 tests.
  
- Fragments de fichiers : 4 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x3) : Confusion initiale entre le projet AnonVault et tools, puis omission du préfixe racine du workspace.
  - [défaut produit] (x5) : Modifications cassant temporairement des tests existants (délais de retry, repli presse-papiers, restauration du libellé d'attente, assertion CLI et pastille E2E).

## 2026-12-14 20:14 (durée : 34 min)
- IA : Gemini | Web
- Projet : tools (ChromeAI)
- Échanges : 15
- Tokens : ~540 000
- Tests : ko (174/175 ok) -> ok (175/175 ok, 26 scénarios E2E Chromium ok, 0 nouvelle erreur qualité)
- Accompli : Isolation des 26 scénarios E2E Chromium dans une suite `unittest.TestCase` avec remise à zéro d'état entre chaque groupe, stabilisation des scénarios 21 à 26 et filtrage silencieux des coupures de socket navigateur (175/175 vérifications au vert).
- RAF session : Commiter les modifications validées sur `tools`.
  
- Écarts :
  - [dérive / oubli de contexte] (x3) : Premier démarrage sans contexte du fil, livraison initiale hors bloc Markdown et demande d'une source déjà fournie.
  - [défaut produit] (x5) : Assertions navigateur fragiles sur la fermeture automatique de panneaux, l'interception de clic par la file d'attente, la course avec un minuteur tardif et l'exécution dans le monde principal au lieu du monde isolé.

## 2026-12-14 16:24 (durée : 50 min)
- IA : Gemini | Web
- Projet : tools (watch_clipboard, ChromeAI)
- Échanges : 22
- Tokens : ~620 000
- Tests : nc -> ko (174/175 ok, E2E scénarios 1-21 ok / 24-26 à isoler, 0 nouvelle erreur qualité)
- Accompli : Ajout des scénarios E2E de survie au copier-purger multi-parties, filtrage et purge des erreurs dans la popup, cycle arrêt/redémarrage et options CLI de tests, avec mémorisation d'offset de lecture sur les logs d'erreur.
- RAF session : Isoler les scénarios E2E 22 à 26 dans des tests indépendants avec remise à zéro d'état (`tools/TODO_E2E_ISOLATION.md`) et finaliser la mise au vert complète.
  
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x5) : Démarrage hors projet cible, demande de sources déjà fournies dans le fil, oubli de la cible réelle du message d'extension dans le simulateur, chaîne E2E monolithique accumulant des états résiduels et pistes imprécises avant lecture des fichiers sources.
  - [défaut produit] (x4) : Suppression initiale d'une reconnexion attendue par un test unitaire, adresse locale tronquée par le filtre navigateur, appel réseau depuis la page déclenchant une popin de permission et mauvais sélecteur CSS sur une modale.

## 2026-12-14 15:17 (durée : 59 min)
- IA : Gemini | Web
- Projet : tools (watch_clipboard, ChromeAI)
- Échanges : 25
- Tokens : ~580 000
- Tests : nc -> ok (175/175 ok, 17 scénarios E2E Chromium ok, 0 nouvelle erreur qualité)
- Accompli : Stabilisation du verrou démon contre les redémarrages intempestifs, observabilité complète des rejets dans la popup, suppression du clignotement des boutons de barre flottante et ajout des descriptions métier sur les options de tests, validés par 17 scénarios E2E sur serveur réel.
- RAF session : Commiter les modifications validées sur `tools`.
  
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x4) : Oubli initial de la clôture autour d'un lot de fichiers, redemande de sources déjà fournies dans le fil, correction répétée à l'aveugle avant demande du diff complet et proposition d'une description générique inutile sur les options de tests.
  - [défaut produit] (x5) : Mauvais nom de paramètre lors du branchement du serveur réel, fichier orphelin laissé avant suppression, refus de code de retour attendu par une porte E2E, sélecteur DOM imprécis sur deux assertions navigateur et suppression d'un mot-clé attendu par un test unitaire.

## 2026-12-14 14:31 (durée : 38 min)
- IA : Gemini | Web
- Projet : TestsRunner, tools
- Échanges : 24
- Tokens : ~480 000
- Tests : nc -> ok (TestsRunner : 53/53 ok, 0 erreur qualité ; tools : ok)
- Accompli : Exclusion des commentaires, docstrings et lignes vides du décompte de taille avec seuils dédiés pour les fichiers E2E (300/400) et les tests unitaires (350/450 fichier, 60/90 fonction) dans `TestsRunner`, puis alignement du watcher `tools` via l'API publique `measure_file_effective_lines`.
- RAF session : Commiter les modifications validées sur `tools`.
  
- Fragments de fichiers : 3 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x2) : Réponse initiale groupant deux sujets avant rappel de l'utilisateur sur le découpage par micro-décision et chemin de test unitaire rejeté par le garde-fou workspace.
  - [défaut produit] (x1) : Seuil d'assertion unitaire initialement fixé à 2 au lieu de 3 lignes effectives.

## 2026-12-14 14:27 (durée : 64 min)
- IA : Gemini | Web
- Projet : tools (ChromeAI)
- Échanges : 24
- Tokens : ~510 000
- Tests : ko -> ko (175/175 ok, 20 fichiers > 250 lignes différés)
- Accompli : Restauration des composants de l'extension et de la documentation supprimée par erreur (175/175 vérifications au vert), découpage modulaire de 4 des 24 fichiers dépassant 250 lignes et rédaction du guide autonome de découpage des 20 modules restants.
- RAF session : Ouvrir une nouvelle session avec le guide `tools/DECOUPAGE_CHROMEAI_GUIDE.md` pour découper les 20 derniers modules sous le plafond de 250 lignes.
  
- Fragments de fichiers : 4 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x4) : Omission initiale de replis isolés cassant des vérifications unitaires, altération d'adresses par le filtre navigateur, oubli de mise à jour des listes manuelles de modules dans les suites de vérification et premier rendu de journal hors gabarit.
  - [défaut produit] (x2) : Erreurs de syntaxe introduites lors d'un assemblage de fragments désynchronisés et d'une référence `this` erronée dans un assistant extrait.

## 2026-12-14 09:12 (durée : 124 min, temps perdu : ~95 min)
- IA : Gemini | Web
- Projet : tools (watch_clipboard, ChromeAI)
- Échanges : 28
- Tokens : ~890 000
- Tests : ko -> ko
- Accompli : Découpage des modules du démon sous le plafond de 250 lignes (108/108 vérifications au vert après correction d'import) et restauration modulaire des composants de l'extension avec mise à jour du manifeste.
- RAF session : Ouvrir un nouveau fil pour exécuter les vérifications navigateur isolées sans saturation mémoire et finaliser l'alignement documentaire.
   
- Fragments de fichiers : 2 trop longs
- Qualité de code : 4 alertes de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x5) : Réécriture initiale des composants navigateur sans respecter les interfaces existantes, omission du préfixe racine sur un lot, doublons créés hors projet cible, oubli de déclaration des nouveaux helpers dans le manifeste et premier rendu de journal hors gabarit.
  - [défaut produit] (x3) : Import circulaire introduit lors de la scission du démon, fragments numérotés désynchronisés générant des erreurs de syntaxe et saturation mémoire dans le navigateur.

## 2026-12-14 07:56 (durée : 33 min)
- IA : Gemini | Web
- Projet : tools (shared, watch_clipboard, ChromeAI)
- Échanges : 34
- Tokens : ~385 000
- Tests : ko (175/175 ok, 18 fonctions > 50 lignes, 32 fichiers > 250 lignes) -> ko (175/175 ok, 0 fonction > 50 lignes, 0 ligne compactée, 31 fichiers > 250 lignes différés)
- Accompli : Correction de la liaison des options et des alias PowerShell dans le lanceur d'export et le profil utilisateur, découpage modulaire de l'ensemble des 18 fonctions dépassant 50 lignes en sous-fonctions dédiées (< 35 lignes) et décompactage complet des lignes sous 88 caractères avec 175/175 vérifications au vert.
- RAF session : Découper lors d'une prochaine session les 31 fichiers sources dépassant encore 250 lignes.
   
- Fragments de fichiers : 2 trop longs
- Qualité de code : 3 alertes de code tassé
- Écarts :
  - [défaut produit] (x2) : Conflit d'alias PowerShell introduit lors de la déclaration des drapeaux d'export et omission d'un commentaire sur une fonction fléchée locale.
  - [dérive / oubli de contexte] (x2) : Première tentative de livraison avant réception des consignes du dépôt et sortie du journal rédigée en format libre détaillé avant alignement sur le gabarit officiel.

## 2026-12-14 01:18 (durée : 55 min)
- IA : Gemini | Web
- Projet : tools (watch_clipboard, ChromeAI)
- Échanges : 16
- Tokens : ~490 000
- Tests : ko (2/109 KO, 698 erreurs qualité) -> ok (175/175 ok, 0 erreur formatage/commentaires ; 50 erreurs taille > 50/250 lignes différées)
- Accompli : Reformatage de tous les fichiers Python et JavaScript sous le plafond de 88 caractères par ligne avec ajout complet des docstrings/JSDoc, alignement de `export_scripts.py` (`PREVIEW_SCRIPT`) sur `ProjectExporter` (`_collect_project_entries` et `collect_todo_extras`) et mise à jour des assertions de `test_precommit_and_preview.py` (`175/175` tests au vert).
- RAF session : Commiter les modifications sur `tools` et découper lors d'une prochaine session les 18 fonctions > 50 lignes et 32 fichiers > 250 lignes.
  
- Écarts :
  - [dérive / oubli de contexte] (x1) : Omission du préfixe racine `tools/` dans les en-têtes `FILE` / `FILE_PART` des premiers lots, entraînant le blocage initial par le watcher.
  - [défaut produit] (x2) : Débordement DOM sur deux blocs `FILE_PART` trop denses (`floating_bar_ui.js` et `watcher_start_dialog.js`) nécessitant un redécoupage en sous-parties plus courtes.

## 2026-12-14 00:23 (durée : 24 min)
- IA : Gemini | Web
- Projet : TestsRunner, tools
- Échanges : 22
- Tokens : ~410 000
- Tests : nc -> ok (TestsRunner : 49/49 ok, 0 erreur qualité ; tools : nc)
- Accompli : Restauration contextuelle des URLs GitHub tronquées dans `TestsRunner`, passage de l'audit Python au plafond de 88 caractères par ligne avec mise en conformité des modules et retrait de l'assainisseur redondant côté watcher.
- RAF session : Exécuter les suites de vérifications de `tools` après retrait de l'assainisseur du watcher et commiter les modifications sur `TestsRunner` et `tools`.
  
- Écarts :
  - [dérive / oubli de contexte] (x3) : Deux pistes initiales imprécises sur le comptage de corrections dans les règles d'adresses et oubli d'un import résiduel lors du retrait de la fonction côté watcher.
  - [défaut produit] (x2) : Doublon de signalement sur les compréhensions longues avant exclusion des lignes déjà traitées et borne de 88 au lieu de 89 caractères dans un test unitaire.

## 2026-12-13 23:53 (durée : 20 min)
- IA : Gemini | Web
- Projet : TestsRunner, tools
- Échanges : 28 (7 plantages IA)
- Tokens : ~95 000
- Tests : nc -> ko (TestsRunner : ok, tools : ko)
- Accompli : Révision condensée des consignes IA (seuils 35/50 et règle de bloc brut), ajout du contournement de réémission dans la doc outillage, passage du seuil JS de 120 à 88 caractères avec docs alignées et 45/45 vérifications au vert sur le lanceur (0 erreur qualité).
- RAF session : Renommer le fichier assemblé en consignes partagées, ajouter la puce miroir dans l'en-tête du journal, corriger l'assertion en échec sur l'aperçu d'export (107/108) et résorber les erreurs qualité JS mises au jour par le seuil à 88 caractères.
  
- Écarts :
  - [dérive / oubli de contexte] (x1) : Nombre d'échanges et volume de tokens demandés à l'utilisateur alors qu'ils étaient estimables depuis le fil.

## 2026-12-13 23:17 (durée : 31 min)
- IA : Gemini | Web
- Projet : ProjectExporter
- Échanges : 22 (2 plantages IA)
- Tokens : ~75 000
- Tests : ok -> nc
- Accompli : Ajout des options de mode et de filtrage depuis un journal, inclusion du script principal quand il appartient au projet exporté, aide d'usage du lanceur externe et scission en deux modules dédiés sans erreur qualité.
- RAF session : Déplacer le lanceur externe à la racine du workspace, corriger la clôture finale de la documentation, vérifier la découverte de la suite de vérifications et valider le filtrage sur le journal cible.
  
- Fragments de fichiers : 5 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x7) : Réponse initiale hors sujet sur l'export commercial, oubli de la règle d'auto-exclusion, mauvais préfixe de workspace provoquant des blocages et un doublon hors projet, deux explications confuses reprises par l'utilisateur et hypothèse erronée sur l'altération automatique d'adresses.
  - [contournement de contrôle] (x1) : Livraison initiale d'extraits partiels au lieu de fichiers complets.
  - [défaut produit] (x3) : Code livré hors bloc cassant l'indentation et la syntaxe, en-têtes placés hors clôture et clôture finale manquante en fin de documentation.

## 2026-12-13 22:54 (durée : 20 min)
- IA : Gemini | Web
- Projet : TestsRunner
- Échanges : 18
- Tokens : ~95 000
- Tests : ok -> ok
- Accompli : Ajout du bilan synthétique par étape et par dossier sans bruit brut, distinction visuelle entre erreurs et warnings de taille et validation de 45/45 vérifications.
- RAF session : Pousser le commit validé et relancer la suite complète sur le projet secondaire.
  
- Fragments de fichiers : 4 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [défaut produit] (x3) : Erreur d'indentation à l'assemblage, fin de module omise cassant l'import et suppression involontaire du garde-fou sur l'absence de test exécuté.
  - [dérive / oubli de contexte] (x3) : Formulation peu claire sur deux questions, oubli initial d'alignement de deux sous-titres dans la documentation et état initial des tests noté à tort comme `ko` avant correction par l'utilisateur.

## 2026-12-13 22:35 (durée : 16 min)
- IA : Gemini | Web
- Projet : tools
- Échanges : 16
- Tokens : ~410 000
- Tests : nc -> ok
- Accompli : Audit du diff, retrait d'un journal dupliqué, ajout des replis et gardes sur les appels auxiliaires et alignement des environnements isolés (0/175 échecs).
- RAF session : aucun
  
- Fragments de fichiers : 1 trop long
- Écarts :
  - [contournement de contrôle] (x1) : Livraison initiale d'extraits partiels au lieu de fichiers complets découpés en fragments.
  - [dérive / oubli de contexte] (x4) : Deux doublons créés sous des noms de fichiers supposés, un nom de fichier supposé sur un autre lot et omission de l'estimation de tokens.

## 2026-12-13 22:00 (durée : 34 min)
- IA : Gemini | Web
- Projet : tools
- Échanges : 23 (1 plantages IA)
- Tokens : ~440 000
- Tests : ko -> ok
- Accompli : Remise au vert de 175/175 vérifications, baisse de 314 à 298 erreurs qualité et de 5 à 2 fonctions trop longues via extraction de modules frères.
- RAF session : Ramener les 4 modules encore au-dessus de 250 lignes sous le plafond et traiter la fonction longue restante du lot entamé.
- Fragments de fichiers : 5 trop longs
- Qualité de code : 2 alertes de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Demande initiale de sources déjà fournies sans signaler la perte de contexte, puis suppression puis recréation inutiles des modules frères au lieu d'aligner d'emblée les chargeurs isolés.
  - [défaut produit] (x1) : Erreur de syntaxe introduite lors d'une numérotation incohérente de fragments.

## 2026-12-13 21:26 (durée : 32 min)
- IA : Gemini | Web
- Projet : TestsRunner, tools
- Échanges : 29 (1 plantages IA)
- Tests : nc -> ok
- Accompli : Regroupement compact des dépassements de taille, audit et finalisation du diff de `TestsRunner` (documentation, docstrings et tests alignés).
- RAF session : Pousser le commit validé de `TestsRunner` et résorber les erreurs qualité et l'assertion restante sur `tools`.
  
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x7) : Pistes erronées sur l'environnement virtuel, commande trop lente, cible de chemin inadaptée, rendu initial hors bloc Markdown sans nommer les deux projets, mauvais nom et emplacement de journal et balises parasites sur deux lots.

## 2026-12-13 18:24 (durée : 13 min)
- IA : Gemini | Web
- Projet : tools
- Échanges : 12 (1 plantages IA)
- Tests : ko -> ok
- Accompli : Rétablissement de l'autonomie du module d'acquittement et remise au vert des 174 vérifications.
- RAF session : Trancher la micro-décision sur le chargement du module auxiliaire pour repasser sous le plafond de lignes.
- Fragments de fichiers : 1 trop long
- Qualité de code : 2 alertes de code tassé
- Écarts :
  - [défaut produit] (x1) : Accolade déséquilibrée lors d'un redécoupage partiel provoquant une erreur de syntaxe.
  - [dérive / oubli de contexte] (x1) : Écrasement de l'historique du journal avec un gabarit non conforme.

## 2026-12-13 13:59 (durée : 16 min)
- IA : Gemini | Web
- Projet : tools
- Échanges : 23
- Tests : nc -> nc
- Accompli : Définition du nouveau format du journal par micro-décisions, ajout de l'en-tête de consignes et conversion complète de l'historique.
- RAF session : aucun
- Écarts :
  - [dérive / oubli de contexte] (x3) : Décision trop large, formulation confuse sur les échecs et lot partiel écrasant le début du journal.

## 2026-12-13 12:19 (durée : 15 min)
- IA : Gemini | Web
- Projet : tools
- Tests : ko -> ok
- Accompli : Correction de la recherche de vérifications entre projets frères et baisse de 466 à 373 erreurs qualité.
- RAF session : Déporter les méthodes auxiliaires des deux modules trop longs et poursuivre le nettoyage JavaScript.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [dérive / oubli de contexte] (x2) : Perte de l'export initial et omission du dossier racine sur un lot découpé.
  - [défaut produit] (x1) : Scission incompatible avec l'environnement de vérification isolé.

## 2026-12-13 11:59 (durée : 19 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~38 000 à 48 000
- Tests : ok -> ok
- Accompli : Baisse de 499 à 466 erreurs qualité par réécriture de boucles et découpage de modules longs.
- RAF session : Ramener le dernier module Python sous le plafond et traiter les 465 erreurs JavaScript restantes.
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x2) : Export initial nié à tort et attente passive au lieu d'enchaîner les lots.
  - [défaut produit] (x1) : Régression temporaire sur le libellé d'erreur du vérificateur de repli.

## 2026-12-13 11:30 (durée : 28 min)
- IA : Gemini | Web
- Projet : TestsRunner, tools
- Tokens : ~80 000
- Tests : ko -> ko
- Accompli : Résumé automatique des journaux de console sans troncature des erreurs et 38/38 vérifications au vert sur le lanceur.
- RAF session : Terminer le dernier fragment du contrôle en échec et résorber les 499 erreurs qualité restantes.
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [défaut produit] (x1) : Accolade excédentaire cassant la syntaxe sur un découpage partiel interrompu.
  - [dérive / oubli de contexte] (x5) : Confusions d'analyse, traces internes résiduelles et deux rendus de journal mal formatés.

## 2026-12-13 11:13 (durée : 16 min)
- IA : Gemini | Web
- Projet : TestsRunner
- Tokens : ~66 000
- Tests : nc -> ok
- Accompli : Audit qualité différencié par type de contenu, correction des chemins locaux et filtrage des points de sortie.
- RAF session : aucun

## 2026-12-12 22:54 (durée : 9 min)
- IA : Gemini | Web
- Projet : TestsRunner
- Tests : nc -> nc
- Accompli : Restauration de la présentation de référence et découpage en trois blocs d'ajouts techniques.
- RAF session : Insérer manuellement les trois blocs d'ajouts dans la présentation.
- Écarts :
  - [dérive / oubli de contexte] (x1) : Échec de génération directe du texte brut complet.

## 2026-12-12 22:20 (durée : 26 min)
- IA : Gemini | Web
- Projet : TestsRunner
- Tokens : ~65 000 à 75 000
- Tests : nc -> ok
- Accompli : Centralisation de l'affichage coloré des vérifications, journalisation brute sans codes couleur et support navigateur.
- RAF session : Nettoyer l'ancien relais obsolète et lancer la validation complète sur le projet principal.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [défaut produit] (x2) : Guillemets de fermeture déséquilibrés et régression sur le cas sans vérification.
  - [dérive / oubli de contexte] (x1) : Clôtures de blocs retirées et coquille sur un lien documentaire.

## 2026-12-12 22:05 (durée : 13 min)
- IA : Gemini | Web
- Projet : TestsRunner
- Tokens : ~52 000 à 56 000
- Tests : nc -> ok
- Accompli : Ajout du contrôle automatique sur les expressions imbriquées ou trop longues et réécriture en boucles simples.
- RAF session : aucun

## 2026-12-12 21:51 (durée : 9 min)
- IA : Gemini | Web
- Projet : TestsRunner
- Tokens : ~435 000
- Tests : ko -> nc
- Accompli : Restauration des assertions retirées, suppression d'un élément parasite et validation de la règle d'audit.
- RAF session : Implémenter la nouvelle règle d'audit validée.
- Fragments de fichiers : 1 trop long

## 2026-12-12 21:27 (durée : 22 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~415 000
- Tests : ko -> ok
- Accompli : Remise au vert de toutes les vérifications unitaires, des 11 parcours navigateur et des seuils de taille.
- RAF session : aucun
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x1) : Fragments initiaux manquants à réémettre.

## 2026-12-12 16:37 (durée : 49 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~447 000
- Tests : ko -> ok
- Accompli : Remise au vert des vérifications unitaires et des 11 scénarios navigateur, puis amorce du découpage des gros modules.
- RAF session : Poursuivre la réduction des modules dépassant encore le plafond de taille.
- Fragments de fichiers : 1 trop long
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x4) : Oubli temporaire du contexte, diagnostic initial erroné et format de journal à reprendre.
  - [défaut produit] (x2) : Régressions sur repli isolé et parenthèse excédentaire bloquant la fermeture.

## 2026-12-12 15:29 (durée : 67 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~165 000
- Tests : ko -> ko
- Accompli : Tentatives de correction des parcours navigateur et d'amélioration de l'affichage en direct.
- RAF session : Repartir d'un seul sujet à la fois sur le premier échec constaté.
- Fragments de fichiers : 1 trop long
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Fragments désynchronisés, dispersion sur trop de chantiers et annonce prématurée de succès.
  - [contournement de contrôle] (x1) : Proposition de remplacement partiel au lieu d'une livraison complète.

## 2026-12-11 22:45 (durée : 57 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~118 000
- Tests : nc -> ok
- Accompli : Mise en place des 11 scénarios navigateur réels, du verrou avant validation et correction de 6 défauts.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x4) : Blocage sur alertes qualité, traces pauvres, oubli de fragment et durée estimée erronée.
  - [défaut produit] (x1) : Opérateur manquant provoquant une erreur de syntaxe.

## 2026-12-11 22:14 (durée : 9 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~405 000
- Tests : nc -> ok
- Accompli : Filtrage des journaux système, synchronisation du dossier racine, validation ciblée et réactivation du bouton d'arrêt.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Écarts :
  - [contrôle à revoir] (x1) : Doublure manquante dans un environnement de vérification isolé.
  - [dérive / oubli de contexte] (x1) : Séparateur d'adresse altéré par le filtre navigateur.

## 2026-12-11 21:49 (durée : 23 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~495 000
- Tests : nc -> ok
- Accompli : Crédit unique par tour en cycle automatique, blocage des vérifications désactivées, maintien manuel et nettoyage au rechargement.
- RAF session : aucun
- Fragments de fichiers : 3 trop longs
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [contrôle à revoir] (x2) : Collision lors d'une double injection isolée et repli manquant sans module auxiliaire.

## 2026-12-11 20:18 (durée : 89 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~620 000
- Tests : nc -> ok
- Accompli : Suppression de l'emballement processeur, instantané système unique et arrêt propre à la désactivation.
- RAF session : aucun

## 2026-12-11 18:10 (durée : 34 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~415 000
- Tests : ko -> ok
- Accompli : Remise au vert de 64/64 vérifications, audit complet des anomalies et alignement documentaire.
- RAF session : aucun
- Écarts :
  - [contrôle à revoir] (x1) : Tour supplémentaire lié à un contexte tronqué avant réception de l'export complet.

## 2026-12-11 16:44 (durée : 31 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~435 000
- Tests : nc -> nc
- Accompli : Épuration de la fenêtre principale, filtrage des journaux système et stabilisation de la purge groupée.
- RAF session : Lancer la validation complète pour confirmer les 64/64 vérifications et aligner les spécifications.
- Écarts :
  - [contrôle à revoir] (x2) : Récursion infinie avant ajout d'un verrou et envoi initial partiel d'un module.
  - [dérive / oubli de contexte] (x4) : Doublons proposés dans le journal, défaut de purge en continu et arrêt de l'extension.
  - [décision non validée] (x1) : Livraison directe des deux premiers blocs avant découpage complet en lots.

## 2026-12-11 16:26 (durée : 9 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~390 000
- Tests : nc -> ok
- Accompli : Consommation propre des erreurs d'exécution, arrêt des reconnexions inutiles et séparation de la réinjection.
- RAF session : aucun
- Fragments de fichiers : 1 trop long
- Qualité de code : 1 alerte de code tassé

## 2026-12-11 16:13 (durée : 9 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~390 000
- Tests : nc -> ok
- Accompli : Plafonnement mémoire des caches, protection au démarrage, arrêt propre du serveur et libération système.
- RAF session : aucun
- Écarts :
  - [contrôle à revoir] (x1) : Première écriture rejetée par l'audit qualité pour excès de doublures triviales.

## 2026-12-11 15:25 (durée : 46 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~175 000
- Tests : nc -> ok
- Accompli : Blindage des entrées/sorties du démon et découpage modulaire sous le plafond de 250 lignes.
- RAF session : aucun
- Fragments de fichiers : 3 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x3) : Altération par le filtre navigateur et deux reprises de format sur le journal.

## 2026-12-11 15:10 (durée : 10 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~425 000
- Tests : ko -> ok
- Accompli : Réparation des crochets altérés, durcissement des accès concurrents et mise à jour documentaire.
- RAF session : Résorber les alertes restantes sur la qualité de code.
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [contrôle à revoir] (x1) : Assertion résiduelle alignée sur l'isolation par onglet.

## 2026-12-11 14:41 (durée : 27 min)
- IA : Gemini | Web
- Projet : tools
- Tokens : ~465 000
- Tests : nc -> ko
- Accompli : Verrou d'instance unique, pause au repos, arrêt différé après fermeture navigateur et isolation par onglet.
- RAF session : Corriger les échecs unitaires et qualité introduits sur les fragments réémis.
- Fragments de fichiers : 4 trop longs
- Écarts :
  - [contrôle à revoir] (x2) : Crochets vides altérés dans les fragments réémis cassant la syntaxe.
  - [dérive / oubli de contexte] (x1) : Besoin d'ouvrir une nouvelle session pour finaliser la remise au vert.

## 2026-12-11 14:16 (durée : 22 min)
- IA : Gemini | Web
- Projet : tools
- Tests : nc -> nc
- Accompli : Verrou anti-doublon en cycle automatique et amélioration de la détection des éléments cités.
- RAF session : Stabiliser l'arrêt des vérifications de bout en bout et suivre leur avancement en direct.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [contrôle à revoir] (x2) : Fermeture prématurée sur un fragment et premier envoi partiel après purge de cache.
  - [dérive / oubli de contexte] (x2) : Blocage prolongé à la fermeture et manque de visibilité temps réel.

## 2026-12-11 13:48 (durée : 18 min)
- IA : Gemini | Web
- Projet : tools
- Tests : nc -> nc
- Accompli : Suppression de l'envoi automatique en double et mise à jour des spécifications associées.
- RAF session : aucun
- Écarts :
  - [contrôle à revoir] (x1) : Inversion de condition sur une première itération de vérification.
  - [contournement de contrôle] (x1) : Réécriture initiale d'une vérification existante au lieu d'un ajout séparé.
  - [dérive / oubli de contexte] (x3) : Proposition risquant de polluer les journaux d'erreur et heure de début erronée.

## 2026-12-11 12:50 (durée : 12 min)
- IA : Gemini | Web
- Projet : tools
- Tests : nc -> nc
- Accompli : Alignement des identifiants de la fenêtre principale et suivi d'exécution pour la réinjection à chaud.
- RAF session : aucun
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [dérive / oubli de contexte] (x3) : Mauvais format initial, oubli de l'écart et heure de début erronée.

## 2026-12-11 08:10 (durée : 40 min)
- IA : Gemini | Web
- Projet : tools
- Tests : nc -> ko
- Accompli : Configuration du dossier racine, détection rapide des erreurs au démarrage et extraction modulaire.
- RAF session : Réduire le module principal encore trop long et solder les 3 assertions restantes.
- Fragments de fichiers : 1 trop long
- Écarts :
  - [contrôle à revoir] (x3) : Trois assertions résiduelles liées aux fragments non encore appliqués.
  - [dérive / oubli de contexte] (x1) : Format de livraison initial non conforme à la demande manuelle.

## 2026-12-11 07:45 (durée : 22 min)
- IA : Gemini | Web
- Projet : tools
- Tests : nc -> nc
- Accompli : Réduction des modules sous les plafonds de taille et contournement du filtre sur les motifs d'adresse.
- RAF session : Diagnostiquer le pic processeur et l'arrêt du démon lors de la génération des écarts.
- Écarts :
  - [dérive / oubli de contexte] (x2) : Deux tentatives nécessaires pour contourner le filtre navigateur sur les motifs d'adresse.

## 2026-12-11 07:30 (durée : 15 min)
- IA : Gemini | Web
- Projet : tools
- Tests : nc -> ko
- Accompli : Restauration des modules de gestion de blocs et réorganisation de leur découpage.
- RAF session : Remettre au vert les vérifications restées en échec.
- Fragments de fichiers : 1 trop long
- Qualité de code : 1 alerte de code tassé
- Écarts :
  - [contrôle à revoir] (x2) : Import résiduel cassant des vérifications après retrait d'un module.
  - [dérive / oubli de contexte] (x3) : Allers-retours sur un module ajouté puis retiré sans nettoyer ses appels.

## 2026-12-10 23:59 (durée : 24 min)
- IA : Gemini | Web
- Projet : tools
- Tests : ko -> ok
- Accompli : Restauration de l'hôte natif tronqué, correction des régressions d'audit et validation des 64/64 vérifications.
- RAF session : aucun
- Écarts :
  - [défaut produit] (x2) : Mauvais nom de routeur et méthodes supprimées lors d'une session précédente.
  - [contrôle à revoir] (x2) : Deux itérations pour éliminer les erreurs de fermeture de tube et de suppression temporaire.

## 2026-12-10 23:35 (durée : 15 min)
- IA : Gemini | Web
- Projet : tools
- Tests : nc -> ko
- Accompli : Restauration des modules de gestion de blocs, de budget de tokens et d'affichage principal.
- RAF session : Diagnostiquer l'absence de réponse du serveur local au démarrage.
- Fragments de fichiers : 2 trop longs
- Écarts :
  - [dérive / oubli de contexte] (x1) : Demande d'éléments déjà expirés avant réception de l'export complet.

## 2026-12-10 23:02 (durée : 29 min)
- IA : Gemini | Web
- Projet : tools
- Tests : ko -> ok
- Accompli : Isolation des flux de vérification, diffusion en direct sans tampon et stabilisation de l'extension.
- RAF session : aucun

## 2026-12-10 22:15 (durée : 46 min)
- IA : Gemini | Web
- Projet : tools
- Tests : ko -> nc
- Accompli : Sécurisation de l'arrêt sur fin de flux et blocage d'une fenêtre vide lorsque le serveur est hors ligne.
- RAF session : Finaliser la mise au point du harnais de bout en bout avec le serveur local.
- Écarts :
  - [dérive / oubli de contexte] (x6) : Hypothèses successives à l'aveugle sur les échanges réseau, le simulateur et l'arrêt du sous-processus.
