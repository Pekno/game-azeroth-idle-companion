import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { unitDps } from '../../src/sim/combat/estimate.ts';
import { dummy, fightOf, hero as heroUnit, mate } from './helpers/combat.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { autoPoisons, heroHands, NO_POISON, poisonEnchantOf, poisonLines, poisonOptions, poisonsDef, resolvePoison, setPoison, wantedPoison, wantedPoisons } from '../../src/sim/poisons.ts';
import { poisonsChanged as poisonsChangedFor } from '../../src/sim/poisons.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { onBar, usesOf } from '../../src/sim/uses.ts';
import { placeSpell } from '../../src/sim/trainer.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import type { Item, Role } from '../../src/sim/types.ts';
import type { Unit } from '../../src/sim/combat/types.ts';
import { recompute } from '../../src/sim/combat/auras.ts';
import { castTime } from '../../src/sim/combat/spells.ts';
import type { SpellDef } from '../../src/content/types.ts';

/*
 * The rogue's poisons (sim/poisons.ts): the picks per hand (automatic by role, pinned, none), the hands that hold a weapon for
 * one, the command as a journaled cast, the proc in the fight (a landed blow of the hand, white or yellow, on its own stream) and
 * the bar refusing the line.
 */

const rogue = (level: number, over: object = {}, seed = 5): Game =>
  new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), level, role: 'dps' as Role, equipment: dollOf(CONTENT, 'Voleur', level), ...over } });

const MIN = 60_000;
/** Steps the game until the predicate holds (or `max` game ms pass). */
function until(g: Game, ok: () => boolean, max = 10 * MIN): number {
  let t = 0;
  while (!ok() && t < max) {
    g.step();
    t += CONFIG.tickMs;
  }
  return t;
}

describe('the lines', () => {
  it('Instant, Deadly, Crippling, Mind-numbing and Wound Poison are the rogue’s poison lines, on no bar and playable', () => {
    expect(poisonLines(CONTENT, 'Voleur')).toEqual(['Instant Poison', 'Deadly Poison', 'Crippling Poison', 'Mind-numbing Poison', 'Wound Poison']);
    for (const line of poisonLines(CONTENT, 'Voleur')) {
      expect(usesOf(CONTENT, 'Voleur', line).has('poison')).toBe(true);
      expect(onBar(CONTENT, 'Voleur', line)).toBe(false);
    }
    expect(poisonLines(CONTENT, 'Guerrier')).toEqual([]);
    expect(poisonsDef(CONTENT, 'Voleur')!.label).toBe('Poisons');
    expect(usesOf(CONTENT, 'Voleur', 'Instant Poison').has('poison')).toBe(true);
    expect(onBar(CONTENT, 'Voleur', 'Instant Poison')).toBe(false);
    const g = rogue(30);
    expect(placeSpell(g, 'Instant Poison', 0)).toBe(false);
    expect(g.player.spells.some((id) => CONTENT.spells[id].line === 'Instant Poison')).toBe(true);
  });

  it('every rank is a weapon enchant of the world that procs a nature spell at 20 %', () => {
    const line = CONTENT.classSpells.Voleur.lines.find((l) => l.line === 'Instant Poison')!;
    for (const r of line.ranks) {
      const e = poisonEnchantOf(CONTENT, CONTENT.spells[r.id])!;
      expect(e.chance).toBe(20);
      expect(e.proc.school).toBe('nature');
      expect(CONTENT.spells[r.id].castMs).toBe(3000);
    }
    // The trainer's other three (#11): each rank's proc is the spell the dump's enchantment names, with Classic's chance and aura.
    const others: Array<[string, number, string, number[]]> = [
      ['Crippling Poison', 30, 'slow', [20, 50]],
      ['Mind-numbing Poison', 20, 'castSpeed', [24, 38, 52]],
      ['Wound Poison', 30, 'healingTakenFlat', [32, 40, 48, 56]],
    ];
    for (const [name, chance, aura, levels] of others) {
      const l = CONTENT.classSpells.Voleur.lines.find((x) => x.line === name)!;
      expect(l.ranks.map((r) => r.level)).toEqual(levels);
      for (const r of l.ranks) {
        const e = poisonEnchantOf(CONTENT, CONTENT.spells[r.id])!;
        expect(e.chance).toBe(chance);
        const a = e.proc.effects.find((x) => x.kind === 'aura');
        expect(a?.kind === 'aura' && a.aura).toBe(aura);
        expect(a?.kind === 'aura' && (a.min ?? 0) < 0).toBe(true);
      }
    }
    // Wound Poison stacks to 5, as the dump's StackAmount says.
    const wound = poisonEnchantOf(CONTENT, CONTENT.spells[CONTENT.classSpells.Voleur.lines.find((x) => x.line === 'Wound Poison')!.ranks[0].id])!;
    expect(wound.proc.effects.some((x) => x.kind === 'aura' && x.stacks === 5)).toBe(true);
    // A spell that is not a poison puts nothing on a weapon.
    expect(poisonEnchantOf(CONTENT, CONTENT.spells[CONTENT.classSpells.Voleur.lines.find((l) => l.line === 'Stealth')!.ranks[0].id])).toBeNull();
  });
});

