import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, game } from './helpers/content.ts';
import { RACE_OF, dummy, fightOf, hero, mate, rotationFor } from './helpers/combat.ts';
import { inert } from './helpers/area.ts';
import { heroUnit, type Unit } from '../../src/sim/combat/index.ts';
import { profile } from '../../src/sim/combat/estimate.ts';
import { wanding } from '../../src/sim/combat/range.ts';
import { itemOf } from '../../src/sim/mate-gear.ts';
import { sanitizeV4 } from '../../src/save/migrate.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { makeItem } from '../../src/sim/items.ts';
import type { Item, Role } from '../../src/sim/types.ts';

/*
 * A caster's wand (Classic's Shoot, 2026-11-07): a wand class (Priest, Mage, Warlock) with a wand in the ranged slot fires it between
 * its casts, in the wand's own school and at its speed; it never swings its melee weapon at range, wand or not; the hybrids that
 * heal keep their swing; a healer wands only while nobody needs a heal. The wand's school is the dump's dmg_type1, on the item.
 */

const SUMMONER = 'item:5245'; // 35-66, 1.8 s, arcane

/** A person of a class at a level wearing only the wand (or nothing), built as the game builds a hero. */
function caster(cls: string, role: Role, wand: string | null, level = 40): Unit {
  const g = game(1, { cls, race: RACE_OF[cls], level, equipment: wand ? { ranged: itemOf(CONTENT, 'Wanda', wand) as NonNullable<ReturnType<typeof itemOf>> } : {} });
  return heroUnit(CONTENT, g.player, { role }, rotationFor(cls, role, level), {});
}

const shots = (f: ReturnType<typeof fightOf>, by: string) =>
  f.log.filter((r) => r.by === by && r.spell === 0 && ['hit', 'crit', 'glance', 'crush', 'block', 'miss', 'dodge', 'parry'].includes(r.kind));

describe('the wand item', () => {
  it('every wand of the world carries the school the dump gives it, and no other weapon does', () => {
    const wands = Object.values(CONTENT.items).filter((i) => i.kind === 'wand');
    expect(wands.length).toBeGreaterThan(50);
    for (const w of wands) expect(w.dmg?.school, w.name).toBeDefined();
    expect(CONTENT.items[SUMMONER].dmg?.school).toBe('arcane');
    for (const i of Object.values(CONTENT.items)) if (i.kind !== 'wand') expect(i.dmg?.school, i.name).toBeUndefined();
  });

  it('a save keeps a wand’s school and drops a bad one', () => {
    const wand = { ...CONTENT.items[SUMMONER], count: 1 };
    const save = defaultSave(CONTENT);
    const ok = sanitizeV4({ ...save, bag: [wand] } as never, save, CONTENT);
    expect(ok.bag[0]?.dmg?.school).toBe('arcane');
    const bad = sanitizeV4({ ...save, bag: [{ ...wand, dmg: { ...wand.dmg, school: 'plasma' } }] } as never, save, CONTENT);
    expect(bad.bag[0]?.dmg?.school).toBeUndefined();
  });
});

describe('a procedural wand’s school', () => {
  const SRC = { minLevel: 38, maxLevel: 40, itemSuffixes: Array.from({ length: 40 }, (_, i) => `n°${i}`) };
  const wands = (content = CONTENT, seed = 7, n = 1500): Item[] => {
    const r = new Rng(seed);
    const out: Item[] = [];
    for (let i = 0; i < n; i++) {
      const it = makeItem(r, content, 'blue', SRC);
      if (it.kind === 'wand') out.push(it);
    }
    return out;
  };

  it('takes one of the five schools from its name, the same each time, and keeps it through a save', () => {
    const ws = wands();
    expect(ws.length).toBeGreaterThan(5);
    const five = ['fire', 'frost', 'shadow', 'arcane', 'nature'];
    for (const w of ws) expect(five, w.name).toContain(w.dmg?.school);
    expect(new Set(ws.map((w) => w.dmg!.school)).size).toBeGreaterThan(2);
    const again = wands();
    expect(again.map((w) => w.dmg!.school)).toEqual(ws.map((w) => w.dmg!.school));
    const save = defaultSave(CONTENT);
    const back = sanitizeV4({ ...save, bag: ws.slice(0, 3).map((w) => ({ ...w, count: 1 })) } as never, save, CONTENT);
    expect(back.bag.map((b) => b.dmg?.school)).toEqual(ws.slice(0, 3).map((w) => w.dmg!.school));
  });

  it('draws nothing: the next draw is the same without the field', () => {
    const bare = cloneContent();
    for (const b of bare.itemBases) delete b.schools;
    const a = new Rng(11);
    const b = new Rng(11);
    for (let i = 0; i < 100; i++) {
      makeItem(a, CONTENT, 'green', SRC);
      makeItem(b, bare, 'green', SRC);
      expect(a.next()).toBe(b.next());
    }
  });

  it('a priest shoots it in its school', () => {
    const w = wands()[0];
    const g = game(1, { cls: 'Prêtre', race: RACE_OF['Prêtre'], level: 40, equipment: { ranged: { ...w } } });
    const p = heroUnit(CONTENT, g.player, { role: 'dps' }, rotationFor('Prêtre', 'dps', 40), {});
    expect(p.stats.ranged?.school).toBe(w.dmg!.school);
    const f = fightOf([p], [dummy(40)], 3);
    f.advance(30_000);
    const s = shots(f, p.id);
    expect(s.length).toBeGreaterThan(2);
    for (const r of s) expect(r.school).toBe(w.dmg!.school);
  });
});

