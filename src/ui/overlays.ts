import { pl, tr } from '../i18n/index.ts';
import { art, im, itemIcon } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { classColor } from '../content/index.ts';
import { CONFIG } from '../sim/config.ts';
import { className } from '../sim/hero.ts';
import { specName } from '../sim/trainer.ts';
import { ME } from '../sim/player.ts';
import { needCost } from '../sim/loot.ts';
import { repRank } from '../sim/rep.ts';
import { recruitBlock } from '../sim/guild.ts';
import { raidBlock, raidTally, type RaidLoot } from '../sim/raid.ts';
import { eventName, hourText, nightOf, signCount } from '../sim/calendar.ts';
import { nightEvent } from '../sim/bg/night.ts';
import { startRaidFromUi, thisWeek } from './raid.ts';
import { dropdown, onPick } from './dropdown.ts';
import { professionsShort } from './profile.ts';
import { recruitable, repText, type Run } from '../sim/run.ts';
import { fmtT, ROLE_NOUN, thousands } from '../sim/text.ts';
import type { InvitePolicy, Item, RollChoice, Trait } from '../sim/types.ts';
import { INVITE_POLICIES, isBadTrait, isGoodTrait } from '../sim/types.ts';
import { INVITE_POLICY } from './adventure.ts';
import { startQueueFromUi } from './finder.ts';
import { bindBars, frameArt, frameTitle, frameX, scrollPart, scrollWidth, syncBars } from './frame.ts';
import { holdOver } from './hold.ts';
import { $, artImg, at, classMedal, coins, esc, FRAME_K, frameImg, link, linkAttr, QC, rankPerks, RL, ROLE_BENEFIT, tier } from './kit.ts';
import { rankStandings, rateText, standings } from './meter.ts';
import { bindTip, hideTip, itemFit } from './tooltip.ts';
import type { App } from './types.ts';
import { gameSet, gameWish, wishCount, wishItems } from '../sim/sets.ts';
import { isWished } from '../sim/wishlist.ts';
import { canWish, setText } from './wishlist.ts';
import { onLifeEnd } from './life.ts';

/* ---------- popups: zone invitation, guild offer, kick a ninja ---------- */

/** Known traits as tags: the good ones in gold, the bad ones in red, a mixed one in the text's own colour (the content's labels). */
export function traitTags(g: App['game'], ts: readonly Trait[]): string {
  return ts.map((t) => `<span${isGoodTrait(t) ? ' style="color:#ffd36b"' : isBadTrait(t) ? ' style="color:#ff9a7a"' : ''} title="${esc(g.content.tagLines[t])}">${esc(g.content.traits[t])}</span>`).join(', ');
}

/** « a rejoint la guilde », or before the charter « a rejoint ta future guilde ». */
function joinedText(app: App): string {
  return app.game.player.guild.founded ? tr('a rejoint la guilde') : tr('a rejoint ta future guilde');
}

/** The raid night whose prompt is up (once shown it stays through the fights until answered), or null. */
let nightShown: number | null = null;

/** The night's event when its prompt is to be up now: not answered, in a zone, the hero between two steps or in Town (or already shown). */
function nightWanted(app: App): number | null {
  const g = app.game;
  const ev = nightOf(g);
  if (!ev) return (nightShown = null);
  if (app.ui.nightAsked === ev.id || g.mode !== 'zone') return null;
  // A battleground night: the notice shows from the hour and goes when its first match starts (the event is then `done`).
  if (ev.kind === 'bg') return nightEvent(g) === ev && !ev.done ? ev.id : null;
  if (nightShown === ev.id) return ev.id;
  const z = g.zone;
  return z.phase === 'wait' || z.phase === 'rest' || z.shop ? (nightShown = ev.id) : null;
}

/** Called every frame: draws the pops again when the raid night's prompt has to appear or go. */
export function syncNightPop(app: App): void {
  const want = nightWanted(app);
  const up = !!document.querySelector('#pops .nightpop');
  if ((want !== null) !== up) renderPops(app);
}

