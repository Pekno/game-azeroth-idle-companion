import { tr } from '../i18n/index.ts';
import { EMERGENCY_CONDS, pickTarget } from './combat/index.ts';
import { CONFIG } from './config.ts';
import type { SpellDef } from '../content/types.ts';
import { readyAt } from './combat/spells.ts';
import type { HandResult } from './combat/index.ts';
import { HERO_ID } from './combat-party.ts';
import type { Game } from './game.ts';
import { fightNow } from './potion.ts';

/* The player's hands in a fight (issue #483): the hero's interrupt and an emergency cooldown cast now, ahead of the automatic rule. */

/** What the hero's refused click says, in one French red line (spell names stay English, as the game's do). */
function refusal(why: Exclude<HandResult, 'ok'>, name: string, leftMs: number): string | null {
  switch (why) {
    case 'dead': return tr('Tu ne peux pas : tu es mort.');
    case 'stunned': return tr('Tu ne peux pas : tu es étourdi.');
    case 'busy': return tr('Tu incantes déjà.');
    case 'none': return null;
    case 'cooldown': return tr`${name} n’est pas prêt : encore ${Math.max(1, Math.ceil(leftMs / 1000))} s.`;
    case 'blocked': return tr`Tu ne peux pas lancer ${name} maintenant.`;
    case 'noTarget': return null;
  }
}

/** The hero's spell the click names, for its refusal's line: the first interrupt of the bar, or the emergency line. */
function entryOf(g: Game, what: { kind: 'interrupt' } | { kind: 'emergency'; line: string }) {
  const u = fightNow(g)?.units.get(HERO_ID);
  const r = u?.rotation.find((x) => (what.kind === 'interrupt' ? x.cond === 'interrupt' : x.line === what.line && EMERGENCY_CONDS.includes(x.cond)));
  return { u, r };
}

function byHand(g: Game, what: { kind: 'interrupt' } | { kind: 'emergency'; line: string }): void {
  const fight = fightNow(g);
  if (!fight) return;
  const r = fight.castByHand(what);
  if (r === 'ok') return;
  // (An interrupt with no cast to cut says nothing: the cast ended in the same tick. An emergency with nobody to protect says so.)
  if (r === 'noTarget') return void (what.kind === 'emergency' ? g.say(tr('Personne à protéger.'), 'red') : undefined);
  const { u, r: e } = entryOf(g, what);
  const left = u && e ? readyAt(u, e.spell, fight.now) - fight.now : 0;
  const line = refusal(r, e?.spell.name ?? '', left);
  if (line) g.say(line, 'red');
}

/** The `interruptNow` command: the hero's interrupt on the foe that is casting, now, when it is ready. */
export function interruptNow(g: Game): void {
  byHand(g, { kind: 'interrupt' });
}

/** The `emergency` command: the hero's emergency line (`line`, of the rotation's defensive, protect or mana-gift entries) now. */
export function emergency(g: Game, line: string): void {
  byHand(g, { kind: 'emergency', line });
}

/** The cast a click on the target frame would cut (the views below read the same unit and `pickTarget(…, true)` as the commands). */
export interface InterruptView {
  /** The casting foe's unit id and name. */
  foe: string;
  foeName: string;
  /** The foe's spell, and the fight times it started and ends at (`fight.now` scale). */
  spell: SpellDef;
  start: number;
  until: number;
  /** The hero's interrupt (its spell's name, English as the game's), and the time left before it is ready (0 when ready). */
  name: string;
  readyInMs: number;
}

/** The casting foe a click would cut now, or null (out of a fight, no cast, or the hero has no interrupt). */
export function interruptView(g: Game): InterruptView | null {
  const fight = fightNow(g);
  const u = fight?.units.get(HERO_ID);
  if (!fight || !u || !u.alive) return null;
  const r = u.rotation.find((x) => x.cond === 'interrupt');
  if (!r) return null;
  const foe = pickTarget(u, r, fight, true);
  if (!foe?.casting) return null;
  return { foe: foe.id, foeName: foe.name, spell: foe.casting.spell, start: foe.casting.start, until: foe.casting.until, name: r.spell.name, readyInMs: Math.max(0, readyAt(u, r.spell, fight.now) - fight.now) };
}

/** One emergency line of the hero's rotation: castable now, and glowing (the fight is going wrong enough to press it). */
export interface EmergencyView {
  line: string;
  ready: boolean;
  glow: boolean;
}

/** The hero's emergency lines (the rotation's defensive, protect and mana-gift entries), empty out of a fight. */
export function emergencyView(g: Game): EmergencyView[] {
  const fight = fightNow(g);
  const u = fight?.units.get(HERO_ID);
  if (!fight || !u || !u.alive) return [];
  const C = CONFIG.emergency;
  const out: EmergencyView[] = [];
  for (const r of u.rotation) {
    if (!EMERGENCY_CONDS.includes(r.cond) || out.some((e) => e.line === r.line)) continue;
    const ready = readyAt(u, r.spell, fight.now) <= fight.now;
    let need = false;
    if (r.cond === 'defensive') need = u.hp / Math.max(1, u.stats.hpMax) < C.glowBelow;
    else {
      const t = ready ? pickTarget(u, r, fight, true) : null;
      if (t) need = r.cond === 'protect' ? t.hp / Math.max(1, t.stats.hpMax) < C.glowBelow : t.role === 'heal' && t.manaMax > 0 && t.mana / t.manaMax < C.manaGlowBelow;
    }
    out.push({ line: r.line, ready, glow: ready && need });
  }
  return out;
}
