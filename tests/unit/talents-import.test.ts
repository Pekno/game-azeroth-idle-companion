import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertClient } from '../../src/assets/client.ts';
import { talentArrowId, talentBgId, talentBranchId, TALENT_ART_IDS, TALENT_BRANCHES, TALENT_ARROWS, TALENT_RANK_ID } from '../../src/assets/talents.ts';
import type { SpellDef, TalentDef } from '../../src/content/types.ts';
import { cutSlice, talentBackground, TALENT_BACKGROUND, compose } from '../../tools/lib/ui-spec.ts';
import { classifyEffects, readHandTables, type HandEntry } from '../../tools/import-cmangos/talents.ts';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { SpellParser, type SpellClient } from '../../tools/import-cmangos/spells.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';
import { atlasTwin, CLIENT, CONTENT } from './helpers/content.ts';
import { pictureSize } from '../../src/assets/types.ts';

/*
 * The talent trees the importer writes (tools/import-cmangos/talents.ts): Classic's 27 trees on the real world, what the classification
 * gate made of every talent, the hand tables, and the pictures (the talents' and trees' icons, the trees' backgrounds, the rank border,
 * the arrows and the branches) in the client's pictures.
 */

const client = assertClient(CLIENT);
const talents = Object.values(CONTENT.talents);
const tabOf = (t: TalentDef) => CONTENT.talentTabs.find((x) => x.id === t.tab)!;
const clsOf = (t: TalentDef) => tabOf(t).cls;
const named = (cls: string, name: string) => {
  const hits = talents.filter((t) => clsOf(t) === cls && t.name === name);
  expect(hits, `${cls} ${name}`).toHaveLength(1);
  return hits[0];
};
const line = (cls: string, name: string) => CONTENT.classSpells[cls].lines.find((l) => l.line === name)!;

/** The hand tables as committed, by class. */
const FOLDER = 'tools/import-cmangos/talents';
const HAND = Object.fromEntries(
  readdirSync(FOLDER).filter((f) => f.endsWith('.json')).map((f) => [f.replace(/\.json$/, ''), JSON.parse(readFileSync(`${FOLDER}/${f}`, 'utf8')) as Record<string, HandEntry | string>]),
);
const entries = (cls: string): Array<[string, HandEntry]> => Object.entries(HAND[cls]).filter((e): e is [string, HandEntry] => typeof e[1] !== 'string');

/**
 * The pending entries of each class's hand table today: the importer lands each as `none: ['other']`, and the class lanes write them
 * (a script, a `none` with its reason) until the count is zero. The count can only go down: lower the number with the entries.
 */
const PENDING_NOW: Record<string, number> = { Guerrier: 0, Paladin: 0, Chasseur: 0, Voleur: 0, Prêtre: 0, Chaman: 0, Mage: 0, Démoniste: 0, Druide: 0 };

