import { describe, expect, it } from 'vitest';
import type { CreatureCast, CreatureDef } from '../../src/content/types.ts';
import { creatureUnit } from '../../src/sim/combat/index.ts';
import { castPool } from '../../src/sim/combat/ai.ts';
import { mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { boss, cast, castTimes, contentWith, fightIn, playTo, spell, strike } from './helpers/area.ts';

/*
 * Every creature casts what the dump's AI makes it cast and nothing else (2026-11-07). The new conditions of a cast (a chance per firing,
 * the victim's life, the victim casting, a hurt friend, a mana window) on synthetic creatures, then a few well-known creatures of the real
 * world. The bar of spells (creature_template_spells, which the core never reads) is gone from the world.
 */

const tank = () => mate('Guerrier', 60, 'tank', 'Tank');
const single = () => spell([strike()]);
const one = (entry: number): CreatureDef => CONTENT.creatures[`npc:${entry}`];
const nameOf = (id: number): string => CONTENT.spells[id]?.name ?? '';

describe('a chance per firing (EventAI event_chance on a repeating event)', () => {
  const casts = (fire: number | undefined, seed: number): number => {
    const s = single();
    const b = boss([cast(s, { initial: [1000, 1000], repeat: [1000, 1000], ...(fire ? { fire } : {}) })]);
    const f = fightIn(contentWith(s), [tank()], [b], seed);
    playTo(f, 41_000);
    return castTimes(f, 'boss', s.id).length;
  };

  it('is rolled each time the event fires: about that share of the firings cast, and the same seed replays', () => {
    expect(casts(undefined, 1)).toBe(41);
    const runs = [1, 2, 3, 4, 5, 6].map((seed) => casts(40, seed));
    for (const n of runs) {
      expect(n).toBeGreaterThanOrEqual(8);
      expect(n).toBeLessThanOrEqual(26);
    }
    expect(new Set(runs).size).toBeGreaterThan(1);
    expect(casts(40, 3)).toBe(runs[2]);
  });

  it('a failed roll costs the timer, not the gcd: the next ready entry still casts at that moment', () => {
    const [a, b2] = [single(), single()];
    // `a` never succeeds its roll at fire 1 for the first seconds; `b2` is ready at the same time and goes at once.
    let early = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const bs = boss([cast(a, { initial: [500, 500], repeat: [100_000, 100_000], fire: 1 }), cast(b2, { initial: [500, 500], repeat: [100_000, 100_000] })]);
      const f = fightIn(contentWith(a, b2), [tank()], [bs], seed);
      playTo(f, 3000);
      if (castTimes(f, 'boss', b2.id)[0] === 500) early++;
    }
    expect(early).toBe(12);
  });
});

describe('the conditions on the victim, the friends and the mana', () => {
  it('an execute (targetHp) waits for the victim’s life to fall in its window', () => {
    const s = single();
    const run = (hpPct: number): number => {
      const t = tank();
      const b = boss([cast(s, { initial: [1000, 1000], repeat: [2000, 2000], targetHp: [0, 20] })]);
      b.threat.set(t.id, 1e12);
      t.hp = (t.stats.hpMax * hpPct) / 100;
      const f = fightIn(contentWith(s), [t], [b], 1);
      playTo(f, 6000);
      return castTimes(f, 'boss', s.id).length;
    };
    expect(run(60)).toBe(0);
    expect(run(15)).toBeGreaterThanOrEqual(1);
  });

  it('a creature’s own interrupt (whenCasting) is cast only while the victim casts', () => {
    const s = single();
    const run = (casting: boolean): number => {
      const t = tank();
      const b = boss([cast(s, { initial: [1000, 1000], repeat: [2000, 2000], whenCasting: true })]);
      b.threat.set(t.id, 1e12);
      if (casting) t.casting = { spell: s, target: b.id, until: 1e9, start: 0, full: 1e9 };
      const f = fightIn(contentWith(s), [t], [b], 1);
      playTo(f, 5000);
      return castTimes(f, 'boss', s.id).length;
    };
    expect(run(false)).toBe(0);
    expect(run(true)).toBeGreaterThanOrEqual(1);
  });

  it('a heal on a hurt friend (allyHurt) goes to the friend who misses the most, and only past what is missing', () => {
    const s = single();
    const run = (missing: number, percent?: true) => {
      const healer = boss([cast(s, { initial: [1000, 1000], repeat: [4000, 4000], target: 'ally', allyHurt: { missing, ...(percent ? { percent } : {}) } })], {}, 'healer');
      const hurt = boss(null, {}, 'hurt');
      healer.hp = healer.stats.hpMax;
      hurt.stats.hpMax = hurt.base.hpMax = 1e9;
      hurt.hp = 6e8;
      const t = tank();
      const f = fightIn(contentWith(s), [t], [healer, hurt], 1);
      playTo(f, 5000);
      return f.log.filter((r) => r.kind === 'cast' && r.by === 'healer' && r.spell === s.id).map((r) => r.to);
    };
    expect(run(3e8)).toEqual(['hurt', 'hurt']);
    expect(run(5e8)).toEqual([]);
    expect(run(30, true)).toEqual(['hurt', 'hurt']);
    expect(run(50, true)).toEqual([]);
  });

  it('a cast with a mana window (mana) waits for the creature’s mana to be in it; a creature with no mana never casts it', () => {
    const s = single();
    const run = (manaPct: number, manaMax = 100): number => {
      const b = boss([cast(s, { initial: [1000, 1000], repeat: [2000, 2000], mana: [0, 30] })]);
      b.manaMax = manaMax;
      b.mana = (manaMax * manaPct) / 100;
      const f = fightIn(contentWith(s), [tank()], [b], 1);
      playTo(f, 4000);
      return castTimes(f, 'boss', s.id).length;
    };
    expect(run(90)).toBe(0);
    expect(run(20)).toBeGreaterThanOrEqual(1);
    expect(run(20, 0)).toBe(0);
  });

  it('a buff missing on friends (ifMissing on an ally) reaches every friend that lacks it, not only the weakest', () => {
    const s = spell([{ kind: 'aura', aura: 'stat', target: 'self', min: 1, max: 1, perLevel: 0 } as never]);
    const a = boss([cast(s, { target: 'ally', ifMissing: true })], {}, 'a');
    const b = boss(null, {}, 'b');
    const f = fightIn(contentWith(s), [tank()], [a, b], 1);
    const entry = a.ai!.casts![0];
    expect(castPool(a, f, entry).map((u) => u.id).sort()).toEqual(['a', 'b']);
  });
});

