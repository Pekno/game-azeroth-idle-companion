import { describe, expect, it } from 'vitest';
import { BASE, CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { nodeDisplays } from '../../../src/content/displays.ts';
import { type Loose, loose, zoneIndex } from './shared.ts';

describe('the content', () => {
  it('gives the world its three gathering professions, its zones their nodes and its beasts their skinning, which the validation insists on', () => {
    expect(CONTENT.professions.map((p) => p.id)).toEqual(['mining', 'herbalism', 'skinning']);
    for (const p of CONTENT.professions) {
      expect(p.ranks, p.id).toHaveLength(4);
      expect(p.ranks.map((r) => r.reqSkill), p.id).toEqual([...p.ranks.map((r) => r.reqSkill)].sort((a, b) => a - b));
      // The gathering spells are the world's, with no effect, under the profession's name.
      for (const id of p.castSpells) expect(CONTENT.spells[id], `${p.id} ${id}`).toMatchObject({ line: p.name, effects: [] });
      expect(CONTENT.professionNames[p.id].name).toBeTruthy();
    }
    expect(BASE.professionRanks).toEqual(['Apprenti', 'Compagnon', 'Expert', 'Artisan']);
    expect(nodeDisplays(CONTENT).length).toBeGreaterThan(30);
    const elwynn = CONTENT.zones.find((z) => z.id === 'zone:12')!;
    expect(elwynn.nodes.find((n) => n.name === 'Copper Vein')).toMatchObject({ prof: 'mining', display: 310, skill: 0, uses: [2, 4] });
    expect(CONTENT.zones.flatMap((z) => z.mobs).some((m) => m.skin)).toBe(true);
    // Broken, all at once on one copy (a clone of the whole content is slow): an unknown node loot, a profession that is neither,
    // a bad skinning table, a node twice and a bad size, uses, skill, display and weight, a zone without its list of nodes.
    const a = loose();
    const nodes = a.zones[zoneIndex(a, 'zone:12')].nodes;
    nodes[0].loot = 'gobject:0';
    nodes[2].prof = 'skinning';
    a.zones[zoneIndex(a, 'zone:12')].mobs.find((m: Loose) => m.skin).skin = 'skin:0';
    nodes[3].id = nodes[2].id; // Elwynn holds four nodes since the pools label them (issue #81)
    nodes[3].size = 0;
    nodes[3].uses = [3, 2];
    nodes[3].skill = 301;
    nodes[3].display = 0;
    nodes[3].weight = 0;
    delete a.zones[1].nodes;
    // The professions: five ranks, a rank under the one before, a missing profession, a cast spell nobody knows, no cast time.
    a.professions[0].ranks.push({ ...a.professions[0].ranks[3] });
    a.professions[1].ranks[2].reqSkill = 10;
    a.professions[1].ranks[1].cost = -1;
    a.professions[1].castSpells[0] = 1;
    a.professions[1].castMs[3] = 0;
    a.professions.pop();
    a.professions[0].id = 'herbalism';
    // A gathering spell may have no effect; any other spell may not.
    const gatherId = CONTENT.professions[1].castSpells[1];
    a.spells[gatherId].effects = [];
    const otherId = Object.keys(a.spells).map(Number).find((id) => !CONTENT.professions.some((p) => p.castSpells.includes(id)))!;
    a.spells[otherId].effects = [];
    // The base's names: the three professions and four ranks.
    delete a.professionNames.skinning;
    a.professionRanks.pop();
    const errors = validateContent(a).join('\n');
    const z = `zones[${zoneIndex(a, 'zone:12')}].nodes`;
    expect(errors).toContain(`${z}[0].loot: unknown loot table "gobject:0"`);
    expect(errors).toContain(`${z}[2].prof: expected mining or herbalism, got "skinning"`);
    expect(errors).toMatch(/\.skin: unknown loot table "skin:0"/);
    expect(errors).toContain(`${z}[3].id: duplicate id`);
    expect(errors).toContain(`${z}[3].size: expected a positive number`);
    expect(errors).toContain(`${z}[3].uses: expected [min, max]`);
    expect(errors).toContain(`${z}[3].skill: expected a whole skill from 0 to 300`);
    expect(errors).toContain(`${z}[3].display`);
    expect(errors).toContain(`${z}[3].weight`);
    expect(errors).toContain('zones[1].nodes: expected a list');
    expect(errors).toContain('professions[0].ranks: expected 4 ranks');
    expect(errors).toContain('professions[1].ranks[2].reqSkill: expected a whole skill, not under the rank before it (50');
    expect(errors).toContain('professions[1].ranks[1].cost');
    expect(errors).toContain('professions[1].castSpells[0]: unknown spell "1"');
    expect(errors).toContain('professions[1].castMs: expected 4 cast times');
    expect(errors).toMatch(/duplicate profession "herbalism"[^]*missing the profession "skinning"/);
    expect(errors).toContain(`spells.${otherId}.effects: expected at least one effect`);
    expect(errors).not.toContain(`spells.${gatherId}.effects`);
    expect(errors).toContain('professionNames.skinning: expected { name, cast }');
    expect(errors).toContain('professionRanks: expected 4 rank names');
  }, 60_000);

  it('asks a skill of 1 to 300 for the profession achievements', () => {
    const crits = CONTENT.achievements.filter((a) => a.crit.t === 'profession').map((a) => [a.id, (a.crit as { n: number }).n]);
    expect(crits).toEqual([['ach:116', 150], ['ach:731', 225], ['ach:732', 300]]);
    const a = loose();
    const ach = a.achievements.find((x: Loose) => x.id === 'ach:116');
    ach.crit.n = 0;
    a.achievements.find((x: Loose) => x.id === 'ach:731').crit.n = 301;
    expect(validateContent(a).filter((e) => /crit\.n: expected a skill from 1 to 300/.test(e))).toHaveLength(2);
  }, 30_000);

  it('lists WoW’s honorable-kill chain (1, 100, 500, 1000, 5000) in the JcJ category, each after the last, which the validation checks', () => {
    const hk = CONTENT.achievements.filter((a) => a.cat === 'pvp');
    expect(hk.map((a) => [a.id, a.crit, a.after])).toEqual([
      ['ach:238', { t: 'hk', n: 1 }, undefined],
      ['ach:513', { t: 'hk', n: 100 }, 'ach:238'],
      ['ach:515', { t: 'hk', n: 500 }, 'ach:513'],
      ['ach:516', { t: 'hk', n: 1000 }, 'ach:515'],
      ['ach:512', { t: 'hk', n: 5000 }, 'ach:516'],
    ]);
    for (const a of hk) expect(a.side, a.id).toBeUndefined();
    expect(CONTENT.achievements.filter((a) => a.crit.t === 'hk')).toHaveLength(5);
    const a = loose();
    a.achievements.find((x: Loose) => x.id === 'ach:513').crit.n = 0;
    expect(validateContent(a).some((e) => /crit\.n/.test(e))).toBe(true);
  }, 30_000);
});
