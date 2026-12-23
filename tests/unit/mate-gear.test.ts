import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { RACE_OF, dummy, fightOf, mate } from './helpers/combat.ts';
import { valueDollOf, veteranSave } from './helpers/gear.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { Game } from '../../src/sim/game.ts';
import { canWear, fitSlots, wants, wearLevel, valueFit } from '../../src/sim/items.ts';
import { replay, simulate, fingerprint } from '../../src/sim/headless.ts';
import { fullGreenGs } from '../../src/sim/levels.ts';
import { ensureGear, gearScoreOf, generateGear, kOf, parK, personUnit, wearIfBetter, wornItems, type Gear, type Who } from '../../src/sim/mate-gear.ts';
import { findChance } from '../../src/sim/guild.ts';
import { masteryOf, mateMastery } from '../../src/sim/mastery.ts';
import { playerName } from '../../src/sim/names.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { Rng } from '../../src/sim/rng.ts';
import { npcTalents } from '../../src/sim/talents.ts';
import { SLOTS, type GuildMember, type Mate, type Role, type Trait } from '../../src/sim/types.ts';
import fixture from './fixtures/stranger-baseline.json';

/*
 * The people who aren't the hero wear real items of the world (sim/mate-gear.ts) and go through the hero's own computation:
 * deterministic from their name and level, always armed, in a strength the old doll had, and a higher gear share is more damage.
 */

const CLASSES = Object.keys(RACE_OF);
const ROLES = (cls: string): Role[] => CONTENT.classes[cls].hero!.roles as Role[];
const SPECS = CLASSES.flatMap((cls) => ROLES(cls).map((role) => ({ cls, role })));

/** Every item a table of the world drops or a quest gives. */
const OBTAINABLE = new Set<string>();
for (const t of Object.values(CONTENT.lootTables)) {
  for (const r of t.rows ?? []) if (r.item) OBTAINABLE.add(r.item);
  for (const grp of t.groups ?? []) for (const r of grp) if (r.item) OBTAINABLE.add(r.item);
}
for (const z of CONTENT.zones) for (const q of z.quests) for (const id of [...(q.reward?.items ?? []), ...(q.reward?.choices ?? [])]) OBTAINABLE.add(id);

const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);

