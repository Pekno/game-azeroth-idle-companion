import { percent, tr } from '../../i18n/index.ts';
import type { ROAD_TIPS } from '../../save/sanitize/tips.ts';
import { CONFIG } from '../../sim/config.ts';
import { bagFull } from '../../sim/player.ts';
import { durationText } from '../../sim/text.ts';
import type { Target } from '../tour.ts';
import { renderTracker } from '../hud.ts';
import { renderWin } from '../windows.ts';
import { TRACKER_LEVEL, showTrackerFoot } from '../unlocks.ts';
import { all, onWin, shown, type Lesson } from './kit.ts';

/* « La route » : the fight, the quests, the outing and what the HUD says of them. */

/** The spells on the action bar, left to right. */
const SPELLS = '#abar .slot.rot[data-spell]';
const spell = (n: number): Target => () => all(SPELLS)[n] ?? null;

/** The first element a selector matches (a getter for a lit control or a hand's target). */
const first = (sel: string): Target => () => document.querySelector(sel);

/** A line of the tracker whose words match. */
const trackerLine = (words: string | RegExp): (() => Element | null) => () => all('#tracker .ob, #tracker .ti').find((e) => (typeof words === 'string' ? e.textContent?.includes(words) : words.test(e.textContent ?? ''))) ?? null;

/** A section of the Aventure window, by the start of its title. */
const advSection = (title: string): (() => Element | null) => () => all('#wAdv .advs').find((s) => s.querySelector('.advh')?.textContent?.startsWith(title)) ?? null;

/** The kills before the loot's and the outing bar's lessons: the fight's own comes before the first, then one short lesson at a time. */
const LOOT_KILLS = 2;
const OUTING_KILLS = 5;

/** A percentage of a share (a tenth is « 10 % »). */
const pct = (share: number): string => `${Math.round(share * 100)}${percent()}`;

