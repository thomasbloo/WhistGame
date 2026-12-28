# Whist Game

Un jeu de cartes social en 3D, à jouer dans un navigateur sur ordinateur ou téléphone. Tu choisis un lieu, le grand casino Art déco ou la place d'un village à la tombée du jour, tu t'assois avec Bruno, Victoria, Marcel, Roxie ou Tony et tu essaies de réaliser **exactement** le nombre de plis que tu as annoncé.

Seul contre des bots, il ne demande ni serveur, ni compte, ni clé. Entre amis, il s'appuie sur un petit serveur à lancer chez soi ou en ligne.

## Lancer le jeu

Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

```bash
npm install      # une seule fois
npm run dev      # puis ouvrir http://localhost:5173
```

**Sur un téléphone**, relié au même réseau Wi-Fi que l'ordinateur : `npm run dev` affiche une adresse « Network » (par exemple `http://192.168.1.20:5173`). Ouvre-la dans Chrome. Tiens le téléphone couché pour une meilleure vue ; le mode debout fonctionne aussi.

## Jouer entre amis

```bash
npm run build && npm run serveur
```

Chacun ouvre l'adresse « Sur le même réseau » affichée dans le terminal, puis **Jouer entre amis**. L'hôte crée une table, partage le code ou le lien, choisit les règles et le lieu ; des bots occupent les chaises libres. Une coupure ou une page rechargée ramène au même siège.

Pour jouer à distance, ou depuis le site GitHub Pages, le serveur doit être en ligne. Le plus simple est de l'héberger gratuitement sur Cloudflare, depuis un navigateur : voir [docs/SERVEUR.md](docs/SERVEUR.md).

