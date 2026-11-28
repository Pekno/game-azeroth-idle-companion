import { describe, expect, it } from 'vitest';
import { makeCtx, raidGame } from '../../tools/balance/lib.ts';
import { DEFAULTS } from '../../tools/balance/options.ts';
import { bossEpics, bossTierPieces, gearSummary, naxxBefore, NAXX_ID, NAXX_LAST, NAXX_WINGS, raidEpics, stageLabel, stageNumbers, stageShare, tierGear, tierLabel, TIER_LOOT, TIER_SHARE, TIER_SHARE_LAST, unwornLoot } from '../../tools/balance/tier-gear.ts';
import { baseItemId } from '../../tools/balance/tier-enchants.ts';
import { itemValue } from '../../src/sim/item-value.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The balance report's raid gear (tools/balance/tier-gear.ts): a raid's guild wears what the raids before it dropped.
 */

const c = makeCtx(CONTENT, DEFAULTS);
const BWL = 'raid:469';
const AQ40 = 'raid:531';
const NAXX = 'raid:533';

describe('the raids’ tier table', () => {
  it('names only raids of the world, each tier wearing the one before it', () => {
    for (const [raid, from] of Object.entries(TIER_LOOT)) {
      expect(CONTENT.raids.some((r) => r.id === raid)).toBe(true);
      for (const id of from) expect(CONTENT.raids.some((r) => r.id === id)).toBe(true);
    }
    expect(TIER_LOOT[BWL]).toContain('raid:409');
    for (const id of TIER_LOOT[BWL]) expect(TIER_LOOT[AQ40]).toContain(id);
    for (const id of TIER_LOOT[AQ40]) expect(TIER_LOOT[NAXX]).toContain(id);
    expect(TIER_LOOT[NAXX]).toContain(AQ40);
    for (const first of ['raid:409', 'raid:249', 'raid:309', 'raid:509']) expect(TIER_LOOT[first]).toBeUndefined();
  });

  it('is read from the raids’ real loot: epics with a slot, and Blackwing Lair adds to Molten Core', () => {
    const mc = raidEpics(CONTENT, ['raid:409']);
    const bwl = raidEpics(CONTENT, [BWL]);
    expect(mc.length).toBeGreaterThan(10);
    expect(bwl.length).toBeGreaterThan(10);
    for (const id of mc) expect(CONTENT.items[id].quality).toBe('purple');
    expect(bwl.some((id) => !mc.includes(id))).toBe(true);
  });

  it('says what a block measured', () => {
    expect(tierLabel(CONTENT, 'raid:409')).toBe('dungeon blues');
    expect(tierLabel(CONTENT, undefined)).toBe('dungeon blues');
    expect(tierLabel(CONTENT, BWL)).toContain('Molten Core');
  });

  it('says the share, its range and the enchants', () => {
    expect(tierLabel(CONTENT, BWL, { share: TIER_SHARE })).toBe("Molten Core + Onyxia's Lair epics on 70 % of the slots, dungeon blues for the rest");
    expect(tierLabel(CONTENT, BWL, { share: [TIER_SHARE, TIER_SHARE_LAST], enchanted: true })).toBe("Molten Core + Onyxia's Lair epics on 70-100 % of the slots (rising boss by boss), dungeon blues for the rest, enchanted");
    expect(tierLabel(CONTENT, undefined, { enchanted: true })).toBe('dungeon blues');
    expect(stageLabel(CONTENT, NAXX_ID, NAXX_LAST)).toContain('100 % of the slots');
  });
});

describe('a member’s tier gear', () => {
  const rows = (raidId: string) => raidGame(c, false, 'dkp', 1, 50, { raidId }).player.guild.members;

  it('leaves the first tier in blues', () => {
    const blues = raidGame(c, false, 'dkp', 1, 50).player.guild.members;
    expect(rows('raid:409').map((m) => m.gear)).toEqual(blues.map((m) => m.gear));
  });

  it('puts on the tier’s epics, never worse than the blues, and raises the guild’s gear', () => {
    const blues = raidGame(c, false, 'dkp', 1, 50).player.guild.members;
    const bwl = rows(BWL);
    const raised = bwl.filter((m, i) => m.gs > blues[i].gs).length;
    expect(raised).toBeGreaterThan(bwl.length * 0.8);
    const mine = new Set(raidEpics(CONTENT, TIER_LOOT[BWL]));
    const worn = bwl.flatMap((m) => Object.values(m.gear ?? {})).filter((id) => mine.has(baseItemId(id))).length;
    const slots = bwl.reduce((n, m) => n + Object.keys(m.gear ?? {}).length, 0);
    // (Not every slot: the share drawn, the items nobody of the class wants.)
    expect(worn / slots).toBeGreaterThan(0.2);
    expect(worn / slots).toBeLessThan(TIER_SHARE + 0.05);
    const a = gearSummary(CONTENT, blues);
    const b = gearSummary(CONTENT, bwl);
    expect(b.gs).toBeGreaterThan(a.gs);
  });

  it('grows with the tier, and is the same every time', () => {
    const gs = (id: string) => gearSummary(CONTENT, rows(id)).gs;
    expect(gs(NAXX)).toBeGreaterThan(gs(BWL));
    const m = rows(BWL)[3];
    const own = { name: m.name, cls: m.cls, role: m.role, level: m.level, mastery: m.mastery, traits: m.traits };
    expect(tierGear(CONTENT, own, raidGame(c, false, 'dkp', 1, 50).player.guild.members[3].gear!, BWL, { share: TIER_SHARE })).toEqual(Object.fromEntries(Object.entries(m.gear!).map(([k, v]) => [k, baseItemId(v!)])));
  });
});

