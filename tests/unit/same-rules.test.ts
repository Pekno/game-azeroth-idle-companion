import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dummy, fightOf, hero as heroOf, mate as mateOf, rotationFor } from './helpers/combat.ts';
import { roadShapeOf } from '../../src/render/actor.ts';
import { sceneDisplays, sceneRiders } from '../../src/render/sheet.ts';
import { buildParty, enemyPets, enemyUnits, heroUnitOf, mateCostPct, reshiftMate } from '../../src/sim/combat-party.ts';
import { cost } from '../../src/sim/combat/spells.ts';
import { applyForm, compact, creatureUnit, resolveRotation, type Unit } from '../../src/sim/combat/index.ts';
import { morphOf } from '../../src/sim/combat/auras.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { roadByLevel } from '../../src/sim/mount.ts';
import { petsOf, revivePet, strangerPet } from '../../src/sim/pet.ts';
import { approachK, beastFormSpell, stealthSlow } from '../../src/sim/posture.ts';
import { rollPvp, type PvpEnemy } from '../../src/sim/pvp.ts';
import { Rng } from '../../src/sim/rng.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';

/*
 * The hero, the partners and the enemy players follow the same rules (2026-11-05, the owner): an enemy player has their pet and
 * their totems, whoever hides slows the walk-up, a druid pays for their form, everyone rides what their level gives them,
 * Backstab is struck from behind as Shred is, a partner summons a fallen demon as the hero does, and a ganker is only a better level and better gear.
 */

const MIN = 60_000;

const hero = (level = 40, cls: ClassId = 'Guerrier', race = 'orc', over: object = {}, seed = 7): Game => {
  const g = new Game({ seed, content: CONTENT, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls, ...(cls === 'Guerrier' ? { role: 'tank' as const } : {}) }), zone: 'zone:44', level, equipment: dollOf(CONTENT, cls, level, 'green', cls === 'Guerrier' ? 'tank' : undefined), ...over } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
};
const enemy = (name: string, cls: ClassId, race: string, level = 40, role: PvpEnemy['role'] = 'dps'): PvpEnemy => ({ name, race, cls, gender: 'm', role, level, gs: 0.2 });
const mate = (name: string, cls: ClassId, race: string, level: number, role: Role = 'dps'): Mate => ({ name, cls, race, gender: 'f', role, traits: [], known: [], hp: 100, mana: 100, level });
const fightWith = (g: Game, enemies: PvpEnemy[]) => {
  const foes = enemyUnits(g, enemies);
  const u = heroUnitOf(g);
  return { f: fightOf([u], foes, 40), u, foes };
};