export function renderPops(app: App): void {
  const g = app.game;
  const el = $('pops');
  const z = g.zone;
  const v = g.mode === 'zone' ? z.invite : null;
  const o = g.mode === 'zone' ? z.offer : null;
  const k = g.run?.kickOffer ?? null;
  let h = '';
  if (v) {
    const m = v.mate;
    h += `<div class="pop"><div class="h" style="font-size:15px">${tr`Invitation de groupe`}</div><div><b style="color:${classColor(g.content, m.cls)}">${esc(m.name)}</b>${tr`${m.rivalGuild ? ` ${esc(`<${m.rivalGuild}>`)}` : ''} (${esc(className(g.content, m.cls, m.gender))}, ${ROLE_NOUN[m.role]}) t’invite à faire « ${esc(v.quest)} ».`}</div><div style="font-size:12px;color:var(--muted)">${tr`Un ${ROLE_NOUN[m.role]} ${ROLE_BENEFIT[m.role]}. L’XP des monstres est partagée, celle des quêtes non.${m.rivalGuild ? tr(' Déjà en guilde : pas de recrutement.') : ''}`}</div><div class="bar" style="height:6px"><i id="zinvbar" style="width:100%;background:#e8b84a;transition:width .1s linear"></i></div><div id="zinvsec" style="text-align:center;font-size:12px;color:#e8b84a"></div><div class="row" style="justify-content:center"><button class="btn red" id="zacc">${tr`Accepter`}</button><button class="btn" id="zdec">${tr`Refuser`}</button></div><div class="row" style="justify-content:center;font-size:12px;color:var(--muted)">${tr`Ensuite : ${dropdown({ id: 'zinv', value: g.settings.invitePolicy, ariaLabel: tr('Ensuite'), options: INVITE_POLICIES.map((k) => ({ value: k, label: INVITE_POLICY[k].n })) })}`}</div></div>`;
  }
  if (o) {
    const known = traitTags(g, o.known);
    const founded = g.player.guild.founded;
    const full = recruitBlock(g);
    const ask = founded ? tr`L’inviter dans « ${esc(g.player.guild.name)} » ?` : tr('L’inviter dans ta future guilde ?');
    h += `<div class="pop"><div><b style="color:${classColor(g.content, o.cls)}">${esc(o.name)}</b> ${tr`a quitté le groupe${known ? ` (${known})` : ''}. ${ask}`}</div>${full ? `<div style="font-size:12px;color:#ff9a7a">${esc(full)}</div>` : ''}<div class="row" style="justify-content:center"><button class="btn red" id="zrec"${full ? ` disabled title="${esc(full)}"` : ''}>${founded ? tr('Inviter dans la guilde') : tr('Recruter')}</button><button class="btn" id="znope">${tr`Non merci`}</button></div></div>`;
  }
  if (k) {
    h += `<div class="pop" style="border-color:#b8423a"><div>${tr`${esc(k.mate.name)} a fait Besoin sur ${link(k.item)} sans pouvoir l’utiliser.`}</div><div class="row" style="justify-content:center"><button class="btn red" id="kn">${tr`Voter son exclusion`}</button><button class="btn" id="kno">${tr`Laisser passer`}</button></div></div>`;
  }
  const nid = nightWanted(app);
  const nev = nid === null ? null : nightOf(g);
  const nraid = nev ? g.content.raids.find((r) => r.id === nev.raidId) : undefined;
  const nbg = nev?.kind === 'bg' ? nev : null;
  if (nbg) {
    h += `<div class="pop nightpop"><div><b>${tr`Soirée JcJ · ${esc(eventName(g, nbg))}`}</b> ${tr`· ${hourText(nbg.at, nbg.tz)} (heure réelle) — ${((n) => (n === 0 ? tr('aucun guildien inscrit n’est en ligne') : tr`${n} guildien${pl(n)} inscrit${pl(n)} en ligne`))(Math.max(0, signCount(g, nbg) - 1))}. Tu rejoins la file.`}</div><div class="row" style="justify-content:center"><button class="btn" id="nightok">${tr`D’accord`}</button><button class="btn red" id="nightstopnow">${tr`Pas ce soir`}</button></div></div>`;
  }
  if (nev && nraid) {
    const why = raidBlock(g, nraid, thisWeek());
    h += `<div class="pop nightpop"><div><b>${esc(nraid.name)}</b> ${tr`· ${hourText(nev.at, nev.tz)} (heure réelle) — ${signCount(g, nev)}/${nraid.size} inscrits sont en ligne. Lancer le raid ?`}</div>${why ? `<div class="rwhy">${esc(why)}</div>` : ''}<div class="row" style="justify-content:center"><button class="btn red" id="nightgo"${why ? ` disabled title="${esc(why)}"` : ''}>${tr`Lancer le raid`}</button><button class="btn" id="nightlater">${tr`Plus tard`}</button></div></div>`;
  }
  el.innerHTML = h;
  if (nbg) {
    $('nightok').onclick = () => {
      app.ui.nightAsked = nbg.id;
      renderPops(app);
    };
    $('nightstopnow').onclick = () => {
      app.ui.nightAsked = nbg.id;
      app.send({ type: 'nightStop' });
      renderPops(app);
    };
  }
  if (nev && nraid) {
    $('nightgo').onclick = () => {
      app.ui.nightAsked = nev.id;
      startRaidFromUi(app, nraid.id);
      renderPops(app);
    };
    $('nightlater').onclick = () => {
      app.ui.nightAsked = nev.id;
      renderPops(app);
    };
  }
  if (v) {
    $('zacc').onclick = () => app.send({ type: 'acceptInvite' });
    $('zdec').onclick = () => app.send({ type: 'declineInvite' });
    // (The rule's row is no label any more: a click beside the buttons opened its list over them; only the dropdown itself opens it.)
    onPick($('zinv'), (v) => app.send({ type: 'setInvitePolicy', policy: v as InvitePolicy }));
    holdOver($('zinvbar').closest<HTMLElement>('.pop')!, () => app.game.mode === 'zone' && !!app.game.zone.invite);
    updateInviteBar(app);
  }
  if (o) {
    $('zrec').onclick = () => app.send({ type: 'recruitOffer' });
    $('znope').onclick = () => app.send({ type: 'dismissOffer' });
  }
  if (k) {
    $('kn').onclick = () => app.send({ type: 'voteKick' });
    $('kno').onclick = () => app.send({ type: 'dismissKick' });
  }
}