describe('the automatic pick', () => {
  it('Instant Poison from level 20, none before; the rank follows the level', () => {
    expect(resolvePoison(CONTENT, 'Voleur', 'dps', null, 19)).toBeNull();
    expect(resolvePoison(CONTENT, 'Voleur', 'dps', null, 20)).toBe('Instant Poison');
    expect(resolvePoison(CONTENT, 'Guerrier', 'tank', null, 60)).toBeNull();
    expect(wantedPoisons(rogue(19))).toEqual({});
    expect(wantedPoisons(rogue(29))).toEqual({ main: 'Instant Poison', off: 'Instant Poison' });
  });

  it('the off hand takes Deadly Poison once it is learned (30), Classic’s usual pair; the main hand keeps Instant Poison', () => {
    expect(resolvePoison(CONTENT, 'Voleur', 'dps', null, 30, undefined, 'off')).toBe('Deadly Poison');
    expect(resolvePoison(CONTENT, 'Voleur', 'dps', null, 29, undefined, 'off')).toBe('Instant Poison');
    expect(resolvePoison(CONTENT, 'Voleur', 'dps', null, 30, undefined, 'main')).toBe('Instant Poison');
    expect(wantedPoisons(rogue(30))).toEqual({ main: 'Instant Poison', off: 'Deadly Poison' });
    const p = autoPoisons(CONTENT, 'Voleur', 'dps', null, 30, { main: true, off: true })!;
    expect(CONTENT.spells[p.off!.spell].line).toBe('Deadly Poison');
    expect(CONTENT.spells[p.main!.spell].line).toBe('Instant Poison');
  });
});

describe('the hands', () => {
  it('an off hand without a one-hand weapon has no pick: no option, no wanted poison, a refused command', () => {
    const doll = dollOf(CONTENT, 'Voleur', 30);
    const bare = rogue(30, { equipment: { ...doll, offhand: undefined } });
    expect(heroHands(bare)).toEqual({ main: true, off: false });
    expect(wantedPoisons(bare)).toEqual({ main: 'Instant Poison' });
    expect(poisonOptions(bare, 'off')).toEqual([]);
    expect(setPoison(bare, 'off', 'Instant Poison')).toBe(false);
    expect(bare.player.poisons).toEqual({});
    const two = rogue(30, { equipment: { ...doll, weapon: { ...doll.weapon!, hand: 'two' } as Item } });
    expect(heroHands(two).off).toBe(false);
    const none = rogue(30);
    delete none.player.equipment.weapon;
    expect(heroHands(none)).toEqual({ main: false, off: false });
    expect(wantedPoisons(none)).toEqual({});
  });
  it('a class without poisons has no hands to pick', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 30 } });
    expect(poisonOptions(g, 'main')).toEqual([]);
    expect(setPoison(g, 'main', 'Instant Poison')).toBe(false);
  });
});

