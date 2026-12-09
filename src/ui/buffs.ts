import { artTinted, namedIcon, spellIcon } from '../assets/index.ts';
import type { SpellDef } from '../content/types.ts';
import { frameMates, heroAuras, mateAuras, targetAuras, type AuraView } from '../sim/auras.ts';
import type { Game } from '../sim/game.ts';
import { heroSeg, riding } from '../sim/zone.ts';
import { auraSignature, DEBUFF_COLOR, heroOrder, mountIconName, partyOrder, targetOrder, timeText } from './buffs-model.ts';
import { $ } from './kit.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';

/*
 * The buff frame, Classic's: the hero's auras at the top right, left of the minimap (buffs on one row, debuffs under them), the
 * front monster's under the target frame (debuffs first). An icon is the spell's, 24 px, with the client's debuff border tinted
 * by what dispels it, the time left under it and « ×N » for a stack. Out of a fight the hero's row is the standing set
 * (sim/auras.ts): the posture and the long buffs, with no timer. A partner's sit under the bars of their party frame, smaller and
 * with no timer (the tooltip has it). While the hero rides (sim/zone.ts riding) the row's first buff is the mount's, with no timer
 * (`data-mount`, the race's mount icon; its tooltip is ui/spell-tip.ts's). The tooltip is ui/spell-tip.ts's (`data-aura`, `data-who`).
 */

/** Whose auras: the hero's, the target's, or the partner's of a party frame (its index). */
export type AuraWho = 'hero' | 'target' | number;

/** `data-who` read back. */
export const auraWho = (s: string | undefined): AuraWho => (s === 'target' ? 'target' : !s || s === 'hero' ? 'hero' : Number(s));

/** The border over a harmful aura: the client's, tinted by `dispel` (a plain red when none). */
const borderOf = (spell: SpellDef): string => artTinted('debuffBorder', DEBUFF_COLOR[spell.dispel ?? 'none']);

interface Row {
  el: HTMLElement;
  who: AuraWho;
  sig: string;
  auras: AuraView[];
}

const rows: Row[] = [];
let lastText = 0;

/** The auras of a side, as the tooltip reads them. */
export function aurasOf(g: Game, who: AuraWho): AuraView[] {
  if (who === 'hero') return heroAuras(g);
  if (who === 'target') return targetAuras(g);
  const m = frameMates(g)[who];
  return m ? mateAuras(g, m) : [];
}

function auraHTML(a: AuraView, who: AuraWho): string {
  const border = a.debuff ? `<i class="bb" style="background-image:url(${borderOf(a.spell)})"></i>` : '';
  return (
    `<span class="bf${a.debuff ? ' bd' : ''}" data-aura="${a.spell.id}" data-who="${who}" tabindex="0">` +
    `<img src="${spellIcon(a.spell)}" alt="">${border}${typeof who === 'number' ? '' : `<b class="bt">${timeText(a.left)}</b>`}` +
    `<b class="bs">${a.stacks > 1 ? `×${a.stacks}` : ''}</b></span>`
  );
}

/** The mount's buff while the hero rides: its tier (1 or 2) and the icon's name, null on foot and while they swim (the sim dismounts them in the water: the road scene draws them on foot there too). */
export function mountBuff(g: Game): { tier: 1 | 2; icon: string } | null {
  return riding(g) && heroSeg(g) !== 'water' ?{ tier: g.player.mount === 2 ? 2 : 1, icon: mountIconName(g.player.race, g.player.mount) } : null;
}

function mountHTML(m: { tier: 1 | 2; icon: string }): string {
  return `<span class="bf bm" data-mount="${m.tier}" tabindex="0"><img src="${namedIcon(m.icon)}" alt=""></span>`;
}

function fill(row: Row, auras: AuraView[], mount: { tier: 1 | 2; icon: string } | null = null): void {
  const sig = auraSignature(auras) + (mount ? `|m${mount.tier}${mount.icon}` : '');
  row.auras = auras;
  if (sig === row.sig) return;
  row.sig = sig;
  const part = (debuff: boolean): string => {
    const html = (debuff || !mount ? '' : mountHTML(mount)) + auras.filter((a) => a.debuff === debuff).map((a) => auraHTML(a, row.who)).join('');
    return html ? `<div class="bfrow">${html}</div>` : '';
  };
  row.el.innerHTML = row.who === 'hero' ? part(false) + part(true) : part(true) + part(false);
  row.el.hidden = !sig;
}

/** Registers the two containers of index.html. Called once at boot. */
export function initBuffs(): void {
  rows.length = 0;
  rows.push({ el: $('buffs'), who: 'hero', sig: '\0', auras: [] }, { el: $('tbuffs'), who: 'target', sig: '\0', auras: [] });
}

/** Puts the target's row under its frame, left-aligned with the name bar (screen px; hud.ts calls it when the frame is drawn). */
export function placeTargetBuffs(left: number, top: number): void {
  const el = $('tbuffs');
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

/** The partners' rows (the `#pa<i>` of their party frames): each drawn again when its auras change, or its frame was. */
export function renderPartyAuras(g: Game): void {
  frameMates(g).forEach((m, i) => {
    const el = m.me ? null : document.getElementById(`pa${i}`);
    if (!el) return;
    const auras = partyOrder(mateAuras(g, m));
    const sig = auraSignature(auras);
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    el.innerHTML = auras.map((a) => auraHTML(a, i)).join('');
  });
}

/** Each frame: redraws a row when its auras change, and the timers' texts every 250 ms. */
export function renderBuffs(app: App): void {
  if (!rows.length) initBuffs();
  const g = app.game;
  const [hero, target] = rows;
  fill(hero, heroOrder(heroAuras(g)), mountBuff(g));
  if ($('target').hidden) {
    target.el.hidden = true;
    target.sig = '\0';
  } else {
    fill(target, targetOrder(targetAuras(g)));
  }
  renderPartyAuras(g);
  const now = performance.now();
  if (now - lastText < 250) return;
  lastText = now;
  for (const r of rows) {
    if (r.el.hidden) continue;
    const spans = r.el.querySelectorAll<HTMLElement>('.bf');
    // The DOM lists the buffs then the debuffs (hero) or the reverse (target): match each span to its aura by id.
    for (const s of spans) {
      const a = r.auras.find((x) => String(x.spell.id) === s.dataset.aura && x.debuff === s.classList.contains('bd'));
      const t = s.querySelector<HTMLElement>('.bt');
      if (a && t) {
        const txt = timeText(a.left);
        if (t.textContent !== txt) t.textContent = txt;
      }
    }
  }
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  rows.length = 0;
  lastText = 0;
});