export function updateInviteBar(app: App): void {
  const v = app.game.zone.invite;
  const b = document.getElementById('zinvbar');
  if (v && b) b.style.width = `${Math.max(0, 100 - (v.t / v.dur) * 100)}%`;
  const n = document.getElementById('zinvsec');
  if (v && n) n.textContent = tr`${Math.max(0, Math.ceil((v.dur - v.t) / 1000))} s pour répondre`;
}

/* ---------- loot rolls: one frame per roll, synced with the sim ---------- */

interface RollView {
  el: HTMLElement;
  bar: HTMLElement;
  shown: RollChoice | null;
  fading: boolean;
  /** What a Need would cost, as last shown (it grows once the hero won items in the run). */
  cost: string;
  /** On the wishlist, as last shown (the frame's star and « Sur ta liste »). */
  wished: boolean;
  /** A raid item's call, once shown. */
  called?: boolean;
  /** A raid item's bid and labels, as last shown. */
  bid?: string;
}

/** A raid item's two labels (raid.ts raidItem): DKP « Enchérir (N DKP) » / « Laisser », master looter « Garder » / « Donner à … ». */
const raidLabels = (app: App, rl: RaidLoot): [string, string] =>
  rl.rule === 'dkp' ? [tr`Enchérir (${app.game.player.dkp} DKP)`, tr('Laisser')] : [tr('Garder'), rl.to ? tr`Donner à ${rl.to}` : tr('Laisser')];

/** A raid frame's bid follows the points while it waits (raid.ts aimItems): who else wants it, the buttons' labels, and no bid with no points. */
function syncRaidFrame(app: App, v: RollView, rl: RaidLoot): void {
  const who = raidWho(rl);
  const [yes, no] = raidLabels(app, rl);
  const key = `${who}|${yes}|${no}`;
  if (key === v.bid) return;
  v.bid = key;
  v.el.querySelector<HTMLElement>('.rwho')!.textContent = who;
  const bid = v.el.querySelector<HTMLButtonElement>('[data-rl="1"]')!;
  bid.textContent = yes;
  bid.disabled = rl.rule === 'dkp' && app.game.player.dkp <= 0;
  v.el.querySelector<HTMLElement>('[data-rl="0"]')!.textContent = no;
}

/** Who else wants it: the highest bid (DKP), or the member it helps most (master looter). */
const raidWho = (rl: RaidLoot): string =>
  rl.rule === 'dkp'
    ? rl.to ? tr`Plus haut : ${rl.to} (${rl.toDkp} DKP)` : tr('Personne d’autre n’enchérit')
    : rl.to ? tr`Le plus utile à ${rl.to}${rl.toMember && rl.toGain > 0 ? tr` (+${rl.toGain} d’équipement)` : ''}` : tr('Personne d’autre ne peut le porter');

