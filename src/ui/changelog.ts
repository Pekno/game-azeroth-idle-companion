/*
 * The game's versions and the notes the players read (ui/notes.ts). A version is a semantic version `X.Y.Z` (src/version.ts), the next
 * one after the highest of the git tags and this list's top entry, taken by `npm run release`: a fix (Z + 1) when the release's
 * player lines are all « Corrections », a minor (Y + 1) otherwise, a major (X + 1) only when the owner starts it with `--major`.
 * The versions up to 176 were `vNN` integers and are written `0.NN.0` (v176 is 0.176.0). The top entry is the game's version (the
 * build shows it, ui/version.ts); its commit is tagged `vX.Y.Z` in git; a deploy promotes one tag to production
 * (.github/workflows/deploy.yml), whose GitHub Release lists every version since the previous promotion (tools/release-notes.ts).
 *
 * A new version: its entry on top (the next version, the day, a title, the lines a player reads, in French: what they
 * will see or do differently, not how the code changed; no lines for a version players can't see), committed as « vX.Y.Z: … »
 * and tagged `vX.Y.Z` on that commit. tests/unit/changelog.test.ts checks the list. The notes start at v0.117.0 (the versions before
 * it live in the git tags, the pull requests and docs/design/history.md). Pure data and pure functions: vite.config.ts and the tools import this module.
 */

import { compareVersions, parseVersion, tagOf } from '../version.ts';

/** One version's notes. */
export interface Release {
  /** The version, `X.Y.Z` (the git tag `v<version>`); the versions up to 176 are `0.NN.0`. */
  version: string;
  /** The day it was made, 'YYYY-MM-DD'. */
  date: string;
  /** One line that says what the version is about. */
  title: string;
  /** What changed for the player, by kind (« Nouveautés », « Changements », « Corrections »); empty: nothing they can see. */
  sections: readonly { head: string; items: readonly string[] }[];
}

