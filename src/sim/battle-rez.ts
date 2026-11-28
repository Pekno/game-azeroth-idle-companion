import { CONFIG } from './config.ts';
import type { FightOptions, Unit } from './combat/types.ts';
import { isRez } from './combat/spells.ts';
import type { Game } from './game.ts';
import type { Mate } from './types.ts';

/*
 * The battle rez as Classic has it: no limit but each caster's own cooldown (CONFIG.combat.rezCooldownMs), a druid's Rebirth, a
 * warlock's Soulstone. Each pull is a new engine, so what outlives a fight is kept here, on the game's clock, by unit id: who is
 * still on cooldown, and who still holds a stone. A fight is handed what is left of them, and tells back what happens. Everyone,
 * strangers included, is ready until they cast (a stranger arrives ready, as a Classic pick-up player: #64). A warlock has
 * one stone out at a time, on whoever holds it, in this fight or not. It is state of the session, not of the save: a reload finds
 * everyone ready, and nobody holding a stone.
 */

export interface BattleRez {
  /** Game time at which each caster may cast again. */
  ready: Map<string, number>;
  /** The stones laid and not used yet, by holder: the spell, its warlock, and the game time it ends at. */
  stones: Map<string, { spell: number; by: string; until: number }>;
}

export const newBattleRez = (): BattleRez => ({ ready: new Map(), stones: new Map() });

/** What a fight is to carry on, and its hooks: the options every fight of the game passes to the engine. */
export function rezOptions(g: Game, units: ReadonlyMap<string, Mate>): Pick<FightOptions, 'carried' | 'onRez' | 'onStone'> {
  const { ready, stones } = g.battleRez;
  const cooldowns = new Map<string, number>();
  const held = new Map<string, { spell: number; by: string; left: number }>();
  // A warlock's stone still out, wherever it is, holds their next one back: one at a time.
  const out = new Map<string, number>();
  for (const s of stones.values()) if (s.until > g.time) out.set(s.by, Math.max(out.get(s.by) ?? 0, s.until));
  for (const id of units.keys()) {
    const left = Math.max(ready.get(id) ?? 0, out.get(id) ?? 0) - g.time;
    if (left > 0) cooldowns.set(id, left);
    const s = stones.get(id);
    if (s && s.until > g.time) held.set(id, { spell: s.spell, by: s.by, left: s.until - g.time });
  }
  return {
    carried: { cooldowns, stones: held },
    onStone: (holder, by, spell) => {
      ready.set(by.id, g.time + CONFIG.combat.rezCooldownMs);
      stones.set(holder.id, { spell: spell.id, by: by.id, until: g.time + spell.durationMs });
    },
    onRez: (u, by, spell) => {
      if (isRez(spell)) ready.set(by.id, g.time + CONFIG.combat.rezCooldownMs);
      const m = units.get(u.id);
      const from = units.get(by.id);
      if (m && from) rezzed(g, m, from, spell.line);
    },
  };
}

/** A unit fell: a stone it held is spent, standing it up or lost with a wipe. */
export const stoneGone = (g: Game, u: Unit): void => void g.battleRez.stones.delete(u.id);

/** A Rebirth lands, or a Soulstone's holder stands by themselves (`by` is `m`): the line. The death's price stays paid. */
function rezzed(g: Game, m: Mate, by: Mate, line: string): void {
  if (g.run) g.run.rezzes++;
  g.touch('party');
  const spell = Object.values(g.content.classSpells).flatMap((c) => c.lines).find((l) => l.line === line)!.fr;
  if (by === m) g.say(`${m.me ? 'Tu te relèves' : `${m.name} se relève`} en plein combat (${spell}).`, 'gold');
  else if (by.me) g.say(`Tu ressuscites ${m.name} en plein combat (${spell}).`, 'gold');
  else g.say(`${by.name} ${m.me ? 'te ressuscite' : `ressuscite ${m.name}`} en plein combat (${spell}).`, 'gold');
}
