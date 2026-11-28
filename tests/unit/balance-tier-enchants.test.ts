import { describe, expect, it } from 'vitest';
import { makeCtx, raidGame } from '../../tools/balance/lib.ts';
import { DEFAULTS } from '../../tools/balance/options.ts';
import { baseItemId, bestEnchants, enchantedContent, enchantedId, enchantValue, raidEnchants } from '../../tools/balance/tier-enchants.ts';
import { plainEnchant } from '../../src/content/enchants.ts';
import { aimFits } from '../../src/sim/enchant.ts';
import { wornItems } from '../../src/sim/mate-gear.ts';
import type { SlotKey } from '../../src/sim/types.ts';
import { NAXX_LAST, stageNumbers } from '../../tools/balance/tier-gear.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { CONTENT } from './helpers/content.ts';

const c = makeCtx(CONTENT, DEFAULTS);
const members = raidGame(c, false, 'dkp', 1, 50, { raidId: 'raid:469' }).player.guild.members.map((m) => ({ ...m, gear: Object.fromEntries(Object.entries(m.gear ?? {}).map(([k, v]) => [k, baseItemId(v!)])) }));
const whoOf = (m: (typeof members)[number]) => ({ name: m.name, cls: m.cls, role: m.role, level: m.level, mastery: m.mastery, traits: m.traits });
const list = raidEnchants(CONTENT);

describe('the best enchant per slot', () => {
  it('lists the world’s enchanting recipes over the main slots', () => {
    expect(list.length).toBeGreaterThan(0);
    const slots = new Set<string>(list.map((e) => e.aim.slot));
    for (const s of ['wrist', 'back', 'chest', 'feet', 'hands', 'weapon']) expect(slots.has(s), s).toBe(true);
  });

  it('chooses plain enchants that fit their slot and are worth something', () => {
    for (const m of members) {
      const who = whoOf(m);
      const worn = wornItems(CONTENT, who, m.gear!);
      for (const [slot, id] of Object.entries(bestEnchants(CONTENT, who, m.gear!))) {
        const it = worn[slot as SlotKey]!;
        expect(plainEnchant(CONTENT, id)).toBeTruthy();
        const e = list.find((x) => x.def.id === id && aimFits(x.aim, slot as SlotKey, it));
        expect(e).toBeTruthy();
        expect(enchantValue(it, e!.def, who.cls, who.role, who.level)).toBeGreaterThan(0);
      }
    }
  });

  it('is the same twice, and nothing below level 60', () => {
    const m = members[0];
    expect(bestEnchants(CONTENT, whoOf(m), m.gear!)).toEqual(bestEnchants(CONTENT, whoOf(m), m.gear!));
    expect(bestEnchants(CONTENT, { ...whoOf(m), level: 59 }, m.gear!)).toEqual({});
  });

  it('gives every class at least one enchant', () => {
    for (const cls of new Set(members.map((m) => m.cls))) {
      const n = members.filter((m) => m.cls === cls).reduce((s, m) => s + Object.keys(bestEnchants(CONTENT, whoOf(m), m.gear!)).length, 0);
      expect(n, cls).toBeGreaterThan(0);
    }
  });

  it('gives a tank life or armor on the chest, a caster Intellect or spell power', () => {
    const tank = members.find((m) => m.cls === 'Guerrier' && m.role === 'tank');
    expect(tank).toBeTruthy();
    const id = bestEnchants(CONTENT, whoOf(tank!), tank!.gear!).chest;
    expect(id).toBeTruthy();
    const d = plainEnchant(CONTENT, id!)!;
    expect(d.stats?.some((s) => /stamina|endurance/i.test(s.stat)) || !!d.combat?.resist?.armor || !!d.armor).toBe(true);
    const mage = members.find((m) => m.cls === 'Mage' && m.role === 'dps');
    expect(mage).toBeTruthy();
    const defs = Object.values(bestEnchants(CONTENT, whoOf(mage!), mage!.gear!)).map((x) => plainEnchant(CONTENT, x)!);
    expect(defs.some((e) => e.stats?.some((s) => /intellect|intelligence/i.test(s.stat)) || !!e.combat?.sp)).toBe(true);
  });
});

describe('the enchanted content and the members wearing it', () => {
  const NAXX = 'raid:533';
  const flat = makeCtx(CONTENT, { ...DEFAULTS, raidGear: 'flat' });
  const at = (ctx: typeof c, raidId: string, bossId?: string) => raidGame(ctx, false, 'dkp', 1, 50, { raidId, bossId });

  it('hides its entries: the item list keeps its length once a guild is dressed', () => {
    const g = at(c, NAXX, NAXX_LAST);
    expect(Object.keys(enchantedContent(CONTENT).items).length).toBe(Object.keys(CONTENT.items).length);
    expect(g.content).toBe(enchantedContent(CONTENT));
    expect(Object.getOwnPropertyNames(g.content.items).length).toBeGreaterThan(Object.keys(g.content.items).length);
  });

  it('makes every worn id resolve, enchanted', () => {
    const g = at(c, NAXX, NAXX_LAST);
    let seen = 0;
    for (const m of g.player.guild.members) {
      for (const id of Object.values(m.gear ?? {})) {
        expect(g.content.items[id!], id).toBeTruthy();
        if (id!.includes('@')) {
          seen++;
          expect(instantiate(g.content, id!)?.enchant).toBe(id!.split('@')[1]);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('refuses a content that is not a copy', () => {
    expect(() => enchantedId(CONTENT, Object.keys(CONTENT.items)[0], 'x')).toThrow();
  });

  it('raises the casters’ spell power and the tanks’ life at Kel’Thuzad’s stage', () => {
    const a = at(c, NAXX, NAXX_LAST);
    const f = at(flat, NAXX, NAXX_LAST);
    const withE = stageNumbers(a, a.player.guild.members);
    // (The flat ctx is at 0.7: less gear as well as no enchant, so every number is lower.)
    const without = stageNumbers(f, f.player.guild.members);
    expect(withE.casterSp).toBeGreaterThan(without.casterSp);
    expect(withE.tankLife).toBeGreaterThan(without.tankLife);
  });

  it('leaves Molten Core’s guild bare', () => {
    const g = at(c, 'raid:409');
    for (const m of g.player.guild.members) for (const id of Object.values(m.gear ?? {})) expect(id).not.toContain('@');
  });
});