describe('generated gear', () => {
  it('is the same for the same person: same items, same suffixes, same stats', () => {
    for (const { cls, role } of SPECS) {
      const who = { name: 'Thalorik', cls, role, level: 47 };
      const a = generateGear(CONTENT, who, 1.2);
      const b = generateGear(CONTENT, who, 1.2);
      expect(b).toEqual(a);
      const itemsA = wornItems(CONTENT, who, a);
      const itemsB = wornItems(CONTENT, who, b);
      expect(itemsB).toEqual(itemsA);
      const u1 = personUnit(CONTENT, { ...who, race: RACE_OF[cls], rotation: [] }, a);
      const u2 = personUnit(CONTENT, { ...who, race: RACE_OF[cls], rotation: [] }, b);
      expect(u2.base).toEqual(u1.base);
    }
  });

  it('gives two people of one level different items', () => {
    for (const { cls, role } of SPECS) {
      const sets = ['Morakwen', 'Thalorik', 'Ysmeril', 'Brogan'].map((name) => JSON.stringify(generateGear(CONTENT, { name, cls, role, level: 40 }, 1)));
      expect(new Set(sets).size, `${cls} ${role}`).toBeGreaterThan(1);
    }
  });

  it('always has a weapon, at every level 1 to 60, whatever the gear share', () => {
    for (const { cls, role } of SPECS) {
      for (let level = 1; level <= 60; level++) {
        for (const k of [0.4, 1, 3]) {
          const gear = generateGear(CONTENT, { name: `P${level}`, cls, role, level }, k);
          expect(gear.weapon, `${cls} ${role} ${level} k${k}`).toBeTruthy();
        }
      }
    }
  });

  it('gives a hunter a bow, a gun or a crossbow, and a tank warrior or paladin a shield (from level 3)', () => {
    for (let level = 1; level <= 60; level++) {
      const hunter = wornItems(CONTENT, { name: 'Tir' }, generateGear(CONTENT, { name: 'Tir', cls: 'Chasseur', role: 'dps', level }, 1));
      expect(['bow', 'gun', 'crossbow'], `hunter ${level}`).toContain(hunter.ranged?.kind);
      if (level < 3) continue;
      for (const cls of ['Guerrier', 'Paladin']) {
        const tank = wornItems(CONTENT, { name: 'Mur' }, generateGear(CONTENT, { name: 'Mur', cls, role: 'tank', level }, 1));
        expect(tank.offhand?.kind, `${cls} ${level}`).toBe('shield');
      }
    }
  });

  it('has a rogue wield two weapons, and never wears the same ring or trinket twice', () => {
    for (let level = 20; level <= 60; level += 10) {
      const rogue = wornItems(CONTENT, { name: 'Lame' }, generateGear(CONTENT, { name: 'Lame', cls: 'Voleur', role: 'dps', level }, 1.2));
      expect(rogue.weapon?.dmg, `rogue ${level}`).toBeTruthy();
      expect(rogue.offhand?.dmg, `rogue ${level}`).toBeTruthy();
    }
    for (const { cls, role } of SPECS) {
      for (let i = 0; i < 20; i++) {
        const gear = generateGear(CONTENT, { name: `Bijou${i}`, cls, role, level: 60 }, 1.5);
        if (gear.ring && gear.ring2) expect(gear.ring2).not.toBe(gear.ring);
        if (gear.trinket && gear.trinket2) expect(gear.trinket2).not.toBe(gear.trinket);
      }
    }
  });


  it('a generated hunter or warrior holds a second blade only from the level Dual Wield is learned', () => {
    for (const cls of ['Chasseur', 'Guerrier'] as const) {
      const offWeapons = (level: number) => Array.from({ length: 40 }, (_, i) => wornItems(CONTENT, { name: `Deux${i}` }, generateGear(CONTENT, { name: `Deux${i}`, cls, role: 'dps', level }, 1)).offhand).filter((it) => it?.dmg).length;
      expect(offWeapons(19), `${cls} 19`).toBe(0);
      expect(offWeapons(30), `${cls} 30`).toBeGreaterThan(0);
    }
  });
  it('is made of items the class can wear at that level, that its spec wants, and that a table or a quest gives', () => {
    for (const { cls, role } of SPECS) {
      for (const level of [1, 8, 15, 25, 37, 48, 60]) {
        for (const k of [0.6, 1, 1.5, 2.5]) {
          const gear = generateGear(CONTENT, { name: `Obj${level}`, cls, role, level }, k);
          for (const slot of SLOTS) {
            const id = gear[slot];
            if (!id) continue;
            const it = CONTENT.items[id];
            const where = `${cls} ${role} ${level} ${slot} ${id}`;
            expect(it, where).toBeTruthy();
            expect(OBTAINABLE.has(id), where).toBe(true);
            expect(it.quality, where).not.toBe('gray');
            // (Who they are: their build's talents may grant a weapon skill.)
            const talents = npcTalents(CONTENT, cls, role, `Obj${level}`, level);
            expect(canWear(it, CONTENT, cls, level, talents), where).toBe(true);
            // (Weighed at the level the piece is worn from, as the pools do: `canWear` above holds the level, an off hand's Dual Wield included.)
            // (This is `wants` without its wearability test, which `canWear` covers: nothing is lost by not calling it.)
            const upLevel = CONTENT.classes[cls]?.hero?.armorUp?.level;
            expect(valueFit(it, CONTENT, cls, role, upLevel && level >= upLevel ? upLevel : 1, Math.max(1, wearLevel(it, CONTENT, cls, talents) ?? 0, it.req ?? it.level), false), where).toBeGreaterThanOrEqual(CONFIG.gear.fit.needValue);
            expect(fitSlots(it, CONTENT, cls, level), where).toContain(slot);
            expect(it.req ?? 0, where).toBeLessThanOrEqual(level);
          }
        }
      }
    }
  });

  it('rolls the same random suffix every time, from the name and the item', () => {
    const suffixed = Object.entries(CONTENT.items).find(([, it]) => it.suffixPool)![0];
    const a = instantiate(CONTENT, suffixed, new Rng(1))!;
    expect(a.suffixPool).toBeUndefined();
    const gear: Gear = { weapon: suffixed };
    const w1 = wornItems(CONTENT, { name: 'Sufi' }, gear).weapon!;
    const w2 = wornItems(CONTENT, { name: 'Sufi' }, gear).weapon!;
    expect(w2.name).toBe(w1.name);
    expect(w1.name.length).toBeGreaterThan(CONTENT.items[suffixed].name.length);
  });

  it('touches no random stream of the game', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: veteranSave(CONTENT) });
    const streams = Object.entries(g.rng).filter(([, r]) => r && typeof (r as Rng).next === 'function') as Array<[string, Rng]>;
    expect(streams.length).toBeGreaterThan(3);
    const before = streams.map(([, r]) => r.state);
    const m: Mate = { ...g.group[0], me: undefined, name: 'Calm', cls: 'Mage', race: 'humain', role: 'dps', level: 30 };
    ensureGear(g, m);
    ensureGear(g, { ...m, name: 'Calm2', gear: undefined, level: 31 }, 0.8);
    for (const it of Object.values(CONTENT.items).filter((x) => x.slot === 'head' && x.quality === 'purple').slice(0, 5)) wearIfBetter(g, m, it);
    kOf(g, m, 30);
    expect(streams.map(([, r]) => r.state)).toEqual(before);
  });

  it('is made the first time a teammate needs it, with the level they have then', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: veteranSave(CONTENT) });
    const m: Mate = { ...g.group[0], me: undefined, name: 'Tardif', cls: 'Guerrier', race: 'humain', role: 'tank', level: 12 };
    expect(m.gear).toBeUndefined();
    m.level = 20;
    const gear = ensureGear(g, m);
    expect(m.gear).toBe(gear);
    // (Their mastery and their tags go into it: a skilled stranger arrives better geared.)
    expect(gear).toEqual(generateGear(CONTENT, { name: 'Tardif', cls: 'Guerrier', role: 'tank', level: 20, mastery: mateMastery(g, m), traits: m.traits }, parK(20)));
    expect(ensureGear(g, m)).toBe(gear);
  });

  it('is worn from the next fight by a stranger who wins a better item', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: veteranSave(CONTENT) });
    const m: Mate = { ...g.group[0], me: undefined, name: 'Veinard', cls: 'Guerrier', race: 'humain', role: 'dps', level: 55 };
    const gear = ensureGear(g, m, 0.4);
    const slot = 'head';
    const was = CONTENT.items[gear[slot]!];
    const better = Object.values(CONTENT.items).find((it) => it.slot === slot && it.quality === 'blue' && it.level > was.level + 8 && (it.req ?? 0) <= 55 && wants(it, CONTENT, 'Guerrier', 'dps', 55));
    expect(better, 'a better head').toBeTruthy();
    expect(wearIfBetter(g, m, better!)).toBe(true);
    expect(m.gear!.head).toBe(better!.id);
    // The same item again is no upgrade.
    expect(wearIfBetter(g, m, better!)).toBe(false);
  });

  it('keeps the strength of the stranger doll it replaces, on average over people (±15 % of the fixture)', () => {
    // The fixture was measured when everyone had a flat share of talents by level (+45 % damage and +25 % life at 60, linear from 10; gone
    // with the real trees): the doll is read here with no talent at all, against the fixture less that share, so the gear alone is compared
    // and a build's tuning never moves it.
    const share = (level: number, at60: number) => 1 + (Math.max(0, level - 10) / 50) * at60;
    const rows = (fixture as { rows: Array<{ cls: string; role: string; level: number; dps: number; hp: number; mana: number; armor: number }> }).rows;
    const pick: Array<[string, string]> = [['Guerrier', 'tank'], ['Guerrier', 'dps'], ['Voleur', 'dps'], ['Prêtre', 'heal'], ['Mage', 'dps'], ['Paladin', 'tank'], ['Chasseur', 'dps']];
    for (const [cls, role] of pick) {
      for (const level of [30, 60]) {
        const ref = rows.find((r) => r.cls === cls && r.role === role && r.level === level)!;
        const dps: number[] = [];
        const hp: number[] = [];
        const armor: number[] = [];
        for (let n = 0; n < 12; n++) {
          const u = mate(cls, level, role as Role, `Fix${n}`);
          hp.push(u.base.hpMax);
          armor.push(u.base.armor);
          const tank = role === 'tank' ? [] : [mate('Guerrier', level, 'tank', `Tk${n}`)];
          // (The fixture's foe: a healer has someone to heal.)
          const hit = Math.max(4, Math.round(level * 1.6));
          const foe = dummy(level, { armor: Math.round(45 * level + 0.8 * level * level), dmg: role === 'heal' ? [hit, hit * 1.4] : [0, 0] });
          fightOf([...tank, u], [foe], n + 1, false).run(60_000);
          dps.push(u.meter.dealt / 60);
        }
        const where = `${cls} ${role} ${level}`;
        const refDps = ref.dps / share(level, 0.45);
        const refHp = ref.hp / share(level, 0.25);
        expect(avg(dps) / refDps, `${where} dps`).toBeGreaterThan(0.85);
        // (The fixture was measured on the old rotations, which wasted these classes' rage and energy: tests/unit/rotations.test.ts. They deal more now, on purpose; and the people pick their gear by Pawn's sum now: crit, hit and weapon damage a second, not the stat share.)
        expect(avg(dps) / refDps, `${where} dps`).toBeLessThan(['Guerrier', 'Voleur', 'Druide'].includes(cls) ? 1.6 : 1.3);
        expect(avg(hp) / refHp, `${where} hp`).toBeGreaterThan(0.85);
        expect(avg(hp) / refHp, `${where} hp`).toBeLessThan(1.3);
        if (role === 'tank') {
          expect(avg(armor) / ref.armor, `${where} armor`).toBeGreaterThan(0.85);
          expect(avg(armor) / ref.armor, `${where} armor`).toBeLessThan(1.15);
        }
      }
    }
  });

  it('makes a higher gear share more damage: the original bug, a doll whose weapon ignored its gear', () => {
    for (const [cls, role] of [['Guerrier', 'dps'], ['Voleur', 'dps'], ['Chasseur', 'dps'], ['Mage', 'dps']] as const) {
      const at = (gs: number) => {
        const dps: number[] = [];
        for (let n = 0; n < 16; n++) {
          // (No talents: a build that wants one kind of weapon would read the doll's weapon, not its share.)
          const u = mate(cls, 60, role, `Gs${n}`, gs * fullGreenGs(60));
          const foe = dummy(60, { armor: 3300 });
          fightOf([u], [foe], n + 1, false).run(30_000);
          dps.push(u.meter.dealt / 30);
        }
        return avg(dps);
      };
      const [low, mid, high, top] = [0.7, 1, 1.5, 2].map(at);
      expect(mid, cls).toBeGreaterThan(low * 0.98);
      expect(high, cls).toBeGreaterThan(mid * 1.02);
      // (From 1.5 to 2 the pool thins: the dungeons' blues of level 60-63 stand near both targets since every encounter is a
      // boss, so a share-2 warrior draws as much as a share-1.5 one, not more. The bug this guards is the low-to-top gap.)
      expect(top, cls).toBeGreaterThan(high * 0.98);
      expect(top, cls).toBeGreaterThan(low * 1.1);
    }
  });

  it('replays: seed, save and journal give the same people, the same fights', () => {
    const save = veteranSave(CONTENT);
    const live = new Game({ content: CONTENT, seed: 5, save });
    live.dispatch({ type: 'setRecruitPolicy', policy: 'all' });
    simulate(live, 100 * 60_000, { queue: { roles: ['dps'], random: true, dungeons: [] } });
    expect(live.player.runs).toBeGreaterThan(0);
    const again = replay({ seed: 5, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(again.members.map((f) => f.name)).toEqual(live.members.map((f) => f.name));
  });
});