describe('an enemy player’s pet', () => {
  const g = hero();

  it('a hunter has a tameable beast of the zone (the race’s where it offers none) from the taming level, a warlock their demon, the others none', () => {
    const beast = strangerPet(g, enemy('Traque', 'Chasseur', 'nain'));
    expect(beast).toMatchObject({ role: 'tank', display: CONTENT.creatures[beast!.creature].display });
    expect(CONTENT.creatures[beast!.creature].tame).toBeTruthy();
    expect(beast!.name).toContain('Traque');
    expect(strangerPet(g, enemy('Jeune', 'Chasseur', 'nain', CONFIG.pet.level - 1))).toBeNull();
    expect(strangerPet(g, enemy('Sombre', 'Démoniste', 'humain'))?.name).toContain('Sombre');
    for (const cls of ['Mage', 'Voleur', 'Guerrier'] as const) expect(strangerPet(g, enemy('X', cls, 'humain'))).toBeNull();
  });

  it('stands behind every player in the foes, on their side, with their owner', () => {
    const list = [enemy('Traque', 'Chasseur', 'nain'), enemy('Sage', 'Prêtre', 'humain', 40, 'heal')];
    const foes = enemyUnits(g, list);
    expect(foes.map((u) => u.kind)).toEqual(['mate', 'mate', 'pet']);
    expect(foes.map((u) => u.id)).toEqual(['foe0', 'foe1', 'foe2']);
    expect(foes[2]).toMatchObject({ side: 'foe', owner: foes.find((u) => u.cls === 'Chasseur')!.id });
    // (Healer first, as the fight orders them: the pet's owner is at their place.)
    const ordered = [...list].sort((a, b) => Number(b.role === 'heal') - Number(a.role === 'heal'));
    expect(ordered[enemyPets(g, ordered)[0].owner].name).toBe('Traque');
  });

  it('fights: it goes for whom its owner is after, and strikes them', () => {
    const { f, u, foes } = fightWith(g, [enemy('Traque', 'Chasseur', 'nain')]);
    f.advance(15_000);
    const pet = foes.find((x) => x.kind === 'pet')!;
    const owner = foes.find((x) => x.kind === 'mate')!;
    expect(pet.target).toBe(owner.target);
    expect(f.log.filter((r) => r.by === pet.id && r.to === u.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'miss' || r.kind === 'dodge' || r.kind === 'parry' || r.kind === 'block')).length).toBeGreaterThan(0);
  });

  it('ignores a taunt, as its owner does', () => {
    const { f, u, foes } = fightWith(g, [enemy('Traque', 'Chasseur', 'nain')]);
    const pet = foes.find((x) => x.kind === 'pet')!;
    pet.threat.set(u.id, 1e9);
    f.advance(3_000);
    expect(pet.target).toBe(foes[0].target);
  });

  it('does not hold the fight up once its owner is down, and a demon is one with its warlock', () => {
    const { f, foes } = fightWith(g, [enemy('Traque', 'Chasseur', 'nain')]);
    const owner = foes.find((x) => x.kind === 'mate')!;
    owner.hp = 1;
    f.run();
    expect(f.over).toBe('win');
    expect(owner.alive).toBe(false);
  });

  it('a warlock’s demon has its own rotation on the enemy side (Blood Pact on them, not on the party)', () => {
    const { f, u, foes } = fightWith(hero(6), [enemy('Sombre', 'Démoniste', 'humain', 6)]);
    f.advance(1_000);
    const line = foes[1].rotation.map((r) => r.line);
    expect(line).toContain('Blood Pact');
    expect(foes[0].auras.some((a) => a.spell?.line === 'Blood Pact')).toBe(true);
    expect(u.auras.some((a) => a.spell?.line === 'Blood Pact')).toBe(false);
  });

  it('a PvP step: a place on the road and no honor', () => {
    const h = hero(20, 'Guerrier');
    h.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    h.zone.task = null;
    h.zone.track[3] = { kind: 'pvp', pvp: [{ ...enemy('Traque', 'Chasseur', 'nain', 20), gs: 0.1 }] };
    h.zone.outing = 3;
    h.zone.track[3].ready = true;
    for (let t = 0; h.zone.phase !== 'come' && t < 2 * MIN; t += CONFIG.tickMs) h.step();
    const f = h.zone.fight!;
    expect(f.pvp).toHaveLength(1);
    expect(f.pvpPets).toHaveLength(1);
    expect(f.mobs).toBe(2);
    expect(f.foeIds).toHaveLength(2);
    const before = h.player.stats.honorKills ?? 0;
    f.combat.units.get(f.foeIds[1])!.hp = 1;
    for (let t = 0; !f.combat.over && t < 3 * MIN; t += CONFIG.tickMs) h.step();
    expect(f.combat.over).toBe('win');
    expect((h.player.stats.honorKills ?? 0) - before).toBe(1);
  });
});

describe('an enemy shaman’s totems', () => {
  const g = hero();
  const shaman = () => enemy('Foudre', 'Chaman', 'orc');

  it('are planted on their side at the pull, and paid', () => {
    const [u] = enemyUnits(g, [shaman()]);
    const full = u.mana;
    const { f, foes } = fightWith(g, [shaman()]);
    expect(foes[0].totemDrops!.length).toBeGreaterThan(0);
    expect(f.totems.map((t) => t.side)).toEqual(foes[0].totemDrops!.map(() => 'foe'));
    expect(foes[0].mana).toBeLessThan(full);
  });

  it('their auras are on the enemy side alone', () => {
    const { f, u, foes } = fightWith(g, [shaman()]);
    f.advance(1_000);
    const byTotem = (x: typeof u) => x.auras.filter((a) => a.by.startsWith('totem:')).length;
    expect(byTotem(foes[0])).toBeGreaterThan(0);
    expect(byTotem(u)).toBe(0);
  });

  it('Searing strikes someone of the party', () => {
    const { f, u, foes } = fightWith(g, [shaman()]);
    foes[0].rotation = [];
    f.advance(20_000);
    const blows = f.log.filter((r) => r.by.startsWith('totem:') && r.to === u.id && r.kind === 'hit');
    expect(blows.length).toBeGreaterThan(0);
  });

  it('a party’s totems still mend the party alone', () => {
    const h = hero(40, 'Chaman', 'orc', { role: 'dps' });
    const { f, u, foes } = fightWith(h, [enemy('Sage', 'Mage', 'humain')]);
    f.advance(1_000);
    expect(u.totemDrops!.length).toBeGreaterThan(0);
    expect(foes[0].auras.filter((a) => a.by.startsWith('totem:hero')).every((a) => a.spell?.effects.some((e) => e.kind === 'aura' && e.target === 'enemies') ?? false)).toBe(true);
  });
});

