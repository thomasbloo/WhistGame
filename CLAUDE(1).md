# Whist Game

## Mission pour Claude Code

Construis un jeu de cartes social en 3D, jouable dans un navigateur sur ordinateur et téléphone. L'expérience centrale consiste à s'asseoir avec des personnages expressifs, guetter leurs réactions, regarder ses cartes et tenter de réaliser exactement son annonce. Interface et explications en français. Nom affiché « Whist Game ». Aucun argent réel, aucune équipe.

Lis le dépôt avant de modifier les fichiers. Respecte le travail existant. Si la demande est de lancer le jeu, exécute intégralement **l'étape 1** au cours de cette session. Fais un plan court puis code, teste, observe le rendu et corrige. N'attends pas de validation entre les sous-tâches. Les étapes 2 et 3 sont des commandes ultérieures. Garde le solo jouable à chaque livraison. Ne présente jamais un bouton inactif comme une fonction disponible.

## 1. La première minute

Le menu donne sur une vraie salle de jeu en activité. « Jouer contre les bots » est l'action principale. Le joueur choisit sa tenue et sa table, apparaît à quelques pas d'une chaise libre, voit son avatar de dos, s'approche et s'assoit. Prévoir aussi « S'asseoir directement ». Les bots prennent les autres places. La caméra descend doucement à hauteur des yeux. Le donneur distribue, retourne l'atout, puis les joueurs portent simultanément leur carte au front. Le joueur comprend en regardant autour de lui que tout le monde connaît sa carte sauf lui.

Exemple de première invite à quatre joueurs avec un seul pli à prendre, si tu es le premier à annoncer : « Regarde les cartes des autres. Penses-tu gagner le pli ? » Proposer 0 ou 1. Une fois les annonces terminées, chacun pose sa carte à son tour. Faire durer un instant la révélation de la carte locale. Laisser voir le pli et son gagnant avant le ramassage. Afficher le calcul des points, puis enchaîner sur deux cartes tenues normalement.

## 2. Règles de la maison, référence pour le moteur

Une **donne** de N cartes comporte N **plis**. Un pli contient exactement une carte de chaque joueur. Une **annonce** est un objectif individuel exact. Une **enchère** est une proposition de couleur et d'objectif lors d'une donne qui épuise le paquet. Les enchères perdantes ne sont jamais des annonces.

### Configuration et distribution

- Jeu de 52 cartes distinctes, sans joker. ♣ trèfle, ♦ carreau, ♥ cœur, ♠ pique. Force croissante de 2 à 10, valet, dame, roi, as. Aucune hiérarchie entre les couleurs.
- P joueurs, M maximum choisi entre 1 et floor(52 / P) inclus. Afficher et recalculer la limite quand P change. À 3 joueurs, maximum 17 avec une retourne. À 4, maximum 13 avec enchère. À 5 et 6, maximum 10 et 8 respectivement avec retourne.
- « Montée » donne 1, 2, …, M. « Aller-retour » donne 1, 2, …, M, M−1, …, 2, 1. Sommet joué une seule fois. M = 1 donne une seule donne dans les deux modes. Montrer la séquence et le nombre de donnes avant de commencer.
- Mélanger un paquet complet à chaque donne. Premier donneur tiré au sort. Le donneur avance d'un siège dans le sens horaire à chaque nouvelle donne, indépendamment des gagnants. Distribuer une carte à la fois en commençant à sa gauche, dans le sens du jeu. Tous les sièges restent fixes.
- Si P × N < 52, retourner la première carte restante au centre. Sa couleur est l'atout pour les N plis. Elle reste hors jeu. Ne jamais déclencher l'enchère uniquement parce qu'on atteint M.
- Si P × N = 52, appliquer l'enchère ci-dessous. Aucune carte supplémentaire, aucun atout aléatoire.

### Donne à une carte, carte sur le front