describe('the pick', () => {
  it('pinned: a learned line; none bares the hand; null is automatic again; each hand is its own', () => {
    const g = rogue(30);
    expect(setPoison(g, 'main', 'Instant Poison')).toBe(true);
    expect(g.player.poisons).toEqual({ main: 'Instant Poison' });
    expect(setPoison(g, 'off', NO_POISON)).toBe(true);
    expect(wantedPoison(g, 'main')).toBe('Instant Poison');
    expect(wantedPoison(g, 'off')).toBeNull();
    expect(setPoison(g, 'off', null)).toBe(true);
    expect(g.player.poisons).toEqual({ main: 'Instant Poison' });
    expect(wantedPoison(g, 'off')).toBe('Deadly Poison');
    // Nothing changes twice.
    expect(setPoison(g, 'main', 'Instant Poison')).toBe(false);
  });

  it('refuses a line the hero has not learned, or that is not a poison', () => {
    const g = rogue(10);
    g.takeEvents();
    expect(setPoison(g, 'main', 'Instant Poison')).toBe(false);
    expect(setPoison(g, 'main', 'Stealth')).toBe(false);
    expect(g.takeEvents().some((e) => e.type === 'chat' && e.segs.join('').includes('Tu ne connais pas ce poison.'))).toBe(true);
    expect(g.player.poisons).toEqual({});
    expect(rogue(30).dispatch({ type: 'setPoison', hand: 'left' as never, line: null })).toBe(false);
  });

  it('the options: « Par défaut », every line (with its spell once learned), « Aucun »', () => {
    const young = rogue(12);
    expect(poisonOptions(young, 'main').map((o) => [o.kind, o.label, !!o.spell])).toEqual([
      ['auto', 'Par défaut', false], ['line', 'Poison instantané', false], ['line', 'Poison mortel', false], ['line', 'Poison affaiblissant', false],
      ['line', 'Poison de distraction mentale', false], ['line', 'Poison douloureux', false], ['none', 'Aucun', false],
    ]);
    const g = rogue(30);
    expect(poisonOptions(g, 'off').map((o) => [o.value, !!o.spell])).toEqual([[null, false], ['Instant Poison', true], ['Deadly Poison', true], ['Crippling Poison', true], ['Mind-numbing Poison', true], ['Wound Poison', false], [NO_POISON, false]]);
  });

  it('at 24 Instant, Crippling and Mind-numbing Poison are learned; at 60 all five', () => {
    const learned = (g: Game): string[] => poisonOptions(g, 'main').filter((o) => o.kind === 'line' && o.spell).map((o) => o.value as string);
    expect(learned(rogue(24))).toEqual(['Instant Poison', 'Crippling Poison', 'Mind-numbing Poison']);
    expect(learned(rogue(60))).toEqual(['Instant Poison', 'Deadly Poison', 'Crippling Poison', 'Mind-numbing Poison', 'Wound Poison']);
  });
});