describe('the talent trees of the world', () => {
  it('are Classic’s: 9 classes of 3 trees, 432 talents, a point a level from 10 to 51 at 60', () => {
    expect(CONTENT.talentTabs).toHaveLength(27);
    expect(talents).toHaveLength(432);
    expect(new Set(CONTENT.talentTabs.map((t) => t.cls)).size).toBe(9);
    expect(CONTENT.talentPoints).toHaveLength(61);
    expect([CONTENT.talentPoints[9], CONTENT.talentPoints[10], CONTENT.talentPoints[20], CONTENT.talentPoints[60]]).toEqual([0, 1, 11, 51]);
    // The trees, in class then order: the warrior's Arms, Fury, Protection come first.
    expect(CONTENT.talentTabs.slice(0, 3).map((t) => [t.name, t.order, t.bg])).toEqual([['Arms', 0, 'warriorarms'], ['Fury', 1, 'warriorfury'], ['Protection', 2, 'warriorprotection']]);
    // Every class has 51 points' worth of talents in a tree to spend them in: a tree is 7 tiers of 4 columns at most.
    for (const t of CONTENT.talentTabs) expect(talents.filter((x) => x.tab === t.id).length, t.name).toBeGreaterThanOrEqual(14);
  });

  it('give every talent an effect, a reason it has none, or a line', () => {
    for (const t of talents) expect(t.fx.length || t.none?.length || t.line, `${clsOf(t)} ${t.name}`).toBeTruthy();
  });

  it('keep Classic’s three horizontal prerequisites beside their talent, the others in a lower tier', () => {
    const sameTier = talents.filter((t) => t.req && CONTENT.talents[t.req.talent].tier === t.tier).map((t) => t.name).sort();
    expect(sameTier).toEqual(['Improved Curse of Exhaustion', 'Improved Nature’s Grasp'.replace('’', "'"), 'Improved Vampiric Embrace']);
    for (const t of talents) if (t.req) expect(t.req.rank, t.name).toBe(CONTENT.talents[t.req.talent].ranks.length);
  });

  it('read the stats, modifiers and procs from the dump: values by rank, in the units the model says', () => {
    // A flat cost on rage is written in rage, not in the dump's tenths: Improved Heroic Strike costs 1, 2 and 3 rage less.
    expect(named('Guerrier', 'Improved Heroic Strike').fx).toEqual([{ k: 'mod', op: 'cost', fam: 4, mask: '64', v: [-1, -2, -3] }]);
    // The same for the rage a spell gives: Improved Charge, 3 and 6.
    expect(named('Guerrier', 'Improved Charge').fx).toMatchObject([{ k: 'mod', op: 'allEffects', v: [3, 6] }]);
    // A percent modifier, a stat, a stat that asks for a weapon.
    expect(named('Guerrier', 'Improved Rend').fx).toMatchObject([{ k: 'mod', op: 'allEffects', pct: true, v: [15, 25, 35] }]);
    expect(named('Guerrier', 'Deflection').fx).toEqual([{ k: 'stat', aura: 'parry', v: [1, 2, 3, 4, 5] }]);
    expect(named('Guerrier', 'Axe Specialization').fx).toEqual([{ k: 'stat', aura: 'crit', v: [1, 2, 3, 4, 5], weapon: ['axe'] }]);
    expect((named('Guerrier', 'Two-Handed Weapon Specialization').fx[0] as { weapon: string[] }).weapon).toEqual(['twoHand']);
    // The modifiers and procs name the spell family and the mask of the spells they change, and a proc its trigger, chance or rate, per rank.
    expect(named('Voleur', 'Improved Kick').fx).toMatchObject([{ k: 'proc', on: 'interrupt', chance: [50, 100], spell: [18425, 18425], fam: 8, mask: '16' }]);
    expect(named('Guerrier', 'Mace Specialization').fx).toMatchObject([{ k: 'proc', on: 'meleeHit', ppm: [0.33252, 0.66504, 0.99756, 1.33008, 1.6626], cdMs: 3000 }]);
    expect(named('Paladin', 'Vindication').fx).toMatchObject([{ k: 'proc', on: 'meleeHit', ppm: [3, 3, 3], spell: [67, 26017, 26018] }]);
    expect(named('Guerrier', 'Blood Craze').fx).toMatchObject([{ k: 'proc', on: 'critTaken', chance: [100, 100, 100] }]);
    // A talent may mix a modifier with a no-mechanic effect.
    expect(named('Guerrier', 'Booming Voice')).toMatchObject({ fx: [{ k: 'mod', op: 'duration', pct: true }], none: ['radius'] });
  });

  it('mark what the game has no mechanic for, and the unwritten ones as « other »', () => {
    expect(named('Voleur', 'Improved Sap')).toMatchObject({ fx: [], none: ['noSpell'] });
    expect(named('Guerrier', 'Tactical Mastery')).toMatchObject({ fx: [{ k: 'script', id: 'warrior.tacticalMastery', v: [5, 10, 15, 20, 25] }] });
    expect(named('Prêtre', 'Spirit of Redemption')).toMatchObject({ fx: [{ k: 'script', id: 'priest.spiritOfRedemption', v: [1] }] });
    const codes = new Set(talents.flatMap((t) => t.none ?? []));
    expect([...codes].sort()).toEqual(['dispelResist', 'moveSpeed', 'noSpell', 'other', 'pushback', 'radius', 'range', 'stealth']);
  });

  it('send every modifier to a spell the class has, and every proc to a spell of the world', () => {
    const reach = (cls: string): SpellDef[] => {
      const out = new Map<number, SpellDef>();
      for (const l of CONTENT.classSpells[cls].lines) for (const r of l.ranks) out.set(r.id, CONTENT.spells[r.id]);
      for (let more = true; more; ) {
        more = false;
        for (const d of [...out.values()]) {
          const next = [...(d.triggers ?? []), ...(d.judgementSpell ? [d.judgementSpell] : []), ...d.effects.flatMap((e) => (e.kind === 'summon' && e.totemSpell ? [e.totemSpell] : []))];
          for (const id of next) if (CONTENT.spells[id] && !out.has(id)) {
            out.set(id, CONTENT.spells[id]);
            more = true;
          }
        }
      }
      // (A weapon enchant plays a companion spell, family and flags `reach`: Rockbiter Weapon (Passive), Windfury Weapon, a totem's Windfury and Flametongue procs.)
      const all = [...out.values()];
      for (const d of [...all]) for (const e of d.effects) if (e.kind === 'weaponEnchant' && e.reach) all.push({ ...d, family: e.reach.fam, familyFlags: e.reach.mask });
      return all;
    };
    const reaches = new Map<string, SpellDef[]>();
    for (const t of talents) {
      for (const f of t.fx) {
        if (f.k === 'mod') {
          // (A modifier aimed at the pet reaches the demons' and beasts' lines, `world.petSpells`, not the class's.)
          const key = f.to === 'pet' ? 'pets' : clsOf(t);
          const spells = reaches.get(key) ?? (f.to === 'pet' ? Object.values(CONTENT.petSpells).flatMap((p) => p.lines.flatMap((l) => l.ranks.map((r) => CONTENT.spells[r.id]))) : reach(clsOf(t)));
          reaches.set(key, spells);
          const hit = spells.filter((s) => s.family === f.fam && (BigInt(s.familyFlags) & BigInt(f.mask)) !== 0n);
          expect(hit.length, `${t.name} (${clsOf(t)}) family ${f.fam} mask ${f.mask}`).toBeGreaterThan(0);
        }
        if (f.k === 'proc') for (const s of f.spell) expect(CONTENT.spells[s], `${t.name}: spell ${s}`).toBeDefined();
      }
    }
  });

  it('never send a modifier to a line of another class, and send a weapon enchant’s talents to its companion spell (issue #126, #128)', () => {
    // A family number is a class's (the importer's `family`), but a spell of another class may wear it (the dump's Healing Way is family 10, the paladin's): no class's lines do.
    for (const t of talents) {
      for (const f of t.fx) {
        if (f.k !== 'mod' || f.to === 'pet') continue;
        for (const [cls, spells] of Object.entries(CONTENT.classSpells)) {
          if (cls === clsOf(t)) continue;
          const stray = spells.lines.filter((l) => l.ranks.some((r) => CONTENT.spells[r.id].family === f.fam && (BigInt(CONTENT.spells[r.id].familyFlags) & BigInt(f.mask)) !== 0n));
          expect(stray.map((l) => l.line), `${t.name} (${clsOf(t)}) family ${f.fam} mask ${f.mask} meets lines of ${cls}`).toEqual([]);
        }
      }
    }
    // The imbues and the totems' enchants carry the companion spell's family and flags the talents name.
    const enchants = Object.values(CONTENT.spells).flatMap((s) => s.effects.filter((e) => e.kind === 'weaponEnchant' && e.reach).map((e) => ({ s, reach: (e as { reach: { fam: number; mask: string } }).reach })));
    const named_ = (name: string) => new Set(enchants.filter((x) => x.s.name.startsWith(name)).map((x) => x.reach.mask));
    expect(named_('Rockbiter Weapon')).toEqual(new Set(['4194304']));
    expect(named_('Windfury Weapon')).toEqual(new Set(['8388608']));
    expect(named_('Windfury Totem')).toEqual(new Set(['8589934592']));
    expect(named_('Flametongue Totem')).toEqual(new Set(['17179869184']));
    expect(named_('Flametongue Weapon')).toEqual(new Set(['2097152']));
    expect(named_('Frostbrand Weapon')).toEqual(new Set(['16777216']));
    // The poisons' enchants have none: their proc spell wears the flags (the world has no line for the dump's enchant spell).
    expect(enchants.some((x) => x.s.name.includes('Poison'))).toBe(false);
    // Elemental Weapons reads its three effects (Flametongue Weapon is a line of the game now) and Improved Weapon Totems both.
    expect(named('Chaman', 'Elemental Weapons').none).toBeUndefined();
    expect(named('Chaman', 'Elemental Weapons').fx.map((f) => (f.k === 'mod' ? f.mask : ''))).toEqual(['4194304', '2097152', '8388608']);
    expect(named('Chaman', 'Improved Weapon Totems').none).toBeUndefined();
    expect(named('Chaman', 'Improved Weapon Totems').fx).toEqual([
      { k: 'mod', op: 'auraValue', pct: true, fam: 11, mask: '8589934592', v: [15, 30] },
      { k: 'mod', op: 'allEffects', pct: true, fam: 11, mask: '17179869184', v: [6, 12] },
    ]);
  });

  it('make an active talent a class line whose first rank the talent grants for nothing', () => {
    const lined = talents.filter((t) => t.line);
    expect(lined.length).toBeGreaterThanOrEqual(43);
    for (const t of lined) {
      const l = line(clsOf(t), t.line!);
      expect(l.talent, t.name).toBe(t.id);
      expect(l.ranks[0], t.name).toMatchObject({ id: t.ranks[0], price: 0 });
      expect(l.ranks[0].level, t.name).toBeGreaterThanOrEqual(1);
      // (A line talent's effect is its spell; a script is what a class adds to the spell's own numbers: Bloodthirst's heal, Shield Slam's block value.)
      expect(t.fx.filter((e) => e.k !== 'script' && e.to !== 'pet'), `${t.name}: the spell is its effect`).toEqual([]);
      // (A script on the pet, `to: 'pet'`, is not the spell's effect: the hunter's Intimidation arms its beast's next blow.)
    }
    // Consecration was a line already: now it is a talent's.
    expect(line('Paladin', 'Consecration').talent).toBe(named('Paladin', 'Consecration').id);
  });

  it('import issue #57’s five talent spells', () => {
    for (const [cls, name, ranks] of [['Guerrier', 'Mortal Strike', 4], ['Guerrier', 'Bloodthirst', 4], ['Guerrier', 'Shield Slam', 4], ['Chasseur', 'Aimed Shot', 6], ['Chaman', 'Mana Tide Totem', 3]] as const) {
      const t = named(cls, name);
      expect(t.line, name).toBe(name);
      expect(line(cls, name).ranks.length, name).toBe(ranks);
      expect(CONTENT.spells[t.ranks[0]], name).toBeDefined();
    }
    expect(CONTENT.classes.Chaman.hero?.totems?.elements.water).toContain('Mana Tide Totem');
    // The summon's creatures come with it: three Mana Tide Totems, one by rank of the totem.
    expect(Object.values(CONTENT.creatures).filter((c) => c.name.startsWith('Mana Tide Totem')).length).toBeGreaterThanOrEqual(3);
  });

  it('leave an active talent the strict parse cannot play as a pending one, without a line', () => {
    // (The class lanes gave nearly all of them a line, Moonkin Form since the talent data: the one left is marked with its reason.)
    const left = talents.filter((t) => !t.line && t.ranks.length === 1 && CONTENT.spells[t.ranks[0]] === undefined && t.none?.includes('other')).map((t) => t.name);
    expect(left.sort()).toEqual(['Lightwell']);
  });
});

