import { describe, expect, it } from 'vitest';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { DROP_FROM, DROP_MS, dropAt, FADE_MS, PLANT_DELAY_MS, pulseOf, PULSE_MS, TotemField } from '../../src/render/totem-field.ts';
import { BEHIND_HALF_PX } from '../../src/render/walk.ts';
import { TOTEM_TINTS, totemTint } from '../../src/render/totem-fx.ts';

/* The planted totems of the scenes (render/totem-field.ts) and their tints (render/totem-fx.ts), on plain objects: no canvas. */

const unit = (owner: string, element: string, line = 'Searing Totem'): Unit =>
  ({ id: `totem:${owner}:${element}`, owner, kind: 'totem', totemElement: element, creature: { display: 4589 } as Unit['creature'], alive: true, line } as unknown as Unit);

/** A fight whose owners' drops name each element's line. */
const fightOf = (units: Unit[]): Fight => {
  const owners = new Set(units.map((u) => u.owner!));
  const map = new Map<string, Unit>();
  for (const o of owners) map.set(o, { id: o, totemDrops: units.filter((u) => u.owner === o).map((u) => ({ element: u.totemElement, spell: { line: (u as unknown as { line: string }).line } })) } as unknown as Unit);
  for (const u of units) map.set(u.id, u);
  return { units: map, totems: units } as unknown as Fight;
};

const spotsOf = (units: Unit[], x = 150): Map<string, readonly [number, number]> => new Map(units.map((u, i) => [u.id, [x + i * 12, 110] as const]));

describe('dropAt', () => {
  it('hides the totem until its turn, then drops it from DROP_FROM px, faster as it goes, and sinks it a px as it lands', () => {
    expect(dropAt(-1).visible).toBe(false);
    const start = dropAt(0);
    expect(start.visible).toBe(true);
    expect(start.lift).toBe(DROP_FROM);
    const lifts = [0, 0.25, 0.5, 0.75, 0.95].map((q) => dropAt(q * DROP_MS).lift);
    for (let i = 1; i < lifts.length; i++) expect(lifts[i]).toBeLessThan(lifts[i - 1]);
    // It falls less in the first half than in the second (a fall quickens).
    expect(lifts[0] - lifts[2]).toBeLessThan(lifts[2] - dropAt(DROP_MS - 1).lift);
    // Whole pixels, a 1 px sink at the impact, then planted.
    expect(dropAt(DROP_MS + 5).lift).toBe(-1);
    expect(dropAt(DROP_MS + 400).lift).toBe(0);
    for (const t of [0, 40, 100, 190, 230, 500]) expect(Number.isInteger(dropAt(t).lift)).toBe(true);
  });

  it('raises its dust at the impact and has it gone as it settles', () => {
    expect(dropAt(DROP_MS - 10).puff).toBe(-1);
    expect(dropAt(DROP_MS).puff).toBe(0);
    expect(dropAt(DROP_MS + 100).puff).toBeGreaterThan(0);
    expect(dropAt(DROP_MS + 1000).puff).toBe(1);
    expect(dropAt(DROP_MS + 1000).fell).toBe(1);
  });
});

describe('pulseOf', () => {
  it('lights at once and fades out over PULSE_MS, and is nothing before or after', () => {
    expect(pulseOf(0)).toBe(1);
    expect(pulseOf(PULSE_MS / 2)).toBeLessThan(pulseOf(10));
    expect(pulseOf(PULSE_MS)).toBe(0);
    expect(pulseOf(-5)).toBe(0);
  });
});