describe('a wand class at range', () => {
  it('a mage with a wand shoots between its casts, in the wand’s school and at its speed, and never swings his staff', () => {
    const m = caster('Mage', 'dps', SUMMONER);
    expect(m.autoMelee).toBe(false);
    expect(m.stats.ranged).toMatchObject({ school: 'arcane', wand: true, speedMs: 1800 });
    expect(wanding(m)).toBe(true);
    const f = fightOf([m], [dummy(40)], 3);
    f.advance(60_000);
    const s = shots(f, m.id);
    expect(s.length).toBeGreaterThan(3);
    for (const r of s) expect(r.school).toBe('arcane');
    // (The shots are a chain at the wand's speed: never two closer than that.)
    for (let i = 1; i < s.length; i++) expect(s[i].t - s[i - 1].t).toBeGreaterThanOrEqual(1800 - 1);
    // Its damage is the wand's, 35-66 before the table, the foe's resistance and the talents.
    const hits = s.filter((r) => r.kind === 'hit');
    for (const r of hits) expect(r.amount!).toBeGreaterThanOrEqual(35 * 0.5);
    for (const r of hits) expect(r.amount!).toBeLessThanOrEqual(66 * 1.2);
  });

  it('the wand stops during a cast and goes on after it', () => {
    const m = caster('Mage', 'dps', SUMMONER);
    const f = fightOf([m], [dummy(40)], 5);
    f.advance(60_000);
    const s = shots(f, m.id).map((r) => r.t);
    const casts = f.log.filter((r) => r.kind === 'cast' && r.by === m.id).map((r) => ({ t: r.t, end: r.t + (CONTENT.spells[r.spell]?.castMs ?? 0) })).filter((c) => c.end > c.t);
    expect(casts.length).toBeGreaterThan(3);
    // No shot lands inside a timed cast...
    for (const c of casts) for (const t of s) expect(t > c.t && t < c.end, `a shot at ${t} inside the cast ${c.t}-${c.end}`).toBe(false);
    // ...and the chain goes on once one is over.
    expect(casts.some((c) => s.some((t) => t >= c.end && t < c.end + 2500))).toBe(true);
  });

  it('a mage without a wand stands and casts: not one white blow', () => {
    const m = caster('Mage', 'dps', null);
    expect(m.autoMelee).toBe(false);
    expect(m.stats.ranged).toBeNull();
    expect(wanding(m)).toBe(false);
    const f = fightOf([m], [dummy(40)], 3);
    f.advance(40_000);
    expect(shots(f, m.id)).toEqual([]);
    expect(f.log.some((r) => r.by === m.id && r.kind === 'cast')).toBe(true);
  });

  it('a warlock and a priest of the damage role shoot their wand too, and the shaman of the damage role swings (melee, with a weapon imbue)', () => {
    for (const cls of ['Démoniste', 'Prêtre'] as const) {
      const u = caster(cls, 'dps', SUMMONER);
      expect(u.autoMelee, cls).toBe(false);
      expect(wanding(u), cls).toBe(true);
    }
    expect(caster('Chaman', 'dps', null).autoMelee).toBe(true);
    // (The hybrids that heal, and the melee classes, keep their swing: the solo hero levels on it.)
    expect(caster('Paladin', 'heal', null).autoMelee).toBe(true);
    expect(caster('Chaman', 'heal', null).autoMelee).toBe(true);
    expect(caster('Druide', 'heal', null).autoMelee).toBe(true);
    expect(caster('Guerrier', 'dps', null).autoMelee).toBe(true);
  });

  it('a hunter keeps his bow and a wand is not his', () => {
    const h = caster('Chasseur', 'dps', SUMMONER);
    expect(h.stats.ranged).toBeNull();
    expect(wanding(h)).toBe(false);
  });
});

