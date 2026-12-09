import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { creatureOf as defOf } from '../../src/content/index.ts';
import { petUnit } from '../../src/sim/combat/stats.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { Game } from '../../src/sim/game.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { replay, simulate } from '../../src/sim/headless.ts';
import { OFFLINE_PILOT, catchUp } from '../../src/sim/offline.ts';
import { gainXP } from '../../src/sim/player.ts';
import { xpToLevel } from '../../src/sim/scale.ts';
import { TAME_SPELL, stableBlock, petGainXP, familyOf, heroBeast, newFamilyHere, raceBeast, strangerBeast, tameBlock, zoneTameables } from '../../src/sim/hunter-pet.ts';
import { newMember } from '../../src/sim/members.ts';
import { creatureOf, petOf, petsOf } from '../../src/sim/pet.ts';
import { toSave } from '../../src/save/migrate.ts';
import type { Mate } from '../../src/sim/types.ts';

/* The hunter's pet, built from the world's `hunterPets` (issue #225, stage 1: the data path). */

function hunter(level = 12, race = 'nain', over: Record<string, unknown> = {}): Game {
  const g = new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls: 'Chasseur' }), level, equipment: dollOf(CONTENT, 'Chasseur', level, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  return g;
}

const partner = (g: Game, name: string): Mate => {
  const m: Mate = { ...newMember(g, g.rng.zone, 'dps', true), name, cls: 'Chasseur', race: 'nain', gender: 'f', temp: true, questsLeft: 9, traits: [], level: 15 };
  g.group.push(m);
  return m;
};

const catId = (): string => Object.values(CONTENT.creatures).find((c) => c.tame && familyOf(CONTENT, c.id)?.name === 'Cat' && !!CONTENT.petStats[c.id])!.id;

describe('the builder', () => {
  it('gives an old save the race beast at the hero’s level, in the same family as before', () => {
    const g = hunter(14);
    expect(g.player.hunterPet).toBeNull();
    const b = heroBeast(g)!;
    expect(b).toEqual({ creature: raceBeast(CONTENT, 'nain'), level: 14 });
    const c = creatureOf(g, petOf(g)!)!;
    expect(c.name).toBe('Ice Claw Bear');
    expect(c.family).toBe('Ours');
    expect(familyOf(CONTENT, b.creature)!.fr).toBe('Ours');
  });

  it('keeps the tamed beast at its own level, never above the hero’s', () => {
    const id = catId();
    const g = hunter(14, 'nain', { hunterPet: { creature: id, level: 11, xp: 0.5 } });
    expect(heroBeast(g)).toEqual({ creature: id, level: 11 });
    expect(petOf(g)!.beast).toBe(id);
    expect(creatureOf(g, petOf(g)!)!.family).toBe('Félin');
    expect(toSave(g.player).hunterPet).toEqual({ creature: id, level: 11, xp: 0.5 });
  });

  it('the family’s modifiers move the pet unit’s life, armor and damage', () => {
    const id = catId();
    const fam = familyOf(CONTENT, id)!;
    const owner = heroUnitOf(hunter(20));
    const plain = structuredClone(CONTENT);
    delete plain.hunterPets;
    const withFam = petUnit(CONTENT, owner, id, 20);
    const without = petUnit(plain, owner, id, 20);
    // (Without `hunterPets` the creature keeps today's path: its own petStats rows, so the comparison is the modifier on the same row of the one growth.)
    const row = CONTENT.hunterPets!.stats[19];
    expect(withFam.stats.hpMax).toBeCloseTo(row.hp * (1 + fam.hpPct / 100), 5);
    expect(withFam.stats.armor).toBeCloseTo(row.armor * (1 + fam.armorPct / 100), 5);
    const f = 20 / defOf(CONTENT, id).level[1];
    expect(withFam.stats.mainHand!.max).toBe(Math.round(defOf(CONTENT, id).dmg[1] * f * (1 + fam.dmgPct / 100)));
    expect(without.stats.hpMax).not.toBe(withFam.stats.hpMax);
    expect(fam.dmgPct).not.toBe(0);
  });

  it('a partner’s beast is the same after a reload, in the same zone', () => {
    const zone = CONTENT.zones.find((z) => zoneTameables(CONTENT, z.id, 15).length > 1)!;
    const make = (): string => {
      const g = hunter(15, 'nain', { zone: zone.id });
      partner(g, 'Aline');
      return petsOf(g).find((p) => p.owner === 'Aline')!.beast!;
    };
    const first = make();
    expect(zoneTameables(CONTENT, zone.id, 15).map((c) => c.id)).toContain(first);
    const g = hunter(15, 'nain', { zone: zone.id });
    const again = new Game({ content: CONTENT, seed: 99, save: toSave(g.player) });
    partner(again, 'Aline');
    expect(petsOf(again).find((p) => p.owner === 'Aline')!.beast).toBe(first);
    expect(strangerBeast(CONTENT, 'Aline', 'nain', zone.id, 15)!.creature).toBe(first);
  });

  it('falls back to the race beast where the zone offers none', () => {
    expect(strangerBeast(CONTENT, 'Aline', 'nain', 'no-such-zone', 15)).toEqual({ creature: raceBeast(CONTENT, 'nain'), level: 15 });
  });

  it('never lists a rare, and every creature it can offer has its sheet', () => {
    const shown = new Set<number>();
    for (const z of CONTENT.zones) {
      for (const c of zoneTameables(CONTENT, z.id, 60)) {
        expect(c.rank === 'rare' || c.rank === 'rareElite').toBe(false);
        for (const m of z.mobs.filter((x) => x.id.replace(/@.*$/, '') === c.id)) expect(m.rank === 'rare' || m.rank === 'rareElite').toBe(false);
        shown.add(c.display);
      }
    }
    expect(shown.size).toBeGreaterThan(10);
    const missing = [...shown].filter((d) => !existsSync(new URL(`../../src/assets/sheets/monsters/${d}.png`, import.meta.url)));
    expect(missing).toEqual([]);
  });
});