describe('Naxxramas wing by wing', () => {
  const naxx = CONTENT.raids.find((r) => r.id === NAXX_ID)!;
  const table = NAXX_WINGS.flatMap((w) => w.kills.flat());

  it('holds every boss of the raid once, in the wings Classic had', () => {
    expect([...table].sort()).toEqual(naxx.bosses.map((b) => b.id).sort());
    expect(NAXX_WINGS.map((w) => w.id)).toEqual(['arachnid', 'plague', 'military', 'construct', 'frostwyrm']);
    expect(NAXX_WINGS.find((w) => w.id === 'military')!.kills.at(-1)).toHaveLength(4);
    expect(NAXX_LAST).toBe('npc:15990');
    for (const w of NAXX_WINGS) for (const a of w.after) expect(NAXX_WINGS.findIndex((x) => x.id === a)).toBeLessThan(NAXX_WINGS.indexOf(w));
  });

  it('dresses each boss in its wing’s earlier loot and the wings cleared before, never in what comes after', () => {
    expect(naxxBefore('npc:15956')).toEqual([]);
    expect(naxxBefore('npc:15954')).toEqual([]);
    expect(naxxBefore('npc:15952')).toEqual(['npc:15956', 'npc:15953']);
    // Razuvious: both opening wings; the Horsemen: those and Razuvious and Gothik, not each other.
    expect(naxxBefore('npc:16061')).toHaveLength(6);
    expect(naxxBefore('npc:16062')).toEqual(naxxBefore('npc:16065'));
    expect(naxxBefore('npc:16062')).toContain('npc:16060');
    expect(naxxBefore('npc:16062')).not.toContain('npc:16063');
    expect(naxxBefore('npc:15990')).toHaveLength(table.length - 1);
    expect(naxxBefore('npc:15990')).not.toContain('npc:15990');
    expect(naxxBefore('npc:1')).toBeUndefined();
  });

  it('gives a later stage at least the gear of an earlier one, the same every time', () => {
    const at = (boss: string) => raidGame(c, false, 'dkp', 1, 50, { raidId: NAXX_ID, bossId: boss }).player.guild.members;
    const first = at('npc:15956');
    const base = raidGame(c, false, 'dkp', 1, 50, { raidId: NAXX_ID }).player.guild.members;
    expect(first.map((m) => m.gear)).toEqual(base.map((m) => m.gear));
    const gs = (boss: string) => gearSummary(CONTENT, at(boss)).gs;
    expect(gs('npc:16028')).toBeGreaterThan(gs('npc:15956'));
    expect(gs('npc:15990')).toBeGreaterThanOrEqual(gs('npc:16028'));
    expect(at('npc:15990').map((m) => m.gear)).toEqual(at('npc:15990').map((m) => m.gear));
    const g = raidGame(c, false, 'dkp', 1, 50, { raidId: NAXX_ID });
    const a = stageNumbers(g, first);
    const z = stageNumbers(g, at('npc:15990'));
    expect(z.casterSp).toBeGreaterThanOrEqual(a.casterSp);
    expect(a.healerSp).toBeGreaterThan(0);
    expect(z.ap).toBeGreaterThanOrEqual(a.ap);
    expect(a.tankLife).toBeGreaterThan(0);
    expect(stageLabel(CONTENT, NAXX_ID, 'npc:15990')).toContain('Sapphiron');
  });

  it('reads the loot’s wearable epics, and turns the tier 3 tokens into their class’s pieces', () => {
    expect(bossEpics(CONTENT, NAXX_ID, ['npc:16028']).length).toBeGreaterThan(0);
    // (The tokens stay junk with no slot, in the loot; the exchanges (World.exchanges) turn them into pieces.)
    const loose = unwornLoot(CONTENT, NAXX_ID, table);
    expect(loose.some((id) => /^Desecrated /.test(CONTENT.items[id].name))).toBe(true);
    const warrior = bossTierPieces(CONTENT, NAXX_ID, table, 'Guerrier');
    expect(warrior.length).toBeGreaterThan(0);
    for (const id of warrior) expect(CONTENT.items[id].name).toMatch(/^Dreadnaught /);
    // A stage with no boss killed has no token, so no piece.
    expect(bossTierPieces(CONTENT, NAXX_ID, [], 'Guerrier')).toEqual([]);
  });

  it('dresses a Naxxramas member in the pieces their class exchanges the killed bosses’ tokens for', () => {
    const wears = (boss: string): string[] => {
      const members = raidGame(c, false, 'dkp', 1, 50, { raidId: NAXX_ID, bossId: boss }).player.guild.members;
      return members.flatMap((m) => Object.values(m.gear ?? {}).map((it) => baseItemId(it ?? ''))).filter((id) => CONTENT.exchanges.some((x) => x.reward === id));
    };
    expect(wears('npc:15956')).toEqual([]);
    expect(wears('npc:15990').length).toBeGreaterThan(0);
  });
});


