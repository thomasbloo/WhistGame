# Whist Game

Un jeu de cartes social en 3D, à jouer dans un navigateur sur ordinateur ou téléphone. Tu entres dans un petit salon Art déco, tu t'assois avec des personnages expressifs et tu essaies de réaliser **exactement** le nombre de plis que tu as annoncé.

Cette version contient l'étape 1 du projet : une partie solo complète contre des bots. Elle ne demande ni serveur de jeu, ni compte, ni clé.

## Lancer le jeu

Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

```bash
npm install      # une seule fois
npm run dev      # puis ouvrir http://localhost:5173
```

**Sur un téléphone**, relié au même réseau Wi-Fi que l'ordinateur : `npm run dev` affiche une adresse « Network » (par exemple `http://192.168.1.20:5173`). Ouvre-la dans Chrome. Tiens le téléphone couché pour une meilleure vue ; le mode debout fonctionne aussi.

## Commandes

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement, accessible sur le réseau local |
| `npm test` | Tests automatiques du moteur, des bots et de la confidentialité |
| `npm run typecheck` | Vérification des types |
| `npm run build` | Compilation du site statique dans `dist/` |
| `npm run preview` | Aperçu de la compilation sur le port 4173 |
| `npm run e2e` | Partie complète pilotée dans Chromium, à lancer après `npm run build` ; demande [Playwright](https://playwright.dev) |
| `npm run bake` | Régénère textures, personnages et éclairage précalculé (environ 6 minutes, inutile pour jouer) |

## Publier sur GitHub Pages

Le workflow `.github/workflows/deploy.yml` se lance **à la main** ; rien n'est publié automatiquement.

1. Fusionner le code dans la branche principale : GitHub n'affiche le bouton de lancement qu'à cette condition.
2. Dans *Settings → Pages*, choisir la source **GitHub Actions**.
3. Dans *Actions → Publier sur GitHub Pages*, cliquer sur **Run workflow**.

Les chemins sont relatifs : `dist/` fonctionne tel quel à la racine d'un domaine ou dans un sous-dossier.

## Jouer

- **À pied** : ZQSD, WASD ou flèches ; glisser la souris pour regarder ; `E` pour s'asseoir. Sur téléphone, pouce gauche pour marcher, glissement à droite pour regarder.
- **À table** : glisser pour tourner la tête, toucher un joueur pour le voir de près, toucher une carte pour la choisir, puis la toucher encore ou valider pour la jouer.
- **Clavier** : `F` ta main, `T` la table, `C` recentrer, `G` émotes, `J` carnet, flèches et `Entrée` pour choisir et jouer, `Échap` menu.

Les règles complètes sont dans le jeu, au menu. La partie est enregistrée dans le navigateur après chaque action.

### Accès directs pour le développement

Ces adresses installent directement à table, sans passer par le menu :

- `?essai=front` : donne à une carte, sur le front
- `?essai=main17` : main de 17 cartes, à trois
- `?essai=enchere` : paquet épuisé, enchère à 13 cartes
- `?essai=7` : donne de 7 cartes

Options à ajouter : `&joueurs=5`, `&donneur=0..5`, `&graine=42`, `&niveau=difficile`.

## Organisation du code

| Dossier | Rôle |
| --- | --- |
| `src/engine` | Règles pures et état de la partie, sans aucune dépendance à l'affichage |
| `src/engine/view.ts` | Seule fonction qui décide de ce qu'un siège a le droit de voir |
| `src/bots` | Stratégies ; elles ne reçoivent que la vue de leur siège et tournent dans un Web Worker |
| `src/scene` | Salon, personnages, cartes, caméra et mise en scène des événements |
| `src/app` | Contrôleur de partie, commandes, sauvegarde |
| `src/ui`, `src/audio` | Interface HTML et sons |
| `tools` | Fabrication hors ligne des modèles, textures et éclairage ; essai dans le navigateur |

Le moteur valide chaque action, la partie est enregistrée, puis la scène l'anime. Interrompre une animation ne peut donc ni bloquer la partie ni compter un score deux fois.

## Ressources et licences

Personnages, décor, textures, cartes et sons sont créés par le code de ce dépôt ; aucun fichier artistique tiers n'est utilisé.

- Polices [Jost*](https://fontsource.org/fonts/jost) et [Limelight](https://fontsource.org/fonts/limelight), sous SIL Open Font License 1.1
- [Three.js](https://threejs.org), sous licence MIT