describe('the tame command', () => {
  const zoneWith = (level: number) => CONTENT.zones.find((z) => zoneTameables(CONTENT, z.id, level).length > 0 && z.mobs.some((m) => m.level[0] <= level))!;
  const tameHunter = (level = 12): { g: Game; id: string } => {
    const zone = zoneWith(level);
    const g = hunter(level, 'nain', { zone: zone.id });
    const id = zoneTameables(CONTENT, zone.id, level)[0].id;
    // (The first ticks walk the hero out: tame between two fights.)
    for (let i = 0; i < 3000 && g.zone.phase !== 'wait'; i++) g.step(CONFIG.tickMs);
    return { g, id };
  };
  const said = (g: Game, text: string): boolean => g.takeEvents().some((e) => e.type === 'chat' && JSON.stringify(e).includes(text));

  it('runs the channel, then the beast fights at full life and the zone goes on', () => {
    const { g, id } = tameHunter();
    expect(tameBlock(g, id)).toBeNull();
    g.dispatch({ type: 'tame', creature: id });
    expect(g.zone.cast?.why).toBe('tame');
    for (let i = 0; i < 40 && g.zone.phase !== 'cast'; i++) g.step(CONFIG.tickMs);
    expect(g.zone.phase).toBe('cast');
    g.advance(CONFIG.pet.tame.ms / 2);
    expect(g.player.hunterPet).toBeNull();
    g.advance(CONFIG.pet.tame.ms);
    expect(g.player.hunterPet).toMatchObject({ creature: id, xp: 0 });
    expect(g.player.hunterPet!.level).toBeLessThanOrEqual(12);
    expect(said(g, 'Vous apprivoisez')).toBe(true);
    const pet = petOf(g)!;
    expect(pet.beast).toBe(id);
    expect(pet.hp).toBe(100);
    expect(g.zone.phase).not.toBe('cast');
    expect(g.zone.cast).toBeNull();
    // The next step begins: the walk goes on to a fight.
    const seen = new Set<string>();
    for (let i = 0; i < 6000; i++) {
      g.step(CONFIG.tickMs);
      seen.add(g.zone.phase);
    }
    expect(seen.has('come') || seen.has('fight')).toBe(true);
  });

  it('is refused in a fight, below level 10, for a creature out of reach, and for a non-hunter', () => {
    const { g, id } = tameHunter();
    g.zone.phase = 'fight';
    expect(tameBlock(g, id)).toMatch(/combat/);
    g.dispatch({ type: 'tame', creature: id });
    expect(g.zone.cast).toBeNull();
    g.zone.phase = 'wait';
    const far = Object.values(CONTENT.creatures).find((c) => c.tame && !zoneTameables(CONTENT, g.player.zone, 12).some((t) => t.id === c.id))!;
    expect(tameBlock(g, far.id)).toMatch(/pas apprivoisable/);
    // A creature the zone lists, but only above the hero's level.
    const zid = CONTENT.zones.find((z) => zoneTameables(CONTENT, z.id, 12).length > 0 && zoneTameables(CONTENT, z.id, 60).length > zoneTameables(CONTENT, z.id, 12).length)!.id;
    const hi = hunter(12, 'nain', { zone: zid });
    for (let i = 0; i < 3000 && hi.zone.phase !== 'wait'; i++) hi.step(CONFIG.tickMs);
    const low = new Set(zoneTameables(CONTENT, zid, 12).map((t) => t.id));
    const above = zoneTameables(CONTENT, zid, 60).find((t) => !low.has(t.id))!;
    expect(tameBlock(hi, above.id)).toMatch(/pas apprivoisable/);
    expect(tameBlock(hi, [...low][0])).toBeNull();
    g.player.level = 9;
    expect(tameBlock(g, id)).toMatch(/niveau 10/);
    g.player.level = 12;
    g.player.cls = 'Guerrier';
    expect(tameBlock(g, id)).toMatch(/chasseur/);
  });

  it('replays to the same pet', () => {
    const { g, id } = tameHunter();
    const init = { content: CONTENT, seed: 5, save: toSave(g.player) };
    const base = new Game(init);
    const journal = [{ tick: g.tick, cmd: { type: 'tame', creature: id } as const }];
    const a = replay(init, journal, 3000 + CONFIG.pet.tame.ms / CONFIG.tickMs);
    const b = replay(init, journal, 3000 + CONFIG.pet.tame.ms / CONFIG.tickMs);
    expect(base.player.hunterPet).toBeNull();
    expect(a.player.hunterPet).toMatchObject({ creature: id });
    expect(a.player.hunterPet).toEqual(b.player.hunterPet);
  });

  it('is a channel of the length Classic gives Tame Beast, whose spell the world does not carry', () => {
    expect(CONFIG.pet.tame.ms).toBe(20_000);
    const row = CONTENT.spells[TAME_SPELL];
    if (row) expect(CONFIG.pet.tame.ms).toBe(row.castMs);
  });
});

