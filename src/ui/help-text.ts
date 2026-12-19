import type { Content } from '../content/types.ts';
import { ROTATION_SLOTS } from '../sim/bar.ts';
import { CONFIG } from '../sim/config.ts';
import { grayLevel } from '../sim/levels.ts';
import { durationText, money as copper, thousands } from '../sim/text.ts';
import { talentStart } from '../save/sanitize/tips.ts';

/*
 * The how-to of the « Aide » window (ui/help.ts, opened by the micro menu's last button): thirteen sections, each a page of sub-titles and
 * short paragraphs with an « Exemple : … » of its own.
 *
 * No number is typed in the text (the owner, 2026-11-15, issue #110): every figure is read from CONFIG or from the world (the sections that
 * need it take the content), so a retuned game keeps its help true. tests/unit/help.test.ts reads this file's source and refuses a digit
 * in any string or template text of it, outside the `${…}` that holds the code. A word the player reads (a window's tab, a setting, a key)
 * is typed as the game writes it; the test checks the keys against the micro menu.
 */

/** A sub-title (empty: the paragraph goes on under the one before) and its paragraph (`\n` starts another). */
export interface HelpPart {
  head: string;
  body: string;
}

/** One entry of the Aide window's list and its page. */
export interface HelpSection {
  title: string;
  parts: HelpPart[];
  /** `'tips'`: the page is the tutorial tips' (ui/help.ts tipsPage), not these parts. */
  kind?: 'tips';
}

/** The page's closing line (« Prototype d’après World of Warcraft Classic… »), for the foot of the last section. */
export const HELP_NOTE = 'Prototype d’après World of Warcraft Classic. Ta progression est gardée dans ce navigateur.';

/** The page's intro line, at the top of « Débuter ». */
export const HELP_INTRO = 'Prototype d’idle MMO : ton héros fait ses quêtes, monte une guilde et part en donjon avec des inconnus qui font ce qu’ils peuvent.';

const Z = CONFIG.zone;

/** A no-break space for the spaces of a figure: « 1 h 30 », « 10 pa », « 15 % » stay in one piece at the end of a line. */
export const nb = (s: string): string => s.replace(/ /g, String.fromCharCode(160));
/** « 15 % » from a share (0.15), and from a percentage. */
export const pc = (x: number): string => nb(`${Math.round(x * 100)} %`);
const pct = (n: number): string => nb(`${n} %`);
/** « 5,7 s » from game milliseconds. */
const secs = (ms: number): string => nb(`${String(Math.round(ms / 100) / 10).replace('.', ',')} s`);
/** « 1 h 30 » from game milliseconds; « 90 po » from copper. */
const dur = (ms: number): string => nb(durationText(ms));
export const money = (c: number): string => nb(copper(c));
/** A number the French way (0,5). */
const dec = (x: number): string => String(Math.round(x * 100) / 100).replace('.', ',');
/** A share with its decimals (« 1,5 % »): what a step adds to the monsters’ damage is a few thousandths. */
const pcd = (x: number): string => nb(`${dec(x * 100)} %`);
/** « 3 étapes », « 1 étape ». */
const pl = (n: number, one: string, many = `${one}s`): string => `${n} ${n > 1 ? many : one}`;
/** The quality names of the loot rules, in French. */
const QUALITY: Readonly<Record<string, string>> = { white: 'blanc', gray: 'gris', green: 'vert', blue: 'bleu', purple: 'violet' };
/** A rank of a list by its id (the first when it is none: the lists always hold it). */
const rankOf = <T extends { id: string; name: string }>(ranks: readonly T[], id: string): T => ranks.find((r) => r.id === id) ?? ranks[0];

/** What the examples start from: a hero's level, a piece of gear's durability, the bosses a raid has cleared, the cells of a bag. */
const EXAMPLE_LEVEL = 30;
const EXAMPLE_DURABILITY = 100;
const EXAMPLE_BOSSES = 8;
const EXAMPLE_BAG_CELLS = 12;


