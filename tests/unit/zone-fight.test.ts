import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { carriedTier } from '../../src/sim/road.ts';
import { toSave } from '../../src/save/migrate.ts';
import { hurt } from './helpers/fight.ts';
import { newMember } from '../../src/sim/members.ts';
import { mateId } from '../../src/sim/combat-party.ts';
import { playPercents } from '../../src/sim/mastery.ts';
import type { ClassId, Mate } from '../../src/sim/types.ts';

/*
 * The zone's fights on the engine (sim/zone.ts fightStart, sim/combat-party.ts): the group's Mates are units, their life
 * goes back onto the Mates every tick, the records and the meters are the game's, the traits are unit modifiers.
 */

const MIN = 60_000;

function hero(cls: ClassId, race = 'humain', level = 10, over: object = {}, combatLog = false, seed = 5): Game {
  const g = new Game({ content: CONTENT, seed, combatLog, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), level, equipment: dollOf(CONTENT, cls, level, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

const withPartner = (g: Game, role: 'tank' | 'heal' | 'dps', name: string, over: Partial<Mate> = {}): Mate => {
  const m: Mate = { ...newMember(g, g.rng.zone, role, true), name, gender: 'm', temp: true, questsLeft: 9, traits: [], ...over };
  g.group.push(m);
  return m;
};

/** The chat lines said since the last read. */
const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('the healing potion in the zone', () => {
  const kit = { supplies: { food: 5, drink: 0, potion: 3, mana: 0 }, restock: { food: 5, drink: 0, potion: 3, mana: 0 } };

  /** A warrior of 10 with potions, at the start of a fight, nearly dying (25 %): plays until a potion is drunk or the fight ends. */
  function nearlyDying(seed: number, over: object = {}, potionCd = 0): Game {
    const g = hero('Guerrier', 'nain', 10, { ...kit, potionCd, ...over }, true, seed);
    until(g, () => g.zone.phase === 'fight');
    hurt(g, g.group[0], 25);
    until(g, () => g.player.supplies.potion < 3 || g.zone.phase !== 'fight');
    return g;
  }

  it('is drunk when a blow leaves the hero under 30 %: the count goes down at once (a save mid-fight is right), the cooldown starts, one chat line, a record in the combat log', () => {
    let g!: Game;
    for (let seed = 5; seed < 80 && (g = nearlyDying(seed)).player.supplies.potion === 3; seed++);
    // (A fight can end before the first blow lands: another seed.)
    expect(g.player.supplies.potion).toBe(2);
    const tier = carriedTier(g, 'potion');
    expect(tier.name).toBe('Lesser Healing Potion');
    expect(g.player.potionCd).toBeGreaterThan(tier.cooldownMs! - 1000);
    expect(g.player.potionCd).toBeLessThanOrEqual(tier.cooldownMs!);
    const lines = said(g).filter((l) => l.startsWith('Tu bois'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Tu bois une Lesser Healing Potion : \+\d+ points de vie \(encore 2\)\.$/);
    const rec = g.combat.log.filter((r) => r.kind === 'heal' && r.spell === -858);
    expect(rec).toHaveLength(1);
    expect(rec[0]).toMatchObject({ by: 'hero', to: 'hero' });
    expect(rec[0].amount! + (rec[0].over ?? 0)).toBeGreaterThanOrEqual(tier.heal!);
    expect(rec[0].amount! + (rec[0].over ?? 0)).toBeLessThanOrEqual(tier.healMax!);
    // The save: the count and the cooldown, mid-fight.
    expect(g.zone.phase).toBe('fight');
    expect(toSave(g.player)).toMatchObject({ supplies: { potion: 2 }, potionCd: g.player.potionCd });
  });

  it('keeps its cooldown across fights: with 100 s left none is drunk, with none left one is', () => {
    let seed = 5;
    let free = nearlyDying(seed);
    while (free.player.supplies.potion === 3 && ++seed < 80) free = nearlyDying(seed);
    expect(free.player.supplies.potion).toBe(2);
    // The same fight with the cooldown still running: nobody drinks, the fight ends on its own.
    const wait = hero('Guerrier', 'nain', 10, { ...kit, potionCd: 100_000 }, true, seed);
    until(wait, () => wait.zone.phase === 'fight');
    hurt(wait, wait.group[0], 25);
    until(wait, () => wait.zone.phase !== 'fight' || wait.zone.fight!.combat.over !== null);
    expect(wait.player.supplies.potion).toBe(3);
    expect(wait.combat.log.some((r) => r.spell < 0)).toBe(false);
    // The cooldown runs down with game time, out of fights too (Game.step).
    const idle = hero('Guerrier', 'nain', 10, { ...kit, potionCd: 100_000 });
    for (let t = 0; t < 30_000; t += CONFIG.tickMs) idle.step();
    expect(idle.player.potionCd).toBe(70_000);
  });

  it('drinks nothing with none carried, nor above 30 %', () => {
    const none = hero('Guerrier', 'nain', 10, { supplies: { food: 5, drink: 0, potion: 0, mana: 0 }, restock: { food: 5, drink: 0, potion: 0, mana: 0 } }, true, 5);
    until(none, () => none.zone.phase === 'fight');
    hurt(none, none.group[0], 25);
    until(none, () => none.zone.phase !== 'fight' || none.zone.fight!.combat.over !== null);
    expect(none.combat.log.some((r) => r.spell < 0)).toBe(false);
    const fine = hero('Guerrier', 'nain', 10, kit, true, 5);
    until(fine, () => fine.zone.phase === 'fight');
    hurt(fine, fine.group[0], 90);
    until(fine, () => fine.zone.phase !== 'fight' || fine.zone.fight!.combat.over !== null);
    expect(fine.player.supplies.potion).toBe(3);
  });

  it('is never eaten at a meal: a meal takes the food and the drink only', () => {
    const g = hero('Mage', 'gnome', 10, { supplies: { food: 5, drink: 5, potion: 3, mana: 0 }, restock: { food: 5, drink: 5, potion: 3, mana: 0 } });
    g.group[0].hp = 40;
    g.group[0].mana = 20;
    until(g, () => g.zone.phase === 'rest');
    expect(g.player.supplies.potion).toBe(3);
    expect(g.player.supplies.food + g.player.supplies.drink).toBeLessThan(10);
  });

  it('is deterministic: the same session replays exactly, potions drunk and all', () => {
    // A warrior of 10 in his rags: his fights are close ones, the potions are drunk.
    const init = { seed: 7, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Guerrier', role: 'tank' }), level: 10, equipment: {}, ...kit } };
    const run = () => {
      const g = new Game(init);
      g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
      let drunk = 0;
      for (let i = 0; i < 30; i++) {
        simulate(g, 20_000);
        drunk += said(g).filter((l) => l.startsWith('Tu bois une')).length;
      }
      return Object.assign(g, { drunk });
    };
    const a = run();
    const b = run();
    expect(a.drunk).toBeGreaterThan(0);
    expect(b.drunk).toBe(a.drunk);
    expect(fingerprint(a)).toBe(fingerprint(b));
    // The journal replays it, the potions' cooldown and count in the fingerprint with the rest.
    expect(fingerprint(replay(init, a.journal, a.tick))).toBe(fingerprint(a));
  });
});

describe('the fight is the engine’s', () => {
  it('has a unit for the hero, each partner and each pet, and the monsters; their life goes back onto the Mates every tick', () => {
    const g = hero('Chasseur', 'nain', 12);
    const tank = withPartner(g, 'tank', 'Gard', { cls: 'Guerrier' });
    until(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    expect([...f.units.keys()]).toEqual(['hero', 'm:Gard', 'pet:Toi']);
    expect(f.units.get('hero')).toBe(g.group[0]);
    expect(f.units.get('m:Gard')).toBe(tank);
    expect(f.foeIds).toEqual(Array.from({ length: f.mobs }, (_, i) => `foe${i}`));
    expect(f.combat.party.map((u) => u.id)).toEqual(['hero', 'm:Gard', 'pet:Toi']);
    expect(f.combat.foes).toHaveLength(f.mobs);
    expect(f.combat.foes[0]).toMatchObject({ kind: 'mob', level: f.level, name: f.name, side: 'foe' });
    // A partner is built at their own level and class, from their role's default rotation.
    expect(f.combat.units.get('m:Gard')).toMatchObject({ kind: 'mate', cls: 'Guerrier', role: 'tank', level: g.player.level });
    // The Mates' percents are the units' life and mana.
    for (let i = 0; i < 250 && g.zone.phase === 'fight'; i++) {
      g.step();
      if (g.zone.phase !== 'fight') break;
      for (const [id, m] of f.units) {
        const u = f.combat.units.get(id)!;
        expect(m.hp, id).toBeCloseTo(u.alive ? (100 * u.hp) / u.stats.hpMax : 0, 6);
        if (u.manaMax > 0) expect(m.mana, id).toBeCloseTo((100 * u.mana) / u.manaMax, 6);
      }
    }
    expect(g.zone.fight!.t).toBeGreaterThan(0);
  });

  it('starts from the Mates’ life: a hero who comes hurt fights hurt', () => {
    // (A mage: a warrior's Bloodrage opens the fight by paying a share of his life.)
    const g = hero('Mage', 'gnome');
    g.group[0].hp = 41;
    g.group[0].mana = 100;
    until(g, () => g.zone.fight !== null);
    const u = g.zone.fight!.combat.units.get('hero')!;
    // (The life is a share of the unit's pool, the talents' life included; the walk to the monster may have regenerated a little: regen.ts.)
    expect(u.hp / u.stats.hpMax).toBeGreaterThanOrEqual(0.41 - 1e-6);
    expect(u.hp / u.stats.hpMax).toBeLessThan(0.7);
  });

  it('ends with the monsters down: the fight is won, the Mates keep what is left, the meters are the last fight’s', () => {
    const g = hero('Guerrier', 'humain', 10);
    until(g, () => g.zone.phase === 'die');
    const f = g.zone.fight!;
    expect(f.combat.over).toBe('win');
    expect(f.combat.foes.every((u) => !u.alive)).toBe(true);
    expect(g.combat.fightMeters).toBeNull();
    until(g, () => g.zone.phase !== 'die');
    expect(g.combat.fightMeters).not.toBeNull();
    expect(g.combat.fightMeters!.get('hero')!.dealt).toBeGreaterThan(0);
    expect(g.combat.fightMeters!.get('foe0')!.taken).toBeGreaterThan(0);
    expect(g.combat.fightMeters!.get('hero')).toBe(f.combat.units.get('hero')!.meter);
  });

  it('the wipe: the last fall puts the group in its ghost run, the Mates at 0, the meters kept', () => {
    const g = hero('Mage', 'gnome', 1, { equipment: {} });
    until(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    // The monsters one-shot the hero, who stands alone.
    f.combat.units.get('hero')!.hp = 1;
    for (const id of f.foeIds) f.combat.units.get(id)!.base.damageDone.all = 1e5;
    for (const id of f.foeIds) f.combat.units.get(id)!.stats.damageDone.all = 1e5;
    until(g, () => g.zone.phase === 'dead');
    expect(f.combat.over).toBe('wipe');
    expect(g.group[0].hp).toBe(0);
    expect(g.combat.fightMeters).not.toBeNull();
  });

  it('is deterministic: the same seed plays the same fights, the fingerprint holds the fight’s stream, and a replay is exact', () => {
    const run = () => {
      const g = hero('Chasseur', 'nain', 12);
      simulate(g, 4 * MIN);
      // (On to the next fight, so the print holds the fight's stream whatever the XP's pace put the hero at in these four minutes.)
      for (let i = 0; i < 10_000 && g.zone.phase !== 'fight'; i++) g.step();
      return g;
    };
    const a = run();
    const b = run();
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(fingerprint(a)).toContain('"combat":[');
    // A different seed, a different session.
    const c = hero('Chasseur', 'nain', 12, {}, false, 6);
    simulate(c, 4 * MIN);
    expect(fingerprint(c)).not.toBe(fingerprint(a));
  });

  it('draws once from the zone stream per fight (a fork): the zone’s other draws do not depend on the fight', () => {
    // The track rolled for a seed does not move with the engine: the fights' own draws are on the fork.
    const a = hero('Guerrier', 'humain', 10, {}, false, 9);
    const b = hero('Guerrier', 'humain', 10, {}, false, 9);
    expect(a.zone.track.map((n) => n.kind)).toEqual(b.zone.track.map((n) => n.kind));
    until(a, () => a.zone.phase === 'fight');
    const state = a.rng.zone.state;
    until(a, () => a.zone.phase === 'die');
    // Nothing else drew on the stream during the fight itself.
    expect(a.rng.zone.state).toBe(state);
  });
});

describe('rage, energy and the minion', () => {
  it('Mate.power is the rage of a warrior and the energy of a rogue, 0 to 100, and a mage has none', () => {
    const war = hero('Guerrier');
    until(war, () => war.zone.phase === 'fight');
    let rage = 0;
    for (let i = 0; i < 400 && war.zone.phase === 'fight'; i++) {
      war.step();
      const p = war.group[0].power;
      if (p) {
        expect(p.kind).toBe('rage');
        expect(p.v).toBeGreaterThanOrEqual(0);
        expect(p.v).toBeLessThanOrEqual(100);
        rage = Math.max(rage, p.v);
      }
    }
    expect(rage).toBeGreaterThan(0);
    const rogue = hero('Voleur');
    until(rogue, () => rogue.zone.phase === 'fight');
    rogue.step();
    expect(rogue.group[0].power).toMatchObject({ kind: 'energy' });
    expect(rogue.group[0].power!.v).toBeGreaterThan(0);
    const mage = hero('Mage', 'gnome');
    until(mage, () => mage.zone.phase === 'fight');
    for (let i = 0; i < 100 && mage.zone.phase === 'fight'; i++) mage.step();
    expect(mage.group[0].power).toBeUndefined();
    // Out of the fight, nobody keeps a power.
    until(war, () => war.zone.phase !== 'fight' && war.zone.phase !== 'die');
    expect(war.group[0].power).toBeUndefined();
  });

  it('a feral druid fights in its form: the Mate’s power is the bear’s rage', () => {
    const g = hero('Druide', 'tauren', 12, { role: 'tank' });
    expect(g.hero.role).toBe('tank');
    until(g, () => g.zone.phase === 'fight');
    let kind = '';
    for (let i = 0; i < 400 && g.zone.phase === 'fight' && !kind; i++) {
      g.step();
      kind = g.group[0].power?.kind ?? '';
    }
    expect(kind).toBe('rage');
  });

  it('a warlock’s demon is a pet of the party with its Mate (pet:<owner>), the same one in two fights, not summoned anew', () => {
    const g = hero('Démoniste', 'humain', 12);
    until(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    const demon = f.combat.party.find((u) => u.id === 'pet:Toi')!;
    expect(demon).toMatchObject({ kind: 'pet', owner: 'hero', level: 12, role: 'tank' });
    expect(demon.name).toMatch(/Voidwalker/);
    const mate = f.units.get('pet:Toi')!;
    expect(mate).toMatchObject({ pet: true, owner: 'Toi', creature: 'npc:1860', name: 'Marcheur du Vide de Testeur' });
    until(g, () => g.zone.phase !== 'fight' && g.zone.phase !== 'die');
    until(g, () => g.zone.phase === 'fight' && g.zone.fight !== f);
    expect(g.zone.fight!.units.get('pet:Toi')).toBe(mate);
    expect(g.pets.get('Toi')).toBe(mate);
  });
});

describe('the traits and the race as unit modifiers', () => {
  it('a carry adds to the whole party’s damage, a pro only plays better; the racial traits are the hero’s own', () => {
    const g = hero('Guerrier', 'orc');
    withPartner(g, 'dps', 'Pro1', { cls: 'Mage', traits: ['pro'] });
    withPartner(g, 'dps', 'Pro2', { cls: 'Voleur', traits: ['pro'] });
    withPartner(g, 'dps', 'Porteur', { cls: 'Voleur', traits: ['carry'], level: 15 });
    until(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    const M = CONFIG.combat.mods;
    const all = M.carry.damageDone;
    // (Nobody's talents are in it: a build's passives are folded into the stats, not written into the base.)
    // (And the warrior's stance on its own: Defensive Stance takes 10 % off the damage done.)
    // (A person's own skill on top: their mastery's percent, a pro's +20 points included.)
    const skill = (u: (typeof f.combat.party)[number]) => playPercents(u.mastery!, g.group.find((m) => mateId(m) === u.id)?.traits ?? []).damage;
    for (const u of f.combat.party) expect(u.base.damageDone.all, u.id).toBeCloseTo(all + skill(u) + (u.id === 'hero' && g.hero.race.perk === 'fight' ? (1 / CONFIG.perks.fight - 1) * 100 : 0), 9);
    expect(f.combat.units.get('m:Porteur')!.level).toBe(15);
  });

  it('a race that takes fewer blows has damage taken lowered, a race that wins faster damage raised', () => {
    const dwarf = hero('Guerrier', 'nain');
    const tauren = hero('Guerrier', 'tauren');
    const human = hero('Guerrier', 'humain');
    for (const g of [dwarf, tauren, human]) until(g, () => g.zone.phase === 'fight');
    expect(dwarf.hero.race.perk).toBe('damage');
    // (The tank warrior's Defensive Stance is its own passives' auras, on the stats and not in the base: the base holds the racial trait alone.)
    expect(dwarf.zone.fight!.combat.units.get('hero')!.base.damageTaken.all).toBeCloseTo((CONFIG.perks.damage - 1) * 100, 9);
    expect(tauren.zone.fight!.combat.units.get('hero')!.base.damageDone.all).toBeCloseTo((1 / CONFIG.perks.fight - 1) * 100, 9);
    expect(human.zone.fight!.combat.units.get('hero')!.base.damageTaken.all ?? 0).toBe(0);
    expect(human.zone.fight!.combat.units.get('hero')!.base.damageDone.all ?? 0).toBe(0);
  });

  it('the further out, the harder they hit: the distance’s factor is on each monster, from step one', () => {
    const g = hero('Guerrier', 'humain', 10, { outingSteps: 30 });
    g.zone.track = g.zone.track.map(() => ({ kind: 'fight' as const }));
    g.zone.outing = 20;
    until(g, () => g.zone.phase === 'fight');
    const foe = g.zone.fight!.combat.units.get('foe0')!;
    expect(1 + (foe.base.damageDone.all ?? 0) / 100).toBeCloseTo(1 + 20 * CONFIG.zone.far.damage, 9);
  });
});

describe('the combat log', () => {
  it('is kept for a game made to show it: records in a ring, the sequence number, the names of the units', () => {
    const g = hero('Guerrier', 'humain', 10, {}, true);
    expect(g.combat.logOn).toBe(true);
    until(g, () => g.zone.phase === 'die');
    const c = g.combat;
    expect(c.log.length).toBeGreaterThan(5);
    expect(c.seq).toBeGreaterThanOrEqual(c.log.length);
    expect(c.log.length).toBeLessThanOrEqual(CONFIG.combat.logMax);
    // The record at index i is number seq − length + i: the engine's own count is the same.
    expect(c.seq).toBe(g.zone.fight!.combat.seq);
    // Every id a record names has a name; the hero is « Toi ».
    expect(c.names.get('hero')).toBe('Toi');
    expect(c.names.get('foe0')).toBe(g.zone.fight!.name);
    for (const r of c.log) {
      expect(c.names.has(r.by) || r.by === '', r.by).toBe(true);
      expect(c.names.has(r.to), r.to).toBe(true);
    }
    expect(c.log.some((r) => r.kind === 'kill' && r.to === 'foe0')).toBe(true);
    // The next fight goes on from the same count.
    const seq = c.seq;
    until(g, () => g.zone.phase === 'fight' && g.zone.fight!.t > 1000);
    expect(c.seq).toBeGreaterThan(seq);
  });

  it('is empty for a headless game, which still has the last fight’s meters', () => {
    const g = hero('Guerrier', 'humain', 10);
    expect(g.combat.logOn).toBe(false);
    until(g, () => g.zone.phase !== 'die' && g.zone.fight !== null && g.zone.fight.combat.over === 'win');
    expect(g.combat.log).toEqual([]);
    expect(g.combat.seq).toBe(0);
    expect(g.combat.fightMeters).not.toBeNull();
  });

  it('does not change the session: a game with the log plays the same as one without', () => {
    const a = hero('Chasseur', 'nain', 12, {}, true);
    const b = hero('Chasseur', 'nain', 12, {}, false);
    simulate(a, 3 * MIN);
    simulate(b, 3 * MIN);
    expect(fingerprint(a)).toBe(fingerprint(b));
    const again = replay({ seed: 5, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Chasseur' }), level: 12, equipment: dollOf(CONTENT, 'Chasseur', 12, 'blue') } }, [], b.tick);
    expect(again.tick).toBe(b.tick);
  });
});