describe('the new-family marker', () => {
  it('shows when the zone offers a family other than the active pet’s, and only to a hunter of level 10', () => {
    const g = hunter(12, 'orc', { zone: 'zone:14' });
    expect(newFamilyHere(g)).toBe(true);
    expect(newFamilyHere(hunter(9, 'orc', { zone: 'zone:14' }))).toBe(false);
    // Silverpine offers two families: taming one of them leaves the other, taming the race beast's own family leaves them both.
    const list = zoneTameables(CONTENT, 'zone:130', 12);
    const [a, b] = [list[0], list.find((c) => c.tame!.family !== list[0].tame!.family)!];
    expect(newFamilyHere(hunter(12, 'orc', { zone: 'zone:130', hunterPet: { creature: a.id, level: 10, xp: 0 } }))).toBe(true);
    expect(b).toBeTruthy();
    // A family kept in the stable is not new either: stabling a, with b active, leaves only a family neither holds.
    const stabled = hunter(12, 'orc', { zone: 'zone:130', hunterPet: { creature: b.id, level: 10, xp: 0 } });
    stabled.player.stable = { slots: 1, pets: [{ creature: a.id, level: 10, xp: 0 }] };
    expect(newFamilyHere(stabled)).toBe(list.some((c) => ![a, b].some((k) => k.tame!.family === c.tame!.family)));
    stabled.player.stable.pets = [];
    expect(newFamilyHere(stabled)).toBe(list.some((c) => c.tame!.family !== b.tame!.family));
    // No family is new once every one on offer is the active one.
    const only = list.filter((c) => c.tame!.family === a.tame!.family);
    expect(only.length).toBeGreaterThan(0);
    // A zone with one family on offer, which is the active pet's: nothing is new.
    const zone = CONTENT.zones.find((z) => new Set(zoneTameables(CONTENT, z.id, 60).map((c) => c.tame!.family)).size === 1)!;
    expect(zone).toBeTruthy();
    const mono = zoneTameables(CONTENT, zone.id, 60)[0];
    const lvl = Math.max(10, Math.max(...zone.mobs.map((m) => m.level[0])));
    expect(newFamilyHere(hunter(lvl, 'orc', { zone: zone.id, hunterPet: { creature: mono.id, level: 10, xp: 0 } }))).toBe(false);
    expect(newFamilyHere(hunter(lvl, 'orc', { zone: zone.id, hunterPet: { creature: catId(), level: 10, xp: 0 } }))).toBe(familyOf(CONTENT, catId())!.name !== familyOf(CONTENT, mono.id)!.name);
  });
});