describe('a rogue’s poisons: the hero, a partner and an enemy player carry the same', () => {
  const g = hero(30, 'Voleur', 'humain');

  it('each has the role’s automatic poison on every hand their weapons fill, at their level', () => {
    const me = heroUnitOf(g);
    const [foe] = enemyUnits(g, [enemy('Lame', 'Voleur', 'humain', 30)]);
    const party = buildParty(g, null, { mates: [{ ...g.group[0] }, mate('Ombre', 'Voleur', 'humain', 30)] });
    const partner = party.party.find((u) => u.name === 'Ombre')!;
    for (const u of [me, foe, partner]) {
      expect(u.poisons?.main?.chance, u.name).toBe(20);
      expect(u.poisons?.main?.proc.school).toBe('nature');
      expect(!!u.poisons?.off, u.name).toBe(!!u.stats.offHand);
    }
    // The same rank for the same level.
    expect(foe.poisons!.main!.spell).toBe(me.poisons!.main!.spell);
    expect(partner.poisons!.main!.spell).toBe(me.poisons!.main!.spell);
  });

  it('the new poisons move no default: the main hand keeps Instant, the off hand Deadly', () => {
    const me = heroUnitOf(g);
    const [foe] = enemyUnits(g, [enemy('Lame', 'Voleur', 'humain', 30)]);
    for (const u of [me, foe]) {
      expect(CONTENT.spells[u.poisons!.main!.spell].line, u.name).toBe('Instant Poison');
      if (u.poisons!.off) expect(CONTENT.spells[u.poisons!.off.spell].line, u.name).toBe('Deadly Poison');
    }
  });

  it('a rogue under 20 and the other classes carry none', () => {
    expect(enemyUnits(g, [enemy('Jeune', 'Voleur', 'humain', 19), enemy('Brute', 'Guerrier', 'orc', 30)]).some((u) => u.poisons)).toBe(false);
    expect(buildParty(g, null, { mates: [{ ...g.group[0] }, mate('Jeune', 'Voleur', 'humain', 19)] }).party.some((u) => u.poisons && u.name === 'Jeune')).toBe(false);
  });

  it('an enemy rogue’s poison procs on the party like the hero’s on the foe', () => {
    const { f, foes } = fightWith(g, [enemy('Lame', 'Voleur', 'humain', 30)]);
    f.advance(120_000);
    const proc = foes[0].poisons!.main!.proc.id;
    expect(f.log.some((r) => r.by === foes[0].id && r.spell === proc && r.to === 'hero')).toBe(true);
  });
});