/** The call, once made: « Enchère », « Laissé », « Gardé », « Donné ». */
const raidCall = (rl: RaidLoot): string => (rl.rule === 'dkp' ? (rl.take ? tr('Enchère') : tr('Laissé')) : rl.take ? tr('Gardé') : rl.to ? tr('Donné') : tr('Laissé'));

const rollViews = new Map<number, RollView>();

/** The roll buttons, icons named after their choice (the client's group loot dice, coin and pass). */
const CHOICE_BUTTON: Record<RollChoice, string> = { need: tr('Besoin'), greed: tr('Cupidité'), pass: tr('Passer') };
const CHOICE_LABEL: Record<RollChoice, string> = { need: tr('Besoin'), greed: tr('Cupidité'), pass: tr('Passé') };
const rollButtons = (): string =>
  Object.entries(CHOICE_BUTTON)
    .map(([c, n]) => `<button class="rb" data-c="${c}" title="${n}" aria-label="${n}">${im(c, 32)}</button>`)
    .join('');

/** « −10 patience », « −40 patience et −8 de réputation »: what a Need on the item would cost now ('' when nothing). */
function needCostText(app: App, it: Item): string {
  const c = needCost(app.game, it);
  return [c.patience ? tr`−${-c.patience} patience` : '', c.rep ? tr`−${repText(-c.rep)} de réputation` : ''].filter(Boolean).join(tr(' et '));
}

/** The Need and Greed buttons' tooltips: what a Need costs, and what the hero's rank adds to their rolls. */
function setRollTitles(app: App, v: RollView, cost: string): void {
  const r = repRank(app.game.player.rep);
  const bonus = r.roll ? tr` (+${r.roll} à ton jet face à un inconnu : ${r.name})` : '';
  const need = v.el.querySelector<HTMLElement>('[data-c="need"]');
  const greed = v.el.querySelector<HTMLElement>('[data-c="greed"]');
  if (need) need.title = tr`Besoin${bonus}${cost ? tr` · coûte ${cost}` : ''}`;
  if (greed) greed.title = tr`Cupidité${bonus}`;
  const line = v.el.querySelector<HTMLElement>('.ncost');
  if (line) {
    line.textContent = cost ? tr`Besoin : ${cost}` : '';
    line.hidden = !cost;
  }
}

/**
 * A roll as Classic's group loot frame, in the gold dialog's border: the item in the game's slot, its name on a dark
 * plate, how it fits, what a Need would cost (a raid's item: who else wants it), the timer as the skills bar in its
 * border, the wishlist's star, the buttons, the gold corner.
 */
function createRollView(app: App, id: number): RollView {
  const g = app.game;
  const roll = g.rolls.find((r) => r.id === id)!;
  const it = roll.item;
  const f = itemFit(g, it);
  const el = document.createElement('div');
  const name = `<div class="nm"${linkAttr(it)} style="color:${QC[it.quality]};cursor:help">${esc(it.name)}</div>`;
  // An item that drops in a dungeon: the wishlist's star, and « Sur ta liste » once it is on it.
  const wishable = canWish(g, it);
  // A raid's item: who else wants it, under the guild's rule, instead of what a Need costs.
  const rl = roll.raid;
  // An item nobody wears (a recipe, a trade good) has no fit, as in the client.
  const fit = `<div style="font-size:12px;color:var(--muted)">${f ? `<span style="color:${f[1]}">${f[2]}</span>` : ''}${wishable ? `<span class="wonl" hidden>${tr`${f ? ' · ' : ''}★ Sur ta liste`}</span>` : ''}</div>${rl ? `<div class="rwho">${esc(raidWho(rl))}</div>` : '<div class="ncost" hidden></div>'}`;
  const acts = rl ? '<button class="btn rtx" data-rl="1"></button><button class="btn rtx" data-rl="0"></button>' : rollButtons();
  const star = wishable ? `<button class="wstar rwish" data-rwish="${esc(it.id!)}" aria-label="${tr`Liste de souhaits`}">★</button>` : '';
  const timer = `<div class="bar" style="height:4px;margin-top:2px"><i style="width:100%;background:#e8b84a;transition:width .1s linear"></i></div>`;
  el.className = `roll${rl ? ' raid' : ''}`;
  el.innerHTML = `<span class="rslot">${artImg(art('itemSlot'), 'rwell')}<img class="ic" src="${itemIcon(it)}" alt="${esc(it.name)}" tabindex="0"></span><div class="rmid">${name}${fit}${timer}</div>${star}<div class="acts">${acts}</div>${artImg(art('goldCorner'), 'rcorner')}`;
  $('rolls').appendChild(el);
  for (const x of [el.querySelector<HTMLElement>('.ic')!, el.querySelector<HTMLElement>('.nm')!]) bindTip(g, x, it);
  el.querySelectorAll<HTMLElement>('[data-c]').forEach((b) =>
    b.addEventListener('click', () => app.send({ type: 'roll', rollId: id, choice: b.dataset.c as RollChoice })),
  );
  el.querySelectorAll<HTMLElement>('[data-rl]').forEach((b) => b.addEventListener('click', () => app.send({ type: 'raidLoot', rollId: id, take: b.dataset.rl === '1' })));
  // Its time holds under the pointer until the hero's call (then it only runs for the others).
  holdOver(el, () => {
    const r = app.game.rolls.find((x) => x.id === id);
    return !!r && !r.done && (r.raid ? r.raid.take === null : !r.choices[ME]);
  });
  el.querySelector<HTMLElement>('[data-rwish]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    app.send({ type: isWished(g, it) ? 'unwish' : 'wish', item: it.id! });
  });
  const v: RollView = { el, bar: el.querySelector<HTMLElement>('.bar>i')!, shown: null, fading: false, cost: rl ? '' : needCostText(app, it), wished: false };
  if (!rl) setRollTitles(app, v, v.cost);
  setRollWish(app, v, it);
  return v;
}

