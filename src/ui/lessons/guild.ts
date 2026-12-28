import { locale, tr } from '../../i18n/index.ts';
import type { GUILD_TIPS } from '../../save/sanitize/tips.ts';
import { CONFIG } from '../../sim/config.ts';
import { charterPrice } from '../../sim/guild.ts';
import { durationText, money } from '../../sim/text.ts';
import { tzAt } from '../calendar.ts';
import { closeInspect, inspectedName, inspectOpen, inspectPage, openInspect } from '../inspect.ts';
import { cellOf, dayIndex, dayKey, dayState, defaultDay, keyOfIndex } from '../calendar-model.ts';
import type { Target } from '../tour.ts';
import { guildAvailable } from '../trade-orders.ts';
import type { App, UiState } from '../types.ts';
import { GROUP_LEVEL } from '../unlocks.ts';
import { renderWin } from '../windows.ts';
import { all, lockedWin, onWin, shown, type Lesson, type Stage } from './kit.ts';

/* « La guilde » : founding one, its members, the recruits, the calendar. */

const LIST = '#wGuild .qscroll.glist';
const PANE = '#wGuild .qscroll.gpane';
const INFO = '#wGuild .ginfo';
const GUILD_BTN = '#micro .mbtn[data-w="wGuild"]';
const TOWN_TAB = '#wTown [data-tab="guild"]';
const POP = '#pops .nightpop';

const pct = (x: number): string => x.toLocaleString(locale(), { style: 'percent' });
const founded = (app: App): boolean => app.game.player.guild.founded;

/** The nth button of the Guilde window's foot band (the roster's: Emmener, Évaluer, Inspecter, Exclure, Fermer; the recruit tab's: Inviter, Oublier…). */
const foot = (n: number): Target => () => all('#wGuild .qpb:not(.inl)')[n] ?? null;

/** The first element a selector matches, else the fallback's (a list with nobody in it still has its box). */
const first = (sel: string, fallback: string): Target => () => all(sel)[0] ?? document.querySelector(fallback);

/** On this tab of the Guilde window. */
const onTab = (tab: UiState['guildTab']) => (app: App): boolean => onWin('wGuild')(app) && app.ui.guildTab === tab;

/** Why Aide cannot replay a lesson of a guild that does not exist yet. */
const lockedFounded = (app: App): string | null => (founded(app) ? lockedWin('wGuild')(app) : tr('Une fois ta guilde fondée'));

/** Opens the Guilde window on a tab, with the UI state a step needs; the lesson's end puts the player's own view back. */
function guildAt(app: App, stage: Stage, tab: UiState['guildTab'], ui: Partial<UiState> = {}): void {
  stage.open('wGuild');
  const want: Record<string, unknown> = { guildTab: tab, ...ui };
  const was: Record<string, unknown> = {};
  for (const k of Object.keys(want)) was[k] = (app.ui as unknown as Record<string, unknown>)[k];
  const draw = (): void => {
    if (app.ui.win === 'wGuild') renderWin(app, 'wGuild');
  };
  stage.change(
    () => {
      Object.assign(app.ui, want);
      draw();
    },
    () => {
      Object.assign(app.ui, was);
      draw();
    },
  );
}

/** The calendar tab as the player's own click on it shows it. */
const CAL_FRESH: Partial<UiState> = { calMonth: null, calDay: null, calView: 'day' };

/** The first free day after today: the one a replay plans on. */
function freeDay(app: App): string | null {
  const g = app.game;
  const now = g.clock;
  if (!founded(app) || !now) return null;
  const tz = tzAt(now);
  const today = dayIndex(dayKey(now, tz));
  for (let i = 1; i < CONFIG.calendar.aheadDays; i++) {
    const key = keyOfIndex(today + i);
    if (dayState(g.player.calendar.events, key, now, tz) === 'free') return key;
  }
  return null;
}

/** The day the calendar's pane shows: the picked one, else the one the tab opens on. */
function pickedDay(app: App): string {
  const now = app.game.clock;
  return app.ui.calDay ?? defaultDay(app.game.player.calendar.events, now, tzAt(now));
}

/** The picked day carries an event that has not been played or missed. */
function eventShown(app: App): boolean {
  const g = app.game;
  if (!founded(app) || !g.clock || app.ui.calView !== 'day') return false;
  const day = pickedDay(app);
  const ev = cellOf(g.player.calendar.events, day);
  return !!ev && !ev.done && !ev.missed;
}

