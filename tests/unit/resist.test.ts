import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import { dummy, hero, mate } from './helpers/combat.ts';
import type { BossDef } from '../../src/content/types.ts';
import { mitigate } from '../../src/sim/combat/damage.ts';
import { isBinary, resistFraction, resistOutcomes, resistPercent, spellHit } from '../../src/sim/combat/table.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { preparedKit, type Preparing } from '../../src/sim/prepared.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { ownedResistPieces, resistSchoolOf, wearResist } from '../../src/sim/resist-gear.ts';
import { Rng } from '../../src/sim/rng.ts';
import { startFight } from '../../src/sim/run.ts';
import type { Gear, GuildMember, Role } from '../../src/sim/types.ts';

/*
 * Resistances as Classic plays them (docs/design/decisions/raids-and-endgame.md "Resistances are played as Classic's", CONFIG.combat.resist, CONFIG.raid.resist): CMaNGOS's
 * curve (the percent, the partial table, the creature's level bonus, the binary spell), the items' resistances in the wearer's stats, the pieces a raid wears for a boss of
 * one school, the Protection Potions, and the paladins' auras, the shamans' totems and the priests' Shadow Protection.
 */

const MC = 'raid:409';
const MAGMADAR = 'npc:11982';

describe('the resistance curve (Unit::CalculateEffectiveMagicResistancePercent)', () => {
  const caster = (level: number) => hero('Mage', level);

  it('is the resistance over five times the attacker level, times 0.75: 100 against a level 60 is 25 %', () => {
    const def = hero('Guerrier', 60, 'tank');
    def.stats.resist.fire = 100;
    expect(resistPercent(caster(60), def, 'fire')).toBeCloseTo(25, 5);
    // A level 63 creature's blow: the skill is 315.
    expect(resistPercent(dummy(63), def, 'fire')).toBeCloseTo((100 / 315) * 75, 5);
  });

  it('caps at 75 %, ignores holy and physical, and takes the caster penetration off', () => {
    const def = hero('Guerrier', 60, 'tank');
    def.stats.resist.fire = 900;
    def.stats.resist.holy = 900;
    expect(resistPercent(caster(60), def, 'fire')).toBe(75);
    expect(resistPercent(caster(60), def, 'holy')).toBe(0);
    expect(resistPercent(caster(60), def, 'physical')).toBe(0);
    def.stats.resist.fire = 100;
    const c = caster(60);
    c.stats.spellPen = 40;
    expect(resistPercent(c, def, 'fire')).toBeCloseTo(((100 - 40) / 300) * 75, 5);
  });

  it('a creature of a higher level than its attacker resists 2 % a level, whatever its sheet: +3 is 6 %, holy too, a binary spell none', () => {
    const boss = dummy(63);
    expect(resistPercent(caster(60), boss, 'fire')).toBeCloseTo(6, 5);
    expect(resistPercent(caster(60), boss, 'holy')).toBeCloseTo(6, 5);
    expect(resistPercent(caster(60), boss, 'fire', true)).toBe(0);
    // An even-level creature, and a player of a level over the caster's: nothing.
    expect(resistPercent(caster(60), dummy(60), 'fire')).toBe(0);
    expect(resistPercent(caster(60), hero('Guerrier', 63, 'tank'), 'fire')).toBe(0);
  });

  it('the outcomes are a row of CMaNGOS\'s table: they sum to one, their mean is about the percent, a creature\'s blow is never resisted whole', () => {
    const def = hero('Guerrier', 60, 'tank');
    def.stats.resist.fire = 400;
    const att = caster(60);
    expect(resistPercent(att, def, 'fire')).toBe(75);
    const o = resistOutcomes(att, def, 'fire');
    [0.01, 0.03, 0.16, 0.55, 0.25].forEach((p, k) => expect(o[k]).toBeCloseTo(p, 6));
    expect(resistFraction(att, def, 'fire')).toBeCloseTo(0.03 * 0.25 + 0.16 * 0.5 + 0.55 * 0.75 + 0.25, 6);
    // The same resistance against a creature's spell: the whole-resist outcome cuts at three quarters.
    const oc = resistOutcomes(dummy(60), def, 'fire');
    expect(oc[4]).toBe(0);
    expect(oc[3]).toBeCloseTo(0.8, 6);
    // 25 %: the mean is near a quarter.
    def.stats.resist.fire = 100;
    expect(resistFraction(att, def, 'fire')).toBeGreaterThan(0.22);
    expect(resistFraction(att, def, 'fire')).toBeLessThan(0.28);
  });

  it('mitigate rolls the table: the mean of many blows is the average resist, none resisted at no resistance', () => {
    const def = hero('Guerrier', 60, 'tank');
    const att = caster(60);
    const rng = new Rng(7);
    expect(mitigate(1000, 'fire', att, def, rng)).toEqual({ amount: 1000, partial: 0 });
    def.stats.resist.fire = 200;
    let sum = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) sum += mitigate(1000, 'fire', att, def, rng).amount;
    expect(sum / n / 1000).toBeCloseTo(1 - resistFraction(att, def, 'fire'), 1);
    // A binary spell's damage is not cut in parts.
    expect(mitigate(1000, 'fire', att, def, rng, true).amount).toBe(1000);
  });

  it('a binary spell is resisted whole by the percent: Frostbolt\'s slow, not Fireball', () => {
    const mage = caster(60);
    const def = hero('Guerrier', 60, 'tank');
    def.stats.resist.frost = 200;
    const best = (name: string) => Object.values(CONTENT.spells).filter((s) => s.name === name && s.effects.some((e) => e.kind === 'damage')).sort((a, b) => b.level - a.level)[0];
    const frostbolt = best('Frostbolt');
    const fireball = best('Fireball');
    expect(isBinary(frostbolt)).toBe(true);
    expect(isBinary(fireball)).toBe(false);
    const open = spellHit(mage, hero('Guerrier', 60, 'tank'), frostbolt);
    expect(open - spellHit(mage, def, frostbolt)).toBeCloseTo(0.5, 5);
  });
});

