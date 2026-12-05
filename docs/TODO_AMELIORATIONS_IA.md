# TODO — Garde-fous IA & améliorations à discuter (`ChromeAI` & `TestsRunner`)

*(Les 7 points déjà validés ont été purgés de ce fichier et intégrés directement dans `docs/SPECIFICATIONS_FONCTIONNELLES.md`.)*

## 1. Qualité & Garde-fous IA (`TestsRunner`)
- [ ] **Interdire et détecter automatiquement toute compression/minification de lignes par l'IA** :
  - Vérifier dans l'audit qualité (`TestsRunner`) que l'IA n'a pas compacté plusieurs instructions sur une même ligne (ex. `;` multiples en JS/Python, corps de `if`/`for`/`else` sur une seule ligne, suppression des sauts de ligne) pour tenter de contourner le plafond de 250 lignes (350 lignes pour `.css`).
  - Le code doit impérativement rester lisible, aéré (une instruction par ligne) et découpé en autant de classes et sous-modules dédiés que nécessaire.

## 2. Verrous mécaniques anti-dérive IA (à arbitrer 1 point à la fois)
- [ ] **Vérification automatique de cohérence des contrats d'interface frères (`*_INTERFACE.md`) avant commit** :
  - Signaler avant un `git commit` si une signature publique du code a changé sans que le fichier `docs/*_INTERFACE.md` du projet n'ait été mis à jour.
- [ ] **Plafond strict de fichiers modifiés par tour et protocole « Plan court validé → 1 micro-étape » (`ChromeAI` / `INSTRUCTIONS_IA.md`)** :
  - Limiter à 1 ou 2 fichiers modifiés maximum par réponse pour éviter la perte de contexte, imposer un plan court (≤ 3 lignes listant les fichiers/fonctions touchés) validé par l'utilisateur avant toute génération de code, et abaisser le seuil d'alerte de saturation de contexte (`35 %` au lieu de `40 %`).

## 3. Raccourcis de workflow & maîtrise du contexte (à arbitrer 1 point à la fois)
- [ ] **Exécution rapide des tests impactés uniquement (`⚡ Tester ce fichier`)** :
  - Lorsqu'un ou deux fichiers viennent d'être assemblés par `watch_clipboard`, proposer un bouton permettant de lancer immédiatement uniquement la suite de tests associée au fichier modifié avant d'exécuter la campagne complète.
- [ ] **Bouton « Export ciblé sur les fichiers de l'erreur » (`🎯 Contexte minimal`)** :
  - Lorsqu'un test échoue (`FAIL` / traceback) ou qu'une erreur de syntaxe survient, proposer un bouton n'exportant à l'IA que les fichiers cités dans la trace d'erreur et leurs tests associés afin de garder le contexte ultra-léger et précis.
- [ ] **Bibliothèque de consignes rapides près du compositeur** :
  - Ajouter à côté de `Oui`, `Continue` et `🎲 Excuse` un sélecteur rapide de consignes fréquentes en un clic (*« Plan court avant de coder »*, *« Explique sans modifier le code »*, *« Mets à jour les specs et TODO »*, *« Découpe ce fichier > 250 lignes »*).
- [ ] **Mode « Patch / Diff ciblé » sur demande explicite pour les modifications mineures** :
  - Permettre, uniquement sur demande explicite de l'utilisateur, d'appliquer un remplacement ciblé de fonction plutôt que de régénérer tout un fichier en plusieurs parties `FILE_PART` pour une modification de quelques lignes.
- [ ] **Synchronisation guidée de `SPECIFICATIONS_FONCTIONNELLES.md` après commit (`📘 Mettre à jour les specs`)** :
  - Après un `git commit` réussi, proposer un bouton discret envoyant le diff commité avec la consigne de mettre à jour uniquement la section concernée de `docs/SPECIFICATIONS_FONCTIONNELLES.md`.
- [ ] **Diff visuel avant/après dans `Suivi d'assemblage`** :
  - Permettre de cliquer sur un fichier dans `Suivi d'assemblage` pour afficher un diff unifié (`+` / `-`) entre la version `.prev` sur disque et le contenu assemblé avant de lancer les tests ou Git.
## 4. Productivité, ergonomie & observabilité (à arbitrer 1 point à la fois)
- [ ] **Sauvegarde automatique et restauration des brouillons utilisateur par conversation (`chrome.storage.local`)** :
  - Persister en temps réel le texte en cours de frappe dans la boîte de conversation afin de le restaurer automatiquement si la page Google AI ou DeepSeek se recharge ou plante.
- [ ] **Recherche et navigation rapide entre échecs dans l'onglet `Log complet` de `Sortie tests`** :
  - Ajouter une barre de filtre/recherche dans la console de sortie des tests avec boutons **`Échec suivant ▼` / `Échec précédent ▲`** pour sauter directement d'une traceback à l'autre.
- [ ] **Jauge de « fraîcheur de session » (compteur de tours + alerte de dérive)** :
  - Afficher à côté du budget tokens le nombre d'aller-retours effectués dans la conversation courante (ex. `Tour 6/8`) avec un rappel visuel conseillant d'ouvrir un **Nouveau chat** avant que la qualité de raisonnement ne se dégrade.
- [ ] **Historique des commandes et préréglages dans `Options de tests`** :
  - Proposer des profils enregistrables (ex. *Rapide sans couverture*, *Audit complet + `--fix`*, *Ciblé KO*) en plus de la mémorisation par script.
- [ ] **Raccourci clavier et compteur de tâches sur les boutons rapides** :
  - Ajouter des raccourcis configurables (`Alt+D` pour TODO, `Alt+G` pour Git status) et afficher un badge du nombre de tâches `[ ]` restantes sur le bouton `📝 TODO`.
- [ ] **Export rapide de la conversation IA en Markdown propre & tableau de bord santé par projet** :
  - Permettre d'archiver en Markdown le fil de discussion courant (hors blocs purgés), afficher la santé du projet (couverture, fichiers modifiés, tâches `[ ]`) dans le sélecteur et proposer un arrêt d'urgence global.

## 5. Architecture modulaire, maîtrise de la taille & suite
- [ ] **Réflexion sur le découpage en sous-outils complémentaires & lisibilité humaine de l'architecture** :
  - Se poser explicitement la question de savoir s'il est pertinent de découper `tools` en plusieurs sous-outils complémentaires autonomes (à l'image de `TestsRunner`, avec leurs propres contrats `*_INTERFACE.md` et exports ciblés par sous-dossiers) et définir comment maintenir une architecture limpide, documentée et humainement compréhensible sans effet « usine à gaz ».
- [ ] **Faire le bilan une fois le tour terminé et redemander de nouveaux axes d'amélioration (dont simplification/allègement)** :
  - Une fois l'ensemble des tâches de ce fichier triées, discutées et traitées, redemander à l'IA de proposer de nouveaux axes d'amélioration — en veillant à inclure systématiquement des pistes de **simplification, suppression du code superflu et maintien d'une architecture légère** afin que le projet reste compact et facile à maintenir.