function begin(c: Content): HelpSection {
  const respec = CONFIG.respec.costs;
  const first = talentStart(c);
  const at = Math.min(CONFIG.levels.max, first + 9);
  return {
    title: 'Débuter',
    parts: [
      { head: 'Bienvenue', body: `${HELP_INTRO} Cette aide se lit par rubriques : choisis-en une dans la liste, ou passe de l’une à l’autre avec « Précédente » et « Suivante ».` },
      {
        head: 'Créer ton héros',
        body: 'Tu choisis une race (elle donne un petit talent), une classe, un genre et un nom, puis ton rôle : tank, soigneur ou DPS, parmi ceux que ta classe peut tenir. Le rôle se change gratuitement chez l’entraîneur de ta classe, en ville.',
      },
      { head: '', body: 'Exemple : un guerrier peut être tank (Protection) ou DPS (Fureur). Il passe de l’un à l’autre chez l’entraîneur, sans payer.' },
      {
        head: 'Plusieurs héros',
        body: `Tu peux garder jusqu’à ${CONFIG.roster.max} héros. Ceux d’un même camp partagent leur guilde et leur réputation de recherche de groupe. Seul le héros qui était dans le monde en dernier rattrape ton absence.`,
      },
      {
        head: 'La barre d’action',
        body: `La barre du bas compte ${ROTATION_SLOTS} cases de rotation, puis la case « Manger et boire ». À chaque combat, le héros lance le premier sort qu’il peut lancer, dans l’ordre de la barre : c’est une priorité, pas une suite. Clique sur un sort pour le prendre, puis sur une autre case pour l’y poser (ou l’échanger avec celui qui s’y trouve) ; clic droit sur une case pour la vider. Les sorts ne se lancent pas au clavier : le héros les joue de lui-même. La barre suit ta posture ou ta forme.`,
      },
      { head: '', body: 'Exemple : le sort de la case de gauche est en recharge. Le héros lance alors celui de la case suivante, et reprend le premier dès qu’il est prêt.' },
      {
        head: 'Les fenêtres et leurs touches',
        body: 'À droite de la barre se trouve le menu : Personnage (C), Livre de sorts (K), Talents (N), Hauts faits (Y), Quêtes (L), Guilde (O), Recherche de groupe (I), Carte du monde (M), Menu du jeu (Échap) et Aide. Le sac à dos s’ouvre avec B, la fenêtre Aventure avec A et Fabrication avec T. Un clic sur la minimap ou la touche M ouvre la carte de ta zone ; « ◂ Monde » ou un clic droit revient au monde (dans un donjon, la carte du monde).',
      },
      {
        head: 'Échap et le menu du jeu',
        body: 'Échap ferme ce qui est ouvert, puis ouvre le menu du jeu : « Nouveautés », « Déconnexion » (retour à la sélection du personnage) et « Retour au jeu ».',
      },
      {
        head: 'Les talents',
        body: `La fenêtre Talents (N) s’ouvre au niveau ${first}, avec ton premier point ; ensuite tu gagnes un point de talent par niveau. Clic gauche sur un talent pour y mettre un point, clic droit pour le reprendre, puis « Apprendre » pour valider. Chez l’entraîneur de ta classe, tu peux tout reprendre : ${money(respec[0])} la première fois, ${money(respec[1])} la suivante, puis ${money(respec[2] - respec[1])} de plus à chaque fois, jusqu’à ${money(respec[respec.length - 1])}.`,
      },
      { head: '', body: `Exemple : au niveau ${at}, tu as gagné ${c.talentPoints[at] ?? 0} points de talent en tout.` },
    ],
  };
}

