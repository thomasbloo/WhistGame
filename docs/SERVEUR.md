# Héberger les parties entre amis

Le jeu en solo n'a besoin d'aucun serveur. Pour jouer entre amis, un petit programme Node.js garde les cartes, vérifie chaque coup et n'envoie à chaque joueur que ce qu'il a le droit de voir. Ce document explique où le lancer et comment dire au jeu où le trouver.

GitHub Pages ne sert que des fichiers : il peut héberger le jeu, **pas** ce serveur.

## Le plus simple : chez toi, sur le même Wi-Fi

```bash
npm install
npm run build        # compile le jeu dans dist/
npm run serveur      # sert le jeu ET les parties
```

Le terminal affiche une adresse « Sur le même réseau », par exemple `http://192.168.1.20:8787`. Tout le monde l'ouvre sur son téléphone et « Jouer entre amis » apparaît dans le menu. Il n'y a rien d'autre à régler : quand le serveur sert lui-même le jeu, celui-ci le trouve tout seul.

## Sur Internet avec Cloudflare (le plus simple à distance)

Cloudflare héberge le jeu et les parties gratuitement, sans ordinateur à laisser allumé ni commande à taper. Tout se fait depuis un navigateur, téléphone compris.

1. Crée un compte sur [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) et reste sur l'offre gratuite.
2. Ouvre **Workers & Pages** (parfois rangé sous *Compute*), puis **Create application** et **Import a repository**.
3. Connecte GitHub en n'autorisant que le dépôt `WhistGame`, puis choisis-le.
4. Remplis le formulaire ainsi, puis valide avec **Save and Deploy** :
   - nom du projet : `whist-game`, exactement ; un autre nom ferait échouer la publication
   - *Build command* : laisser vide
   - *Deploy command* : `npx wrangler deploy`
5. Après quelques minutes, Cloudflare affiche une adresse comme `https://whist-game.ton-nom.workers.dev`. Ouvre-la : « Jouer entre amis » est dans le menu.

Cette adresse suffit pour jouer : elle sert le jeu et les parties. Pour jouer aussi depuis GitHub Pages, voir « Donner l'adresse au jeu ».

Ensuite, chaque modification de la branche `main` republie cette adresse. **Une mise à jour interrompt les parties en cours** : évite d'en fusionner une pendant que des amis jouent.

- **Réglages** : `wrangler.jsonc`. `ORIGINES` y liste les autres sites autorisés à se connecter ; changer de domaine GitHub Pages demande de le modifier.
- **Limites de l'offre gratuite** : 100 000 requêtes par jour, les messages reçus d'un joueur comptant pour un vingtième, et une durée de fonctionnement qui couvre la journée entière pour ce serveur. Au-delà, le service s'arrête jusqu'à minuit UTC, sans facture. [Tarifs](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- **Essayer sur son ordinateur** : `npx wrangler dev`.

## Sur Internet, chez un autre hébergeur

Il faut un hébergeur capable de faire tourner Node.js 22 en continu et de relayer les WebSockets. Un seul processus suffit ; il tient dans une petite machine.

1. **Compiler.** `npm ci && npm run build && npm run build:serveur` produit `dist/` (le jeu) et `dist-serveur/serveur.mjs` (le serveur, un seul fichier sans dépendance à installer).
2. **Démarrer.** `node dist-serveur/serveur.mjs`, depuis le dossier du projet.
3. **Chiffrer.** L'adresse publique doit être en `https`. La plupart des hébergeurs s'en chargent ; sur ta propre machine, place un proxy (Caddy, nginx) devant le port 8787 et laisse-le relayer les WebSockets.
4. **Vérifier.** `https://ton-adresse/sante` doit répondre.

| Variable | Effet | Valeur par défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute ; beaucoup d'hébergeurs le fixent eux-mêmes | `8787` |
| `SITE` | Dossier du jeu à servir, ou `non` pour ne servir que les parties | `dist` |
| `ORIGINES` | Sites autorisés à s'y connecter, séparés par des virgules, par exemple `https://thomasbloo.github.io` | tous |
| `PROXY` | `1` si un hébergeur ou un proxy relaie les connexions ; sans lui, tous les joueurs semblent venir de la même adresse et la limite par adresse les bloquerait | vide |

Avec `PROXY=1`, le serveur croit l'adresse que lui transmet le proxy : ne l'active pas si le port est joignable directement depuis Internet.

## Donner l'adresse au jeu

Si le serveur sert aussi le jeu, il n'y a rien à faire. Si le jeu reste sur GitHub Pages, choisis une de ces trois façons, de la plus prioritaire à la moins prioritaire :

1. **Dans le lien** : `https://…/WhistGame/?serveur=wss://ton-adresse`. Les liens d'invitation la contiennent d'eux-mêmes quand elle diffère de celle du site.
2. **Dans les réglages du jeu**, champ « Serveur de parties » : vaut pour ce navigateur seulement.
3. **Pour tout le monde** : écrire l'adresse dans `public/serveur.json`, puis republier le site.

   ```json
   { "adresse": "wss://ton-adresse" }
   ```

Tant que ce fichier est vide, le menu ne propose pas de jouer entre amis. Une page `https` ne peut joindre qu'un serveur `wss` : un serveur de la maison sans certificat ne marche qu'avec la page qu'il sert lui-même.

## Ce que fait le serveur

- **Il décide de tout ce qui compte.** Mélange, tours, coups légaux et scores sont calculés chez lui. Une action hors tour, périmée ou envoyée deux fois est refusée.
- **Il n'envoie que la vue du siège.** Main des autres en jeu ordinaire, sa propre carte quand elle est au front, talon et graine du mélange : rien de tout cela ne quitte le serveur.
- **Il traite à part le décor.** Pas, regards et gestes sont relayés sans pouvoir changer la partie.
- **Il garde les places.** Après une coupure, un bot remplace l'absent au bout de 15 secondes ; le joueur reprend son siège dès son retour, grâce à un jeton gardé dans son navigateur. Dans la salle d'attente, la place est rendue après 90 secondes.
- **Il transmet l'hôte.** Si l'hôte s'en va, l'ami suivant prend le relais. Un salon vide disparaît après 15 minutes, un salon inactif après 2 heures.
- **Il se protège.** 200 salons au plus, 24 connexions par adresse internet, un débit limité par joueur, et une pause après plusieurs codes faux.

Les salons vivent en mémoire : redémarrer ou mettre à jour le serveur met fin aux parties en cours. Pour la même raison, ne lance qu'une seule copie du serveur derrière une adresse donnée. Il n'y a ni compte, ni base de données, et aucun pseudonyme n'est conservé.