const PROFILE_BTN = '#wGuild [data-inspect-tab="profile"]';
const PROFILE_LIST = '#wInspect .iprolist';

/** The contacts, candidates and former members: those the recruit tab's pane shows. */
const contactsOf = (app: App): Array<{ name: string }> => {
  const gd = app.game.player.guild;
  return [...(founded(app) ? gd.applicants : []), ...[...gd.contacts].reverse(), ...gd.former];
};

/**
 * Whose profile the lesson shows: the one already open on the Profil tab, else the one picked in the window's tab, else the first member or contact.
 * `tab` is the Guilde tab whose pane holds their « Profil complet », null for a stranger of the group (no pane).
 */
function profileOf(app: App): { name: string | null; tab: 'roster' | 'recruit' | null } {
  const isMember = (n: string | null | undefined): boolean => !!n && !!app.game.member(n);
  const isContact = (n: string | null | undefined): boolean => !!n && contactsOf(app).some((c) => c.name === n);
  const open = inspectPage() === 'profile' ? inspectedName() : null;
  if (open) return { name: open, tab: isMember(open) ? 'roster' : isContact(open) ? 'recruit' : null };
  const { guildSel, recruitSel, guildTab } = app.ui;
  const picked = (guildTab === 'recruit' ? [recruitSel, guildSel] : [guildSel, recruitSel]).find((n) => isMember(n) || isContact(n));
  const name = picked ?? app.game.members[0]?.name ?? contactsOf(app)[0]?.name ?? null;
  return { name, tab: isMember(name) ? 'roster' : name ? 'recruit' : null };
}

/** The Inspect window on their Profil tab; the lesson's end puts back what the player had. */
function profileAt(app: App, stage: Stage, name: string): void {
  const was = inspectedName();
  const page = inspectPage();
  stage.change(
    () => openInspect(app, name, 'profile'),
    () => (was && page ? openInspect(app, was, page) : closeInspect()),
  );
}

const upcoming = (app: App): boolean => app.game.player.calendar.events.some((e) => !e.done && !e.missed);

