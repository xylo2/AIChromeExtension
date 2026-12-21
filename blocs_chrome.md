# Pièges de rendu des blocs IA dans Google AI Mode (et solutions)

- **Problème — Sous-blocs de code internes** : insérer des triples accents graves dans un fichier `.md` ferme prématurément le bloc principal et expulse la suite en texte libre.
  - **Solution** : encadrer les fichiers `.md` avec **4 accents graves** côté IA, et absorber la suite jusqu'au marqueur de fin côté extension `ChromeAI-Assistant`.

- **Problème — Coupure de fin de bloc** : un bloc dépassant ~180–200 lignes peut voir ses dernières lignes basculer hors du cadre code ou être tronqué.
  - **Solution** : découper systématiquement en fragments `FILE_PART` de **65 lignes maximum** côté IA, et signaler en rouge (avec bouton **Corriger**) tout bloc coupé sans `=== END_FILE ===` côté extension.

- **Problème — Corruption LaTeX / Markdown et crochets vides** : certains caractères (`|`, parentheses, backticks) sont transformés en LaTeX et les paires de crochets vides sont parfois supprimées.
  - **Solution** : éviter les pipes/backticks dans les expressions complexes (`String.fromCharCode(96)`) et utiliser `new Array()` au lieu de crochets vides.

- **Problème — Troncature des URLs par le filtre de sortie** : toute URL complète que l'IA reconstruit elle-même, ou qui pointe vers une page/dépôt privé non indexé par Google Search, est automatiquement tronquée au domaine racine (même si elle figurait dans un fichier joint). *(À l'inverse, une URL complète pointant vers un dépôt ou une page publique indexée par Google, comme `[ci-badge]` et `[ci-url]` dans `tools/README.md`, passe intacte sans troncature.)*
  - **Solution** : découper par concatenation toute URL non indexée ou construite dynamiquement avant de l'écrire dans un fichier.

- **Problème — Interruption silencieuse du filtre de sortie** : certaines formulations assimilées à des méta-instructions coupent la réponse.
  - **Solution** : reformuler de façon neutre sans méta-jargon système ou livrer une commande PowerShell courte pour écrire le fichier sur disque.

- **Problème — Saturation de contexte en session longue (> 400 000 tokens)** : au-delà de ~400 000 tokens cumulés, le modèle peut répondre à vide.
  - **Solution** : surveiller la jauge de contexte dans `ChromeAI-Assistant`, commiter les acquis et ouvrir un nouveau chat vierge avant saturation.

- **Problème — Cartes en double, blocs tardifs et balises de fin résiduelles dans Chrome** : l'interface Google AI crée parfois des clones cachés et laisse apparaître `=== END_FILE ===` sous la carte.
  - **Solution** : ignorer les conteneurs masqués, replier chaque bloc dès l'apparition de son en-tête avec mise à jour en direct, et masquer les balises de fin résiduelles dans le tour.
