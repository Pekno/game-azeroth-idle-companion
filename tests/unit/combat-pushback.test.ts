import { describe, expect, it, vi } from 'vitest';
import { refresh, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { meleeTable } from '../../src/sim/combat/table.ts';
import { pushable, pushbackMs, pushbackResist, resisted } from '../../src/sim/combat/pushback.ts';
import { compileTalents } from '../../src/sim/combat/mods.ts';
import type { SpellDef, TalentDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { Rng } from '../../src/sim/rng.ts';
import { simulate } from '../../src/sim/headless.ts';
import { OFFLINE_PILOT } from '../../src/sim/offline.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dummy, fightOf, hero, mate, rankOf } from './helpers/combat.ts';
import { dollOf } from './helpers/gear.ts';
import { withTalents } from './helpers/talents.ts';

/* Spell pushback (CMaNGOS `Spell::Delayed` / `DelayedChannel`): the hits are dealt by hand, on an idle caster's cast. */

/** A blow dealt past the tables and the armor. */
type Kind = 'hit' | 'periodic' | 'melee';
const blow = (f: Fight, by: Unit, to: Unit, amount = 10, kind: Kind = 'hit'): void => {
  (f as unknown as { strike(...a: unknown[]): number }).strike(by, to, amount, 'physical', 0, kind, false, false, true);
};

/** A caster who starts nothing of their own, against a dummy that never swings. */
function setup(spell: SpellDef, o: { caster?: Unit } = {}) {
  const u = o.caster ?? hero('Mage', 60);
  u.rotation = [];
  const d = dummy(60);
  const f = fightOf([u], [d]);
  f.advance(1000);
  const t0 = f.now;
  f.castNow(u, spell, d);
  d.idle = true;
  // What the cast did to the dummy (ids differ from the cast's for a triggered missile): `periodic` for a ground spell's ticks.
  const landed = (kinds = ['hit', 'crit', 'miss', 'resist']) => f.log.filter((r) => r.t > t0 && r.by === u.id && r.to === d.id && kinds.includes(r.kind));
  return { f, u, d, t0, landed };
}

/** A 3 s Fireball: the rank's own numbers, its cast time set. */
const slow = (): SpellDef => ({ ...rankOf('Mage', 'Fireball'), id: 990_001, castMs: 3000 });

/** When the cast lands: the time of the first damage record of the spell. */
function landedAt(s: ReturnType<typeof setup>): number[] {
  s.f.advance(s.t0 + 20_000);
  return s.landed().map((r) => r.t - s.t0);
}

describe('a cast pushed back', () => {
  it('a 3 s cast hit at 1.2 s ends at 4 s and lands once', () => {
    const s = setup(slow());
    expect(s.u.casting?.full).toBe(3000);
    s.f.advance(s.t0 + 1200);
    blow(s.f, s.d, s.u);
    expect(s.u.casting?.until).toBe(s.t0 + 4000);
    s.f.advance(s.t0 + 3999);
    expect(s.u.casting).not.toBeNull();
    expect(s.landed()).toHaveLength(0);
    expect(landedAt(s)).toEqual([4000]);
  });

  it('is never left with more to go than its full time', () => {
    const s = setup(slow());
    s.f.advance(s.t0 + 200);
    blow(s.f, s.d, s.u);
    expect(s.u.casting?.until).toBe(s.t0 + 3200);
    expect(landedAt(s)).toEqual([3200]);
  });

  it('two hits add 1 s, then 0.8 s', () => {
    const s = setup(slow());
    s.f.advance(s.t0 + 1200);
    blow(s.f, s.d, s.u);
    s.f.advance(s.t0 + 2000);
    blow(s.f, s.d, s.u);
    expect(landedAt(s)).toEqual([4800]);
  });

  it('a delay the cap swallows still counts in the series', () => {
    const s = setup(slow());
    s.f.advance(s.t0 + 200);
    blow(s.f, s.d, s.u);
    s.f.advance(s.t0 + 1500);
    blow(s.f, s.d, s.u);
    expect(s.u.casting?.until).toBe(s.t0 + 4000);
  });

  it('six hits add 1000, 800, 600, 400, 200 and 200 ms; the next cast starts the series again', () => {
    expect([0, 1, 2, 3, 4, 5, 20].map(pushbackMs)).toEqual([1000, 800, 600, 400, 200, 200, 200]);
    const s = setup({ ...slow(), castMs: 10_000 });
    const ends = [1500, 2500, 3500, 4000, 4500, 5000].map((at) => {
      s.f.advance(s.t0 + at);
      blow(s.f, s.d, s.u);
      return s.u.casting!.until - s.t0;
    });
    expect(ends).toEqual([11_000, 11_800, 12_400, 12_800, 13_000, 13_200]);
    expect(landedAt(s)).toEqual([13_200]);
    s.d.idle = false;
    s.f.castNow(s.u, slow(), s.d);
    s.f.advance(s.f.now + 1500);
    const until = s.u.casting!.until;
    blow(s.f, s.d, s.u);
    expect(s.u.casting!.until - until).toBe(1000);
  });

  it('a talent’s resist, with the auras’ added to it, is a chance capped at 100 %: at 100 nothing is ever delayed', () => {
    const c = structuredClone(withTalents());
    const def: TalentDef = { id: 9300, tab: 9004, tier: 0, col: 3, name: 'Test Focus', icon: 'ability_rogue_ambush', ranks: [99_300], fx: [{ k: 'mod', op: 'pushbackResist', fam: 99, mask: '1', v: [70] }] };
    c.talents[def.id] = def;
    const spell: SpellDef = { ...slow(), id: 990_002, family: 99, familyFlags: '1' };
    const caster = () => hero('Mage', 60, 'dps', [], 'hero', { content: c, talentSet: compileTalents(c, 'Mage', { [def.id]: 1 }) });
    const u = caster();
    refresh(u);
    expect(pushbackResist(u, spell)).toBe(70);
    // The modifier is for its family only.
    expect(pushbackResist(u, slow())).toBe(0);
    u.stats.pushbackResist = 20;
    expect(pushbackResist(u, spell)).toBe(90);
    u.stats.pushbackResist = 45;
    expect(pushbackResist(u, spell)).toBe(100);
    const sure = caster();
    const s = setup(spell, { caster: sure });
    refresh(sure);
    sure.stats.pushbackResist = 30;
    s.f.advance(s.t0 + 1200);
    for (let i = 0; i < 50; i++) blow(s.f, s.d, s.u);
    expect(s.u.casting?.until).toBe(s.t0 + 3000);
    expect(s.u.casting?.pushbacks).toBeUndefined();
    expect(landedAt(s)).toEqual([3000]);
  });

  it('a 70 % resist lets about 30 % of the hits delay, the others pushing nothing, over many seeds', () => {
    let pushed = 0;
    const seeds = 1000;
    for (let seed = 1; seed <= seeds; seed++) {
      const u = hero('Mage', 60);
      u.rotation = [];
      const d = dummy(60);
      const f = fightOf([u], [d], seed, false);
      f.advance(1000);
      f.castNow(u, slow(), d);
      d.idle = true;
      f.advance(f.now + 1200);
      u.stats.pushbackResist = 70;
      const { until } = u.casting!;
      blow(f, d, u);
      if (u.casting!.until === until) continue;
      expect(u.casting!.until - until).toBe(1000);
      pushed++;
    }
    expect(pushed / seeds).toBeGreaterThan(0.26);
    expect(pushed / seeds).toBeLessThan(0.34);
  });

  it('the resist is rolled on a side stream: the fight’s own stays where it was', () => {
    const s = setup(slow());
    const { rng } = s.f as unknown as { rng: Rng };
    s.u.stats.pushbackResist = 50;
    s.f.advance(s.t0 + 1200);
    const next = vi.spyOn(rng, 'next');
    const before = rng.state;
    (s.f as unknown as { pushback(u: Unit): void }).pushback(s.u);
    expect(rng.state).toBe(before);
    expect(next).not.toHaveBeenCalled();
    // And a unit with no resist draws nothing at all.
    const none = new Rng(1);
    expect(resisted(0, none)).toBe(false);
    expect(none.state).toBe(new Rng(1).state);
  });

  it('a creature, a pet and a totem are never pushed; an enemy player is', () => {
    expect(pushable(dummy(60))).toBe(false);
    expect(pushable({ kind: 'pet' } as Unit)).toBe(false);
    expect(pushable({ kind: 'totem' } as Unit)).toBe(false);
    const enemy = mate('Mage', 60, 'dps', 'Enemy', null, undefined, { side: 'foe' });
    expect(enemy.kind).toBe('mate');
    expect(pushable(enemy)).toBe(true);
    const s = setup(slow());
    const mob = dummy(60, { id: 'mob' });
    mob.casting = { spell: slow(), target: s.u.id, until: s.f.now + 1000, start: s.f.now, full: 3000 };
    blow(s.f, s.u, mob);
    expect(mob.casting.until).toBe(s.f.now + 1000);
  });

  it('a DoT tick, a blow of nothing, one all absorbed and a steady spell push nothing', () => {
    const s = setup(slow());
    s.f.advance(s.t0 + 1200);
    blow(s.f, s.d, s.u, 10, 'periodic');
    blow(s.f, s.d, s.u, 0);
    const shield = { kind: 'absorb', amount: 1000, stacks: 1, school: 'physical', spell: rankOf('Prêtre', 'Power Word: Shield'), id: 17, by: s.u.id };
    s.u.auras.push(shield as never);
    blow(s.f, s.d, s.u, 10);
    s.u.auras.length = 0;
    expect(s.u.casting?.until).toBe(s.t0 + 3000);

    const st = setup({ ...slow(), steady: true });
    st.f.advance(st.t0 + 1200);
    blow(st.f, st.d, st.u);
    expect(st.u.casting?.until).toBe(st.t0 + 3000);
  });
});

describe('a swing that does not land', () => {
  /** The dummy's white blow, its one table roll forced to the middle of an outcome's bucket. */
  function swung(want: 'miss' | 'dodge' | 'hit') {
    const s = setup(slow());
    s.d.stats.mainHand = { min: 50, max: 50, speedMs: 2000 };
    s.f.advance(s.t0 + 1200);
    const t = meleeTable(s.d, s.u, { white: true });
    const roll = { miss: t.miss / 2, dodge: (t.miss + t.dodge) / 2, hit: 0.999_999 }[want];
    const { rng } = s.f as unknown as { rng: { next(): number } };
    vi.spyOn(rng, 'next').mockReturnValueOnce(roll);
    (s.f as unknown as { whiteSwing(...a: unknown[]): void }).whiteSwing(s.d, s.u, 'main');
    expect(s.f.log.filter((r) => r.t === s.f.now && r.by === s.d.id && r.to === s.u.id).map((r) => r.kind)).toContain(want);
    return (s.u.casting?.until ?? 0) - s.t0;
  }

  it('a miss or a dodge pushes nothing, where the same swing landed does', () => {
    expect(swung('miss')).toBe(3000);
    expect(swung('dodge')).toBe(3000);
    expect(swung('hit')).toBe(4000);
  });
});

describe('a channel cut short', () => {
  const missiles = () => rankOf('Mage', 'Arcane Missiles');
  const blizzard = () => rankOf('Mage', 'Blizzard');
  const holds = (s: ReturnType<typeof setup>, spell: SpellDef) => [s.u, s.d].some((x) => x.auras.some((a) => a.spell === spell));

  it('a hit takes a second off, the auras come off at the new end and the later ticks are lost', () => {
    const spell = missiles();
    const whole = setup(spell);
    whole.f.advance(whole.t0 + 20_000);
    const s = setup(spell);
    s.f.advance(s.t0 + 500);
    blow(s.f, s.d, s.u);
    const end = s.t0 + spell.channelMs! - 1000;
    expect(s.u.casting?.until).toBe(end);
    s.f.advance(end - 1);
    expect(holds(s, spell)).toBe(true);
    s.f.advance(end);
    expect(s.u.casting).toBeNull();
    expect(holds(s, spell)).toBe(false);
    s.f.advance(s.t0 + 20_000);
    expect(whole.landed()).toHaveLength(5);
    expect(s.landed()).toHaveLength(4);
  });

  it('six hits take off the same 1000, 800, 600, 400, 200 and 200 ms as they add to a cast', () => {
    const s = setup(blizzard());
    s.f.advance(s.t0 + 500);
    const ends = Array.from({ length: 6 }, () => {
      blow(s.f, s.d, s.u);
      return s.u.casting!.until - s.t0;
    });
    expect(ends).toEqual([7000, 6200, 5600, 5200, 5000, 4800]);
  });

  it('the caster’s own blow (a reflected missile) takes nothing off their channel, where it still delays their cast', () => {
    const spell = missiles();
    const s = setup(spell);
    s.f.advance(s.t0 + 500);
    blow(s.f, s.u, s.u);
    expect(s.u.casting?.until).toBe(s.t0 + spell.channelMs!);
    expect(s.u.casting?.pushbacks).toBeUndefined();

    const cast = setup(slow());
    cast.f.advance(cast.t0 + 1200);
    blow(cast.f, cast.u, cast.u);
    expect(cast.u.casting?.until).toBe(cast.t0 + 4000);
  });

  it('a tick due at the new end still lands', () => {
    const spell = blizzard();
    const s = setup(spell);
    s.f.advance(s.t0 + 500);
    blow(s.f, s.d, s.u);
    expect(s.u.casting?.until).toBe(s.t0 + 7000);
    s.f.advance(s.t0 + 20_000);
    expect(s.landed(['periodic', 'resist']).map((r) => r.t - s.t0)).toEqual([1000, 2000, 3000, 4000, 5000, 6000, 7000]);
  });

  it('an unshortened channel keeps its tick count', () => {
    const s = setup(blizzard());
    s.f.advance(s.t0 + 20_000);
    expect(s.landed(['periodic', 'resist']).map((r) => r.t - s.t0)).toEqual([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000]);
  });

  it('cancelled on its last instant, an unshortened channel plays no tick as its auras come off', () => {
    const s = setup(blizzard());
    s.f.advance(s.t0 + 7999);
    const f = s.f as unknown as { now: number; cancelCast(u: Unit): void };
    f.now = s.t0 + 8000;
    f.cancelCast(s.u);
    expect(holds(s, blizzard())).toBe(false);
    expect(s.landed(['periodic', 'resist'])).toHaveLength(7);
  });

  it('hit until nothing is left, it ends at once', () => {
    const spell = missiles();
    // 4500 ms left at the first hit, and 13 hits take off 1000 + 800 + 600 + 400 + 9 × 200 = 4600.
    expect(spell.channelMs).toBe(5000);
    const s = setup(spell);
    s.f.advance(s.t0 + 500);
    for (let i = 0; i < 13; i++) blow(s.f, s.d, s.u);
    expect(s.u.casting?.until).toBe(s.f.now);
    s.f.advance(s.f.now);
    expect(s.u.casting).toBeNull();
    expect(holds(s, spell)).toBe(false);
  });
});

/** A level 14 mage alone in Westfall, with fights ahead of them. (Seed 32: with the pull from range, #576, seed 31 dies, and only the offline pilot releases.) */
function westfall(): Game {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' });
  const g = new Game({ content: CONTENT, seed: 32, combatLog: true, save: { ...save, level: 14, zone: 'zone:40', equipment: dollOf(CONTENT, 'Mage', 14, 'green') } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.takeEvents();
  return g;
}

/** The hero's casts in the zone's fights that a hit pushed back and that still landed, as their records tell it. */
function pushedCasts(g: Game, tick: () => void, ms: number): { at: number; spell: number; took: number; full: number }[] {
  const out = new Map<string, { at: number; spell: number; took: number; full: number }>();
  let open: { f: Fight; c: NonNullable<Unit['casting']> } | null = null;
  for (let t = 0; t < ms; t += CONFIG.tickMs) {
    tick();
    g.takeEvents();
    if (open && open.f.now >= open.c.until) {
      const { f, c } = open;
      const said = (kinds: string[], at: number) => f.log.some((r) => r.t === at && r.by === 'hero' && r.to === c.target && kinds.includes(r.kind));
      if (said(['cast'], c.start) && said(['hit', 'crit', 'miss', 'resist'], c.until))
        out.set(`${g.time}:${c.spell.id}`, { at: c.start, spell: c.spell.id, took: c.until - c.start, full: c.full });
      open = null;
    }
    const f = g.zone.fight?.combat;
    const c = f?.units.get('hero')?.casting;
    // Only a hit can leave a cast longer than its full time.
    if (f && c && !c.channel && c.until - c.start > c.full) open = { f, c };
  }
  return [...out.values()];
}

it('an absence pushes a cast back as a watched fight does', () => {
  const away = westfall();
  const live = westfall();
  const gone = pushedCasts(away, () => simulate(away, CONFIG.tickMs, OFFLINE_PILOT), 5 * 60_000);
  const watched = pushedCasts(live, () => live.advance(CONFIG.tickMs), 5 * 60_000);
  expect(gone.length).toBeGreaterThan(0);
  expect(gone.every((c) => c.took > c.full)).toBe(true);
  expect(gone).toEqual(watched);
}, 60_000);