describe('the hand tables', () => {
  it('are one file per class of the base, their entries named after the world’s talents', () => {
    expect(Object.keys(HAND).sort()).toEqual(Object.keys(CONTENT.classes).filter((c) => CONTENT.talentTabs.some((t) => t.cls === c)).sort());
    for (const cls of Object.keys(HAND)) {
      for (const [key, e] of entries(cls)) {
        const [id] = key.split(':').map(Number);
        const t = talents.find((x) => x.ranks[0] === id && clsOf(x) === cls);
        expect(t, `${cls} ${key}`).toBeDefined();
        expect(e.name, `${cls} ${key}`).toBe(t!.name);
        // Exactly one answer: effects, no mechanic (with its reason) or pending.
        const answers = [e.fx?.length ? 1 : 0, e.none ? 1 : 0, e.pending ? 1 : 0].reduce((a, b) => a + b, 0);
        expect(answers, `${cls} ${key}`).toBe(1);
        if (e.none) expect(e.why, `${cls} ${key}`).toBeTruthy();
      }
    }
  });

  it('say how many of their entries are still pending: it can only go down', () => {
    const counts = Object.fromEntries(Object.keys(HAND).map((cls) => [cls, entries(cls).filter(([, e]) => e.pending).length]));
    // eslint-disable-next-line no-console
    console.log(`pending hand-table entries by class: ${JSON.stringify(counts)} (total ${Object.values(counts).reduce((a, b) => a + b, 0)})`);
    for (const [cls, n] of Object.entries(counts)) expect(n, cls).toBeLessThanOrEqual(PENDING_NOW[cls]);
  });

  it('give a talent the « other » reason exactly while one of its entries is pending or says « other »', () => {
    for (const cls of Object.keys(HAND)) {
      const pending = new Set(entries(cls).filter(([, e]) => e.pending || e.none === 'other').map(([k]) => Number(k.split(':')[0])));
      for (const t of talents.filter((x) => clsOf(x) === cls)) expect(!!t.none?.includes('other'), `${cls} ${t.name}`).toBe(pending.has(t.ranks[0]));
    }
  });

  it('refuse a file of a class the config lacks or a table that is not an object', () => {
    const classes = Object.keys(CONTENT.classes);
    expect(() => readHandTables([{ file: 'Nobody.json', data: {} }], classes)).toThrow(/not a class of the config/);
    expect(() => readHandTables([{ file: 'Mage.json', data: [] }], classes)).toThrow(/expected an object/);
    expect(readHandTables([{ file: 'Mage.json', data: { '1': { name: 'x', pending: 'y' } } }], classes).Mage['1']).toEqual({ name: 'x', pending: 'y' });
  });
});

