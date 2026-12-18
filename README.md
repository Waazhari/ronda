# 🃏 Ronda — jeu de cartes entre amis sur le WiFi

Application web multijoueur (2 ou 4 joueurs) pour jouer à la Ronda avec le jeu espagnol de 40 cartes.
Un ordinateur sert de **serveur**, chaque ami joue depuis le **navigateur de son téléphone** : chacun voit seulement ses propres cartes.

## Lancer la partie

1. Installer **Node.js** (version 18 ou plus) : https://nodejs.org — aucune autre installation nécessaire.
2. Sur l'ordinateur connecté au WiFi :
   - Windows : double-cliquer sur `lancer-windows.bat`
   - Mac / Linux : `./lancer.sh` (ou `node server.js` dans ce dossier)
3. Le terminal affiche une adresse du type `http://192.168.1.23:3000`.
4. Ouvrir cette adresse, saisir son prénom, choisir 2 ou 4 joueurs → **Créer une partie**.
5. Partager le lien affiché dans le salon (ou le code à 4 lettres). Les amis l'ouvrent sur leur téléphone, **connectés au même WiFi**.
6. Dans le salon, chacun peut choisir sa place (à 4 joueurs, les coéquipiers sont face à face). L'hôte lance la partie.

> Si les téléphones n'arrivent pas à se connecter : autoriser Node.js dans le pare-feu de l'ordinateur (Windows le demande au premier lancement → cocher « réseaux privés »).
> Port différent : `PORT=8080 node server.js`.
> Si un joueur recharge la page ou perd le WiFi, il retrouve sa place automatiquement en rouvrant le lien.

## Règles appliquées

**Cartes** : 1–7, Sota (10), Caballo (11), Rey (12) × 4 couleurs (oros, copas, espadas, bastos). La suite 7 → 10 est continue.

**Début** : tirage au hasard, la plus petite carte (As le plus faible) distribue et joue en dernier. Le joueur à sa droite commence. Le jeu tourne vers la droite.

**Distribution** : 2 joueurs : 4 cartes chacun à chaque tour (5 distributions). 4 joueurs : 4 cartes chacun, puis 3, puis 3. Le tapis commence vide.

**Annonces** (à chaque distribution, avant de jouer) — chacun appuie sur *Ronda*, *2 Rondas*, *Tringla* ou *Rien* :
- paire = **Ronda** (1 pt), deux paires = **2 Rondas** (2 pts), brelan = **Tringla** (5 pts) ;
- pendant la distribution, les autres voient seulement **le type** annoncé (Ronda, 2 Rondas, Tringla), jamais la valeur ;
- quand toutes les cartes de la distribution (3 ou 4) sont jouées, les valeurs sont révélées : la plus forte (Tringla > Ronda, puis la plus haute valeur) remporte **la somme** de toutes les annonces (ex. 3 Rondas → 3 pts ; 3 Rondas + 1 Tringla → 5 + 3 pts) ;
- ne pas annoncer une paire/un brelan qu'on a, ou annoncer sans l'avoir → **5 pts (bâtonnet) pour l'adversaire**, appliqué au moment de la révélation.