describe('the stage’s share', () => {
  const bwl = CONTENT.raids.find((r) => r.id === BWL)!;
  const flat = makeCtx(CONTENT, { ...DEFAULTS, raidGear: 'flat' });
  const at = (ctx: typeof c, boss: string) => raidGame(ctx, false, 'dkp', 1, 50, { raidId: NAXX_ID, bossId: boss }).player.guild.members;

  it('runs from 70 % entering Naxxramas to 100 % at Kel’Thuzad, the same for the four Horsemen', () => {
    expect(stageShare(CONTENT, NAXX_ID, 'npc:15956')).toBe(TIER_SHARE);
    expect(stageShare(CONTENT, NAXX_ID, 'npc:15954')).toBe(TIER_SHARE);
    expect(stageShare(CONTENT, NAXX_ID, NAXX_LAST)).toBeCloseTo(TIER_SHARE_LAST, 12);
    const horsemen = ['npc:16065', 'npc:16064', 'npc:16062', 'npc:16063'].map((id) => stageShare(CONTENT, NAXX_ID, id));
    expect(new Set(horsemen).size).toBe(1);
  });

  it('rises with the bosses killed before the stage', () => {
    const ids = NAXX_WINGS.flatMap((w) => w.kills.flat());
    const by = ids.map((id) => ({ n: naxxBefore(id)!.length, s: stageShare(CONTENT, NAXX_ID, id) }));
    for (const a of by) for (const b of by) if (a.n < b.n) expect(a.s).toBeLessThan(b.s);
  });

  it('runs along a raid’s bosses in order, and is TIER_SHARE with no boss', () => {
    expect(stageShare(CONTENT, BWL, bwl.bosses[0].id)).toBe(TIER_SHARE);
    expect(stageShare(CONTENT, BWL, bwl.bosses.at(-1)!.id)).toBeCloseTo(TIER_SHARE_LAST, 12);
    expect(stageShare(CONTENT, BWL, undefined)).toBe(TIER_SHARE);
    expect(stageShare(CONTENT, NAXX_ID, undefined)).toBe(TIER_SHARE);
    expect(stageShare(CONTENT, BWL, 'npc:1')).toBe(TIER_SHARE);
  });

  it('dresses Kel’Thuzad’s stage in at least what Thaddius’s stage wore, and flat keeps 0.7', () => {
    // (A later stage's pieces may displace an earlier one in a slot, a two-hander may empty the off hand: the guild's score only grows.)
    const last = at(c, NAXX_LAST);
    const thaddius = at(c, 'npc:15928');
    expect(gearSummary(CONTENT, last).gs).toBeGreaterThanOrEqual(gearSummary(CONTENT, thaddius).gs);
    // Per member and slot: a slot Thaddius's stage dressed with a world item holds the same item at Kel'Thuzad's, or one worth at least as much to the member.
    thaddius.forEach((m, i) => {
      for (const [slot, id] of Object.entries(m.gear ?? {})) {
        if (!id || !CONTENT.items[baseItemId(id)]) continue;
        const other = (last[i].gear as Record<string, string | undefined>)[slot];
        if (!other) { expect(slot).toBe('offhand'); continue; } // (a two-hander may empty the off hand)
        if (baseItemId(other) === baseItemId(id)) continue;
        const val = (item: string) => itemValue(CONTENT.items[baseItemId(item)], m.cls, m.role, m.level);
        expect(val(other), `${m.name} ${slot}: ${other} vs ${id}`).toBeGreaterThanOrEqual(val(id));
      }
    });
    const kt = at(flat, NAXX_LAST);
    const blues = raidGame(c, false, 'dkp', 1, 50).player.guild.members;
    // (Flat: the 0.7 share at Kel'Thuzad's stage, the stage's own loot still counting: what tierGear gives at that share.)
    kt.forEach((m, i) => expect(m.gear).toEqual(tierGear(CONTENT, m, blues[i].gear!, NAXX_ID, { share: TIER_SHARE, bossId: NAXX_LAST })));
    expect(at(c, NAXX_LAST).some((m, i) => JSON.stringify(m.gear) !== JSON.stringify(kt[i].gear))).toBe(true);
  });
});