Par défaut, appliquer la règle à chaque donne où N = 1, y compris au retour. Proposer le réglage « Carte sur le front » avec les choix « Chaque donne à 1 », « Première donne uniquement » et « Désactivée ». Cette règle ne concerne jamais le premier pli d'une donne à plusieurs cartes.

Dès la distribution, chaque joueur voit toutes les cartes adverses et la retourne, jamais sa propre carte avant de la jouer. Plaquer la carte face vers les autres au-dessus des sourcils, sans masquer les yeux. Permettre de consulter les cartes adverses en gros plan avec leur propriétaire. Afficher uniquement un dos pour soi. Aucun reflet, survol, animation de distribution, texte accessible, son, indication tactique, journal ou message réseau ne doit trahir la carte personnelle. Les bots ont exactement la même restriction.

Annonces ordinaires, puis à son tour « Poser ma carte » sans choix de valeur. Révéler cette carte à son propriétaire au moment où elle est posée. Une carte déjà jouée reste publique. Calcul du pli et des points inchangé.

### Annonces ordinaires

Le siège après le donneur parle en premier. Chacun annonce publiquement un entier de 0 à N inclus. Le donneur parle en dernier. Pour le dernier annonceur uniquement, interdire la valeur N − somme des annonces déjà fixées si elle appartient à [0, N]. Si la somme dépasse déjà N, toutes les valeurs sont permises. Si elle vaut N, zéro est interdit. Montrer la valeur barrée et expliquer en français pourquoi. Valider aussi dans le moteur.

Exemple à trois, N = 3. Après 1 et 1, le donneur peut choisir 0, 2 ou 3. Il est donc impossible que tout le monde atteigne son objectif.

### Paquet épuisé, enchère pour choisir l'atout

1. Donner à chacun accès à sa main normale. Afficher « Choisir l'atout » avec le meilleur contrat, son auteur et le joueur actif. Commencer après le donneur.
2. Le premier propose une couleur et un nombre de plis. Les suivants peuvent passer ou proposer strictement plus de plis, dans n'importe quelle couleur, y compris la même. Impossible d'égaler le nombre en changeant de couleur. L'interface affiche le minimum légal et le maximum N.
3. Par défaut, faire un seul tour de table. La plus haute proposition gagne. À N, personne ne peut surenchérir, conclure immédiatement. Le premier doit proposer entre 0 et N, donc il existe toujours un gagnant.
4. Figer la couleur choisie comme atout et le nombre proposé comme annonce définitive du gagnant. Afficher un emblème de couleur à la place de la retourne. Le gagnant est le premier annonceur et ne reparle pas.
5. Repartir du voisin suivant le gagnant, dans le sens horaire. Chacun des P−1 autres joueurs fait une annonce ordinaire de 0 à N, même s'il a passé ou enchéri auparavant. Le dernier, immédiatement avant le gagnant, subit la restriction habituelle en comptant l'annonce figée. Le donneur physique ne change pas.
6. Par défaut, le gagnant de l'enchère entame le premier pli. Aucun multiplicateur, aucune prime de contrat.

**Exemple à vérifier en jeu.** D distribue 13 cartes à chacun. A propose 6 ♥, B propose 7 ♠, C propose 8 ♠, D passe. Atout ♠, C est fixé à 8. D annonce 2, A annonce 1, B ne peut pas annoncer 2 car 8 + 2 + 1 + 2 = 13. B peut annoncer 0. C joue en premier. À la donne suivante, A distribue si la partie continue.

### Jouer un pli

- En donne ordinaire, le joueur après le donneur entame. Ensuite le gagnant de chaque pli entame le suivant. L'ordre est horaire. La première carte fixe la couleur demandée pour ce pli.
- Fournir cette couleur est obligatoire si possible, y compris si quelqu'un a déjà coupé. Sinon toute carte est légale. Couper, surcouper ou monter en valeur reste facultatif. On peut entamer à l'atout.
- S'il y a des atouts, le plus fort atout gagne. Sinon la plus forte carte de la couleur demandée gagne. Une défausse hors couleur et hors atout ne gagne jamais.
- Incrémenter le compteur du gagnant une seule fois. Après N plis, la somme des plis remportés vaut N. Conserver un aperçu du dernier pli.