describe('the talents’ pictures', () => {
  it('give every talent and every tree its icon among the spell icons', () => {
    for (const t of talents) expect(client.spells[t.icon.toLowerCase()], `${t.name}: ${t.icon}`).toBeDefined();
    for (const t of CONTENT.talentTabs) expect(client.spells[t.icon.toLowerCase()], `${t.name}: ${t.icon}`).toBeDefined();
  });

  it('give every tree a background of its four quarters, 107 pixels wide', () => {
    for (const t of CONTENT.talentTabs) {
      const bg = client.art[talentBgId(t.bg)];
      expect(bg, t.bg).toBeDefined();
      expect(pictureSize(bg), t.bg).toEqual([107, 128]);
    }
  });

  it('hold the rank border, the arrows and the branches, lit and grey, each the same size', () => {
    expect(TALENT_ART_IDS).toHaveLength(1 + TALENT_ARROWS.length * 2 + TALENT_BRANCHES.length * 2);
    for (const id of TALENT_ART_IDS) expect(client.art[id], id).toBeDefined();
    const size = (id: string) => pictureSize(client.art[id]);
    expect(size(TALENT_RANK_ID)).toEqual([16, 16]);
    for (const d of TALENT_ARROWS) for (const lit of [true, false]) expect(size(talentArrowId(d, lit)), d).toEqual([16, 16]);
    for (const b of TALENT_BRANCHES) for (const lit of [true, false]) expect(size(talentBranchId(b, lit))[1], b).toBe(11);
    // The left arrow is the right one mirrored.
    const right = atlasTwin(`art:${talentArrowId('right')}`);
    const left = atlasTwin(`art:${talentArrowId('left')}`);
    expect([left.width, left.height]).toEqual([right.width, right.height]);
    for (let y = 0; y < right.height; y++) {
      for (let x = 0; x < right.width; x++) {
        const l = (y * left.width + x) * 4;
        const r = (y * right.width + (right.width - 1 - x)) * 4;
        expect(Array.from(left.data.subarray(l, l + 4)), `${x},${y}`).toEqual(Array.from(right.data.subarray(r, r + 4)));
      }
    }
  });

  it('cut a mirrored slice and put a background’s four quarters together', () => {
    const img = { width: 2, height: 1, data: new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]) };
    expect(Array.from((cutSlice(img, { file: 'x', rect: [0, 0, 2, 1], flipX: true }) as typeof img).data)).toEqual([4, 5, 6, 255, 1, 2, 3, 255]);
    expect(Array.from((cutSlice(img, { file: 'x', rect: [0, 0, 2, 1] }) as typeof img).data)).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
    const parts = talentBackground('warriorarms');
    expect(parts.map((p) => [p[0].replace('talentframe/warriorarms-', ''), p[1], p[2]])).toEqual([['topleft.png', 0, 0], ['topright.png', 256, 0], ['bottomleft.png', 0, 256], ['bottomright.png', 256, 256]]);
    // Quarters of 256×256, 64×256, 256×128 and 64×128 make the 320×384 the client draws.
    const sizes: Record<string, [number, number]> = { 'topleft.png': [256, 256], 'topright.png': [64, 256], 'bottomleft.png': [256, 128], 'bottomright.png': [64, 128] };
    const whole = compose(parts, (file) => {
      const [w, h] = sizes[file.replace('talentframe/warriorarms-', '')];
      return { width: w, height: h, data: new Uint8Array(w * h * 4).fill(255) };
    });
    expect(typeof whole === 'string' ? whole : [whole.width, whole.height]).toEqual([TALENT_BACKGROUND.rect[2], TALENT_BACKGROUND.rect[3]]);
  });
});


