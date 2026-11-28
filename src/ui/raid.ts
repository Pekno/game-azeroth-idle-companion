import { foughtBosses } from '../sim/draws.ts';
import { classColor, zoneById } from '../content/index.ts';
import type { RaidDef } from '../content/types.ts';
import { questDoorOf } from '../sim/attunement.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { className } from '../sim/hero.ts';
import { gsText, lockFor, lockedOut, nextRaid, raidBlock, raidReadiness, seatsText, shadowSeatWanted, type RaidRun } from '../sim/raid.ts';
import { thousands } from '../sim/text.ts';
import type { ClassId } from '../sim/types.ts';
import { esc, gsColor } from './kit.ts';
import type { App } from './types.ts';

/*
 * The weekly raid in the UI: the week (an ISO week from the wall clock, which the sim never reads: it comes in the
 * `startRaid` command), the readiness lines the finder's raid tab and the guild window's « Raid » panel share, and
 * « Lancer le raid ».
 */

/** The ISO week of a wall-clock time, « 2026-W43 » (weeks start on Monday; the week of the year's first Thursday is W01). */
export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

/** This week, for the lockouts. */
export const thisWeek = (): string => isoWeek(Date.now());

/** « Libre cette semaine », « 3/9 boss vaincus cette semaine : reprise possible », « Verrouillé jusqu'à la semaine prochaine ». */
export function lockLine(g: Game, raid: RaidDef, wk: string): string {
  const l = lockFor(g, raid, wk);
  const n = foughtBosses(raid);
  if (lockedOut(g, raid, wk)) return `<span class="rlk off">Verrou : jusqu’à la semaine prochaine (${l?.down.length ?? n}/${n} boss vaincus)</span>`;
  if (l?.down.length) return `<span class="rlk mid">Verrou : ${l.down.length}/${n} boss vaincus cette semaine, reprise possible</span>`;
  return '<span class="rlk on">Libre cette semaine</span>';
}

/** The quest door's lines (Molten Core, Blackwing Lair, Onyxia): the quest and its count, then every boss to kill on its own line. Nothing for a raid without one. */
export function doorLines(g: Game, raid: RaidDef): string {
  const q = questDoorOf(g, raid.id);
  if (!q) return '';
  const n = q.steps.filter((x) => x.done).length;
  const col = n === q.steps.length ? '#4cc75a' : '#ff9a7a';
  return (
    `<div class="rline rdoor">Harmonisation : <b>${esc(q.quest)}</b><b class="rcount" style="color:${col}">${n}/${q.steps.length}</b></div>` +
    q.steps.map((x) => `<div class="rline rstep${x.done ? ' done' : ''}">${x.done ? '✓' : '·'} ${esc(x.name)} (${esc(x.dungeon)})</div>`).join('')
  );
}

/** The readiness lines: seats by role, the gear against the recommended, the strangers, the score. */
export function readinessLines(g: Game, raid: RaidDef): string {
  const rd = raidReadiness(g, raid);
  const okCol = rd.guild >= rd.min ? '#4cc75a' : '#ff9a7a';
  const tip = `Les membres de ta guilde en ligne, de niveau ${raid.minLevel}, rangés par rôle, les mieux équipés d’abord ; une classe au-delà de sa part cède sa place à un autre membre de la guilde, jamais à un inconnu. Un tank ou un soigneur en trop prend une place de DPS. Les inconnus viennent dans les classes qui manquent au raid. La préparation : la part des places tenues par ta guilde à l’équipement conseillé (un tank compte triple, un soigneur double).`;
  // startRaid seats a Shadow priest in the last damage stranger's place when no guild priest brings Shadow Weaving: the card says it too.
  const dpsFill = [...rd.fill.dps];
  if (dpsFill.length && shadowSeatWanted(g, raid, rd)) dpsFill[dpsFill.length - 1] = CONFIG.raid.shadowPriest.cls;
  const fill = [...rd.fill.tank, ...rd.fill.heal, ...dpsFill];
  return (
    `<div class="rline" title="${esc(tip)}">${seatsText(rd)}</div>` +
    `<div class="rline rcomp">Classes : ${compLine(g.content, rd.seats.map((s) => s.cls))}</div>` +
    (rd.strangers > 0 && fill.length ? `<div class="rline rcomp">Inconnus : ${compLine(g.content, fill)}</div>` : '') +
    `<div class="rline">Équipement moyen : <b style="color:${gsColor(rd.gs, rd.rec)}">${gsText(rd)}</b> conseillé</div>` +
    `<div class="rline">De ta guilde : <b style="color:${okCol}">${rd.guild}/${rd.size}</b> (au moins ${rd.min}) · inconnus : ${rd.strangers}</div>` +
    `<div class="rline">Préparation : <b>${Math.round(rd.score * 100)} %</b></div>`
  );
}

/** Classes counted and listed, the most numerous first (ties in first-seen order): « Guerrier 3 · Mage 1 », each name in its class's colour. */
export function compLine(content: Game['content'], classes: ClassId[]): string {
  const n = new Map<ClassId, number>();
  for (const c of classes) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([c, k]) => `<span style="color:${classColor(content, c)}">${esc(className(content, c, 'm'))}</span> ${k}`).join(' · ');
}

