import { tr } from '../../i18n/index.ts';
import type { MAP_TIPS } from '../../save/sanitize/tips.ts';
import { CONFIG } from '../../sim/config.ts';
import type { Target, TourStep } from '../tour.ts';
import { openTabs, renderTown } from '../town.ts';
import type { App, TownTab } from '../types.ts';
import { townTabLevel, townTabShown } from '../unlocks.ts';
import { onWin, shown, type Lesson, type Stage } from './kit.ts';

/* « La carte et la ville » : the orders, the travel, the Town's doors, the professions. */

/** The level the orders' lesson plays at: the first quests are in hand, the hero has a route to change. */
export const ORDERS_LEVEL = 2;

/** A mark of the zone map that takes an order: a quest's first, else any. */
const mark: Target = () => document.querySelector('#wMap .wmk.go.giver, #wMap .wmk.go.ender, #wMap .wmk.go.objective') ?? document.querySelector('#wMap .wmk.go');

/** What the map's click leaves on screen once an order is given: the strip under the picture (the outing bar is behind the window). */
const ORDER_SHOWN: Target[] = ['#wMap .wmstrip'];

/** The one step that says what a click on an icon does; the orders' lesson and the map's lesson (while the first is unseen) both play it. */
const CLICK_ORDER: TourStep = {
  lit: ['#wmclip'],
  text: tr('*Un clic* donne l’ordre : il passe devant le reste de la route, ton héros y va, fait ce qu’il faut, puis reprend sa route. Un seul ordre à la fois : un autre clic remplace le premier.'),
  demo: { point: [mark] },
};

/* ---------- the Town ---------- */

const townUp = (): boolean => shown('#wTown');

/** The Town's tab button, and the body of its page. */
const tabSel = (t: TownTab): string => `#wTown .ftab[data-tab="${t}"]`;
const BODY = '#wTown .qscroll.tbody';

/** The tab a lesson speaks of is the one shown while it plays (put back at the end). */
function onTab(app: App, stage: Stage, tab: TownTab): void {
  if (!townUp() || app.ui.townTab === tab || !openTabs(app.game, app.tips).some(([t]) => t === tab)) return;
  const was = app.ui.townTab;
  stage.change(
    () => {
      app.ui.townTab = tab;
      renderTown(app);
    },
    () => {
      app.ui.townTab = was;
      if (townUp()) renderTown(app);
    },
  );
}

/**
 * The lesson of one tab of the Town window, played the first time the tab is shown. Its steps light the tab and its page; with no Town on screen
 * (Aide's replay at any hour) the steps that light them are left out and `gist` says the piece, centred.
 */
function townTab(tab: TownTab, title: string, about: string, steps: TourStep[], gist: string): Lesson {
  const here = (): boolean => shown(tabSel(tab));
  return {
    title,
    about,
    on: (app) => townUp() && app.ui.townTab === tab,
    locked: (app) => (townTabShown(app.game, tab, app.tips) ? null : tr`Au niveau ${townTabLevel(app.game, tab)}`),
    tour: (app, stage) => ({
      steps: [
        ...steps.map((s, i): TourStep => ({ ...s, ...(i === 0 ? { before: () => onTab(app, stage, tab) } : {}), when: () => here() && (s.when?.() ?? true) })),
        { text: gist, when: () => !here() },
      ],
    }),
  };
}

