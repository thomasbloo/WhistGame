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

## Sur Internet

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
- **Il se protège.** 200 salons au plus, 24 connexions par adresse, un débit limité par joueur, et une pause après plusieurs codes faux.

Les salons vivent en mémoire : redémarrer le serveur met fin aux parties en cours. Pour la même raison, ne lance qu'une seule copie du serveur derrière une adresse donnée. Il n'y a ni compte, ni base de données, et aucun pseudonyme n'est conservé.