/** The frame's wishlist star (lit when on the list) and its « Sur ta liste ». */
function setRollWish(app: App, v: RollView, it: Item): void {
  const on = isWished(app.game, it);
  v.wished = on;
  const star = v.el.querySelector<HTMLElement>('[data-rwish]');
  if (!star) return;
  star.classList.toggle('on', on);
  star.title = on ? tr('Sur ta liste de souhaits : la retirer') : tr('★ Souhaiter : la mettre sur ta liste de souhaits (Besoin d’office avec les jets automatiques)');
  const line = v.el.querySelector<HTMLElement>('.wonl');
  if (line) line.hidden = !on;
}

export function syncRolls(app: App): void {
  const rolls = app.game.rolls;
  for (const roll of rolls) {
    let v = rollViews.get(roll.id);
    if (!v) rollViews.set(roll.id, (v = createRollView(app, roll.id)));
    v.bar.style.width = `${Math.max(0, 100 - (roll.t / roll.dur) * 100)}%`;
    if (isWished(app.game, roll.item) !== v.wished) setRollWish(app, v, roll.item);
    // A raid's item: its call once made, then it fades like a roll.
    const rl = roll.raid;
    if (rl) {
      if (rl.take === null) syncRaidFrame(app, v, rl);
      else if (!v.called) {
        v.called = true;
        v.el.querySelector('.acts')!.innerHTML = `<span class="pick ${rl.take ? 'need' : 'pass'}">${esc(raidCall(rl))}</span>`;
      }
      if (roll.done && !v.fading) {
        v.fading = true;
        v.el.style.opacity = '0';
      }
      continue;
    }
    const mine = roll.choices[ME];
    if (!mine) {
      const cost = needCostText(app, roll.item);
      if (cost !== v.cost) setRollTitles(app, v, (v.cost = cost));
    }
    if (isWished(app.game, roll.item) !== v.wished) setRollWish(app, v, roll.item);
    if (mine && v.shown !== mine) {
      v.shown = mine;
      v.el.querySelector('.acts')!.innerHTML = `<span class="pick ${mine}">${im(mine, 16)}${CHOICE_LABEL[mine]}</span>`;
    }
    if (roll.done && !v.fading) {
      v.fading = true;
      v.el.style.opacity = '0';
    }
  }
  for (const [id, v] of rollViews) {
    if (!rolls.some((r) => r.id === id)) {
      v.el.remove();
      rollViews.delete(id);
    }
  }
}

/* ---------- end of run ---------- */

/**
 * The raid's scoreboard: the bosses down this week of all, tonight's, the wipes, the epics given out (the hero's and
 * the members'), the DKP earned, and the lock: until next week, or a resume possible this week.
 */
