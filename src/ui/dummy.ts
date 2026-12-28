import { decimal, percent, tr } from '../i18n/index.ts';
import { spellIcon } from '../assets/index.ts';
import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { dummyBlock, dummyDps, dummyLevel, dummyMeter, dummyPetDealt, dummyRunning, type DummyTry } from '../sim/dummy.ts';
import { className } from '../sim/hero.ts';
import { fmtT, thousands } from '../sim/text.ts';
import { spellName } from './combat-log.ts';
import { cbx, esc, TONE } from './kit.ts';
import { rateText } from './meter.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';

/*
 * The Town window's « Mannequin » tab (sim/dummy.ts, render/dummy-yard.ts): the training dummy's level, « Combattre » / « Arrêter » and
 * « Réinitialiser », then the try under way (its setup, time, damage and DPS, the pet's share), its meter spell by spell (the game's
 * spell names and client icons, best first: hits, crits, total, share, DPS) and the tries archived by the resets, the best in green.
 * The buttons are drawn with the page (the sim touches the `shop` flag on every start, stop, reset and level); the numbers live in a
 * region of their own, written again by `updateDummy` four times a second while the fight runs, so a click never lands on a
 * button drawn over.
 */

/** The client's crossed swords, for the white blows (the meter's spell 0: the main hand, the shots, the wand, the pets' bites). */
const AUTO_ICON = 'ability_meleedamage';

/** A percent with its decimal when it is small: « 29 % », « 4,2 % ». */
const pct = (x: number): string => `${x < 10 && x > 0 ? x.toFixed(1).replace('.', decimal()) : Math.round(x)}${percent()}`;

/** A spell's icon, or nothing for one the client has no icon for (a proc, a pet's ability). */
const iconOf = (g: Game, id: number): string => {
  const icon = id === 0 ? AUTO_ICON : g.content.spells[id]?.icon;
  if (!icon) return '<span class="sic"></span>';
  return `<img class="px sic" src="${spellIcon({ icon })}" alt="">`;
};

/** « Attaque auto », or the spell's name as the spellbook says it. */
const nameOfSpell = (g: Game, id: number): string => (id === 0 ? tr('Attaque auto') : g.content.spells[id] ? spellName(g.content, g.content.spells[id]) : tr`Sort ${id}`);

/** The spell lists a spell's healing only (its amount is not damage). */
const healOnly = (g: Game, id: number): boolean => {
  const fx = g.content.spells[id]?.effects ?? [];
  return fx.length > 0 && !fx.some((e) => e.kind === 'damage') && fx.some((e) => e.kind === 'heal');
};

/** The try under way's setup as the page says it: « Essai 3 · Armes (Guerrier) · niv. 30 · Score 312 ». */
function setupText(g: Game): string {
  const d = g.dummy;
  const now = d.at;
  const spec = now?.spec ?? g.hero.def.specs[g.hero.role]?.name ?? g.hero.role;
  const lv = now?.level ?? dummyLevel(g);
  const gs = now?.gs ?? g.gearScore();
  const boss = now?.boss ?? d.level === 'boss';
  return tr`Essai ${(g.player.dummyTries[0]?.n ?? 0) + 1} · ${esc(spec)} (${esc(className(g.content, g.player.cls, g.player.gender))}) · niv. ${lv}${boss ? tr(' élite') : ''} · Score ${gs}`;
}

/** The meter's rows, best first: the spells (and the white blows) that did damage. */
function rows(g: Game): string {
  const m = dummyMeter(g);
  const secs = m.activeMs / 1000;
  const list = [...m.bySpell].filter(([id, s]) => s.amount > 0 && !healOnly(g, id)).sort((a, b) => b[1].amount - a[1].amount);
  if (!list.length) return `<div class="snote">${tr`Aucun coup pour l’instant : lance le combat.`}</div>`;
  const top = Math.max(1, list[0][1].amount);
  const body = list
    .map(([id, s]) => {
      const share = m.dealt > 0 ? (100 * s.amount) / m.dealt : 0;
      return (
        `<div class="dmr"><i style="width:${Math.round((100 * s.amount) / top)}%;background:${classColor(g.content, g.player.cls)}"></i>` +
        `<span class="dmn">${iconOf(g, id)}${esc(nameOfSpell(g, id))}</span><span class="dmc">${thousands(s.n)}</span>` +
        `<span class="dmc">${s.n ? pct((100 * s.crits) / s.n) : '–'}</span><span class="dmc">${thousands(s.amount)}</span>` +
        `<span class="dmc">${pct(share)}</span><span class="dmc">${secs > 0 ? rateText(s.amount / secs) : '–'}</span></div>`
      );
    })
    .join('');
  return (
    `<div class="dmr dmh"><span class="dmn">${tr`Sort`}</span><span class="dmc">${tr`Coups`}</span><span class="dmc">${tr`Crit.`}</span><span class="dmc">${tr`Total`}</span><span class="dmc">%</span><span class="dmc">${tr`DPS`}</span></div>` +
    body
  );
}

