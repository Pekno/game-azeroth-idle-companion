import { describe, expect, it } from 'vitest';
import type { Content } from '../../src/content/types.ts';
import { applyForm, passivesFor, cost, heroUnit, petUnit, type Unit } from '../../src/sim/combat/index.ts';
import { buildParty, enemyUnits, heroUnitOf } from '../../src/sim/combat-party.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, simulate } from '../../src/sim/headless.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { generateGear, heroShown, lifeOf, mateLife, parK, personUnit } from '../../src/sim/mate-gear.ts';
import { fightForm } from '../../src/sim/trainer.ts';
import { knownSpell } from '../../src/sim/known.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { queuePostureCast } from '../../src/sim/posture.ts';
import { beastId } from '../../src/sim/pet.ts';
import type { PvpEnemy } from '../../src/sim/pvp.ts';
import { heroLife } from '../../src/sim/scale.ts';
import { freePoints, npcTalents, spent } from '../../src/sim/talents.ts';
import { castCostPct, UTILITIES } from '../../src/sim/uses.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';
import { rankOf, rotationFor } from './helpers/combat.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { withBuilds } from './helpers/talent-builds.ts';
import { picksOfBuild, talentSetByName, talentsByName } from './helpers/talents.ts';

/*
 * The talents' wiring: the hero's ranks and every other person's build reach their unit (and their pet and totems through it), and nobody
 * has a flat share of talents any more. The hero's ranks come from the real world's talents by name; the partners' builds and the pets'
 * effects from small fixtures laid on a copy of it.
 */

/** The passives a unit holds that are not its race's racials (Classic's: a human's Spirit and weapon skills ride the same passive list). */
const beyondRacials = (u: Unit, race: string) => {
  const racial = new Set((CONTENT.racials[race] ?? []).flatMap((r) => (r.fx ?? []).map((e) => (e as { aura?: string }).aura)));
  return (u.passives ?? []).filter((p) => !racial.has(p.aura));
};

function hero(cls: ClassId, level: number, talents: Record<number, number> = {}, content: Content = CONTENT): Game {
  const race = cls === 'Chasseur' ? 'orc' : 'humain';
  const g = new Game({ content, seed: 7, save: { ...trainedSave(content, { name: 'Testeur', race, cls }), level, equipment: dollOf(content, cls, level, 'blue'), talents } });
  g.settings.invitePolicy = 'none';
  return g;
}

describe('the helpers', () => {
  it('talentsByName names a class’s talents and refuses the rest', () => {
    expect(Object.values(talentsByName('Guerrier', { Cruelty: 5, Deflection: 3 })).sort()).toEqual([3, 5]);
    expect(() => talentsByName('Guerrier', { Nobody: 1 })).toThrow(/0 talents named "Nobody"/);
    expect(() => talentsByName('Guerrier', { Cruelty: 6 })).toThrow(/5 ranks/);
    expect(() => talentsByName('Mage', { Cruelty: 1 })).toThrow(/0 talents/);
    expect(talentSetByName('Guerrier', { Deflection: 2 }).passives).toHaveLength(1);
  });
});

describe('the hero', () => {
  const ranks = talentsByName('Guerrier', { Cruelty: 5, Deflection: 3 });

  it('holds their real talents, and nothing without a point spent', () => {
    const none = heroUnitOf(hero('Guerrier', 30));
    const u = heroUnitOf(hero('Guerrier', 30, ranks));
    // (No share of talents by level: a hero who spent nothing deals and takes what their sheet says.)
    expect(none.stats.damageDone.all ?? 0).toBe(0);
    expect(none.stats.damageTaken.all ?? 0).toBe(0);
    expect(beyondRacials(none, 'humain')).toHaveLength(0);
    expect(u.stats.damageDone.all ?? 0).toBe(0);
    expect(u.stats.crit).toBeCloseTo(none.stats.crit + 5, 5);
    expect(u.stats.parry).toBeCloseTo(none.stats.parry + 3, 5);
    expect(u.stats.hpMax).toBe(none.stats.hpMax);
  });

  it('pays a spell its modified cost, read where the fight reads it', () => {
    const mod = talentsByName('Guerrier', { 'Improved Heroic Strike': 3 });
    const hs = rankOf('Guerrier', 'Heroic Strike');
    const base = heroUnitOf(hero('Guerrier', 30));
    const u = heroUnitOf(hero('Guerrier', 30, mod));
    expect(cost(u, hs)).toBe(cost(base, hs) - 3);
  });

  it('shows the life the fight unit has, their talents in it', () => {
    const g = hero('Guerrier', 30, talentsByName('Guerrier', { Cruelty: 5 }));
    const me = g.group.find((m) => m.me)!;
    expect(lifeOf(CONTENT, g.player, me)).toBe(heroUnitOf(g).stats.hpMax);
    // (Cruelty gives no life: it is the sheet's.)
    expect(lifeOf(CONTENT, g.player, me)).toBe(heroLife(CONTENT, g.player));
  });

  it('keeps the off-spec seat’s share on the sheet, the passives on top', () => {
    const g = hero('Guerrier', 30, ranks);
    const seat: Role = g.hero.role === 'tank' ? 'dps' : 'tank';
    const off = heroUnitOf(g, undefined, seat);
    expect(off.passives?.length).toBeGreaterThan(0);
    expect(off.stats.parry).toBeGreaterThanOrEqual(3);
  });

  it('replays: the same seed and the same play give the same fingerprint', () => {
    const run = () => {
      const g = hero('Guerrier', 20, talentsByName('Guerrier', { Cruelty: 5 }));
      simulate(g, 120_000, {});
      return fingerprint(g);
    };
    expect(run()).toBe(run());
  });

  it('has their points spent by the headless pilot, and by nobody while they are away', () => {
    // The pilot stands for a player: it spends the points of the class's first build as they come.
    const played = hero('Guerrier', 30);
    simulate(played, 30_000, {});
    expect(spent(played.player.talents)).toBe(21);
    expect(freePoints(CONTENT, 30, played.player.talents)).toBe(0);
    // (Unless told not to.)
    const kept = hero('Guerrier', 30);
    simulate(kept, 30_000, { talents: false });
    expect(spent(kept.player.talents)).toBe(0);
    // The offline catch-up plays the absence without the player: the points wait for them.
    const away = hero('Guerrier', 30);
    catchUp(away, 2 * 3_600_000);
    expect(spent(away.player.talents)).toBe(0);
    expect(freePoints(CONTENT, away.player.level, away.player.talents)).toBeGreaterThanOrEqual(21);
  });
});