describe('the bar of spells is gone: a creature casts its casts', () => {
  it('a creature with no casts has no AI, and the world’s creatures hold no bar', () => {
    const quiet = creatureUnit(CONTENT, { ...one(116), casts: null }, 9, { id: 'q' });
    expect(quiet.ai).toBeUndefined();
    for (const c of Object.values(CONTENT.creatures)) expect('spells' in c, c.id).toBe(false);
  });
});

describe('creatures of the real world', () => {
  const cast0 = (c: CreatureDef, spell: number): CreatureCast => c.casts!.find((x) => x.spell === spell)!;

  it('the Defias Bandit kicks (Snap Kick, 65 % of the firings every 5-9 s)', () => {
    const c = one(116);
    expect(c.name).toBe('Defias Bandit');
    expect(nameOf(8646)).toBe('Snap Kick');
    expect(cast0(c, 8646)).toMatchObject({ target: 'victim', fire: 65, initial: [4000, 7000], repeat: [5000, 9000] });
  });

  it('the Bloodscalp Warrior shield-bashes a victim who casts', () => {
    const c = one(587);
    expect(c.name).toBe('Bloodscalp Warrior');
    expect(nameOf(11972)).toBe('Shield Bash');
    expect(cast0(c, 11972)).toMatchObject({ target: 'victim', whenCasting: true, repeat: [15000, 20000] });
  });

  it('the Redridge Mystic heals a friend who misses 550 life, and the Shadowhide Slayer executes under 20 %', () => {
    expect(cast0(one(430), 547)).toMatchObject({ target: 'ally', allyHurt: { missing: 550 } });
    expect(nameOf(7160)).toBe('Execute');
    expect(cast0(one(431), 7160)).toMatchObject({ target: 'victim', targetHp: [0, 20], once: true });
  });

  it('the Defias Pillager keeps its Frost Armor up (an aura missing on itself); a Mo’grosh Shaman bloodlusts a friend who lacks it', () => {
    expect(cast0(one(589), 12544)).toMatchObject({ target: 'self', ifMissing: true, repeat: [15000, 30000] });
    expect(cast0(one(1181), 3229)).toMatchObject({ target: 'ally', ifMissing: true, fire: 60 });
  });

  it('a Defias Bandit fights a tank and casts its Snap Kick on its own timers', () => {
    const t = mate('Guerrier', 9, 'tank', 'Tank');
    const b = creatureUnit(CONTENT, one(116), 9, { id: 'bandit' });
    b.hp = b.stats.hpMax = b.base.hpMax = 1e9;
    const times = [1, 2, 3, 4, 5, 6].flatMap((seed) => {
      const f = fightIn(CONTENT, [mate('Guerrier', 9, 'tank', 'Tank')], [creatureUnit(CONTENT, { ...one(116), hp: [1e9, 1e9] }, 9, { id: 'bandit' })], seed);
      playTo(f, 40_000);
      return castTimes(f, 'bandit', 8646);
    });
    expect(t.alive && b.alive).toBe(true);
    expect(times.length).toBeGreaterThan(6);
    for (const x of times) expect(x).toBeGreaterThanOrEqual(4000);
  });

  it('most creatures of the zones now cast something, and the boss lists and the ranged creatures are as they were', () => {
    const zoneEntries = [...new Set(CONTENT.zones.flatMap((z) => z.mobs.map((m) => m.id.replace(/@.*/, ''))))];
    const casting = zoneEntries.filter((e) => CONTENT.creatures[e].casts?.length);
    expect(casting.length).toBeGreaterThan(1800);
    expect(Object.values(CONTENT.creatures).filter((c) => c.ranged).length).toBe(542); // 541 before Alterac Valley (#236: Captain Balinda Stonehearth); 537 before the re-import of 2026-12-02 (the Death's Head Priest, Dark Iron Ambassador, Mad Servant and Razorfen Beastmaster join the world), 536 before the bosses' linked adds (a caster joins the world with the bosses' linked adds, the Obsidian Eradicator leaves with Skeram's), 529 before the routes’ packs at their entry radius (2026-11-24: Blackrock Depths, Scholomance, Stratholme and the raids pull more of the dump’s spawns), 521 before the authored instance routes (issue #231: their steps pull casters the automatic packs left out, the trash no step reaches left the world), 522 before issue #168 (Ulathek, a quest creature of the two silithid quests left out), 533 before issue #81: 11 strays (levels 24 to 61 in zones of 1 to 45) left the zones
  });
});
