# Programmation Web — Projet : Jeux en ligne

L'objectif de ce projet est de réaliser un site permettant à ses utilisateurs de jouer l'un contre l'autre à des jeux de plateau tels que Tic-tac-toe, Puissance 4, Bataille navale, etc.

## 1. Design et fonctionnalités du site

La liste minimale de fonctionnalités décrites ci-dessous est imposée mais n'est pas exhaustive, toute extension de cette liste est la bienvenue.

L'énoncé est volontairement peu directif sur les choix d'interfaçage permettant la mise en œuvre des fonctionnalités demandées. Il faut réfléchir à la manière d'optimiser l'expérience de l'utilisateur via une interface fluide et lisible, minimisant le nombre de clics, privilégiant les gestes simples, etc.

1. Le site doit être consultable aussi bien sur un téléphone portable ou sur une tablette que sur un écran large, avec le même confort d'usage. Son esthétique est totalement libre, mais elle doit être uniforme et suffisamment riche visuellement.

2. Le site offrira au client la possibilité de se connecter soit en créant un nouveau compte, soit à partir d'un compte déjà créé ; la possibilité, lorsque le client est connecté, d'éditer les paramètres de son compte, et celle de se déconnecter.

3. Le site proposera un choix de jeux auxquels le client, une fois connecté, pourra jouer contre d'autres utilisateurs connectés. Connecté ou non, le client devra pouvoir accéder au moins aux informations suivantes :
   - **a.** La liste des jeux proposés ainsi qu'un descriptif de chaque jeu.
   - **b.** La liste des utilisateurs ayant un compte sur le site. Pour chacun d'entre eux :
     - i. La liste des jeux auxquels cet utilisateur accepterait de jouer.
     - ii. Pour chacun de ces jeux, le nombre de parties terminées et parmi celles-ci, le nombre de parties gagnées.
   - **c.** La liste des utilisateurs actuellement connectés. Pour chacun d'entre eux :
     - i. Sa disponibilité courante (disponible ou indisponible).
     - ii. Le cas échéant, une indication du fait qu'il est actuellement occupé à jouer à un certain jeu contre un autre utilisateur.

   La liste des jeux proposés contiendra au moins les jeux Tic-tac-toe et Puissance 4.

4. Un client A connecté et non occupé à jouer avec un autre client doit pouvoir :
   - **a.** Modifier sa disponibilité actuelle (disponible ou indisponible).
   - **b.** Modifier la liste des jeux auxquels il souhaiterait jouer (en retrouvant bien sûr ce choix à sa prochaine connexion).
   - **c.** Filtrer la liste des utilisateurs en isolant ceux souhaitant jouer à l'un des jeux auxquels A souhaiterait lui-même jouer.
   - **d.** Proposer à un utilisateur B apparaissant dans cette liste filtrée mais non connecté, une date et un horaire pour jouer à l'un de ces jeux communs. L'utilisateur B sera informé de cette proposition par un email généré et envoyé par le serveur.
   - **e.** Envoyer à un utilisateur B apparaissant dans cette liste filtrée, connecté mais indisponible ou occupé à jouer avec un autre utilisateur, une alerte informant B de son souhait de jouer à l'un de ces jeux communs. Quelle que soit son activité courante, l'utilisateur B verra brièvement cette alerte apparaître sur son écran.
   - **f.** Si A est dans un état disponible et seulement dans ce cas, proposer à un autre client B connecté, disponible et non occupé à jouer avec un autre client, de jouer immédiatement à l'un de ces jeux communs.

5. Lorsqu'un client A émet vers un client B une proposition de jeu dans les conditions décrites en 4f, le client B est immédiatement informé de cette proposition :
   - **a.** B peut ignorer la proposition de A. Au bout d'un certain délai, A sera informé de cette absence de réponse de B, ce qui terminera leur échange.
   - **b.** B peut refuser la proposition de A, qui sera informé de ce refus, ce qui terminera l'échange.
   - **c.** B peut accepter la proposition de A, qui sera informé de cet accord. Les deux clients devront chacun confirmer leur choix de passer à l'écran du jeu proposé.

6. Outre l'interface permettant à deux joueurs de gérer leurs coups, de recommencer une partie ou d'abandonner le jeu, l'écran d'un jeu devra contenir une fenêtre de chat permettant aux deux joueurs de communiquer en temps réel.

**Remarque.** Certaines de ces fonctionnalités supposeraient en principe une communication continue entre le serveur et les clients (ex. alerter un client d'une nouvelle proposition, mettre à jour la liste des clients connectés, mettre à jour les visuels de deux clients jouant l'un contre l'autre, de leur fenêtre de chat, etc).

Des outils existent pour permettre une telle forme d'interaction, mais on se limitera ici à une solution simpliste : un script côté client interrogera périodiquement le serveur (mettons, toutes les demi-secondes) à l'aide d'Ajax, pour lui demander s'il dispose de nouvelles données qui seront, le cas échéant, transmises par le serveur au client.

## 2. Implémentation

Le serveur du site sera implémenté en faisant un usage libre mais approprié des seuls outils suivants : **Bootstrap, jQuery, CSS, Node**, les modules **express, ejs et pg – PostgreSQL**, pour la gestion d'une base de données des utilisateurs, de leurs parties, leurs scores, et plus généralement de toute autre information utile au fonctionnement du site (aucune de ces données ne doit apparaître en dur dans le code : ces informations seront toutes stockées dans la base de données).

La base de données devra être intégralement initialisée par un script `.sql` (et non par le code JavaScript). Une fois initialisée (éventuellement avec plusieurs clients déjà enregistrés), la base doit permettre une démonstration immédiate et convaincante.