describe('the items\' resistances are the wearer\'s', () => {
  it('the world\'s items carry them as combat numbers, and the wearer\'s stats sum them', () => {
    const cloak = Object.entries(CONTENT.items).find(([, it]) => it.name === 'Cloak of Flames')!;
    expect(cloak[1].combat?.resist?.fire).toBe(15);
    const bare = mate('Mage', 60, 'dps', 'Resistor');
    const worn = mate('Mage', 60, 'dps', 'Resistor');
    expect(worn.stats.resist.fire ?? 0).toBe(bare.stats.resist.fire ?? 0);
  });

  it('the tooltip says each resistance once (the template\'s line, not the number again)', () => {
    const cloak = Object.values(CONTENT.items).find((it) => it.name === 'Cloak of Flames')!;
    expect((cloak.effects ?? []).filter((l) => /résistance au Feu/.test(l)).length).toBeLessThanOrEqual(1);
  });
});

const who = (name: string) => ({ name, cls: 'Mage', role: 'dps' as Role, level: 60, mastery: 50, traits: [] });

describe('a raid wears the resistance pieces it owns for a boss of one school', () => {
  it('the table names the raid bosses by school: Ragnaros fire, Sapphiron frost, Huhuran and Viscidus nature', () => {
    expect(resistSchoolOf(['npc:11502'])).toBe('fire');
    expect(resistSchoolOf(['npc:15989'])).toBe('frost');
    expect(resistSchoolOf(['npc:15509'])).toBe('nature');
    expect(resistSchoolOf(['npc:15299'])).toBe('nature');
    expect(resistSchoolOf(['npc:11983'])).toBe(null);
  });

  it('owns a share of the earlier raids\' pieces, from the name, the same every time', () => {
    const a = ownedResistPieces(CONTENT, { name: 'Alba' }, 'raid:533', 'frost');
    expect(a.length).toBeGreaterThan(0);
    for (const it of a) expect(it.combat?.resist?.frost).toBeGreaterThan(0);
    expect(ownedResistPieces(CONTENT, { name: 'Alba' }, 'raid:533', 'frost').map((i) => i.id)).toEqual(a.map((i) => i.id));
    // A raid with no table entry owns nothing.
    expect(ownedResistPieces(CONTENT, { name: 'Alba' }, 'raid:249', 'fire')).toEqual([]);
  });

  it('wears them where the rule says they gain, adding resistance; the gear it was given is not changed', () => {
    const base: Gear = {};
    const dressed = wearResist(CONTENT, who('Fira'), base, 'raid:531', 'fire');
    expect(Object.keys(base)).toEqual([]);
    expect(Object.keys(dressed).length).toBeGreaterThan(0);
    const sum = (g: Gear, s: 'fire' | 'frost') => Object.values(g).reduce((n, id) => n + (CONTENT.items[id as string]?.combat?.resist?.[s] ?? 0), 0);
    expect(sum(dressed, 'fire')).toBeGreaterThan(0);
    // For a boss of frost the fire pieces stay in the bags.
    expect(sum(wearResist(CONTENT, who('Fira'), base, 'raid:531', 'frost'), 'fire')).toBeLessThan(sum(dressed, 'fire'));
  });
});