function outings(c: Content): HelpSection {
  const O = Z.outing;
  const far = Z.far;
  const M = CONFIG.mount;
  const food = CONFIG.supplies.restock;
  return {
    title: 'Les sorties',
    parts: [
      {
        head: 'Une sortie',
        body: `Ton héros part pour une sortie de ${pl(O.nodes, 'étape')} (de ${O.min} à ${O.max}, de ${O.step} en ${O.step}) : des combats, des quêtes, des coffres, des rencontres, puis une nuit à l’auberge. Tu règles sa longueur dans Aventure (A) ou avec le + et le − de la barre de sortie : ils allongent ou raccourcissent la sortie en cours et les suivantes. L’engrenage de la barre ouvre Aventure. Seules les ${pl(O.seen, 'étape')} devant le groupe sont connues : le reste de la route est sous le brouillard.`,
      },
      {
        head: 'Plus loin, plus dur',
        body: `Plus la sortie s’éloigne de l’auberge, plus les monstres frappent fort : ${pcd(far.damage)} de plus à chaque étape. La distance ne rapporte pas d’XP en plus. À partir de l’étape ${far.rare.from}, un monstre rare peut se montrer, avec ${pcd(far.rare.perStep)} de chances de plus à chaque étape, ${pc(far.rare.max)} au plus.`,
      },
      {
        head: '',
        body: `Exemple : à l’étape ${O.nodes}, les monstres frappent ${pcd(far.damage * O.nodes)} plus fort ; à l’étape ${O.max}, ${pcd(far.damage * O.max)}.`,
      },
      {
        head: 'Entre deux combats',
        body: `Entre deux pulls, le groupe marche : ${secs(Z.pace.waitMs)} à pied. Sous ${pct(Z.rest.eatBelow)} de vie ou de mana, il mange et boit. Pour le faire toi-même, clic droit sur la case de la nourriture ou de la boisson. Chaque nuit, en ville, le héros refait son stock : par défaut ${food.food} aliments et ${food.drink} boissons à l’auberge, ${pl(food.potion, 'potion')} de soins et, s’il a de la mana, ${pl(food.mana, 'potion')} de mana chez le marchand (tu les règles dans Aventure). L’aubergiste vend à manger et à boire, et rachète le bric-à-brac ; le marchand vend les potions et les sacs.`,
      },
      {
        head: 'Rentrer',
        body: `La pierre de foyer ramène le groupe à l’auberge ; elle met ${dur(c.hearthstone.cooldownMs)} à se recharger. Pendant ce temps, le groupe rentre à pied, en ligne droite jusqu’à l’auberge (la distance est affichée en mètres sur la barre de sortie). Dans Aventure, « Rentrer s’il n’y a plus rien » (activé par défaut) et « Rentrer quand le sac est plein » (désactivé par défaut) le renvoient à l’auberge plus tôt.`,
      },
      {
        head: 'Les montures',
        body: `Aux « Écuries » de la ville, tu achètes une première monture au niveau ${M.level[0]} (${money(M.price[0])}) et une plus rapide au niveau ${M.level[1]} (${money(M.price[1])}). Elles accélèrent la route de ${pc(M.speed[0] - 1)} et de ${pc(M.speed[1] - 1)}, mais pas les combats. La seconde coûte ${pc(M.discount)} de moins dans la ville d’une faction qui t’est Exaltée.`,
      },
      {
        head: '',
        body: `Exemple : à pied, la marche entre deux combats dure ${secs(Z.pace.waitMs)} ; avec la première monture, elle tombe à environ ${secs(Z.pace.waitMs / M.speed[0])}.`,
      },
      {
        head: 'Les joueurs de l’autre camp',
        body: `À partir du niveau ${CONFIG.pvp.minLevel}, dans les zones de l’autre faction et dans les zones disputées, une étape peut être un combat contre des joueurs de l’autre camp. Une victoire ne donne ni XP ni butin, mais de l’honneur, compté chaque semaine pour un grade.`,
      },
    ],
  };
}

function town(): HelpSection {
  const R = CONFIG.repair;
  return {
    title: 'La ville',
    parts: [
      {
        head: 'Quand elle s’ouvre',
        body: `La fenêtre de la ville s’ouvre quand quelque chose attend ton avis : des provisions ou des réparations qu’il manque de l’or pour payer, une nouvelle nourriture, un sac, une monture, une recrue, une fabrication. Elle s’ouvre aussi à chaque atterrissage d’un vol, et chaque nuit si tu coches « Ouvrir la boutique chaque nuit » (désactivé par défaut). Elle se referme d’elle-même après ${secs(Z.inn.shopMs)} sans action de ta part.`,
      },
      {
        head: 'Ses onglets',
        body: 'Aubergiste : les provisions et le repos. Forgeron : les réparations. Fournitures : les potions et les sacs. Registre : la charte de guilde. Émissaire : les factions de la zone. Écuries : les montures. Entraîneur : les sorts, le rôle et les talents. Métiers : les métiers. Mannequin : un mannequin d’entraînement.',
      },
      {
        head: 'Les réparations',
        body: `Avec « Réparer automatiquement » (activé par défaut), le forgeron répare ton équipement chaque nuit. L’écran t’avertit quand la durabilité moyenne passe sous ${pc(R.warnBelow)}, et une pièce sous ${pc(CONFIG.zone.route.wornBelow)} (réglable dans l’Aventure) renvoie le groupe en ville. Une mort use ton équipement de ${pc(CONFIG.wear.death)}.`,
      },
      {
        head: '',
        body: `Exemple : une pièce de ${EXAMPLE_DURABILITY} points de durabilité en perd ${Math.trunc(EXAMPLE_DURABILITY * CONFIG.wear.death)} quand ton héros meurt ; sous ${Math.round(EXAMPLE_DURABILITY * CONFIG.zone.route.wornBelow)} points, elle renvoie le groupe en ville.`,
      },
      {
        head: 'L’entraîneur',
        body: 'Avec « Apprendre les sorts automatiquement » (activé par défaut), le héros apprend chaque nuit les rangs de son niveau, tant que son or le permet. L’entraîneur change aussi ton rôle, gratuitement, et te fait oublier tes talents contre de l’or (voir « Débuter »).',
      },
      { head: '', body: 'Exemple : tu passes un niveau en pleine sortie ; la nuit suivante, le héros apprend chez l’entraîneur les nouveaux rangs de ses sorts, si son or y suffit.' },
    ],
  };
}

