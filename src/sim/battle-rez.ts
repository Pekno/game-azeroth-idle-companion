import { tr } from '../i18n/index.ts';
import { CONFIG } from './config.ts';
import type { FightOptions, Unit } from './combat/types.ts';
import type { SpellDef } from '../content/types.ts';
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
  /** Every other spell's cooldown, by unit id, as the game time each is ready at (spell ids and categories apart). */
  spells: Map<string, { cds: Map<number, number>; cats: Map<number, number> }>;
  /** The last fight built, whose own cooldowns are not yet written in `spells`: its units and the game time it began at. */
  live: { units: ReadonlyMap<string, Unit>; from: number } | null;
}

export const newBattleRez = (): BattleRez => ({ ready: new Map(), stones: new Map(), spells: new Map(), live: null });

/**
 * The cooldowns of the last fight, written into the ledger (a fight's clock begins at 0 at its pull: its game time is `from` + its own).
 * Done when the next fight is built or a break reads the ledger, so every way a fight ends (won, wiped, abandoned) is covered.
 * A unit's entry is replaced whole: a cooldown the fight reset (Cold Snap) is gone. The rez's and stone's categories are the
 * ledger's `ready` instead.
 */
function settle(g: Game): void {
  const live = g.battleRez.live;
  if (!live) return;
  g.battleRez.live = null;
  for (const [id, u] of live.units) {
    const own = new Set<number>();
    for (const r of u.rotation) if ((r.cond === 'rez' || r.cond === 'stone') && r.spell.category) own.add(r.spell.category);
    const cds = new Map<number, number>();
    const cats = new Map<number, number>();
    for (const [k, until] of u.cds) if (live.from + until > g.time) cds.set(k, live.from + until);
    for (const [k, until] of u.catCds) if (!own.has(k) && live.from + until > g.time) cats.set(k, live.from + until);
    if (cds.size || cats.size) g.battleRez.spells.set(id, { cds, cats });
    else g.battleRez.spells.delete(id);
  }
}

/** Game ms left on a unit's cooldown of a spell, its own and its category's (0: ready). */
export function cooldownLeft(g: Game, id: string, spell: SpellDef): number {
  settle(g);
  const e = g.battleRez.spells.get(id);
  if (!e) return 0;
  return Math.max(0, (e.cds.get(spell.id) ?? 0) - g.time, spell.category ? (e.cats.get(spell.category) ?? 0) - g.time : 0);
}

/** A spell cast outside a fight (a break's Evocation) is on cooldown for `ms` from now, for the next pull too. */
export function startCooldown(g: Game, id: string, spell: SpellDef, ms: number): void {
  settle(g);
  const e = g.battleRez.spells.get(id) ?? { cds: new Map(), cats: new Map() };
  e.cds.set(spell.id, g.time + ms);
  g.battleRez.spells.set(id, e);
}

/** What a fight is to carry on, and its hooks: the options every fight of the game passes to the engine. */
export function rezOptions(g: Game, units: ReadonlyMap<string, Mate>): Pick<FightOptions, 'carried' | 'onRez' | 'onStone' | 'onStart'> {
  settle(g);
  const { ready, stones } = g.battleRez;
  const spells = new Map<string, { cds: Map<number, number>; cats: Map<number, number> }>();
  // (A pet's cooldowns are kept by its owner: its id is `<owner>:pet`.)
  for (const id of g.battleRez.spells.keys()) {
    if (!units.has(id) && !(id.endsWith(':pet') && units.has(id.slice(0, -4)))) continue;
    const e = g.battleRez.spells.get(id)!;
    const left = (m: Map<number, number>): Map<number, number> => new Map([...m].filter(([, t]) => t > g.time).map(([k, t]) => [k, t - g.time]));
    spells.set(id, { cds: left(e.cds), cats: left(e.cats) });
  }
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
    carried: { cooldowns, stones: held, spells },
    onStart: (all) => void (g.battleRez.live = { units: new Map([...all].filter(([id, u]) => units.has(id) || (u.kind === 'pet' && !!u.owner && units.has(u.owner)))), from: g.time }),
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
  if (by === m) g.say(tr`${m.me ? tr('Tu te relèves') : tr`${m.name} se relève`} en plein combat (${spell}).`, 'gold');
  else if (by.me) g.say(tr`Tu ressuscites ${m.name} en plein combat (${spell}).`, 'gold');
  else g.say(tr`${by.name} ${m.me ? tr('te ressuscite') : tr`ressuscite ${m.name}`} en plein combat (${spell}).`, 'gold');
}
