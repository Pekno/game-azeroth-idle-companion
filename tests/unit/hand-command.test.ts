import { describe, expect, it } from 'vitest';
import { dummy, fightOf, hero, rankOf } from './helpers/combat.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { emergencyView, interruptView } from '../../src/sim/hand.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import type { Fight, Unit } from '../../src/sim/combat/index.ts';

/* The interruptNow and emergency commands (sim/hand.ts) and Fight.castByHand: the hero's cast by hand, ahead of the rule, with every gate kept. */

function caster(): { f: Fight; u: Unit; foe: Unit } {
  const u = hero('Voleur', 30, 'dps', ['Kick', 'Evasion']);
  const foe = dummy(30, { id: 'foe0' });
  const f = fightOf([u], [foe], 3, true);
  u.target = foe.id;
  foe.casting = { spell: rankOf('Mage', 'Frostbolt'), target: u.id, until: f.now + 3000, start: f.now, full: 3000 };
  return { f, u, foe };
}

describe('castByHand', () => {
  it('interrupts a cast that started now, where the rule waits for the reaction time', () => {
    const { f, foe } = caster();
    expect(f.castByHand({ kind: 'interrupt' })).toBe('ok');
    expect(f.log.filter((r) => r.kind === 'interrupt' && r.to === foe.id)).toHaveLength(1);
    expect(f.log.find((r) => r.kind === 'interrupt')!.t).toBe(f.now);
  });

  it('a click on a cooldown is refused and queues nothing', () => {
    const { f, u, foe } = caster();
    expect(f.castByHand({ kind: 'interrupt' })).toBe('ok');
    f.advance(f.now + 50);
    foe.casting = { spell: rankOf('Mage', 'Frostbolt'), target: u.id, until: f.now + 3000, start: f.now, full: 3000 };
    const cuts = (): number => f.log.filter((r) => r.kind === 'interrupt').length;
    const before = cuts();
    expect(f.castByHand({ kind: 'interrupt' })).toBe('cooldown');
    expect(cuts()).toBe(before);
  });

  it('a click with no cast says noTarget, and a line the hero lacks says none', () => {
    const { f, foe } = caster();
    foe.casting = null;
    expect(f.castByHand({ kind: 'interrupt' })).toBe('noTarget');
    expect(f.castByHand({ kind: 'emergency', line: 'Divine Shield' })).toBe('none');
  });

  it('is refused dead and stunned', () => {
    const a = caster();
    a.u.stunnedUntil = a.f.now + 1000;
    expect(a.f.castByHand({ kind: 'interrupt' })).toBe('stunned');
    const b = caster();
    b.u.alive = false;
    expect(b.f.castByHand({ kind: 'interrupt' })).toBe('dead');
  });

  it('casts an emergency line at 90 % life, once: the next tick sees the cooldown', () => {
    const { f, u } = caster();
    u.hp = u.stats.hpMax * 0.9;
    expect(f.castByHand({ kind: 'emergency', line: 'Evasion' })).toBe('ok');
    expect(f.castByHand({ kind: 'emergency', line: 'Evasion' })).toBe('cooldown');
    f.advance(f.now + CONFIG.tickMs * 3);
    expect(f.log.filter((r) => r.kind === 'cast' && r.by === u.id && CONTENT.spells[r.spell]?.line === 'Evasion')).toHaveLength(1);
  });

  it('a refused click draws no rng', () => {
    const { f, foe } = caster();
    foe.casting = null;
    const s = JSON.stringify(f.rng);
    expect(f.castByHand({ kind: 'interrupt' })).toBe('noTarget');
    expect(f.castByHand({ kind: 'emergency', line: 'Nope' })).toBe('none');
    expect(JSON.stringify(f.rng)).toBe(s);
  });
});

function game(seed = 5): Game {
  const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), level: 30, equipment: dollOf(CONTENT, 'Voleur', 30, 'blue') } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}
