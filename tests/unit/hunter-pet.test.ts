import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { creatureOf as defOf } from '../../src/content/index.ts';
import { petUnit } from '../../src/sim/combat/stats.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { Game } from '../../src/sim/game.ts';
import { familyOf, heroBeast, raceBeast, strangerBeast, zoneTameables } from '../../src/sim/hunter-pet.ts';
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