## Commandes

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement, accessible sur le réseau local |
| `npm test` | Tests automatiques du moteur, des bots, du serveur et de la confidentialité |
| `npm run typecheck` | Vérification des types |
| `npm run build` | Compilation du site statique dans `dist/` |
| `npm run preview` | Aperçu de la compilation sur le port 4173 |
| `npm run serveur` | Serveur des parties entre amis, qui sert aussi `dist/`, sur le port 8787 |
| `npm run build:serveur` | Compilation du serveur en un seul fichier, `dist-serveur/serveur.mjs` |
| `npm run e2e` | Partie solo pilotée dans Chromium, à lancer après `npm run build` ; `E2E_LIEU=place` pour la jouer sur la place ; demande [Playwright](https://playwright.dev) |
| `npm run e2e:amis` | Partie entre deux navigateurs sur le serveur compilé, après `npm run build` ; `E2E_SERVEUR=cloudflare` pour la version Cloudflare |
| `npm run bake` | Régénère textures, personnages et éclairage précalculé (plusieurs minutes, inutile pour jouer) |

## Publier sur GitHub Pages

Le workflow `.github/workflows/deploy.yml` se lance **à la main** ; rien n'est publié automatiquement.

1. Fusionner le code dans la branche principale : GitHub n'affiche le bouton de lancement qu'à cette condition.
2. Dans *Settings → Pages*, choisir la source **GitHub Actions**.
3. Dans *Actions → Publier sur GitHub Pages*, cliquer sur **Run workflow**.

Les chemins sont relatifs : `dist/` fonctionne tel quel à la racine d'un domaine ou dans un sous-dossier.

## Jouer

- **À pied** : ZQSD, WASD ou flèches ; glisser la souris pour regarder ; `E` pour s'asseoir. Sur téléphone, pouce gauche pour marcher, glissement à droite pour regarder.
- **À table** : glisser pour tourner la tête, toucher un joueur pour le voir de près, toucher une carte pour la choisir, puis le bouton « Jouer » pour la poser. Toucher deux fois une carte ne la joue pas.
- **Annoncer** : prends un jeton numéroté sur le tapis, puis confirme. Un jeton barré est interdit par la règle du dernier annonceur ; le toucher explique pourquoi. À l'enchère, une première rangée de jetons porte les couleurs.
- **Voir l'atout** : touche la carte retournée au centre, ou le symbole en haut à gauche (`A` au clavier), pour l'afficher en grand.
- **Compteurs** : devant chaque joueur, plis faits / plis annoncés. Blanc tant qu'il en manque, vert quand le compte est bon, rouge au-delà ; le cadre s'illumine pour le joueur actif.
- **Tenir ses cartes** : au centre à deux mains par défaut, `T` pour les baisser à gauche et observer la table, `F` pour les lever près des yeux.
- **Clavier** : `C` recentrer, `G` émotes, `J` carnet, flèches et `Entrée` pour choisir et valider une carte ou un jeton, `Échap` menu.

Les réglages offrent quatre volumes séparés (table, voix, ambiance, musique) et trois qualités d'image : basse, moyenne et haute, avec ombres et halo des lampes débrayables.

Les règles complètes sont dans le jeu, au menu. La partie est enregistrée dans le navigateur après chaque action.

### Accès directs pour le développement

Ces adresses installent directement à table, sans passer par le menu :

- `?essai=front` : donne à une carte, sur le front
- `?essai=main17` : main de 17 cartes, à trois
- `?essai=enchere` : paquet épuisé, enchère à 13 cartes
- `?essai=7` : donne de 7 cartes

Options à ajouter : `&joueurs=5`, `&donneur=0..5`, `&graine=42`, `&niveau=difficile`, `&avatar=bruno`, `&tenue=0..4`, `&lieu=place`.

## Organisation du code

| Dossier | Rôle |
| --- | --- |
| `src/engine` | Règles pures et état de la partie, sans aucune dépendance à l'affichage |
| `src/engine/view.ts` | Seule fonction qui décide de ce qu'un siège a le droit de voir |
| `src/bots` | Stratégies ; elles ne reçoivent que la vue de leur siège et tournent dans un Web Worker |
| `src/scene/world` | Géométrie du casino (`room.ts`) et de la place (`square.ts`), matériaux et lumières |
| `src/scene/characters` | Distribution, squelette commun, animations, gestes et expressions |
| `src/scene/cards` | Atlas des 52 cartes et rendu instancié |
| `src/scene/props.ts` | Jetons d'annonce, compteurs mécaniques, marques du donneur et de l'atout |
| `src/scene/life.ts` | Figurants : barman et clients du casino, serveur, terrasse et passants de la place |
| `src/scene/camera.ts`, `director.ts`, `post.ts` | Caméra, mise en scène des événements, halo |
| `src/app` | Contrôleurs de partie (`match.ts` en solo, `online.ts` et `friends.ts` entre amis), commandes, sauvegarde |
| `src/net` | Messages échangés avec le serveur, connexion et reprise après coupure |
| `server` | Serveur des parties entre amis : salons, sièges, bots remplaçants ; `index.ts` pour Node.js, `cloudflare.ts` pour Cloudflare |
| `src/ui`, `src/audio` | Interface HTML et sons |
| `tools` | Fabrication hors ligne des modèles, textures et éclairage ; essai dans le navigateur |

Le moteur valide chaque action, la partie est enregistrée, puis la scène l'anime. Interrompre une animation ne peut donc ni bloquer la partie ni compter un score deux fois.

## Ressources et licences

- **Cartes** : planche fournie par le propriétaire du dépôt (`assets/reference/cartes.png`), découpée et nettoyée par `npm run bake:cards`.
- **Personnages, casino et place** : modèles 3D originaux, créés par le code de ce dépôt d'après les planches de référence du propriétaire pour le casino et ses joueurs. Ces planches ne servent pas de texture et ne sont pas affichées dans le jeu.
- **Textures et bruitages** : créés par le code.
- **Musiques** : « Welcome to the Casino » (menu) et « Whist Game Theme » (partie), créées avec Suno et fournies par le propriétaire du dépôt (`public/music`).

- Polices [Jost*](https://fontsource.org/fonts/jost) et [Limelight](https://fontsource.org/fonts/limelight), sous SIL Open Font License 1.1
- [Three.js](https://threejs.org), sous licence MIT