function raidBody(app: App, r: Run, money: string): string {
  const g = app.game;
  const t = raidTally(r)!;
  const rr = r.raid!;
  const dkp = rr.rule === 'dkp' ? `<div title="${tr`Les points de présence de la guilde : chaque boss vaincu en donne à tous les présents.`}">${tr`DKP`}<b style="color:#ffd36b">+${t.dkp}</b><small>${tr`tu en as ${thousands(g.player.dkp)}`}</small></div>` : '<div title="' + tr('Tu as distribué le butin.') + '">' + tr('Butin') + '<b>' + tr('Maître du butin') + '</b></div>';
  const stats =
    `<div class="stats"><div>${tr`Boss`}<b>${t.down}/${t.bosses}</b><small>${tr`${t.killed} ce soir${rr.resumed ? tr`, ${rr.resumed} avant` : ''}`}</small></div><div>${tr`Wipes`}<b>${t.wipes}</b></div>` +
    `<div>${tr`Épiques`}<b>${t.epics}</b><small>${tr`${t.mine} pour toi`}</small></div>${dkp}${money}</div>`;
  const lock = `<div class="rlock ${t.locked ? 'off' : 'mid'}">${t.locked ? tr('Verrou : jusqu’à la semaine prochaine') : tr('Reprise possible cette semaine')}</div>`;
  const epics = rr.epics.length
    ? `<div class="h">${tr`Épiques du raid`}</div><div class="repics">${rr.epics.map((e) => `<div>${link(e.item)} <span>→ ${e.who === ME ? '<b style="color:var(--gold)">' + tr('toi') + '</b>' : esc(e.who)}</span></div>`).join('')}</div>`
    : '';
  return stats + lock + epics;
}

/**
 * The run's damage table, on the scoreboard: one line a member (a raid's every seat), what they dealt (the total and per second over the time
 * they stood in the fights) and, for the healers and whoever healed, what they healed (`Soins`).
 */
function damageBody(app: App, r: Run): string {
  // A raid's forty, best first; a group of five in its order.
  const rows = r.raid ? rankStandings(standings(app.game, r)) : standings(app.game, r);
  if (!rows.some((x) => x.dealt > 0 || x.healed > 0)) return '';
  const top = Math.max(1, ...rows.map((x) => x.dealt));
  const healers = rows.some((x) => x.healed > 0);
  const line = (x: (typeof rows)[number], i: number) => {
    const rate = x.activeMs > 0 ? (x.dealt * 1000) / x.activeMs : 0;
    const hrate = x.activeMs > 0 ? (x.healed * 1000) / x.activeMs : 0;
    return (
      `<div class="sdm${x.me ? ' me' : ''}"><i style="width:${Math.round((100 * x.dealt) / top)}%;background:${x.color}"></i>` +
      (r.raid ? `<span class="rk">${i + 1}</span>` : '') + `<span class="mn">${esc(x.name)}</span><span class="mv">${thousands(x.dealt)}</span><span class="mv">${rateText(rate)}/s</span>` +
      (healers ? `<span class="mv">${x.healed > 0 ? `${thousands(x.healed)} · ${rateText(hrate)}/s` : '–'}</span>` : '') +
      '</div>'
    );
  };
  const head = `<div class="sdm sdh">${r.raid ? '<span class="rk">#</span>' : ''}<span class="mn">${tr`Membre`}</span><span class="mv">${tr`Dégâts`}</span><span class="mv">${tr`DPS`}</span>${healers ? '<span class="mv">' + tr('Soins') + '</span>' : ''}</div>`;
  return `<div class="h">${tr`Dégâts du ${r.raid ? tr('raid') : tr('groupe')}`}</div><div class="sdms${healers ? ' h4' : ''}${r.raid ? ' many ranked' : ''}">${head}${rows.map(line).join('')}</div>`;
}