**Jeu** : chacun pose une carte à son tour.
- Si une carte de même valeur est sur le tapis, on la ramasse, plus la **suite continue** au-dessus (2 → 3, 4, 5… s'ils sont sur le tapis).
- **Bunt** : répondre avec la même valeur à la carte que le joueur précédent vient de poser → 1 pt.
- Si le joueur suivant répond encore avec la même valeur → **5 pts**, puis le suivant → **10 pts**.
- **Seul le dernier bunt compte** : celui qui répond fait perdre à l'adversaire les points de son bunt (un bunt à 5 annule le bunt à 1 adverse, un bunt à 10 annule le bunt à 5). La missa faite avec un bunt est annulée avec lui : elle ne compte qu'une fois, pour le dernier de la chaîne.
- **La chaîne s'arrête à chaque nouvelle distribution** : pas de bunt sur une carte posée pendant la distribution précédente (on peut seulement la ramasser normalement).
- **Missa** : ramasser et laisser le tapis vide → 1 pt.

**Dernière carte de la donne** (jouée par le donneur) :
- ne ramasse rien, ou ramasse avec un **As** → 5 pts pour l'adversaire, et il redistribue ;
- ramasse avec un **Rey** → +5 pts pour son équipe, la donne passe à droite ;
- ramasse avec une autre carte → la donne passe à droite.
- Les cartes restées sur le tapis vont au joueur qui a fait le **dernier pli** (la dernière prise).

**Alerte** : un message prévient tout le monde au moment de la dernière distribution (les 3 ou 4 dernières cartes des 40).

**Comptage** : l'équipe qui a plus de 20 cartes marque l'excédent (25 cartes contre 15 → 5 pts).

**Score** : 1 pt = caillou, 5 pts = bâtonnet. Un **set** se gagne à 20 points (4 bâtonnets) et **le point final doit être un bunt** : les autres points ne peuvent pas dépasser 19. Le bunt gagnant n'est validé qu'à la fin de la chaîne : si le joueur suivant a une carte de la même valeur, il peut répondre (bunt à 5) et annuler ce bunt, puis le premier peut répondre avec un 10. Le set est gagné quand plus personne ne répond (ou ne peut répondre). La **partie** se gagne en 2 sets (= 40 points). Ces deux valeurs sont réglables à la création.

### Choix d'interprétation
Quelques points du règlement étaient ouverts ; voici ce qui a été retenu (facile à changer dans `game.js`) :
- ramasser une carte du tapis qui n'est pas celle que le joueur précédent vient de poser est une prise normale (pas de bunt) ;
- 4 cartes identiques comptent comme Tringla ; annoncer « Ronda » avec deux paires est accepté (1 seul point) ;
- en cas d'égalité d'annonces entre équipes, le premier à jouer après le donneur l'emporte ;
- la pénalité de 5 pts s'applique aussi à une fausse annonce ;
- quand un set est gagné, la donne en cours s'arrête et un nouveau set commence (donne à droite).

## Affichage
- Les cartes sont les illustrations du jeu espagnol traditionnel (`public/cards/`, une image par carte : `valeur-couleur.jpg`).
- Chaque prise est montrée sur le tapis avant de disparaître : les cartes ramassées s'illuminent une par une, dans l'ordre (paire, puis la suite 3, 4, 5…), pour que tout le monde suive.
- **Bunt** : les deux cartes s'affichent avec un éclair ⚡ ; **5** : deux éclairs ; **10** : trois éclairs et un grand flash. **Missa** : un balai 🧹 passe sur le tapis.

## Bilan de fin de donne
Quand les 40 cartes sont jouées, un écran « Bilan de la donne » montre à tous :
- la dernière carte du donneur et le résultat (pénalité s'il ne ramasse rien ou ramasse avec un As, bonus avec un Rey, sinon rien) et qui distribue ensuite ;
- les cartes restées sur le tapis et le joueur qui les prend (dernier pli) ;
- le nombre de cartes ramassées par chaque camp et les points qu'il rapporte ;
- les points gagnés pendant la donne, par catégorie (annonces, bunt, missa, pénalités, dernière carte, cartes), et le score avant → après.

## Règles dans le jeu
Un bouton « 📖 règles » (accueil, salon et pendant la partie) affiche les règles en français, anglais, roumain et arabe. La langue choisie est mémorisée.

Le jeu ne suggère aucune carte : chacun joue ce qu'il veut.

## Robots

- **Jouer contre des robots** (accueil) : la partie démarre tout de suite, les autres places sont prises par des robots. À 4 joueurs, ton coéquipier est aussi un robot.
- Dans le salon, l'hôte peut mettre un **robot sur n'importe quelle place libre** (bouton « 🤖 Robot ici »), ou le **retirer**. À 4, on peut donc mélanger amis et robots, par exemple 2 amis + 2 robots, ou toi et un ami contre 2 robots.
- Le robot annonce toujours la vérité. Il cherche les bunts, les missas et les plus grosses prises, et évite de perdre sa dernière carte de donneur. Il attend la fin des animations avant de jouer.
- Quand le donneur est un robot, n'importe quel joueur peut lancer la distribution suivante.

## Chat

Bouton 💬 en bas à gauche, dans le salon et pendant la partie : messages libres et réponses rapides (👍 😂 🔥 Bunt ⚡ GG…). Quand la fenêtre est fermée, les messages s'affichent en bulle et un compteur indique les messages non lus. Les robots réagissent parfois (⚡😎, 🧹).

## Langues

Toute l'interface (accueil, salon, table, annonces, messages, journal, bilan, règles) existe en **français, anglais, roumain et arabe**. Le menu 🌐 est sur l'accueil, dans le salon et en haut de la table. Chaque joueur choisit sa propre langue, et le téléphone la retient. En arabe, le texte s'écrit de droite à gauche, mais la disposition de la table ne change pas. Les noms des cartes restent en espagnol.

## Fichiers
- `server.js` — serveur HTTP + temps réel (Server-Sent Events), aucun module externe
- `game.js` — moteur et règles du jeu
- `bot.js` — robot (annonces et choix de la carte)
- `public/` — interface (HTML/CSS/JS), `public/bg.jpg` — photo de fond (thé à la menthe), `public/rules.js` — règles en 4 langues, `public/i18n.js` — traductions de l'interface
- `test/sim.js` — tests des règles + 600 parties simulées (`npm test`)
