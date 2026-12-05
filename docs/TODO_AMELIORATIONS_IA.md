<!-- TODO — Garde-fous IA & améliorations à discuter -->
# TODO — Garde-fous IA & améliorations à discuter (`ChromeAI` & `TestsRunner`)

*(Les 19 points déjà arbitrés — points 1 à 27 — ont été purgés de ce fichier et consignés dans `docs/SPECIFICATIONS_CIBLES_VALIDEES.md`.)*

## 1. Productivité, ergonomie & observabilité (à arbitrer 1 point à la fois)
- [ ] **Historique des commandes et préréglages dans `Options de tests` (Point 28)** :
  - Proposer des profils enregistrables (ex. *Rapide sans couverture*, *Audit complet + `--fix`*, *Ciblé KO*) en plus de la mémorisation par script.
- [ ] **Raccourci clavier et compteur de tâches sur les boutons rapides (Point 29)** :
  - Ajouter des raccourcis configurables (`Alt+D` pour TODO, `Alt+G` pour Git status) et afficher un badge du nombre de tâches `[ ]` restantes sur le bouton `📝 TODO`.
- [ ] **Export rapide de la conversation IA en Markdown propre & tableau de bord santé par projet (Point 30)** :
  - Permettre d'archiver en Markdown le fil de discussion courant (hors blocs purgés), afficher la santé du projet (couverture, fichiers modifiés, tâches `[ ]`) dans le sélecteur et proposer un arrêt d'urgence global.

## 2. Architecture modulaire, maîtrise de la taille & suite
- [ ] **Réflexion sur le découpage en sous-outils complémentaires & lisibilité humaine de l'architecture (Point 31)** :
  - Se poser explicitement la question de savoir s'il est pertinent de découper `tools` en plusieurs sous-outils complémentaires autonomes (à l'image de `TestsRunner`, avec leurs propres contrats `*_INTERFACE.md` et exports ciblés par sous-dossiers) et définir comment maintenir une architecture limpide, documentée et humainement compréhensible sans effet « usine à gaz ».
- [ ] **Faire le bilan une fois le tour terminé et redemander de nouveaux axes d'amélioration (dont simplification/allègement)** :
  - Une fois l'ensemble des tâches de ce fichier triées, discutées et traitées, redemander à l'IA de proposer de nouveaux axes d'amélioration — en veillant à inclure systématiquement des pistes de **simplification, suppression du code superflu et maintien d'une architecture légère** afin que le projet reste compact et facile à maintenir.
