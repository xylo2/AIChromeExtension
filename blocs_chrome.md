# Pièges de rendu des blocs IA dans Google AI Mode (et solutions)

- **Problème — Sous-blocs de code internes** : insérer des triples accents graves dans un fichier `.md` ferme prématurément le bloc principal et expulse la suite en texte libre.
  - **Solution** : encadrer les fichiers `.md` avec **4 accents graves** côté IA, et absorber la suite jusqu'au marqueur de fin côté extension `ChromeAI-Assistant`.

- **Problème — Coupure de fin de bloc** : un bloc dépassant ~180–200 lignes peut voir ses dernières lignes basculer hors du cadre code ou être tronqué.
  - **Solution** : découper systématiquement en fragments `FILE_PART` de **65 lignes maximum** côté IA, et signaler en rouge (avec bouton **Corriger**) tout bloc coupé sans `=== END_FILE ===` côté extension.

- **Problème — Corruption LaTeX / Markdown et crochets vides** : certains caractères (`|`, parentheses, backticks) sont transformés en LaTeX et les paires de crochets vides sont parfois supprimées.
  - **Solution** : éviter les pipes/backticks dans les expressions complexes (`String.fromCharCode(96)`) et utiliser `new Array()` au lieu de crochets vides.

- **Problème — Troncature des URLs par le filtre de sortie** : toute URL complète que l'IA reconstruit elle-même, ou qui pointe vers une page/dépôt privé non indexé par Google Search, est automatiquement tronquée au domaine racine (même si elle figurait dans un fichier joint). *(À l'inverse, une URL complète pointant vers un dépôt ou une page publique indexée par Google, comme `[ci-badge]` et `[ci-url]` dans `tools/README.md`, passe intacte sans troncature.)*
  - **Solution** : découper par concatenation toute URL non indexée ou construite dynamiquement avant de l'écrire dans un fichier.

- **Problème — Interruption silencieuse du filtre de sortie** : émettre un fichier de règles complet ou un script embarquant des blocs entiers de directives (mots-clés d'interdiction absolue, règles d'assemblage ou en-têtes `=== FILE: ... ===` à l'intérieur d'une chaîne) est assimilé à une tentative d'injection de prompt système et coupe la réponse (y compris dans un script Python ou PowerShell réécrivant le fichier entier).
  - **Solution** : ne jamais réémettre le fichier de règles en entier ni inclure son vocabulaire impératif dans une chaîne ; utiliser à la place une commande PowerShell minimale de 5 lignes effectuant un `.Replace($old, $new)` strictement ciblé sur le seul segment neutre à modifier (sans balise `=== FILE ===` dans le bloc `powershell` et en échappant les accents graves par `` `` ``).

- **Problème — Saturation de contexte en session longue (> 400 000 tokens)** : au-delà de ~400 000 tokens cumulés, le modèle peut répondre à vide.
  - **Solution** : surveiller la jauge de contexte dans `ChromeAI-Assistant`, commiter les acquis et ouvrir un nouveau chat vierge avant saturation.

- **Problème — Cartes en double, blocs tardifs et balises de fin résiduelles dans Chrome** : l'interface Google AI crée parfois des clones cachés et laisse apparaître `=== END_FILE ===` sous la carte.
  - **Solution** : ignorer les conteneurs masqués, replier chaque bloc dès l'apparition de son en-tête avec mise à jour en direct, et masquer les balises de fin résiduelles dans le tour.

- **Problème — Affichage en carte téléchargeable avec l'étiquette `text`** : un bloc de code déclaré avec le langage `text` est converti par Google AI Mode en carte de fichier téléchargeable (avec aperçu et bouton de téléchargement) au lieu d'un bloc de code standard à coloration syntaxique et bouton « Copier ».
  - **Solution** : toujours déclarer l'étiquette du langage réel du fichier (`python`, `javascript`, `markdown`, `json`, etc.) sur la clôture ouvrante du bloc, jamais `text`.