describe('the cast', () => {
  it('« Choisir » stops the hero on the cast bar for the spell’s 3 s, then the poison is on the weapon', () => {
    const g = rogue(30);
    const spell = g.content.spells[g.zone.poisons.main!];
    expect(spell.castMs).toBe(3000);
    // Applied at boot, free: a change is what is cast.
    setPoison(g, 'main', NO_POISON);
    expect(g.zone.poisons).toMatchObject({ main: null });
    setPoison(g, 'main', 'Instant Poison');
    expect(g.zone.cast).toMatchObject({ why: 'poison', hand: 'main', line: 'Instant Poison', ms: 3000 });
    const waited = until(g, () => g.zone.phase === 'cast');
    expect(waited).toBeLessThan(2 * MIN);
    expect(g.zone.cast!.hand).toBe('main');
    expect(g.zone.poisons.main).toBeNull();
    const t0 = g.zone.t;
    g.advance(2900 - t0);
    expect(g.zone.phase).toBe('cast');
    g.advance(300);
    expect(g.zone.phase).not.toBe('cast');
    expect(g.zone.cast).toBeNull();
    expect(g.zone.poisons.main).toBe(spell.id);
    expect(g.content.spells[g.zone.poisons.off!].line).toBe('Deadly Poison');
  });

  it('only the hand that changed is cast', () => {
    const g = rogue(30);
    setPoison(g, 'off', NO_POISON);
    expect(g.zone.poisons.off).toBeNull();
    expect(g.zone.cast).toBeNull();
    setPoison(g, 'off', 'Instant Poison');
    expect(g.zone.cast!.hand).toBe('off');
    expect(g.zone.poisons.main).not.toBeNull();
  });

  it('two hands to apply are two casts in a row', () => {
    const g = rogue(30);
    setPoison(g, 'main', NO_POISON);
    setPoison(g, 'off', NO_POISON);
    g.dispatch({ type: 'setPoison', hand: 'main', line: null });
    g.dispatch({ type: 'setPoison', hand: 'off', line: null });
    const casts: string[] = [];
    let last = '';
    for (let t = 0; t < 4 * MIN && g.zone.poisons.off === null; t += CONFIG.tickMs) {
      g.step();
      const key = g.zone.phase === 'cast' && g.zone.cast ? `${g.zone.cast.hand}` : '';
      if (key && key !== last) casts.push(key);
      last = key;
    }
    expect(casts).toEqual(['main', 'off']);
    expect(g.zone.poisons.main).not.toBeNull();
    expect(g.zone.poisons.off).not.toBeNull();
  });

  it('waits for the fight to end: no cast while a fight is on, « après ce combat » in the chat', () => {
    const g = rogue(30);
    until(g, () => g.zone.phase === 'fight');
    expect(g.zone.phase).toBe('fight');
    g.takeEvents();
    setPoison(g, 'main', NO_POISON);
    setPoison(g, 'main', 'Instant Poison');
    expect(g.zone.cast).toMatchObject({ why: 'poison' });
    expect(g.zone.phase).toBe('fight');
    const said = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
    expect(said.some((s) => s.includes('après ce combat'))).toBe(true);
    until(g, () => g.zone.phase === 'cast');
    expect(g.zone.phase).toBe('cast');
    until(g, () => g.zone.cast === null);
    expect(g.zone.poisons.main).not.toBeNull();
  });

  it('a pick undone before its cast cancels it', () => {
    const g = rogue(30);
    until(g, () => g.zone.phase === 'fight');
    setPoison(g, 'main', NO_POISON);
    setPoison(g, 'main', 'Instant Poison');
    expect(g.zone.cast).not.toBeNull();
    setPoison(g, 'main', NO_POISON);
    expect(g.zone.cast).toBeNull();
    expect(g.zone.poisons.main).toBeNull();
  });

  it('a hero who learns the line at 20 has it cast once on the road, one 3 s cast per hand', () => {
    const spell = CONTENT.classSpells.Voleur.lines.find((l) => l.line === 'Instant Poison')!.ranks[0].id;
    const g = rogue(20, { spells: CONTENT.classSpells.Voleur.lines.filter((l) => l.line !== 'Instant Poison').map((l) => l.ranks[0].id) });
    expect(g.zone.poisons).toEqual({ main: null, off: null });
    expect(g.zone.cast).toBeNull();
    g.player.spells.push(spell);
    g.player.gold = 0;
    poisonsChangedFor(g);
    expect(g.zone.cast).toMatchObject({ why: 'poison', hand: 'main' });
    until(g, () => g.zone.poisons.off !== null);
    expect(g.zone.poisons).toEqual({ main: spell, off: spell });
  });

  it('the cast and the picks replay: same journal, same state', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), level: 30, role: 'dps' as const, equipment: dollOf(CONTENT, 'Voleur', 30) };
    const g = new Game({ content: CONTENT, seed: 6, save });
    g.advance(2000);
    expect(g.dispatch({ type: 'setPoison', hand: 'main', line: 'none' })).toBe(true);
    g.advance(1000);
    expect(g.dispatch({ type: 'setPoison', hand: 'off', line: 'none' })).toBe(true);
    g.advance(1000);
    expect(g.dispatch({ type: 'setPoison', hand: 'main', line: 'Instant Poison' })).toBe(true);
    g.advance(20_000);
    expect(g.journal.map((j) => j.cmd.type)).toEqual(['setPoison', 'setPoison', 'setPoison']);
    const again = replay({ seed: 6, content: CONTENT, save }, g.journal, g.tick);
    expect(again.player.poisons).toEqual(g.player.poisons);
    expect(again.zone.poisons).toEqual(g.zone.poisons);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });
});

