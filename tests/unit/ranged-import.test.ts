import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import type { CreatureDef } from '../../src/content/types.ts';

/*
 * The importer's ranged and flee fields on the real world (CMaNGOS EventAI action 57 and 25, the main spells): a creature stands
 * back only with a main spell among its casts, and a few well-known casters read as the dump and the core say.
 */

const named = (name: string): CreatureDef[] => Object.values(CONTENT.creatures).filter((c) => c.name === name);
const one = (entry: number): CreatureDef => CONTENT.creatures[`npc:${entry}`];
const nameOf = (id: number): string => CONTENT.spells[id]?.name ?? '';

describe('ranged creatures of the imported world', () => {
  const ranged = Object.values(CONTENT.creatures).filter((c) => c.ranged);

  it('are the dump’s 542 casters and shooters (the monsters of the zones and instances and the quest creatures), each main spell one of its casts and its mode in range', () => {
    expect(ranged.length).toBe(542); // 541 before Alterac Valley (#236: Captain Balinda Stonehearth); 537 before the re-import of 2026-12-02 (four casters join: the Death's Head Priest (Razorfen Kraul), Dark Iron Ambassador (Gnomeregan) and Mad Servant (Zul'Gurub), real patrols of issue #37, and the Razorfen Beastmaster, a pack's), 536 before the bosses' linked adds (a caster joins the world with the bosses' linked adds, the Obsidian Eradicator leaves with Skeram's), 529 before the routes’ packs at their entry radius (2026-11-24), 521 before the authored instance routes (issue #231: their steps pull casters the automatic packs left out, the trash no step reaches left the world), 522 before issue #168 (Ulathek, a quest creature of two quests whose loot cannot drop), 533 before issue #81: 11 strays left the zones (Scarlet Scout, Magician, Augur, Disciple, Ratchet and Booty Bay Bruisers, Strashaz Sorceress and Siren, Addled Leper, Condemned Cleric, Coldmine Explorer)
    for (const c of ranged) {
      const r = c.ranged!;
      expect(c.casts?.length, c.id).toBeGreaterThan(0);
      expect(r.main.length, c.id).toBeGreaterThan(0);
      for (const id of r.main) expect(c.casts!.some((x) => x.spell === id), `${c.id} ${c.name}: main ${id}`).toBe(true);
      expect(r.chase, c.id).toBeGreaterThan(0);
      if (r.meleeBelow !== undefined) expect(r.meleeBelow).toBeGreaterThan(0);
    }
    expect(ranged.filter((c) => c.ranged!.noMelee).length).toBe(1);
  });

  it('flee at the dump’s life: 15 % for most, and never above 30 %', () => {
    const fleeing = Object.values(CONTENT.creatures).filter((c) => c.flee !== undefined);
    expect(fleeing.length).toBeGreaterThan(780);
    expect(fleeing.filter((c) => c.flee === 15).length).toBeGreaterThan(700);
    expect(Math.max(...fleeing.map((c) => c.flee!))).toBeLessThanOrEqual(30);
  });

  it('the Defias Pillager casts a Fireball picked 75 % in ranged mode and 25 % in melee mode, and flees at 15 %', () => {
    const c = one(589);
    expect(c.name).toBe('Defias Pillager');
    expect(c.ranged).toEqual({ main: [19816], chase: 35 });
    // (Its Frost Armor is an EventAI event 27, an aura missing on itself.)
    expect(c.casts).toEqual([expect.objectContaining({ spell: 19816, target: 'victim', chance: [75, 25] }), expect.objectContaining({ spell: 12544, target: 'self', ifMissing: true })]);
    expect(c.flee).toBe(15);
  });

  it('the Scarlet Sorcerer casts its Frostbolt faster at range than in melee', () => {
    const c = one(4294);
    expect(c.ranged!.main).toEqual([9672]);
    const bolts = c.casts!.filter((x) => x.spell === 9672);
    expect(bolts.map((x) => [x.mode, x.repeat])).toEqual([['ranged', [3600, 4800]], ['melee', [5000, 10000]]]);
  });

  it('the Kobold Geomancer plays its EventAI Fireball (20793), not its bar’s spell (133: the core never reads the bar)', () => {
    const c = one(476);
    expect('spells' in c).toBe(false);
    expect(c.casts!.map((x) => x.spell)).toEqual([12544, 20793]);
    expect(c.ranged!.main).toEqual([20793]);
  });

  it('the Argus Shadow Mage goes back to melee for good under 30 % life', () => {
    const mage = named('Argus Shadow Mage');
    expect(mage.length).toBeGreaterThan(0);
    expect(mage[0].ranged!.meleeBelow).toBe(30);
  });

  it('a shooter’s Shoot is cast only at range', () => {
    const shooter = ranged.find((c) => c.casts!.some((x) => x.mode === 'ranged' && /^(Shoot|Throw)$/.test(nameOf(x.spell))));
    expect(shooter).toBeDefined();
    const shoot = shooter!.casts!.find((x) => x.mode === 'ranged' && /^(Shoot|Throw)$/.test(nameOf(x.spell)))!;
    expect(shooter!.ranged!.main).toContain(shoot.spell);
    expect(shooter!.casts!.some((x) => x.spell === shoot.spell && x.mode === 'melee')).toBe(false);
  });

  it('every near cast has no ranged mode, and every chance is a [ranged, melee] pair of percents', () => {
    for (const c of Object.values(CONTENT.creatures)) {
      for (const x of c.casts ?? []) {
        if (x.near) expect(x.mode, `${c.id} ${c.name}`).not.toBe('ranged');
        if (x.chance) {
          expect(x.chance[0]).toBeGreaterThan(0);
          expect(x.chance[1]).toBe(Math.max(x.chance[0] - 50, 0));
        }
      }
    }
  });
});