export const ROAD: Record<(typeof ROAD_TIPS)[number], Lesson> = {
  combat: {
    title: tr('Le combat'),
    about: tr('Ton héros se bat tout seul, sans clic : il lance les sorts de sa barre d’action de gauche à droite, le premier qu’il peut lancer. Entre deux combats, il marche.'),
    // As the first monster is engaged, before a blow (the owner, 2026-12-21: a new player would click the spells to fight, and
    // a click picks a slot up); after the first kill at the latest, for a pointer that never rested during the fight.
    on: (app) => !!app.game.zone.fight || (app.game.player.stats.kills ?? 0) >= 1,
    tour: () => ({
      steps: [
        {
          lit: ['#abar'],
          text: tr('Ton héros se bat *tout seul* : tu n’as aucun sort à cliquer. Il lance ceux de sa barre d’action de gauche à droite, le premier qu’il peut lancer.'),
          demo: { point: [spell(0), spell(1)] },
        },
        {
          lit: ['#trip'],
          text: tr('Entre deux combats, il *marche* jusqu’au lieu suivant de sa route. Rien à faire : regarde-le jouer, la barre du bas montre où il en est.'),
          when: () => shown('#trip'),
        },
      ],
    }),
  },
  loot: {
    title: tr('Le butin'),
    about: tr('Après un combat, la fenêtre de butin montre ce que le monstre laisse : clique une ligne ou « Tout ramasser ». Sans clic, la règle « Ramassage » d’Aventure décide.'),
    // The first fight is watched whole, from its lesson to the loot the rule picks up: this one comes with the next window.
    on: (app) => shown('#lootw') && (app.game.player.stats.kills ?? 0) >= LOOT_KILLS,
    knownBy: ['loot', 'lootAll'],
    tour: () => ({
      steps: [
        {
          lit: ['#lootw'],
          text: tr('Après un combat, la fenêtre de *butin* montre l’argent et les objets laissés par le monstre. Un clic sur une ligne la ramasse.'),
          demo: { point: [first('#lootw [data-lr]')] },
          when: () => shown('#lootw'),
        },
        {
          lit: [first('#lootw [data-lootall]')],
          text: tr('« *Tout ramasser* » prend tout d’un clic. La barre du bas est le temps qu’il reste : pose le pointeur sur la fenêtre et le jeu attend.'),
          demo: { point: [first('#lootw [data-lootall]')] },
          when: () => shown('#lootw'),
        },
        {
          lit: [first('#lootw [data-lootx]')],
          text: tr('La croix cache la fenêtre : un *clic droit* sur le monstre ou le coffre qui scintille la rouvre. Sans clic, la règle *Ramassage* d’Aventure (A) décide : au départ, ton héros prend tout.'),
          demo: { point: [first('#lootw [data-lootx]')] },
          when: () => shown('#lootw'),
        },
        // (Replayed away from a loot window: the same words, nothing to light.)
        {
          text: tr('La croix cache la fenêtre : un *clic droit* sur le monstre ou le coffre qui scintille la rouvre. Sans clic, la règle *Ramassage* d’Aventure (A) décide : au départ, ton héros prend tout.'),
          when: () => !shown('#lootw'),
        },
      ],
    }),
  },
  quests: {
    title: tr('Les quêtes'),
    about: tr('Les donneurs de quête se trouvent sur la route : la barre de leur fenêtre accepte ou termine la quête toute seule, un clic va plus vite.'),
    on: () => shown('#wGiver'),
    knownBy: ['acceptQuest', 'completeQuest', 'skipQuest'],
    tour: () => ({
      steps: [
        {
          lit: ['#wGiver'],
          text: tr('Un *donneur de quête* propose une quête à ton héros : sa fenêtre dit ce qu’elle demande et ce qu’elle rapporte.'),
          when: () => shown('#wGiver'),
        },
        {
          // (The frame's × carries the same `data-gq` as the well's button: the button is the `.qpb`.)
          lit: [first('#wGiver .gvbar'), first('#wGiver .qpb')],
          text: tr('Aucun clic n’est obligé : quand la barre dorée est pleine, ton héros *accepte seul*. « Accepter » va plus vite ; « Refuser » écarte la quête.'),
          demo: { point: [first('#wGiver .qpb')] },
          when: () => shown('#wGiver .qpb'),
        },
        {
          lit: ['#tracker'],
          text: tr('Une quête prise s’affiche dans le *suivi*, à droite. Pour la rendre, la même fenêtre revient : « Terminer la quête », ou la barre s’en charge.'),
        },
      ],
    }),
  },
  outing: {
    title: tr('La sortie'),
    about: tr('La barre du bas est la route de ton héros : ses étapes, son but, le temps de marche. Le compte x/y grandit quand il prend une quête ; le brouillard cache la suite.'),
    due: (app) => (app.game.player.stats.kills ?? 0) >= OUTING_KILLS && shown('#trip'),
    tour: () => ({
      steps: [
        {
          lit: ['#trip'],
          text: tr('Cette *barre* est la sortie de ton héros : des étapes sur de vrais lieux de la zone (donneurs, objectifs, coffres…), puis le retour à l’auberge.'),
          when: () => shown('#trip'),
        },
        {
          lit: [first('#trip .tcap .tn')],
          text: tr`Le compte « x/y » : étapes faites sur le total *connu*. Il grandit quand ton héros prend une quête ; seules les ${CONFIG.zone.route.ahead} prochaines étapes se voient, la suite est dans le brouillard.`,
          when: () => shown('#trip .tcap .tn'),
        },
        {
          lit: [first('#trip .tcap')],
          text: tr('Sous la barre, ce qu’il fait. Quand il marche, la distance et le temps restants s’affichent : une *longue marche* est normale, il n’est pas bloqué.'),
          when: () => shown('#trip .tcap'),
        },
        {
          lit: [first('#trip .tgoal'), first('#trip .tgear')],
          text: tr('Le bouton « Quêtes ▾ » change l’*objectif* de la sortie, l’engrenage ouvre Aventure (A). Un ordre de la carte s’affiche « Prochain : … » avec « Annuler ».'),
          demo: { point: [first('#trip .tgoal'), first('#trip .tgear')] },
          when: () => shown('#trip .tgoal'),
        },
      ],
    }),
  },
  'outing.end': {
    title: tr('Le retour en ville'),
    about: tr('Ton héros rentre quand l’objectif est atteint ou plus tôt si le sac est plein, les provisions épuisées ou l’équipement usé. Le chat et le bilan « Retour » disent pourquoi.'),
    due: (app) => (app.game.player.stats.outings ?? 0) >= 2,
    tour: () => ({
      steps: [
        {
          lit: ['#trip'],
          text: tr('Ton héros *rentre* quand l’objectif est atteint ou qu’il n’y a plus rien à faire au journal, ou plus tôt si le sac est plein, les provisions épuisées ou l’équipement usé.'),
          when: () => shown('#trip'),
        },
        {
          lit: ['#chatbox'],
          text: tr('Le chat dit pourquoi : « *Sac plein* », « Plus de provisions », « Équipement abîmé ». Il rentre par la pierre de foyer, ou à pied si elle se recharge encore.'),
          when: () => shown('#chatbox'),
        },
        {
          text: tr('Au retour, le bilan « Retour à … » donne la *raison* de la fin (« Fin : sacs pleins »…), le temps, l’XP, l’or et le butin, même pour une sortie très courte.'),
        },
        {
          text: tr('La nuit, il vend, répare et refait ses provisions seul, puis repart avec le même objectif : « Repartir », chez l’aubergiste, te laisse le changer.'),
        },
      ],
    }),
  },
  tracker: {
    title: tr('Le suivi'),
    about: tr('Le suivi, à droite, liste tes quêtes en cours et ce que ton héros porte : éloignement, provisions, pierre de foyer et gain d’XP par minute.'),
    // It brings the tracker's foot with it (ui/unlocks.ts): the lines appear with what explains them, never before.
    due: (app) => app.game.player.level >= TRACKER_LEVEL && shown('#tracker .tkq'),
    tour: (app) => ({
      steps: [
        {
          before: () => {
            showTrackerFoot();
            renderTracker(app);
          },
          lit: [() => document.querySelector('#tracker .tkq') ?? document.querySelector('#tracker')],
          text: tr('Le *suivi* liste tes quêtes en cours : son niveau entre crochets, puis chaque objectif et son compte. En doré ce qui reste, en vert ce qui est fait.'),
        },
        {
          lit: [trackerLine(/ · \d+\/\d+ /)],
          text: tr('Sous les quêtes, la zone dit combien de ses *quêtes* sont faites. « En attente » compte celles mises de côté (sac plein, or, monstres trop forts) : le journal (L) les range.'),
          when: () => !!trackerLine(/ · \d+\/\d+ /)(),
        },
        {
          lit: [trackerLine(tr`Éloignement : ${''}`)],
          text: tr('« *Éloignement* » est l’étape où ton héros en est depuis l’auberge : plus il va loin, plus le retour est long. « Pierre de foyer » dit quand elle sera rechargée.'),
          when: () => !!trackerLine(tr`Éloignement : ${''}`)(),
        },
        {
          lit: ['#tracker .tkit'],
          text: tr('« *Provisions* » : ce qu’il porte, dans l’ordre nourriture, boisson (lanceurs de sorts), potion de soins, potion de mana. Un chiffre rouge : plus aucune, il rentre.'),
          when: () => shown('#tracker .tkit'),
        },
        {
          lit: [trackerLine(tr('niv/min'))],
          text: tr('Dernière ligne : ton gain d’expérience sur la dernière minute, en part de niveau (« % *niv/min* »), puis « solo » ou la taille du groupe. Il sert à comparer les zones.'),
          when: () => !!trackerLine(tr('niv/min'))(),
        },
      ],
    }),
  },
  wGoal: {
    title: tr('Objectif de la sortie'),
    about: tr('Choisis ce que ton héros vise pendant sa sortie : ses quêtes, un camp à chasser, des ressources à récolter ou un rare à traquer, et ce qui le ramène en ville.'),
    on: onWin('wGoal'),
    knownBy: ['setOutingGoal'],
    tour: (_app, stage) => ({
      steps: [
        {
          before: () => stage.open('wGoal'),
          lit: [first('#wGoal [data-grow="quests"]')],
          text: tr('Choisis l’*objectif* de la sortie. « Quêtes » est le choix de départ : ton héros fait son journal, avec une estimation du temps qu’il y met.'),
          demo: { point: [first('#wGoal [data-gpick="quests"]')] },
        },
        {
          lit: [first('#wGoal [data-grow="hunt"]')],
          text: tr('Avec « *Chasser* », il tue des monstres au meilleur camp (« le meilleur ») ou à celui que tu choisis, avec le gain d’XP par heure estimé (« ≈ XP/h »).'),
          demo: { point: [first('#wGoal [data-gpick="hunt"]')] },
        },
        {
          lit: [first('#wGoal [data-grow="gather"]'), first('#wGoal [data-grow="track"]')],
          text: tr('« *Récolter* » : minerais ou plantes de tes métiers, en quantité choisie. « Traquer » : un rare vu dans la zone. Une ligne grisée dit pourquoi elle est fermée.'),
        },
        {
          lit: ['#wGoal .gwhen'],
          text: tr('Sous « Rentrer quand », coche ce qui ramène le groupe en ville : *sacs pleins*, provisions épuisées, équipement usé. Ces cases agissent tout de suite.'),
        },
        {
          lit: [first('#wGoal [data-gok]')],
          text: tr('Valide avec « D’accord » (« Partir » depuis la ville). Pendant une sortie, le changement joue à la *prochaine étape* : l’étape en cours se finit d’abord.'),
        },
      ],
    }),
  },
  wQuest: {
    title: tr('Journal de quêtes (L)'),
    about: tr('Le journal range tes quêtes par zone, avec leur état : en cours, à rendre, en attente. Il sert à lire une quête, l’abandonner ou appeler un groupe.'),
    on: onWin('wQuest'),
    tour: (_app, stage) => ({
      steps: [
        {
          before: () => stage.open('wQuest'),
          lit: [first('#wQuest .qlist')],
          text: tr`Le *journal de quêtes* range tes quêtes par zone, au plus ${CONFIG.zone.quest.logMax} en tout. Clique une ligne pour lire son détail à droite.`,
          demo: { point: [first('#wQuest .qr')] },
        },
        {
          lit: [first('#wQuest .qr')],
          text: tr('À droite du nom : « En cours » (celle qu’il fait), « À rendre » (objectif atteint), « Groupe » (trop dure seul), ou son étape dans une *chaîne*.'),
          when: () => shown('#wQuest .qr'),
        },
        {
          lit: [() => document.querySelector('#wQuest .qwaithead') ?? document.querySelector('#wQuest .qlist')],
          text: tr('Une quête qu’il ne peut pas prendre (sac plein, or, monstres trop forts) est mise dans « *En attente* », en bas de la liste, avec sa raison. Le suivi la compte aussi.'),
        },
        {
          lit: [first('#wQuest .qpb')],
          text: tr('« *Abandonner* » retire la quête et ne te la reproposera plus ; « Reprendre », dans « Passées », la remet. « Chercher un groupe » appelle ta guilde, puis tes contacts.'),
          when: () => shown('#wQuest .qpb'),
        },
      ],
    }),
  },
  moment: {
    title: tr('Sur la route'),
    about: tr('Parfois la route propose un choix chronométré : un rare, une plante, une bande ou des joueurs près du chemin. Sans réponse, ton héros prend le choix prudent.'),
    on: () => shown('#roadMoment'),
    knownBy: ['roadChoice'],
    tour: () => ({
      live: '#roadMoment',
      steps: [
        {
          lit: ['#roadMoment'],
          text: tr('Un *moment de route* : un rare, une plante ou une bande est près du chemin. Chaque option dit le détour ajouté, le risque (▮) et ce qu’elle rapporte.'),
          when: () => shown('#roadMoment'),
        },
        {
          lit: [first('#roadMoment button.default')],
          text: tr('Le choix *prudent* est à droite : il est pris seul quand la barre se vide, ou avec ✕ ou Échap. Pose le pointeur sur la fenêtre : le jeu attend.'),
          when: () => shown('#roadMoment button.default'),
        },
        {
          text: tr('Ces moments sont *rares* et jamais obligés : choisir l’autre option fait jouer la rencontre pour sa récompense, au prix du temps et du risque.'),
        },
      ],
    }),
  },
  wAdv: {
    title: tr('Aventure (A)'),
    about: tr('Aventure rassemble les règles que ton héros suit seul : quand il rentre, ce qu’il garde en provisions, comment il prend le butin. Son onglet « Butin » garde l’historique.'),
    on: onWin('wAdv'),
    knownBy: ['setLootPolicy', 'setRollPolicy', 'setInvitePolicy', 'setHearthWhenFull', 'setHearthWhenOut'],
    tour: (app, stage) => ({
      steps: [
        {
          before: () => stage.open('wAdv'),
          lit: ['#wAdv'],
          text: tr('Aventure (A) rassemble les *règles* que ton héros suit seul. Les réglages de départ suffisent pour jouer : tu n’y touches que pour changer une habitude.'),
        },
        {
          lit: [advSection(tr('La route'))],
          text: tr`Dans « La route », ce qui le fait rentrer : sac plein, plus de provisions, équipement usé. La *pierre de foyer* l’y ramène ; rechargée en ${durationText(app.game.content.hearthstone.cooldownMs)}, sinon il marche.`,
          demo: { point: [first('#wAdv [data-act="hearthFull"]')] },
          when: () => !!advSection(tr('La route'))(),
        },
        {
          lit: [advSection(tr('Les repas')), advSection(tr('La nuit en ville'))],
          text: tr('Chaque nuit à l’auberge, il refait ses *provisions* (combien il en garde se règle ici), répare son équipement et apprend ses sorts.'),
          when: () => !!advSection(tr('Les repas'))(),
        },
        {
          lit: [advSection(tr('Le butin'))],
          text: tr('Dans « Le butin » : les jets de groupe (Besoin, Cupidité) peuvent être automatiques, et « *Ramassage* » dit ce qu’il prend quand la fenêtre de butin se ferme.'),
          when: () => !!advSection(tr('Le butin'))(),
        },
        {
          before: () => {
            const was = app.ui.advTab;
            stage.change(
              () => {
                app.ui.advTab = 'loot';
                renderWin(app, 'wAdv');
              },
              () => {
                app.ui.advTab = was;
                if (app.ui.win === 'wAdv') renderWin(app, 'wAdv');
              },
            );
          },
          lit: ['#wAdv [data-advtab="loot"]', '#wAdv .lh'],
          text: tr('L’onglet « *Butin* » garde les derniers objets gagnés, sortie par sortie ou donjon par donjon, avec celui qui les a pris.'),
        },
      ],
    }),
  },
  death: {
    title: tr('La mort'),
    about: tr('Quand ton héros tombe, tu peux libérer son esprit ou attendre : il court en fantôme jusqu’à son corps. La mort use son équipement, que la forge répare.'),
    on: () => shown('#releasePop'),
    knownBy: ['releaseSpirit'],
    tour: () => ({
      steps: [
        {
          lit: ['#releasePop'],
          text: tr('Ton héros est *mort*. Il reste un instant étendu, puis tu peux le libérer : il repart en fantôme. Sans clic, la libération se fait seule à la fin du compte à rebours.'),
          demo: { point: [first('#releasePop #relGo')] },
          when: () => shown('#releasePop'),
        },
        {
          lit: [first('#releasePop #relRecap')],
          text: tr('« *Récapitulatif* » liste les derniers coups reçus : qui, quel sort, combien. Utile pour voir ce qui l’a tué.'),
          when: () => shown('#releasePop #relRecap'),
        },
        {
          lit: ['#trip'],
          text: tr('Libéré, son fantôme court de l’auberge jusqu’à son *corps* et reprend la route. Si un soigneur du groupe gagne le combat, il relève les morts sur place.'),
          when: () => shown('#trip'),
        },
        {
          text: tr`Une mort *use* l’équipement de ${pct(CONFIG.wear.death)}, sans perte d’XP. La forge de la ville le répare chaque nuit, contre de l’or, tant que « Réparer automatiquement » est coché.`,
        },
      ],
    }),
  },
  bagFull: {
    title: tr('Le sac plein'),
    about: tr('Un sac plein ne prend plus de butin. Vends chez l’aubergiste, laisse le groupe rentrer seul ou porte un sac plus grand.'),
    due: (app) => bagFull(app.game),
    tour: (_app, stage) => ({
      steps: [
        {
          lit: ['#bagbar'],
          text: tr('Ton *sac* est plein : le butin ne tient plus. Un objet ramassé alors reste sur place, et le groupe peut rentrer pour vendre.'),
          when: () => shown('#bagbar'),
        },
        {
          text: tr('Pour vendre, en ville, pendant que la fenêtre de l’aubergiste est ouverte : *clic droit* sur un objet du sac. Il rachète aussi le bric-à-brac chaque nuit.'),
        },
        {
          before: () => stage.open('wAdv'),
          lit: [first('#wAdv [data-act="hearthFull"]')],
          text: tr('Dans Aventure (A), « *Rentrer quand le sac est plein* » (coché au départ) ramène le groupe à l’auberge dès qu’il a de quoi vendre, avant de laisser du butin.'),
          demo: { point: [first('#wAdv [data-act="hearthFull"]')] },
        },
        {
          text: tr('Pour porter plus, achète un *sac* plus grand aux « Fournitures » de la ville : chaque sac ajoute ses cases à ton sac à dos.'),
        },
      ],
    }),
  },
  cap: {
    title: tr('Le niveau maximum'),
    about: tr('Au niveau maximum, l’XP s’arrête mais le jeu continue : la Tenue de donjon, les factions des zones, les rares et le raid de la semaine.'),
    due: (app) => app.game.player.level >= CONFIG.levels.max,
    tour: () => ({
      steps: [
        { text: tr`Tu es au niveau ${CONFIG.levels.max}, le *maximum* : l’XP s’arrête, mais le jeu continue.` },
        {
          lit: ['#tracker'],
          text: tr('Chaque zone a sa *faction* : le suivi montre ta réputation avec elle. Les rares de chaque zone se collectionnent aussi.'),
          when: () => shown('#tracker'),
        },
        { text: tr('En donjon, tu complètes ta *Tenue de donjon* ; avec ta guilde (O), tu peux tenter le raid de la semaine.') },
      ],
    }),
  },
};