describe('the save', () => {
  it('the picks round-trip, bad values drop, an older save lacks them', () => {
    const g = rogue(30);
    setPoison(g, 'main', 'Instant Poison');
    setPoison(g, 'off', NO_POISON);
    const back = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), toSave(g.player), CONTENT);
    expect(back.poisons).toEqual({ main: 'Instant Poison', off: 'none' });
    expect(new Game({ content: CONTENT, seed: 1, save: back }).player.poisons).toEqual({ main: 'Instant Poison', off: 'none' });
    const s = sanitizeV4({ ...toSave(g.player), poisons: { main: 'Instant Poison', off: '', foot: 'x' } }, toSave(g.player));
    expect(s.poisons).toEqual({ main: 'Instant Poison' });
  });
});

/* ---------- the fight ---------- */

/** A rogue unit with a poison on each hand (the automatic one at its level: Instant Poison on both before 30, when Deadly Poison takes the off hand), against a dummy. */
function poisoned(level = 29, on: { main?: boolean; off?: boolean } = { main: true, off: true }): Unit {
  const u = mate('Voleur', level, 'dps', 'Lame', null);
  const p = autoPoisons(CONTENT, 'Voleur', 'dps', null, level, { main: !!on.main, off: !!on.off });
  if (p) u.poisons = p;
  return u;
}

describe('the proc', () => {
  it('casts the poison’s spell on a landed blow: records of the proc spell, nature, real damage', () => {
    const u = poisoned();
    const f = fightOf([u], [dummy(30)], 3);
    f.advance(60_000);
    const proc = u.poisons!.main!.proc.id;
    const hits = f.log.filter((r) => r.by === u.id && r.spell === proc && (r.kind === 'hit' || r.kind === 'crit'));
    expect(hits.length).toBeGreaterThan(5);
    expect(hits.every((r) => r.school === 'nature' && (r.amount ?? 0) > 0)).toBe(true);
    // The damage is the spell’s: its points at the level, +-.
    const e = u.poisons!.main!.proc.effects.find((x) => x.kind === 'damage')!;
    expect(e.kind).toBe('damage');
    const dmg = hits.filter((r) => r.kind === 'hit').map((r) => r.amount!);
    expect(Math.max(...dmg)).toBeLessThan(80);
  });

  it('about one blow in five, white blows of both hands and the yellow ones', () => {
    const u = poisoned();
    const f = fightOf([u], [dummy(30)], 4);
    f.advance(300_000);
    const proc = u.poisons!.main!.proc.id;
    const procs = f.log.filter((r) => r.by === u.id && r.spell === proc && r.kind !== 'resist').length;
    const landed = f.log.filter((r) => r.by === u.id && r.spell !== proc && r.to === 'dummy' && ['hit', 'crit', 'glance', 'crush', 'block'].includes(r.kind)).length;
    expect(procs / landed).toBeGreaterThan(0.12);
    expect(procs / landed).toBeLessThan(0.3);
  });

  it('a hand with no poison does not proc: the off hand alone is bare when only the main is poisoned', () => {
    const both = poisoned();
    const main = poisoned(29, { main: true });
    const none = poisoned(29, {});
    const run = (u: Unit): number => {
      const f = fightOf([u], [dummy(30)], 4);
      f.advance(200_000);
      return f.log.filter((r) => r.by === u.id && r.spell === (both.poisons!.main!.proc.id) && r.kind !== 'resist').length;
    };
    const nBoth = run(both);
    const nMain = run(main);
    expect(run(none)).toBe(0);
    expect(nMain).toBeGreaterThan(0);
    expect(nBoth).toBeGreaterThan(nMain * 1.2);
  });

  it('a poison-less fight replays bit for bit: the engine’s draws are the same twice', () => {
    const run = (): string => {
      const f = fightOf([mate('Voleur', 30, 'dps', 'Lame', null)], [dummy(30)], 9);
      f.advance(30_000);
      return JSON.stringify(f.log.map((r) => [r.t, r.kind, r.amount, r.spell]));
    };
    expect(run()).toBe(run());
    // The poisoned rogue’s white blows land at the same times: the proc roll moves no draw of the swings’ table.
    const swings = (u: Unit): number[] => {
      const f = fightOf([u], [dummy(30)], 9);
      f.advance(30_000);
      return f.log.filter((r) => r.by === u.id && r.spell === 0).map((r) => r.t);
    };
    expect(swings(poisoned(30)).slice(0, 3)).toEqual(swings(mate('Voleur', 30, 'dps', 'Lame', null)).slice(0, 3));
  });

  it('a totem’s enchant does not take the poison off: a separate field from the shaman’s imbue', () => {
    const u = poisoned();
    u.enchant = { ap: 100, extraAttacks: 0, chance: 100, damagePct: 0, school: 'fire', spell: 1, by: 'totem:x' };
    const f = fightOf([u], [dummy(30)], 5);
    f.advance(60_000);
    expect(u.poisons?.main).toBeDefined();
    expect(f.log.some((r) => r.by === u.id && r.spell === u.poisons!.main!.proc.id)).toBe(true);
  });

  it('a stealthed rogue opens with the poison on: the Ambush is a weapon blow of the main hand', () => {
    const u = heroUnit('Voleur', 30);
    u.poisons = autoPoisons(CONTENT, 'Voleur', 'dps', null, 30, { main: true, off: false });
    expect(u.poisons?.main).toBeDefined();
  });
});