describe('Backstab, from behind as Shred is', () => {
  const rogue = (seed = 7): Game => hero(40, 'Voleur', 'humain', {}, seed);
  const withBackstab = (level = 40) => compact(resolveRotation(CONTENT, 'Voleur', ['Backstab', 'Sinister Strike'], null, level));
  const linesOf = (f: ReturnType<typeof fightOf>, id: string): string[] => f.log.filter((r) => r.kind === 'cast' && r.by === id).map((r) => CONTENT.spells[r.spell].line);

  it('alone, the foe facing them: never', () => {
    const u = heroUnitOf(rogue());
    u.form = 'none';
    u.posture = undefined;
    u.stealthRotation = null;
    u.rotation = withBackstab();
    const f = fightOf([u], [dummy(40, { dmg: [1, 1] })], 40);
    f.advance(20_000);
    expect(linesOf(f, u.id)).not.toContain('Backstab');
    expect(linesOf(f, u.id)).toContain('Sinister Strike');
  });

  it('behind a tank who holds the foe: it lands, and the energy waits for it', () => {
    const g = rogue();
    const u = heroUnitOf(g);
    u.form = 'none';
    u.posture = undefined;
    u.stealthRotation = null;
    u.rotation = withBackstab();
    const tank = heroUnitOf(hero(40));
    tank.id = 'tank';
    tank.rotation = [];
    const foe = dummy(40, { dmg: [1, 1] });
    const f = fightOf([tank, u], [foe], 40);
    foe.threat.set('tank', 1e12);
    f.advance(20_000);
    const lines = linesOf(f, u.id);
    expect(lines.filter((l) => l === 'Backstab').length).toBeGreaterThanOrEqual(2);
    expect(lines).not.toContain('Sinister Strike');
  });

  it('from the shadows too: a hidden rogue is behind whoever they like', () => {
    const u = heroUnitOf(rogue());
    expect(u.form).toBe('stealth');
    u.rotation = withBackstab();
    u.stealthRotation = withBackstab();
    const f = fightOf([u], [dummy(40, { dmg: [1, 1] })], 40);
    f.advance(2_000);
    expect(linesOf(f, u.id)[0]).toBe('Backstab');
  });

  it('is listed with Shred', () => {
    expect(CONFIG.combat.behindLines).toEqual(expect.arrayContaining(['Shred', 'Backstab']));
    expect(rotationFor('Voleur', 'dps', 40).map((r) => r.line)).not.toContain('Backstab');
  });
});

