import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { hurt } from './helpers/fight.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { carriedTier, potionPocket } from '../../src/sim/road.ts';

/* The drinkPotion command (sim/potion.ts): a healing potion drunk by hand, in a fight and out of one. */

const kit = { outingGoal: { kind: 'hunt' as const }, supplies: { food: 5, drink: 0, potion: 3, mana: 0 }, restock: { food: 5, drink: 0, potion: 3, mana: 0 } };

function hero(over: object = {}, seed = 5): Game {
  const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Guerrier' }), level: 10, equipment: dollOf(CONTENT, 'Guerrier', 10, 'blue'), ...kit, ...over } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** A hero in the middle of a fight, at `hp` percent, with the potion untouched. */
function inFight(hp: number, over: object = {}, seed = 5): Game {
  const g = hero(over, seed);
  until(g, () => g.zone.phase === 'fight');
  hurt(g, g.group[0], hp);
  said(g);
  return g;
}

describe('drinkPotion', () => {
  it('in a fight drinks through the automatic drink’s path: the count, the cooldown, the chat line, a record in the log', () => {
    const g = inFight(60);
    const tier = carriedTier(g, 'potion');
    const u = g.zone.fight!.combat.units.get('hero')!;
    const before = u.hp;
    g.dispatch({ type: 'drinkPotion' });
    expect(u.hp).toBeGreaterThan(before);
    expect(g.player.supplies.potion).toBe(2);
    expect(g.player.potionCd).toBe(tier.cooldownMs);
    expect(said(g).filter((l) => l.startsWith('Tu bois une'))).toHaveLength(1);
    expect(g.zone.fight!.combat.log.some((r) => r.kind === 'heal' && r.spell < 0)).toBe(true);
  });

  it('is refused while the cooldown runs, with none left, at full life, and dead', () => {
    const g = inFight(60);
    g.dispatch({ type: 'drinkPotion' });
    said(g);
    hurt(g, g.group[0], 50);
    g.dispatch({ type: 'drinkPotion' });
    expect(g.player.supplies.potion).toBe(2);
    expect(said(g)).toEqual([expect.stringContaining('pas prête')]);

    const none = inFight(60, { supplies: { food: 5, drink: 0, potion: 0, mana: 0 }, restock: { food: 5, drink: 0, potion: 0, mana: 0 } });
    none.dispatch({ type: 'drinkPotion' });
    expect(said(none)).toEqual([expect.stringContaining('plus de potion')]);

    const full = inFight(100);
    full.dispatch({ type: 'drinkPotion' });
    expect(full.player.supplies.potion).toBe(3);
    expect(said(full)).toEqual([expect.stringContaining('pleine forme')]);

    const dead = hero();
    dead.group[0].hp = 0;
    dead.dispatch({ type: 'drinkPotion' });
    expect(dead.player.supplies.potion).toBe(3);
    expect(said(dead)).toEqual([expect.stringContaining('mort')]);
  });

  it('out of a fight heals a hurt hero and starts the shared cooldown; at full life it is refused with a line', () => {
    const g = hero();
    g.group[0].hp = 40;
    g.dispatch({ type: 'drinkPotion' });
    expect(g.group[0].hp).toBeGreaterThan(40);
    expect(g.group[0].hp).toBeLessThanOrEqual(100);
    expect(g.player.supplies.potion).toBe(2);
    expect(g.player.potionCd).toBe(carriedTier(g, 'potion').cooldownMs);
    expect(said(g).filter((l) => l.startsWith('Tu bois une'))).toHaveLength(1);
    g.dispatch({ type: 'drinkPotion' });
    expect(said(g)).toEqual([expect.stringContaining('pas prête')]);

    const full = hero();
    full.dispatch({ type: 'drinkPotion' });
    expect(full.player.supplies.potion).toBe(3);
    expect(said(full)).toEqual([expect.stringContaining('pleine forme')]);
  });

  it('shares its cooldown with the automatic drink: a potion drunk by hand keeps the next fight’s from drinking', () => {
    const g = hero();
    g.group[0].hp = 40;
    g.dispatch({ type: 'drinkPotion' });
    until(g, () => g.zone.phase === 'fight');
    hurt(g, g.group[0], 10);
    for (let i = 0; i < 100 && g.zone.phase === 'fight'; i++) g.step();
    expect(g.player.supplies.potion).toBe(2);
  });

  it('replays exactly: the journal carries the command', () => {
    const init = { seed: 9, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Guerrier' }), level: 10, equipment: {}, ...kit } };
    const g = new Game(init);
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    // (Nothing outside the journal touches the game: the hero, naked, is hurt by the fights themselves. The walk between two pulls is
    // Classic's since #105, so the loop waits for a fight in small steps.)
    for (let i = 0; i < 600 && g.player.supplies.potion === 3; i++) {
      for (let t = 0; t < 25; t++) g.step();
      if (g.zone.phase === 'fight' && g.group[0].hp < 90) g.dispatch({ type: 'drinkPotion' });
    }
    expect(g.journal.some((j) => j.cmd.type === 'drinkPotion')).toBe(true);
    for (let t = 0; t < 2000; t++) g.step();
    expect(fingerprint(replay(init, g.journal, g.tick))).toBe(fingerprint(g));
  });
});

describe('drinkPotion, the mana potion (issue #27)', () => {
  // (Hunting, as `kit`: on « Quêtes » his first stop is a giver 2,000 yards off, and since #514 he meets no camp on the way.)
  const manaKit = { outingGoal: { kind: 'hunt' as const }, supplies: { food: 5, drink: 5, potion: 3, mana: 3 }, restock: { food: 5, drink: 5, potion: 3, mana: 3 } };

  function mage(over: object = {}, seed = 5): Game {
    const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }), level: 20, equipment: dollOf(CONTENT, 'Mage', 20, 'blue'), ...manaKit, ...over } });
    g.settings.invitePolicy = 'none';
    g.takeEvents();
    return g;
  }

  /** A mage in the middle of a fight with `mana` percent of their pool (the potion untouched). */
  function inFight(mana: number, over: object = {}): Game {
    const g = mage(over);
    until(g, () => g.zone.phase === 'fight');
    g.group[0].mana = mana;
    const u = g.zone.fight!.combat.units.get('hero')!;
    u.mana = (u.manaMax * mana) / 100;
    said(g);
    return g;
  }

  it('out of a fight gives mana back, starts the cooldown the healing potion shares, and says it in one line', () => {
    const g = mage();
    g.group[0].mana = 30;
    g.dispatch({ type: 'drinkPotion', kind: 'mana' });
    const tier = carriedTier(g, 'mana');
    expect(tier.name).toBe('Lesser Mana Potion');
    expect(g.group[0].mana).toBeGreaterThan(30);
    expect(g.group[0].mana).toBeLessThanOrEqual(100);
    expect(g.player.supplies.mana).toBe(2);
    expect(g.player.supplies.potion).toBe(3);
    expect(g.player.potionCd).toBe(tier.cooldownMs);
    const lines = said(g).filter((l) => l.startsWith('Tu bois une'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Tu bois une Lesser Mana Potion : \+\d+ points de mana \(encore 2\)\.$/);
    // The healing potion waits: the same cooldown.
    g.group[0].hp = 40;
    g.dispatch({ type: 'drinkPotion' });
    expect(g.player.supplies.potion).toBe(3);
    expect(said(g)).toEqual([expect.stringContaining('pas prête')]);
  });

  it('gives at most what the pool lacks: a pool short by 10 % gets that and no more', () => {
    const g = mage();
    g.group[0].mana = 90;
    g.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(g.group[0].mana).toBeCloseTo(100, 6);
    expect(g.player.supplies.mana).toBe(2);
  });

  it('in a fight drinks through the fight’s own path: the count, the cooldown, the chat line, an energize record of the potion in the log', () => {
    const g = inFight(30);
    const u = g.zone.fight!.combat.units.get('hero')!;
    const before = u.mana;
    g.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(u.mana).toBeGreaterThan(before);
    expect(g.player.supplies.mana).toBe(2);
    expect(g.player.potionCd).toBe(carriedTier(g, 'mana').cooldownMs);
    expect(said(g).filter((l) => /^Tu bois une Lesser Mana Potion : \+\d+ points de mana \(encore 2\)\.$/.test(l))).toHaveLength(1);
    expect(g.zone.fight!.combat.log.some((r) => r.kind === 'energize' && r.spell === -3385)).toBe(true);
  });

  it('is refused, with a line in French: none left, a full pool, the cooldown running, a dead hero', () => {
    const none = inFight(30, { supplies: { ...manaKit.supplies, mana: 0 } });
    none.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(said(none)).toEqual(['Tu n’as plus de potion de mana.']);
    const outNone = mage({ supplies: { ...manaKit.supplies, mana: 0 } });
    outNone.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(said(outNone)).toEqual(['Tu n’as plus de potion de mana.']);
    const full = mage();
    full.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(said(full)).toEqual(['Ton mana est déjà plein.']);
    expect(full.player.supplies.mana).toBe(3);
    const fullFight = inFight(100);
    fullFight.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(said(fullFight)).toEqual(['Ton mana est déjà plein.']);
    const wait = mage({ potionCd: 50_000 });
    wait.group[0].mana = 30;
    wait.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(said(wait)).toEqual([expect.stringContaining('pas prête')]);
    expect(wait.player.supplies.mana).toBe(3);
    const dead = mage();
    dead.group[0].hp = 0;
    dead.dispatch({ type: 'drinkPotion', kind: 'mana' });
    expect(said(dead)).toEqual([expect.stringContaining('mort')]);
    // A potion of healing is still refused with its own words.
    const noHeal = mage({ supplies: { ...manaKit.supplies, potion: 0 } });
    noHeal.dispatch({ type: 'drinkPotion' });
    expect(said(noHeal)).toEqual(['Tu n’as plus de potion de soins.']);
  });

  it('the fight’s pocket holds the mana potion for a hero with a pool and none for the others', () => {
    const g = inFight(100);
    expect(g.zone.fight!.combat.log).toBeDefined();
    expect(potionPocket(g, 'mana')).toMatchObject({ unit: 'hero', id: 3385, min: 280, max: 360, mana: true, count: 3, readyIn: 0 });
    expect(potionPocket(g, 'potion')).toMatchObject({ unit: 'hero', id: 858, count: 3 });
    expect(potionPocket(g)).not.toHaveProperty('mana');
    // A warrior carries none (his save may hold some: no pool, no pocket).
    const w = hero({ supplies: { food: 5, drink: 0, potion: 3, mana: 2 } });
    expect(potionPocket(w, 'mana')).toBeUndefined();
  });

  it('replays exactly: the journal carries the command and its kind', () => {
    const init = { seed: 9, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }), level: 20, equipment: dollOf(CONTENT, 'Mage', 20, 'blue'), ...manaKit } };
    const g = new Game(init);
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    for (let i = 0; i < 2400 && g.player.supplies.mana === 3; i++) {
      for (let t = 0; t < 25; t++) g.step();
      if (g.zone.phase === 'fight' && g.group[0].mana < 90) g.dispatch({ type: 'drinkPotion', kind: 'mana' });
    }
    expect(g.journal.some((j) => j.cmd.type === 'drinkPotion' && j.cmd.kind === 'mana')).toBe(true);
    for (let t = 0; t < 2000; t++) g.step();
    expect(fingerprint(replay(init, g.journal, g.tick))).toBe(fingerprint(g));
  });
});