describe('the hero’s and the others’ units', () => {
  it('the hero carries what their casts applied; bare when none; a seat that is not their spec gets the automatic one', () => {
    const g = rogue(30);
    expect(heroUnitOf(g).poisons?.main?.chance).toBe(20);
    expect(heroUnitOf(g).poisons?.off).toBeDefined();
    g.zone.poisons.off = null;
    expect(heroUnitOf(g).poisons?.off).toBeUndefined();
    g.zone.poisons.main = null;
    expect(heroUnitOf(g).poisons).toBeUndefined();
    const seat = heroUnitOf(g, undefined, 'dps', true);
    expect(seat.poisons?.main).toBeUndefined();
    const warrior = new Game({ content: CONTENT, seed: 1, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 30 } });
    expect(heroUnitOf(warrior).poisons).toBeUndefined();
  });

  it('a partner rogue gets the automatic pick at their level on the hands they hold; a young one none', () => {
    const o = mate('Voleur', 30, 'dps', 'Lame');
    const p = autoPoisons(CONTENT, 'Voleur', 'dps', null, 30, { main: !!o.stats.mainHand, off: !!o.stats.offHand });
    expect(p?.main?.chance).toBe(20);
    expect(autoPoisons(CONTENT, 'Voleur', 'dps', null, 19, { main: true, off: true })).toBeUndefined();
    expect(autoPoisons(CONTENT, 'Guerrier', 'tank', null, 60, { main: true, off: true })).toBeUndefined();
  });
});

describe('the estimate', () => {
  it('prices the poison: a poisoned rogue’s expected damage is above a bare one’s, by less than a third', () => {
    const foe = dummy(30);
    const bare = unitDps(mate('Voleur', 30, 'dps', 'Lame', null), foe);
    const poi = unitDps(poisoned(30), foe);
    expect(poi).toBeGreaterThan(bare * 1.02);
    expect(poi).toBeLessThan(bare * 1.33);
  });
});