function fight(c: Content): HelpSection {
  const potionCd = c.supplies.potion[0]?.cooldownMs ?? 0;
  return {
    title: 'Le combat',
    parts: [
      {
        head: 'Les postures',
        body: 'Les guerriers ont des postures, les paladins des auras, les voleurs la Furtivité, les druides des formes : ils les trouvent sur la barre de posture, au-dessus du bout gauche de la barre d’action. Les chasseurs (aspects), les chamans (imprégnations), les mages (armures) et les démonistes (démon) les trouvent dans l’onglet de posture du livre de sorts. Choisir une posture est un vrai lancer de sort.',
      },
      {
        head: 'Les potions',
        body: `Ton héros boit une potion de soins tout seul quand un coup le laisse sous ${pct(CONFIG.potion.below)} de vie et que le combat tourne mal, et une potion de mana sous ${pct(CONFIG.potion.below)} de mana quand elle viendrait à manquer avant la fin du combat. Toutes les potions, de soins comme de mana, partagent un même temps de recharge : ${dur(potionCd)}. Pour en boire une toi-même, clic droit sur la case de la potion. Le marchand de la ville les vend, dans l’onglet Fournitures.`,
      },
      {
        head: 'La mort',
        body: `Quand ton héros tombe, il reste étendu ${Z.death.lieMs / 1000} s, puis la fenêtre « Libérer l’esprit » s’ouvre avec un compte à rebours de ${Z.death.releaseMs / 1000} s : clique pour partir en fantôme tout de suite, sinon l’esprit se libère seul. Ce compte à rebours est en temps de jeu : il file plus vite quand tu accélères le jeu. « Récapitulatif » liste les derniers coups reçus (${Z.death.recapMax} au plus) ; il reste ouvrable depuis la ligne du fantôme après la libération. Un onglet caché libère l’esprit tout seul. Après un combat gagné, un soigneur du groupe relève les morts un par un, ${Z.death.rezCastMs / 1000} s chacun, à ${pct(Z.death.rezAt)} de vie ; pendant son incantation, tu peux l’attendre ou libérer ton esprit. Ce n’est un wipe que si plus personne ne tient debout : les fantômes courent alors jusqu’à leur corps. Tu ne perds pas d’XP, mais ton équipement s’use de ${pc(CONFIG.wear.death)}.`,
      },
      { head: '', body: `Exemple : le tank tombe mais le groupe gagne le combat. Son soigneur le relève à ${pct(Z.death.rezAt)} de vie. Sans soigneur, le groupe attend que le fantôme du tank ait couru jusqu’à son corps.` },
      {
        head: 'Les monstres gris',
        body: 'Un monstre gris ne rapporte plus d’XP. Quand la zone devient trop facile, change de zone sur la carte du monde (M, puis « ◂ Monde » ou une zone de la liste) en cliquant un maître de vol de la zone, ou coche « Voyager automatiquement vers la meilleure zone » (sur la carte ou dans Aventure) pour que ton héros parte de lui-même.',
      },
      { head: '', body: `Exemple : au niveau ${EXAMPLE_LEVEL}, un monstre de niveau ${grayLevel(EXAMPLE_LEVEL)} ou moins est gris.` },
    ],
  };
}