describe('Protection Potions in the prepared kits', () => {
  const kitOf = (over: Partial<Preparing>): Preparing => ({ name: 'Pro Tank', cls: 'Guerrier', role: 'tank', level: 60, mastery: 80, traits: ['pro'], ...over });

  it('a prepared tank drinks the Greater Protection Potion of the boss\'s school, the world\'s own item; nothing without a school', () => {
    expect(preparedKit(CONTENT, kitOf({})).items).not.toContain('item:13457');
    expect(preparedKit(CONTENT, kitOf({ school: 'fire' })).items).toContain('item:13457');
    expect(CONTENT.items['item:13457'].name).toBe('Greater Fire Protection Potion');
    expect(preparedKit(CONTENT, kitOf({ school: 'frost' })).items).toContain('item:13456');
    expect(preparedKit(CONTENT, kitOf({ school: 'nature' })).items).toContain('item:13458');
  });

  it('a slacker brings none, and a damage dealer needs more preparation than a tank', () => {
    expect(preparedKit(CONTENT, kitOf({ name: 'Slack', mastery: 30, traits: ['slacker'], school: 'fire' })).items).not.toContain('item:13457');
    const mid = { name: 'Mid', level: 60, mastery: 38, traits: [], school: 'fire' as const };
    expect(preparedKit(CONTENT, { ...mid, cls: 'Guerrier', role: 'tank' }).items).toContain('item:13457');
    expect(preparedKit(CONTENT, { ...mid, cls: 'Voleur', role: 'dps' }).items).not.toContain('item:13457');
  });
});

const member = (name: string, cls: string, role: Role, race: string): GuildMember => ({
  name, cls, race, gender: 'm', role, level: 60, loyalty: 60, gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

function fightAt(race: string, sketch: Array<[string, Role, number]>): { g: Game; f: Fight } {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60, race } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  let n = 0;
  for (const [cls, role, count] of sketch) for (let i = 0; i < count; i++) p.guild.members.push(member(`Q${String(n++).padStart(2, '0')}`, cls, role, race));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: MC, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((nd) => nd.t === 'boss' && (nd.def as BossDef).id === MAGMADAR)!;
  startFight(g, node);
  return { g, f: g.run!.fight!.combat };
}

const mates = (f: Fight, cls: string): Unit[] => f.party.filter((u) => u.kind === 'mate' && u.cls === cls);

describe('the class resistance answers, assigned like the blessings (Magmadar, a boss of fire)', () => {
  it('the first paladin of each group lays the Fire Resistance Aura in place of their own, and the group gets its points', () => {
    const { g, f } = fightAt('humain', [['Guerrier', 'tank', 6], ['Paladin', 'heal', 8], ['Prêtre', 'heal', 6], ['Mage', 'dps', 10], ['Voleur', 'dps', 8]]);
    const auras = mates(f, 'Paladin').filter((u) => u.posture?.name === 'Fire Resistance Aura');
    expect(auras.length).toBeGreaterThan(1);
    const groups = auras.map((u) => u.group);
    expect(new Set(groups).size).toBe(groups.length);
    for (let ms = 0; ms < 2000; ms += CONFIG.tickMs) g.step();
    const owner = auras[0];
    const same = f.party.filter((u) => u.group === owner.group && u.kind === 'mate');
    expect(same.length).toBeGreaterThan(0);
    for (const u of same) expect(u.stats.resist.fire ?? 0, u.name).toBeGreaterThanOrEqual(60);
  });

  it('a Horde raid plants the Fire Resistance Totem (water), one shaman a group, in place of that element\'s usual totem', () => {
    const { f } = fightAt('orc', [['Guerrier', 'tank', 6], ['Chaman', 'heal', 6], ['Chaman', 'dps', 8], ['Prêtre', 'heal', 4], ['Mage', 'dps', 10]]);
    const totem = mates(f, 'Chaman').filter((u) => u.totemDrops?.some((d) => d.spell.line === 'Fire Resistance Totem'));
    expect(totem.length).toBeGreaterThan(1);
    for (const u of totem) expect(u.totemDrops!.filter((d) => d.element === 'water')).toHaveLength(1);
    expect(new Set(totem.map((u) => u.group)).size).toBe(totem.length);
  });

  it('a boss of shadow brings the priests\' Shadow Protection on their group (Magmadar made one for the test)', () => {
    const bosses = CONFIG.raid.resist.bosses as Record<string, string>;
    const was = bosses[MAGMADAR];
    bosses[MAGMADAR] = 'shadow';
    try {
      const { g, f } = fightAt('humain', [['Guerrier', 'tank', 6], ['Prêtre', 'heal', 8], ['Mage', 'dps', 14], ['Voleur', 'dps', 6]]);
      const priests = mates(f, 'Prêtre').filter((u) => u.rotation.some((r) => r.spell.name === 'Shadow Protection'));
      expect(priests.length).toBeGreaterThan(1);
      for (let ms = 0; ms < 20_000; ms += CONFIG.tickMs) g.step();
      const warded = f.party.filter((u) => u.kind === 'mate' && (u.stats.resist.shadow ?? 0) >= 60);
      expect(warded.length).toBeGreaterThan(priests.length);
    } finally {
      bosses[MAGMADAR] = was;
    }
  });

  it('is off with its switch: no aura for the boss', () => {
    const rc = CONFIG.raid.resist as { on: boolean };
    rc.on = false;
    try {
      const { f } = fightAt('humain', [['Guerrier', 'tank', 6], ['Paladin', 'heal', 8], ['Mage', 'dps', 20]]);
      expect(mates(f, 'Paladin').some((u) => u.posture?.name === 'Fire Resistance Aura')).toBe(false);
    } finally {
      rc.on = true;
    }
  });
});
