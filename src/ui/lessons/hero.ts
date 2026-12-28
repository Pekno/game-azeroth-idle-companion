import { tr } from '../../i18n/index.ts';
import type { HERO_TIPS } from '../../save/sanitize/tips.ts';
import { talentStart } from '../../save/sanitize/tips.ts';
import { CONFIG } from '../../sim/config.ts';
import { poisonsDef } from '../../sim/poisons.ts';
import { postureDef, postureOptions } from '../../sim/posture.ts';
import { totemsDef } from '../../sim/totems.ts';
import type { Target } from '../tour.ts';
import { hasStanceBar, stanceButtons } from '../posture-model.ts';
import type { App } from '../types.ts';
import { renderWin } from '../windows.ts';
import { all, lockedWin, onWin, type Lesson, type Stage } from './kit.ts';

/* « Le héros » : the spells, the stances, the character, the bag, the talents, the achievements and the pet. */

/** The nth match of a selector (negative: from the end), looked up when the hand needs it. */
const nth = (sel: string, n: number): (() => Element | null) => () => all(sel).at(n) ?? null;

/** The spells on the action bar, left to right. */
const SPELLS = '#abar .slot.rot[data-spell]';
const spell = (n: number): Target => nth(SPELLS, n);
const BOOK = '#micro .mbtn[data-w="wSpell"]';
/** A spell of the book that goes on the bar. */
const bookSpell: Target = nth('#wSpell .bcell.rotation[data-pick]', 0);
/** An empty well of the bar, else its last spell (a full bar has no free well). */
const freeSlot: Target = () => document.querySelector('#abar .slot.rot.empty[data-slot]') ?? all(SPELLS).at(-1) ?? null;

/** The class has a posture it can pick (a stance, an aspect, an armor…), and whether the stance bar carries it. */
const hasPosture = (app: App): boolean => postureOptions(app.game).some((o) => o.kind === 'line');
const postureOnBar = (app: App): boolean => hasPosture(app) && postureDef(app.game.content, app.game.player.cls)?.bar === true;
const postureInBook = (app: App): boolean => hasPosture(app) && postureDef(app.game.content, app.game.player.cls)?.bar !== true;

/** Opens the spellbook on its « Général » tab, first page, and puts the tab back at the lesson's end. */
function openBook(app: App, stage: Stage): void {
  stage.open('wSpell');
  const tab = app.ui.bookTab;
  const page = app.ui.bookPage;
  if (tab === 'general' && page === 0) return;
  stage.change(
    () => {
      app.ui.bookTab = 'general';
      app.ui.bookPage = 0;
      renderWin(app, 'wSpell');
    },
    () => {
      app.ui.bookTab = tab;
      app.ui.bookPage = page;
      if (app.ui.win === 'wSpell') renderWin(app, 'wSpell');
    },
  );
}

/** The bag's cells of the road (the stone, then the food, the drink, the potions). */
const road = (n: number): Target => nth('#wBag .rcell', n);
/** An item of the bag, else its first cell (an empty bag still has somewhere to point). */
const bagItem: Target = () => document.querySelector('#wBag .bslot[data-bi]:not([data-bi="-1"])') ?? nth('#wBag .bslot[data-bi]', 0)();
/** Where the dragged item lands: an empty cell, else the last one. */
const bagFree: Target = () => document.querySelector('#wBag .bslot[data-bi="-1"]') ?? nth('#wBag .bslot[data-bi]', -1)();

/** A talent that takes a point now, else the first one. */
const talent: Target = () => document.querySelector('#wTalent .tnode.go') ?? nth('#wTalent .tnode', 0)();

/** A slot of the paper doll that is worn out, else the first one. */
const wornSlot: Target = () => document.querySelector('#wChar .dslot.worn') ?? nth('#wChar .dslot', 0)();

/** The seconds a taming channel lasts. */
const TAME_S = CONFIG.pet.tame.ms / 1000;