function quests(): HelpSection {
  const O = Z.outing;
  const below = Z.questGroup.levelBelow;
  return {
    title: 'Les quêtes',
    parts: [
      {
        head: 'Donneurs et objectifs',
        body: `Toutes les ${pl(O.questEvery, 'étape')} de la sortie, un donneur de quête attend le groupe ; son objectif tombe à l’étape suivante. Il peut demander de tuer des monstres, de ramasser des objets qu’ils laissent, de cueillir ou d’ouvrir quelque chose, d’utiliser un objet, d’en apporter un, d’explorer un lieu, d’escorter quelqu’un, ou d’avoir assez de réputation.`,
      },
      {
        head: 'Échecs et attente',
        body: `Après ${pl(Z.quest.maxTries, 'mort')} sur un même objectif, la quête est abandonnée ; elle revient quand le héros a gagné un niveau. Une quête dont le sac n’a plus de place, dont l’or manque ou dont tous les monstres sont trop forts attend : le journal de quêtes (L) la range sous « En attente », avec sa raison. Une chaîne de quêtes dit où tu en es : « étape x sur y ».`,
      },
      { head: '', body: `Exemple : un donneur de quête à l’étape ${O.questEvery} ; si ton héros meurt ${Z.quest.maxTries} fois sur son objectif, il l’abandonne, et la quête revient au prochain niveau.` },
      {
        head: 'Les quêtes de groupe',
        body: `Une quête marquée « (Groupe) » dans le journal de quêtes, le suivi et la fenêtre du donneur est trop dure pour un héros seul. « Chercher un groupe » (le bouton du milieu du journal de quêtes, ou la fenêtre du donneur quand la quête est trop forte) appelle d’abord les membres de ta guilde en ligne, qui disent toujours oui, puis tes contacts, qui peuvent refuser, jusqu’à ${Z.party.max} dans le groupe, aucun à plus de ${pl(below, 'niveau', 'niveaux')} sous le tien. Ils font cette quête avec toi et s’en vont quand elle est finie. Un rechargement de la page ou une absence repart sans eux, et le jeu ne le fait jamais à ta place.`,
      },
      { head: '', body: `Exemple : un héros de niveau ${EXAMPLE_LEVEL} peut appeler un contact de niveau ${EXAMPLE_LEVEL - below} ; un contact de niveau ${EXAMPLE_LEVEL - below - 1} n’est pas demandé.` },
    ],
  };
}

function loot(): HelpSection {
  const L = CONFIG.loot;
  const pat = L.patience;
  const first = pat.start + pat.needUnusable;
  const second = first + pat.needUnusable;
  const bagSize = CONFIG.player.bagSize;
  return {
    title: 'Butin et sacs',
    parts: [
      {
        head: 'Les jets',
        body: `Comme dans le butin de groupe de Classic, un objet ${QUALITY[Z.groupLoot.rollFrom]} ou mieux est tiré au sort dans le groupe d’une zone, un objet ${QUALITY[L.pack.rollFrom]} ou mieux dans un donjon : Besoin, Cupidité ou Passer, ${secs(L.rollMs)} pour répondre. Le réglage « Jets automatiques » (dans Aventure) répond pour toi : Je décide, Honnête ou Agressif.`,
      },
      {
        head: 'Ce que coûte un Besoin',
        body: `Faire Besoin sur un objet que ta classe ne peut pas porter coûte ${dec(-L.rep.needUnusable)} de réputation de recherche de groupe et ${-pat.needUnusable} de patience au groupe ; sur un objet qui n’est pas une amélioration, ${dec(-L.rep.needNotUpgrade)} et ${-pat.needNotUpgrade}. Un membre de ta guilde qui avait besoin de l’objet perd ${-L.loyalty.tookNeeded} de loyauté. Sous ${pat.voteBelow} de patience, le groupe vote pour t’exclure.`,
      },
      { head: '', body: `Exemple : tu pars avec ${pat.start} de patience. Un premier Besoin sur un objet inutilisable la ramène à ${first}, un second à ${second} : sous ${pat.voteBelow}, le groupe vote pour t’exclure.` },
      {
        head: 'Souhaits et ramassage',
        body: `Tu peux souhaiter jusqu’à ${pl(CONFIG.wishlist.max, 'objet')} : « ★ Souhaiter » sur la fiche d’un objet. Après un combat, la fenêtre de butin attend ${secs(L.window.ms)} que tu cliques ; ce que tu n’as pas pris est ensuite traité par la règle « Ramassage » (dans Aventure). Les ${L.logMax} derniers objets gagnés sont dans Aventure, onglet « Butin ».`,
      },
      {
        head: 'Les sacs',
        body: `Ton sac à dos compte ${bagSize} cases, et tu peux porter ${pl(CONFIG.bags.slots, 'sac')} de plus, vendus aux « Fournitures » de la ville ou trouvés sur la route. Tu ne vends qu’à l’auberge : clic droit sur un objet du sac pendant que la fenêtre de l’aubergiste est ouverte. Il rachète aussi le bric-à-brac chaque nuit.`,
      },
      {
        head: 'Les gestes du sac',
        body: 'Clic droit sur un objet : il est vendu (aubergiste ouvert), sinon équipé, sinon utilisé, sinon appris. Glisse un objet pour le déplacer, sur la poupée pour l’équiper, ou hors du sac pour le détruire.',
      },
      {
        head: '',
        body: `Exemple : un sac à dos de ${bagSize} cases et ${pl(CONFIG.bags.slots, 'sac')} de ${pl(EXAMPLE_BAG_CELLS, 'case')} font ${bagSize + CONFIG.bags.slots * EXAMPLE_BAG_CELLS} cases en tout.`,
      },
    ],
  };
}