describe('a healer’s wand', () => {
  it('waits while someone needs a heal, and shoots when nobody does', () => {
    const p = caster('Prêtre', 'heal', SUMMONER);
    // (No heal to cast, so that only the wand can move: the hold is the rule's, not the rotation's.)
    p.rotation = [];
    p.healer = false;
    const tank = inert(mate('Guerrier', 40, 'tank', 'Tk'));
    tank.hp = tank.stats.hpMax * 0.5;
    const hurt = fightOf([tank, p], [dummy(40)], 2);
    hurt.advance(20_000);
    expect(shots(hurt, p.id)).toEqual([]);

    const p2 = caster('Prêtre', 'heal', SUMMONER);
    p2.rotation = [];
    p2.healer = false;
    const whole = fightOf([inert(mate('Guerrier', 40, 'tank', 'Tk')), p2], [dummy(40)], 2);
    whole.advance(20_000);
    expect(shots(whole, p2.id).length).toBeGreaterThan(3);
  });
});

describe('the melee classes and the forms', () => {
  it('a druid in cat form still swings his weapon, in the physical school', () => {
    const d = hero('Druide', 40, 'dps');
    expect(d.form).toBe('cat');
    expect(d.autoMelee).toBe(true);
    const f = fightOf([d], [dummy(40)], 4);
    f.advance(20_000);
    const s = shots(f, d.id);
    expect(s.length).toBeGreaterThan(3);
    for (const r of s) expect(r.school).toBe('physical');
  });
});

describe('the estimate', () => {
  it('counts the wand as a caster’s white and nothing for a staff he does not swing', () => {
    const foe = dummy(40, { armor: 1000 });
    const withWand = profile(caster('Mage', 'dps', SUMMONER), foe);
    const without = profile(caster('Mage', 'dps', null), foe);
    expect(without.white).toBe(0);
    expect(withWand.white).toBeGreaterThan(0);
    // A cast in progress holds the wand back: the share of the time the rotation casts is not shot.
    const bare = profile(Object.assign(caster('Mage', 'dps', SUMMONER), { rotation: [] }), foe);
    expect(bare.white).toBeGreaterThan(withWand.white);
    // The wand's damage is the arcane share that the armor does not cut: 50.5 / 1.8 s at most, over the table's misses.
    expect(bare.white).toBeLessThan(((35 + 66) / 2 / 1.8) * 1.5);
  });
});

describe('an enemy player', () => {
  it('a mage of the other side shoots his wand by the same rule', () => {
    const e = mate('Mage', 40, 'dps', 'Foeman', null, undefined, { side: 'foe', id: 'foeman' });
    const wand = e.stats.ranged;
    expect(wand?.wand, 'the generated mage carries a wand').toBe(true);
    expect(e.autoMelee).toBe(false);
    const tank = mate('Guerrier', 40, 'tank', 'Tk');
    const f = fightOf([tank], [e], 6);
    f.advance(60_000);
    const s = shots(f, e.id);
    expect(s.length).toBeGreaterThan(0);
    for (const r of s) expect(r.school).toBe(wand!.school);
  });
});

describe('the mates’ wands', () => {
  it('most casters of the wand classes carry one from the level the pool has them', () => {
    const rows: string[] = [];
    for (const cls of ['Mage', 'Prêtre', 'Démoniste']) {
      for (const level of [20, 40, 60]) {
        let n = 0;
        for (let i = 0; i < 40; i++) if (mate(cls, level, cls === 'Prêtre' ? 'heal' : 'dps', `W${i}`).stats.ranged?.wand) n++;
        rows.push(`${cls} ${level}: ${n}/40`);
        expect(n, `${cls} ${level}`).toBeGreaterThan(20);
      }
    }
    expect(rows.length).toBe(9);
  });
});