export const HERO: Record<(typeof HERO_TIPS)[number], Lesson> = {
  spellOrder: {
    title: tr('L’ordre des sorts'),
    about: tr('Ton héros lance le premier sort possible de sa barre, de gauche à droite, quand la condition du sort est là. Fais glisser un sort sur un autre pour échanger leurs places.'),
    // The order starts to matter with a second spell on the bar.
    due: () => all(SPELLS).length > 1,
    knownBy: ['placeSpell', 'swapSlots'],
    tour: (_app, stage) => ({
      steps: [
        {
          lit: ['#abar'],
          text: tr('Ton héros joue *seul* : en combat, il lance le premier sort possible de la barre, en partant de la gauche. C’est une liste de priorités, pas des touches.'),
          // The hand visits the spells in order, as the hero would.
          demo: { point: [spell(0), spell(1), spell(2)].slice(0, Math.min(3, all(SPELLS).length)) },
        },
        {
          lit: ['#abar'],
          text: tr('Un sort peut rester muet : il attend son moment (un Polymorph, plusieurs ennemis ; un soin, un allié blessé). Survole-le : sa fiche dit *En combat :* quand.'),
          demo: { point: [spell(0), spell(1)].slice(0, Math.min(2, all(SPELLS).length)) },
        },
        {
          lit: ['#abar', BOOK],
          text: tr('Pour changer l’ordre, *fais glisser* un sort sur un autre : ils échangent leurs places. Glisse-le hors de la barre, ou fais un clic droit, pour le retirer.'),
          demo: { drag: spell(-1), to: spell(0) },
          when: () => all(SPELLS).length > 1,
          click: BOOK,
        },
        {
          before: () => stage.open('wSpell'),
          lit: ['#wSpell', '#abar'],
          text: tr('Le *Livre de sorts (K)* garde tous tes sorts : glisses-en un sur une case vide de la barre pour l’y ajouter. Seuls les sorts de combat y vont.'),
          demo: { drag: bookSpell, to: freeSlot },
        },
      ],
    }),
  },
  wSpell: {
    title: tr('Livre de sorts (K)'),
    about: tr('Le Livre de sorts range tous tes sorts. Les sorts de combat se placent sur la barre ; les postures, les totems et les poisons se choisissent dans le livre.'),
    on: onWin('wSpell'),
    tour: (app, stage) => ({
      steps: [
        {
          before: () => openBook(app, stage),
          lit: ['#wSpell .bhead'],
          text: tr('Les onglets classent tes sorts : *Général* d’abord, puis tes arbres de talents, Totems ou Poisons selon ta classe, et les Métiers.'),
          demo: { point: [nth('#wSpell .ftab', 0), nth('#wSpell .ftab', 1)] },
        },
        {
          lit: [bookSpell, '#abar'],
          text: tr('Un sort de combat se *fait glisser* sur la barre d’action : sa place est sa priorité. Il joue à son meilleur rang ; l’entraîneur de la ville t’apprend les suivants.'),
          demo: { drag: bookSpell, to: freeSlot },
        },
        {
          lit: ['#wSpell'],
          text: tr('Les autres sorts jouent *seuls* : « Hors combat » et « Sur la route » quand leur moment vient, « Passif » en permanence. Rien à placer, et rien à glisser.'),
        },
        {
          lit: ['#wSpell .bcell.posture', '#wSpell .bfoot-b'],
          text: tr('Une armure, un aspect ou une posture n’est *pas un sort de barre* : c’est un choix gardé actif. Clique-le, ou prends « Par défaut » / « Aucune » ; « Choisi » marque l’actuel.'),
          demo: { point: ['#wSpell .bcell.posture', '#wSpell .bfoot-b .bact'] },
          when: () => postureInBook(app),
        },
        {
          lit: ['#wSpell .bcell.posture', '#stancebar'],
          text: tr('Une posture, une forme ou une aura ne va *pas sur la barre d’action* : un clic sur son icône la lance, et elle reste active. Sa barre est au-dessus de la barre d’action.'),
          demo: { point: ['#wSpell .bcell.posture', '#stancebar .stb.line'] },
          when: () => postureOnBar(app),
        },
        {
          lit: ['#wSpell .ftab[data-tab="totems"]'],
          text: tr('Les *Totems* se choisissent dans leur onglet, un par élément : ils sont posés au début de chaque combat et ta mana les paie. « Choisi » marque l’actuel.'),
          demo: { point: ['#wSpell .ftab[data-tab="totems"]'] },
          when: () => !!totemsDef(app.game.content, app.game.player.cls),
        },
        {
          lit: ['#wSpell .ftab[data-tab="poisons"]'],
          text: tr('Les *Poisons* se choisissent dans leur onglet, un par arme : un clic lance l’incantation pour de bon, puis le poison reste sur l’arme jusqu’au changement.'),
          demo: { point: ['#wSpell .ftab[data-tab="poisons"]'] },
          when: () => !!poisonsDef(app.game.content, app.game.player.cls),
        },
      ],
    }),
  },
  stance: {
    title: tr('La barre de posture'),
    about: tr('Les guerriers, paladins, voleurs et druides ont une barre de posture au-dessus de la barre d’action : chaque icône est un choix qui reste actif entre les combats.'),
    // A bar with one posture is no choice yet: the lesson comes with the second.
    due: (app) => stanceButtons(app.game).filter((b) => b.kind === 'line').length > 1,
    locked: (app) => (hasStanceBar(app.game) ? null : tr('Pour les guerriers, paladins, voleurs et druides')),
    knownBy: ['setPosture'],
    tour: (app) => ({
      steps: [
        {
          lit: ['#stancebar'],
          text: tr('Cette barre est celle de ta *posture* (une posture, une aura, une forme ou la Furtivité). Chaque icône est un choix qui reste actif d’un combat à l’autre.'),
          demo: { point: [nth('#stancebar .stb.line', 0), nth('#stancebar .stb.line', 1)].slice(0, all('#stancebar .stb.line').length) },
        },
        {
          lit: ['#stancebar .stb.auto'],
          text: stanceButtons(app.game).some((b) => b.kind === 'none')
            ? tr('Le *A* veut dire « Par défaut » : la posture que ta spécialité choisit pour toi. Le *∅* veut dire « Aucune ». Clique une autre icône pour imposer la tienne.')
            : tr('Le *A* veut dire « Par défaut » : la posture que ta spécialité choisit pour toi. Clique une autre icône pour imposer la tienne.'),
          demo: { point: ['#stancebar .stb.auto'] },
        },
        {
          lit: ['#stancebar'],
          text: tr('Choisir est un vrai *sort* : ton héros s’arrête le temps de l’incantation et paie son coût. En plein combat, le choix attend la fin ; son icône pulse en attendant.'),
        },
      ],
    }),
  },
  wChar: {
    title: tr('Personnage (C)'),
    about: tr('Le Personnage montre ce que ton héros porte, ses statistiques et ses chiffres de combat. Les pièces s’usent : le forgeron de la ville les répare.'),
    on: onWin('wChar'),
    tour: (_app, stage) => ({
      steps: [
        {
          before: () => stage.open('wChar'),
          lit: ['#wChar'],
          text: tr('Le *Personnage (C)* montre ce que ton héros porte : un emplacement par pièce. Passe sur une pièce : sa fiche dit ses points et sa durabilité.'),
          demo: { point: [nth('#wChar .dslot', 0), nth('#wChar .dslot', 1)] },
        },
        {
          lit: ['#wChar [data-act="autoEq"]'],
          text: tr('Une meilleure pièce trouvée s’*équipe toute seule* tant que cette case est cochée. Tu peux aussi la glisser du sac sur la poupée, ou l’en retirer vers le sac.'),
          demo: { point: ['#wChar [data-act="autoEq"]'] },
        },
        {
          lit: [wornSlot],
          text: tr('Les pièces *s’usent* en combat et à chaque mort : une pièce rougie est presque usée. Chaque nuit, le forgeron de la ville répare tout, si ton or suffit.'),
          demo: { point: [wornSlot] },
        },
        {
          lit: ['#wChar .cstats'],
          text: tr('Sous la poupée, les *statistiques* de ton héros. À droite de la fenêtre : ses chiffres de combat et ses élixirs. Passe sur un chiffre : il s’explique.'),
          demo: { point: ['#wChar .cstats'] },
        },
        {
          lit: ['#wChar .ptabs'],
          text: tr('L’onglet *Honneur* montre ton rang JcJ et ton honneur de la semaine, *Réputation* tes factions et ta monture ; « Personnage » te ramène à la poupée.'),
          demo: { point: ['#wChar .ptab[data-ctab="honor"]'] },
        },
      ],
    }),
  },
  wBag: {
    title: tr('Sac (B)'),
    about: tr('Le Sac garde tes provisions de route et ce que ton héros ramasse. Clic droit : utiliser, équiper ou vendre ; glisser : ranger, équiper ou détruire.'),
    on: onWin('wBag'),
    tour: (_app, stage) => ({
      steps: [
        {
          before: () => stage.open('wBag'),
          lit: [road(0), road(1)],
          text: tr('Les premières cases du *Sac (B)* sont tes provisions de route : la pierre de foyer, puis nourriture, boisson et potions. Ton héros les consomme seul, en pause ou en danger.'),
          demo: { point: [road(0), road(1), road(2)] },
        },
        {
          lit: [road(1)],
          text: tr('Un *clic* sur une provision ouvre sa fiche : son prix, ce qu’elle rend et combien l’aubergiste t’en garde chaque nuit. Les règles sont dans Aventure (A).'),
          demo: { point: [road(1)] },
        },
        {
          lit: [bagItem],
          text: tr('Un *clic droit* sur un objet l’utilise : il s’équipe, s’utilise (élixir, coffre) ou s’apprend (recette), et se vend si la fenêtre de l’aubergiste est ouverte.'),
          demo: { point: [bagItem] },
        },
        {
          lit: [bagItem],
          text: tr('*Fais glisser* un objet pour le ranger ailleurs, sur la poupée du Personnage pour l’équiper, ou hors du sac pour le détruire : le jeu demande confirmation.'),
          demo: { drag: bagItem, to: bagFree },
        },
        {
          lit: ['#wBag'],
          text: tr('On ne *vend* qu’à l’auberge : ouvre la fenêtre de l’aubergiste en ville, puis clic droit sur l’objet. Chaque nuit, il rachète aussi le bric-à-brac tout seul.'),
        },
      ],
    }),
  },
  wTalent: {
    title: tr('Talents (N)'),
    about: tr('Chaque niveau te donne un point de talent. Place-les dans les arbres, puis valide avec Apprendre : rien n’est appris avant.'),
    on: onWin('wTalent'),
    locked: lockedWin('wTalent'),
    tour: (app, stage) => ({
      steps: [
        {
          before: () => stage.open('wTalent'),
          lit: ['#wTalent .tpts'],
          text: tr`Chaque niveau te donne un *point de talent*. « Points à dépenser » dit combien il t’en reste. La fenêtre s’ouvre au niveau ${talentStart(app.game.content)}.`,
        },
        {
          lit: [talent],
          text: tr('Un *clic gauche* sur un talent y met un point, mais seulement « en attente » : le compteur le dit, rien n’est encore appris. Un clic droit reprend le point.'),
          demo: { point: [talent] },
        },
        {
          lit: [nth('#wTalent .qpb', 0)],
          text: tr('*Apprendre* valide d’un coup tous les points en attente ; « Annuler » les efface. Pas en plein combat : la validation attend sa fin.'),
          demo: { point: [nth('#wTalent .qpb', 0)] },
        },
        {
          lit: ['#wTalent .ftabs'],
          text: tr('Un arbre par *onglet*, avec le nombre de points mis dedans. L’entraîneur de ta classe, en ville, te laisse tout reprendre contre de l’or.'),
          demo: { point: [nth('#wTalent .ftab', 1)] },
        },
      ],
    }),
  },
  wAch: {
    title: tr('Hauts faits (Y)'),
    about: tr('Les Hauts faits récompensent ce que ton héros accomplit en jouant : quêtes, zones explorées, donjons, réputations. Leurs points s’additionnent.'),
    on: onWin('wAch'),
    locked: lockedWin('wAch'),
    tour: (app, stage) => ({
      steps: [
        {
          before: () => {
            stage.open('wAch');
            const { achTab, achView } = app.ui;
            if (achTab === 'ach' && achView === 'general') return;
            stage.change(
              () => {
                app.ui.achTab = 'ach';
                app.ui.achView = 'general';
                renderWin(app, 'wAch');
              },
              () => {
                app.ui.achTab = achTab;
                app.ui.achView = achView;
                if (app.ui.win === 'wAch') renderWin(app, 'wAch');
              },
            );
          },
          lit: ['#wAch'],
          text: tr('Les *Hauts faits (Y)* récompensent ce que ton héros accomplit en jouant : quêtes, zones explorées, donjons, réputations. Rien à faire pour les gagner.'),
        },
        {
          lit: ['#wAch .achl'],
          text: tr('À gauche, les *catégories* : Général, Quêtes, Exploration, Donjons… Un clic en change la liste ; le Résumé montre tes derniers hauts faits.'),
          demo: { point: ['#wAch [data-achview="quests"]', '#wAch [data-achview="general"]'] },
        },
        {
          lit: ['#wAch .achr'],
          text: tr('Une ligne dit ce qu’il faut accomplir ; un *clic* l’ouvre et montre où tu en es. Son bouclier donne ses points, grisé tant qu’elle n’est pas gagnée.'),
          demo: { point: [nth('#wAch .achrow', 0)] },
        },
        {
          lit: ['#wAch .achtabs'],
          text: tr('L’onglet *Statistiques* compte ce que ton héros a fait, en chiffres : combats, morts, or… Les hauts faits de guilde viendront plus tard.'),
          demo: { point: ['#wAch [data-achtab="stats"]'] },
        },
      ],
    }),
  },
  wPet: {
    title: tr('Familier'),
    about: tr('Le chasseur se bat avec une bête. La fenêtre Familier montre la tienne et celles de ta zone que tu peux apprivoiser ; les bêtes de rechange attendent aux Écuries.'),
    on: onWin('wPet'),
    locked: (app) => {
      const p = app.game.player;
      return p.cls !== 'Chasseur' ? tr('Pour les chasseurs') : p.level < CONFIG.pet.level ? tr`Au niveau ${CONFIG.pet.level}` : null;
    },
    tour: (_app, stage) => ({
      steps: [
        {
          before: () => stage.open('wPet'),
          lit: ['#wPet'],
          text: tr('Le *Familier* est la bête qui se bat à tes côtés. À gauche, la tienne et les bêtes de ta zone que tu peux apprivoiser, par famille ; à droite, la fiche de celle que tu choisis.'),
        },
        {
          lit: ['#wPet .plist'],
          text: tr('Un *clic* sur une bête affiche sa fiche. Une famille marquée « Nouvelle famille ici » est une que tu n’as pas encore apprivoisée.'),
          demo: { point: [nth('#wPet [data-psel]:not([data-psel="@active"])', 0)] },
        },
        {
          lit: [nth('#wPet .qpb', 0)],
          text: tr`*Apprivoiser* lance un canal de ${TAME_S} secondes, entre deux combats : la bête te rejoint et ton familier actuel part. Bouton grisé ? La raison est écrite sous la fiche.`,
          demo: { point: [nth('#wPet .qpb', 0)] },
        },
        {
          lit: ['#wPet .pslot'],
          text: tr('Tes bêtes de rechange attendent à l’*Écurie*. C’est aux Écuries de la ville que tu les échanges contre ton familier actif.'),
          demo: { point: ['#wPet .pslot'] },
        },
      ],
    }),
  },
};