describe('the pet’s XP', () => {
  const zone = CONTENT.zones.find((z) => z.id === 'zone:12') ?? CONTENT.zones.find((z) => zoneTameables(CONTENT, z.id, 20).length > 0)!;
  const zoneLevel = Math.round((Math.min(...zone.mobs.map((m) => m.level[0])) + Math.max(...zone.mobs.map((m) => m.level[1]))) / 2);
  // A hero at `level` (the zone's own when 0: a grey zone gives no XP) with a tamed pet at `petLevel`.
  const tamed = (level: number, petLevel: number): Game => {
    const lvl = level || Math.max(12, zoneLevel);
    return hunter(lvl, 'nain', { zone: zone.id, hunterPet: { creature: zoneTameables(CONTENT, zone.id, 60)[0].id, level: petLevel || lvl - 6, xp: 0 } });
  };

  it('a kill gives the pet the kill’s XP, and a level costs 5 % of the genre’s', () => {
    const g = tamed(30, 12);
    const need = CONFIG.pet.xpFactor * xpToLevel(12);
    expect(CONFIG.pet.xpFactor).toBe(0.05);
    petGainXP(g, need / 2);
    expect(g.player.hunterPet!.level).toBe(12);
    expect(g.player.hunterPet!.xp).toBeCloseTo(0.5, 5);
    petGainXP(g, need / 2 + 1);
    expect(g.player.hunterPet!.level).toBe(13);
    expect(g.takeEvents().filter((e) => e.type === 'petLevel')).toEqual([{ type: 'petLevel', level: 13 }]);
  });

  it('a real kill feeds it, a quest’s XP does not', () => {
    const g = tamed(0, 0);
    const start = g.player.hunterPet!.level;
    simulate(g, 600_000, OFFLINE_PILOT);
    expect(g.player.hunterPet!.xp > 0 || g.player.hunterPet!.level > start).toBe(true);
    const h = tamed(30, 12);
    gainXP(h, 100_000);
    expect(h.player.hunterPet).toMatchObject({ level: 12, xp: 0 });
  });

  it('stops at the hero’s level, keeping nothing', () => {
    const g = tamed(14, 12);
    petGainXP(g, 1e9);
    expect(g.player.hunterPet).toMatchObject({ level: 14, xp: 0 });
  });

  it('the race beast has none', () => {
    const g = hunter(20);
    petGainXP(g, 1e6);
    expect(g.player.hunterPet).toBeNull();
  });

  it('a catch-up raises the pet as far as the same time played live, within a level', () => {
    const hours = 2 * 3_600_000;
    const live = tamed(0, 0);
    simulate(live, hours, OFFLINE_PILOT);
    const away = tamed(0, 0);
    const r = catchUp(away, hours);
    expect(r).not.toBeNull();
    const a = live.player.hunterPet!.level;
    const b = away.player.hunterPet!.level;
    const start = Math.max(12, zoneLevel) - 6;
    expect(b).toBeGreaterThan(start);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
    expect(r!.pet).toEqual({ from: start, to: b });
  });
});