function groups(): HelpSection {
  const E = Z.encounter;
  const Q = CONFIG.queue;
  const ranks = CONFIG.rep.ranks;
  const worst = ranks[0];
  const best = ranks[ranks.length - 1];
  return {
    title: 'Groupes et donjons',
    parts: [
      {
        head: 'Sur la route',
        body: `Une étape peut être un aventurier qui t’invite dans son groupe. Tu as ${secs(E.answerMs)} pour répondre. Dans Aventure, ta règle d’invitation répond pour toi : Je décide, Tout accepter, Tanks et soigneurs seulement ou Tout refuser. Un partenaire reste pour ${E.quests.min} ou ${E.quests.min + E.quests.spread - 1} de ses quêtes. Pour exclure quelqu’un, clic droit sur son cadre de groupe, puis « Exclure du groupe » (dans un donjon, c’est un vote).`,
      },
      {
        head: 'La recherche de groupe',
        body: `La Recherche de groupe (I, fenêtre « Donjons et raids ») te propose les rôles que ta classe peut tenir, un donjon au hasard ou des donjons choisis. Un donjon s’ouvre ${pl(Q.lockMargin, 'niveau', 'niveaux')} avant son niveau minimum. Une proposition attend ${secs(Q.proposalMs)}. Si le groupe te vote dehors, tu es déserteur pendant ${secs(Q.deserterMs)} et tu perds ${-CONFIG.loot.rep.kicked} de réputation.`,
      },
      {
        head: 'Ta réputation de recherche de groupe',
        body: `Elle démarre à ${CONFIG.player.startRep} ; avec le temps, elle revient vers ${CONFIG.rep.restAt}, de ${CONFIG.rep.decayPerHour} points par heure. Un donjon terminé la fait monter de ${dec(CONFIG.dungeon.clearRep)}, la « Prime du groupe » aussi. Ses rangs : ${ranks.map((r) => `${r.name} (dès ${r.min})`).join(', ')}. Ils changent tous les prix de la ville (provisions, réparations, sacs, montures, entraînements, charte), la patience du groupe au départ et la loyauté de ta guilde.`,
      },
      {
        head: '',
        body: `Exemple : ${worst.name} paie tout en ville ${pc(worst.price - 1)} plus cher ; ${best.name} paie ${pc(1 - best.price)} de moins.`,
      },
      {
        head: 'Les étiquettes des inconnus',
        body: `Chaque inconnu porte au plus ${pl(CONFIG.tags.max, 'étiquette')}, que tu apprends au fil de ses actes. Les membres de ta guilde en ligne rejoignent ta file en priorité une fois la guilde fondée (« Places de guilde »).`,
      },
    ],
  };
}

function guild(): HelpSection {
  const G = CONFIG.guild;
  const lo = G.leaveBelowLoyalty;
  const took = CONFIG.loot.loyalty.tookNeeded;
  const low = lo - took - 2;
  const stays = lo - took;
  const ranks = G.renown.ranks;
  const R = CONFIG.raid;
  const points = EXAMPLE_BOSSES * R.dkp.perBoss;
  return {
    title: 'La guilde',
    parts: [
      {
        head: 'La fonder',
        body: `La charte s’achète au « Registre » de la ville : ${money(G.charter.price)} et ${pl(G.charter.signatures, 'signature')}. Tes recrues d’avant la charte comptent. Dans Aventure, ta règle de recrutement dit qui tu invites toi-même. Les candidats (${G.applicants.max} au plus, un nouveau toutes les ${dur(G.applicants.everyMs)}), les contacts (${G.contacts.max} au plus) et les anciens membres sont dans la fenêtre de la guilde (O).`,
      },
      {
        head: 'La renommée',
        body: `La renommée de la guilde a ses rangs : ${ranks.map((r) => r.name).join(', ')}. Elle plafonne la maîtrise de ceux qui acceptent de la rejoindre. Il n’y a pas de grades parmi les membres : seulement ces rangs de renommée.`,
      },
      {
        head: 'L’essai, la maîtrise, la loyauté',
        body: `Un nouveau membre est à l’essai : « Titulariser » lui donne +${G.trial.promoteLoyalty} de loyauté, « Rejeter » le renvoie sans frais. Sous ${G.warnBelowLoyalty} de loyauté, un membre le dit ; sous ${lo}, il part à son prochain passage. La loyauté bouge avec un donjon terminé (+${CONFIG.dungeon.clearLoyalty}), avec ta réputation de recherche de groupe, et chaque fois que tu remportes par Besoin un objet dont un membre avait besoin. « Évaluer » (${pl(G.audit.slots, 'membre')} à la fois) révèle la maîtrise JcE d’un membre (la JcJ se découvre en combattant des joueurs avec lui sur la route) ; « Entraîner » fait monter la JcE ou la JcJ, au choix, contre de l’or et ${dur(G.training.ms)} d’absence.`,
      },
      {
        head: '',
        body: `Exemple : un membre à ${low} de loyauté fait Besoin et perd le jet contre toi : −${-took}, il tombe à ${low + took}, sous ${lo} : il quitte la guilde à son prochain passage. À ${stays}, il serait resté.`,
      },
      {
        head: 'Le raid',
        body: `Dans l’onglet « Raid » de la fenêtre de la guilde, tu choisis la règle de butin : DKP (chaque boss donne ${R.dkp.perBoss} points aux membres présents ; le gagnant d’un objet en paie ${pc(R.dkp.share)}, ${R.dkp.min} au moins) ou maître du butin (tu gardes l’objet ou tu le donnes).`,
      },
      {
        head: '',
        body: `Exemple : après ${EXAMPLE_BOSSES} boss, un membre a ${points} points ; s’il remporte un objet, il en paie ${Math.max(R.dkp.min, Math.round(points * R.dkp.share))}.`,
      },
    ],
  };
}