describe('whoever hides slows the walk-up', () => {
  const slow = (cls: ClassId, line: string, level: number) => 1 + stealthSlow(CONTENT.classSpells[cls].lines.find((l) => l.line === line)!.ranks.filter((r) => r.level <= level).map((r) => CONTENT.spells[r.id]).at(-1)) / 100;
  const coming = (g: Game): void => {
    for (let t = 0; g.zone.phase !== 'come' && t < 2 * MIN; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('come');
  };
  const road = (g: Game, enemies?: PvpEnemy[]): void => {
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    g.zone.task = null;
    if (enemies) g.zone.track[g.zone.outing] = { kind: 'pvp', pvp: enemies, ready: true };
  };

  it('nobody hiding: at full pace', () => {
    const g = hero();
    road(g);
    coming(g);
    expect(approachK(g)).toBe(1);
  });

  it('a partner rogue hiding: the group goes at their pace', () => {
    const g = hero();
    g.group.push(mate('Dague', 'Voleur', 'orc', 40));
    road(g);
    coming(g);
    expect(approachK(g)).toBeCloseTo(slow('Voleur', 'Stealth', 40), 9);
    expect(approachK(g)).toBeLessThan(1);
  });

  it('an enemy player hiding: the two sides close at their pace', () => {
    const g = hero();
    road(g, [enemy('Dague', 'Voleur', 'humain')]);
    coming(g);
    expect(approachK(g)).toBeCloseTo(slow('Voleur', 'Stealth', 40), 9);
  });
});

describe('a druid pays for their form', () => {
  it('the spell they pay with: the bear’s, the cat’s, the cat’s for Prowl; none on foot', () => {
    expect(beastFormSpell(CONTENT, 'Druide', 'tank', 40)?.line).toBe('Bear Form');
    expect(beastFormSpell(CONTENT, 'Druide', 'dps', 24)?.line).toBe('Cat Form');
    expect(beastFormSpell(CONTENT, 'Druide', 'dps', 40)?.line).toBe('Cat Form');
    expect(beastFormSpell(CONTENT, 'Druide', 'heal', 40)).toBeNull();
    expect(beastFormSpell(CONTENT, 'Druide', 'dps', 5)).toBeNull();
    expect(beastFormSpell(CONTENT, 'Voleur', 'dps', 40)).toBeNull();
  });

  it('an enemy druid comes with their form paid; a healer with all their mana', () => {
    const g = hero();
    const [cat] = enemyUnits(g, [enemy('Griffe', 'Druide', 'tauren')]);
    const [heal] = enemyUnits(g, [enemy('Sage', 'Druide', 'tauren', 40, 'heal')]);
    expect(cat.mana).toBeCloseTo(cat.manaMax - cost(cat, beastFormSpell(CONTENT, 'Druide', 'dps', 40)!), 6);
    expect(cat.mana).toBeLessThan(cat.manaMax);
    expect(heal.mana).toBe(heal.manaMax);
  });

  it('a partner who drinks pays at the end of the rest, and the group walks on', () => {
    // Seed 8 since #545 (7 before): the step under way when the rest was asked could now be a walk to a chest, longer than the minute the test gives it.
    const g = hero(40, 'Guerrier', 'orc', {}, 8);
    const m = mate('Griffe', 'Druide', 'tauren', 40);
    g.group.push(m);
    const rogue = mate('Dague', 'Voleur', 'orc', 40);
    g.group.push(rogue);
    g.group[0].hp = 10;
    m.mana = 10;
    rogue.mana = 10;
    for (let t = 0; g.zone.phase !== 'rest' && t < MIN; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('rest');
    expect(m.drank).toBe(true);
    expect(rogue.drank).toBeUndefined();
    for (let t = 0; g.zone.phase === 'rest' && t < 3 * MIN; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).not.toBe('rest');
    expect(m.drank).toBeUndefined();
    expect(m.mana).toBeLessThan(99.5);
    expect(m.mana).toBeGreaterThan(CONFIG.zone.rest.manaBelow);
    expect(rogue.mana).toBeGreaterThanOrEqual(99.5);
  });

  it('pays what the form costs, in their percent', () => {
    const g = hero();
    const m = mate('Griffe', 'Druide', 'tauren', 40);
    g.group.push(m);
    const u = buildParty(g, null, { mates: [m], run: true }).party[0];
    reshiftMate(g, m);
    expect(m.mana).toBeCloseTo(100 - (100 * cost(u, beastFormSpell(CONTENT, 'Druide', 'dps', 40)!)) / u.manaMax, 6);
  });

  it('a partner rogue or mage pays nothing', () => {
    const g = hero();
    for (const m of [mate('Dague', 'Voleur', 'orc', 40), mate('Sage', 'Mage', 'orc', 40)]) {
      reshiftMate(g, m);
      expect(m.mana).toBe(100);
    }
  });
});

describe('a partner’s fallen demon is summoned anew, as the hero’s is', () => {
  const STEP = CONFIG.tickMs;
  const until = (g: Game, done: () => boolean, ms = 3 * MIN): void => {
    for (let t = 0; !done() && t < ms; t += STEP) g.step();
    expect(done()).toBe(true);
  };
  const withWarlock = () => {
    const g = hero();
    const m = mate('Grimval', 'Démoniste', 'orc', 40);
    g.group.push(m);
    const demon = petsOf(g).find((p) => p.owner === m.name)!;
    expect(demon.creature).toBeTruthy();
    return { g, m, demon };
  };
  /** The demon falls after a fight won: `revivePet` as the rest decides, the group walking. */
  const fall = (g: Game, m: Mate) => {
    petsOf(g).find((p) => p.owner === m.name)!.hp = 0;
    revivePet(g);
  };

  it('falls: no demon stands, and nothing is cast until the group would walk', () => {
    const { g, m } = withWarlock();
    fall(g, m);
    expect(m.demonGone).toBe(true);
    expect(petsOf(g).some((p) => p.owner === m.name)).toBe(false);
    expect(g.zone.cast).toBeNull();
  });

  it('the group waits the spell’s cast time, the partner pays its mana, the demon stands at full life', () => {
    const { g, m, demon } = withWarlock();
    fall(g, m);
    g.zone.phase = 'wait';
    g.zone.t = 0;
    const step = g.zone.outing;
    until(g, () => g.zone.phase === 'cast');
    const c = g.zone.cast!;
    expect(c).toMatchObject({ why: 'resummon', who: m, line: null });
    expect(c.ms).toBe(10_000);
    expect(petsOf(g).some((p) => p.owner === m.name)).toBe(false);
    const spell = CONTENT.spells[c.spell];
    const pct = mateCostPct(g, m, spell);
    expect(pct).toBeGreaterThan(0);
    const held = g.zone.t;
    for (let t = held; t < c.ms - STEP * 2; t += STEP) g.step();
    expect(g.zone.phase).toBe('cast');
    expect(g.zone.outing).toBe(step);
    expect(m.mana).toBe(100);
    until(g, () => g.zone.cast === null);
    expect(g.zone.phase).toBe('wait');
    expect(m.demonGone).toBeUndefined();
    expect(m.mana).toBeCloseTo(100 - pct, 6);
    const back = petsOf(g).find((p) => p.owner === m.name)!;
    expect(back).toMatchObject({ creature: demon.creature, hp: 100, mana: 100 });
  });

  it('the hero’s mana and their own cast bar are not touched: no `cast` event, a line in the chat', () => {
    const { g, m } = withWarlock();
    g.group[0].mana = 60;
    fall(g, m);
    g.zone.phase = 'wait';
    g.takeEvents();
    until(g, () => g.zone.phase === 'cast');
    expect(g.takeEvents().some((e) => e.type === 'cast')).toBe(false);
    until(g, () => g.zone.cast === null);
    expect(g.group[0].mana).toBeGreaterThanOrEqual(60);
  });

  it('short of mana: the group rests for them first, then the cast', () => {
    const { g, m } = withWarlock();
    fall(g, m);
    m.mana = 1;
    g.zone.phase = 'wait';
    g.step();
    expect(g.zone.phase).toBe('rest');
    expect(g.zone.cast?.who).toBe(m);
    until(g, () => g.zone.phase === 'cast');
    expect(m.mana).toBeGreaterThanOrEqual(99.5);
    until(g, () => g.zone.cast === null);
    expect(petsOf(g).some((p) => p.owner === m.name)).toBe(true);
  });

  it('two warlocks summon one after the other', () => {
    const { g, m } = withWarlock();
    const other = mate('Sombrelune', 'Démoniste', 'orc', 40);
    g.group.push(other);
    fall(g, m);
    fall(g, other);
    g.zone.phase = 'wait';
    until(g, () => g.zone.phase === 'cast');
    expect(g.zone.cast!.who).toBe(m);
    until(g, () => g.zone.cast?.who === other);
    until(g, () => g.zone.cast === null);
    expect(petsOf(g).filter((p) => p.creature).length).toBe(2);
  });

  it('one who leaves takes the cast with them', () => {
    const { g, m } = withWarlock();
    fall(g, m);
    g.zone.phase = 'wait';
    until(g, () => g.zone.phase === 'cast');
    g.group = g.group.filter((x) => x !== m);
    until(g, () => g.zone.cast === null);
    expect(g.pets.has(m.name)).toBe(false);
  });

  it('the night brings it back with no cast, as the hero’s', () => {
    const { g, m } = withWarlock();
    fall(g, m);
    g.dispatch({ type: 'hearth' });
    until(g, () => g.zone.phase === 'inn');
    // (The hero stands in Redridge: the Horde's town is another zone's, and the night begins after the trip there, which takes minutes.)
    until(g, () => !m.demonGone, 30 * MIN);
    expect(g.zone.cast?.who).toBeUndefined();
    expect(petsOf(g).find((p) => p.owner === m.name)).toMatchObject({ hp: 100 });
  });

  it('in a dungeon the run revives it at the plain rate, as the hero’s', () => {
    const { g, m } = withWarlock();
    g.mode = 'dungeon';
    petsOf(g).find((p) => p.owner === m.name)!.hp = 0;
    revivePet(g);
    expect(m.demonGone).toBeUndefined();
    expect(petsOf(g).find((p) => p.owner === m.name)!.hp).toBe(CONFIG.pet.reviveHp);
    expect(g.zone.cast).toBeNull();
  });

  it('a hunter’s beast is still revived on the spot', () => {
    const g = hero();
    const m = mate('Traque', 'Chasseur', 'orc', 40);
    g.group.push(m);
    petsOf(g).find((p) => p.owner === m.name)!.hp = 0;
    revivePet(g);
    expect(m.demonGone).toBeUndefined();
    expect(petsOf(g).find((p) => p.owner === m.name)!.hp).toBe(CONFIG.pet.reviveHp);
  });
});

describe('a ganker is a better level and better gear, nothing more', () => {
  it('has no damage of their own: the same person without the flag has the same unit', () => {
    const g = hero();
    const base = enemy('Edric', 'Voleur', 'humain', 50);
    const plain = enemyUnits(g, [base])[0];
    const flagged = enemyUnits(g, [{ ...base, ganker: true }])[0];
    expect(flagged.base.damageDone).toEqual(plain.base.damageDone);
    expect(flagged.base.ap).toBe(plain.base.ap);
    expect('damage' in CONFIG.pvp.ganker).toBe(false);
  });

  it('wears more than an ordinary enemy of that level, as a share of the same doll', () => {
    const g = hero(40, 'Guerrier', 'orc', { zone: 'zone:40' }); // Westfall, the Alliance's: an enemy territory for an orc.
    const r = new Rng(11);
    let found: PvpEnemy | undefined;
    for (let i = 0; i < 500 && !found; i++) found = rollPvp(g, r).find((e) => e.ganker);
    expect(found).toBeTruthy();
    expect(found!.level).toBeGreaterThanOrEqual(g.player.level + CONFIG.pvp.ganker.levels[0]);
    expect(found!.gs!).toBeGreaterThan(CONFIG.pvp.gs);
  });
});

describe('everyone rides what their level gives them', () => {
  it('by level: on foot, Travel Form for a druid, then the mounts', () => {
    expect(roadByLevel(CONTENT, 'Voleur', 39)).toEqual({ tier: 0, travel: false });
    expect(roadByLevel(CONTENT, 'Voleur', 40)).toEqual({ tier: 1, travel: false });
    expect(roadByLevel(CONTENT, 'Voleur', 60)).toEqual({ tier: 2, travel: false });
    expect(roadByLevel(CONTENT, 'Druide', 29).travel).toBe(false);
    expect(roadByLevel(CONTENT, 'Druide', 39).travel).toBe(true);
    expect(roadByLevel(CONTENT, 'Druide', 40)).toEqual({ tier: 1, travel: false });
  });

  const shapes = hero();

  it('their race’s mount, or their race’s travel form', () => {
    const races = CONTENT.races;
    const orc = races.find((r) => r.id === 'orc')!;
    const tauren = races.find((r) => r.id === 'tauren')!;
    expect(roadShapeOf(shapes, { cls: 'Guerrier', race: 'orc', level: 20 })).toBeNull();
    expect(roadShapeOf(shapes, { cls: 'Guerrier', race: 'orc', level: 40 })).toEqual({ steed: orc.mountDisplays[0], beast: null });
    expect(roadShapeOf(shapes, { cls: 'Guerrier', race: 'orc', level: 60 })).toEqual({ steed: orc.mountDisplays[1], beast: null });
    expect(roadShapeOf(shapes, { cls: 'Druide', race: 'tauren', level: 35 })).toEqual({ steed: null, beast: { display: tauren.forms!.travel } });
    expect(roadShapeOf(shapes, { cls: 'Druide', race: 'tauren', level: 45 })).toEqual({ steed: tauren.mountDisplays[0], beast: null });
  });

  it('the scene loads the sheets of a partner’s and an enemy’s mount, an enemy’s pet and totems', () => {
    const g = hero();
    g.group.push(mate('Dague', 'Voleur', 'orc', 45));
    g.zone.track[g.zone.outing + 1] = { kind: 'pvp', pvp: [enemy('Traque', 'Chasseur', 'nain', 60), enemy('Griffe', 'Druide', 'elfe-de-la-nuit', 35)] };
    const riders = sceneRiders(g);
    const dwarf = CONTENT.races.find((r) => r.id === 'nain')!;
    const orc = CONTENT.races.find((r) => r.id === 'orc')!;
    expect(riders).toContain(`orc.Voleur.f.${orc.mountDisplays[0]}`);
    expect(riders).toContain(`nain.Chasseur.m.${dwarf.mountDisplays[1]}`);
    const shown = sceneDisplays(g);
    expect(shown).toContain(strangerPet(g, enemy('Traque', 'Chasseur', 'nain', 60))!.display);
    expect(shown).toContain(CONTENT.races.find((r) => r.id === 'elfe-de-la-nuit')!.forms!.travel);
  });

  it('every rider a partner or an enemy can ask for is baked', async () => {
    const { existsSync } = await import('node:fs');
    for (const r of CONTENT.races) {
      for (const cls of r.classes ?? []) {
        for (const gender of ['m', 'f']) {
          for (const d of r.mountDisplays) expect(existsSync(`src/assets/sheets/riders/${r.id}.${cls}.${gender}.${d}.png`), `${r.id} ${cls} ${gender} ${d}`).toBe(true);
        }
      }
    }
  });
});

describe('the reactive spells: the hero and a partner answer a dodge alike (an enemy player runs the same code)', () => {
  /** A Battle Stance warrior with only Overpower on the bar, the foe dodging every blow: when each answers, and what it costs. */
  const answers = (u: Unit, seed: number): { first: number; opened: number; react: number } => {
    applyForm(u, 'battle');
    u.pow = u.powMax;
    const foe = dummy(40, { id: 'foe0' });
    foe.stats.dodge = 100;
    const f = fightOf([u], [foe], seed);
    let opened = -1;
    for (let t = 20; t <= 20_000 && opened < 0; t += 20) {
      f.advance(t);
      if (u.reactive?.dodged) opened = u.reactive.dodged.until - CONFIG.combat.conditions.reactiveMs;
    }
    f.advance(opened + 8000);
    const first = f.log.find((r) => r.kind === 'cast' && r.by === u.id && CONTENT.spells[r.spell]?.name === 'Overpower');
    return { first: first?.t ?? -1, opened, react: reactMs(u) };
  };

  it('the hero and a partner play Overpower once their own reaction time (their mastery) has passed, never before', () => {
    const lines = ['Overpower'];
    for (const u of [heroOf('Guerrier', 40, 'dps', lines), mateOf('Guerrier', 40, 'dps', 'Partenaire', null, lines)]) {
      const a = answers(u, 3);
      expect(a.opened, u.name).toBeGreaterThanOrEqual(0);
      expect(a.first, u.name).toBeGreaterThanOrEqual(a.opened + a.react);
      expect(a.first, u.name).toBeLessThan(a.opened + a.react + 100);
    }
    // Same mastery, same moment: two people of one mastery answer on the same tick.
    const x = mateOf('Guerrier', 40, 'dps', 'Egal', null, lines);
    const y = mateOf('Guerrier', 40, 'dps', 'Egal', null, lines);
    expect(answers(x, 3)).toEqual(answers(y, 3));
  });
});

describe('Polymorph: the hero and a partner mage sheep the same foe by the same rule; the scene loads the sheep for a mage', () => {
  const TIGER = Object.values(CONTENT.creatures).find((c) => c.name === 'Young Stranglethorn Tiger')!;
  const foes = (): Unit[] => ['a', 'b', 'c'].map((id) => creatureUnit(CONTENT, { ...TIGER, dmg: [10, 12] }, 30, { id }));

  it('both pick the strongest foe that is not the focus, cast it at the same moment and make the same sheep', () => {
    const lines = ['Polymorph'];
    const runs = [heroOf('Mage', 30, 'dps', lines, 'hero'), mateOf('Mage', 30, 'dps', 'Partenaire', null, lines, { id: 'p1' })].map((u) => {
      const f = fightOf([u], foes(), 5);
      f.advance(8000);
      const gain = f.log.find((r) => r.kind === 'gain' && CONTENT.spells[r.spell]?.morph);
      const target = f.foes.find((x) => morphOf(x));
      return { to: gain?.to, at: gain ? gain.t - 0 : -1, target: target?.id, cast: f.log.filter((r) => r.kind === 'cast' && r.by === u.id).length };
    });
    expect(runs[0].to).toBeTruthy();
    expect(runs[0].to).toBe(runs[1].to);
    expect(runs[0].target).toBe(runs[1].target);
    // (A mage's cast time follows their gear and talents: the hero and the partner differ by a few ms at most.)
    expect(Math.abs(runs[0].at - runs[1].at)).toBeLessThan(400);
  });

  it('an enemy mage casts it too, on a member who is not its target (PvP, with the diminishing returns)', () => {
    const who = mateOf('Mage', 30, 'dps', 'Gank', null, ['Polymorph'], { side: 'foe', id: 'em' });
    const party = [heroOf('Guerrier', 30, 'tank', undefined, 'h1'), mateOf('Guerrier', 30, 'dps', 'Autre', null, undefined, { id: 'h2' })];
    const f = fightOf(party, [who], 5);
    f.advance(20_000);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === who.id && r.spell === 12824 && r.to === 'h2')).toBe(true);
  });

  it('the scene loads the sheep when a mage is in the group, and not for a group with no caster of a transform', () => {
    const mage = hero(10, 'Mage', 'humain');
    const sheep = CONTENT.creatures['npc:16372'].display;
    expect(sceneDisplays(mage)).toEqual(expect.arrayContaining([856, 304, 1206, 6297]));
    expect(sheep).toBe(856);
    const warrior = hero(10, 'Guerrier', 'orc');
    expect(sceneDisplays(warrior)).not.toContain(sheep);
    // A partner mage joining the group brings it too.
    warrior.group.push(mate('Magicienne', 'Mage', 'humain', 10));
    expect(sceneDisplays(warrior)).toContain(sheep);
  });
});