export const CHANGELOG: readonly Release[] = [
  {
    version: '0.200.0',
    date: '2026-12-27',
    title: 'Ton héros suit les quêtes d’une zone à l’autre et ne perd plus son temps en allers-retours',
    sections: [
      {
        head: 'Changements',
        items: [
          'Avec le voyage automatique, quand ta zone n’a plus de quête pour ton héros, il part pour une zone qui en a au lieu d’y chasser des heures. Tu le vois voyager plus souvent et monter de niveau plus vite.',
          'À son départ, tu lis « Plus de quête pour toi à… » ; « est trop facile pour toi » ne s’affiche que si les monstres de la zone ne rapportent plus rien.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Feralas (Alliance) : à court de provisions sur le continent, ton héros ne reprend plus le bateau pour un aller-retour juste pour acheter à manger. Si sa pierre de foyer n’est pas prête, il continue et se repose plus lentement.',
          'Sac plein à Thorium Point (Horde) : ton héros va vendre à la ville la plus proche qui achète, au lieu de dormir sur place en boucle sans plus jamais gagner de niveau. À court de provisions, il va de même là où l’on en vend.',
        ],
      },
    ],
  },
  {
    version: '0.199.0',
    date: '2026-12-26',
    title: 'Le jeu s’apprend par des leçons animées, la sortie suit un itinéraire parmi de vrais monstres, et chaque auberge est une ville',
    sections: [
      {
        head: 'Changements',
        items: [
          'Le jeu s’apprend par des leçons animées : l’écran s’assombrit, le contrôle dont on parle reste éclairé, une main montre le geste et une bulle l’explique. Chaque leçon se joue une seule fois, quand son sujet arrive à l’écran, le jeu en pause ; Échap ou « Passer » la ferme. Aucune leçon ne s’ouvre sous une souris en mouvement : ton clic passe d’abord. Une invitation, une proposition de donjon ou un jet de butin se répondent même sous leur leçon : un clic sur leur bouton la ferme et compte.',
          'Plus de cinquante leçons, du premier combat à la soirée de raid : les quêtes et leur journal, la barre de sortie, les ordres donnés sur la carte, l’ordre des sorts, la ville onglet par onglet, les métiers, la recherche de groupe, les donjons et les jets de butin, les champs de bataille, la guilde (recrutement, calendrier, rangs, ordres).',
          'L’écran grandit avec ton héros. Au niveau 1, la barre de menus ne montre que l’essentiel ; Hauts faits, Talents, Recherche de groupe et Guilde arrivent à leur moment, un par un : l’écran s’assombrit autour du nouveau bouton et une bulle le nomme, aussi au retour d’une absence où ton héros a passé le niveau. Les onglets de la ville suivent : Fournitures et Métiers au niveau 5, Registre, Intendant et Mannequin au niveau 10, Émissaire au niveau 20, Écuries au niveau 40 (10 pour un chasseur).',
          'Le suivi des quêtes ne montre d’abord que la quête ; le compte de la zone, l’éloignement, la pierre de foyer et les provisions s’y ajoutent au niveau 3, avec leur leçon.',
          'Aide est maintenant la liste des leçons, par thème : « Rejouer » en relance une, « Tout revoir » les rejoue toutes. La case « Leçons » décochée, plus rien ne se joue seul et tout l’écran est là dès le niveau 1.',
          'La bourse à côté des menus disparaît : au-dessus d’un monstre, d’un coffre ou d’un filon qui scintille, le pointeur devient la bourse de butin, et un clic droit y rouvre la fenêtre de butin fermée. En donjon aussi : tant que ton butin attend, le combat reste à l’écran et ses monstres tombés scintillent.',
          'Plus de temps pour répondre : 40 s pour une proposition de donjon ou de champ de bataille, 60 s pour une invitation de groupe, avec les secondes restantes affichées sous la barre.',
          'La carte dit ce qu’un clic fait (« Clic sur une icône : un ordre »), et une icône qui ne prend pas d’ordre le dit dans sa fiche. Dans sa légende, « Auberge » et « Maître de vol » se cliquent : ton héros y va.',
          'L’indicateur de file nomme ce que tu attends quand tu es inscrit à un donjon et à un champ de bataille à la fois.',
          'Le suivi donne la raison d’une quête « En attente », et le journal d’une zone vide renvoie à cette liste.',
          'La sortie suit désormais un itinéraire à travers la zone, tiré de ton journal de quêtes : tu combats les monstres qui t’aperçoivent sur ton chemin.',
          'Un objectif remplace la longueur de la sortie : Quêtes, Chasser, Récolter ou Traquer, à choisir sur la barre ou en repartant de la ville.',
          'Pour une quête de monstres, le héros va au camp le plus proche.',
          'La sortie s’arrête aussi quand les sacs sont pleins ou l’équipement usé sous 25 % ; un résumé t’accueille au retour.',
          'L’itinéraire est tracé sur la carte de la zone.',
          'Clique une icône de la carte de zone (quête, objectif, combat, ville, maître de vol) : ton héros y va et fait ce travail, puis reprend son itinéraire. « Annuler » sur la carte ou la barre de sortie.',
          'Sur la route : une rencontre (un rare, un filon, un groupe d\'élites, des joueurs ennemis) peut arrêter la marche ; tu choisis, ou la prudence l\'emporte au bout de quelques secondes.',
          '« Sur la route » : un aventurier attaqué par un monstre te demande de l’aide. Tu peux continuer ton chemin ou l’aider en combattant son agresseur.',
          '« Sur la route » : un donneur de quête près du chemin peut te proposer sa quête. Tu la prends tout de suite ou tu continues.',
          '« Sur la route » : si tu arrives blessé ou à court de mana devant un combat, tu choisis de te reposer d’abord ou de continuer.',
          'La carte de zone marque d\'une étoile les rencontres à venir sur ton itinéraire.',
          'Le résumé du retour compte tes choix sur la route.',
          'Chaque point d’apparition est un vrai monstre : tué, il réapparaît après son propre délai, et les monstres d’une même faction qui se tiennent ensemble attaquent ensemble.',
          'Les voyages à pied traversent les zones et combattent ce qu’ils croisent ; le trajet contourne les camps trop forts.',
          'En chemin, tu contournes désormais tous les camps qui t’attaqueraient à vue, et plus seulement les monstres plus forts que toi. Un monstre de plus bas niveau te repère de moins loin : tu passes plus près de lui.',
          'Un groupe de monstres trop fort pour toi est contourné (« Sur la route » te laisse le choix quand il reste un moment), et après une mort tu contournes ce qui t’a tué.',
          'De retour d’un donjon, le héros reprend son voyage là où il était.',
          'Le résumé d’absence dit ce qu’un voyage à pied a coûté : « Sur la route : 12 combats · 2 morts · 1 voyage abandonné ».',
          'Les coffres de la route sont ceux de Classic, à leur place : ton chemin passe à moins de 90 mètres d’un coffre, tu y vas et tu l’ouvres. Il donne ses pièces et son butin de Classic, puis met un moment à revenir. Les coffres verrouillés restent clos.',
          'Les coffres tirés au hasard sur la route n’existent plus : une zone sans coffre n’en a pas.',
          'Le cueilleur voit les filons et les herbes proches sur la minicarte.',
          'En combat, clique sur l’incantation d’un monstre (sous son cadre de cible) pour l’interrompre tout de suite avec ton sort d’interruption.',
          'Tes sorts d’urgence (Shield Block, Evasion, Blessing of Protection, Innervate…) brillent sur la barre d’action quand le combat tourne mal (Shield Block et Evasion sous 50 % de vie, Blessing of Protection quand un allié passe sous 50 %, Innervate quand un soigneur passe sous 30 % de mana) : un clic les lance aussitôt. Sans clic, ton héros les joue comme avant.',
          'Un combat perdu en zone n\'est plus forcément une mort : ton héros et ses compagnons ralentissent l\'ennemi s\'ils le peuvent (Frost Nova, Hamstring, Concussive Shot…), puis battent en retraite. Pas de butin ni d\'XP, et le groupe contourne ensuite les monstres qu\'il croisait en chemin.',
          'Les lanceurs de sorts et les chasseurs engagent le combat à distance : leur premier sort part sur un monstre qui n’attaque pas encore, et il ne charge qu’une fois touché.',
          'Un coup reçu pendant une incantation la retarde, comme dans Classic : 1 s au premier coup, puis 0,8, 0,6, 0,4 et 0,2 s ; une canalisation perd autant. La barre d’incantation recule, et la résistance au recul donne une chance de ne pas reculer du tout.',
          'Les talents qui protègent une incantation des coups reçus (Burning Soul, Healing Focus, Nature\'s Focus, Spiritual Focus, Intensity, Fel Concentration, Improved Arcane Missiles, Improved Entangling Roots) et l\'aura Focused Casting fonctionnent désormais, et les sorts que Classic ne retarde jamais ne reculent plus.',
          'Le prêtre, le paladin et le chaman apprennent leur sort de résurrection chez leur maître (Resurrection, Redemption, Ancestral Spirit) : hors combat seulement, comme dans Classic.',
          'Après un combat gagné, le prêtre, le paladin, le chaman ou le druide relève les morts avec son vrai sort : son temps d’incantation, son coût en mana (il boit d’abord s’il en manque), et la vie et la mana de son rang, comme dans Classic. Pareil en donjon, où plusieurs soigneurs relèvent en même temps.',
          'La vie et le mana remontent aussi pendant les pauses : butin, donneur de quêtes, récolte, rencontres sur la route, ville, voyages.',
          'Après une défaite du groupe, les vainqueurs restés debout, monstres ou joueurs, quittent l’écran par la droite, dans la zone, en donjon comme en champ de bataille.',
          'Un elfe de la nuit mort court vers son corps sous la forme d’un feu follet, comme dans Classic, et non plus en fantôme. Cela vaut pour le héros comme pour ses compagnons.',
          'Chaman « Amélioration » : Lightning Bolt est sur sa barre dès le niveau 1, à la deuxième place. Il le lance pour engager, sur un ennemi qu’aucun coup n’a encore touché, puis se bat au corps à corps : il ne le relance pas dans la mêlée. Tes coéquipiers et les joueurs ennemis font de même ; le chaman soigneur garde le sien comme avant.',
          'Un Lightning Bolt placé à la main sur la barre d’un chaman « Amélioration » suit la même règle.',
          'La ligne « Ton équipement tient… étapes » disparaît : les monstres ne frappent plus plus fort à mesure que tu t’éloignes de l’auberge.',
          'Les effets en préparation d\'un sort se placent sur la main de chaque race, ou au bout du bâton et sur le bouclier qu\'elle tient, au lieu d\'un même point pour toutes.',
          '« Voyager automatiquement vers la meilleure zone » est décoché pour un nouveau héros : il reste dans sa zone tant que tu ne l’envoies pas ailleurs, au lieu de partir dès sa création. Un héros déjà créé garde son réglage.',
          'Changer de zone : la pierre de foyer ramène désormais le héros à son foyer (l’auberge ou son point de départ), et il marche de là jusqu’au maître de vol, au lieu d’apparaître directement dans la capitale. Les changements de zone sont donc un peu plus longs.',
          'Feralas : un héros de l\'Alliance prend toujours le bateau entre la côte et l\'île de Feathermoon, et ne traverse plus le chenal à la nage. Il attend le bateau au ponton, donc la zone est plus lente pour lui.',
          'Un maître de vol s’apprend en passant à moins de 55 m de lui, plus en arrivant dans sa zone.',
          'Chaque auberge et chaque camp de maître de vol est une ville, et une ville n’offre que ce que Classic y met : les onglets et les bâtiments de la rue ne montrent que les personnes qui s’y trouvent.',
          'Orgrimmar, Undercity, Thunder Bluff, Stormwind City, Ironforge et Darnassus sont des villes, avec ce qu’elles seules ont : le registre de guilde, l’intendant du JcJ et le mannequin d’entraînement.',
          'La page « Émissaire » est maintenant celle de l’émissaire de la faction : elle s’ouvre là où il se tient, et seulement là. Il y vend les biens de sa faction et reprend ce qu’elle demande.',
          'Un émissaire qui ne vit dans aucune ville (Gorn One Eye, pour Timbermaw Hold, à Felwood) a son icône sur la carte de la zone : un clic y envoie ton héros, et sa page s’ouvre à son arrivée.',
          'Lokhtos Darkbargainer, l’émissaire de la Thorium Brotherhood, se tient dans Blackrock Depths : sa page s’ouvre quand ton groupe arrive à lui, jusqu’à la fin du donjon.',
          'Quand des sorts attendent, le héros termine sa sortie dans la ville la plus proche qui a le maître de sa classe, et le trajet est affiché sous « Entraînement ».',
          'Avec « Apprendre automatiquement », ton héros ne quitte plus sa route pour le maître de sa classe tant que son or ne paie pas tous les rangs qui l’attendent, ou un rang d’un sort de sa barre. Sinon, il apprend à la prochaine nuit passée dans une ville qui a son maître.',
          'La nuit, tes sorts passent avant tes potions : un voyage chez ton maître de classe ne finit plus à quelques pièces du dernier sort.',
          'Les nouveaux sorts d’un niveau disent où les apprendre : à l’onglet « Entraîneur » de la ville, ou seuls à la prochaine nuit à l’auberge.',
          'La carte d’une zone se zoome jusqu’à ×3 : molette sur le pointeur, glisser pour la déplacer, ou les boutons « − » et « + » ; les repères gardent leur taille.',
          'Sur la minicarte, survoler une icône affiche son nom : un filon ou une herbe, une auberge, un maître de vol, un point de quête.',
          'La minicarte montre la zone où se trouve le héros sur la route, avec sa flèche à sa place, dès qu\'il en franchit la frontière.',
          'Franchir à pied la frontière d\'une zone affiche son nom, comme à l\'arrivée.',
          'Le profil d’un joueur (membre, recrue, contact ou inconnu du groupe) s’ouvre dans un nouvel onglet « Profil » de la fenêtre Inspecter.',
          'Le volet de la guilde garde ses boutons et l’essentiel, et un bouton « Profil complet » ouvre le reste.',
          'Nouvelle leçon : « Le profil d’un joueur ».',
          'Fiche de personnage (C) : les onglets sont ceux que le cadre dessine en bas, et tes réputations (avec ta monture et ta collection de rares) ont leur onglet « Réputation ».',
          'La route montre la zone où se trouve vraiment le héros : en marchant d’une zone à l’autre, en bateau ou en zeppelin, le décor change dès qu’il passe la frontière, sans attendre l’arrivée, et le nom au-dessus de la minicarte suit.',
          'Le passage d’une zone à l’autre se fait en douceur : la frontière arrive par la droite et défile avec la route, le ciel, les arbres et le sol de la nouvelle zone remplaçant peu à peu ceux de l’ancienne.',
          'En attendant un zeppelin, ton héros marche jusqu\'à la tour du quai (celle d\'Orgrimmar, de Grom\'Gol ou d\'Undercity), y entre par la porte comme à l\'auberge, et la caméra monte avec lui jusqu\'à la plateforme où il attend ; le zeppelin arrive par la gauche, s\'amarre le long de la plateforme et il monte à bord.',
          'La traversée en zeppelin reste en altitude : à l\'arrivée, il s\'amarre à la tour d\'en face, le groupe redescend et ressort par sa porte.',
          'Les tours et le zeppelin sont à l\'échelle des bâtiments de la ville : le groupe tient sur le pont du zeppelin et se tient dans sa nacelle, pas posé dessus. Son filet est ajouré et son hélice tourne.',
          'Au port, le groupe s’avance sur un long ponton de bois jusqu’à n’avoir plus que la mer autour de lui : le rivage et l’eau arrivent avec la route.',
          'Le navire est à la taille des bâtiments de la ville et du zeppelin. Il passe au loin sur l’horizon derrière le groupe, disparaît pour virer de bord, puis revient tout près se ranger le long du ponton, la proue vers le large.',
          'Le groupe marche sur les planches du ponton, derrière ses pieux les plus proches, monte sur le pont et se tient derrière le bastingage ; à l’arrivée, le ponton d’en face glisse le long du navire et le groupe y descend.',
          'L’eau est plus vivante : écume au rivage, sillage le long de la coque, remous autour des pieux du ponton. Sous le ponton, l’eau reste en place autour des pieux au lieu de glisser plus vite que lui.',
          'Les ascenseurs de Kalimdor sont à l’échelle des zeppelins, des bateaux et des bâtiments de la ville, et le trajet dure le temps du jeu original (10 s).',
          'Le groupe se tient sur le plancher de la cabine, derrière ses montants et les piliers du ponton, plus par-dessus.',
          'En haut, la passerelle de l’ascenseur avance au-dessus du vide depuis la falaise : en descendant, le groupe s’y engage, et la cabine plonge hors de vue avant d’arriver au ponton d’en bas.',
          'L’eau de la route est celle du jeu : la texture animée des lacs et de la mer, aux couleurs de chaque zone, plus claire au bord et de plus en plus sombre au large.',
          'Le rivage se fond dans l’eau par une trame de pixels, et le décor n’est plus coupé : le ciel, le fond et les arbres restent entiers.',
          'En nageant loin de la rive, les arbres de l’autre bord rapetissent et pâlissent ; au port et pendant la traversée en bateau, c’est la mer du jeu.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Durotar : « Burning Blade Medallion » n’est plus proposée dès le niveau 1. Elle demande de nouveau « Vile Familiars », qui manquait à la zone.',
          'Champs de bataille : un joueur relevé au cimetière reste dans le combat qu’il rejoint, même quand celui où il était tombé se termine.',
          'Les villes sans maître de vol portent leur vrai nom : tu dors à Goldshire, à Kharanos ou à Brill, et plus chez « Innkeeper Farley ».',
          '« Sur la route » : « Prendre la quête » indique le temps de la quête entière, pas seulement le détour, et l’XP qu’elle rapporte à la remise.',
          '« Sur la route » : un combat proposé compte dans son temps le butin et le repos qui suit, et son risque tient compte de ta vie actuelle.',
          'Le temps restant d’un effet sous une heure s’écrit « 1 h » au lieu de « 60 m » dans sa première minute.',
          'Avec « Voyager automatiquement », un héros qui a dépassé sa zone de départ n’y reste plus bloqué quand la zone de son niveau est celle de l’autre faction : il part chasser dans une zone de son niveau où il peut se battre.',
          'Quand la route change de zone, la nouvelle zone n’apparaît plus en entier une fraction de seconde avant de se fondre dans l’ancienne.',
          'Sur la carte de la zone, l’étoile des moments de la route se voit enfin : elle est plus grande et cernée de noir sur le vert.',
          'Dans une capitale, les dix onglets de la ville se rangent sur deux rangées : plus de nom coupé ni d’onglets qui se touchent.',
          'Un monstre rare, un filon, une bande de monstres ou des joueurs ennemis sur ta route ouvrent bien « Sur la route » même quand tu viens de fouiller des corps : la question n’était jamais posée après un butin.',
          'La fenêtre d’un donneur de quêtes ne passe plus sous une autre fenêtre.',
          'La bannière de niveau ne se rejoue plus quand la souris repasse là où ses sorts étaient affichés, et n’y retient plus les clics.',
          'La recherche de groupe ouvre les champs de bataille sur le premier que ton niveau permet, et dit « Niveau N requis » pour les autres, comme pour chaque donjon verrouillé.',
          'Les maîtres de vol de Darkshire (Duskwood), de Kargath (Badlands) et de Nijel\'s Point (Desolace) sont de nouveau ceux de leur zone : la carte les montre et un héros qui y arrive les découvre. Ils étaient rangés dans la zone voisine.',
          'Thalanaar est compté en Feralas, comme son nom de vol l\'indique (un vol de l\'Alliance vers Thousand Needles s\'y pose toujours), et les deux maîtres de vol de Moonglade ne sont plus appris en arrivant à Winterspring.',
          'Les marchands de vivres des villes en bordure de zone (Tarren Mill, Malaka\'jin, the Bulwark) sont ceux de la zone où ils se tiennent.',
          'Un nouveau héros reste dans sa zone de départ au niveau 1 : le mort-vivant ne quitte plus Tirisfal Glades pour Durotar. Il compte mieux la suite des quêtes de sa zone de départ.',
          'Le message de départ d’un héros dit pourquoi il part (zone trop facile, ou meilleure zone ailleurs) et par quel moyen (maître de vol, bateau, zeppelin ou à pied).',
          'Guerriers et chasseurs apprennent à manier deux armes au niveau 20, les voleurs au niveau 10, comme dans Classic. Avant ce niveau, l’arme portée en main gauche retourne dans le sac, ou est vendue s’il est plein.',
          'À ta mort, ton héros tombe désormais là où il se tient au lieu de sauter à sa place dans le groupe. Il en va de même pour tes compagnons.',
          'La fenêtre « Sur la route » ne passe plus par-dessus les fenêtres ouvertes ni le tableau des scores d’un champ de bataille.',
          'La carte : la ligne d’itinéraire suit le chemin que le héros prendra vraiment et dessine la traversée en bateau en pointillés, au lieu d’un trait droit sur l’eau.',
          'La légende de la carte se lit en entier, et l’attente du bateau n’est plus écrite deux fois.',
          'Le jeu marque une pause bien plus courte quand ton héros choisit sa prochaine zone.',
          'Une auberge est toujours celle d\'un vrai aubergiste : huit personnages qui n\'en étaient pas, dont sept vendeurs de montures comme Zjolnir à Sen\'jin Village, ne comptent plus comme auberges, ni pour le foyer du héros, ni sur la carte.',
          'Les monstres neutres (les sangliers de Dun Morogh, les kobolds et les loups de Northshire) ne t’attaquent plus quand tu passes près d’eux : ils ne se battent que si tu les attaques, comme dans Classic.',
          'Les ennemis d’une seule faction laissent passer l’autre : les Forsaken d’Ashenvale n’attaquent que l’Alliance, les mages de Dalaran que la Horde.',
        ],
      },
    ],
  },
  {
    version: '0.198.0',
    date: '2026-12-15',
    title: 'Cartes plus claires : quais, maîtres de vol, trajets à pied, listes du jeu et champs de bataille',
    sections: [
      {
        head: 'Changements',
        items: [
          'La carte de zone montre les quais des bateaux et des zeppelins de ta faction, avec le bateau ou le zeppelin du jeu en icône : le survol donne chaque traversée et sa durée, et la légende indique le quai le plus proche et ses destinations.',
          'Un clic sur la minimap et la touche M ouvrent désormais la carte de ta zone (ses repères, ton héros, ton trajet) ; clic droit ou « ◂ Monde » pour voir le monde.',
          'Les noms des membres du groupe et des familiers s\'affichent sans bandeau bleu, en texte simple sur le cadre, comme dans le client.',
          'Carte du monde : clique un maître de vol connu sur la carte d’une zone pour y voyager ; le bouton « Voyager ici » disparaît.',
          'Une zone où tu ne connais aucun maître de vol garde un bouton « Y aller » ; clique un maître de vol de ta zone pour annuler un départ.',
          'La carte et la minicarte tracent le chemin quand le héros marche vers un maître de vol (même pas encore découvert), un quai ou une ville lors d’un changement de zone, avec l’icône du maître de vol au bout.',
          'La légende de la carte dit « En route vers le maître de vol » avec son icône.',
          'Les listes déroulantes (recherche de groupe, Aventure, aubergiste, guilde, calendrier, métiers) s’ouvrent désormais dans le style du jeu, à la souris comme au clavier.',
          'L\'œil de la file d\'attente près de la minicarte suit le client : survol pour voir la file et l\'attente, clic droit pour quitter la file (un choix par file), clic pour ouvrir la recherche de groupe. La boîte qui couvrait le suivi des quêtes disparaît.',
          'Sur la route, l’eau et l’ascenseur arrivent dans le cadre au lieu d’apparaître d’un coup : la rive d’un lac défile depuis la droite, le héros se met à nager en l’atteignant, et la rive d’en face repart à gauche.',
          'En nageant, le sol est de l’eau : plus de route ni d’herbe sous les nageurs.',
          'Après la descente d’un ascenseur, son palier s’éloigne avec la route au lieu de s’effacer sur place.',
          'La carte du champ de bataille (Goulet des Chanteguerres, Bassin d\'Arathi) est plus grande, ses marques aussi ; tant qu\'elle est ouverte, la minicarte, le suivi et la discussion se cachent, comme sous la carte du monde.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'La flèche du héros sur la minicarte et sur la carte du monde est nette : elle est dessinée à la résolution du client, sans double lissage.',
          'Au retour à pied vers la ville (avant un départ pour une autre zone), le groupe marche enfin : la route défile et les héros animent leur marche au lieu de rester figés.',
          'Un voyage à pied vers une zone encore inconnue ne montre plus de décollage ni d’atterrissage en vol : le groupe quitte la ville et y arrive à pied, et la minicarte suit la marche.',
          'Menu d\'unité : la ligne jaune au survol ne dépasse plus les bords du menu.',
          'Champs de bataille : la marche des personnages est fluide au lieu d\'avancer image par image.',
          'Champs de bataille : ton camp s\'affiche dans les cadres de raid, par groupes de cinq, comme dans un raid.',
          'Champs de bataille : les effets des sorts ne restent plus à l\'écran une fois l\'incantation finie.',
        ],
      },
    ],
  },
  {
    version: '0.197.0',
    date: '2026-12-15',
    title: 'Vrais trajets, bateaux et zeppelins, champs de bataille, rangs d\'honneur et journal de quêtes',
    sections: [
      {
        head: 'Changements',
        items: [
          'Pour traverser la mer lors d\'un voyage de quête, le héros prend le vrai bateau ou le vrai zeppelin de Classic (Auberdine, Menethil Harbor, Booty Bay, Orgrimmar, Undercity...) pour la durée réelle de la traversée, au lieu d\'un trajet forfaitaire d\'une minute. Il n\'embarque pas à son arrivée : il attend le prochain départ au quai, comme dans Classic. La barre de l\'aventure et les cartes disent « En attente du bateau pour Auberdine » avec le compte à rebours, puis « En bateau vers Auberdine » ou « En zeppelin vers … » avec le temps restant.',
          'Calendrier de guilde : la grille prend l\'apparence du calendrier du client (les cases en parchemin, la bande des jours, le cadre d\'aujourd\'hui, la lueur dorée du jour choisi) et un soir de raid montre l\'image du raid dans sa case.',
          'Une quête sur laquelle le héros meurt est mise de côté dès la première mort (deux auparavant) et revient deux niveaux plus tard (un auparavant) : moins de morts à répétition sur le même monstre.',
          'Sur la route, le groupe attend au bout de la jetée, le bateau ou le zeppelin arrive et s\'arrête, le groupe monte sur le pont et la traversée défile : sur la mer pour un bateau, dans le ciel pour un zeppelin.',
          'À Feralas, le héros de l\'Alliance prend le bateau entre Feathermoon Stronghold et la Forgotten Coast au lieu de traverser le chenal à la nage : il monte à bord depuis le ponton, la traversée dure le temps réel de Classic, et la barre de sortie annonce « En bateau vers … ».',
          'Le héros traverse les ponts de corde (Thousand Needles, Stranglethorn, Duskwood…), les pontons et les passerelles de bois au lieu de les contourner.',
          'Les chemins du héros ne traversent plus la pleine mer là où la barre de fatigue de Classic apparaîtrait : il nage le long de la côte, jamais au large.',
          'Le héros passe maintenant par les ponts, les quais et les passerelles, et par les grottes, les mines et les tunnels, au lieu de nager ou de contourner : un trajet par-dessus une rivière ou à travers une colline peut être bien plus court.',
          'Le fantôme court sur l\'eau, à sa vitesse de fantôme, comme dans Classic, au lieu de nager.',
          'Le héros emprunte aussi les ruches de Silithus, les mesas de Thunder Bluff, l\'enceinte de Dire Maul et les salles du Blackrock, et il prend le portail de Darnassus pour Rut\'theran, au lieu d\'un raccourci en ligne droite.',
          'L\'onglet « Honneur » montre l\'insigne de ton grade à côté de son nom.',
          'Un « ? » gris marque, sur la mini-carte et la carte du monde, la personne à qui rendre une quête que tu as prise et pas encore finie, comme dans le jeu. Il reste sous les « ! » et « ? » jaunes quand ils se superposent.',
          'Les ascenseurs : la plateforme du bas a maintenant sa rampe, celle du client. Le groupe monte la rampe jusqu\'à la cabine avant la montée, et la descend après la descente, au lieu de surgir à 2 m du sol.',
          'La carte du monde affiche les maîtres de vol de la zone choisie et le trajet pour s’y rendre sous la carte : la liste des zones montre plus de lignes et la case « Voyager quand la zone devient trop facile » reste toujours visible.',
          'Le mage lance Boule de feu dès le niveau 1.',
          'Les compagnons mangent et boivent leurs propres provisions ; le soin entre deux combats coûte du mana au soigneur.',
          'La barre d’incantation montre une incantation terminée ou interrompue, et le cadre de cible suit la cible du héros en donjon.',
          'Des conseils t’accompagnent la première fois : au premier combat, à la première mort et au premier point de talent, le jeu s’arrête le temps de lire.',
          'La première fois que tu ouvres une fenêtre, une bulle montre à quoi sert un de ses boutons.',
          'Les autres premières fois laissent une ligne « Conseil » dans le fil de discussion.',
          'Tout se relit et se coupe dans Aide › Conseils.',
          'Le pourcentage par donjon de la liste de souhaits compte désormais aussi les butins des patrouilles que le groupe peut croiser.',
          'Ragnaros plonge sous la lave toutes les 3 minutes : le raid affronte ses huit Sons of Flame, et il revient après 90 s ou dès que le dernier tombe.',
          'La Might of Ragnaros fait perdre sa menace au joueur qui a le plus de mana.',
          'Onyxia appelle ses Onyxian Whelps pendant sa phase dans les airs : une première vague de 20, puis des vagues de 4 à 10.',
          'Sélection du personnage : Échap (ou le bouton « Menu ») ouvre un menu qui permet de réinitialiser toute la sauvegarde (personnages, guildes, amis, réputation), après avoir tapé SUPPRIMER. Échap ne ramène plus à l\'écran de connexion.',
          'À ta mort, ton héros reste étendu un instant, puis la fenêtre « Libérer l\'esprit » s\'ouvre avec un compte à rebours de 15 s : clique pour partir en fantôme tout de suite, sinon l\'esprit se libère seul.',
          'Un « Récapitulatif de mort » liste les derniers coups reçus (qui, quel sort, combien, la vie restante), depuis la fenêtre ou pendant la course du fantôme.',
          'Si un soigneur te ressuscite, la fenêtre montre son incantation : tu peux l\'attendre ou libérer ton esprit.',
          'Le chasseur apprivoise désormais n\'importe quelle bête apprivoisable de sa zone, de niveau inférieur ou égal au sien, depuis la fenêtre « Familier » (clic sur le cadre du familier).',
          'Chaque famille de Classic (17) a ses propres techniques et ses bonus de vie, d\'armure et de dégâts.',
          'Le familier apprivoisé gagne de l\'expérience avec les victimes partagées, sans dépasser le niveau du chasseur.',
          'Les Écuries de la ville vendent deux emplacements d\'étable (5 pa puis 5 po) pour garder d\'autres familiers.',
          'Les chasseurs partenaires et adverses ont des familiers des bêtes de leur zone.',
          'Le bouton Talents (N) est grisé jusqu’au niveau 10, celui de ton premier point de talent : il se débloque à ce niveau.',
          'La fenêtre d’aide « Les talents » ne se perd plus : si une autre vient de s’afficher, ou après ton absence, elle s’ouvre plus tard.',
          'Une soirée de raid planifiée au calendrier dont l\'heure tombe pendant ton absence se joue toute seule, avec les guildeux inscrits : verrou, usure et butin comme en direct.',
          'Le résumé de retour et le jour passé du calendrier racontent la soirée : boss vaincus, wipes, butin, DKP, présents et réparations à prévoir.',
          'Alterac Valley, dès le niveau 51 : 40 contre 40 sur une longue route de 13 lieux, avec ses tours et leurs gardes, ses cimetières, ses deux capitaines et ses deux généraux. Le match ne se termine que par la mort d\'un général.',
          'Alterac Valley rapporte de l\'honneur, des Marques d\'Alterac et de la réputation auprès de la Garde Stormpike ou du Clan Frostwolf.',
          'Chacun a maintenant deux Maîtrises : la Maîtrise JcE (celle d\'avant, en donjon et en raid) et une Maîtrise JcJ, propre à chaque joueur, qui joue sur la route quand on affronte des joueurs ennemis.',
          'La Maîtrise JcJ se découvre et progresse en combattant des joueurs ennemis avec la personne (la tienne aussi) ; un compagnon déjà évalué en JcE continue d\'être évalué en JcJ sans occuper de place.',
          'Dans la fiche de guilde, deux barres de Maîtrise avec chacune son évaluation, une ligne « JcJ », « JcE » ou « hybride » parmi les étiquettes, et un entraînement au choix pour l\'une ou l\'autre.',
          'La feuille du personnage, l\'inspection et les infobulles du groupe nomment les deux Maîtrises.',
          'JcJ sur la route : une victoire honorable rapporte désormais de l\'honneur (« +62 honneur » dans le journal), compté chaque semaine.',
          'Classement hebdomadaire : l\'honneur de la semaine te place parmi les joueurs du royaume, ce classement donne des points de grade, qui s\'érodent chaque semaine, et les 14 grades (de Private / Scout à Grand Marshal / High Warlord) peuvent se perdre.',
          'Le titre du grade s\'affiche devant le nom : sur ta plaque, sur celles des autres joueurs, dans la fenêtre du personnage et dans l\'inspection.',
          'La fenêtre du personnage a deux onglets, « Personnage » et « Honneur » : grade et barre, honneur et classement estimé de la semaine, semaine dernière, totaux et prochaine remise à zéro.',
          'En ton absence, l\'honneur gagné compte dans la semaine de ton retour, une semaine sans combattre fait perdre des points de grade, et le résumé de retour dit le grade perdu et l\'honneur gagné.',
          'À partir du niveau 20, un nouvel onglet « Champs de bataille » du chercheur de groupe permet de faire la queue pour Arathi Basin, avec une proposition à accepter, comme pour un donjon.',
          'Pendant le match, une carte vue de dessus montre les deux équipes en points, les bases et leurs assauts, et un clic sur une base donne un ordre à ton héros (un second clic l\'annule).',
          'Deux lignes de score en haut de l\'écran, le combat de ton héros à l\'écran, et un tableau des scores avec les coups fatals, les morts, les bases attaquées et défendues.',
          'Un match ne rapporte que de l\'honneur pour l\'instant ; quitter ou recharger en plein match te rend déserteur pendant 15 minutes.',
          'Warsong Gulch : dès le niveau 10, rejoins la file des champs de bataille pour un match de 10 contre 10, deux drapeaux, la première équipe à trois captures l\'emporte.',
          'Dans la fenêtre de la carte, clique sur un drapeau ou sur « Le milieu » pour donner un ordre ; les drapeaux se suivent sur la carte (à la base, portés, au sol, de retour).',
          'Nouvelle tranche de niveaux 10-19 pour les champs de bataille ; un match très long affiche « Match long : fin forcée dans N min ».',
          'Le tableau des scores d\'un match de Warsong Gulch compte les drapeaux capturés et ramenés ; un match nul est possible.',
          'La fiche de la guilde indique son orientation (JcE, hybride ou JcJ) selon tes membres titulaires et toi, avec une barre et ce que la guilde gagne à ce niveau.',
          'Un champ de bataille gagné avec quatre membres titulaires de la guilde dans ton équipe rapporte de la Renommée.',
          'Les raids et les donjons rapportent moins de Renommée à une guilde surtout JcJ, les champs de bataille moins à une guilde surtout JcE.',
          'Les recrues sont jugées sur leur meilleure Maîtrise, JcE ou JcJ, et une guilde JcJ attire des candidats JcJ.',
          'Le calendrier de guilde planifie maintenant une « Soirée JcJ » (Arathi Basin) à côté de la soirée raid : même fenêtre de 3 h, un événement par jour.',
          'Une fois l’heure venue, ton héros se met en file tout seul et enchaîne les matchs avec les guildiens inscrits ; la proposition est acceptée d’elle-même. « Pas ce soir » et « Arrêter la soirée » permettent de s’en passer.',
          'Une soirée JcJ qui tombe pendant ton absence est jouée par la simulation, match après match, avec de vrais résultats, y compris jusqu’à 3 soirées au-delà des 8 h rattrapées.',
          'Chaque soirée laisse un rapport : matchs, victoires, honneur, marques, renommée, qui était là et qui a brillé. Il se lit sur le jour passé du calendrier et dans le résumé d’absence.',
          'Les inscriptions suivent l’esprit de chaque guildien : les membres JcJ viennent plus volontiers aux soirées JcJ, les membres JcE aux raids.',
          'Goulet des Chanteguerres : une victoire rapporte de nouveau l\'honneur d\'une victime de votre niveau, comme dans Classic.',
          'Le plafond de renommée d’une guilde juge un candidat sur la Maîtrise de son orientation : JcE pour une guilde JcE, JcJ pour une guilde JcJ, la meilleure des deux pour une guilde hybride. Une nouvelle guilde JcE recrute de nouveau comme avant.',
          'Création de personnage : choisir une classe fait prendre au héros une pose de sa classe, avec l’un de ses effets de combat en grand (l’Arcane Explosion du mage, le Thunder Clap du guerrier, la Mark of the Wild du druide…).',
          'Les quêtes dont le donneur ou le destinataire est dans une autre zone ou une capitale demandent maintenant un voyage : le héros part chez le maître de vol, s\'y rend et revient, en regroupant ces courses quand il n\'a plus rien à faire plus près.',
          'Une quête terminée se rend aussi chez son destinataire quand le héros passe dans sa zone.',
          'La Renommée de la guilde se gagne désormais par guildé présent : +2,5 par guildé dans un donjon (4 au moins), +0,4 par guildé par boss de raid et +2 par raid terminé, et +0,15 par guildé dans une bataille gagnée. Plus ta guilde est nombreuse à un événement, plus il rapporte.',
          'Vallée d\'Alterac : les gardes, les maréchaux, le capitaine et le général de ton camp sont désormais dessinés à tes côtés quand ils combattent avec toi.',
          'La Renommée de la guilde garde les fractions de points : l\'Arathi Basin (15 joueurs) rapporte désormais plus que Warsong Gulch (10) sur la durée, et un petit gain n\'est plus arrondi à 1.',
          'Pendant un champ de bataille, la minicarte montre la carte du champ de bataille sous la flèche du héros, et non plus celle de la zone d\'où il s\'est inscrit.',
          'Firemaw (Blackwing Lair) : les tanks du raid se relaient désormais contre les cumuls de Flame Buffet, comme dans Classic.',
          'Sur la carte d\'Arathi Basin, chaque base porte l\'icône de la carte du jeu (écurie, forge, ferme, scierie, mine), grise quand elle est neutre, à la couleur de son camp quand elle est tenue, à moitié grise pendant un assaut.',
          'Le héros garde désormais un journal de quêtes : jusqu\'à 20 quêtes à la fois, conservées d\'une sortie à l\'autre, la nuit, en donjon, en vol et après un rechargement.',
          'Un donneur de quêtes propose toutes les quêtes ouvertes que le journal ne contient pas, et le héros rend ensemble les quêtes accomplies au donneur suivant ou à la fin de la sortie.',
          'Chaque quête est jugée selon son propre niveau ; une quête grise n\'est plus prise toute seule, mais peut l\'être à la main.',
          'Un monstre tué ou un objet ramassé compte pour toutes les quêtes du journal qui le demandent.',
          'Sur la mini-carte, les « ! » des quêtes à prendre et les « ? » des quêtes à rendre sont plus grands, entourés d’un halo sombre pour se lire sur n’importe quel terrain, et dessinés par-dessus la flèche du héros.',
          'Un « ! » ou un « ? » hors de la mini-carte reste collé à son bord, dans sa direction, comme le font les repères du jeu.',
          'Les trajets du héros ont enfin une vraie longueur : il se trouve quelque part dans sa zone (à l\'auberge ou chez le maître de vol en arrivant), et chaque trajet coûte la distance à vol d\'oiseau jusqu\'à la prochaine étape, à la vitesse de course de Classic (7 yards par seconde, plus vite en monture). Aller voir un donneur de quête, rendre une quête, atteindre un campement de monstres : tout se marche, et la montée au niveau 60 est plus longue.',
          'Le héros travaille la quête la plus proche, rend ses quêtes au donneur le plus proche avant de rentrer, et choisit ses combats parmi les monstres qui se trouvent près de lui.',
          'Quand les provisions sont épuisées, le héros va au marchand de nourriture et de boisson le plus proche, ou utilise sa pierre de foyer pour l\'auberge si elle est prête.',
          'Le fantôme part du cimetière le plus proche de son corps et court 25 % plus vite, comme dans Classic.',
          'Un match de champ de bataille rapporte désormais des Marques d’honneur (3 pour une victoire, 1 pour une défaite) et, à Arathi Basin, de la réputation auprès de la faction de ton camp.',
          'Nouvel onglet « Intendant » dans chaque ville : il vend pour de l’or l’équipement de grade que ta classe peut porter, chaque pièce demandant un grade pour l’acheter comme pour l’enfiler.',
          'Si tu perds ton grade, ce que tu portes reste sur toi, mais une pièce de grade restée dans le sac attend de le retrouver.',
          'Les quêtes de Marques d’honneur se remettent chez l’intendant, une ou toutes d’un coup, contre de la réputation et de l’argent.',
          'L’émissaire des Arathi Highlands vend dans une section « Champs de bataille » les biens de la faction de ton camp à Arathi Basin (League of Arathor ou Defilers), selon ta réputation.',
          'Sur la route, le héros et son groupe nagent quand le chemin traverse de l’eau : ils sont à pied, même avec une monture, le corps à moitié sous l’eau, et le décor défile à la vitesse de la nage.',
          'Dans un ascenseur, la plateforme se place sous le groupe et monte ou descend le temps du trajet, le décor immobile.',
          'La monture quitte la rangée des effets pendant la nage.',
          'Sur la carte du monde, les maîtres de vol prennent les icônes de vol du client : la botte claire pour un maître découvert, la sombre pour un maître pas encore découvert, aussi dans la liste sous la carte et dans la légende.',
          'La ville : les tentes des marchands et les perchoirs des maîtres de vol de l\'Alliance sont à la taille des héros, les orcs, les taurens et les gobelins ont chacun leur perchoir, le perchoir des chauves-souris montre sa traverse, la tour de l\'entraîneur elfe de la nuit montre sa porte, et les bâtiments nains et taurens trop larges ont été remplacés par d\'autres bâtiments du client.',
          'L’option « Voyager quand la zone devient trop facile » s’appelle désormais « Voyager automatiquement vers la meilleure zone » : c’est ce qu’elle fait depuis que le héros part là où ses quêtes et ses combats rapportent le plus.',
          'Le héros suit maintenant de vrais chemins dans la zone : il contourne les falaises, les gouffres et les bâtiments, traverse l’eau à la nage quand c’est plus court (sans sa monture) et prend les ascenseurs de Mulgore et de Mille pointes. Ses trajets sont plus longs d’environ un tiers que la ligne droite, et un peu de temps s’y ajoute.',
          'Sur la minicarte et la carte du monde, la ligne pointillée suit le chemin que le héros va parcourir, et la flèche tourne avec lui ; les passages à la nage sont en bleu, les ascenseurs en longs tirets, et la barre de sortie, le suivi de quêtes et la légende de la carte disent « à la nage » ou « dans l’ascenseur ».',
          'Changer de zone se joue pour de vrai : tu voles sur les lignes des maîtres de vol que tu connais, tu attends le bateau ou le zeppelin au quai, tu traverses, ou tu marches là où aucune ligne ne passe ; le trajet dure le temps réel de la route.',
          'Les maîtres de vol se découvrent : tu connais ceux de ta zone de départ, puis ceux des zones où tu atterris ou que tu longes à pied ; tu ne voles que d’un maître connu à un autre.',
          'Le vol se paie au maître de vol, au prix réel, au départ ; sans assez d’argent, tu pars à pied.',
          'Une fois en route, tu ne peux plus changer de destination : « Tu es déjà en route pour X : attends d’arriver. ». Le suivi de quêtes et la carte disent où tu en es (vol, quai avec le temps d’attente, traversée, marche).',
          'Le héros choisit où travailler : il reste dans une zone tant qu’il y a de la besogne (quêtes en cours, quêtes à rendre, quêtes que les donneurs lui offrent) et n’en part que pour une zone où l’expérience par heure, trajet compris, est nettement meilleure. Plus d’allers-retours pour rendre une quête : il va là où se trouve le travail, y reste, puis repart.',
          'Une quête n’est prise que si elle peut se travailler tout de suite : pas de quête d’une zone où il ne peut pas se battre.',
          'Une quête à rendre dans la ville d’une zone où il ne peut pas encore se battre se rend quand même, sans quitter la ville.',
          'Un héros qui meurt trois fois lors d’une même sortie rentre à l’auberge et abandonne cette zone jusqu’à ce qu’il ait gagné deux niveaux.',
          'Le voyage entre les zones est automatique par défaut : décoche « Voyager automatiquement vers la meilleure zone » sur la carte du monde pour décider toi-même quand partir.',
          'Le suivi de quêtes et le journal rangent les quêtes selon l’endroit où se joue leur prochaine étape : d’abord la zone où tu es, puis les autres zones par ordre alphabétique (« Objectifs : Westfall », « À rendre : Orgrimmar »), pour voir pourquoi le groupe quitte une zone. Une étape dont le jeu ne donne pas le lieu le dit (« Lieu inconnu »).',
          'Pendant un voyage, la barre de sortie montre le trajet étape par étape (pierre de foyer ou marche, maître de vol, vol avec ses escales, quai, traversée, arrivée), l’étape en cours se remplit ; le suivi de quêtes liste toutes les étapes avec le temps restant, le tarif payé et les nouveaux trajets aériens appris.',
          'Le suivi de quêtes annonce la zone que le héros a choisie ensuite (« Ensuite : Westfall · 9 min ») avec le chemin et le prix.',
          'La carte du monde marque les maîtres de vol de chaque zone : en couleur ceux que tu connais, grisés ceux que tu n’as pas encore découverts ; le panneau de la zone dit combien tu en connais et le trajet depuis l’endroit où tu es (durée, chemin, tarif).',
          'Le résumé d’absence dit les voyages faits en ton absence : changements de zone, vols et traversées, tarifs payés, nouveaux trajets aériens.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Sélection et création des personnages : le nain et le gnome se tiennent de nouveau au milieu de l\'écran, devant la porte d\'Ironforge, qui est recentrée derrière eux.',
          'Alterac Valley : les intendants du Clan Frostwolf vendent les 15 objets communs aux deux camps (tomes, anneaux, armes, carquois et munitions), comme ceux de la Garde Stormpike.',
          'Deux veines et herbes perchées sur des falaises que personne ne peut gravir (Mille pointes, Terres ingrates) ne sont plus des cibles de récolte.',
          'Les Copper Vein de Mulgore, le Hive\'Regal Hive Lord de Silithus, les Invader\'s Scourgestones des Eastern Plaguelands et les ogres du Mosh\'Ogg Ogre Mound de Stranglethorn Vale sont atteints à pied, par leur vraie entrée, sans raccourci.',
          'Les ascenseurs de Thousand Needles et de Thunder Bluff sont de nouveau pris par le héros : le Great Lift, celui de Freewind Post et ceux de Thunder Bluff le portent entre le fond du canyon et le plateau, au lieu d\'un détour de plus d\'un kilomètre ou d\'une montée à travers la falaise.',
          'Les ponts de corde sont traversés de bout en bout, et le sol sous un pont ou au pied d\'un plateau reste un chemin à part : on ne monte plus sur le tablier depuis le fond du canyon.',
          'Thousand Needles : les harpies du Screeching Canyon et de la Roguefeather Den se rejoignent à pied, par la rampe qui monte du fond du canyon jusqu\'à la grotte, au lieu d\'un lien droit à travers la falaise.',
          'Sur les pontons et les quais, le héros marche sur le plancher jusqu\'au bout au lieu de nager sous lui par endroits : les trajets qui longent un quai (Rut\'theran, Theramore, Menethil, Auberdine) ne comptent plus de nage là où il y a un ponton.',
          'Le Sanctuaire de la Flamme dormante (Durotar) s\'atteint maintenant à pied par le sentier de la montagne, au lieu d\'un raccourci en ligne droite.',
          'Baie-du-Butin n\'est plus coupée de la route : l\'aubergiste, les maîtres de vol et les marchands sont sur la terre ferme, et le héros y entre et en sort par le tunnel au lieu de traverser la baie à la nage.',
          'Hurlevent, le barrage de Loch Modan, des quais, des planches de navire et des épaves comptent désormais comme sol pour les trajets de la zone.',
          'Ratchet : le quai se marche. Le trajet de Bragok jusqu\'au bateau de Booty Bay ne nage plus que les derniers mètres, au lieu de 94.',
          'Auberdine : le quai rejoint la ville par l\'étage de l\'auberge. On marche de l\'auberge jusqu\'à Cerellean Whiteclaw, sur le quai, sans nager (30 mètres de nage avant).',
          'Combat pour Arathi : une équipe de joueurs à la Maîtrise JcJ élevée laisse désormais toujours des défenseurs sur la base qu\'elle tient ou qu\'elle est en train d\'attaquer, au lieu de les abandonner toutes.',
          'Champ de bataille : la scène de combat du héros ne s\'attarde plus sur un combat où il est tombé une fois qu\'il a rejoint un autre combat.',
          'Dans un champ de bataille, le nom au-dessus de la minicarte est celui du champ de bataille (et non de la zone d\'où tu as fait la file).',
          'Vallée d\'Alterac : le chemin de l\'Alliance passe par les tours de Dun Baldar avant le cimetière de Stormpike, comme celui de la Horde côté Frostwolf ; une guilde de l\'Alliance n\'y perd plus son début de partie.',
          'Azshara ne place plus les Hederine (Initiate, Manastalker, Slayer) ni deux Rich Thorium Vein qui se trouvent en réalité dans les gorges de Winterspring : ils ne sont plus des cibles à chasser ou à récolter en Azshara.',
          'Azshara ne compte plus Ogunaro Wolfrunner, l\'aubergiste d\'Orgrimmar, comme son auberge : la zone n\'a pas d\'auberge, et le foyer d\'un héros de la Horde y devient le maître de vol Kroum.',
          'En champ de bataille, les deux lignes de score en haut de l\'écran suivent maintenant le match : le compte à rebours des portes disparaît à l\'ouverture et les ressources montent en direct.',
          'Carte du monde : le trajet d’une zone qu’on rejoint à pied ne dit plus « à pied → à pied ».',
        ],
      },
    ],
  },
  {
    version: '0.196.1',
    date: '2026-12-02',
    title: 'Les nouveautés de la 0.196.0 enfin en jeu : Peur, patrouilles, armes et quêtes',
    sections: [
      {
        head: 'Corrections',
        items: [
          'Les nouveautés annoncées en 0.196.0 sont maintenant vraiment en jeu : la Peur du démoniste (niveaux 8, 32 et 56), les vraies patrouilles des donjons et des raids sur leur chemin, les monstres avec leurs armes en main et les quêtes de Classic revenues.',
          'Tactical Mastery (guerrier) et Spirit of Redemption (prêtre) ont maintenant leur effet.',
          'Ragnaros lance Elemental Fire et Onyxia ses souffles en vol.',
        ],
      },
    ],
  },
  {
    version: '0.196.0',
    date: '2026-12-01',
    title: 'Monstres en fuite, Peur du démoniste et vraies patrouilles',
    sections: [
      {
        head: 'Changements',
        items: [
          'Un monstre qui fuit et que tu ne tues pas en 3 secondes quitte le combat, puis peut revenir avec un ou deux des siens.',
          'Le démoniste lance Peur (niveau 8) sur le plus fort des monstres qui ne sont pas la cible, quand le groupe n’a pas de tank : le monstre s’enfuit et peut revenir avec des renforts.',
          'Psychic Scream et toute peur font désormais fuir les monstres au lieu de les figer.',
          'Les monstres portent leurs propres armes et toutes leurs variantes de modèle du client (bandits hommes et femmes, pelages des bêtes).',
          'La patrouille inventée des donjons disparaît : ce sont désormais les vraies patrouilles de Classic, avec leur nom et leur butin, qui peuvent rejoindre un combat proche de leur chemin.',
          'Des quêtes de Classic reviennent : celles dont l’objet vient d’une autre quête de la zone, et celles dont la créature est invoquée.',
          'Les quêtes « Welcome! » de l’édition collector sont retirées.',
        ],
      },
    ],
  },
  {
    version: '0.195.0',
    date: '2026-12-01',
    title: 'Guilde : les évaluations en cours se voient sur la liste',
    sections: [
      {
        head: 'Changements',
        items: [
          'Guilde : les membres en cours d’évaluation portent un anneau turquoise après leur nom et une fine barre de progression sous leur maîtrise ; la barre d’évaluation de la fiche passe aussi au turquoise.',
        ],
      },
    ],
  },
  {
    version: '0.194.0',
    date: '2026-12-01',
    title: 'Ville : maître de classe du coin, bannières retirées',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les bannières de la Ville ne sont plus peintes à la main ; elles reviendront, celles du jeu.',
          'En ville, le maître de classe ressemble désormais aux habitants de la zone (sa race suit celle des gens du coin quand elle peut jouer votre classe).',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'La bannière de l\'émissaire orc ne flotte plus dans les airs.',
        ],
      },
    ],
  },
  {
    version: '0.193.0',
    date: '2026-12-01',
    title: 'Les traits raciaux de Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les races ont maintenant leurs vrais traits raciaux de Classic (Stoneform, Blood Fury, Will of the Forsaken, Berserking, Diplomacy…), joués par tous : toi, tes partenaires, les membres de la guilde, les inconnus et les joueurs ennemis.',
          'L’écran de création liste les traits raciaux de la race choisie, avec leur icône.',
          'La fenêtre du personnage affiche une rangée d’icônes de traits raciaux, avec le détail en infobulle ; le livre de sorts les range dans « Général » et les traits actifs se posent sur la barre.',
        ],
      },
    ],
  },
  {
    version: '0.192.0',
    date: '2026-12-01',
    title: 'Ta guilde vit : artisans, soirées raid au calendrier, classement et rivales',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les gens du monde ont des métiers de fabrication : ils sont affichés sur la fiche des membres, des recrues à l’essai, des contacts et des candidats, avec leur niveau et leur façon de progresser.',
          'Un filtre par métier dans la fenêtre de guilde et dans « Recrutement ».',
          '« Guilde » dans Fabrication (T) : commande à un artisan de ta guilde avec tes propres réactifs, sans frais. Il fabrique avec sa propre recharge et livre à ta prochaine nuit en ville, même pendant ton absence.',
          'Les plans de ton sac se confient à un artisan de la guilde qui peut les apprendre (« Plans à confier »), et « Suivre » garde les réactifs d’une recette de la vente de l’aubergiste.',
          'La fenêtre de guilde a un quatrième onglet, « Classement » : les guildes de ta faction, classées chaque semaine selon les boss de raid tombés, avec la tienne.',
          'Les autres guildes courtisent désormais les membres peu loyaux : tu es prévenu, et tu peux leur parler (« Lui parler », +10 loyauté pour 5 po) avant qu’ils décident, sous l’heure.',
          'À ton retour, le résumé dit quel membre a rejoint une autre guilde.',
          'L’onglet « Calendrier » de la fenêtre de guilde remplace « Raid » : planifie une soirée raid jusqu’à 4 semaines à l’avance, chaque semaine si tu veux.',
          'Pendant la soirée (3 h, dès 10 min avant l’heure), les membres inscrits sont connectés : le raid est mieux garni.',
          'Un message et une invitation te proposent de lancer le raid ; rien ne démarre tout seul.',
          'Une soirée manquée ne coûte rien, reste visible dans le calendrier et est racontée à ton retour.',
          'Un clic sur l’horloge de la minicarte ouvre le calendrier.',
        ],
      },
    ],
  },
  {
    version: '0.191.0',
    date: '2026-12-01',
    title: 'Ta Tenue de donjon se complète de bleus des donjons 55-60',
    sections: [
      {
        head: 'Changements',
        items: [
          'Ta Tenue de donjon se complète : pour chaque emplacement qu’elle ne couvre pas, ou qu’un bleu des donjons 55-60 sert mieux pour ta spécialisation, un « complément » t’est proposé, que tu peux souhaiter et rechercher comme une pièce de la tenue.',
          'Le druide farouche y gagne sa tête, ses épaules et ses poignets ; le paladin sacré garde de Lightforge ce qui soigne.',
        ],
      },
    ],
  },
  {
    version: '0.190.0',
    date: '2026-11-30',
    title: 'Ton héros débute en spécialisation de dégâts',
    sections: [
      {
        head: 'Changements',
        items: [
          'Ton nouveau personnage commence dans sa spécialisation de dégâts, comme on montait en niveau dans Classic ; tank et soins restent un choix libre à la création et chez l’entraîneur.',
          'Quand tu joues en donjon un rôle hors de ta spécialisation, ton équipement ne perd plus de puissance : tes talents et ton équipement suffisent à t’affaiblir.',
        ],
      },
    ],
  },
  {
    version: '0.189.0',
    date: '2026-11-30',
    title: 'Le chaman se bat en Amélioration, le guerrier pourfend et l’armure de givre ralentit',
    sections: [
      {
        head: 'Changements',
        items: [
          'Le guerrier utilise Pourfendre (Rend) dans ses builds de dégâts.',
          'Le démoniste seul avec son démon canalise Drain de vie dès qu’il est prêt.',
          'Les baguettes ont une école de magie (feu, givre, ombre, arcane ou nature).',
          'Le chaman de dégâts combat au corps à corps sous le nom d’« Amélioration » : Horion de terre inflige des dégâts quand personne n’incante, et Horion de flammes entretient sa brûlure.',
          'L’armure de givre et l’armure de glace ralentissent la vitesse d’attaque de qui te frappe au corps à corps (Transi).',
        ],
      },
    ],
  },
  {
    version: '0.188.0',
    date: '2026-11-30',
    title: 'Sur la route, la régénération suit la marche et les compagnons boudent',
    sections: [
      {
        head: 'Changements',
        items: [
          'Entre deux combats, la vie et le mana reviennent au rythme de Classic pendant le temps réellement marché (et le temps passé devant la fenêtre de butin) : une marche plus courte, à monture, rend moins, et les repas reviennent plus souvent.',
          'Un compagnon de guilde tryharder, ragequitter ou qui part sans prévenir peut désormais quitter le groupe sur la route après un wipe ou un Besoin perdu : il perd de la loyauté et boude un quart d’heure avant de revenir.',
        ],
      },
    ],
  },
  {
    version: '0.187.0',
    date: '2026-11-30',
    title: 'Onyxia prend son envol, la guilde farme les donjons',
    sections: [
      {
        head: 'Changements',
        items: [
          'Onyxia s’envole à 65 % : en l’air, seuls les combattants à distance et les soigneurs l’atteignent, et son Breath frappe ceux qui ne l’esquivent pas ; elle se pose à 40 %.',
          'Au niveau 60, les membres de ta guilde partent à cinq dans le donjon où ils ont le plus à gagner, et chaque pièce va par un jet de Need à un membre pour qui c’est une amélioration.',
        ],
      },
    ],
  },
  {
    version: '0.186.0',
    date: '2026-11-30',
    title: 'En donjon, le groupe mange et boit sur la scène',
    sections: [
      {
        head: 'Changements',
        items: [
          'En donjon et en raid, la pause entre deux combats se voit sur la scène : le groupe s’assoit, mange et boit, et les soigneurs soignent d’abord les plus blessés avant de boire.',
        ],
      },
    ],
  },
  {
    version: '0.185.0',
    date: '2026-11-30',
    title: 'L’Argent Dawn Commission se porte',
    sections: [
      {
        head: 'Changements',
        items: [
          'Comme dans Classic, les Scourgestones ne tombent plus que si l’Argent Dawn Commission est portée, et non plus seulement gardée dans le sac. Le héros l’équipe tout seul à la place de son bijou le plus faible là où elles tombent (les Eastern Plaguelands, Scholomance, Stratholme), et remet son bijou en partant.',
        ],
      },
    ],
  },
  {
    version: '0.184.0',
    date: '2026-11-30',
    title: 'Le Blink de Noth remet la menace à zéro',
    sections: [
      {
        head: 'Changements',
        items: [
          'Comme dans Classic, Noth the Plaguebringer efface la menace de tout le raid à chaque Blink et se jette sur le premier qui en regagne, puis lance Cripple sur tout le raid.',
        ],
      },
    ],
  },
  {
    version: '0.183.0',
    date: '2026-11-30',
    title: 'Résurrections plus longues, territoires sur la carte et chasseur face aux joueurs ennemis',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les joueurs ennemis qui combattent à distance (lanceurs de sorts, soigneurs, tireurs) restent à distance : ton chasseur continue de tirer sur eux au lieu de passer au corps à corps.',
          'La carte du monde indique le territoire de chaque zone : (Contesté), (Alliance) ou (Horde).',
          'Un soigneur encore debout ressuscite les morts sur place, un par un, en 10 s chacun (au lieu de 1,5 s pour tous).',
          'La barre de sortie affiche le temps restant d’une course de fantôme ou d’une résurrection.',
        ],
      },
    ],
  },
  {
    version: '0.182.0',
    date: '2026-11-30',
    title: 'Estimation des combats plus juste, barre automatique et Fear Ward',
    sections: [
      {
        head: 'Changements',
        items: [
          'L’estimation des combats compte désormais ce que tes talents déclenchent (effets aléatoires et talents à script) : les zones conseillées et « ton équipement tient ≈ N étapes » collent mieux à ce que ton héros vaut vraiment, surtout pour le voleur.',
          'Un talent défensif ou utilitaire ne chasse plus le dernier sort de la barre automatique : il n’y prend place que s’il reste un emplacement libre.',
          'Les pulls du groupe sont un peu mieux estimés face aux lanceurs de sorts qui restent à distance : certains combats sont désormais jugés trop durs plus souvent.',
          'Fear Ward n’absorbe plus qu’une seule peur, puis disparaît : les prêtres nains le reposent sur les tanks dès que son temps de recharge le permet.',
        ],
      },
    ],
  },
  {
    version: '0.181.0',
    date: '2026-11-30',
    title: 'Le voyage à l’écran : quêtes, vol, ville, fantôme et livre de sorts',
    sections: [
      {
        head: 'Changements',
        items: [
          'La barre de sortie montre l’avancée d’une quête : la flèche avance sur le tronçon de la quête à mesure que l’objectif se remplit, et l’infobulle détaille chaque ligne.',
          'En ville, le héros marche d’une boutique à l’autre au pas de la route au lieu de courir (8 secondes au plus pour traverser la rue) ; la fenêtre s’ouvre toujours aussitôt.',
          'Le livre de sorts reprend celui de Classic : deux colonnes de sorts appris, glisser un sort sur la barre pour le mettre dans la rotation, hors de la barre pour l’en retirer.',
          'Les postures se choisissent d’un clic dans le livre ou sur la barre de postures.',
          'Le maître de classe montre les sorts à venir, avec leur niveau et leur prix.',
          'En vol vers une autre zone, ton héros chevauche la monture volante et les membres de ton groupe volent avec lui, chacun sur la sienne, en V derrière lui.',
          'Quand tu meurs, la caméra suit ton fantôme depuis l’auberge jusqu’à ton corps, au pas de la marche : plus tu es loin dans la sortie, plus la course est longue.',
          'Le fantôme des elfes de la nuit revient toujours 40 % plus vite.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'L’horloge de la minicarte compte en vraies minutes de jeu : elle avance au même rythme que la pierre de foyer et les sorts.',
        ],
      },
    ],
  },
  {
    version: '0.180.0',
    date: '2026-11-30',
    title: 'Recharges des sorts, effets qui suivent leur cible et petites corrections d’affichage',
    sections: [
      {
        head: 'Changements',
        items: [
          'Le Blizzard d’un mage ennemi (ou d’un monstre) n’est plus dessiné plusieurs fois et reste à l’endroit où il a été lancé.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Le compteur de points de talent du bouton Talents n’est plus masqué par le bouton suivant.',
          'La flèche du groupe sur la minicarte est plus petite, à la taille de celle du client.',
          'La carte affichée pendant un vol vers une autre zone est maintenant nette, comme la minicarte.',
          'Les effets de sorts qui durent (brûlure, saignement, marque) suivent désormais leur cible quand elle bouge, au lieu de rester à l’écran où ils sont apparus.',
          'Les temps de recharge des sorts continuent d’un combat à l’autre : un sort long (Évocation, Bouclier infranchissable, Mise à mort…) n’est plus prêt à chaque pull.',
        ],
      },
    ],
  },
  {
    version: '0.179.0',
    date: '2026-11-29',
    title: 'Un bandeau de nom sombre pour ton héros',
    sections: [
      {
        head: 'Changements',
        items: [
          'Sur ton cadre de héros, le bandeau du nom est désormais sombre et translucide, au lieu d’être bleu.',
        ],
      },
    ],
  },
  {
    version: '0.178.0',
    date: '2026-11-29',
    title: 'Des règles de combat plus proches de Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Le voleur peut appliquer le Crippling Poison, le Mind-numbing Poison et le Wound Poison.',
          'Polymorph touche les joueurs ennemis : 15 s au plus, puis de moins en moins longtemps.',
          'Les sorts de zone ne cassent plus un mouton déjà posé.',
          'Les vulnérabilités des monstres et des héros (Judgement of the Crusader, Flame Buffet, Mark of Flames…) s’appliquent désormais en combat.',
          'Un monstre qui frappe le Stoneclaw Totem marche jusqu’à lui.',
          'Le totem d’eau n’est plus caché derrière le chaman.',
          'Les sorts de zone lancés autour de soi (Arcane Explosion, Thunder Clap, Consecration, Frost Nova, Whirlwind…) n’atteignent plus un monstre resté à distance pour lancer ses sorts, même s’il est ta cible : il est touché quand il vient au corps à corps, comme dans Classic.',
          'Au bas niveau, le démoniste tient compte des coups que son Imp encaisse en début de combat : il mange moins souvent et attire des groupes un peu plus grands.',
          'Un monstre immobilisé dont la cible est hors d’atteinte frappe désormais le membre du groupe au contact qui a le plus de menace, au lieu de rester sans rien faire.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Une patrouille de donjon ne fait plus planter la partie quand le groupe voisin n’a pas de monstres.',
        ],
      },
    ],
  },
  {
    version: '0.177.0',
    date: '2026-11-28',
    title: 'Des numéros de version en trois parties',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les versions du jeu s’écrivent désormais « v0.177.0 » (majeure, mineure, correctif) sur l’écran de connexion, dans le Menu du jeu et dans les Nouveautés.',
        ],
      },
    ],
  },
  {
    version: '0.176.0',
    date: '2026-11-28',
    title: 'Un rattrapage d’absence plus rapide',
    sections: [
      {
        head: 'Changements',
        items: [
          'Le rattrapage de l’absence se calcule plus vite au retour.',
        ],
      },
    ],
  },
  {
    version: '0.175.0',
    date: '2026-11-28',
    title: 'Des raids composés comme en Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Emperor Vek\'lor : le démoniste qui le tient à distance est celui qui a le plus de résistance à l\'ombre (puis le plus de vie).',
          'Les raids se composent comme en Classic : la guilde est placée par rôle puis par équipement, une classe déjà au maximum cède sa place à un autre membre de la guilde (jamais à un inconnu), et les inconnus qui comblent les places vides viennent dans les classes qui manquent au raid, au lieu d\'une classe tirée au hasard.',
          'La carte du raid (la recherche de groupe et le panneau « Raid » de la guilde) affiche une ligne « Classes » avec la composition de la guilde, et une ligne « Inconnus » avec les classes des inconnus attendus.',
          'Les raids à 40 emmènent un prêtre Ombre : son Shadow Weaving rend le boss vulnérable aux dégâts d’ombre, ce qui profite aux démonistes.',
          'Holy Wrath de Sir Zeliek redouble à chaque rebond, comme dans Classic : selon la Maîtrise du raid, elle touche d\'un à trois joueurs.',
          'Les inconnus du groupe arrivent avec leur résurrection en combat (Rebirth, Soulstone) prête.',
          'Un druide qui tient un monstre ne lance plus Rebirth : il garde le tank en vie, un autre druide ou un druide sans aggro s\'en charge.',
        ],
      },
    ],
  },
  {
    version: '0.174.0',
    date: '2026-11-27',
    title: 'Ragnaros change de cible après son Wrath',
    sections: [
      {
        head: 'Corrections',
        items: [
          'Après son Wrath of Ragnaros, Ragnaros choisit une nouvelle cible parmi tous les combattants à sa portée, et plus seulement parmi ceux qui sont loin de son tank.',
        ],
      },
    ],
  },
  {
    version: '0.173.0',
    date: '2026-11-26',
    title: 'Tous les chamans du raid posent leurs totems',
    sections: [
      {
        head: 'Changements',
        items: [
          'Dans un raid, tous les chamans posent désormais leurs totems (Windfury Totem, Strength of Earth Totem, Mana Spring Totem…) : les raids frappent plus fort.',
        ],
      },
    ],
  },
  {
    version: '0.172.0',
    date: '2026-11-26',
    title: 'Immobilisations, ennemis camouflés, cartes et cadres plus nets',
    sections: [
      {
        head: 'Changements',
        items: [
          'Carte des donjons : chaque monstre encore en vie apparaît à sa propre place, seulement dans la partie déjà explorée ; un point disparaît dès que son monstre tombe.',
          'La minicarte est désormais nette, en donjon comme en zone, avec la flèche et le cadre du client.',
          'Les sorts d’immobilisation (Nova de givre, Sarments, toiles et filets) retiennent vraiment les monstres : un monstre immobilisé ne peut plus rejoindre un lanceur à distance.',
          'Le druide apprend Sarments.',
          'Une marque montre chaque immobilisation tant qu’elle dure : racines, toiles et filets, ombre.',
          'Les monstres, les donneurs de quête, les aventuriers et les filons arrivent désormais par le bord droit de l’écran et repartent par la gauche, sans apparaître ni disparaître sous tes yeux.',
          'Les voleurs et druides ennemis camouflés sont désormais invisibles jusqu’à leur première attaque : ni silhouette, ni nom, ni cadre de cible.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Le nom du héros, de ses compagnons de groupe et de son familier repose désormais sur une barre bleue, comme celui de la cible sur sa barre rouge : la scène ne transparaît plus derrière.',
          'Le portrait d’un druide (le tien comme celui d’un partenaire) montre désormais sa forme : ours, félin, sélénien, voyage sur la route.',
          'Les points de combo ont retrouvé la taille du cadre de la cible et s\'affichent par-dessus le dragon des cibles élites et rares.',
          'Carte de donjon : les crânes des boss et des wipes sont dessinés à la résolution du client, lissés, au lieu de gros pixels.',
        ],
      },
    ],
  },
  {
    version: '0.171.0',
    date: '2026-11-25',
    title: 'Les murs des raids : soigneurs, tanks, équipement, préparation et vrais scripts des boss',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les soigneurs comptent les soins déjà en route (sorts en cours et soins sur la durée des autres) et choisissent le plus petit rang qui couvre ce qui manque : ils ne soignent plus à l\'aveugle et leur mana tient bien plus longtemps. Plus leur Maîtrise est haute, mieux ils lisent les barres de vie. Les gros buffs ne sont plus relancés en plein combat, sauf sur un allié qui n\'en a plus.',
          'Le choix de l\'équipement suit les poids de chaque spécialisation, effets compris (dégâts des sorts, soins, toucher, critique, puissance d\'attaque, dégâts de l\'arme…), le toucher ne comptant plus au-delà de son plafond : les lanceurs de sorts portent enfin des pièces à dégâts des sorts. La même règle vaut pour toi, les inconnus, ta guilde et les joueurs ennemis.',
          'Les tanks guerriers et paladins gardent leur bouclier : une arme à deux mains ne le remplace plus.',
          'Un boss seul s\'ouvre sur son tank : sa première attaque lui donne la menace, et le premier soin ne détourne plus le boss vers un soigneur.',
          'Plus de tanks : 6 sur 40 et 3 sur 20 en raid, 3 dans le Pic Blackrock supérieur à dix (avec 3 soigneurs et 4 dégâts).',
          'Les monstres en trop sont tenus : le démoniste bannit démons et élémentaires, le druide plonge bêtes et draconiens en Hibernation, le prêtre entrave les morts-vivants, comme le mage avec le mouton ; et en raid ou à dix, un guerrier ou un druide placé en dégâts passe en posture défensive ou en forme d\'ours pour reprendre un monstre qu\'aucun tank ne tient, puis retourne aux dégâts.',
          'Les membres du raid arrivent préparés selon leur profil (élixirs, nourriture, flacons, potions de mana et de soins), les plus sérieux au complet, les touristes beaucoup moins.',
          'Le raid s\'organise comme en Classic : trois démonistes posent les malédictions des éléments, de témérité et de l\'ombre sur le boss, les paladins se partagent les bénédictions (rois, puissance, sagesse, sanctuaire), les prêtres nains (les seuls à l’apprendre) posent Gardien de peur sur les tanks et un chaman par groupe plante le Totem de séisme face à un boss qui terrorise. Les mages feu gardent Brûlure en barre pour tenir les cinq charges de Brûlure améliorée.',
          'Les résistances comptent, selon la courbe de Classic : face à un boss d\'une seule école (Ragnaros et Magmadar au feu, Sapphiron et Kel\'Thuzad au givre, Huhuran et Viscidus à la nature…), le raid porte ses pièces de résistance, boit la potion de protection de l\'école, et les paladins, chamans et prêtres posent leurs auras, totems et protections de résistance.',
          'Les pièces de l\'ensemble T3 s\'obtiennent enfin : les jetons Profanés de Naxxramas s\'échangent auprès de l\'émissaire de l\'Aube d\'argent (Honoré), contre des fragments de guerre, des matériaux et de l\'or, dans le nouvel encart « Armures » de l\'onglet Émissaire. Le Cured Rugged Hide, introuvable pour l\'instant, se paie en or.',
          'Cœur du Magma : Garr joue son vrai script (chaque Firesworn qui tombe brûle ceux qui l\'entourent et enrage Garr, qui dissipe régulièrement la magie du raid).',
          'Repaire de l\'Aile noire : Nefarian se joue en trois phases. Lord Victor Nefarius, intouchable sur son balcon, harcèle le raid pendant que deux tunnels envoient des drakéides ; au 42e, Nefarian se pose, lance ses appels de classe, et sous 20 % de vie relève les drakéides tombés en Bone Constructs. Son Tail Lash ne frappe plus que trois combattants derrière lui.',
          'Temple d\'Ahn\'Qiraj : un démoniste tient Vek\'lor à distance, et son Arcane Burst ne touche plus que ceux qui sont à son contact. Viscidus se gèle sous 200 sorts de givre (les mages et chamans du raid s\'y mettent exprès) puis éclate sous les coups en globs : chaque glob tué lui retire 5 % de vie pour de bon.',
          'Naxxramas : Faerlina perd sa rage quand un prêtre lui sacrifie un de ses Adorateurs ; les prêtres contrôlent tour à tour un Apprenti de Razuvious pour le tenir ; les tanks secondaires encaissent la Frappe haineuse de Patchwerk ; Thaddius vient après Stalagg et Feugen et change la polarité du raid ; Loatheb fait pousser ses spores et ne laisse qu\'un soin par minute à chaque soigneur ; Sapphiron décolle, emprisonne des joueurs dans la glace et souffle sur ceux qui ne se sont pas abrités.',
          'Naxxramas : les Quatre Cavaliers se combattent avec huit tanks qui se passent les cavaliers à trois marques, comme en Classic ; Gothik envoie ses vagues de vivants, qui se relèvent du côté des morts ; Kel\'Thuzad envoie les soldats, abominations et tisseurs d\'âmes de ses alcôves pendant ses cinq premières minutes.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Majordomo Executus : le raid attaque ses gardes (les soigneurs Flamewaker d\'abord) au lieu de s\'acharner sur lui, qui ne peut pas mourir, et son Damage Shield et sa Magic Reflection protègent ses gardes et non plus le raid.',
          'Les sorts en chaîne des monstres (l\'Éclair en chaîne de Thaddius) frappent chaque rebond à pleine puissance, et les météores partagent leurs dégâts entre toutes leurs cibles, comme dans Classic.',
          'Le guerrier Fureur lance Tourbillon sur une seule cible, et le voleur garde Débiter actif et termine par Éviscération, comme dans Classic.',
          'Le seuil de menace des combattants suit celui de Classic : 130 % à distance, 110 % au contact.',
        ],
      },
    ],
  },
  {
    version: '0.170.0',
    date: '2026-11-25',
    title: 'Les sorts des neuf classes prennent les effets du jeu',
    sections: [
      {
        head: 'Changements',
        items: [
          'Chaque classe lance désormais ses sorts avec les effets du client, sur le lanceur, en vol et sur la cible, et ceux des monstres qui portent les mêmes sorts aussi.',
          'Les projectiles volent à leur vraie vitesse : plus la cible est loin, plus le vol est long, et le coup, son chiffre et la barre de vie tombent à l\'arrivée. Un sort canalisé ne se prépare plus à la main, comme dans le jeu.',
          'Mage : Cône de froid jaillit de la main en tourbillon de givre (les souffles des monstres aussi), Éclair de givre est un éclat de glace qui tournoie, Boule de feu une petite boule de roche en fusion (Explosion pyrotechnique en lance une grosse), et Projectiles des arcanes trois projectiles violets à chaque salve. Explosion des arcanes ouvre un dôme violet au sol, Nova de givre trois anneaux de givre et la glace aux pieds de chaque ennemi gelé, Blizzard et Vague explosive sont ceux du jeu. Métamorphose change sa cible en mouton sous un nuage de fumée, Bloc de glace enferme le mage dans un vrai bloc de glace, Barrière de glace et Bouclier de mana l\'entourent tant qu\'ils tiennent, et ses armures, Intelligence des Arcanes, Contresort et ses autres sorts ont chacun le leur.',
          'Démoniste : un petit crâne pâle au-dessus de la cible de chaque malédiction, Trait de l\'ombre qui s\'enroule autour de la cible, le nuage de Corruption, les flammes d\'Immolation, un éclair violet pour Brûlure de l\'ombre, Connexion, Pacte noir et Peau de démon ; les sorts d\'ombre se préparent dans une fumée verte.',
          'Prêtre : Châtiment trace une croix de lumière sur la cible, Feu sacré tombe du ciel en colonne de feu, Nova sacrée gonfle un dôme de lumière ; ses soins, Rénovation et Mot de pouvoir : Bouclier ont leur lumière dorée, et Mot de l\'ombre : Douleur pose un crâne sombre sur la cible. Ses sorts d\'ombre se préparent dans une ombre bleue, Attaque mentale frappe d\'un éclair violet, Cri psychique effraie sous un crâne, Oubli rend son corps à moitié transparent et Forme d\'ombre l\'entoure de flammes violettes.',
          'Paladin : Jugement allume une étoile dorée, Marteau de courroux vole jusqu\'à la cible, un petit marteau tombe sur celle de Marteau de la justice, et Repentir l\'entoure d\'un halo couché. Chaque bénédiction fait apparaître son emblème au-dessus de la tête (le gantelet de Puissance, la croix de Sagesse, le heaume des Rois…), Consécration embrase le sol tout autour du paladin, et ses sceaux, ses auras, Lumière sacrée et Imposition des mains ont leurs effets ; ses sorts sacrés se préparent dans des rubans d\'or.',
          'Tout étourdissement, du joueur comme d\'un monstre, montre la petite spirale bleue du client au-dessus de la tête de la victime.',
          'Guerrier : ses frappes ont leurs impacts (l\'anneau de Frappe héroïque, le sang de Pourfendre, Exécution et Sanguinaire), Charge le fait foncer sur sa cible, Coup de tonnerre laisse un sol qui ralentit sous chaque ennemi, Tourbillon tourne en nuage rouge, ses cris et ses postures ont leurs marques au-dessus des têtes, et Rage sanguinaire et Rage berserker un petit crâne rouge. Provocation dresse des pointes rouges au-dessus des têtes.',
          'Voleur : chaque technique a son coup sur la cible, Débiter fait tourner des anneaux jaunes autour du voleur tant qu\'il dure, Exposer l\'armure brise un bouclier en deux, Coup de pied lance une botte de bas en haut dans la cible, Évasion le rend à moitié transparent, et ses poisons sont appliqués flacon en main ; étourdissements et saignements restent visibles tant qu\'ils durent.',
          'Chasseur : la tête de l\'animal de chaque aspect, ses tirs aux couleurs du jeu, ses piqûres et la Marque du chasseur ; Feindre la mort le fait s\'écrouler au sol, et Courroux bestial pose un crâne rouge sur le familier. Le familier frappe, griffe et gronde avec les effets du jeu.',
          'Chaman : Éclair fuse en boule crépitante, Chaîne d\'éclairs bondit de poitrine en poitrine, Salve de guérison relie d\'un coup toutes ses cibles, Bouclier de foudre fait tourner ses orbes, Arme Croque-roc une petite pierre verte autour du chaman ; ses horions et ses soins ont les leurs. Les totems agissent à l\'écran : l\'anneau de feu du Totem Nova de feu, les flammes du Totem de magma, le sol ralenti du Totem de lien terrestre, le choc au sol du Totem de séisme, et des étoiles plus discrètes pour les totems de soin et de mana.',
          'Druide : Colère est une boule de foudre, Éclat lunaire un rayon de lune violet sur la cible, Feu stellaire une étoile qui tombe du ciel ; Mutilation et Griffure frappent d\'une patte d\'ours ou de félin sur la cible, Charge farouche le fait foncer, Marque du fauve est verte et Innervation bleue, et ses soins, ses formes et ses cris ont les leurs ; ses sorts de nature se préparent dans des rubans verts.',
        ],
      },
    ],
  },
  {
    version: '0.169.0',
    date: '2026-11-24',
    title: 'Les murs des boss : Upper Blackrock Spire à dix, la menace des DPS et les vrais compagnons des boss',
    sections: [
      {
        head: 'Changements',
        items: [
          'Upper Blackrock Spire se joue à dix, comme dans Classic : la recherche de groupe réunit 2 tanks, 3 soigneurs et 5 DPS, et les deux groupes de cinq s\'affichent côte à côte (« Donjon (10) »). Le butin se tire entre les dix, et l\'expérience d\'un combat se partage comme dans un groupe de raid.',
          'Les DPS surveillent leur menace, toi comme tes partenaires : au début d\'un combat, ils laissent le tank prendre le monstre (d\'autant plus longtemps qu\'ils jouent bien), puis lèvent le pied quand leur menace approche celle du tank. Le familier d\'un chasseur ou d\'un démoniste ne compte comme tank que face à un élite ou un rare.',
          'Un tank continue de lancer Fracasser armure pour garder la menace, même quand l\'effet est déjà au maximum.',
          'Majordomo Executus se bat comme dans Classic : il arrive avec ses huit Flamewakers, se rend quand le dernier tombe, et le Cache of the Firelord apparaît.',
          'Les monstres liés à un boss se battent à ses côtés comme dans Classic (les gardes de General Drakkisath, les Firesworn de Garr, les Crypt Guards d\'Anub\'Rekhan…) ; ceux qui se tiennent loin de lui restent à nettoyer avant.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'The Prophet Skeram, Kurinnaxx, Ayamiss, General Rajaxx, Moam, Buru the Gorger, Ossirian, Fankriss, Princess Huhuran, Broodlord Lashlayer et Vaelastrasz ne se battent plus entourés de monstres qui n\'avaient rien à faire à leurs côtés.',
          'La menace des techniques qui n\'infligent pas de dégâts (Fracasser armure, Cri démoralisant…) compte enfin.',
        ],
      },
    ],
  },
  {
    version: '0.168.0',
    date: '2026-11-24',
    title: 'Les vraies cartes des donjons et des raids',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les cartes des donjons et des raids sont les vraies cartes du jeu, étage par étage, avec le nom de l’étage et le brouillard de guerre sur chacun ; changer d’étage déroule le nouvel étage comme un parchemin par-dessus l’ancien.',
          'Chaque donjon et chaque raid suit un vrai parcours : les groupes de monstres sont ceux qui se tiennent à cet endroit dans Classic, et la carte ne montre plus de boucle de patrouille décorative.',
          'Dans un donjon, le tank tire chaque groupe de monstres en entier, comme dans Classic, et non plus trois monstres au plus.',
          'Chaque donjon a tous ses boss de Classic, dans leur ordre : Bael’Gar, The Seven et le Ring of Law à Blackrock Depths, Postmaster Malown à Stratholme, Lady Anacondra aux Wailing Caverns, et bien d’autres. Molten Core compte Majordomo Executus, qui garde le Cache of the Firelord.',
          'Le Ring of Law de Blackrock Depths tire au sort l’un de ses six champions à chaque passage, et l’Edge of Madness de Zul’Gurub l’un de ses quatre chaque semaine, comme dans Classic.',
          'Les boss qu’on invoque pour une quête, Lord Hel’nurath à Dire Maul, Kormok à Scholomance et Lord Valthalak à Upper Blackrock Spire, ne font plus abandonner un groupe : après deux échecs, il les laisse de côté et poursuit sa route.',
          'Maraudon et Stratholme redeviennent chacun un seul donjon, comme dans Classic : on y entre par n’importe laquelle de leurs portes, et tous leurs boss sont sur le même parcours.',
          'Des cartes complétées : Wailing Caverns montre toutes ses grottes (Winding Chasm, Crag of the Everliving), Scholomance ses cartes de Classic (la salle de Jandice Barov, le Great Ossuary, le Laboratory), Upper Blackrock Spire son Dragonspire Hall et son Hall of Binding, et le Temple of Ahn’Qiraj son étage des Temple Gates, où se tient The Prophet Skeram.',
        ],
      },
    ],
  },
  {
    version: '0.167.0',
    date: '2026-11-22',
    title: 'Une interface et des cartes nettes, à la résolution du client',
    sections: [
      {
        head: 'Changements',
        items: [
          'L’interface (cadres, barres, boutons, icônes) et les cartes (carte du monde, mini-carte, carte de zone) sont maintenant dessinées à la résolution du client, nettes ; le héros, les monstres et les combats restent en pixels.',
        ],
      },
    ],
  },
  {
    version: '0.166.0',
    date: '2026-11-22',
    title: 'Les boss des raids dans l’ordre de Classic, et les boss facultatifs qu’on peut laisser',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les boss des raids se combattent dans l’ordre de Classic (Blackwing Lair commence par Razorgore puis Vaelastrasz, Naxxramas par Anub’Rekhan).',
          'Un raid passe son chemin devant un boss facultatif (Ahn’Qiraj, Zul’Gurub) après 2 échecs : ces échecs ne comptent plus pour la semaine.',
        ],
      },
    ],
  },
  {
    version: '0.165.0',
    date: '2026-11-22',
    title: 'Des pulls mieux jugés contre les lanceurs de sorts',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les groupes jugent mieux un combat contre un lanceur de sorts qui reste à distance (comme le Brainwashed Noble) quand tu joues un chasseur avec son familier : les pulls des donjons en tiennent compte.',
        ],
      },
    ],
  },
  {
    version: '0.164.0',
    date: '2026-11-21',
    title: 'Les objets uniques ne s’achètent, ne se fabriquent et ne se gagnent plus en double',
    sections: [
      {
        head: 'Changements',
        items: [
          'Un objet unique que tu portes déjà ne peut plus être acheté (marchand, émissaire) ni fabriqué : « Tu ne peux pas porter plus d’exemplaires de cet objet. »',
          'Une quête dont la récompense unique est déjà portée attend : elle ne peut pas être rendue.',
        ],
      },
    ],
  },
  {
    version: '0.163.0',
    date: '2026-11-21',
    title: 'Un dragon argenté au bout de la barre de vie des monstres rares',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les monstres rares portent le dragon argenté du client au bout de leur barre de vie, à la place de l’étoile dessinée.',
        ],
      },
    ],
  },
  {
    version: '0.162.0',
    date: '2026-11-21',
    title: 'Des boss qu’on ne peut plus provoquer, comme dans Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Ossirian the Unscarred, Onyxia, Nefarian et quelques autres boss ne peuvent plus être provoqués : le Taunt d’un tank ne leur fait plus rien, comme dans Classic.',
        ],
      },
    ],
  },
  {
    version: '0.161.0',
    date: '2026-11-21',
    title: 'Jouer hors spécialisation : les inconnus le remarquent selon ton niveau et leur Maîtrise',
    sections: [
      {
        head: 'Changements',
        items: [
          'Jouer hors spécialisation en donjon : les inconnus ne te le reprochent plus à chaque fois. Plus tu montes de niveau et plus leur Maîtrise est haute, plus ils le remarquent (environ un donjon sur trois au niveau 60).',
        ],
      },
    ],
  },
  {
    version: '0.160.0',
    date: '2026-11-20',
    title: 'En coulisses : les étapes GitHub démarrent enfin toutes seules',
    sections: [],
  },
  {
    version: '0.159.0',
    date: '2026-11-20',
    title: 'En coulisses : un game designer et un planificateur sur GitHub',
    sections: [],
  },
  {
    version: '0.158.0',
    date: '2026-11-20',
    title: 'En coulisses : les outils de l’équipe sur GitHub',
    sections: [],
  },
  {
    version: '0.157.0',
    date: '2026-11-17',
    title: 'La forge avant les provisions quand l’argent manque',
    sections: [
      {
        head: 'Changements',
        items: [
          'La nuit en ville, un héros qui n’a pas assez d’argent pour payer à la fois la forge et ses provisions fait d’abord réparer son équipement, puis achète à manger et à boire avec ce qui reste. Avec assez d’argent pour les deux, rien ne change : les provisions d’abord, puis la forge.',
        ],
      },
    ],
  },
  {
    version: '0.156.0',
    date: '2026-11-17',
    title: 'Les rencontres de raid : les Twin Emperors, Silithid Royalty et les Four Horsemen se combattent ensemble, et Ossirian a ses cristaux',
    sections: [
      {
        head: 'Changements',
        items: [
          'Raids : les Twin Emperors, Silithid Royalty (Princess Yauj, Lord Kri et Vem) et les Four Horsemen se combattent ensemble, comme dans Classic.',
          'Twin Emperors : leur vie est partagée, et toutes les 35 s ils échangent leurs places : leur menace repart de zéro et les tanks échangent leur empereur. Chacun frappe l’empereur que ses dégâts touchent : Vek\'nilash pour les armes, Vek\'lor pour les sorts.',
          'Silithid Royalty : quand l’un tombe, les autres dévorent son corps et reprennent toute leur vie ; Princess Yauj libère dix Yauj Brood, Vem donne sa Vengeance aux survivants.',
          'Four Horsemen : chaque cavalier pose sa Marque toutes les 12 s sur ceux qui le combattent, et chaque nouvelle Marque fait plus mal (250, 1 000, 3 000, puis 1 000 par Marque).',
          'Ossirian the Unscarred a sa Strength of Ossirian dès le début du combat ; le raid utilise un cristal à 10 s puis toutes les 45 s, qui la lui retire et le rend vulnérable à une école de magie au hasard (Feu, Givre, Nature, Arcane ou Ombre).',
          'Une rencontre de plusieurs boss donne ses DKP et sa renommée une seule fois.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Silithid Royalty ne donne plus que le butin du dernier des trois à tomber.',
        ],
      },
    ],
  },
  {
    version: '0.155.0',
    date: '2026-11-17',
    title: 'Les monuments de Zul\'Gurub, du Scarlet Monastery et d’Ahn\'Qiraj au loin',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les combats de Zul\'Gurub, du Graveyard du Scarlet Monastery et des Ruins of Ahn\'Qiraj ont leur monument au loin, derrière les arbres : la ziggourat de Zul\'Gurub, la cathédrale du Scarlet Monastery et le Temple of Ahn\'Qiraj, tirés des modèles du client.',
        ],
      },
    ],
  },
  {
    version: '0.154.0',
    date: '2026-11-17',
    title: 'Les marques durables tournent en boucle sur le corps',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les marques durables restent animées en continu sur le corps tant que l’aura tient (Corruption, Rejuvenation, Renew, Hunter\'s Mark, Curse of Agony, Rend, les étourdissements…) : une boucle qui suit la cible, au lieu de rejouer l’impact du sort à chaque cycle.',
        ],
      },
    ],
  },
  {
    version: '0.153.0',
    date: '2026-11-16',
    title: 'Potions au marchand, potion de mana, repas et or de quête de Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les potions se vendent désormais au marchand de Fournitures, comme dans Classic : la Lesser Healing Potion dès le niveau 3 et la Lesser Mana Potion dès le niveau 14, les seules qu’un marchand vend sans limite. Les meilleures viennent du butin et de l’Alchimie ; une potion meilleure que celle que tu portes attend dans ton sac et prend le relais la nuit suivante.',
          'L’aubergiste ne vend plus que la nourriture et la boisson.',
          'Nouvelle potion de mana pour les classes à mana : bue d’elle-même en combat sous 20 % de mana quand elle manquerait avant la fin du combat, ou d’un clic droit sur sa case du sac. Elle partage les 2 minutes de recharge des potions de soins.',
          '« Acheter chaque nuit un plus grand sac » (Fournitures et fenêtre Aventure, désactivé par défaut) : la nuit, le marchand te vend le plus grand sac que tu peux payer sans toucher à l’argent des réparations et des repas.',
          'Les repas durent le temps de Classic : la pause est plus longue.',
          'La nourriture et la boisson comptent tes talents : un talent qui augmente ta vie ou ton mana demande plus à manger et à boire.',
          'Une quête que Classic ne paie pas ne rapporte plus de pièces.',
          'Changer une pièce d’armure en combat n’est plus possible, comme dans Classic ; une amélioration ramassée pendant un combat est équipée à la fin du combat. Les armes et les sacs se changent toujours.',
          'Un héros dont l’équipement est cassé et qui n’a pas de quoi le réparer part, avec « Voyager automatiquement », vers une zone plus facile pour se refaire, puis revient une fois les réparations payées.',
          'La fenêtre de la ville s’ouvre à gauche, juste à droite de ton portrait et de ceux du groupe, et les sacs s’empilent en bas à droite sans jamais la couvrir.',
        ],
      },
    ],
  },
  {
    version: '0.152.0',
    date: '2026-11-16',
    title: 'Le familier du chasseur sans provocation inventée, et des postures qui se paient',
    sections: [
      {
        head: 'Changements',
        items: [
          'Le familier du chasseur se bat avec ses techniques de Classic : Morsure pour toutes les bêtes de départ, et Griffe en plus pour l’ours, le félin et le raptor, à côté de Grondement. Il perd sa provocation inventée qui revenait toutes les 5 s : Grondement ne génère que de la menace, comme dans Classic, et un monstre attiré par les tirs du chasseur vient plus souvent sur lui (dès le niveau 30, Feindre la mort le renvoie au familier).',
          'Le Marcheur du Vide se sacrifie (Sacrifice) quand son démoniste passe sous 80 % de vie avec un monstre sur lui : le démoniste reçoit un bouclier, et le démon meurt ; il faut l’invoquer de nouveau après le combat. Le Chasseur corrompu lance Dévorer la magie sur sa cible quand elle porte un effet magique bénéfique, puis se soigne.',
          'Embuscade et Attaque sournoise demandent une dague en main droite, comme dans Classic, pour toi comme pour les autres joueurs.',
          'Un partenaire qui rejoint le groupe prend sa posture ou sa forme, ou invoque son démon, pour de vrai : le groupe l’attend pendant l’incantation, et il paie le mana et le temps de recharge global, comme toi.',
          'Sur la route, la Forme de voyage du druide et l’Aspect du guépard du chasseur ne sont plus gratuits : les prendre coûte leur mana et le temps de recharge global, puis il faut reprendre sa forme ou son aspect avant le combat. Ils ne les prennent que si la marche y gagne plus de temps qu’elle n’en perd : sur le court trajet entre deux combats, un druide en forme de félin ou d’ours et un chasseur sous un aspect marchent normalement.',
          'Seul, un guerrier de dégâts reste en Posture de combat ; en groupe, il passe en Posture berserker dès le niveau 30.',
          'Les sorts utilitaires (Invocation de nourriture et d’eau, Connexion, Évocation) se lancent aussi pendant les pauses d’un donjon.',
          'Les familiers et les démons accompagnent leur maître en ville et à l’auberge ; ils disparaissent pendant le vol et reviennent à l’atterrissage.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Une posture en cours d’incantation au moment où la page se recharge n’est plus perdue : elle est relancée au chargement. Un démon tombé n’est plus rendu gratuitement par le rechargement.',
          'L’estimation des combats du chasseur compte Tir rapide, la Marque du chasseur, son aspect, et la résistance des monstres à Tir des arcanes : il ne surestime plus la durée de ses combats.',
        ],
      },
    ],
  },
  {
    version: '0.151.0',
    date: '2026-11-16',
    title: 'Les Four Horsemen et les butins de Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les Four Horsemen gardent enfin leur salle de Naxxramas : Lady Blaumeux, Thane Korth\'azz, Highlord Mograine et Sir Zeliek, quatre boss de plus affrontés l’un après l’autre, chacun avec ses sorts (Meteor, Righteous Fire, Holy Wrath, Shield Wall). Le dernier tombé ouvre le Four Horsemen Chest : Desecrated Breastplate, Tunic ou Robe, Splinter of Atiesh, Corrupted Ashbringer et ses autres épiques.',
          'Les butins suivent les conditions de Classic : un objet réservé à l’autre faction, à une profession que le héros n’a pas (Plans: Wicked Mithril Blade, pour un forgeron) ou à une étape de quête ne tombe plus pour lui. Les Scourgestones ne tombent qu’avec l’Argent Dawn Commission sur soi (dans le sac ou portée), et le héros ne la vend plus.',
          'Un objet « Unique » ne se garde qu’en un exemplaire : la copie de trop reste sur le corps (« Tu ne peux pas porter plus de … »). Le Cracked Silithid Carapace de Thousand Needles ne tombe plus qu’après The Swarm Grows, et un seul à la fois.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Dix-sept quêtes dont l’objet ne peut pas tomber quittent le jeu : Salve via Hunting, les E\'ko de Winterspring, les chaudrons des Plaguelands, The Path of the Righteous et The Hand of the Righteous.',
          'Les quêtes de Timbermaw Hold rejoignent Winterspring : Winterfall Activity, qui ouvre les Winterfall Spirit Beads de Beads for Salfa, Runecloth et The Brokering of Peace.',
        ],
      },
    ],
  },
  {
    version: '0.150.0',
    date: '2026-11-16',
    title: 'Les boucliers disent ce qu’ils absorbent, et la sauvegarde prend le nom du jeu',
    sections: [
      {
        head: 'Corrections',
        items: [
          'Les infobulles des boucliers disent enfin combien ils absorbent, comme dans le client : « Absorbe 48 points de dégâts. Dure 30 s. », avec tes propres chiffres (ton niveau, ta puissance de soins ou de sorts, tes talents). Power Word: Shield, Ice Barrier, Mana Shield (avec le mana que coûte chaque point absorbé), Fire Ward et Frost Ward (avec leur école) et la Spellstone (les dégâts magiques).',
        ],
      },
    ],
  },
  {
    version: '0.149.0',
    date: '2026-11-16',
    title: 'En coulisses : la montée 1→60 mesurée à chaque intégration',
    sections: [],
  },
  {
    version: '0.148.0',
    date: '2026-11-16',
    title: 'Un rattrapage d’absence plus léger avec le voyage automatique',
    sections: [
      {
        head: 'Changements',
        items: [
          'Avec « Voyager quand la zone devient trop facile » (fenêtre Aventure), le jeu calcule bien moins à chaque pas sur la route : le rattrapage d’une absence est environ sept fois plus rapide, pour exactement le même résultat.',
        ],
      },
    ],
  },
  {
    version: '0.147.0',
    date: '2026-11-16',
    title: 'Les objets de quête en trop se revendent',
    sections: [
      {
        head: 'Corrections',
        items: [
          'Un objet demandé par une quête n\'est gardé qu\'au nombre que la quête demande : les exemplaires en trop sont des objets ordinaires, que l\'aubergiste rachète, qu\'un sac plein jette et que le groupe se partage. Un sac plein de Razormane Backstabber ne bloque plus les quêtes ni la bourse du héros.',
        ],
      },
    ],
  },
  {
    version: '0.146.0',
    date: '2026-11-16',
    title: 'L’Aide en rubriques, et les quêtes de groupe',
    sections: [
      {
        head: 'Changements',
        items: [
          'La fenêtre « Aide » est réécrite, en douze rubriques à choisir dans une liste, comme le journal de quêtes : débuter, les sorties, la ville, le combat, les quêtes, butin et sacs, groupes et donjons, la guilde, les métiers, le niveau 60, ton absence et où trouver quoi, chacune avec des exemples chiffrés. « Précédente » et « Suivante » passent d’une rubrique à l’autre.',
          'Les quêtes de groupe sont marquées « (Groupe) » dans le journal de quêtes, le suivi et la fenêtre du donneur de quête.',
          '« Chercher un groupe » (le bouton du milieu du journal de quêtes, ou celui du donneur de quête quand la quête est trop forte pour toi seul) appelle les membres de ta guilde en ligne, puis tes contacts : ils font cette quête avec toi, puis le groupe se sépare.',
          'Le journal de quêtes range sous « En attente » les quêtes mises de côté (sac plein, pas assez d’or, monstres trop forts), avec leur raison ; le suivi dit combien attendent.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'L’aide disait que changer de rôle coûte de l’or : c’est gratuit, chez l’entraîneur de ta classe.',
          'L’aide et l’infobulle des étapes de sortie disaient que s’éloigner rapporte plus d’XP : ce n’est plus le cas, seuls les monstres frappent plus fort.',
          'Le journal de quêtes dit qu’une quête abandonnée revient quand tu as gagné un niveau (il disait « une fois les autres quêtes de la zone faites »).',
          'L’infobulle de ta réputation de recherche de groupe dit que son rang change tous les prix de la ville, pas seulement ceux de l’aubergiste et du forgeron.',
        ],
      },
    ],
  },
  {
    version: '0.145.0',
    date: '2026-11-15',
    title: 'Les sorts que les talents attendaient, la Forme de sélénien, la chemise et le tabard',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les sorts de classe que les talents améliorent arrivent chez les maîtres de classe, avec les données de Classic : Poison mortel ; Drain d\'âme, Drain de mana, Feu de l\'âme, Captation de vie et les pierres de soins, de feu et de sort ; Brise-genou, Désarmement et Rage berserker ; Gardien de feu, Gardien de givre, Bouclier de mana, Amplification et Atténuation de la magie ; Bénédiction de protection et Fureur vertueuse ; Brûlure de mana ; Tranquillité ; Arme Langue de feu et Arme de givre. Les talents qui les améliorent ne sont plus « Sans effet dans ce jeu ».',
          'Le démoniste crée ses pierres hors combat : la pierre de soins et la pierre de sort s\'utilisent pendant le combat, la pierre de feu se tient en main gauche si elle vaut mieux que ce que tu portes.',
          'Le voleur met par défaut le Poison mortel sur sa main gauche dès le niveau 30, le Poison instantané restant sur la main droite.',
          'Forme de sélénien : le talent d\'Équilibre Moonkin Form transforme vraiment le druide (elfe de la nuit ou tauren), avec l\'Aura de sélénien pour le groupe et l\'armure de la forme ; en sélénien, le druide combat à distance et ne peut pas lancer ses soins.',
          'Le chaman ne manie les haches et les masses à deux mains qu\'avec le talent d\'Amélioration Two-Handed Axes and Maces, comme dans Classic ; c\'est aussi vrai pour les chamans du groupe et du butin.',
          'Les armes de jet sont des armes de jet, plus des dagues : elles comptent pour le talent Lethal Shots du chasseur et plus pour les talents de dague du voleur.',
          'La fiche du personnage a ses emplacements Chemise et Tabard : la chemise de départ s\'y porte au lieu du torse, et le tabard de réputation porté s\'y affiche.',
        ],
      },
    ],
  },
  {
    version: '0.144.0',
    date: '2026-11-15',
    title: 'En coulisses : la comparaison avec les références ne plante plus',
    sections: [],
  },
  {
    version: '0.143.0',
    date: '2026-11-15',
    title: 'En coulisses : un chef d’orchestre pour les chantiers',
    sections: [],
  },
  {
    version: '0.142.0',
    date: '2026-11-15',
    title: 'Une vraie marche entre deux combats',
    sections: [
      {
        head: 'Changements',
        items: [
          'Entre deux combats, ton héros court vraiment : la distance et la vitesse de course de Classic, environ 6 s à pied, 3,5 s sur la première monture et 3 s sur la monture épique. La monture du niveau 40 se sent enfin.',
          'En chemin, un clic droit sur la nourriture ou la boisson de ton sac fait asseoir ton héros pour manger ou boire tout de suite ; la marche reprend là où elle s’était arrêtée.',
          'Quand la pierre de foyer n’est pas prête, le retour à pied refait toute la route parcourue, chaque marche entre deux combats comprise. La monture le raccourcit.',
          'Le résumé d’absence dit quand ta zone était grise pour toi, et combien de temps ; un bouton y active le voyage automatique.',
        ],
      },
    ],
  },
  {
    version: '0.141.0',
    date: '2026-11-15',
    title: 'Les raids comme dans Classic : les boss jouent leur script',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les formes de druide et les postures de guerrier donnent leurs vrais bonus de Classic : l\'armure, la vie, la puissance d\'attaque et la menace de l\'ours, les dégâts et la menace des postures.',
          'En raid, les effets de groupe (Prayer of Healing, Battle Shout, les auras, les totems…) ne touchent plus que le groupe de cinq de celui qui les lance.',
          'Nouveau sort de chasseur au niveau 60 : Tranquilizing Shot, qui dissipe l\'enrager d\'un boss (Magmadar, Chromaggus, Flamegor, Princess Huhuran…).',
          'Les drains et brûlures de mana des monstres sont joués : Moam, les Obsidian Destroyer et Eradicator, Mana Burn.',
          'Les combats de raid ne sont plus coupés au bout de 5 minutes : un boss tombe, le raid meurt, ou le boss s\'enrage.',
          'Le Magma Blast de Ragnaros ne part que si personne n\'est au contact.',
          'Le Boulder d\'Ouro ne part qu\'une fois Ouro enragé, et la Creeping Plague de Buru sous 20 % de sa vie.',
          'Le Hateful Strike de Patchwerk frappe le plus solide des quatre premiers en menace au contact.',
          'Le Thundercrash de General Rajaxx emporte la moitié de la vie de chacun.',
          'Gothik et Kel\'Thuzad restent à l\'écart pendant leur première phase, et Vaelastrasz commence le combat à 30 % de sa vie.',
          'L\'Inferno de Baron Geddon monte en puissance à chaque tic.',
          'Les boss désarment (Lash, Tail Lash), invoquent leurs renforts (Frost Spectres, Theradrim Shardlings, Ouro Mounds) et effacent la menace comme dans Classic (Hate to Zero, Net Guard, Wrath of Ragnaros).',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Les monstres ne comptent plus deux fois leur puissance d\'attaque en mêlée.',
          'Les cônes des boss touchent devant ou derrière eux selon leur angle, et leurs zones ne touchent plus les lanceurs restés à distance.',
          'Les tanks ne se volent plus la cible entre eux.',
          'Un joueur désarmé continue de frapper, à mains nues, comme dans Classic ; l\'arme de sa main gauche et son arme à distance lui restent.',
          'Living Bomb et Burning Adrenaline explosent autour de celui qui les porte, et non plus autour du boss.',
          'Un sort de contrôle mental que le jeu ne joue pas n\'offre plus ses bonus à la victime (True Fulfillment, Cause Insanity).',
        ],
      },
    ],
  },
  {
    version: '0.140.0',
    date: '2026-11-15',
    title: 'Le sac comme dans le jeu, les crânes et les dragons',
    sections: [
      {
        head: 'Changements',
        items: [
          'Le sac se manie comme dans le jeu : un clic gauche sur un objet le prend (glisser), un clic droit l’équipe, l’utilise, l’apprend ou le vend chez l’aubergiste. Cliquer un objet n’ouvre plus de cadre sous le sac.',
          'Pour détruire un objet, dépose-le hors du sac, sur le monde : le jeu te demande « Détruire [objet] ? ». C’est possible à tout moment, plus seulement quand une quête attend de la place.',
          'Un clic droit sur un Mantle of the Dawn d’Argent Dawn, quand tes épaulières sont déjà enchantées, te demande d’abord « Remplacer « … » par « … » ? ».',
          'La fiche d’un objet ouverte depuis le chat garde ses lignes et l’étoile de la liste de souhaits.',
          'Les barres de vie des monstres prennent les marques du jeu : le dragon doré au bout de la barre d’un élite, le crâne à la place du niveau pour un boss ou un ennemi « ?? ». La carte du donjon montre les mêmes crânes.',
          'La recherche de groupe et les fenêtres prennent les images du jeu : la sacoche de « Butin des boss », le cadenas, la coche, l’œil de la file d’attente, les étoiles, la flèche « tu es ici » de la carte.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Les objets de quête, les composants et la camelote ne disent plus « Ta classe ne peut pas le porter ».',
        ],
      },
    ],
  },
  {
    version: '0.139.0',
    date: '2026-11-15',
    title: 'La guilde et ses gens',
    sections: [
      {
        head: 'Changements',
        items: [
          'Plus de liste d’amis : un bon coéquipier rejoint directement ta future guilde. Avant la charte, tes recrues apparaissent dans la fenêtre de guilde et signent la charte ; la fondation en fait des membres à part entière.',
          'Fenêtre de guilde : une case « Masquer hors ligne », gardée d’une session à l’autre, et une note libre par membre, dans son profil.',
          'Un essai rejeté (ou une recrue retirée avant la charte) rejoint la liste « Anciens membres » de l’onglet Recrutement, d’où tu peux le réinviter.',
          'L’entraînement est possible dès que tu connais la fourchette de maîtrise d’un membre ; son prix et son gain sont alors estimés (« environ »).',
          'Clic droit sur le cadre d’un coéquipier : « Profil » ouvre sa fiche (équipement, ce qu’il dit de sa maîtrise, étiquettes, recrutement) à côté de l’inspection. Sa maîtrise apparaît aussi dans l’infobulle de son cadre.',
          'Les étiquettes des partenaires de route jouent aussi en zone : un « gratteur » fait Besoin sur tout ce qu’il peut porter, un « généreux » te laisse l’objet, un « ragequitter » peut partir après un jet perdu ; quand le groupe tombe, un « tryharder » ou un tank qui « part sans prévenir » peut s’en aller et un « toxique » s’en prend au groupe ; et un tank de la route peut arriver « mal équipé ».',
          'Le mannequin d’entraînement use ton équipement à chaque coup porté, comme contre un monstre, et tes cinq derniers essais sont gardés d’une session à l’autre.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'La fenêtre de guilde ne recouvre plus les cadres du groupe.',
        ],
      },
    ],
  },
  {
    version: '0.138.0',
    date: '2026-11-14',
    title: 'Le menu du clic droit, les talents à l’inspection et le tableau du raid',
    sections: [
      {
        head: 'Nouveautés',
        items: [
          'Un clic droit sur le cadre d’un équipier ou sur une place du raid ouvre le menu du jeu : son nom dans la couleur de sa classe, « Inspecter », « Exclure du groupe » (« Retirer du raid » en raid) et « Annuler ». Sur une ligne de la guilde, le menu propose « Inspecter » et « Annuler ».',
          'Exclure quelqu’un : dans la zone, il part aussitôt. En donjon, le groupe vote et peut refuser : il faut 3 voix sur 4, et chacun juge selon ce qu’il a vu (un ninja ou un joueur AFK part sans peine, quelqu’un à qui on ne reproche rien peut rester ; les membres d’une guilde défendent les leurs). En raid, sa place revient à un membre de ta guilde disponible, à défaut à un inconnu.',
          'Pendant un vote, ou juste après un vote raté contre la même personne, « Exclure du groupe » est grisé et le menu dit pourquoi.',
          'La fenêtre d’inspection a deux onglets, « Personnage » et « Talents » : les trois arbres de la personne, le plus investi d’abord, et le détail d’un talent au survol.',
        ],
      },
      {
        head: 'Changements',
        items: [
          'Le vote du groupe contre toi se compte de la même façon, voix par voix, et le chat donne le compte des voix.',
          'Un membre de ta guilde exclu d’un donjon ou d’un raid perd 5 points de loyauté.',
          'À l’inspection, le rôle et la spécialisation (« Tank · Protection 5 / 0 / 11 ») passent en haut, sous le nom. Dans ta fenêtre de personnage, ton rôle et tes talents tiennent sur une ligne au-dessus de « Équiper les améliorations ».',
          'En raid, ton propre cadre a aussi son infobulle : ton nom, ta classe, ton rôle et ta vie.',
          'Le tableau de fin de raid numérote ses 40 lignes, et ta ligne reste visible où que tu fasses défiler le résumé.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'La feuille de personnage (la tienne comme celle de l’inspection) ne déborde plus sur les armes : deux colonnes de six lignes ; un texte trop long finit par « … » et s’affiche en entier dans l’infobulle du jeu.',
        ],
      },
    ],
  },
  {
    version: '0.137.0',
    date: '2026-11-14',
    title: 'Les créatures ont leurs insensibilités',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les créatures ont leurs insensibilités de Classic : la plupart des boss ne peuvent plus être étourdis, apeurés ni entravés, certaines ne peuvent pas être interrompues, et les élémentaires sont insensibles à leur propre école (Boule de feu ne fait rien à un élémentaire de feu, à Molten Core aussi).',
          'Les boss de raid qu’on ne peut plus étourdir ni interrompre lancent tous leurs sorts : Molten Core est plus dur, et Ragnaros et Onyxia demandent une guilde plus forte ou mieux équipée.',
          'Votre héros et vos compagnons ne lancent plus un sort qui ne peut pas prendre : Marteau de la justice sur un boss insensible aux étourdissements, Boule de feu sur un élémentaire de feu… Ils le lancent sur un autre ennemi, ou le gardent.',
          'Quand une créature se protège (Divine Shield, le Whirlwind de Herod, Quick Flame Ward, Quick Frost Ward…), le groupe cesse de lancer ses sorts dans le bouclier dès qu’il s’en aperçoit, plus ou moins vite selon la Maîtrise de chacun, et reprend dès qu’il tombe. Les joueurs adverses font de même contre votre Bloc de glace ou votre Bouclier divin.',
          'Un allié sous le Banish d’une créature ne peut plus être soigné.',
          'Comme dans Classic, les sorts sans type de dégâts ne sont jamais résistés (Marque du chasseur, beaucoup de malédictions, de poisons et de piétinements des créatures), Nova de feu et Totem de magma non plus, et Jugement du croisé et Jugement d’autorité ne ratent jamais (ils peuvent encore être esquivés ou parés).',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Le silence d’Improved Kick n’est plus jamais résisté quand Coup de pied interrompt ; celui d’Improved Counterspell peut toujours l’être, comme dans Classic.',
          'Shatter ne s’applique plus qu’aux sorts de mage qu’il concerne.',
        ],
      },
    ],
  },
  {
    version: '0.136.0',
    date: '2026-11-14',
    title: 'En coulisses : les dernières questions tranchées',
    sections: [],
  },
  {
    version: '0.135.0',
    date: '2026-11-14',
    title: 'En coulisses : chaque réponse est notée, un ticket à la fois',
    sections: [],
  },
  {
    version: '0.134.0',
    date: '2026-11-14',
    title: 'En coulisses : le tableau des tickets est rangé',
    sections: [],
  },
  {
    version: '0.133.0',
    date: '2026-11-14',
    title: 'En coulisses : des vérifications plus fiables et plus rapides',
    sections: [],
  },
  {
    version: '0.132.0',
    date: '2026-11-14',
    title: 'Les immunités protègent, les talents touchent les bons sorts',
    sections: [
      {
        head: 'Changements',
        items: [
          'Bloc de glace protège vraiment : pendant ses 10 s, rien de ce qu’un ennemi fait au mage ne passe (coups, sorts, dégâts sur la durée, effets de contrôle), et les effets nuisibles qu’il portait sont retirés. Le mage le lance de lui-même sous 30 % de vie ; il est sur la barre automatique du mage Givre, où Morsure du froid lui laisse sa place.',
          'Les immunités que les monstres lancent sur eux-mêmes marchent (Divine Shield, Quick Flame Ward, Quick Frost Ward, Anti-Magic Shield…) : les coups et les sorts de l’école concernée ne leur font rien, et le journal de combat le dit, « est insensible à … ». Theka the Martyr, Arcanist Doan, Charlga Razorflank et High Priestess Mar’li tiennent plus longtemps.',
          'Souhait mortel immunise le guerrier contre la peur et retire celle qu’il subit ; Courroux bestial immunise le familier contre l’étourdissement.',
          'Maîtrise du blocage ne vaut plus que pour un coup bloqué, comme dans Classic : le premier blocage met fin à l’effet. Improved Shield Block ajoute un coup bloqué de plus.',
          'Hémorragie inflige ses dégâts physiques supplémentaires à la cible, sur 30 coups ou 15 s : jusqu’ici l’effet était affiché sans rien faire.',
          'Improved Scorpid Sting est dans le jeu : quand Morsure de scorpide touche, elle réduit aussi l’Endurance de la cible de 10, 20 ou 30 % de la réduction de Force, tant qu’elle dure.',
          'Elemental Weapons augmente la puissance d’attaque d’Arme Croque-roc (7, 14 ou 20 %) et d’Arme Furie-des-vents (13, 27 ou 40 %). Improved Weapon Totems augmente celle de Totem Furie-des-vents (15 ou 30 %) et les dégâts de feu de Totem Langue de feu (6 ou 12 %).',
          'Mortal Shots augmente aussi les dégâts des coups critiques du tir automatique.',
          'Le paladin lance Jugement sous Sceau du croisé, et Improved Seal of the Crusader augmente les dégâts que la cible subit.',
          'Improved Counterspell et Improved Kick réduisent au silence quand l’interruption a réussi, et plus à chaque lancement de Contresort ou de Coup de pied.',
          'Setup donne aussi son point de combo quand le voleur résiste entièrement à un sort.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Le saignement de Deep Wounds ne peut plus être résisté : un coup critique le pose toujours.',
          'Arcane Subtlety, Frost Channeling, Burning Soul et Silent Resolve ne réduisent plus que la menace des sorts de leur école.',
          'Arcane Resilience compte toute l’Intelligence, bonus compris.',
          'Healing Way : la Vague de soins qui pose la charge n’en profite plus, la suivante oui.',
          'Lethal Shots ne profite plus d’une dague en main : il lui faut un arc, un fusil ou une arbalète.',
          'Les points de vie du cadre du héros comptent la vie que donne une forme (l’ours du druide), et les gains affichés à la montée de niveau comptent les talents.',
          'Elemental Weapons et Improved Weapon Totems n’affichent plus « Sans effet dans ce jeu » pour ce que le jeu joue ; la description d’Improved Slam ne cite plus Coup traumatisant, qui est instantané.',
        ],
      },
    ],
  },
  {
    version: '0.131.0',
    date: '2026-11-14',
    title: 'Le clic droit dans le sac, la monture en buff',
    sections: [
      {
        head: 'Changements',
        items: [
          'Un clic droit sur un objet du sac fait ce qu’il fait dans le jeu : équiper, utiliser ou apprendre la recette, et vendre quand l’aubergiste est là. Si c’est impossible, le chat dit pourquoi.',
          'Un clic droit sur la potion de soins la boit quand tu veux : en combat, ou hors combat si tu es blessé. Elle partage son délai avec la potion bue d’office sous 20 % de vie.',
          'Dans le sac, la potion de soins et la pierre de foyer montrent leur délai comme les sorts de la barre d’action : l’ombre qui tourne et le temps restant.',
          'Plus de texte sous les sacs : les emplacements libres s’affichent comme dans le jeu, entre parenthèses sur le bouton du sac à dos, « (4) ».',
          'Ta monture n’est plus une marque sur le portrait : c’est un buff, avec l’icône de ta monture, tant que tu la chevauches (entre deux étapes, en sortant de l’auberge). Au survol : son nom et sa vitesse, +60 % ou +100 %.',
          'L’onglet « Recrutement » de la guilde se trie comme la liste des membres : un clic sur Nom, Classe, Niv. ou Équip., un second pour inverser. Les candidats restent avant les contacts, et chaque onglet garde son ordre.',
        ],
      },
    ],
  },
  {
    version: '0.130.0',
    date: '2026-11-13',
    title: 'Les arbres de talents de Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les vrais arbres de talents de Classic pour les neuf classes : 27 arbres et 432 talents. Tu gagnes un point à chaque niveau à partir du 10, à dépenser dans les trois arbres de ta classe.',
          'Une fenêtre Talents (touche N, ou le bouton Talents de la barre du bas) : passe la souris sur un talent pour lire ce qu’il fait (le rang actuel, le suivant, ce qui le bloque) ; un clic ajoute un point, un clic droit le reprend, et « Apprendre » valide tes choix d’un coup (« Annuler » les efface).',
          'Le bouton Talents affiche le nombre de points à dépenser. Ils ne se dépensent jamais tout seuls, ni pendant ton absence : ils t’attendent.',
          'Les sorts de talent s’apprennent dans les arbres et se placent sur ta barre : Frappe mortelle, Sanguinaire, Heurt de bouclier, Visée, le Totem de Marée de mana, Forme d’ombre, Présence spirituelle, Sang-froid et tous les autres.',
          'Les descriptions disent ce que le jeu fait vraiment : les valeurs, les durées, ce qu’un effet déclenche, le sort qu’il modifie. Quelques talents n’ont pas d’effet dans ce jeu (le recul des incantations, la vitesse de déplacement, un sort absent) : leur bulle dit ce qu’ils feraient dans Classic, puis pourquoi ils ne font rien ici.',
          'Deux talents ne sont pas encore là : la Forme de sélénien du druide et la Piqûre de scorpide améliorée du chasseur. Leur bulle le dit.',
          'Tes partenaires, les membres de ta guilde, les inconnus des donjons et les joueurs ennemis ont eux aussi leurs talents, selon leur classe et leur rôle, et jouent les sorts de leur spécialisation.',
          'Le bonus fixe qui tenait lieu de talents (dégâts, soins, vie) a disparu : ton héros vaut désormais ses talents. Un héros déjà créé repart sans talents, avec tous ses points à dépenser. À bas niveau, presque rien ne change ; à haut niveau, un voleur, un mage ou un démoniste frappent à peu près comme avant, mais un tank ou un soigneur avancent nettement moins vite seuls, et les donjons du niveau 60 sont plus durs en équipement vert.',
          'Chez l’entraîneur de ta classe, « Oublier tes talents » te rend tous tes points contre de l’or (de plus en plus cher), et changer de rôle est désormais gratuit.',
          'La fiche de personnage montre ta spécialisation et les points dans chaque arbre ; elle, ta barre de vie et l’inspection d’un joueur comptent ce que les talents ajoutent.',
          'L’onglet Totems du livre de sorts montre le Totem de Marée de mana sous l’Eau pour le chaman qui a le talent : il se pose tout seul quand la mana baisse, ce n’est pas un choix.',
          'Les bulles des sorts sont plus précises elles aussi : un étourdissement, un ralentissement ou un bonus disent leur valeur et leur durée.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Poussée d’adrénaline double vraiment la régénération d’énergie du voleur.',
          'Les talents Meditation et Spirit Tap, et Innervation, ne gardent plus que leur vraie part de régénération de mana pendant les incantations.',
          'Le talent Blood Craze rend le bon pourcentage de vie ; Sanguinaire frappe selon la puissance d’attaque, comme dans Classic.',
          'Trait de feu porte son vrai nom (c’était celui de l’Explosion pyrotechnique).',
        ],
      },
    ],
  },
  {
    version: '0.129.0',
    date: '2026-11-13',
    title: 'Des donjons à la Classic, et un monde habité',
    sections: [
      {
        head: 'Changements',
        items: [
          'Un donjon se joue comme dans Classic : le groupe nettoie chaque groupe de monstres combat après combat, et ne gagne l’expérience, le butin, les peaux et la réputation que des monstres qu’il a vraiment combattus. Un run dure maintenant 30 à 60 minutes.',
          'Entre deux combats, en donjon comme en raid, le groupe s’assoit pour récupérer : ton héros mange et boit dans son sac.',
          'Venir sans rien à manger ni à boire quand le groupe fait une pause coûte 2 points de réputation (une fois par run) : on n’était pas assez préparé.',
          'C\'Thun frappe enfin : son Eye Beam tombe sur un joueur au hasard, comme dans Classic.',
          'L\'Inferno de Baron Geddon fait de vrais dégâts (1 875 par seconde en moyenne sur 8 secondes, au lieu d\'un seul point).',
          'Les jets de butin comparent les objets au niveau d\'objet de Classic (le même que celui de l\'infobulle), pondéré par l\'adéquation à la classe et au rôle : l\'amélioration automatique et les « Amélioration » de l\'infobulle suivent ce niveau.',
          'Les inconnus et les membres de la guilde ne font plus Besoin que sur une amélioration réelle de ce qu\'ils portent : fini les Besoins sur des pièces qui ne leur servent à rien. Un cupide fait encore Besoin sur ce qu\'il peut porter, d\'autant moins souvent qu\'il joue bien (sa maîtrise).',
          'Au raid en DKP, un membre de la guilde qui a besoin d\'un objet passe avant un inconnu, même sans point de DKP.',
          '« Déconnexion » te ramène à la sélection du personnage sans recharger la page : le jeu s’arrête proprement, ta partie est sauvegardée, et tu peux entrer de nouveau tout de suite.',
          'Au niveau supérieur, la bannière « Tu as atteint le niveau N » annonce les nouveaux sorts que le maître de ta classe t’enseigne désormais : l’icône du sort, son rang, la mention « nouveau », et l’infobulle du sort au survol (la bannière attend tant que tu la survoles).',
          'Les sorts qui durent laissent une marque sur le corps tant qu’ils agissent : poisons, Corruption, soins sur la durée (Renew, Rejuvenation…), Hunter’s Mark, malédictions, étourdissements… de leur lancement jusqu’à leur fin, sur celui qui les porte.',
          'La météo (braises, brume, poussières, neige) couvre maintenant toute la largeur de l’écran, en 16:9 comme en 21:9, et suit le rythme du jeu : deux fois plus vive à ×2, figée quand le jeu est arrêté.',
          'Le monde est habité : d’autres joueurs tuent aussi les rares. Il arrive qu’un rare soit tombé avant ton arrivée, et il ne revient qu’après son temps de réapparition.',
          'En ton absence, la part du temps passée en donjons aléatoires suit désormais ton habitude en ligne (un quart tant que tu n’as pas d’historique). L’option « Donjons en mon absence » reste, et jamais de raid.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Les filons et les plantes sont rangés dans la zone que Classic leur donne : Hillsbrad Foothills et Alterac Mountains retrouvent leurs veines ; Un\'Goro Crater, les Plaguelands, Burning Steppes et Swamp of Sorrows n\'ont plus de veines fantômes.',
          'Les monstres égarés loin du niveau d\'une zone (un dragonkin de niveau 60 dans les Wetlands, un chien de niveau 7 dans les Western Plaguelands) n\'y apparaissent plus.',
          'Faire Besoin sur une pièce qui comble un emplacement vide n\'est plus puni comme un Besoin sur un objet inutilisable : jouer honnêtement ne fait plus baisser la réputation auprès du lanceur de groupes.',
          'Les fenêtres (personnage, guilde, Aventure, ville…) ne se redessinent plus quand rien n\'a changé : un clic ne tombe plus entre deux redessins.',
          'Après un vol, le titre de la zone n’est plus coupé par la fenêtre de la ville : il s’affiche quand le groupe marche vers la zone.',
        ],
      },
    ],
  },
  {
    version: '0.128.0',
    date: '2026-11-13',
    title: 'En coulisses : les décisions tranchées sont notées',
    sections: [],
  },
  {
    version: '0.127.0',
    date: '2026-11-13',
    title: 'En coulisses : les notes de conception sont dans le dépôt',
    sections: [],
  },
  {
    version: '0.126.0',
    date: '2026-11-12',
    title: 'La carte du monde répond au premier clic',
    sections: [
      {
        head: 'Corrections',
        items: [
          'Sur la carte du monde, les options et les boutons répondent au premier clic, même quand le jeu tourne vite.',
        ],
      },
    ],
  },
  {
    version: '0.125.0',
    date: '2026-11-12',
    title: 'En coulisses : la conception rejoint le dépôt',
    sections: [],
  },
  {
    version: '0.124.0',
    date: '2026-11-12',
    title: 'En coulisses : des vérifications plus courtes',
    sections: [],
  },
  {
    version: '0.123.0',
    date: '2026-11-12',
    title: 'En coulisses : le code se range',
    sections: [],
  },
  {
    version: '0.122.0',
    date: '2026-11-12',
    title: 'Les effets qui se cumulent, comme dans Classic',
    sections: [
      {
        head: 'Changements',
        items: [
          'Les effets se cumulent selon les règles de Classic : deux guerriers montent le même Fracasser armure jusqu’à 5 charges, les dégâts sur la durée de deux lanceurs (deux Corruption, deux Pourfendre) tournent chacun de leur côté, la Malédiction d’agonie garde une pile par démoniste.',
          'Les effets semblables ne s’additionnent pas : Fracasser armure et Exposer l’armure s’excluent, le plus fort reste ; un démoniste n’a qu’une malédiction sur une cible, un chasseur qu’une piqûre, un mage qu’une armure.',
          'Le guerrier relance Fracasser armure jusqu’à ses 5 charges : il fait plus de dégâts, et Molten Core est un peu plus facile.',
        ],
      },
    ],
  },
  {
    version: '0.121.0',
    date: '2026-11-12',
    title: 'Les vrais objectifs des quêtes, et l’XP de WoW',
    sections: [
      {
        head: 'Changements',
        items: [
          'Chaque quête demande ce qu’elle demande dans Classic : les monstres à tuer et leur nombre, les objets à ramasser sur leurs vrais porteurs, les caisses et les plantes à fouiller, les lieux à explorer, les personnes à escorter ou à qui porter un objet. Plus d’objectif tiré au hasard.',
          'Une quête se rend à son vrai destinataire : il vient à ta rencontre sur la route, et la fenêtre de fin le nomme (« Rendre à : … »).',
          'Les objets de quête vont dans ton sac. Sans place, tu ne peux pas prendre la quête : elle attend une prochaine fois. Le bouton « Sac » de la fenêtre de quête te laisse détruire un objet pour faire de la place.',
          'L’XP est celle de WoW, sans bonus : les monstres et les quêtes donnent l’XP de Classic, un élite deux fois plus (deux fois et demie en donjon), et en donjon chacun gagne l’XP des monstres que le groupe a vraiment tués, partagée comme dans Classic. La montée jusqu’au 60 est bien plus longue, proche du temps de jeu de Classic.',
          'Les monstres lâchent l’argent de Classic, sans supplément. Au niveau 60, une quête rapporte de l’or au lieu de l’XP.',
          'Ta pierre de foyer se recharge en une heure. Si elle n’est pas prête à la fin d’une sortie, ton groupe rentre à pied, plus vite sur une monture. L’éloignement ne rapporte plus d’XP en plus.',
          'Le suivi des quêtes montre chaque objectif avec son compte, l’étape d’une chaîne et l’attente de ta pierre de foyer. Le journal range les quêtes terminées dans leur propre section, grisée.',
          'Une quête trop forte pour toi seul (ses monstres sont tous trop puissants) attend que tu puisses la faire. Une quête abandonnée revient quand tu as pris un niveau.',
        ],
      },
      {
        head: 'Corrections',
        items: [
          'Dans la fenêtre de guilde, le bloc « Avec toi » d’un membre se voit en entier, sans faire défiler.',
        ],
      },
    ],
  },
  {
    version: '0.120.0',
    date: '2026-11-11',
    title: 'Les quêtes de ton camp, et leurs chaînes',
    sections: [
      {
        head: 'Changements',
        items: [
          'Tu ne fais plus que les quêtes de ton camp, comme dans Classic : un héros de la Horde ne trouve plus de quêtes à Elwynn Forest, ni celles de l’Alliance dans The Barrens. Certaines quêtes ne s’offrent qu’à une race.',
          'Les chaînes de quêtes sont entières : leurs parties s’ouvrent l’une après l’autre, dans l’ordre, jusqu’à leurs meilleures récompenses (toutes les parties de « The Legend of Stalvan » à Duskwood, par exemple). Une partie peut attendre une quête faite dans une autre zone.',
          'Quand plus aucune quête de ta zone ne t’attend, le voyage automatique t’emmène dans une zone de ton niveau qui en a, jamais en territoire ennemi.',
          'Le compte des quêtes d’une zone (le suivi, le journal, la carte du monde, les hauts faits de quêtes) ne compte que celles de ton camp.',
          'Les quêtes de JcJ en monde ouvert (les tours des Eastern Plaguelands, la silithyste de Silithus, l’arène de Stranglethorn Vale) sont retirées, comme les champs de bataille.',
        ],
      },
      {
        head: 'À savoir',
        items: [
          'Tes quêtes déjà faites repartent de zéro avec cette version ; ton niveau, ton or et ton équipement restent.',
        ],
      },
    ],
  },
  {
    version: '0.119.0',
    date: '2026-11-10',
    title: 'Le jeu en grand écran et la barre du bas de WoW',
    sections: [
      {
        head: 'Nouveautés',
        items: [
          'Le jeu remplit ta fenêtre : un écran large, du 16:9 au 21:9 selon sa forme, sans cadre ni texte autour. Sur une fenêtre plus large, tu vois plus de route de chaque côté du combat.',
          'La barre du bas de WoW : la barre d’action, le micro-menu (Personnage, Livre de sorts, Hauts faits, Quêtes, Guilde, Recherche de groupe, Carte du monde, Menu du jeu, Aide), puis tes quatre sacs à côté du sac à dos.',
          'Le bouton « Aide » ouvre l’aide du jeu, qui se trouvait sous l’écran.',
          'Chacun de tes métiers d’artisanat a son bouton rond sur la minicarte : un clic ouvre Fabrication sur ce métier.',
          'Range tes sacs : fais glisser un objet vers une autre case. Il y reste, deux objets échangent leur place, et une pile se complète avec la même.',
          'Fais glisser une pièce d’équipement de ton sac vers ta fiche de personnage pour la porter, et de ta fiche vers ton sac pour la retirer.',
        ],
      },
      {
        head: 'Changements',
        items: [
          'Les combats ont plus de place, au milieu de l’écran : ton groupe se tient un peu plus loin des monstres, sous un ciel plus haut.',
          'Les monstres et les donneurs de quête t’attendent sur la route au lieu d’arriver en courant.',
          'La fenêtre du sac n’a plus sa rangée de sacs : ils sont sur la barre du bas, juste en dessous.',
          'Talents est sur la barre, grisé : le jeu n’a pas de fenêtre de talents, ta spécialisation se choisit chez l’entraîneur de classe.',
        ],
      },
    ],
  },
  {
    version: '0.118.0',
    date: '2026-11-10',
    title: 'Chaque version a son étiquette git ; un déploiement promeut une version',
    sections: [],
  },
  {
    version: '0.117.0',
    date: '2026-11-10',
    title: 'Le mannequin d’entraînement, les donjons en ton absence et les harmonisations des raids',
    sections: [
      {
        head: 'Nouveautés',
        items: [
          'Un mannequin d’entraînement en ville (onglet « Mannequin ») : lance le combat, arrête-le quand tu veux, et lis tes dégâts sur le même compteur qu’en donjon, sort par sort. À ton niveau ou en boss (+3, élite). Réinitialise pour comparer tes essais : équipement, spécialisation, barre de sorts.',
          'Donjons en ton absence : un quart du temps rattrapé se passe en donjons aléatoires, de vraies instances jouées avec tes règles de jets. Activé par défaut (« Donjons en mon absence », dans les Règles de la fenêtre Aventure). Jamais de raid.',
          'Le résumé de ton absence finit par « À faire maintenant » : ce qui t’attend en ville (monture, sorts à apprendre, rang de guilde, sac, pièce de set, raid…), avec un bouton pour y aller.',
          'Harmonisations : Molten Core, Onyxia’s Lair et Blackwing Lair demandent leur quête d’accès, comme dans Classic. La carte du raid montre les boss qu’il te reste à tuer.',
          'Le numéro de version sur l’écran de connexion et dans le Menu du jeu, et cette fenêtre « Nouveautés » à chaque nouvelle version.',
        ],
      },
      {
        head: 'Changements',
        items: ['Un membre de guilde ou un ami hors ligne ne peut plus t’accompagner : le bouton « Emmener » dit pourquoi.'],
      },
    ],
  },
];