### Score et fin

Pour chaque joueur, avec A son annonce et R ses plis réalisés :

    delta = A === R ? 5 * Math.max(1, A) : -5 * Math.abs(R - A)

| Annonce | Réalisé | Points |
| ---: | ---: | ---: |
| 0 | 0 | +5 |
| 1 | 1 | +5 |
| 2 | 2 | +10 |
| 3 | 3 | +15 |
| 3 | 4 | −5 |
| 3 | 1 | −10 |
| 0 | 2 | −10 |
| 8 | 8 | +40 |

Scores cumulés à partir de zéro, négatifs autorisés. Entre les donnes, montrer par siège annonce, réalisé, écart, points signés et cumul. À la fin, le plus haut cumul gagne. Ex æquo possibles. Proposer revanche avec mêmes paramètres ou retour dans la salle.

### Conventions ajustables

Centraliser les choix non précisés dans les règles et la configuration. Valeurs initiales proposées : 3 à 6 joueurs, 4 par défaut, bots intermédiaires, montée jusqu'au maximum légal, carte sur le front à chaque donne à 1, as fort, sens horaire, premier donneur aléatoire, sommet unique, enchère en un passage avec ouverture obligatoire à partir de zéro, entame au gagnant de l'enchère, restriction au dernier annonceur effectif et victoire partagée en cas d'égalité. Garder séparés donneur, premier annonceur, entameur et joueur actif.

## 3. Direction artistique et interactions

**Le casino, dès l'étape 1.** Petit salon Art déco de nuit. Table ronde en noyer, bord rembourré, feutre vert profond, incrustations de laiton, abat-jour ambré, banquettes en velours et fenêtres bleu nuit. Le cône lumineux cadre la partie. Les coins de la pièce restent lisibles. Travailler les ombres de contact sous les mains et les cartes. Préférer une pièce compacte et finie à un vaste niveau vide.

**Les personnages.** Style 3D stylisé cohérent, silhouettes distinctes, visages lisibles, vêtements et coiffures contrastés. Au moins trois apparences sélectionnables dès le solo, visibles en marchant et en vue assise via les manches et les mains. Si aucun modèle n'est disponible, construire localement des personnages articulés avec tête, yeux, cheveux, épaules, coudes, poignets, mains et jambes. Animer marche, assise, respiration, regards vers l'orateur, prise et pose d'une carte. Ancrer l'éventail dans la main. Les adversaires montrent le dos de leurs cartes en jeu ordinaire. Aucune capsule ou carte flottante comme rendu final.

**La caméra fait partie du jeu.** À pied, caméra à la troisième personne avec collisions simples. Assis, vue subjective. Le cadre neutre montre le pli, l'atout et le haut de la main. Tourner la tête pour examiner les voisins, baisser les yeux pour déployer la main, recentrer en un geste. Limiter la rotation et empêcher de traverser un corps ou d'espionner des cartes. Les animations automatiques restent légères et désactivables. Aucune rotation forcée à chaque tour.

**Cartes et gestes.** Dessiner les 52 faces en haute résolution avec grands indices aux coins opposés, symboles et couleurs distincts. Cartes physiques légèrement épaisses, coins arrondis, dos géométrique original. Trier la main par couleur puis force. À 13 ou 17 cartes, prévoir un éventail agrandi défilable où chaque indice est lisible. Relever la sélection, atténuer les cartes illégales, expliquer la couleur à fournir. Glisser pour consulter, toucher pour sélectionner, confirmer pour jouer. La carte part de la main vers une place identifiée devant son propriétaire au centre. Marquer la gagnante, garder le pli visible environ 1,5 s puis ramasser vers le bon siège. Vitesse rapide disponible.

