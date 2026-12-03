import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { loadRoster, sanitizeRoster, sanitizeV4 } from '../../../src/save/migrate.ts';
import { LEGACY_KEYS, SAVE_KEY, type SaveV4 } from '../../../src/save/schema.ts';
import { addHero, deleteHero, emptyRoster, freeId, joinSave, nameTaken, sideKey, splitSave } from '../../../src/save/roster.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { DEFAULTS, NOW, V2 } from './shared.ts';

describe('the roster', () => {
  const store = (o: Record<string, unknown>) => (k: string) => (k in o ? JSON.stringify(o[k]) : null);
  const member = (name: string) => ({ name, cls: 'Guerrier', role: 'tank' as const, level: 20, loyalty: 50, gs: 100, xp: 0, traits: [], dkp: 0, pace: 1 });
  /** A hero of a race. */
  const hero = (name: string, race: string, over: Partial<SaveV4> = {}): SaveV4 => ({ ...DEFAULTS, name, race, ...over });
  /** A hero with a guild of one member (a founded one) and a finder reputation. */
  const guilded = (name: string, race: string, rep = 40): SaveV4 =>
    hero(name, race, { rep, companion: 'Ferblanc', guild: { ...DEFAULTS.guild, name: 'Les Testeurs', founded: true, members: [member('Ferblanc')] } });

  it('sides are the content’s factions', () => {
    expect(sideKey(CONTENT, 'humain')).toBe('alliance');
    expect(sideKey(CONTENT, 'troll')).toBe('horde');
    // A race the content lacks plays the default race's side.
    expect(sideKey(CONTENT, 'nope')).toBe(sideKey(CONTENT, CONTENT.hero.defaultRace));
  });

  it('a v4 save becomes a roster of one: its guild and reputation go to its side', () => {
    const old = guilded('Vieux', 'humain', 77);
    old.savedAt = NOW - 5000;
    const { roster, from } = loadRoster(store({ [LEGACY_KEYS.v4]: old }), NOW, CONTENT);
    expect(from).toBe('v4');
    expect(roster).toMatchObject({ v: 5, last: 'h1', savedAt: NOW - 5000 });
    expect(roster.chars).toHaveLength(1);
    expect(roster.chars[0]).toMatchObject({ id: 'h1', name: 'Vieux', race: 'humain' });
    expect(roster.chars[0]).not.toHaveProperty('guild');
    expect(roster.sides.alliance).toMatchObject({ rep: 77, guild: { name: 'Les Testeurs' } });
    expect(roster.sides.alliance!.guild.members.map((m) => m.name)).toEqual(['Ferblanc']);
    expect(roster.sides.alliance).not.toHaveProperty('friends');
    expect(roster.sides.horde).toBeUndefined();
    expect(joinSave(roster, 'h1', CONTENT)).toEqual(sanitizeV4(old, DEFAULTS, CONTENT));
  });

  it('older saves go through the same path, and the v5 key wins', () => {
    expect(loadRoster(store({ [LEGACY_KEYS.v2]: V2 }), NOW, CONTENT)).toMatchObject({ from: 'v2', roster: { last: 'h1', chars: [{ level: 22 }] } });
    expect(loadRoster(store({}), NOW, CONTENT)).toEqual({ roster: emptyRoster(), from: null });
    const v5 = addHero(emptyRoster(), hero('Neuf', 'orc'), 'a', CONTENT);
    const r = loadRoster(store({ [SAVE_KEY]: { ...v5, last: 'a' }, [LEGACY_KEYS.v4]: hero('Vieux', 'humain') }), NOW, CONTENT);
    expect(r.from).toBe('v5');
    expect(r.roster.chars.map((c) => c.name)).toEqual(['Neuf']);
    // A v5 key that does not parse falls through to the older ones.
    expect(loadRoster((k) => (k === SAVE_KEY ? '{oops' : k === LEGACY_KEYS.v4 ? JSON.stringify(hero('Vieux', 'humain')) : null), NOW, CONTENT).from).toBe('v4');
    expect(loadRoster(() => { throw new Error('denied'); }, NOW, CONTENT).roster).toEqual(emptyRoster());
  });

  it('a roster under the working name’s key is read, the new key wins over it, and the next write moves it over (issue #89)', async () => {
    expect(SAVE_KEY).toBe('azeroth-idle-v5');
    expect(LEGACY_KEYS.v5).toBe('groupe-aleatoire-v5');
    const old = { ...addHero(emptyRoster(), hero('Ancien', 'orc'), 'a', CONTENT), last: 'a' };
    const r = loadRoster(store({ [LEGACY_KEYS.v5]: old, [LEGACY_KEYS.v4]: hero('Vieux', 'humain') }), NOW, CONTENT);
    expect(r.from).toBe('v5');
    expect(r.roster.chars.map((c) => c.name)).toEqual(['Ancien']);
    const fresh = { ...addHero(emptyRoster(), hero('Neuf', 'orc'), 'b', CONTENT), last: 'b' };
    expect(loadRoster(store({ [SAVE_KEY]: fresh, [LEGACY_KEYS.v5]: old }), NOW, CONTENT).roster.chars.map((c) => c.name)).toEqual(['Neuf']);
    // The browser's storage: read from the old key, written under the new one, the old one left in place.
    const mem: Record<string, string> = { [LEGACY_KEYS.v5]: JSON.stringify(old) };
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => (mem[k] = v) });
    try {
      const { readRoster, writeRoster } = await import('../../../src/save/storage.ts');
      const { roster, from } = readRoster(CONTENT);
      expect(from).toBe('v5');
      expect(writeRoster(roster)).toBe(true);
      expect((JSON.parse(mem[SAVE_KEY]) as { chars: Array<{ name: string }> }).chars.map((c) => c.name)).toEqual(['Ancien']);
      expect(mem[LEGACY_KEYS.v5]).toBe(JSON.stringify(old));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('resetSave leaves no key, legacy ones included, and fails soft', async () => {
    const v5 = { ...addHero(emptyRoster(), hero('Neuf', 'orc'), 'a', CONTENT), last: 'a' };
    const mem: Record<string, string> = {
      [SAVE_KEY]: JSON.stringify(v5),
      [LEGACY_KEYS.v5]: JSON.stringify(v5),
      [LEGACY_KEYS.v4]: JSON.stringify(hero('Vieux', 'humain')),
      [LEGACY_KEYS.v3]: JSON.stringify({ ...DEFAULTS, v: 3 }),
      [LEGACY_KEYS.v2]: JSON.stringify(V2),
      [LEGACY_KEYS.v1]: JSON.stringify({ lvl: 40 }),
    };
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => (mem[k] = v), removeItem: (k: string) => { delete mem[k]; } });
    try {
      const { readRoster, resetSave } = await import('../../../src/save/storage.ts');
      expect(readRoster(CONTENT).roster.chars.length).toBeGreaterThan(0);
      expect(resetSave()).toBe(true);
      expect(Object.keys(mem)).toEqual([]);
      expect(readRoster(CONTENT)).toEqual({ roster: emptyRoster(), from: null });
    } finally {
      vi.unstubAllGlobals();
    }
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => { throw new Error('denied'); } });
    try {
      const { resetSave } = await import('../../../src/save/storage.ts');
      expect(resetSave()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('split then join gives the same save back', () => {
    const save = guilded('Rond', 'nain');
    const roster = splitSave(emptyRoster(), 'x', save, CONTENT);
    expect(roster.chars[0].id).toBe('x');
    expect(joinSave(roster, 'x', CONTENT)).toEqual(save);
    // Writing the hero again replaces them in place.
    const again = splitSave(roster, 'x', { ...save, gold: 5 }, CONTENT);
    expect(again.chars).toHaveLength(1);
    expect(joinSave(again, 'x', CONTENT).gold).toBe(5);
    expect(() => joinSave(roster, 'zzz', CONTENT)).toThrow(/no hero/);
  });

  it('two Alliance heroes share the guild and the finder reputation; a Horde hero has their own', () => {
    let roster = addHero(emptyRoster(), guilded('Premier', 'humain', 60), 'a', CONTENT);
    // The second hero comes with a default guild: the side's own stays.
    roster = addHero(roster, hero('Second', 'gnome', { rep: 5 }), 'b', CONTENT);
    roster = addHero(roster, hero('Orque', 'orc', { rep: 11 }), 'c', CONTENT);
    const second = joinSave(roster, 'b', CONTENT);
    expect(second.guild.name).toBe('Les Testeurs');
    expect(second.guild.members.map((m) => m.name)).toEqual(['Ferblanc']);
    expect(second.rep).toBe(60);
    const horde = joinSave(roster, 'c', CONTENT);
    expect(horde.guild.members).toEqual([]);
    expect(horde.rep).toBe(11);
    // What the second hero does to the guild is the first hero's too.
    const grown = splitSave(roster, 'b', { ...second, rep: 90, guild: { ...second.guild, members: [...second.guild.members, member('Neuve')] } }, CONTENT);
    expect(joinSave(grown, 'a', CONTENT)).toMatchObject({ rep: 90, guild: { members: [{ name: 'Ferblanc' }, { name: 'Neuve' }] } });
    expect(joinSave(grown, 'c', CONTENT).rep).toBe(11);
    // The hero-level fields stay apart.
    expect(joinSave(grown, 'a', CONTENT).name).toBe('Premier');
  });

  it('a side with no guild yet joins as the defaults', () => {
    const roster = addHero(emptyRoster(), hero('Seul', 'humain'), 'a', CONTENT);
    const asTroll = { ...roster, chars: [{ ...roster.chars[0], race: 'troll' }] };
    expect(joinSave(asTroll, 'a', CONTENT)).toMatchObject({ rep: DEFAULTS.rep, guild: { members: [] } });
  });

  it('the companion is dropped unless it names a member of the side’s guild', () => {
    const roster = addHero(emptyRoster(), guilded('Chef', 'humain'), 'a', CONTENT);
    expect(joinSave(roster, 'a', CONTENT).companion).toBe('Ferblanc');
    const named = splitSave(roster, 'a', { ...joinSave(roster, 'a', CONTENT), companion: 'Ami' }, CONTENT);
    expect(joinSave(named, 'a', CONTENT).companion).toBeNull();
    const gone = { ...roster, chars: [{ ...roster.chars[0], companion: 'Inconnu' }] };
    expect(joinSave(gone, 'a', CONTENT).companion).toBeNull();
    // A Horde hero cannot walk with the Alliance's members.
    const other = addHero(roster, hero('Orque', 'orc', { companion: 'Ferblanc' }), 'b', CONTENT);
    expect(joinSave(other, 'b', CONTENT).companion).toBeNull();
  });

  it('the roster holds CONFIG.roster.max heroes, with unique names and ids', () => {
    let roster = emptyRoster();
    for (let i = 0; i < CONFIG.roster.max; i++) roster = addHero(roster, hero(`Hero${String.fromCharCode(97 + i)}`, 'humain'), freeId(roster), CONTENT);
    expect(roster.chars.map((c) => c.id)).toEqual(Array.from({ length: CONFIG.roster.max }, (_, i) => `h${i + 1}`));
    expect(() => addHero(roster, hero('Onze', 'humain'), 'zz', CONTENT)).toThrow(/full/);
    expect(nameTaken(roster, 'heroa')).toBe(true);
    expect(nameTaken(roster, ' HEROB ')).toBe(true);
    expect(nameTaken(roster, 'Libre')).toBe(false);
    expect(() => addHero(deleteHero(roster, 'h2'), hero('Autre', 'humain'), 'h1', CONTENT)).toThrow(/exists/);
    expect(freeId(deleteHero(roster, 'h2'))).toBe('h2');
  });

  it('deleting a hero keeps the side’s guild and clears last when it named them', () => {
    let roster = addHero(emptyRoster(), guilded('Premier', 'humain'), 'a', CONTENT);
    roster = { ...addHero(roster, hero('Second', 'humain'), 'b', CONTENT), last: 'a' };
    const one = deleteHero(roster, 'b');
    expect(one.last).toBe('a');
    const none = deleteHero(one, 'a');
    expect(none.chars).toEqual([]);
    expect(none.last).toBeNull();
    expect(none.sides.alliance!.guild.members.map((m) => m.name)).toEqual(['Ferblanc']);
    // The next hero of the faction finds the guild again.
    expect(joinSave(addHero(none, hero('Retour', 'nain'), 'c', CONTENT), 'c', CONTENT).guild.members).toHaveLength(1);
  });

  describe('sanitizeRoster', () => {
    const good = () => {
      let r = addHero(emptyRoster(), guilded('Premier', 'humain', 60), 'a', CONTENT);
      r = addHero(r, hero('Orque', 'orc'), 'b', CONTENT);
      return { ...r, last: 'b', savedAt: NOW };
    };

    it('keeps a valid roster as it is', () => {
      const r = good();
      expect(sanitizeRoster(JSON.parse(JSON.stringify(r)), CONTENT)).toEqual(r);
    });

    it('survives garbage', () => {
      for (const junk of [null, undefined, 42, 'x', [], {}, { chars: 'no', sides: [], last: 3, savedAt: 'now' }, { chars: [null, 1, 'x', []], sides: { alliance: 'x', moon: {} } }]) {
        expect(sanitizeRoster(junk, CONTENT)).toEqual(emptyRoster());
      }
      const r = sanitizeRoster({ chars: [{ name: 'Mal', level: 'high', guild: 'x' }, { race: 5 }], sides: { alliance: { guild: 3, friends: 'x', rep: 'lots' }, moon: { rep: 5 } }, last: 'ghost', savedAt: -4 }, CONTENT);
      expect(r.chars.map((c) => c.id)).toEqual(['h1', 'h2']);
      expect(r.chars[0]).toMatchObject({ name: 'Mal', level: DEFAULTS.level });
      expect(r.sides.moon).toBeUndefined();
      expect(r.sides.alliance).toMatchObject({ rep: DEFAULTS.rep, guild: { members: [] } });
      expect(r).toMatchObject({ last: null, savedAt: 0 });
    });

    it('keeps the version whose notes were read, and drops anything that is not one', () => {
      const r = { ...good(), notesSeen: '0.177.0' };
      expect(sanitizeRoster(JSON.parse(JSON.stringify(r)), CONTENT)).toEqual(r);
      for (const bad of ['', 'x', '0.7', 0, -3, 1.5, NaN, null, { v: 117 }]) {
        expect(sanitizeRoster({ ...good(), notesSeen: bad }, CONTENT)).not.toHaveProperty('notesSeen');
      }
    });

    it('reads the version an older build saved (the number NN of its vNN, or its text) as 0.NN.0', () => {
      for (const old of [117, '117', 'v117']) {
        expect(sanitizeRoster({ ...good(), notesSeen: old }, CONTENT).notesSeen, String(old)).toBe('0.117.0');
      }
      expect(sanitizeRoster({ ...good(), notesSeen: 'v0.178.2' }, CONTENT).notesSeen).toBe('0.178.2');
    });

    it('keeps ids and names unique, the cap, and last on a kept hero', () => {
      const c = (id: unknown, name: string) => ({ ...hero(name, 'humain'), id });
      const r = sanitizeRoster({ chars: [c('a', 'Un'), c('a', 'Deux'), c(7, 'Trois'), c('d', 'un')], last: 'a' }, CONTENT);
      expect(r.chars.map((x) => [x.id, x.name])).toEqual([['a', 'Un'], ['h1', 'Deux'], ['h2', 'Trois']]);
      expect(r.last).toBe('a');
      const many = Array.from({ length: CONFIG.roster.max + 5 }, (_, i) => c(`i${i}`, `Nom${String.fromCharCode(97 + i)}`));
      expect(sanitizeRoster({ chars: many }, CONTENT).chars).toHaveLength(CONFIG.roster.max);
    });

    it('sanitizes the sides like a hero’s guild, and drops a companion their side lacks', () => {
      const raw = JSON.parse(JSON.stringify(good()));
      raw.sides.alliance.rep = 500;
      raw.sides.alliance.guild.members.push({ name: 'Ferblanc', cls: 'Mage' }, { cls: 'Mage' });
      // A legacy `friends` list is dropped, not folded into the guild.
      raw.sides.alliance.friends = [member('Vieil ami')];
      raw.chars[1].companion = 'Ferblanc';
      const r = sanitizeRoster(raw, CONTENT);
      expect(r.sides.alliance!.rep).toBe(100);
      expect(r.sides.alliance!.guild.members.map((m) => m.name)).toEqual(['Ferblanc']);
      expect(r.sides.alliance).not.toHaveProperty('friends');
      expect(r.chars[1].companion).toBeNull();
      expect(r.chars[0].companion).toBe('Ferblanc');
    });
  });
});