/** The game's version: the top entry's. */
export const GAME_VERSION: string = CHANGELOG[0].version;

/** Does the version have lines a player reads? */
export const hasNotes = (r: Release): boolean => r.sections.some((s) => s.items.length > 0);

/** At most this many versions in the dialog: a player away for long reads the latest ones. */
export const NOTES_MAX = 10;

/**
 * The notes to show a returning player: the versions after `seen` up to `current` that have lines, newest first, at most
 * NOTES_MAX. `seen` missing (a roster from before the notes) or not a version: the latest version with lines up to `current`,
 * alone. Nothing once `current`'s were read. `seen` and `current` may be a legacy number (117 is 0.117.0).
 */
export function unseenReleases(seen: string | number | undefined, current: string | number, list: readonly Release[] = CHANGELOG): Release[] {
  const upTo = list.filter((r) => compareVersions(r.version, current) <= 0 && hasNotes(r));
  if (seen === undefined || parseVersion(seen) === null) return upTo.slice(0, 1);
  return upTo.filter((r) => compareVersions(r.version, seen) > 0).slice(0, NOTES_MAX);
}

/** The versions a promotion ships: after `since` (the previous promotion's; none: the promoted one alone) up to `version`, newest first. */
export function shippedReleases(version: string | number, since: string | number | null, list: readonly Release[] = CHANGELOG): Release[] {
  return list.filter((r) => compareVersions(r.version, version) <= 0 && (since === null ? compareVersions(r.version, version) === 0 : compareVersions(r.version, since) > 0));
}

/**
 * A promotion's GitHub Release body (Markdown): each version shipped with its title, its day and its lines (a version players
 * can't see says so), and the link to its tag.
 */
export function releaseMarkdown(releases: readonly Release[], repo: string): string {
  const out: string[] = [];
  for (const r of releases) {
    if (out.length) out.push('');
    out.push(`## [v${r.version}](https://github.com/${repo}/tree/${tagOf(r.version)}) · ${r.title}`, '', `_${r.date}_`);
    if (!hasNotes(r)) out.push('', '_Rien de visible pour les joueurs._');
    for (const s of r.sections) if (s.items.length) out.push('', `### ${s.head}`, ...s.items.map((i) => `- ${i}`));
  }
  return out.join('\n') + '\n';
}