**Présence sociale.** Dès l'étape 1, proposer saluer, applaudir et hausser les épaules via une roue d'émotes. Produire des gestes des avatars, avec un délai entre deux gestes. Les bots réagissent aux événements publics. Bruits légers de chaise, froissement, carte sur feutre et ambiance de salle, volume réglable et mode silencieux. Utiliser des sons originaux ou autorisés.

**Commandes.** ZQSD, WASD ou flèches pour marcher, souris pour regarder, E pour s'asseoir, touches dédiées pour main et recentrage. Sur écran tactile, joystick à gauche à pied, glissement à droite pour regarder, boutons contextuels « S'asseoir », « Main », « Table », « Émotes ». Séparer glissement de caméra et sélection. Fonctionner sans verrouillage du pointeur. Prévoir cibles tactiles de 44 px minimum et marges des écrans à encoche. Paysage privilégié, portrait utilisable.

**Informations.** Afficher discrètement donne et sens de progression, numéro du pli, atout, donneur, joueur actif, annonce et plis de chaque siège. Exemple « Léa · 2 plis sur 3 annoncés ». Annonces et enchères accessibles en un panneau compact. Règles consultables à tout moment. Ne jamais couvrir les cartes au centre. Fournir un historique public et une aide contextuelle au premier tour. Les symboles complètent les couleurs.

## 4. Bots et moteur

- Une seule fonction de projection par siège fournit les informations autorisées à l'interface, aux bots et plus tard au réseau. Main personnelle seule en mode ordinaire, cartes des autres seules en mode front. Inclure les actions autorisées sans révéler l'identité de la carte cachée. Utiliser une action dédiée pour la poser. Aucun bot ne reçoit le paquet, les mains secrètes ou la graine du mélange.
- Facile : annonce plausible avec une marge d'erreur, jeu légal assez aléatoire. Intermédiaire : pondérer honneurs, longueur à l'atout, coupes possibles et position. Chercher à gagner économiquement s'il manque des plis, se défausser sans gagner une fois l'objectif atteint. Difficile : mémoriser les cartes publiques, déduire les couleurs épuisées et évaluer des distributions compatibles avec les observations sous un budget de calcul borné. Préférer le meilleur score attendu selon le vrai barème.
- Tous savent enchérir en évaluant les quatre couleurs, passer, respecter la dernière annonce interdite et estimer leur chance à une carte d'après les cartes visibles. Aucune attente infinie. Séparer temps de réflexion et délai d'animation.
- Si le dépôt est vide, utiliser TypeScript strict, Vite, Three.js et Vitest. Interface HTML accessible superposée à la scène. Garder une pile existante compatible. Ressources locales, licences consignées. Optimiser pour téléphone avec résolution adaptative, éclairage précalculé ou simplifié et peu d'ombres dynamiques. Viser 30 images/s sur mobile et 60 sur ordinateur. Mesurer avant d'annoncer un résultat.
- Séparer moteur pur, vues par siège, stratégies des bots, contrôleur de partie, scène, interface et stockage. Transitions explicites : salle → assise → distribution → retourne ou enchère → annonces → jeu → résultat du pli → pli suivant ou scores → donne suivante ou classement. Les animations consomment les événements du moteur. Une animation interrompue ne doit jamais bloquer la partie ni doubler un score.
- Valider phase, siège, tour, propriété et légalité de chaque action. Mélange reproductible en test. Sauvegarder localement paramètres et partie solo après chaque action validée. Restaurer sur rechargement sans rejouer une action. Annuler les anciens temporisateurs à la revanche.

## 5. Trois livraisons

### Étape 1 — Solo complet au casino