export function showSummary(app: App, kind: 'done' | 'kick' | 'gaveUp'): void {
  const g = app.game;
  const r = g.run;
  if (!r) return;
  const p = g.player;
  const t = tier(p.rep);
  const rd = Math.round(p.rep - r.rep0);
  hideTip();
  const items = r.won.length ? r.won.map(link).join('<br>') : '<span style="color:var(--muted)">' + tr('Aucun objet cette fois.') + '</span>';
  // The pieces of the hero's Dungeon Set won in the run, and how much of it they have now.
  const set = gameSet(g);
  const wish = gameWish(g);
  const ids = wishItems(wish);
  const pieces = r.won.filter((it) => it.id && ids.includes(it.id));
  const wc = wishCount(p, wish);
  const setLine = set && pieces.length ? `<div class="sset" style="margin:-4px 0 10px;font-size:14px"><b style="color:#ffd100">${tr`Tenue de donjon : ${setText(g, set)}`}</b> · ${pieces.map(link).join(', ')}${wc.set[0] >= wc.set[1] && wc.extras[0] >= wc.extras[1] ? ' · <b style="color:var(--gold)">' + tr('complète !') + '</b>' : ''}</div>` : '';
  // The group's bonus, on its own line: what it gave, or why there was none.
  const P = CONFIG.loot.prime;
  const prime =
    kind !== 'done'
      ? ''
      : r.prime
        ? `<div class="prime" style="margin:0 0 8px;font-size:14px"><b style="color:var(--gold)">${tr`Prime du groupe`}</b>${tr` : ${r.prime.item ? tr`${link(r.prime.item)} et ` : ''}+${repText(r.prime.rep)} de réputation`}</div>`
        : `<div class="prime" style="margin:0 0 8px;font-size:13px;color:var(--muted)">${tr`Pas de prime du groupe : ${r.abuses ? `${r.abuses > 1 ? tr`${r.abuses} Besoins abusifs` : tr('un Besoin abusif')}` : tr`la patience du groupe est tombée sous ${P.patience}`}.`}</div>`;
  const mates = recruitable(r);
  const founded = p.guild.founded;
  const row = (name: string) => {
    const m = mates.find((x) => x.name === name)!;
    const res = r.recruits[name];
    const full = recruitBlock(g);
    const right = m.traits.includes('ninja')
      ? '<span style="color:#ff8a7a;font-size:13px">ninja</span>'
      : m.rivalGuild
        ? '<span style="color:var(--muted);font-size:13px">' + tr('déjà en guilde') + '</span>'
      : res === 'joined'
        ? `<span style="color:#4cc75a;font-size:13px">${joinedText(app)}</span>`
        : res === 'declined'
          ? '<span style="color:#ff8a7a;font-size:13px">' + tr('a décliné') + '</span>'
          : g.member(name)
            ? `<span style="color:var(--muted);font-size:13px">${tr`déjà ${founded ? tr('membre') : tr('recrue')}`}</span>`
            : `<button class="btn" data-rec="${esc(name)}"${full ? ` disabled title="${esc(full)}"` : ''}>${tr`Inviter`}</button>`;
    const col = classColor(g.content, m.cls);
    const tags = traitTags(g, m.known);
    const jobs = professionsShort(g, { name: m.name, level: m.level ?? p.level });
    return `<div class="rec"><img class="por" src="${heroFace(g.content, m)}" alt="">${classMedal(g.content, m.cls, m.gender, 16)}<span style="color:${col};font-weight:700">${esc(m.name)}</span>${m.rivalGuild ? `<span style="color:#c8ccd8;font-size:12px">${esc(`<${m.rivalGuild}>`)}</span>` : ''}<span style="color:var(--muted);font-size:13px">${esc(className(g.content, m.cls, m.gender))} · ${RL[m.role].n}${tags ? ` · ${tags}` : ''}${jobs ? tr` · Métiers : ${esc(jobs)}` : ''}</span><span class="sp"></span>${right}</div>`;
  };
  const full = recruitBlock(g);
  const ask = founded
    ? tr`Invite les bons coéquipiers dans « ${esc(p.guild.name)} ».`
    : tr('Recrute les bons coéquipiers : avec cinq signatures, la charte de guilde (au registre, en ville).');
  const group =
    kind === 'kick'
      ? `<p style="color:#ff8a7a;margin:0 0 10px">${tr`Malus de déserteur : ${Math.round(CONFIG.queue.deserterMs / 1000)} s avant de pouvoir relancer la recherche.`}</p>`
      : kind === 'gaveUp'
        ? `<p style="color:#ff9a7a;margin:0 0 10px">${tr`${esc(r.fight?.node.name ?? tr('Le combat'))} était trop fort : ${CONFIG.dungeon.tries} wipes d’affilée. Pas de coffre, pas de prime, et pas de malus de déserteur.`}</p>`
        : `<div class="h">${tr`Ton groupe`}</div><div style="font-size:13px;color:var(--muted);margin-bottom:4px">${tr`${ask} Leur réponse dépend de ta réputation et de la patience du groupe.${full ? ` <span style="color:#ff9a7a">${esc(full)}</span>` : ''}`}</div>` +
        (mates.length ? mates.map((m) => row(m.name)).join('') : '<div style="color:var(--muted);font-size:14px">' + tr('Personne à inviter cette fois.') + '</div>');
  const v = $('veil');
  const raid = r.raid;
  const title = raid
    ? kind === 'kick' ? tr('Tu as été exclu du raid') : raid.ended === 'clear' ? tr('Raid nettoyé !') : tr('Fin du raid')
    : kind === 'kick' ? tr('Tu as été exclu du groupe') : kind === 'gaveUp' ? tr('Le groupe a renoncé') : tr('Donjon terminé !');
  const sub = tr`${esc(r.dungeon.name)} · ${fmtT(r.el)} · ${r.wipes} wipe${pl(r.wipes)}`;
  const money = `<div>${tr`Or`}<b>${r.gold >= 0 ? '+' : '−'}${coins(Math.abs(r.gold))}</b>${r.repairs ? `<small class="srep" title="${tr`Ce que l’usure du donjon (combats et wipes) coûtera chez le forgeron, en ville`}">${tr`réparations −${coins(r.repairs)}`}</small>` : ''}</div>`;
  const repCell = `<div title="${esc(rankPerks(repRank(p.rep)).join('. '))}">${tr`Réputation`}<b style="color:${t[2]}">${t[1]} (${rd >= 0 ? '+' : ''}${rd})</b></div>`;
  const buttons = `<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px">${kind === 'kick' || raid ? '' : '<button class="btn red" id="again">' + tr('Relancer la recherche') + '</button>'}<button class="btn" id="home">${tr`Retour en zone`}</button></div>`;
  // What the run was played as (off-spec: the strangers may have inspected the hero, the chat has it), and why they were voted out.
  const notes =
    (kind === 'kick' && r.voteReason ? `<p style="margin:0 0 6px;color:#ff8a7a">${tr`Raison : ${esc(r.voteReason)}.`}</p>` : '') +
    (r.offSpec ? `<p style="margin:0 0 8px;color:#ff9a3a">${tr`Tu as joué hors de ta spécialisation (${esc(specName(g, g.hero.role))}).`}</p>` : '');
  const body = notes + (raid
    ? raidBody(app, r, money) + damageBody(app, r) + `<div class="h">${tr`Ton butin`}</div><div style="margin:4px 0 10px;font-size:14px">${items}</div>${setLine}${group}${buttons}`
    : `<div class="stats">${money}<div>${tr`Expérience`}<b>${tr`+${thousands(r.xp)} XP`}</b></div>${repCell}</div>
${prime}${damageBody(app, r)}<div class="h">${tr`Butin gagné`}</div><div style="margin:4px 0 10px;font-size:14px">${items}</div>${setLine}${group}
${buttons}`);
  // The battleground scoreboard: the title on its bar, the run on the band under it, the rest on the black with the
  // game's scroll bar along its right edge.
  const sf = frameArt('scoreFrame');
  const A = sf.areas;
  const w = scrollWidth();
  const [bx, by, bw, bh] = A.body;
  v.innerHTML =
    `<div class="prop fwin sframed" style="width:${sf.width * FRAME_K}px;height:${sf.height * FRAME_K}px"><div class="sback" style="${at(A.head)}"></div>${frameImg(sf)}` +
    frameTitle(A.title, title) +
    frameX(tr('id="homex" aria-label="Retour en zone"'), A.close) +
    `<div class="shead" style="${at(A.head)}">${sub}</div>` +
    scrollPart('sbody', [bx, by, bw - w - 1, bh], [bx + bw - w - 1, by, w, bh], body) +
    `</div>`;
  v.hidden = false;
  bindBars(v);
  syncBars(v);
  v.querySelectorAll<HTMLElement>('[data-rec]').forEach((b) => {
    b.onclick = () => {
      const name = b.dataset.rec!;
      const joined = app.send({ type: 'recruitMate', name });
      if (joined === true) b.outerHTML = `<span style="color:#4cc75a;font-size:13px">${joinedText(app)}</span>`;
      else if (joined === false) b.outerHTML = '<span style="color:#ff8a7a;font-size:13px">' + tr('a décliné') + '</span>';
      // A full list or roster now: the other « Inviter » grey out with the reason.
      const full = recruitBlock(app.game);
      if (full) {
        v.querySelectorAll<HTMLButtonElement>('button[data-rec]').forEach((x) => {
          x.disabled = true;
          x.title = full;
        });
      }
    };
  });
  const again = document.getElementById('again');
  if (again) {
    again.onclick = () => {
      app.send({ type: 'backToZone' });
      startQueueFromUi(app);
    };
  }
  $('home').onclick = () => app.send({ type: 'backToZone' });
  $('homex').onclick = () => app.send({ type: 'backToZone' });
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  rollViews.clear();
});
