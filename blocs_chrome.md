# Pieges de rendu des blocs IA dans Google AI Mode (et parades)

## 1. Cas a problemes connus dans l'interface Google AI Mode
- **Sous-blocs de code internes** : inserer des triples accents graves dans un fichier .md ferme prematurement le bloc principal et expulse la suite en texte libre.
- **Corruption LaTeX / Markdown** : dans un bloc long ou contenant des accents graves combines a des pipes ou parentheses, le moteur transforme certains caracteres en balises LaTeX.
- **Coupure de fin de bloc** : un bloc depassant environ 180-200 lignes peut voir ses dernieres lignes basculer hors du cadre code.
- **Crochets vides** : certaines paires de crochets vides sont supprimees par le moteur de rendu.
- **Troncature automatique des URLs non fournies** : toute URL complete que l'IA extrapole ou reconstruit elle-meme (non fournie explicitement dans un fichier par l'utilisateur) est automatiquement tronquee au domaine racine par le filtre de sortie (par exemple une URL GitHub profonde devient uniquement la racine du domaine).
- **Interruption silencieuse du filtre de sortie** : lorsque la reponse contient des formulations assimilees a des meta-instructions systeme ou certaines etiquettes sensibles, la generation est coupee et l'interface affiche le message generique « Il semble qu'aucune reponse ne soit disponible pour cette recherche. Essayez de demander autre chose. ».

## 2. Parades obligatoires pour l'IA
- **Encadrer avec 4 accents graves** : toujours ouvrir et fermer avec 4 accents graves lorsque le fichier contient du code ou du Markdown.
- **Decouper en FILE_PART <= 150 lignes** : ne jamais depasser 150 lignes par bloc pour eviter la coupure en pied de cadre.
- **Eviter les backticks et pipes dans les expressions complexes** : utiliser String.fromCharCode(96) et des concatenations simples.
- **Utiliser new Array() au lieu de crochets vides** : garantit que le typage et les tableaux vides ne sont pas alteres.
- **Decouper les URLs non fournies par concatenation** : si une URL n'a pas ete fournie telle quelle par l'utilisateur et doit etre ecrite dans un fichier, la decouper en morceaux concatenes (ou la generer via un script) pour empecher le filtre de sortie de la tronquer au domaine racine.
- **Contourner les blocages du filtre de sortie** : reformuler de maniere neutre sans meta-jargon systeme ou fournir une commande PowerShell courte pour ecrire le fichier directement sur disque.

## 3. Parades cote extension ChromeAI-Assistant
- **Blocs Markdown coupes** : absorber tout le contenu suivant (paragraphes, listes, blocs code internes) jusqu'au marqueur de fin.
- **Cartes en double** : ignorer les clones caches de la page et rattacher tous les blocs au conteneur racine le plus haut du tour.
- **Balises de fin residuelles** : masquer toutes les balises de fin hors carte dans le tour apres repliage.
