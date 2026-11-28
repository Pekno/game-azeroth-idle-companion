import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTable } from '../../../tools/lib/item-icons.ts';
import { CONTENT } from '../helpers/content.ts';

/*
 * A raid's bosses are fought in Classic's order (issue #189): the client's DungeonEncounter OrderIndex, not the walk's
 * nearest-first. The table is in the gitignored local/client; the pinned orders below hold without it. Naxxramas's four
 * quarters open together in Classic: its authored route takes them in the owner's order (issue #231), each in the client's.
 */

const names = (id: string) => CONTENT.raids.find((r) => r.id === id)!.bosses.map((b) => b.name);
const CSV = 'local/client/DungeonEncounter.csv';
// An encounter of several bosses: the creatures it is.
const GROUPS: Record<string, string[]> = {
  'Silithid Royalty': ['Princess Yauj', 'Lord Kri', 'Vem'],
  'Twin Emperors': ["Emperor Vek'lor", "Emperor Vek'nilash"],
  'The Four Horsemen': ['Lady Blaumeux', "Thane Korth'azz", 'Highlord Mograine', 'Sir Zeliek'],
  // One of the four a week (the raid's `draws`, issue #233).
  'Edge of Madness': ["Gri'lek", "Hazza'rah", 'Renataki', 'Wushoolay'],
};
// Naxxramas's quarters, any order, then the Frostwyrm Lair.
const NAXX_WINGS = [
  ["Anub'Rekhan", 'Grand Widow Faerlina', 'Maexxna'],
  ['Noth the Plaguebringer', 'Heigan the Unclean', 'Loatheb'],
  ['Instructor Razuvious', 'Gothik the Harvester', 'Lady Blaumeux', "Thane Korth'azz", 'Highlord Mograine', 'Sir Zeliek'],
  ['Patchwerk', 'Grobbulus', 'Gluth', 'Thaddius'],
];
const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

describe('the raids’ boss order', () => {
  it('Blackwing Lair, Naxxramas and the Temple of Ahn’Qiraj open and run as Classic’s', () => {
    expect(names('raid:469')).toEqual(['Razorgore the Untamed', 'Vaelastrasz the Corrupt', 'Broodlord Lashlayer', 'Firemaw', 'Ebonroc', 'Flamegor', 'Chromaggus', 'Nefarian']);
    expect(names('raid:533').slice(0, 3)).toEqual(["Anub'Rekhan", 'Grand Widow Faerlina', 'Maexxna']);
    expect(names('raid:533').at(-1)).toBe("Kel'Thuzad");
    const aq = names('raid:531');
    expect(aq.indexOf('Vem')).toBeLessThan(aq.indexOf('Fankriss the Unyielding'));
    expect(aq.indexOf('Viscidus')).toBeLessThan(aq.indexOf("Emperor Vek'lor"));
    expect(aq.at(-1)).toBe("C'Thun");
  });

  it.skipIf(!existsSync(CSV))('every raid follows the client’s OrderIndex', () => {
    const rows = readTable(readFileSync(CSV, 'utf8').replace(/^﻿/, '')).rows.filter((r) => Number(r.DifficultyID) === 0);
    const maps: Record<string, number> = { 'raid:249': 249, 'raid:309': 309, 'raid:409': 409, 'raid:469': 469, 'raid:509': 509, 'raid:531': 531, 'raid:533': 533 };
    for (const [id, map] of Object.entries(maps)) {
      const enc = rows.filter((r) => Number(r.MapID) === map);
      const place = (boss: string) => {
        const g = Object.entries(GROUPS).find(([, m]) => m.includes(boss));
        const row = enc.find((r) => norm(r.Name_lang) === norm(g ? g[0] : boss));
        expect(row, `${id} ${boss}`).toBeTruthy();
        return Number(row!.OrderIndex) + (g ? g[1].indexOf(boss) / 1000 : 0);
      };
      const order = names(id).map(place);
      if (id === 'raid:533') {
        // Each quarter in one stretch, in the client's order; Sapphiron and Kel'Thuzad last.
        const all = names(id);
        for (const wing of NAXX_WINGS) {
          const at = wing.map((b) => all.indexOf(b)).sort((a, b) => a - b);
          expect(at[at.length - 1] - at[0], `${id} ${wing[0]}'s quarter in one stretch`).toBe(wing.length - 1);
          const o = at.map((i) => order[i]);
          expect(o, `${id} ${wing[0]}'s quarter`).toEqual([...o].sort((a, b) => a - b));
        }
        expect(all.slice(-2)).toEqual(['Sapphiron', "Kel'Thuzad"]);
      } else expect(order, id).toEqual([...order].sort((a, b) => a - b));
    }
  });
});
