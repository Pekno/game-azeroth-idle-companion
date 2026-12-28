import { tr } from '../../i18n/index.ts';
import type { GROUP_TIPS } from '../../save/sanitize/tips.ts';
import { CONFIG } from '../../sim/config.ts';
import { bgWaitText } from '../bg-model.ts';
import type { Target } from '../tour.ts';
import type { App } from '../types.ts';
import { GROUP_LEVEL } from '../unlocks.ts';
import { renderWin } from '../windows.ts';
import { all, lockedWin, onWin, shown, type Lesson, type Stage } from './kit.ts';

/* « À plusieurs » : the invitations, the finder, the dungeons, the battlegrounds. */

const secs = (ms: number): number => Math.round(ms / 1000);
const mins = (ms: number): number => Math.round(ms / 60_000);

/** The finder open on a tab for a step (Aide's replay opens it); the tab the player was on, and the window, come back at the end. */
function finderOn(app: App, stage: Stage, tab: App['ui']['cat']): () => void {
  return () => {
    stage.open('wLfg');
    const was = app.ui.cat;
    stage.change(
      () => {
        app.ui.cat = tab;
        renderWin(app, 'wLfg');
      },
      () => {
        app.ui.cat = was;
        if (app.ui.win === 'wLfg') renderWin(app, 'wLfg');
      },
    );
  };
}

/** The invitation's popup, found by its « Accepter » button. */
const invitePop: Target = () => document.querySelector('#zacc')?.closest('.pop') ?? null;
/** A proposal is up (the dungeon's or the battleground's). */
const proposalUp = (): boolean => shown('#pin');
/** The hero is in a dungeon (never a raid). */
const inDungeon = (app: App): boolean => app.game.mode === 'dungeon' && !!app.game.run && !app.game.run.raid;
/** The hero is in a battleground match with its score lines drawn. */
const inMatch = (app: App): boolean => app.game.mode === 'bg' && !!app.game.match && shown('#bgScore');