const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('the commands', () => {
  it('say nothing out of a fight, and give a red line for a click on a cooldown', () => {
    const g = game();
    g.dispatch({ type: 'interruptNow' });
    g.dispatch({ type: 'emergency', line: 'Evasion' });
    expect(said(g)).toEqual([]);
    for (let t = 0; g.zone.phase !== 'fight' && t < 180_000; t += CONFIG.tickMs) g.step();
    const f = g.zone.fight!.combat;
    const u = f.units.get('hero')!;
    const foe = [...f.units.values()].find((x) => x.side === 'foe')!;
    u.target = foe.id;
    said(g);
    // (No cast to cut: silent, ready or not.)
    foe.casting = null;
    const kick = u.rotation.find((x) => x.cond === 'interrupt')!.spell.id;
    u.cds.set(kick, 0);
    u.gcdUntil = 0;
    g.dispatch({ type: 'interruptNow' });
    expect(said(g)).toEqual([]);
    u.cds.set(kick, f.now + 4000);
    foe.casting = { spell: rankOf('Mage', 'Frostbolt'), target: u.id, until: f.now + 3000, start: f.now, full: 3000 };
    g.dispatch({ type: 'interruptNow' });
    expect(said(g)).toEqual([expect.stringMatching(/n’est pas prêt : encore \d+ s\./)]);
  });

  it('a journal with no new command replays to the same hash', () => {
    const init = { content: CONTENT, seed: 9, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), level: 30, equipment: dollOf(CONTENT, 'Voleur', 30, 'blue') } };
    const g = new Game(init);
    for (let i = 0; i < 1500; i++) g.step();
    expect(g.journal.filter((j) => j.cmd.type === 'interruptNow' || j.cmd.type === 'emergency')).toEqual([]);
    const again = replay(init, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });
});

describe('a refused click on a game', () => {
  it('leaves the game\'s rng streams alone', () => {
    const g = game(3);
    for (let t = 0; g.zone.phase !== 'fight' && t < 180_000; t += CONFIG.tickMs) g.step();
    const f = g.zone.fight!.combat;
    f.units.get('hero')!.stunnedUntil = f.now + 5000;
    const before = JSON.stringify(g.rng);
    const fb = JSON.stringify(f.rng);
    g.dispatch({ type: 'interruptNow' });
    g.dispatch({ type: 'emergency', line: 'Evasion' });
    expect(JSON.stringify(g.rng)).toBe(before);
    expect(JSON.stringify(f.rng)).toBe(fb);
  });
});

describe('the views', () => {
  function inFight(): { g: Game; f: Fight; u: Unit; foe: Unit } {
    const g = game();
    for (let t = 0; g.zone.phase !== 'fight' && t < 180_000; t += CONFIG.tickMs) g.step();
    const f = g.zone.fight!.combat;
    const u = f.units.get('hero')!;
    const foe = [...f.units.values()].find((x) => x.side === 'foe')!;
    u.target = foe.id;
    return { g, f, u, foe };
  }

  it('are empty out of a fight', () => {
    const g = game();
    expect(interruptView(g)).toBeNull();
    expect(emergencyView(g)).toEqual([]);
  });

  it('the interrupt view names the foe the click cuts, and when the kick is ready', () => {
    const { g, f, u, foe } = inFight();
    foe.casting = null;
    expect(interruptView(g)).toBeNull();
    foe.casting = { spell: rankOf('Mage', 'Frostbolt'), target: u.id, until: f.now + 3000, start: f.now, full: 3000 };
    const kick = u.rotation.find((x) => x.cond === 'interrupt')!.spell;
    u.cds.set(kick.id, 0);
    u.gcdUntil = 0;
    const v = interruptView(g)!;
    expect(v.foe).toBe(foe.id);
    expect(v.until).toBe(foe.casting.until);
    expect(v.name).toBe(kick.name);
    expect(v.readyInMs).toBe(0);
    g.dispatch({ type: 'interruptNow' });
    expect(f.log.some((r) => r.kind === 'interrupt' && r.to === v.foe)).toBe(true);
    expect(interruptView(g)?.readyInMs ?? 1).toBeGreaterThan(0);
  });

  it('the emergency glow is on under the threshold and off above it', () => {
    const { g, f, u } = inFight();
    const line = u.rotation.find((x) => x.line === 'Evasion')!;
    u.cds.set(line.spell.id, 0);
    u.gcdUntil = 0;
    u.hp = u.stats.hpMax * 0.49;
    expect(emergencyView(g).find((e) => e.line === 'Evasion')).toEqual({ line: 'Evasion', ready: true, glow: true });
    u.hp = u.stats.hpMax * 0.51;
    expect(emergencyView(g).find((e) => e.line === 'Evasion')).toEqual({ line: 'Evasion', ready: true, glow: false });
    u.hp = u.stats.hpMax * 0.49;
    u.cds.set(line.spell.id, f.now + 5000);
    expect(emergencyView(g).find((e) => e.line === 'Evasion')).toEqual({ line: 'Evasion', ready: false, glow: false });
  });
});