export const MAP: Record<(typeof MAP_TIPS)[number], Lesson> = {
  orders: {
    title: tr('Les ordres'),
    about: tr('Un clic sur une icône de la carte envoie ton héros y faire quelque chose : prendre une quête, chasser, aller en ville. Un seul ordre à la fois ; « Annuler » ou un second clic le retire.'),
    due: (app) => app.game.player.level >= ORDERS_LEVEL,
    knownBy: ['mapOrder'],
    tour: (app, stage) => ({
      steps: [
        { lit: ['.mini'], text: tr('La *minimap* est cliquable : elle ouvre la Carte du monde (M), zoomée sur ta zone et ses lieux.'), demo: { point: ['#mm'] }, click: '#mm' },
        {
          before: () => stage.open('wMap'),
          lit: ['#wmclip'],
          text: tr('Chaque icône est un lieu et un *ordre possible* : « ! » prendre une quête, « ? » la rendre, un objectif la remplir, une épée chasser, l’auberge ou un maître de vol aller en ville.'),
          demo: { point: [mark] },
        },
        // (The map's own lesson, when the window was opened first, taught the click: nothing is said twice.)
        { ...CLICK_ORDER, when: () => !app.tips.seen.has('wMap') },
        {
          lit: ORDER_SHOWN,
          text: tr('Un ordre se voit : un *anneau doré* sur l’icône, « Ordre : … » sous la carte, et « Prochain : … » sur la barre de sortie. Sans ordre, ton héros suit sa route tout seul.'),
        },
        {
          lit: ORDER_SHOWN,
          text: tr('Pour *annuler* : le bouton rouge « Annuler » (sous la carte ou sur la barre de sortie), ou un second clic sur la même icône. Un ordre refusé s’explique en rouge dans le chat.'),
          demo: { point: [mark] },
        },
      ],
    }),
  },
  wMap: {
    title: tr('Carte du monde (M)'),
    about: tr('La liste des zones et ses colonnes, le voyage par maître de vol, le voyage automatique, le zoom de la carte, et les ordres d’un clic sur ses icônes.'),
    on: onWin('wMap'),
    tour: (app, stage) => ({
      steps: [
        {
          before: () => stage.open('wMap'),
          lit: ['#wMap .mside .qwell'],
          text: tr('Les colonnes de la liste : *Niv., Éq., Qu., Rép.* = niveau des monstres, équipement conseillé, quêtes faites, ton rang auprès de la faction de la zone.'),
          demo: { point: ['#wMap .mcols'] },
        },
        {
          lit: ['#wMap .mlist'],
          text: tr('*Clique une zone* : sa carte s’ouvre. Un clic sur un maître de vol déjà découvert y envoie ton héros : il rentre en ville puis s’envole ; la bande sous la carte donne le trajet.'),
          demo: { point: ['#wMap .mz:not(.on)'] },
        },
        {
          lit: ['#wMap .mzauto'],
          text: tr('Conseil : coche « *Voyager automatiquement* ». Ton héros part alors de lui-même, entre deux étapes, là où ses quêtes et ses combats rapportent le plus ; décoché, il reste où tu l’as mis.'),
          demo: { point: ['#wMap .mzauto'] },
        },
        {
          lit: ['#wmclip', '#wMap .wmzbar'],
          text: tr('Molette : zoom ; glisser : déplacer. Attention : le *clic droit* ne zoome pas, il ramène à la carte du monde (comme « ◂ Monde »).'),
          demo: { point: ['#wMap .wmzbar'] },
        },
        { ...CLICK_ORDER, when: () => !app.tips.seen.has('orders') },
      ],
    }),
  },
  town: {
    title: tr('La ville'),
    about: tr('Ton héros passe la nuit en ville : il y fait ses courses seul, et sa fenêtre te laisse acheter, réparer et apprendre à ta main. Chaque service a son onglet.'),
    // (Not on a quartermaster's page alone, in a run or at his outpost: it is no night in a town.)
    on: (app) => townUp() && openTabs(app.game, app.tips).length > 1,
    tour: () => ({
      steps: [
        {
          lit: ['#wTown'],
          text: tr('Ton héros passe la *nuit en ville* : sa sortie est finie (objectif atteint, vivres épuisés, sacs pleins ou équipement usé), ou il vient d’atterrir d’un vol.'),
          when: townUp,
        },
        {
          lit: ['#wTown .mband'],
          text: tr('Il a déjà fait ses courses *tout seul* : butin vendu, provisions rachetées, équipement réparé, sorts appris. Le bandeau « Cette nuit » le dit ; en rouge, ce que l’or n’a pas payé.'),
          when: townUp,
        },
        {
          lit: ['#wTown .mgoods'],
          text: tr('Sur l’onglet *Aubergiste*, chaque ligne est une nourriture ou une boisson : un clic en achète une, un clic droit cinq. La case dit celle qu’il te garde chaque nuit.'),
          when: () => shown('#wTown .mgoods'),
        },
        {
          lit: ['#wTown .ftabs'],
          text: tr('Un onglet par *service* : survole-le pour voir ce qu’il a pour toi. D’autres arrivent avec les niveaux, et chacun s’explique à sa première ouverture.'),
          demo: { point: ['#wTown .ftab:not(.on)'] },
          when: townUp,
        },
        {
          lit: ['#wTown [data-act="innShop"]'],
          text: tr('La fenêtre se ferme seule. Coche « Ouvrir la boutique chaque nuit » pour l’avoir *chaque nuit* ; pour y aller quand tu veux, clique l’auberge ou un maître de vol sur la Carte du monde (M).'),
          when: () => shown('#wTown [data-act="innShop"]'),
        },
        {
          text: tr('Ton héros passe la *nuit en ville* quand sa sortie finit, et y fait ses courses seul : le bandeau « Cette nuit » dit ce qu’il a payé. Pour y aller quand tu veux, clique l’auberge sur la Carte du monde (M).'),
          when: () => !townUp(),
        },
      ],
    }),
  },
  'town.forge': townTab(
    'forge',
    tr('Le forgeron'),
    tr('Le forgeron répare ton équipement usé. Il le fait seul chaque nuit tant que l’or suffit ; l’onglet montre ce qui reste à payer.'),
    [
      {
        lit: [tabSel('forge'), BODY],
        text: tr('Le *forgeron* répare l’équipement usé : chaque objet avec son prix, et « Réparer tout » paie la note. Faute d’or, il répare dans l’ordre et laisse le reste.'),
        demo: { point: [tabSel('forge')] },
      },
      {
        lit: ['#wTown [data-act="autoRepair"]'],
        text: tr('Avec « Réparer automatiquement chaque nuit », il *paie tout seul*. Une mort use ton équipement ; un objet presque cassé te fait aussi rentrer plus tôt.'),
        when: () => shown('#wTown [data-act="autoRepair"]'),
      },
    ],
    tr('Le *forgeron* de la ville répare ton équipement usé. Il le fait seul chaque nuit tant que l’or suffit ; un objet presque cassé te fait aussi rentrer plus tôt.'),
  ),
  'town.trainer': townTab(
    'trainer',
    tr('L’entraîneur'),
    tr('L’entraîneur de ta classe t’apprend les nouveaux rangs de tes sorts contre de l’or, chaque nuit et sans toi tant que l’or suffit. Il fait aussi oublier les talents et changer de rôle.'),
    [
      {
        lit: [tabSel('trainer'), BODY],
        text: tr('L’*entraîneur* de ta classe t’apprend les nouveaux rangs de tes sorts contre de l’or : la liste donne leur prix, et « Plus tard » ce qui viendra avec tes niveaux.'),
        demo: { point: [tabSel('trainer')] },
      },
      {
        lit: ['#wTown [data-act="autoTrain"]'],
        text: tr('Avec « Apprendre les sorts automatiquement », il t’enseigne *chaque nuit* ce que l’or paie ; sinon les sorts attendent. Au besoin, ton héros fait le voyage jusqu’à lui.'),
        when: () => shown('#wTown [data-act="autoTrain"]'),
      },
      {
        lit: [BODY],
        text: tr('Plus bas dans la page : *oublier tes talents* (de plus en plus cher) et changer de rôle, gratuit.'),
      },
    ],
    tr('L’*entraîneur* de ta classe enseigne tes nouveaux sorts, chaque nuit et tout seul tant que l’or suffit. Il fait aussi oublier les talents et changer de rôle.'),
  ),
  'town.merchant': townTab(
    'merchant',
    tr('Les fournitures'),
    tr('Le marchand vend les potions de soins et de mana, et des sacs plus grands. Ton héros boit les potions seul quand le combat tourne mal.'),
    [
      {
        lit: [tabSel('merchant'), BODY],
        text: tr('Les *fournitures* : potions de soins et de mana, et sacs. « Acheter » en prend une, le clic droit cinq. Ton héros boit ses potions seul quand le combat tourne mal.'),
        demo: { point: [tabSel('merchant')] },
      },
      {
        lit: ['#wTown .pkeep'],
        text: tr('« garder N chaque nuit » règle le *réassort* : le marchand rachète ce qui manque chaque nuit, tant que l’or suffit.'),
        when: () => shown('#wTown .pkeep'),
      },
      {
        lit: ['#wTown [data-act="autoBag"]'],
        text: tr('Avec « Acheter chaque nuit un plus grand sac », il prend *tout seul* le plus grand sac que ta bourse paie et qui ajoute des emplacements.'),
        when: () => shown('#wTown [data-act="autoBag"]'),
      },
    ],
    tr('Le *marchand* vend les potions de soins et de mana, et des sacs plus grands. Chaque nuit, il rachète ce qui manque à ton stock, tant que l’or suffit.'),
  ),
  'town.professions': townTab(
    'professions',
    tr('Les maîtres de métier'),
    tr('Le maître des métiers enseigne la récolte et la fabrication. La compétence monte à l’usage ; « Rang suivant » relève son plafond contre de l’or.'),
    [
      {
        lit: [tabSel('professions'), BODY],
        text: tr`Le *maître des métiers* enseigne la récolte (Minage, Herboristerie, Dépeçage) et la fabrication. Tu n’en gardes que ${CONFIG.professions.max}, la récolte et la fabrication comptant ensemble.`,
        demo: { point: [tabSel('professions')] },
      },
      {
        lit: [BODY],
        text: tr('« Apprendre » donne le premier rang ; la compétence monte *à l’usage*, et « Rang suivant » relève son plafond contre de l’or. Oublier un métier est gratuit, sa compétence est perdue.'),
      },
      {
        lit: [BODY],
        text: tr('Pour un métier de fabrication, les *recettes du maître* s’apprennent plus bas. Les autres se trouvent dans le butin ou s’achètent à un émissaire.'),
      },
    ],
    tr`Le *maître des métiers* enseigne la récolte et la fabrication, ${CONFIG.professions.max} métiers au plus. La compétence monte à l’usage ; « Rang suivant » relève son plafond contre de l’or.`,
  ),
  profession: {
    title: tr('Les métiers'),
    about: tr('Ton héros récolte seul sur la route ; un métier de fabrication met un bouton rond sur la minimap et ouvre Fabrication (T). La compétence monte à l’usage.'),
    due: (app) => Object.keys(app.game.player.professions).length + Object.keys(app.game.player.crafts).length > 0,
    tour: () => ({
      steps: [
        {
          text: tr('Ton héros *récolte seul* ce que la route met sous sa main : gisements, plantes, bêtes à dépecer. Chaque récolte peut faire monter sa compétence, jusqu’au plafond de son rang.'),
        },
        {
          lit: ['#trip .tgoal'],
          text: tr('Pour récolter en priorité, choisis l’objectif *Récolter* sur la barre de sortie : la route passe alors par les gisements et les plantes que ton métier sait cueillir.'),
          demo: { point: ['#trip .tgoal'] },
          when: () => shown('#trip .tgoal'),
        },
        {
          lit: ['#tbtns .tbtn'],
          text: tr('Un métier de fabrication met un *bouton rond* au bord de la minimap : il ouvre Fabrication (T) sur ce métier. Les métiers de récolte n’en ont pas.'),
          demo: { point: ['#tbtns .tbtn'] },
          when: () => shown('#tbtns .tbtn'),
        },
        {
          text: tr('Quand la compétence touche son plafond, « Rang suivant » le relève contre de l’or, chez le *maître des métiers* : l’onglet Métiers de la ville.'),
        },
      ],
    }),
  },
  wTrade: {
    title: tr('Fabrication (T)'),
    about: tr('Fabrication met des recettes en file : elle se joue en ville, la nuit, avec les matériaux de tes sacs. Les couleurs disent ce qui fait monter ta compétence.'),
    on: onWin('wTrade'),
    tour: (_app, stage) => ({
      steps: [
        {
          before: () => stage.open('wTrade'),
          lit: ['#wTrade .tlist'],
          text: tr('La liste de tes *recettes*, aux couleurs de Classic : orange et jaune font monter ta compétence, vert rarement, gris jamais. Le nombre dit combien tes sacs permettent d’en fabriquer.'),
          demo: { point: ['#wTrade .trow'] },
        },
        {
          lit: ['#wTrade .tdetail', '#wTrade .treagents'],
          text: tr('Au centre, l’objet fabriqué et ses *réactifs* : en vert, tu les as. Les matériaux viennent des gisements, des plantes et des bêtes de la route.'),
        },
        {
          lit: ['#wTrade [data-act="tradeMake"]'],
          text: tr('« Créer » met des copies dans la *file* : elle se joue en ville, la nuit, tant que la fenêtre de la ville reste ouverte, jamais pendant ton absence.'),
          demo: { point: ['#wTrade [data-act="tradeMake"]'] },
        },
        {
          lit: ['#tbtns .tbtn'],
          text: tr('Chaque métier de fabrication a son *bouton rond* au bord de la minimap, et son onglet sous la fenêtre.'),
          when: () => shown('#tbtns .tbtn'),
        },
      ],
    }),
  },
  'town.stables': townTab(
    'stables',
    tr('Les écuries'),
    tr('Les écuries vendent ta monture : elle accélère la marche entre les étapes, les voyages et le retour à l’auberge, pas les combats. Le chasseur y garde aussi ses familiers.'),
    [
      {
        lit: [tabSel('stables'), BODY],
        text: tr`Les *écuries* vendent ta monture : une première au niveau ${CONFIG.mount.level[0]}, une plus rapide au niveau ${CONFIG.mount.level[1]}. Elle accélère ta marche, tes voyages et ton retour, pas les combats.`,
        demo: { point: [tabSel('stables')] },
      },
      {
        lit: ['#wTown .tpets'],
        text: tr('Chasseur : ton familier actif et des emplacements d’écurie pour d’autres *bêtes apprivoisées*. « Échanger » les permute.'),
        when: () => shown('#wTown .tpets'),
      },
    ],
    tr`Les *écuries* vendent ta monture, dès le niveau ${CONFIG.mount.level[0]} : elle accélère la marche, les voyages et le retour à l’auberge, pas les combats. Le chasseur y garde ses familiers.`,
  ),
  'town.emissary': townTab(
    'emissary',
    tr('L’émissaire'),
    tr('L’émissaire parle au nom de sa faction : les quêtes et les monstres qui comptent pour elle font ta réputation, et ton rang ouvre ses recettes, son tabard et ses biens.'),
    [
      {
        lit: [tabSel('emissary'), BODY],
        text: tr('L’*émissaire* parle au nom de sa faction. Les quêtes et les monstres qui comptent pour elle font ta réputation ; plus ton rang monte, plus il te vend de choses.'),
        demo: { point: [tabSel('emissary')] },
      },
      {
        lit: [BODY],
        text: tr('Chaque ligne dit le *rang* qu’elle demande, en vert une fois atteint ; un bouton grisé dit ce qui manque. Tabard, recettes, remises de matériaux, armures, portes de raid.'),
      },
    ],
    tr('L’*émissaire* parle au nom de sa faction : les quêtes et les monstres qui comptent pour elle font ta réputation, et ton rang ouvre ses recettes, son tabard et ses biens.'),
  ),
  'town.quartermaster': townTab(
    'quartermaster',
    tr('L’intendant'),
    tr('L’intendant tient les comptes de la guerre : ton grade vient de l’honneur gagné contre l’autre camp. Il vend l’équipement de grade et prend les marques d’honneur.'),
    [
      {
        lit: [tabSel('quartermaster'), BODY],
        text: tr`L’*intendant* tient les comptes de la guerre : ton grade vient de l’honneur gagné contre les joueurs de l’autre camp, à partir du niveau ${CONFIG.pvp.minLevel}.`,
        demo: { point: [tabSel('quartermaster')] },
      },
      {
        lit: [BODY],
        text: tr('Il vend l’*équipement de grade* (chaque pièce dit son grade) et prend tes marques d’honneur des champs de bataille : « Remettre » en rend une, « Tout » toutes.'),
      },
    ],
    tr('L’*intendant* tient les comptes de la guerre : il vend l’équipement de ton grade, gagné en honneur contre l’autre camp, et prend tes marques d’honneur des champs de bataille.'),
  ),
  'town.dummy': townTab(
    'dummy',
    tr('Le mannequin'),
    tr('Le mannequin mesure tes dégâts sans risque : un essai donne ton DPS et la part de chaque sort. Les essais se rangent pour être comparés.'),
    [
      {
        lit: [tabSel('dummy'), BODY],
        text: tr('Le *mannequin* mesure tes dégâts sans risque : « Combattre » lance un essai, et le compteur donne ton DPS et la part de chaque sort.'),
        demo: { point: [tabSel('dummy')] },
      },
      {
        lit: ['#wTown .dmbtns'],
        text: tr`Choisis son niveau : le tien, ou *boss* (élite, ${CONFIG.dummy.bossLevels} niveaux de plus). « Réinitialiser » range l’essai ; il se range aussi quand ton équipement change.`,
        when: () => shown('#wTown .dmbtns'),
      },
    ],
    tr('Le *mannequin* de la ville mesure tes dégâts sans risque : un essai donne ton DPS et la part de chaque sort. Les essais se rangent pour être comparés.'),
  ),
};