export const GROUPS: Record<(typeof GROUP_TIPS)[number], Lesson> = {
  group: {
    title: tr('Une invitation'),
    about: tr('Un aventurier de la route peut t’inviter dans son groupe pour une quête : tu acceptes ou tu refuses, ou ta règle d’invitation, dans Aventure (A), répond pour toi.'),
    on: () => shown('#zacc'),
    knownBy: ['acceptInvite', 'declineInvite'],
    tour: (_app, stage) => ({
      live: invitePop,
      steps: [
        {
          lit: [invitePop],
          text: tr`Un aventurier t’invite dans son groupe pour une de tes quêtes. *Accepter* te fait entrer, Refuser le renvoie sur sa route. Tu as ${secs(CONFIG.zone.encounter.answerMs)} s pour répondre.`,
          demo: { point: ['#zacc'] },
          when: () => shown('#zacc'),
        },
        {
          text: tr`Sur la route, un aventurier peut t’inviter dans son groupe pour une quête. Une fenêtre te laisse ${secs(CONFIG.zone.encounter.answerMs)} s pour *Accepter* ou Refuser : sans réponse, c’est refusé.`,
          when: () => !shown('#zacc'),
        },
        {
          lit: ['[data-dd="zinv"]'],
          text: tr('*Ensuite* règle ta réponse aux invitations suivantes : Je décide, Tout accepter, Tanks et soigneurs seulement, Tout refuser. Pour celle-ci, ce sont les boutons.'),
          demo: { point: ['[data-dd="zinv"]'] },
          when: () => shown('#zacc'),
        },
        {
          // Aide's replay opens Aventure on its rules; the window comes back closed at the end.
          before: () => stage.open('wAdv'),
          lit: ['[data-dd="advInv"]'],
          text: tr('Cette règle se change aussi dans Aventure (A), « Les rencontres » : *Je décide* te montre chaque invitation, les autres répondent à ta place.'),
          demo: { point: ['[data-dd="advInv"]'] },
          when: () => !shown('#zacc'),
        },
        // (Lit while the popup is up: an unlit step's bubble sits mid-screen, over the buttons the player is about to use.)
        ...[true, false].map((up) => ({
          ...(up ? { lit: [invitePop] } : {}),
          text: tr`Dans le groupe (toi compris, ${CONFIG.zone.party.max} au plus), l’*XP* des monstres se partage, pas celle des quêtes. Clic droit sur un cadre de groupe : inspecter, profil, exclure.`,
          when: () => shown('#zacc') === up,
        })),
      ],
    }),
  },
  wLfg: {
    title: tr('Recherche de groupe (I)'),
    about: tr('La Recherche de groupe inscrit ton héros à un donjon : tu coches un rôle, tu choisis le type, tu cherches. Il continue ses quêtes pendant que la file cherche.'),
    on: (app) => onWin('wLfg')(app) && app.ui.cat === 'dj',
    locked: lockedWin('wLfg'),
    tour: (app, stage) => ({
      steps: [
        {
          before: finderOn(app, stage, 'dj'),
          lit: ['#wLfg'],
          text: tr`La Recherche de groupe (I) s’ouvre au niveau ${GROUP_LEVEL}. Ici, des *donjons* contre des monstres ; se battre contre des joueurs, c’est l’onglet Champs de bataille.`,
          demo: { point: ['.ftab[data-c="bg"]'] },
        },
        {
          lit: ['#roles', '.ltype'],
          text: tr('Coche ton *rôle* : tank, soigneur ou dégâts, parmi ceux que ta classe peut tenir. Puis le type : un donjon aléatoire, ou des donjons que tu coches dans la liste.'),
          demo: { point: ['#roles .role:not(.no)', '[data-dd="ftype"]'] },
        },
        {
          lit: ['#find', '[data-opt="auto"]'],
          text: tr('*Rechercher un groupe* ferme la fenêtre : la file cherche, ton héros continue ses quêtes. Accepter automatiquement les propositions l’y fait entrer sans clic.'),
          demo: { point: ['#find'] },
        },
        {
          lit: ['.mini'],
          text: tr('Une fois inscrit, un *œil* apparaît contre la minimap, avec les rôles déjà trouvés. Survole-le pour l’attente, clic droit pour quitter la file, clic pour rouvrir la recherche.'),
        },
      ],
    }),
  },
  ready: {
    title: tr('Ton groupe est prêt'),
    about: tr('Quand la file a trouvé un groupe, une fenêtre te laisse un court délai pour Entrer. Un délai raté annule la file : l’acceptation automatique l’évite.'),
    on: proposalUp,
    tour: (app) => {
      // The battleground's proposal is shorter than the dungeon's; Aide's replay, with none up, says the dungeon's.
      const ms = app.game.queue?.phase !== 'prop' && app.game.bgQueue?.phase === 'prop' ? CONFIG.bg.queue.proposalMs : CONFIG.queue.proposalMs;
      return {
        live: '.pready',
        steps: [
          {
            lit: ['.pready'],
            text: tr`Ton groupe est prêt : *Entrer* t’y emmène. Tu as ${secs(ms)} s, et la barre au bas de l’image se vide. Le jeu attend pendant cette leçon.`,
            demo: { point: ['#pin'] },
            when: proposalUp,
          },
          {
            text: tr`Quand la file trouve un groupe, la fenêtre « Ton groupe est prêt » s’ouvre : *Entrer* t’y emmène. Tu as ${secs(ms)} s, même si une autre fenêtre est ouverte.`,
            when: () => !proposalUp(),
          },
          ...[true, false].map((up) => ({
            ...(up ? { lit: ['.pready'] } : {}),
            text: tr('Un délai raté *annule* la file et ta place est perdue : coche Accepter automatiquement les propositions pour l’éviter. Si c’est un autre joueur qui refuse, tu retournes en file, ta priorité gardée.'),
            when: () => proposalUp() === up,
          })),
        ],
      };
    },
  },
  dungeon: {
    title: tr('Le donjon'),
    about: tr('Dans un donjon, ton groupe de cinq se bat tout seul contre les packs et les boss. Les cadres, le panneau et le compteur de dégâts te disent où il en est.'),
    on: (app) => inDungeon(app) && all('#party .pf:not(.pet)').length >= (app.game.run?.dungeon.size ?? 5) - 1 && shown('#meter'),
    tour: (app) => ({
      steps: [
        {
          text: tr('Dans un donjon, ton groupe s’affiche à gauche, le panneau du donjon et le compteur de dégâts à droite. Ton héros se bat *tout seul* : toi, tu réponds aux jets de butin.'),
          when: () => !inDungeon(app),
        },
        {
          lit: ['#party'],
          text: tr('Les *cadres* à gauche sont ton groupe : la vie et l’énergie de chacun. Clic droit sur l’un d’eux : inspecter, voir son profil, ou voter pour l’exclure.'),
          when: () => inDungeon(app),
        },
        {
          lit: ['#tracker'],
          text: tr('Le panneau compte les combats et les boss vaincus. Plus bas, la *patience* du groupe : un Besoin abusif la fait baisser, et trop bas, le groupe vote pour t’exclure.'),
          when: () => inDungeon(app),
        },
        {
          lit: ['#meter'],
          text: tr('Le *compteur* classe chaque membre, toi en repère (« Toi ») : onglet Dégâts ou Soins. Il montre qui porte le groupe.'),
          demo: { point: ['#meter [data-mt="heal"]', '#meter [data-mt="dmg"]'] },
          when: () => inDungeon(app) && shown('#meter'),
        },
        {
          text: tr('Un donjon se joue jusqu’au bout : ton héros n’en sort pas en route. Au coffre final, un *bilan* dit ce que tu as gagné ; Aventure (A) garde les objets reçus dans son onglet Butin.'),
        },
      ],
    }),
  },
  rolls: {
    title: tr('Les jets de butin'),
    about: tr('Quand un objet tombe pour le groupe, tu réponds Besoin, Cupidité ou Passer. Un Besoin sur ce qui n’est pas pour toi coûte de la patience et de la réputation.'),
    on: () => shown('#rolls .roll [data-c]'),
    tour: () => ({
      live: '#rolls',
      steps: [
        {
          lit: ['#rolls .roll'],
          text: tr`Un objet est à jouer aux dés : *Besoin* si tu peux le porter et qu’il t’améliore, Cupidité si tu le veux quand même, Passer sinon. Sans réponse en ${secs(CONFIG.loot.rollMs)} s, tu passes.`,
          demo: { point: ['#rolls [data-c="need"]', '#rolls [data-c="greed"]', '#rolls [data-c="pass"]'] },
          when: () => shown('#rolls .roll [data-c]'),
        },
        {
          text: tr`Quand un objet tombe pour le groupe, une fenêtre te laisse ${secs(CONFIG.loot.rollMs)} s pour répondre : *Besoin* l’emporte sur Cupidité, et Passer le laisse aux autres.`,
          when: () => !shown('#rolls .roll [data-c]'),
        },
        {
          text: tr('Un Besoin sur un objet qui n’est pas pour toi coûte de la *patience* au groupe et de la réputation. Le coût s’écrit sur le cadre. Trop abuser : le groupe vote pour t’exclure.'),
        },
        {
          text: tr('Dans Aventure (A), *Jets automatiques* répond à ta place : Je décide, Honnête (Besoin seulement sur une amélioration) ou Agressif.'),
        },
      ],
    }),
  },
  'wLfg.bg': {
    title: tr('Champs de bataille'),
    about: tr('L’onglet Champs de bataille inscrit ton héros à un match contre d’autres joueurs, dans ta tranche de niveaux. Il peut aussi être inscrit à un donjon en même temps.'),
    on: (app) => onWin('wLfg')(app) && app.ui.cat === 'bg',
    locked: lockedWin('wLfg'),
    tour: (app, stage) => ({
      steps: [
        {
          before: finderOn(app, stage, 'bg'),
          lit: ['.ftabs'],
          text: tr('*Champs de bataille* : se battre contre d’autres joueurs, sans monstres. Pour des monstres et leur butin, c’est l’onglet Donjons.'),
          demo: { point: ['.ftab[data-c="dj"]'] },
        },
        {
          lit: ['.lband', '#fpanel'],
          text: tr('Chaque champ a ses niveaux. Tu joues dans ta *tranche* de niveaux, écrite en haut. Si tu es trop bas, le bouton dit le niveau requis.'),
          demo: { point: [() => all('#fpanel .bgr')[0] ?? null] },
        },
        {
          lit: ['#find'],
          text: tr`*Rejoindre la file* : attente de ${bgWaitText()}, puis une proposition à accepter. Tu peux être inscrit à un donjon en même temps, les deux files tournent ensemble.`,
          demo: { point: ['#find'] },
        },
        {
          lit: ['.mini'],
          text: tr('Une fois inscrit, l’*œil* contre la minimap montre chaque file : survole-le pour l’attente, clic droit pour quitter l’une des deux. Si deux propositions arrivent, celle du donjon passe d’abord.'),
        },
      ],
    }),
  },
  bg: {
    title: tr('Le champ de bataille'),
    about: tr('Dans un match, deux camps se disputent des bases ou des drapeaux. Ton héros joue seul : tu lui donnes des ordres sur la carte, et l’honneur gagné compte pour ton grade.'),
    on: inMatch,
    tour: (app) => ({
      steps: [
        {
          lit: ['#bgScore'],
          text: tr('Les lignes du haut donnent le *score* de chaque camp : bases et ressources, ou drapeaux, ou tours et général. Pendant la préparation, elles comptent jusqu’aux portes.'),
          when: () => inMatch(app),
        },
        {
          text: tr('Dans un champ de bataille, deux camps se disputent des bases ou des drapeaux. Ton héros joue seul : la carte te laisse lui donner un ordre, et l’*honneur* gagné compte pour ton grade.'),
          when: () => !inMatch(app),
        },
        {
          lit: ['#wBg'],
          text: tr('La carte montre les bases et les joueurs. Un clic sur une base est un *ordre* (attaquer ou défendre), un second clic l’annule. Sans ordre, ton héros choisit seul.'),
          when: () => shown('#wBg'),
        },
        {
          lit: ['[data-bgmap-scores]'],
          text: tr('Une victoire donne des *marques d’honneur* (à échanger chez l’intendant, en ville) et de l’honneur, pour ton grade (Personnage (C), onglet Honneur).'),
          demo: { point: ['[data-bgmap-scores]'] },
          when: () => shown('[data-bgmap-scores]'),
        },
        {
          lit: ['[data-bgmap-quit]'],
          text: tr`*Quitter…* te rend déserteur ${mins(CONFIG.bg.deserterMs)} min : pas de nouveau champ de bataille avant. Laisse ton héros finir le match.`,
          when: () => shown('[data-bgmap-quit]'),
        },
      ],
    }),
  },
  'wLfg.raid': {
    title: tr('Raids'),
    about: tr('L’onglet Raids lance le raid de la semaine avec ta guilde : une tentative par semaine, chaque boss vaincu le reste jusqu’à la suivante.'),
    on: (app) => onWin('wLfg')(app) && app.ui.cat === 'raid',
    locked: lockedWin('wLfg'),
    tour: (app, stage) => {
      const raids = app.game.content.raids;
      const sizes = [...new Set(raids.map((r) => r.size))].sort((a, b) => a - b).join(tr(' ou '));
      const level = Math.min(...raids.map((r) => r.minLevel));
      return {
        steps: [
          {
            before: finderOn(app, stage, 'raid'),
            lit: ['.rintro'],
            text: tr`Un *raid* se fait avec ta guilde, au niveau ${level} : ${sizes} joueurs, une tentative par semaine. Chaque boss vaincu le reste jusqu’à la semaine prochaine.`,
          },
          {
            lit: ['.rcard'],
            text: tr('Chaque carte dit le verrou de la semaine, la préparation (équipement, places tenues par ta guilde) et *Lancer le raid*. Si c’est grisé, la raison est écrite à côté.'),
            demo: { point: ['[data-raidgo]'] },
          },
          {
            text: tr('Il faut une *guilde* fondée et assez de membres en ligne : les inconnus prennent les places vides. Le calendrier de la Guilde (O) peut aussi prévoir un soir de raid.'),
          },
        ],
      };
    },
  },
};