function trades(): HelpSection {
  const P = CONFIG.professions;
  const rank = P.ranks;
  return {
    title: 'Métiers',
    parts: [
      {
        head: 'Apprendre un métier',
        body: `Chaque héros peut pratiquer ${pl(P.max, 'métier principal', 'métiers principaux')} : un métier de récolte (Minage, Herboristerie, Dépeçage) ou de fabrication. Tu les apprends à l’onglet « Métiers » de la ville. La Fonderie vient avec le Minage, sans prendre de place.`,
      },
      {
        head: 'Les rangs',
        body: `Un métier monte par rangs : ${rank.map((r) => `${r.name} (jusqu’à ${r.max})`).join(', ')}. Les gisements et les plantes sont des étapes de la route.`,
      },
      { head: '', body: `Exemple : un héros ${rank[0].name} ne dépasse pas ${rank[0].max} de compétence ; il lui faut le rang ${rank[1].name} pour aller jusqu’à ${rank[1].max}.` },
      {
        head: 'Fabriquer',
        body: `La fabrication est une file d’attente (${pl(CONFIG.crafting.queue.entries, 'ligne')} au plus) : tu y ajoutes des recettes dans Fabrication (T), ou avec les boutons ronds du bord gauche de la minimap (un par métier de fabrication pratiqué). Elle se joue en ville, la nuit, jamais pendant ton absence. Les recettes d’une faction s’achètent chez son émissaire, selon ta réputation.`,
      },
      {
        head: 'Commander à la guilde',
        body: `Les membres de ta guilde (et les recrues à l’essai) ont des métiers : leur fiche les montre avant la promotion. Dans Fabrication (T), l’onglet « Guilde » passe commande : tes réactifs partent de tes sacs, sans frais ; l’artisan fabrique quand il est en ligne et libre, avec sa propre recharge, et livre à ta prochaine nuit en ville, même si tu étais absent. Au plus ${CONFIG.artisans.orders.max} commandes, une en cours par artisan. « Plans à confier » donne un patron de tes sacs à l’artisan qui peut l’apprendre. « Suivre » (${pl(CONFIG.artisans.orders.wants, 'recette')} au plus) garde les réactifs de la vente de l’aubergiste.`,
      },
    ],
  };
}

