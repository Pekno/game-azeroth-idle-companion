import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { compOf, seatByClass, strangerClasses } from '../../src/sim/raid-comp.ts';
import { raidSeats } from '../../src/sim/raid.ts';
import type { Role } from '../../src/sim/types.ts';

/* The class template of a raid (issue #21, CONFIG.raid.comp) and its pure picker (sim/raid-comp.ts). */

const ROLES3: Role[] = ['tank', 'heal', 'dps'];
const ALLIANCE = 'humain';
const HORDE = 'orc';
const count = (xs: string[]) => xs.reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map<string, number>());

describe('the class template', () => {
  it('holds every size\'s seats between its mins and its maxes, on both sides, with the base\'s classes', () => {
    for (const size of Object.keys(CONFIG.raid.comp).map(Number)) {
      const seats = raidSeats(size);
      for (const race of [ALLIANCE, HORDE]) for (const role of ROLES3) {
        const lines = compOf(CONTENT, race, size, role)!;
        expect(lines.reduce((s, l) => s + l.min, 0), `${size} ${race} ${role} mins`).toBeLessThanOrEqual(seats[role]);
        expect(lines.reduce((s, l) => s + l.max, 0), `${size} ${race} ${role} maxes`).toBeGreaterThanOrEqual(seats[role]);
      }
      for (const role of ROLES3) for (const l of CONFIG.raid.comp[size]![role]) expect(CONTENT.classes[l.cls], l.cls).toBeTruthy();
    }
  });

  it('a size with no template gives null', () => {
    expect(compOf(CONTENT, ALLIANCE, 10, 'dps')).toBeNull();
    expect(strangerClasses(CONTENT, ALLIANCE, 10, 'dps', new Map(), 3)).toBeNull();
  });
});

describe('seatByClass', () => {
  const lines = compOf(CONTENT, ALLIANCE, 40, 'dps')!;
  it('passes an eighth mage for a warlock, and still seats the mage when seats are left', () => {
    const mages = Array.from({ length: 8 }, (_, i) => ({ cls: 'Mage', name: `m${i}` }));
    const sorted = [...mages, { cls: 'Démoniste', name: 'w' }];
    const counts = new Map<string, number>();
    const seven = seatByClass(sorted, 8, lines, counts);
    expect(seven.map((m) => m.name)).toContain('w');
    expect(seven.filter((m) => m.cls === 'Mage')).toHaveLength(7);
    const roomy = seatByClass(sorted, 9, lines, new Map());
    expect(roomy).toHaveLength(9);
    expect(roomy.filter((m) => m.cls === 'Mage')).toHaveLength(8);
  });
  it('takes the first n without lines', () => {
    const c = new Map<string, number>();
    expect(seatByClass([{ cls: 'Mage' }, { cls: 'Voleur' }, { cls: 'Mage' }], 2, null, c)).toHaveLength(2);
    expect(c.get('Mage')).toBe(1);
  });
});

describe('strangerClasses', () => {
  for (const [race, size] of [[ALLIANCE, 40], [HORDE, 40], [ALLIANCE, 20], [HORDE, 20]] as const) {
    it(`fills an empty ${race} ${size} within every min and max`, () => {
      const seats = raidSeats(size);
      for (const role of ROLES3) {
        const out = strangerClasses(CONTENT, race, size, role, new Map(), seats[role])!;
        expect(out).toHaveLength(seats[role]);
        const got = count(out);
        for (const l of compOf(CONTENT, race, size, role)!) {
          expect(got.get(l.cls) ?? 0, `${role} ${l.cls}`).toBeLessThanOrEqual(l.max);
          if (role !== 'dps' || l.cls !== 'Prêtre') expect(got.get(l.cls) ?? 0, `${role} ${l.cls} min`).toBeGreaterThanOrEqual(l.min);
        }
        expect(out).not.toContain(race === ALLIANCE ? 'Chaman' : 'Paladin');
        if (role === 'dps') expect(out).not.toContain('Prêtre');
      }
    });
  }
  it('is deterministic and keeps going past the maxes', () => {
    const a = strangerClasses(CONTENT, ALLIANCE, 40, 'tank', new Map([['Guerrier', 6], ['Druide', 1]]), 4)!;
    expect(a).toHaveLength(4);
    expect(strangerClasses(CONTENT, ALLIANCE, 40, 'tank', new Map([['Guerrier', 6], ['Druide', 1]]), 4)).toEqual(a);
  });
});