describe('spell pushback in the import (issue #579)', () => {
  const table = (columns: string[], rows: Value[][]) => new Cols({ columns, rows });
  const EFFECT = ['Effect', 'EffectDieSides', 'EffectBaseDice', 'EffectRealPointsPerLevel', 'EffectBasePoints', 'EffectImplicitTargetA', 'EffectImplicitTargetB', 'EffectApplyAuraName', 'EffectAmplitude', 'EffectMiscValue', 'EffectItemType', 'EffectTriggerSpell', 'EffectPointsPerComboPoint', 'EffectRadiusIndex', 'EffectChainTarget', 'EffectMultipleValue', 'DmgMultiplier'];
  const COLUMNS = [
    'Id', 'SpellName', 'Rank1', 'Attributes', 'AttributesEx', 'CastingTimeIndex', 'DurationIndex', 'RangeIndex', 'SpellFamilyName', 'SpellFamilyFlags', 'EquippedItemClass', 'InterruptFlags', 'ChannelInterruptFlags',
    ...[1, 2, 3].flatMap((j) => EFFECT.map((e) => `${e}${j}`)),
  ];
  const spell = (o: Record<string, Value>): Value[] => COLUMNS.map((c) => o[c] ?? (c === 'SpellName' || c === 'Rank1' ? '' : c === 'EquippedItemClass' ? -1 : 0));
  const client: SpellClient = {
    castTimes: { columns: ['ID', 'Base', 'PerLevel', 'Minimum'], rows: [{ ID: '1', Base: '0', PerLevel: '0', Minimum: '0' }, { ID: '16', Base: '1500', PerLevel: '0', Minimum: '1500' }] },
    durations: { columns: ['ID', 'Duration', 'DurationPerLevel', 'MaxDuration'], rows: [{ ID: '31', Duration: '8000', DurationPerLevel: '0', MaxDuration: '8000' }] },
    ranges: { columns: ['ID', 'RangeMax'], rows: [{ ID: '4', RangeMax: '30,30' }] },
    radii: { columns: ['ID', 'Radius'], rows: [] },
    misc: { columns: ['ID', 'SpellID', 'SpellIconFileDataID'], rows: [] },
    manifest: { columns: ['ID', 'FilePath', 'FileName'], rows: [] },
    enchantments: { columns: ['ID'], rows: [] },
  };
  const parser = (rows: Value[][], columns = COLUMNS) =>
    new SpellParser(
      {
        spells: table(columns, rows.map((r) => columns.map((c) => r[COLUMNS.indexOf(c)]))),
        chain: table(['spell_id', 'prev_spell', 'first_spell', 'rank', 'req_spell'], []),
        bonus: table(['entry', 'direct_bonus', 'dot_bonus', 'ap_bonus', 'ap_dot_bonus', 'comments'], []),
        threat: table(['entry', 'Threat', 'multiplier', 'ap_bonus'], []),
        creatureSpells: table(['entry', 'setId', 'spell1'], []),
      },
      client,
    );
  const bolt = (id: number, extra: Record<string, Value>) =>
    spell({ Id: id, SpellName: 'Fixture Bolt', RangeIndex: 4, CastingTimeIndex: 16, Effect1: 2, EffectBasePoints1: 9, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 6, ...extra });
  const channel = (id: number, extra: Record<string, Value>) => bolt(id, { AttributesEx: 0x4, CastingTimeIndex: 1, DurationIndex: 31, ...extra });

  it('marks a cast or a channel a hit never delays, and nothing on a dump without the columns', () => {
    const rows = [bolt(1, { InterruptFlags: 0xf }), bolt(2, { InterruptFlags: 0xd }), channel(3, { ChannelInterruptFlags: 0x7c0c }), channel(4, { ChannelInterruptFlags: 0x3c0c, InterruptFlags: 0xf }), bolt(5, { CastingTimeIndex: 1 })];
    const p = parser(rows);
    expect([1, 2, 3, 4, 5].map((id) => p.parse(id, { strict: true })!.steady)).toEqual([undefined, true, undefined, true, undefined]);
    const bare = parser(rows, COLUMNS.filter((c) => !c.endsWith('InterruptFlags')));
    expect([2, 4].map((id) => bare.parse(id, { strict: true })!.steady)).toEqual([undefined, undefined]);
  });

  it('reads the resist talents: an op 9 modifier is a `mod`, aura 149 a `stat`, neither « none »', () => {
    // A passive of two effects on a mage's bolt: a flat op 9 over its family mask (aura 107), and the resist aura (149).
    const talent = spell({
      Id: 9, SpellName: 'Fixture Soul', Attributes: 0x40, SpellFamilyName: 3,
      Effect1: 6, EffectApplyAuraName1: 107, EffectMiscValue1: 9, EffectItemType1: 1, EffectBasePoints1: 34, EffectDieSides1: 1, EffectBaseDice1: 1, EffectImplicitTargetA1: 1,
      Effect2: 6, EffectApplyAuraName2: 149, EffectBasePoints2: 69, EffectDieSides2: 1, EffectBaseDice2: 1, EffectImplicitTargetA2: 1,
    });
    const p = parser([talent, bolt(1, { SpellFamilyName: 3, SpellFamilyFlags: 1, InterruptFlags: 0xf })]);
    p.parse(1, { strict: true });
    const none = table(['entry'], []);
    const classes = { Mage: { lines: [{ line: 'Fixture Bolt', ranks: [{ id: 1 }] }] } } as unknown as Parameters<typeof classifyEffects>[2]['classes'];
    const out = classifyEffects(p, [p.describe(9)], { src: { affect: none, procEvent: none, petAuras: none }, classes, cls: 'Mage' }).map((o) => o.outcome);
    expect(out).toMatchObject([
      { tag: 'mod', fx: [{ k: 'mod', op: 'pushbackResist', fam: 3, mask: '1', v: [35] }] },
      { tag: 'stat', fx: [{ k: 'stat', aura: 'pushbackResist', v: [70] }] },
    ]);
  });
});