export const GUILD: Record<(typeof GUILD_TIPS)[number], Lesson> = {
  'town.guild': {
    title: tr('Le registre des guildes'),
    about: tr('Le Registre de la ville fonde ta guilde avec une charte et des signatures, puis la fait grandir. La guilde s’ouvre avec les donjons.'),
    on: (app) => app.ui.townTab === 'guild' && shown('#wTown'),
    tour: (app) => {
      const S = CONFIG.guild.charter.signatures;
      const ok = founded(app);
      return {
        steps: [
          {
            text: tr`La guilde s’ouvre au niveau ${GROUP_LEVEL}, avec les donjons : c’est là que tu croises ceux que tu recruteras. Le *Registre* de la ville la fonde, puis la fait grandir.`,
          },
          {
            lit: [TOWN_TAB],
            text: ok
              ? tr('Au *Registre*, tu fais grandir ta guilde : plus de membres, et des places de groupe pour qu’ils t’accompagnent en donjon.')
              : tr`Au *Registre*, la nuit en ville : une guilde se fonde avec une charte (${money(charterPrice(app.game))}) et ${S} signatures. Ces signatures sont celles de tes recrues.`,
            when: () => shown(TOWN_TAB),
          },
          {
            lit: ok ? ['#wTown [data-act="buyTier"]', '#wTown [data-act="buyPlace"]'] : ['#wTown [data-act="charter"]'],
            text: ok
              ? tr('*Agrandir* augmente le nombre de membres. Chaque place de groupe fait venir un membre en ligne avec toi en donjon, à la place d’un inconnu.')
              : tr`Une fois les ${S} signatures et l’or réunis, *Acheter* fonde la guilde : tes recrues en sont les premiers membres, et tu choisis son nom.`,
            demo: { point: [ok ? '#wTown [data-act="buyTier"]' : '#wTown [data-act="charter"]'] },
            when: () => shown(ok ? '#wTown [data-act="buyTier"]' : '#wTown [data-act="charter"]'),
          },
          {
            lit: [GUILD_BTN],
            text: tr('Tes recrues et tes contacts sont dans *Guilde (O)* : c’est de là que tu invites ceux qui signeront la charte.'),
            when: () => !ok && shown(GUILD_BTN),
          },
        ],
      };
    },
  },
  recruitOffer: {
    title: tr('Recruter un coéquipier'),
    about: tr('Quand un compagnon de route te quitte, tu peux lui proposer ta guilde. Il peut refuser ; sinon il reste dans tes contacts.'),
    on: () => shown('#zrec'),
    tour: (app) => ({
      live: () => document.querySelector('#zrec')?.closest('.pop') ?? null,
      steps: [
        { text: tr('Quand un compagnon de route te quitte, tu peux lui proposer ta guilde : c’est ainsi qu’on fait ses *recrues*. Il peut refuser.') },
        {
          lit: ['#zrec', '#znope'],
          text: tr`*${founded(app) ? tr('Inviter dans la guilde') : tr('Recruter')}* lui fait la proposition. « Non merci » le laisse partir, mais il reste dans tes contacts pour plus tard.`,
          demo: { point: ['#zrec'] },
          when: () => shown('#zrec'),
        },
        {
          text: tr('Ceux que tu ne recrutes pas, et ceux croisés en donjon, sont dans l’onglet *Recrutement* de la fenêtre Guilde (O). Le réglage « Recrutement » d’Aventure (A) peut inviter à ta place.'),
        },
      ],
    }),
  },
  wGuild: {
    title: tr('Guilde (O)'),
    about: tr('La fenêtre Guilde liste tes membres, ou tes recrues avant la charte : leur classe, leur niveau, leur équipement, leur maîtrise et leur loyauté.'),
    on: onTab('roster'),
    locked: lockedWin('wGuild'),
    tour: (app, stage) => {
      const S = CONFIG.guild.charter.signatures;
      const ok = founded(app);
      return {
        steps: [
          {
            before: () => guildAt(app, stage, 'roster'),
            lit: ['#wGuild .ghead'],
            text: ok
              ? tr('Ta guilde : son nom (tu peux le changer), ses membres en ligne et sa *Renommée*. Elle vit sans toi : ses membres jouent seuls, sans ordres à leur donner, et montent en niveau.')
              : tr`*Guilde en projet* : tes recrues attendent ici la charte. Il en faut ${S}, achetée au Registre de la ville, la nuit à l’auberge.`,
          },
          {
            lit: [LIST],
            text: tr('Une ligne par membre : classe, niveau, équipement, *maîtrise* et loyauté. Un clic sur un en-tête trie la liste.'),
            demo: { point: [first('#wGuild .fcol', LIST)] },
          },
          {
            lit: [LIST, PANE],
            text: tr('*Clique un membre* : son profil s’ouvre à droite et les boutons du bas agissent sur lui. Sans personne de choisi, le volet montre la carte de la guilde.'),
            demo: { point: [first('#wGuild .grow[data-gsel]', LIST)] },
          },
          {
            lit: [INFO],
            text: ok
              ? tr('En bas, tes *places de groupe* : chacune fait venir un membre en ligne avec toi en donjon, à la place d’un inconnu. Elles s’achètent au Registre de la ville. Puis le filtre de métier.')
              : tr('En bas : ce qu’il faut pour fonder la guilde, et un filtre de *métier*. Tes recrues t’accompagnent en zone, pas en donjon, avant la charte.'),
          },
        ],
      };
    },
  },
  'wGuild.member': {
    title: tr('Gérer un membre'),
    about: tr('Un clic sur un membre ouvre son profil. Évaluer révèle sa maîtrise, Emmener en fait ton compagnon, Exclure le renvoie.'),
    on: (app) => onTab('roster')(app) && !!app.ui.guildSel,
    locked: lockedWin('wGuild'),
    tour: (app, stage) => {
      const ok = founded(app);
      const G = CONFIG.guild;
      return {
        steps: [
          {
            before: () => guildAt(app, stage, 'roster', { guildSel: app.ui.guildSel ?? (app.game.members.find((m) => m.trial) ?? app.game.members[0])?.name ?? null }),
            lit: [PANE],
            text: tr`Le volet montre son état, sa *loyauté* (sous ${G.leaveBelowLoyalty}, il quitte la guilde) et sa maîtrise. Le reste est dans « *Profil complet* ».`,
          },
          {
            lit: [PANE],
            text: tr('Sa *maîtrise* est cachée : JcE (donjon, raid), et JcJ dans « Profil complet ». Tu l’apprends en jouant avec lui : « ? », un mot, une fourchette, puis le chiffre.'),
          },
          {
            lit: [foot(1)],
            text: tr`*Évaluer* (${G.audit.slots} à la fois) : tu apprends sa maîtrise en jouant avec lui, sur la route, en donjon ou en raid. « Arrêter l’évaluation » garde ce que tu sais.`,
            demo: { point: [foot(1)] },
          },
          {
            lit: [foot(0), foot(3)],
            text: tr`*Emmener* en fait ton compagnon : il te suit sur la route${ok ? tr(' et passe le premier pour tes places de groupe en donjon. « Exclure » le renvoie et coûte de la Renommée, sauf mauvaise étiquette vue.') : tr('. « Retirer » le renvoie, sans frais.')}`,
            demo: { point: [foot(0)] },
          },
          {
            lit: [PANE],
            text: ok
              ? tr`Un nouveau arrive *à l’essai* : son profil propose « Titulariser » (membre, +${G.trial.promoteLoyalty} de loyauté) ou « Rejeter », gratuit. Il n’y a pas d’autre rang. « Entraîner » améliore la maîtrise d’un membre contre de l’or et ${durationText(G.training.ms)}.`
              : tr('Avant la charte, tes recrues sont des *signataires* : une fois la guilde fondée, les nouveaux arrivent à l’essai et tu les titularises ou les rejettes.'),
          },
        ],
      };
    },
  },
  'wGuild.renown': {
    title: tr('La Renommée de la guilde'),
    about: tr('La Renommée de la guilde monte avec ses donjons, ses raids et ses batailles. Son rang décide qui accepte de la rejoindre ; son orientation, JcE ou JcJ, ce que chaque activité rapporte.'),
    // Its moment: the guild has earned its first points; the window opens by itself for the lesson.
    due: (app) => founded(app) && app.game.player.guild.renown >= 1,
    locked: lockedWin('wGuild'),
    tour: (app, stage) => ({
      steps: [
        {
          before: () => guildAt(app, stage, 'roster', { guildSel: null }),
          lit: ['#wGuild .grenown'],
          text: tr('La *Renommée* de ta guilde monte avec ses donjons, ses raids et ses batailles gagnés. Son rang décide quels joueurs acceptent de la rejoindre.'),
        },
        {
          lit: [PANE],
          text: tr('Son *orientation* vient de ce que font tes membres titulaires et toi : JcE, hybride ou JcJ. Elle règle ce que rapporte chaque activité à la Renommée.'),
        },
        {
          lit: [() => all('#wGuild .gpane .pblock').find((b) => b.textContent?.includes(tr('Comment elle bouge'))) ?? document.querySelector(PANE)],
          text: tr('« *Comment elle bouge* » chiffre chaque gain et chaque perte : donjon, boss de raid, bataille gagnée, abandon, départ en colère.'),
        },
      ],
    }),
  },
  'wGuild.recruit': {
    title: tr('Le recrutement'),
    about: tr('L’onglet Recrutement liste les candidats et les contacts, ceux que tu as croisés en donjon ou sur la route. Tu en choisis un, tu lis son verdict, tu l’invites.'),
    on: onTab('recruit'),
    locked: lockedWin('wGuild'),
    tour: (app, stage) => {
      const ok = founded(app);
      const gd = app.game.player.guild;
      const pick = (ok ? gd.applicants : []).concat([...gd.contacts].reverse())[0]?.name ?? null;
      return {
        steps: [
          {
            before: () => guildAt(app, stage, 'recruit', { recruitSel: app.ui.recruitSel ?? pick }),
            lit: [LIST],
            text: ok
              ? tr`Ici, ceux que tu as croisés : en haut les *candidats*, qui cherchent une guilde (un nouveau toutes les ${durationText(CONFIG.guild.applicants.everyMs)} parmi tes contacts), puis tes contacts.`
              : tr('Ici, ceux que tu as croisés en zone ou en donjon sont tes *contacts* : les coéquipiers déjà en guilde n’y sont pas.'),
            demo: { point: [first('#wGuild .grow[data-rsel]', LIST)] },
          },
          {
            lit: [PANE],
            text: tr('Choisis quelqu’un : à droite, où tu l’as croisé et le *verdict* (oui, un pourcentage, ou ce qui fera refuser). « Profil complet » montre le reste.'),
          },
          {
            lit: [foot(0)],
            text: tr`*${ok ? tr('Inviter à l’essai') : tr('Inviter')}* fait la demande : la réponse tombe au chat. « Oublier » retire un contact, « Inspecter » montre son équipement.`,
            demo: { point: [foot(0)] },
          },
          {
            lit: [INFO],
            text: tr('Un refus dit pourquoi : *Renommée* trop basse, guilde pleine, ou « a décliné » (pas redemandé tout de suite). Le réglage « Recrutement » d’Aventure (A) invite à ta place.'),
          },
        ],
      };
    },
  },
  'wInspect.profile': {
    title: tr('Le profil d’un joueur'),
    about: tr('« Profil complet » ouvre l’onglet Profil d’Inspecter : tout ce que tu sais d’un membre, d’une recrue, d’un contact ou d’un inconnu du groupe.'),
    on: () => shown(PROFILE_BTN) || (inspectOpen() && inspectPage() === 'profile'),
    locked: (app) => lockedWin('wGuild')(app) ?? (app.game.members.length || contactsOf(app).length ? null : tr('Quand tu as une recrue')),
    tour: (app, stage) => {
      const { name, tab } = profileOf(app);
      return {
        steps: [
          {
            before: () => guildAt(app, stage, tab!, tab === 'roster' ? { guildSel: name } : { recruitSel: name }),
            lit: [PROFILE_BTN],
            text: tr('Le volet garde ce dont ses boutons ont besoin. « *Profil complet* » ouvre tout le reste, dans la fenêtre Inspecter.'),
            demo: { point: [PROFILE_BTN] },
            when: () => !!tab,
          },
          {
            before: () => profileAt(app, stage, name!),
            lit: ['#wInspect .iprohead'],
            text: tr`En haut, qui c’est pour toi. Pour un membre, sa *loyauté* : sous ${CONFIG.guild.leaveBelowLoyalty}, il quitte la guilde.`,
          },
          {
            lit: [() => all(`${PROFILE_LIST} .pblock`).find((b) => b.textContent?.includes(tr('Évaluation'))) ?? document.querySelector(PROFILE_LIST)],
            text: tr('Pourquoi l’ouvrir : l’*évaluation* d’un membre révèle sa maîtrise, l’entraînement l’améliore, et sa loyauté dit s’il restera pour en profiter.'),
          },
          {
            lit: ['#wInspect .ftabs'],
            text: tr('*Personnage*, *Talents* et *Profil* : ici, tu regardes seulement. Les boutons qui agissent restent dans la fenêtre Guilde.'),
          },
        ],
      };
    },
  },
  'wGuild.calendar': {
    title: tr('Le calendrier'),
    about: tr('Le calendrier de la guilde planifie des soirées de raid ou de champ de bataille, en heure réelle. Un jour avec un événement montre qui viendra ; les DKP règlent le butin.'),
    on: onTab('calendar'),
    locked: lockedWin('wGuild'),
    tour: (app, stage) => {
      const ok = founded(app);
      const R = CONFIG.raid;
      return {
        steps: [
          {
            before: () => guildAt(app, stage, 'calendar', stage.replay ? CAL_FRESH : {}),
            lit: [ok ? LIST : PANE],
            text: ok
              ? tr('Le *calendrier* de ta guilde, en heure réelle : un mois, une case par jour. Un raid ou un champ de bataille planifié montre son image sur sa case.')
              : tr('Le *calendrier* sert à planifier des soirées de raid où ta guilde vient avec toi. Fonde-la d’abord, au Registre de la ville.'),
          },
          {
            lit: [LIST, PANE],
            text: tr('Clique un *jour* : le volet montre son événement s’il y en a un, ses inscrits, le verrou de la semaine, et le compte rendu une fois la soirée passée.'),
            demo: { point: [first('#wGuild .calc.today, #wGuild .calc', LIST)] },
          },
          {
            lit: ['#wGuild .calfoot'],
            text: tr('*Butin de raid* : « DKP » (des points gagnés boss après boss, qui servent à se partager les objets) ou « Maître du butin » (tu décides toi-même).'),
            demo: { point: ['#wGuild [data-caldkp]'] },
          },
          {
            before: () => guildAt(app, stage, 'calendar', { calView: 'dkp' }),
            lit: [PANE],
            text: tr`Les *DKP* : chaque boss de raid donne ${R.dkp.perBoss} points aux membres présents. Pour un objet, celui qui en a le plus gagne, et il en paie ${pct(R.dkp.share)} (au moins ${R.dkp.min}).`,
          },
        ].filter((_, i) => ok || i < 1),
      };
    },
  },
  'wGuild.plan': {
    title: tr('Planifier un événement'),
    about: tr('Pour planifier une soirée : choisis un jour libre, « Planifier un événement », le type, le raid ou le champ de bataille, l’heure, la répétition, puis « Planifier ».'),
    on: (app) => onTab('calendar')(app) && app.ui.calView === 'form',
    locked: lockedFounded,
    tour: (app, stage) => {
      const free = freeDay(app);
      const day = free ?? pickedDay(app);
      return {
        steps: [
          {
            before: () => guildAt(app, stage, 'calendar', stage.replay ? { ...CAL_FRESH, calDay: free } : {}),
            lit: [LIST],
            text: tr('Pour planifier, *choisis un jour* libre, dans les prochaines semaines : un seul événement par jour.'),
            demo: { point: [first(`#wGuild [data-calday="${day}"]`, LIST)] },
            click: '#wGuild [data-calplan]',
            when: () => stage.replay,
          },
          {
            before: () => guildAt(app, stage, 'calendar', { calView: 'form' }),
            lit: [PANE],
            text: tr('Un clic sur « Planifier un événement » ouvre le formulaire de ce jour. Le *type* d’abord : un raid, ou une soirée JcJ dans un champ de bataille.'),
            demo: { point: ['#wGuild [data-dd="calkind"]'] },
          },
          {
            lit: ['#wGuild [data-dd="calkind"]', '#wGuild [data-dd="calraid"], #wGuild [data-dd="calbg"]'],
            text: tr`Puis *lequel* : le raid ou le champ de bataille. Un raid se lance au niveau ${CONFIG.levels.max} ; un champ de bataille demande son niveau, que le formulaire rappelle.`,
            demo: { point: ['#wGuild [data-dd="calraid"], #wGuild [data-dd="calbg"]'] },
          },
          {
            lit: ['#wGuild [data-dd="calhour"]', '#wGuild #calrep'],
            text: tr('L’*heure* est l’heure réelle de ta machine. « Répéter chaque semaine » fait revenir l’événement tout seul, à la même heure.'),
            demo: { point: ['#wGuild [data-dd="calhour"]', '#wGuild #calrep'] },
          },
          {
            lit: [PANE],
            text: tr('*Inscrits attendus* : combien de membres viendront, selon leur loyauté et les soirées qu’ils se gardent. Puis « Planifier » ; une ligne rouge dit ce qui bloque.'),
            demo: { point: ['#wGuild [data-calgo]'] },
          },
        ],
      };
    },
  },
  'wGuild.event': {
    title: tr('Lancer ou annuler une soirée'),
    about: tr('Un événement du calendrier : qui est inscrit, le moment de lancer le raid, ce qui se passe si tu es absent, et comment l’annuler.'),
    on: (app) => onTab('calendar')(app) && eventShown(app),
    locked: (app) => (founded(app) ? (upcoming(app) ? lockedWin('wGuild')(app) : tr('Une fois un événement planifié')) : tr('Une fois ta guilde fondée')),
    tour: (app, stage) => ({
      steps: [
        {
          before: () => guildAt(app, stage, 'calendar', stage.replay ? { calMonth: null, calDay: null, calView: 'day' } : {}),
          lit: [PANE],
          text: tr('Un jour avec un événement : l’heure, le raid, le verrou de la semaine et *Inscrits* : les membres qui viendront d’après leur loyauté et leurs soirées.'),
        },
        {
          lit: [first('#wGuild [data-raidgo]', PANE)],
          text: tr`Quand l’heure vient, *Lancer le raid* t’y envoie avec les inscrits en ligne. Tu as ${durationText(CONFIG.calendar.windowMs)} pour le faire, sinon la soirée est manquée.`,
          demo: { point: [first('#wGuild [data-raidgo]', PANE)] },
        },
        {
          lit: [first('#wGuild [data-calcancel]', PANE)],
          text: tr('Si tu es *absent*, la soirée se joue sans toi et son compte rendu t’attend au retour. « Annuler » retire l’événement, toute la série s’il se répète.'),
        },
      ],
    }),
  },
  'wGuild.rank': {
    title: tr('Le classement'),
    about: tr('Le classement compare ta guilde aux autres guildes de ton camp, par boss de raid vaincus au total et cette semaine.'),
    on: onTab('rank'),
    locked: lockedFounded,
    tour: (app, stage) => ({
      steps: [
        {
          before: () => guildAt(app, stage, 'rank'),
          lit: [LIST],
          text: tr('Le *classement* compare ta guilde aux autres de ton camp : leur rang, leurs boss de raid vaincus au total, puis cette semaine.'),
        },
        {
          lit: [PANE],
          text: tr('Clique une guilde : le volet détaille ses raids, boss tombés sur boss en tout, et les boss sur lesquels elle a été la *première*.'),
          demo: { point: [first('#wGuild .krow', LIST)] },
        },
      ],
    }),
  },
  raidNight: {
    title: tr('Le soir de raid'),
    about: tr('À l’heure d’une soirée planifiée, une fenêtre propose de la lancer. « Lancer le raid » t’y emmène avec les inscrits ; « Plus tard » la referme.'),
    on: () => shown(POP),
    tour: () => ({
      live: POP,
      steps: [
        { text: tr('Une soirée que tu as planifiée commence : les membres inscrits sont en ligne. *Lancer le raid* t’y emmène avec eux, pour une tentative par semaine.') },
        {
          lit: [POP],
          text: tr`*Plus tard* referme la fenêtre : tu peux encore lancer le raid depuis l’événement du Calendrier, jusqu’à la fin de la soirée (${durationText(CONFIG.calendar.windowMs)}). Après, elle est manquée.`,
          demo: { point: ['#nightgo', '#nightlater'] },
          when: () => shown('#nightgo'),
        },
        {
          lit: [POP],
          text: tr('Une soirée JcJ : *D’accord* te met en file avec les guildiens inscrits, et les matchs s’enchaînent seuls. « Pas ce soir » l’arrête.'),
          demo: { point: ['#nightok'] },
          when: () => shown('#nightok'),
        },
      ],
    }),
  },
  guildOrders: {
    title: tr('Les commandes de guilde'),
    about: tr('Les membres de ta guilde qui ont un métier fabriquent pour toi : tu leur commandes une recette dans Fabrication (T), onglet Guilde, et l’objet arrive à ta prochaine nuit en ville.'),
    on: (app) => onWin('wTrade')(app) && app.ui.tradeGuild,
    locked: (app) => (guildAvailable(app.game) ? lockedWin('wTrade')(app) : tr('Quand un membre a un métier')),
    tour: (app, stage) => ({
      steps: [
        {
          before: () => {
            stage.open('wTrade');
            const was = app.ui.tradeGuild;
            stage.change(
              () => {
                app.ui.tradeGuild = true;
                renderWin(app, 'wTrade');
              },
              () => {
                app.ui.tradeGuild = was;
                if (app.ui.win === 'wTrade') renderWin(app, 'wTrade');
              },
            );
          },
          lit: ['#wTrade [data-ttab="guild"]'],
          text: tr('L’onglet *Guilde* de Fabrication (T) liste ce que ta guilde sait fabriquer : tu commandes, un membre fabrique. Le profil d’un artisan a aussi « Commander… ».'),
        },
        {
          lit: [first('#wTrade [data-tsel]', '#wTrade'), '#wTrade [data-dd="tcrafter"]'],
          text: tr('Choisis une recette, puis l’*artisan* parmi ceux qui la connaissent. Les réactifs sont pris dans tes sacs ; les outils sont les siens.'),
          demo: { point: [first('#wTrade [data-tsel]', '#wTrade')] },
        },
        {
          lit: [() => all('#wTrade .qpb').find((b) => b.textContent?.startsWith(tr('Commander'))) ?? null],
          text: tr('*Commander* : les réactifs quittent tes sacs, l’artisan fabrique quand il est en ligne et libre, et tu reçois l’objet à ta prochaine nuit en ville, même absent.'),
          demo: { point: [() => all('#wTrade .qpb').find((b) => b.textContent?.startsWith(tr('Commander'))) ?? null] },
        },
        {
          lit: [() => all('#wTrade .qpb').find((b) => b.dataset.act === 'orderWant') ?? null],
          text: tr('*Suivre* une recette garde ses réactifs : l’aubergiste ne les vend pas. « Plans à confier » donne un patron de tes sacs à l’artisan qui peut l’apprendre.'),
        },
      ],
    }),
  },
};