describe('TotemField', () => {
  it('plants each standing totem at its spot, the first after the shaman’s gesture and the next ones one after another', () => {
    const f = new TotemField();
    const us = [unit('hero', 'earth', 'Stoneskin Totem'), unit('hero', 'fire'), unit('hero', 'water', 'Mana Spring Totem')];
    const fight = fightOf(us);
    f.sync(fight, us, spotsOf(us), 1000, 40);
    expect(f.list.map((p) => p.id)).toEqual(us.map((u) => u.id));
    expect(f.list.map((p) => p.line)).toEqual(['Stoneskin Totem', 'Searing Totem', 'Mana Spring Totem']);
    const born = f.list.map((p) => p.born);
    expect(born[0]).toBe(1000 + PLANT_DELAY_MS);
    expect(born[1]).toBeGreaterThan(born[0]);
    expect(born[2]).toBeGreaterThan(born[1]);
    // Synced again, nothing is planted twice.
    f.sync(fight, us, spotsOf(us), 1500, 40);
    expect(f.list).toHaveLength(3);
  });

  it('keeps a planted totem fixed on the road: it scrolls back as the road goes by, whole, and goes out past the left edge', () => {
    const f = new TotemField();
    const us = [unit('hero', 'fire')];
    f.sync(fightOf(us), us, new Map([[us[0].id, [200, 110] as const]]), 0, 300);
    const p = f.list[0];
    expect(f.place(p, 300, 5000)).toEqual({ x: 200, alpha: 1 });
    // The group walks 60 px on: the totem is 60 px to the left, as whole as before (no fade in view).
    expect(f.place(p, 360, 5000)).toEqual({ x: 140, alpha: 1 });
    // Still on the canvas (its right edge past x = 0): kept, and drawn at alpha 1.
    f.step(5000, 300 + 200 + BEHIND_HALF_PX - 1);
    expect(f.list).toHaveLength(1);
    expect(f.place(p, 300 + 200 + BEHIND_HALF_PX - 1, 5000).alpha).toBe(1);
    // Once out past the left edge, it is dropped from the list.
    f.step(5000, 300 + 200 + BEHIND_HALF_PX);
    expect(f.list).toHaveLength(0);
  });

  it('stays at the same place whatever the screen does while the road does not move (the arena)', () => {
    const f = new TotemField();
    const us = [unit('a', 'earth'), unit('a', 'fire')];
    f.sync(fightOf(us), us, spotsOf(us, 160), 0, 0);
    f.step(99999, 0);
    expect(f.list.map((p) => f.place(p, 0, 99999).x)).toEqual([160, 172]);
  });

  it('clears the old totems when the next fight’s are planted, not before', () => {
    const f = new TotemField();
    const a = [unit('hero', 'earth'), unit('hero', 'fire')];
    f.sync(fightOf(a), a, spotsOf(a), 0, 0);
    expect(f.list).toHaveLength(2);
    // Still standing between fights (nothing is synced): they stay.
    f.step(60000, 20);
    expect(f.list).toHaveLength(2);
    // The next fight plants one: both old ones go, the new one drops.
    const b = [unit('hero', 'water', 'Healing Stream Totem')];
    f.sync(fightOf(b), b, spotsOf(b), 61000, 120);
    expect(f.list.map((p) => p.id)).toEqual(['totem:hero:water']);
    expect(f.list[0].born).toBeGreaterThanOrEqual(61000);
  });

  it('replaces a totem the engine drops again at once (same id, a new unit), and fades one that is not dropped again', () => {
    const f = new TotemField();
    const us = [unit('hero', 'earth'), unit('hero', 'fire')];
    const fight = fightOf(us);
    f.sync(fight, us, spotsOf(us), 0, 0);
    const old = f.list[1];
    // The fire totem ends and is dropped again: a new unit with the same id.
    const again = unit('hero', 'fire');
    const now = [us[0], again];
    f.sync(fight, now, spotsOf(now), 30000, 0);
    expect(f.list).toHaveLength(2);
    expect(f.list.includes(old)).toBe(false);
    const fresh = f.list.find((p) => p.unit === again)!;
    expect(fresh.born).toBe(30000);
    expect(dropAt(30000 - fresh.born).visible).toBe(true);
    // The earth totem ends and nobody drops it again: it fades, then goes.
    f.sync(fight, [again], spotsOf(now), 50000, 0);
    const earth = f.list.find((p) => p.id === 'totem:hero:earth')!;
    expect(earth.gone).toBe(50000);
    expect(f.place(earth, 0, 50000 + FADE_MS / 2).alpha).toBeCloseTo(0.5, 1);
    f.step(50000 + FADE_MS, 0);
    expect(f.list.map((p) => p.id)).toEqual(['totem:hero:fire']);
  });

  it('starts afresh on another scene or after the scene was not drawn for a while', () => {
    const f = new TotemField();
    const us = [unit('hero', 'earth')];
    f.begin(0, 'zone');
    f.sync(fightOf(us), us, spotsOf(us), 0, 0);
    f.begin(16, 'zone');
    expect(f.list).toHaveLength(1);
    f.begin(32, 'arena');
    expect(f.list).toHaveLength(0);
    f.sync(fightOf(us), us, spotsOf(us), 0, 0);
    f.begin(5000, 'arena');
    expect(f.list).toHaveLength(0);
  });

  it('leaves out a totem with no spot (its owner is not drawn)', () => {
    const f = new TotemField();
    const us = [unit('seat9', 'fire')];
    f.sync(fightOf(us), us, new Map(), 0, 0);
    expect(f.list).toHaveLength(0);
  });
});

describe('totemTint', () => {
  it('tints every line by what it does, so no two kinds look alike', () => {
    const look = (l: string) => totemTint(l);
    // Fire: the orange flame; earth: grit; water and nature: a wisp; air: a curl.
    for (const l of ['Searing Totem', 'Magma Totem', 'Fire Nova Totem', 'Flametongue Totem']) expect(look(l).look).toBe('flame');
    for (const l of ['Stoneskin Totem', 'Strength of Earth Totem', 'Stoneclaw Totem', 'Earthbind Totem', 'Tremor Totem']) expect(look(l).look).toBe('grit');
    for (const l of ['Healing Stream Totem', 'Mana Spring Totem', 'Poison Cleansing Totem', 'Disease Cleansing Totem', 'Frost Resistance Totem']) expect(look(l).look).toBe('wisp');
    for (const l of ['Windfury Totem', 'Grace of Air Totem', 'Grounding Totem', 'Windwall Totem', 'Tranquil Air Totem', 'Sentry Totem']) expect(look(l).look).toBe('swirl');
    // Same element, different colours.
    expect(look('Stoneskin Totem').mid).not.toBe(look('Strength of Earth Totem').mid);
    expect(look('Healing Stream Totem').mid).not.toBe(look('Mana Spring Totem').mid);
    expect(look('Mana Spring Totem').mid).not.toBe(look('Poison Cleansing Totem').mid);
    expect(look('Frost Resistance Totem').mid).not.toBe(look('Fire Resistance Totem').mid);
  });

  it('falls back on the element for a line it does not know, and has a tint for every key', () => {
    expect(totemTint('Totem of Wrath', 'fire').look).toBe('flame');
    // Tremor Totem alone makes the ground tremble about its base (its pulse, every 4 s: a ground slam).
    expect(totemTint('Tremor Totem').quake).toBe(true);
    expect(Object.entries(TOTEM_TINTS).filter(([, t]) => t.quake).map(([k]) => k)).toEqual(['tremor']);
    expect(totemTint(null, 'air').look).toBe('swirl');
    expect(totemTint('Some Totem', 'water').look).toBe('wisp');
    expect(totemTint(undefined, 'earth').look).toBe('grit');
    expect(totemTint(null).look).toBe('grit');
    for (const t of Object.values(TOTEM_TINTS)) for (const c of [t.dark, t.mid, t.bright]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });
});