function capLevel(): HelpSection {
  const R = CONFIG.raid;
  const rep = CONFIG.reputation;
  const door = Object.values(rep.attune)[0];
  const seats = Math.max(...Object.keys(R.roles).map(Number));
  const M = CONFIG.mount;
  return {
    title: `Le niveau ${CONFIG.levels.max}`,
    parts: [
      {
        head: 'La Tenue de donjon',
        body: 'À ce niveau, le jeu continue : la Tenue de donjon (« Tenue de donjon » dans la fenêtre du personnage) se complète pièce par pièce dans les donjons.',
      },
      {
        head: 'Les factions de zone',
        body: `Chaque zone a une faction : ${rep.ranks.map((r) => r.name).join(', ')}. Son émissaire vend un tabard dès ${rankOf(rep.ranks, rep.goods.tabard).name} et ses recettes selon ton rang ; à ${rankOf(rep.ranks, rep.goods.discount).name}, la monture rapide de l’écurie coûte ${pc(M.discount)} de moins.`,
      },
      {
        head: 'Les rares et les montures',
        body: `Les monstres rares d’une zone forment une collection : une zone complète donne une bourse et ${thousands(CONFIG.rare.collection.rep)} de réputation auprès de sa faction. Les montures s’achètent aux écuries, dès le niveau ${M.level[0]} pour la première.`,
      },
      {
        head: 'Le raid de la semaine',
        body: `Il demande une guilde fondée et au moins ${pc(R.minGuild)} des places tenues par des membres de la guilde en ligne. Un raid commencé verrouille la semaine ; ${pl(R.tries, 'wipe')} sur un même boss y mettent fin, et les boss tombés restent tombés. La porte de Naxxramas demande en plus un rang de faction.`,
      },
      {
        head: '',
        body: `Exemple : pour un raid de ${seats} places, il faut au moins ${Math.ceil(seats * R.minGuild)} places tenues par ta guilde. La porte de Naxxramas demande d’être ${rankOf(rep.ranks, door.rank).name} avec l’Argent Dawn, et ${money(door.price.honore)} à ce rang (${money(door.price.revere)} à ${rankOf(rep.ranks, 'revere').name}, ${door.price.exalte ? money(door.price.exalte) : 'rien'} à ${rankOf(rep.ranks, 'exalte').name}).`,
      },
    ],
  };
}

function away(): HelpSection {
  const O = CONFIG.offline;
  return {
    title: 'Ton absence',
    parts: [
      {
        head: 'Ce qui est rattrapé',
        body: `Une absence d’au moins ${dur(O.minMs)}, jusqu’à ${dur(O.capMs)}, est rattrapée à ton retour : ton héros joue la zone comme il l’aurait fait. Seul le héros qui était dans le monde en dernier est rattrapé. La fabrication attend ton retour.`,
      },
      {
        head: 'Les donjons en ton absence',
        body: `Une part du temps se passe en donjons au hasard, selon ton habitude de jeu ; un nouveau joueur en passe ${pc(O.dungeons.share)}. Jamais un raid. Tu peux couper cela avec « Donjons en mon absence » dans Aventure (activé par défaut).`,
      },
      { head: '', body: `Exemple : tu pars toute la nuit. Seules ${dur(O.capMs)} d’absence sont rattrapées, et pour un nouveau joueur, environ ${dur(O.capMs * O.dungeons.share)} de ce temps se passe en donjons au hasard.` },
      {
        head: 'Le résumé',
        body: 'À ton retour, la fenêtre « Pendant ton absence » dit ce qui s’est passé, puis « À faire maintenant » liste ce qui attend ton héros.',
      },
    ],
  };
}

function whereToFind(): HelpSection {
  return {
    title: 'Où trouver quoi',
    parts: [
      {
        head: 'Ton héros',
        body: 'Mon historique de butin ? Aventure (A), onglet « Butin ».\nMa réputation auprès des factions ? Personnage (C), « Réputations ».\nMa réputation de recherche de groupe ? Personnage (C), ligne « Réputation ».\nMes métiers ? Livre de sorts (K), onglet « Métiers », ou Fabrication (T).\nLes réglages de mes sorties ? Aventure (A), onglet « Règles ».',
      },
      {
        head: 'Ta guilde et ton groupe',
        body: 'Pourquoi un membre est parti ? Le canal de guilde, et sa loyauté dans son profil (O).\nLes talents d’un coéquipier ? Clic droit sur son cadre, « Inspecter ».',
      },
      {
        head: 'Le monde',
        body: 'Les rares d’une zone ? Carte du monde (M).\nLes nouveautés du jeu ? Menu du jeu (Échap), « Nouveautés ».',
      },
      { head: '', body: 'Exemple : tu te demandes pourquoi un membre a quitté la guilde. Ouvre la fenêtre de la guilde (O) : sa loyauté est dans son profil, et le canal de guilde dit ce qu’il a écrit en partant.' },
      { head: '', body: HELP_NOTE },
    ],
  };
}

/** The thirteen sections of the Aide window, in the order of its list (what the game plays: the world and CONFIG are read here). */
export function helpSections(c: Content): HelpSection[] {
  return [begin(c), outings(c), town(), fight(c), quests(), loot(), groups(), guild(), trades(), capLevel(), away(), whereToFind(), { title: 'Conseils', parts: [], kind: 'tips' }];
}