/** What each loot rule means: the guild window's selector, the raid's tracker. */
export const lootRuleTip = (rule: RaidRun['rule']): string =>
  rule === 'dkp'
    ? `DKP : chaque boss vaincu rapporte ${CONFIG.raid.dkp.perBoss} points aux membres présents. Un objet va à qui en a le plus, et il en paie ${Math.round(CONFIG.raid.dkp.share * 100)} % (au moins ${CONFIG.raid.dkp.min}).`
    : `Maître du butin : tu décides qui reçoit chaque objet. Garder ce dont un membre avait besoin coûte sa loyauté et ${-CONFIG.raid.master.keepPatience} de patience au raid ; le lui donner fait monter sa loyauté.`;

/** A raid of the finder's raid tab: its name and band, its lock, its readiness, and « Lancer le raid » (greyed with the reason). */
export function raidCard(app: App, raid: RaidDef, wk: string): string {
  const g = app.game;
  const zn = raid.zone ? (zoneById(g.content, raid.zone)?.name ?? null) : null;
  const band = `${raid.minLevel}${raid.maxLevel !== raid.minLevel ? ` - ${raid.maxLevel}` : ''}`;
  const why = raidBlock(g, raid, wk);
  return (
    `<div class="rcard" data-rcard="${esc(raid.id)}"><div class="rhead"><b>${esc(raid.name)}</b><span>(${band}) · ${raid.size} joueurs · ${foughtBosses(raid)} boss</span></div>` +
    (zn ? `<div class="dzn">Entrée : ${esc(zn)}</div>` : '') +
    `<div class="rline">${lockLine(g, raid, wk)}</div>${doorLines(g, raid)}${readinessLines(g, raid)}` +
    `<div class="rgo"><button class="btn red" data-raidgo="${esc(raid.id)}"${why ? ` disabled title="${esc(why)}"` : ''}>Lancer le raid</button>${why ? `<span class="rwhy">${esc(why)}</span>` : ''}</div></div>`
  );
}

/** The finder's raid tab: every raid as a card, locked only by what raidBlock says (the level, the guild, the week). */
export function raidList(app: App): string {
  const g = app.game;
  const wk = thisWeek();
  const intro = `Avec ta guilde, au niveau 60, une tentative par semaine : chaque boss vaincu le reste jusqu’à la semaine prochaine, ${CONFIG.raid.tries} wipes sur un boss arrêtent le raid. Les inconnus prennent les places vides.`;
  return `<p class="rintro">${intro}</p>${g.content.raids.map((r) => raidCard(app, r, wk)).join('')}`;
}

/** The guild window's « Raid » panel: the next raid, its readiness and lock, the loot rule (the standings are the pane's: dkpPane). */
export function guildRaidPanel(app: App): string {
  const g = app.game;
  const p = g.player;
  if (!p.guild.founded) return '<div class="gnone">Fonde ta guilde pour lancer des raids : ses membres en ligne y prennent les places.</div>';
  const wk = thisWeek();
  // The world has its seven raids: there is always a next one.
  const raid = nextRaid(g, wk)!;
  const rule = p.guild.lootRule;
  const head = `<div class="rhead"><b>Prochain raid : ${esc(raid.name)}</b><span>${raid.size} joueurs · ${foughtBosses(raid)} boss</span></div><div class="rline">${lockLine(g, raid, wk)}</div>${doorLines(g, raid)}${readinessLines(g, raid)}`;
  const why = raidBlock(g, raid, wk);
  const go = `<div class="rgo"><button class="btn red" data-raidgo="${esc(raid.id)}"${why ? ` disabled title="${esc(why)}"` : ''}>Lancer le raid</button>${why ? `<span class="rwhy">${esc(why)}</span>` : ''}</div>`;
  const ruleTip = `${lootRuleTip('dkp')} ${lootRuleTip('master')}`;
  const sel = `<label class="rrule" title="${esc(ruleTip)}">Butin de raid : <select class="sel" id="glootrule"><option value="dkp"${rule === 'dkp' ? ' selected' : ''}>DKP</option><option value="master"${rule === 'master' ? ' selected' : ''}>Maître du butin</option></select></label>`;
  return `<div class="rpanel">${head}${go}${sel}</div>`;
}

/** The guild window's « Raid » pane: the DKP standings of the whole roster (the hero's line first, in gold, then the most points), or under the master looter rule what the rule means. */
export function dkpPane(app: App): string {
  const g = app.game;
  const p = g.player;
  if (!p.guild.founded) return '<div class="pgrey">Fonde ta guilde pour lancer des raids.</div>';
  if (p.guild.lootRule !== 'dkp') return `<div class="pblock"><div class="ph">Maître du butin</div><div class="pdim">${esc(lootRuleTip('master'))}</div></div>`;
  const rows = [...g.members].sort((a, b) => b.dkp - a.dkp || (a.name < b.name ? -1 : 1));
  return (
    `<div class="pblock"><div class="ph">Points DKP</div><div class="pdim">${esc(lootRuleTip('dkp'))}</div></div><div class="prule"></div>` +
    `<div class="pdkp me"><b>${esc(p.name)}</b><i>${thousands(p.dkp)}</i></div>` +
    rows.map((m) => `<div class="pdkp"><b style="color:${classColor(g.content, m.cls)}" title="${esc(className(g.content, m.cls, m.gender))}">${esc(m.name)}</b><i>${thousands(m.dkp)}</i></div>`).join('')
  );
}

/** « Lancer le raid »: the command, with this week (the windows close with the teleport that follows). */
export const startRaidFromUi = (app: App, raidId: string): unknown => app.send({ type: 'startRaid', raidId, weekId: thisWeek() });