describe('everyone else', () => {
  const fx = withBuilds();
  const c = fx.content;
  const who = { name: 'Brann', cls: 'Guerrier' as ClassId, role: 'dps' as Role, level: 30 };
  const build = (talentSet?: null): Unit => personUnit(c, { ...who, race: 'humain', rotation: rotationFor('Guerrier', 'dps', 30, undefined, c), ...(talentSet === null ? { talentSet } : {}) }, generateGear(c, who, parK(30)));

  it('a person gets the build their name gives, and no flat share', () => {
    const bare = build(null);
    const on = build();
    expect(Object.keys(npcTalents(c, who.cls, who.role, who.name, who.level)).length).toBeGreaterThan(0);
    expect(on.stats.parry).toBeGreaterThan(bare.stats.parry);
    expect(bare.stats.damageDone.all ?? 0).toBe(0);
    expect(on.stats.damageDone.all ?? 0).toBe(0);
    expect(on.mods).toBeDefined();
    expect(bare.mods).toBeUndefined();
  });

  it('a person of a class with no build holds nothing, and has no flat share either', () => {
    const mage = { name: 'Jaina', cls: 'Mage' as ClassId, role: 'dps' as Role, level: 30 };
    const u = personUnit(c, { ...mage, race: 'humain', rotation: rotationFor('Mage', 'dps', 30, undefined, c) }, generateGear(c, mage, parK(30)));
    expect(u.stats.damageDone.all ?? 0).toBe(0);
    expect(beyondRacials(u, 'humain')).toHaveLength(0);
  });

  it('a partner of the group takes the build in the fight and their shown life agrees', () => {
    const g = hero('Guerrier', 30, {}, c);
    const m: Mate = { ...g.group[0], me: undefined, name: who.name, cls: who.cls, role: who.role, race: 'humain', level: 30 } as Mate;
    g.group.push(m);
    const { party, units } = buildParty(g, null);
    const u = party.find((x) => units.get(x.id) === m)!;
    expect(u.passives?.length).toBeGreaterThan(0);
    expect(lifeOf(c, g.player, m)).toBe(u.stats.hpMax);
    expect(mateLife(c, m, 30)).toBe(lifeOf(c, g.player, m));
  });

  /** A copy of the world where a talent of the class's first tree gives the pet 30 attack power, and the class's build is that talent (or none). */
  const petWorld = (withBuild: boolean, ...classes: ClassId[]): Content => {
    const pc = structuredClone(CONTENT);
    classes.forEach((cls, k) => {
      const id = 9800 + k;
      const name = `Test Pet ${cls}`;
      pc.talents[id] = { id, tab: pc.talentTabs.find((t) => t.cls === cls && t.order === 0)!.id, tier: 0, col: 0, name, icon: 'ability_rogue_ambush', ranks: [id], fx: [{ k: 'stat', aura: 'ap', v: [30], to: 'pet' }] };
      if (withBuild) pc.classes[cls].hero!.builds = { dps: [[`${name}:1`]] };
      else delete pc.classes[cls].hero!.builds;
    });
    return pc;
  };

  it('an enemy player’s hunter beast and warlock demon take their owner’s pet talents', () => {
    const enemies = [
      { name: 'Rexxar', race: 'orc', cls: 'Chasseur', gender: 'm', role: 'dps', level: 40 },
      { name: 'Gul', race: 'orc', cls: 'Démoniste', gender: 'm', role: 'dps', level: 40 },
    ] as PvpEnemy[];
    const units = (pc: Content): Unit[] => enemyUnits(new Game({ content: pc, seed: 3, save: { ...trainedSave(pc, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 40 } }), enemies);
    const bare = units(petWorld(false, 'Chasseur', 'Démoniste'));
    const on = units(petWorld(true, 'Chasseur', 'Démoniste'));
    expect(on).toHaveLength(4);
    for (const k of [0, 1]) expect(on[k].stats.damageDone.all ?? 0).toBe(0);
    for (const k of [2, 3]) {
      expect(on[k].kind).toBe('pet');
      expect(on[k].stats.ap).toBeCloseTo(bare[k].stats.ap + 30, 5);
      expect(bare[k].petTalents).toBeUndefined();
    }
  });

  it('the hero’s own beast takes theirs', () => {
    const pc = petWorld(true, 'Chasseur');
    const owner = heroUnitOf(hero('Chasseur', 30, { 9800: 1 }, pc));
    expect(owner.petTalents).toBeDefined();
    const beast = beastId(pc, 'orc')!;
    const plain = petUnit(pc, heroUnitOf(hero('Chasseur', 30, {}, pc)), beast, 30);
    expect(petUnit(pc, owner, beast, 30).stats.ap).toBeCloseTo(plain.stats.ap + 30, 5);
  });

  it('a hero unit built with no talent set (heroUnit) is the bare sheet: the engine’s formula tests', () => {
    const g = hero('Guerrier', 30);
    const u = heroUnit(CONTENT, g.player, { role: 'dps' }, [], {});
    expect(u.stats.damageDone.all ?? 0).toBe(0);
    expect(u.mods).toBeUndefined();
  });
});

describe('out of a fight', () => {
  const summoner = { 'Demonic Embrace': 5, 'Improved Imp': 3, 'Improved Healthstone': 2, 'Fel Intellect': 5, 'Fel Domination': 1, 'Master Summoner': 2 };

  it('a talent shortens and cheapens the casts the hero makes on the road: Master Summoner’s demon', () => {
    const ranks = talentsByName('Démoniste', summoner);
    const plain = hero('Démoniste', 40);
    const g = hero('Démoniste', 40, ranks);
    expect(g.player.talents).toEqual(ranks);
    const spell = knownSpell(g, 'Summon Voidwalker')!;
    expect(spell.castMs).toBe(10_000);
    queuePostureCast(plain, 'Summon Voidwalker', 'pick');
    queuePostureCast(g, 'Summon Voidwalker', 'pick');
    expect(plain.zone.cast!.ms).toBe(10_000);
    expect(g.zone.cast!.ms).toBe(6_000);
    expect(castCostPct(plain, spell)).toBeGreaterThan(0);
    expect(castCostPct(g, spell)).toBeCloseTo(castCostPct(plain, spell) * 0.6, 5);
  });

  it('Improved Life Tap gives more mana for the same life when the tap is made between two fights', () => {
    const tap = (talents: Record<number, number>): number => {
      const g = hero('Démoniste', 40, talents);
      const me = g.group[0];
      me.hp = 100;
      me.mana = 10;
      UTILITIES.lifeTap.apply(g, knownSpell(g, 'Life Tap')!);
      return me.mana - 10;
    };
    const base = tap({});
    expect(base).toBeGreaterThan(0);
    // (Five points in the tree's first tier open it.)
    expect(tap(talentsByName('Démoniste', { 'Improved Corruption': 5, 'Improved Life Tap': 2 }))).toBeCloseTo(base * 1.2, 5);
  });
});

describe('the player frame’s life (issue #131)', () => {
  it('in a form, the shown life is the fight unit’s: a talent that raises the bear’s stamina is in the frame’s points', () => {
    // (The tank build: legal at 60, Heart of the Wild in it.)
    const picks = CONTENT.classes.Druide.hero!.builds!.tank![0];
    const named = Object.fromEntries(picksOfBuild(picks).map((p) => [p.split(':')[0], Number(p.split(':')[1])]));
    expect(named['Heart of the Wild']).toBeGreaterThan(0);
    const g = hero('Druide', 60, talentsByName('Druide', named));
    const me = g.group[0];
    const unit = heroUnitOf(g);
    applyForm(unit, 'bear', passivesFor(CONTENT, 'bear', 60));
    const out = lifeOf(CONTENT, g.player, me);
    const bear = lifeOf(CONTENT, g.player, me, 'bear');
    expect(bear).toBeGreaterThan(out);
    expect(bear).toBe(unit.stats.hpMax);
    // (The sheet out of any form keeps its life, a pet's life does not read the hero's form.)
    expect(heroShown(CONTENT, g.player).stats.hpMax).toBe(out);
    expect(lifeOf(CONTENT, g.player, { ...me, me: undefined, pet: true } as Mate, 'bear')).toBe(Math.round(out * CONFIG.pet.life));
    // No fight, no form: the frame reads the sheet's.
    expect(fightForm(g)).toBe('none');
  });
});
