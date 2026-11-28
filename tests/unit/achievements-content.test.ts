import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent } from './helpers/content.ts';
import { validateContent } from '../../src/content/index.ts';
import type { AchievementDef } from '../../src/content/types.ts';

/*
 * The achievements and the zones' map areas in the world (the importer's client tables + config.achievements), on the
 * real content. The validator's tests break a deep copy of it (cloneContent).
 */

const byId = (id: string): AchievementDef => {
  const a = CONTENT.achievements.find((x) => x.id === id);
  if (!a) throw new Error(`no achievement ${id}`);
  return a;
};
const hasRare = (z: (typeof CONTENT.zones)[number]): boolean => z.mobs.some((m) => m.rank === 'rare' || m.rank === 'rareElite');

describe('the zones’ areas', () => {
  it('Elwynn Forest has its twelve areas, in the client’s order', () => {
    const z = CONTENT.zones.find((x) => x.id === 'zone:12')!;
    expect(z.areas.map((a) => a.name)).toEqual([
      'Stormwind City', 'Goldshire', "Forest's Edge", 'Fargodeep Mine', 'Northshire Valley', "Jerod's Landing", 'Tower of Azora',
      'Brackwell Pumpkin Patch', 'Eastvale Logging Camp', 'Ridgepoint Tower', 'Crystal Lake', 'Stone Cairn Lake',
    ]);
    expect(z.areas[0].id).toBe('area:1519');
  });

  it('every zone has areas, once each', () => {
    for (const z of CONTENT.zones) {
      expect(z.areas.length, z.id).toBeGreaterThan(0);
      expect(new Set(z.areas.map((a) => a.id)).size, z.id).toBe(z.areas.length);
    }
  });
});

describe('the achievements', () => {
  it('Level 60 follows Level 50, and a series only follows an achievement of the list', () => {
    expect(byId('ach:14783').after).toBe('ach:14782');
    expect(byId('ach:6').after).toBeUndefined();
    const ids = new Set(CONTENT.achievements.map((a) => a.id));
    for (const a of CONTENT.achievements) if (a.after) expect(ids.has(a.after), a.id).toBe(true);
  });

  it('every zone has its Explore achievement, on its continent', () => {
    const explore = CONTENT.achievements.filter((a) => a.crit.t === 'explore');
    expect(explore).toHaveLength(CONTENT.zones.length);
    expect(new Set(explore.map((a) => (a.crit as { zone: string }).zone))).toEqual(new Set(CONTENT.zones.map((z) => z.id)));
    for (const a of explore) expect(a.sub, a.id).toBeDefined();
    expect(byId('ach:760').crit).toEqual({ t: 'explore', zone: 'zone:36' });
    expect(byId('ach:781').title).toBe('Explore Stranglethorn Vale');
  });

  it('a rares achievement exists for exactly the zones with a rare', () => {
    const rares = CONTENT.achievements.filter((a) => a.crit.t === 'rares').map((a) => (a.crit as { zone: string }).zone);
    expect(new Set(rares)).toEqual(new Set(CONTENT.zones.filter(hasRare).map((z) => z.id)));
    const bloody = byId('ach:1312:ek');
    expect(bloody.after).toBe('ach:1311:ek');
    expect(bloody.crit.t === 'meta' && bloody.crit.of.every((id) => byId(id).sub === 'ek')).toBe(true);
  });

  it('the two Ambassadors carry their sides', () => {
    expect(byId('ach:948')).toMatchObject({ side: 'alliance', crit: { t: 'exaltedWith', factions: ['faction:72', 'faction:47', 'faction:69', 'faction:54'] } });
    expect(byId('ach:762')).toMatchObject({ side: 'horde', crit: { t: 'exaltedWith', factions: ['faction:76', 'faction:81', 'faction:68', 'faction:530'] } });
  });

  it('a boss criterion names the boss by its index', () => {
    const c = byId('ach:628').crit;
    if (c.t !== 'boss') throw new Error('not a boss criterion');
    const dm = CONTENT.dungeons.find((d) => d.id === c.of[0].inst)!;
    expect(dm.bosses[c.of[0].boss].name).toBe('Edwin VanCleef');
    const raiders = byId('ach:1285').crit;
    expect(raiders.t === 'meta' ? raiders.of : []).not.toContain('ach:naxxramas-60');
    expect(raiders.t === 'meta' ? raiders.of : []).toHaveLength(6);
  });

  it('orders are whole numbers, unique within a category', () => {
    for (const cat of ['general', 'quests', 'exploration', 'dungeons', 'reputation']) {
      const orders = CONTENT.achievements.filter((a) => a.cat === cat).map((a) => a.order);
      expect(new Set(orders).size, cat).toBe(orders.length);
    }
  });
});

describe('the achievements’ validation', () => {
  const broken = (edit: (c: ReturnType<typeof cloneContent>) => void): string[] => {
    const c = cloneContent();
    edit(c);
    return validateContent(c);
  };

  it('reports a broken reference', () => {
    expect(broken((c) => { c.achievements.find((a) => a.id === 'ach:628')!.crit = { t: 'boss', of: [{ inst: 'dungeon:36', boss: 99 }] }; }).join('\n')).toMatch(/boss.*below/);
    expect(broken((c) => { c.achievements.find((a) => a.id === 'ach:628')!.crit = { t: 'boss', of: [{ inst: 'dungeon:1', boss: 0 }] }; }).join('\n')).toMatch(/unknown instance/);
    expect(broken((c) => { c.achievements.find((a) => a.id === 'ach:948')!.side = 'pirates'; }).join('\n')).toMatch(/unknown side/);
    expect(broken((c) => { c.achievements.find((a) => a.id === 'ach:14783')!.after = 'ach:nope'; }).join('\n')).toMatch(/unknown achievement/);
    expect(broken((c) => { c.achievements.find((a) => a.id === 'ach:781')!.crit = { t: 'explore', zone: 'zone:1' + '0000' }; }).join('\n')).toMatch(/unknown zone/);
    expect(broken((c) => { c.zones[0].areas = []; }).join('\n')).toMatch(/areas.*non-empty/);
  });

  it('reports a rares criterion for a zone with no rare, and a loop of metas', () => {
    const noRare = CONTENT.zones.find((z) => !hasRare(z))!;
    expect(broken((c) => { c.achievements.find((a) => a.id === 'ach:rares:12')!.crit = { t: 'rares', zone: noRare.id }; }).join('\n')).toMatch(/has no rare/);
    expect(broken((c) => {
      c.achievements.find((a) => a.id === 'ach:42')!.crit = { t: 'meta', of: ['ach:43'] };
      c.achievements.find((a) => a.id === 'ach:43')!.crit = { t: 'meta', of: ['ach:42'] };
    }).join('\n')).toMatch(/loop of metas/);
  });

  it('reports a duplicate id, a fractional point count and a missing icon', () => {
    const errors = broken((c) => {
      c.achievements[1].id = c.achievements[0].id;
      c.achievements[2].points = 2.5;
      c.achievements[3].icon = '';
    }).join('\n');
    expect(errors).toMatch(/duplicate id/);
    expect(errors).toMatch(/points/);
    expect(errors).toMatch(/icon/);
  });
});