Implémenter toutes les règles ci-dessus, les deux parcours, les réglages, les trois niveaux, le casino, les personnages, les gestes, les cartes en main, la marche, l'assise, la caméra, le son, le tactile, la reprise et la revanche. Commencer par une boucle complète à quatre, puis valider les autres configurations. Consacrer une passe entière à la qualité de la vue assise. Livrer un client statique jouable sans serveur de jeu ni clé API. Prévoir un chemin de ressources compatible avec un sous-dossier GitHub Pages et un workflow de déploiement manuel documenté. Ne pas publier sans demande.

### Étape 2 — Tables privées et seconde ambiance

Ajouter un serveur TypeScript autoritaire par WebSocket avec création de salle privée, code et lien d'invitation, pseudonymes, choix du siège et de la tenue, état prêt, choix des paramètres par l'hôte et bots pour compléter. Synchroniser déplacements, assise, regards, émotes, annonces, plis et scores. Distinguer messages décoratifs et actions validées. Envoyer seulement la projection autorisée à chaque connexion. Gérer reconnexion au même siège par jeton privé, expiration, reprise par bot et départ de l'hôte. Refuser les actions périmées, dupliquées et hors tour. Tester avec plusieurs clients indépendants, notamment la carte au front. Documenter séparément l'hébergement du serveur et l'adresse à configurer dans le client.

Ajouter « La place », table de rue sous des guirlandes à la tombée du jour, pavés, façade de café, volets, passants discrets et ambiance extérieure. Même lisibilité que le casino. Les deux lieux sont disponibles en solo et entre amis. Étendre les tenues et animations. Garder le solo indépendant du réseau.

### Étape 3 — Lobby public

Ajouter liste de tables, filtres par lieu, places et format, partie rapide, état prêt, politique de déconnexion et d'inactivité, limitation des émotes, fonctions masquer et signaler. Éviter les entrées en cours de donne et protéger les salles privées. Tester plusieurs salles simultanées et l'absence de fuite entre elles. Ajouter un troisième lieu, un toit-terrasse panoramique, une fois le parcours public stable.

## 6. Vérifications avant livraison

1. Tester les séquences M = 1, 3 et 13. À quatre, aller-retour jusqu'à 13 = 25 donnes, 169 plis, une enchère et deux donnes à une carte avec le réglage par défaut. À quatre avec M = 12, toujours une retourne. À trois avec M = 17, une carte reste.
2. Automatiser les exemples d'annonce, d'enchère et chaque ligne du barème. Tester enchère à égalité refusée, changement de couleur, passes, ouverture à N, dernier annonceur différent du donneur et somme déjà supérieure à N.
3. Tester le suivi obligatoire, la coupe facultative, deux atouts concurrents, une défausse d'as perdante, l'entame à l'atout et la reprise de main par le gagnant.
4. Tester la confidentialité par siège. Changer la carte cachée avec une carte du talon sans modifier les observations publiques. La vue du joueur et la décision du bot à hasard identique doivent rester inchangées. Vérifier aussi les journaux et la distribution.
5. Simuler au moins 100 parties reproductibles couvrant tous les effectifs, modes et niveaux. Vérifier conservation des cartes, somme des plis, somme des annonces différente de N, unicité des actions et terminaison. Inclure une recharge en cours de pli.
6. Tester une vraie partie pilotée dans le navigateur, de l'assise à la revanche. Préparer en développement des accès directs à la donne à 1, à une main de 17 et à l'enchère de 13. Inspecter le casino, les cartes au front, l'éventail maximal et le pli sur ordinateur et écran mobile. Corriger chevauchements, cartes inversées, mains traversant la table et erreurs console. Si un test est impossible, le signaler précisément.
7. Fournir un README avec installation, lancement, tests, compilation, aperçu et déploiement. Exécuter les commandes disponibles. Conclure en français avec les fonctions réellement livrées, les commandes et résultats, les limites vérifiées et la manière la plus courte de jouer sur téléphone.