describe('the stable', () => {
  const town = (g: Game): Game => {
    g.zone.shop = { t: 0 };
    return g;
  };

  it('sells the slots 5 s then 5 g, and refuses a third', () => {
    expect(CONFIG.pet.stable.prices).toEqual([500, 50_000]);
    const g = town(hunter(12, 'nain', { gold: 60_000 }));
    expect(g.dispatch({ type: 'buyStableSlot' })).toBe(true);
    expect(g.player.gold).toBe(59_500);
    expect(g.dispatch({ type: 'buyStableSlot' })).toBe(true);
    expect(g.player.gold).toBe(9_500);
    expect(g.player.stable.slots).toBe(2);
    expect(g.dispatch({ type: 'buyStableSlot' })).toBe(false);
    expect(g.player.gold).toBe(9_500);
  });

  it('refuses a slot the gold does not cover, and outside the Town', () => {
    const poor = town(hunter(12, 'nain', { gold: 100 }));
    expect(poor.dispatch({ type: 'buyStableSlot' })).toBe(false);
    expect(poor.player.stable.slots).toBe(0);
    const away = hunter(12, 'nain', { gold: 60_000 });
    expect(away.dispatch({ type: 'buyStableSlot' })).toBe(false);
    expect(stableBlock(away, 0)).toMatch(/ville/);
  });

  it('a swap keeps each pet’s level and XP, an empty slot takes the active pet, and the pet is rebuilt at full life', () => {
    const id = catId();
    const other = Object.values(CONTENT.creatures).find((c) => c.tame && c.id !== id)!.id;
    const g = town(hunter(20, 'nain', { gold: 1000, hunterPet: { creature: id, level: 15, xp: 0.4 } }));
    expect(stableBlock(g, 0)).toMatch(/pas acheté/);
    g.dispatch({ type: 'buyStableSlot' });
    expect(g.dispatch({ type: 'stablePet', slot: 0 })).toBe(true);
    expect(g.player.hunterPet).toBeNull();
    expect(heroBeast(g)!.creature).toBe(raceBeast(CONTENT, 'nain'));
    expect(g.player.stable.pets).toEqual([{ creature: id, level: 15, xp: 0.4 }]);
    // Nothing active and an empty slot: nothing to put away.
    g.player.gold = 60_000;
    g.dispatch({ type: 'buyStableSlot' });
    expect(stableBlock(g, 1)).toMatch(/pas de familier/);
    g.player.hunterPet = { creature: other, level: 9, xp: 0.1 };
    expect(g.dispatch({ type: 'stablePet', slot: 0 })).toBe(true);
    expect(g.player.hunterPet).toEqual({ creature: id, level: 15, xp: 0.4 });
    expect(g.player.stable.pets).toEqual([{ creature: other, level: 9, xp: 0.1 }]);
    expect(petOf(g)!.beast).toBe(id);
  });

  it('refuses a swap outside the Town and in a fight', () => {
    const g = hunter(20, 'nain', { gold: 1000, stable: { slots: 1, pets: [] }, hunterPet: { creature: catId(), level: 15, xp: 0 } });
    expect(g.dispatch({ type: 'stablePet', slot: 0 })).toBe(false);
    expect(g.player.hunterPet).not.toBeNull();
    g.zone.shop = { t: 0 };
    g.zone.phase = 'fight';
    expect(g.dispatch({ type: 'stablePet', slot: 0 })).toBe(false);
  });

  it('a save round-trip keeps the stable', () => {
    const id = catId();
    const g = hunter(20, 'nain', { stable: { slots: 2, pets: [{ creature: id, level: 7, xp: 0.2 }] } });
    expect(toSave(g.player).stable).toEqual({ slots: 2, pets: [{ creature: id, level: 7, xp: 0.2 }] });
  });
});