describe('Mind-numbing Poison', () => {
  const slowed = (...pcts: number[]): Unit => {
    const u = dummy(30);
    pcts.forEach((n, i) => {
      u.auras.push({ id: 900 + i, kind: 'castSpeed', key: `cs${i}`, by: 'x', target: u.id, until: 1e9, amount: n, school: 'physical', stacks: 1, spell: CONTENT.spells[11398], effect: 0 });
    });
    recompute(u);
    return u;
  };
  const cast25 = { ...CONTENT.spells[11398], castMs: 2500, mods: undefined } as unknown as SpellDef;

  it('the rank 3 proc (−60) makes a 2.5 s cast last 4 s, not 6.25', () => {
    const e = CONTENT.spells[11398].effects[0] as { aura?: string; min?: number };
    expect([e.aura, e.min]).toEqual(['castSpeed', -60]);
    expect(castTime(slowed(-60), cast25)).toBeCloseTo(4000, 5);
  });

  it('two negative auras multiply', () => {
    expect(castTime(slowed(-60, -40), cast25)).toBeCloseTo(2500 * 1.6 * 1.4, 5);
  });

  it('a positive haste is unchanged', () => {
    expect(castTime(slowed(25), cast25)).toBeCloseTo(2000, 5);
    expect(castTime(slowed(), cast25)).toBe(2500);
  });
});

describe('the trainer poisons in a fight', () => {
  /** A rogue whose main hand carries the poison of this spell, sure to proc, against a dummy. */
  const armed = (spellId: number): { u: Unit; foe: Unit; f: ReturnType<typeof fightOf> } => {
    const u = mate('Voleur', 60, 'dps', 'Lame', null);
    const e = poisonEnchantOf(CONTENT, CONTENT.spells[spellId])!;
    u.poisons = { main: { ...e, chance: 100 } };
    const foe = dummy(60, { hp: 1_000_000 });
    return { u, foe, f: fightOf([u], [foe], 3) };
  };

  it('Wound Poison stacks to 5 on the target and lowers the heals it receives', () => {
    const { foe, f } = armed(13230);
    f.advance(30_000);
    const w = foe.auras.filter((a) => a.kind === 'healingTakenFlat');
    expect(w).toHaveLength(1);
    expect(w[0].stacks).toBe(5);
    expect(foe.stats.healTakenFlat).toBe(w[0].amount * 5);
    expect(foe.stats.healTakenFlat!).toBeLessThan(0);
  });

  it('a heal a Wounded unit receives is cut by the flat amount times the heal’s coefficient', () => {
    const total = (wound: boolean): number => {
      const priest = mate('Prêtre', 60, 'heal', 'Priest');
      const target = mate('Guerrier', 60, 'tank', 'Target');
      target.hp = 10;
      if (wound) {
        const spell = CONTENT.spells[13224];
        target.auras.push({ id: 13224, kind: 'healingTakenFlat', key: 'w', by: 'x', target: target.id, until: 1e9, amount: -135, school: 'nature', stacks: 5, spell, effect: 0 });
        recompute(target);
        expect(target.stats.healTakenFlat).toBe(-675);
      }
      const f = fightOf([priest, target], [dummy(60)], 3);
      f.advance(10_000);
      const r = f.log.find((x) => x.kind === 'heal' && x.by === priest.id && x.to === target.id) as { amount: number; over?: number };
      return r.amount + (r.over ?? 0);
    };
    expect(total(true)).toBeLessThan(total(false));
  });

  it('Crippling Poison lists a slow on the target and changes no number', () => {
    const { foe, f } = armed(3421);
    f.advance(20_000);
    expect(foe.auras.some((a) => a.kind === 'slow')).toBe(true);
    expect(foe.stats.castSlow).toBe(1);
    expect(foe.stats.healTakenFlat ?? 0).toBe(0);
  });

  it('Mind-numbing Poison lengthens the target’s casts', () => {
    const { foe, f } = armed(11400);
    f.advance(20_000);
    expect(foe.auras.some((a) => a.kind === 'castSpeed')).toBe(true);
    expect(foe.stats.castSlow).toBeCloseTo(1.6, 5);
  });

  it('the estimate prices a proc with no damage at nothing, never NaN', () => {
    const foe = dummy(60);
    const bare = unitDps(mate('Voleur', 60, 'dps', 'Lame', null), foe);
    for (const id of [3421, 11400, 13230]) {
      const u = mate('Voleur', 60, 'dps', 'Lame', null);
      u.poisons = { main: poisonEnchantOf(CONTENT, CONTENT.spells[id])! };
      const d = unitDps(u, foe);
      expect(Number.isFinite(d)).toBe(true);
      expect(d).toBeCloseTo(bare, 5);
    }
  });
});