describe('the gear and the skill', () => {
  const NAMES = Array.from({ length: 600 }, (_, i) => playerName(CONTENT, i, 'alliance'));
  const who = (name: string, level: number, mastery?: number, traits: Trait[] = []): Who => ({ name, cls: 'Guerrier', role: 'dps', level, ...(mastery === undefined ? {} : { mastery, traits }) });
  const score = (w: Who) => gearScoreOf(CONTENT, w, generateGear(CONTENT, w, parK(w.level)));
  const pearson = (a: number[], b: number[]) => {
    const ma = avg(a);
    const mb = avg(b);
    let num = 0;
    let da = 0;
    let db = 0;
    for (let i = 0; i < a.length; i++) {
      num += (a[i] - ma) * (b[i] - mb);
      da += (a[i] - ma) ** 2;
      db += (b[i] - mb) ** 2;
    }
    return num / Math.sqrt(da * db);
  };

  it('follows the mastery (a skilled stranger arrives better geared) while the population’s average stays put', () => {
    for (const level of [18, 60]) {
      const ms = NAMES.map((n) => masteryOf(n, []));
      const plain = NAMES.map((n) => score(who(n, level)));
      const skilled = NAMES.map((n, i) => score(who(n, level, ms[i])));
      // (The items are few and coarse at a low level: the correlation is loose there, plain at 60.)
      expect(pearson(ms, skilled), `level ${level}`).toBeGreaterThan(level < 30 ? 0.12 : 0.3);
      expect(avg(skilled) / avg(plain), `level ${level}`).toBeGreaterThan(0.97);
      expect(avg(skilled) / avg(plain), `level ${level}`).toBeLessThan(1.05);
      // The same person at 85 wears more than at 15, nearly always.
      let more = 0;
      for (const n of NAMES.slice(0, 100)) if (score(who(n, level, 85)) > score(who(n, level, 15))) more++;
      // (80 of 100 at level 18 on the v120 world, whose quests bring more low-level gear: still nearly always.)
      expect(more, `level ${level}`).toBeGreaterThan(75);
    }
  });

  it('a boosted wears more than their mastery alone gives, a reroll less', () => {
    let up = 0;
    let down = 0;
    for (const n of NAMES.slice(0, 100)) {
      const m = masteryOf(n, []);
      const base = score(who(n, 40, m));
      if (score(who(n, 40, m, ['boosted'])) > base) up++;
      if (score(who(n, 40, m, ['reroll'])) < base) down++;
    }
    expect(up).toBeGreaterThan(85);
    expect(down).toBeGreaterThan(85);
  });

  it('a member’s finds follow their mastery and their tags', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: veteranSave(CONTENT, 40) });
    const at = (mastery: number, traits: Trait[] = []): number => {
      const gm = { name: 'Testeur', cls: 'Guerrier', role: 'dps', race: 'humain', gender: 'm', level: 40, loyalty: 60, gs: 0, xp: 0, traits, dkp: 0, pace: 1, online: true, nextToggle: 1e12, mastery, known: [] } as GuildMember;
      gm.gear = generateGear(CONTENT, { name: gm.name, cls: gm.cls, role: gm.role, level: 20 }, 0.5);
      return findChance(g, gm);
    };
    expect(at(80)).toBeGreaterThan(at(50));
    expect(at(20)).toBeLessThan(at(50));
    expect(at(50, ['reroll'])).toBeCloseTo(at(50) * CONFIG.tags.rules.reroll.find!, 9);
    expect(at(50, ['casual'])).toBeCloseTo(at(50) * CONFIG.tags.rules.casual.find!, 9);
  });
});

describe('valueDollOf', () => {
  it.each([20, 60])('dresses a hero in world items only, at %i', (L) => {
    const doll = valueDollOf(CONTENT, 'Mage', L, 'dps', 'Mate0');
    const pieces = Object.values(doll);
    expect(pieces.length).toBeGreaterThan(5);
    for (const it of pieces) expect(CONTENT.items[it.id ?? '']).toBeDefined();
  });
  it.each([20, 60])('gives the hero the armor and life of the stranger of that name, at %i', (L) => {
    const g = game(1, { cls: 'Mage', race: RACE_OF.Mage, level: L, equipment: valueDollOf(CONTENT, 'Mage', L, 'dps', 'Mate0') });
    const h = heroUnitOf(g);
    const m = mate('Mage', L, 'dps', 'Mate0', fullGreenGs(L));
    expect(h.stats.armor).toBe(m.stats.armor);
    expect(h.stats.hpMax).toBe(m.stats.hpMax);
  });
  it('gives two names different gear', () => {
    const ids = (n: string) => JSON.stringify(Object.values(valueDollOf(CONTENT, 'Mage', 60, 'dps', n)).map((i) => i.name));
    expect(ids('Mate0')).not.toBe(ids('Mate1'));
  });
});
