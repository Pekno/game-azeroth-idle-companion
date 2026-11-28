import { describe, expect, it } from 'vitest';
import { joinSave, splitSave, emptyRoster } from '../../src/save/roster.ts';
import { sanitizeRoster } from '../../src/save/migrate.ts';
import { validateContent } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { pickName, newMember } from '../../src/sim/members.ts';
import { nameSpace, playerName, scramble } from '../../src/sim/names.ts';
import { toSave } from '../../src/save/migrate.ts';
import { cloneContent, CONTENT, game } from './helpers/content.ts';

/* Everyone the hero meets has a name of their own, and it is their id (sim/names.ts). */

describe('the players’ names', () => {
  it('are at least 5 million, enough for years of an idle game left running at ×8', () => {
    expect(nameSpace(CONTENT)).toBeGreaterThanOrEqual(5_000_000);
  });

  it('scramble is a permutation of the whole space: no index lands where another did', () => {
    const n = nameSpace(CONTENT);
    const seen = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const v = scramble(i, n, 0x1234abcd);
      if (v < 0 || v >= n || seen[v]) throw new Error(`index ${i} lands on ${v}`);
      seen[v] = 1;
    }
  });

  it('read as distinct names of at most the hero’s limit, in no visible order', () => {
    const names = Array.from({ length: 300_000 }, (_, i) => playerName(CONTENT, i, 'alliance'));
    expect(new Set(names).size).toBe(names.length);
    for (const x of names) {
      expect(x.length).toBeLessThanOrEqual(CONFIG.heroName.max);
      expect(x[0]).toBe(x[0].toUpperCase());
    }
    // From one person to the next, the first syllable and the last both move around.
    const starts = new Set(names.slice(0, 40).map((x) => x.slice(0, 2)));
    const ends = new Set(names.slice(0, 40).map((x) => x.slice(-2)));
    expect(starts.size).toBeGreaterThan(15);
    expect(ends.size).toBeGreaterThan(15);
  });

  it('the two factions walk the names in their own order, and an index past the space wraps', () => {
    expect(playerName(CONTENT, 7, 'alliance')).not.toBe(playerName(CONTENT, 7, 'horde'));
    expect(playerName(CONTENT, nameSpace(CONTENT) + 7, 'alliance')).toBe(playerName(CONTENT, 7, 'alliance'));
  });

  it('the validation refuses pieces that could glue into one word two ways', () => {
    const c = cloneContent();
    c.playerNames.start.push('Kala');
    expect(validateContent(c).join('\n')).toMatch(/"kala" reads as a start and a middle/);
    const d = cloneContent();
    d.playerNames.end.push('radin');
    expect(validateContent(d).join('\n')).toMatch(/"radin" reads as a middle and an end/);
    const e = cloneContent();
    e.playerNames.middle.push('ar');
    expect(validateContent(e).join('\n')).toMatch(/"ar" is not a consonant and a vowel/);
    const f = cloneContent();
    f.playerNames.end.push('Dragonslayer');
    expect(validateContent(f).join('\n')).toMatch(/a name can pass 12 letters/);
    const h = cloneContent();
    h.playerNames.start = h.playerNames.start.slice(0, 5);
    expect(validateContent(h).join('\n')).toMatch(/expected at least 5000000 names/);
  });
});

describe('meeting people', () => {
  it('each stranger takes the next name, and the count goes up', () => {
    const g = game(3);
    const a = newMember(g, g.rng.queue, 'tank', true).name;
    const b = newMember(g, g.rng.queue, 'heal', true).name;
    const c = newMember(g, g.rng.queue, 'dps', true).name;
    expect(new Set([a, b, c]).size).toBe(3);
    expect(g.player.namesMet).toBe(3);
  });

  it('passes over a name somebody has', () => {
    const g = game(3);
    const first = playerName(CONTENT, 0, 'alliance');
    expect(pickName(g, new Set([first]))).toBe(playerName(CONTENT, 1, 'alliance'));
    expect(g.player.namesMet).toBe(2);
  });

  it('never draws on a stream: the name changes nothing in what the same seed plays next', () => {
    const a = game(9);
    const b = game(9);
    pickName(a, new Set());
    pickName(a, new Set());
    expect(a.rng.queue.next()).toBe(b.rng.queue.next());
    expect(a.rng.zone.next()).toBe(b.rng.zone.next());
  });

  it('Leroï stays one person: no count taken, and a normal name while he is already there', () => {
    // A rank of no good traits and sure leeroys: every DPS stranger is one.
    const was = CONFIG.traits.leeroy;
    (CONFIG.traits as { leeroy: number }).leeroy = 1;
    try {
      const g = game(3, { rep: 0 });
      const first = newMember(g, g.rng.queue, 'dps');
      expect(first.traits).toContain('leeroy');
      expect(first.name).toBe(g.content.leeroyName);
      const met = g.player.namesMet;
      expect(met).toBe(0);
      g.group.push(first);
      const second = newMember(g, g.rng.queue, 'dps');
      expect(second.name).not.toBe(g.content.leeroyName);
      expect(g.player.namesMet).toBe(1);
    } finally {
      (CONFIG.traits as { leeroy: number }).leeroy = was;
    }
  });

  it('the count survives a save, is sanitized, and is shared by the heroes of a faction', () => {
    const g = game(3);
    pickName(g, new Set());
    pickName(g, new Set());
    const save = toSave(g.player);
    expect(save.namesMet).toBe(2);
    const roster = splitSave(emptyRoster(), 'h1', save, CONTENT);
    const key = Object.keys(roster.sides)[0];
    expect(roster.sides[key]!.namesMet).toBe(2);
    expect((roster.chars[0] as Record<string, unknown>).namesMet).toBeUndefined();
    expect(joinSave(roster, 'h1', CONTENT).namesMet).toBe(2);
    const clean = sanitizeRoster(JSON.parse(JSON.stringify(roster)), CONTENT);
    expect(clean.sides[key]!.namesMet).toBe(2);
    const broken = JSON.parse(JSON.stringify(roster));
    broken.sides[key].namesMet = 'beaucoup';
    expect(sanitizeRoster(broken, CONTENT).sides[key]!.namesMet).toBe(0);
  });
});