/** An archived try on one line: « Essai 2 · Armes · niv. 30 · 2:05 · 131,8 DPS · Score 298 », its number first. */
const tryLine = (t: DummyTry, best: boolean): string =>
  `<div class="dmt${best ? ' best' : ''}"><b>${tr`Essai ${t.n}`}</b><span>${tr`${esc(t.spec)} · niv. ${t.level}${t.boss ? tr(' élite') : ''} · ${fmtT(t.ms)}`}</span>` +
  `<span class="dmtv">${tr`${rateText(t.dps)} DPS`}</span><span class="dmtg">${tr`${thousands(t.dealt)} dégâts · Score ${t.gs}`}</span></div>`;

/** The numbers: the try under way, its meter, the earlier tries (a region of the page: `updateDummy` writes it again while the fight runs). */
function live(g: Game): string {
  const m = dummyMeter(g);
  const pet = Math.round(dummyPetDealt(g));
  const run = dummyRunning(g);
  const dps = dummyDps(g);
  const tries = g.player.dummyTries;
  const best = tries.reduce((b, t) => Math.max(b, t.dps), 0);
  return (
    `<div class="dmcur"><div class="dmset">${setupText(g)}</div>` +
    `<div class="dmnum"><b class="dmdps"${run ? ` style="color:${TONE.gold}"` : ''}>${tr`${rateText(dps)} DPS`}</b><span>${tr`${thousands(m.dealt)} dégâts · ${fmtT(m.activeMs)}${pet > 0 ? tr` · dont familier ${thousands(pet)}` : ''}`}</span></div></div>` +
    `<div class="dmtab">${rows(g)}</div>` +
    `<div class="tsec">${tr`Essais précédents`}</div>` +
    (tries.length ? tries.map((t) => tryLine(t, t.dps >= best && tries.length > 1)).join('') : `<div class="snote">${tr`Un essai se range ici quand tu le réinitialises, ou quand ton niveau, ta spécialisation ou ton équipement change.`}</div>`)
  );
}

/** The tab's page: the level, the buttons, then the live region. */
export function dummyBody(app: App): string {
  const g = app.game;
  const d = g.dummy;
  const run = dummyRunning(g);
  const block = run ? null : dummyBlock(g);
  const lvl = (id: 'same' | 'boss', label: string) => `<div class="dr" data-act="dummyLevel" data-level="${id}" role="radio" aria-checked="${d.level === id}">${cbx(d.level === id)}<span>${label}</span></div>`;
  const L = g.player.level;
  const numbers = live(g);
  shown = numbers;
  return (
    `<div class="shopq">${tr`« Frappe le mannequin pour mesurer tes dégâts. »`}</div>` +
    `<div class="tsec">${tr`Niveau du mannequin`}</div>` +
    lvl('same', tr`Ton niveau (${L})`) +
    lvl('boss', tr`Boss (${L + 3}, élite)`) +
    `<div class="dmbtns">` +
    (run
      ? `<button class="btn dmgo" data-act="dummyStop"><i class="dmstop"></i>${tr`Arrêter`}</button>`
      : `<button class="btn dmgo" data-act="dummyStart"${block ? ` disabled title="${esc(block)}"` : ''}><i class="dmplay"></i>${tr`Combattre`}</button>`) +
    `<button class="btn" data-act="dummyReset" title="${tr`Range l’essai en cours dans les essais précédents et remet le compteur à zéro`}">${tr`Réinitialiser`}</button></div>` +
    (block ? `<div class="snote rwhy">${esc(block)}</div>` : '') +
    `<div id="dmLive">${numbers}</div>`
  );
}

/** What the tab's door says: « 142,3 DPS » while it runs (gold), « Prêt » otherwise. */
export function dummyDoor(g: Game): { lines: string[]; tone: 'gold' | '' } {
  if (dummyRunning(g)) return { lines: [tr`${rateText(dummyDps(g))} DPS`], tone: 'gold' };
  const dps = dummyDps(g);
  return { lines: [dps > 0 ? tr`${rateText(dps)} DPS` : tr('Prêt')], tone: '' };
}

let shown = '';

/** Writes the page's numbers again (every 250 ms while the Town window shows the tab): an unchanged region is left alone. */
export function updateDummy(app: App): void {
  const el = document.getElementById('dmLive');
  if (!el) {
    shown = '';
    return;
  }
  const html = live(app.game);
  if (html === shown) return;
  shown = html;
  el.innerHTML = html;
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  shown = '';
});
