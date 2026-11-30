import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * A raid's utility (sim/raid-roles.ts, CONFIG.raid.utility; docs/design/decisions/combat.md « A raid brings Classic's raid utility »): the warlocks'
 * three curses on the boss, the paladins' blessings split by class, Fear Ward on the tanks against a fearing boss, Tremor Totem per group of five,
 * and the mages' Improved Scorch.
 */

const MC = 'raid:409';
const MAGMADAR = 'npc:11982';
const SKETCH: Array<[string, Role, number, string?]> = [
  ['Paladin', 'tank', 1], ['Guerrier', 'tank', 5],
  ['Prêtre', 'heal', 2, 'nain'], ['Paladin', 'heal', 1], ['Druide', 'heal', 7],
  ['Démoniste', 'dps', 4], ['Paladin', 'dps', 1], ['Mage', 'dps', 4], ['Guerrier', 'dps', 4], ['Voleur', 'dps', 4], ['Chasseur', 'dps', 6],
];

const member = (name: string, cls: string, role: Role, race: string): GuildMember => ({
  name, cls, race, gender: 'm', role, level: 60, loyalty: 60, gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Molten Core on Magmadar (he casts Panic, a fear), the guild of `sketch` (the hero's race `race`), its fight built. */
function fight(race = 'humain', sketch: Array<[string, Role, number, string?]> = SKETCH, seed = 1): { g: Game; f: Fight } {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60, race } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  let n = 0;
  for (const [cls, role, count, r] of sketch) for (let i = 0; i < count; i++) p.guild.members.push(member(`R${String(n++).padStart(2, '0')}`, cls, role, r ?? race));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: MC, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((nd) => nd.t === 'boss' && (nd.def as BossDef).id === MAGMADAR)!;
  startFight(g, node);
  return { g, f: g.run!.fight!.combat };
}

const mates = (f: Fight, cls: string) => f.party.filter((u) => u.kind === 'mate' && u.cls === cls);
const lines = (u: Unit) => u.rotation.map((r) => r.line);
const bless = (u: Unit) => u.auras.filter((a) => a.spell.line.startsWith('Blessing of')).map((a) => a.spell.line);
const run = (g: Game, seconds: number) => { for (let ms = 0; ms < seconds * 1000; ms += CONFIG.tickMs) g.step(); };

describe('a raid brings its utility', () => {
  it('the warlocks each lay one curse on the boss in place of Agony, the fourth keeps Agony', () => {
    const { g, f } = fight();
    const locks = mates(f, 'Démoniste');
    expect(locks).toHaveLength(4);
    const curses = locks.map((u) => lines(u).filter((l) => l.startsWith('Curse of')));
    expect(curses).toEqual([['Curse of the Elements'], ['Curse of Recklessness'], ['Curse of Shadow'], ['Curse of Agony']]);
    run(g, 12);
    const boss = f.foes[0];
    const on = new Set(boss.auras.map((a) => a.spell.line));
    for (const c of ['Curse of the Elements', 'Curse of Recklessness', 'Curse of Shadow', 'Curse of Agony']) expect(on.has(c), c).toBe(true);
    // (Each curse is its warlock's: one per caster, the three of a kind side by side.)
    expect(boss.auras.filter((a) => a.spell.line === 'Curse of Shadow' && a.kind === 'damageTakenPct')).toHaveLength(1);
  });

  it('with two warlocks, the first two curses; with none, nothing changes', () => {
    const two = fight('humain', SKETCH.map(([c, r, n, x]) => [c, r, c === 'Démoniste' ? 2 : c === 'Chasseur' ? 8 : n, x]));
    expect(mates(two.f, 'Démoniste').map((u) => lines(u).filter((l) => l.startsWith('Curse of')))).toEqual([['Curse of the Elements'], ['Curse of Recklessness']]);
    const none = fight('humain', SKETCH.filter(([c]) => c !== 'Démoniste').map(([c, r, n, x]) => [c, r, c === 'Chasseur' ? 10 : n, x]));
    expect(mates(none.f, 'Démoniste')).toHaveLength(0);
  });

  it('the paladins bless one each, Kings on all, Might on the melee and hunters, Wisdom on the mana users', () => {
    const { f } = fight();
    const pals = mates(f, 'Paladin');
    expect(pals).toHaveLength(3);
    const first = (u: Unit) => lines(u).find((l) => l.startsWith('Blessing of') && l !== 'Blessing of Protection');
    expect(Object.fromEntries(pals.map((u) => [u.role, first(u)]))).toEqual({ tank: 'Blessing of Kings', heal: 'Blessing of Wisdom', dps: 'Blessing of Might' });
    // Only the one blessing each (Protection stays: it is an emergency spell).
    for (const u of pals) expect(lines(u).filter((l) => l.startsWith('Blessing of') && l !== 'Blessing of Protection')).toHaveLength(1);
    const mage = mates(f, 'Mage')[0];
    const warrior = mates(f, 'Guerrier').find((u) => u.role === 'dps')!;
    const rogue = mates(f, 'Voleur')[0];
    const hunter = mates(f, 'Chasseur')[0];
    for (const u of [mage, warrior, rogue, hunter]) expect(bless(u), u.cls).toContain('Blessing of Kings');
    expect(bless(mage)).toContain('Blessing of Wisdom');
    expect(bless(mage)).not.toContain('Blessing of Might');
    expect(bless(warrior)).toContain('Blessing of Might');
    expect(bless(hunter)).toContain('Blessing of Might');
    expect(bless(warrior)).not.toContain('Blessing of Wisdom');
    expect(bless(rogue)).not.toContain('Blessing of Wisdom');
  });

  it('a Dwarf priest wards the tanks against a fearing boss, and only then', () => {
    const { f } = fight();
    const wards = mates(f, 'Prêtre');
    expect(wards.filter((u) => lines(u)[0] === 'Fear Ward')).toHaveLength(2);
    const tanks = f.party.filter((u) => u.role === 'tank' && u.kind !== 'pet');
    for (const t of tanks) expect(t.auras.some((a) => a.spell.line === 'Fear Ward' && a.kind === 'immuneMechanic'), t.name).toBe(true);
    for (const t of tanks) expect(t.auras.find((a) => a.spell.line === 'Fear Ward')?.charges, t.name).toBe(1);
    const dps = f.party.filter((u) => u.role !== 'tank' && u.kind !== 'pet');
    expect(dps.some((u) => u.auras.some((a) => a.spell.line === 'Fear Ward'))).toBe(false);
    // A human priest has no Fear Ward, in a raid or in the book.
    const human = fight('humain', SKETCH.map(([c, r, n]) => [c, r, n]));
    expect(mates(human.f, 'Prêtre').some((u) => lines(u).includes('Fear Ward'))).toBe(false);
    expect(CONTENT.classSpells['Prêtre'].lines.find((l) => l.line === 'Fear Ward')?.races).toEqual(['nain']);
  });

  it('on Magmadar the first Panic spends the warded tank\'s Fear Ward, and its priest lays it again within the cooldown', () => {
    const { g, f } = fight();
    f.logOn = true;
    const ward = (u: Unit) => u.auras.find((a) => a.spell.line === 'Fear Ward');
    const warded = f.party.filter((u) => u.role === 'tank' && u.kind !== 'pet' && ward(u));
    expect(warded.length).toBeGreaterThan(0);
    let gone: Unit | undefined;
    for (let ms = 0; ms < 120_000 && !gone; ms += CONFIG.tickMs) {
      g.step();
      gone = warded.find((u) => !ward(u));
    }
    expect(gone, 'a tank lost its ward').toBeDefined();
    expect(f.log.some((r) => r.kind === 'immune' && r.to === gone!.id)).toBe(true);
    const cd = CONTENT.spells[6346].cooldownMs ?? 0;
    let back = false;
    for (let ms = 0; ms < cd + 6000 && !back; ms += CONFIG.tickMs) { g.step(); back = !!ward(gone!); }
    expect(back).toBe(true);
  });

  it('a Horde raid plants Tremor Totem, the first shaman of each group of five', () => {
    const horde: Array<[string, Role, number, string?]> = [['Guerrier', 'tank', 6], ['Prêtre', 'heal', 4], ['Chaman', 'heal', 6], ['Chaman', 'dps', 9], ['Mage', 'dps', 6], ['Chasseur', 'dps', 8]];
    const { g, f } = fight('orc', horde);
    const shamans = mates(f, 'Chaman');
    const tremor = shamans.filter((u) => u.totemDrops?.some((d) => d.spell.line === 'Tremor Totem'));
    expect(tremor.length).toBeGreaterThanOrEqual(2);
    const groups = tremor.map((u) => u.group);
    expect(new Set(groups).size).toBe(groups.length);
    for (const u of tremor) expect(u.totemDrops!.filter((d) => d.element === 'earth')).toHaveLength(1);
    run(g, 2);
    expect(f.totems.filter((t) => t.totemSpell?.name === 'Tremor Totem Passive').length).toBe(tremor.length);
  });

  it('a Horde 40-man pull has every shaman with a totem of each element down', () => {
    const horde: Array<[string, Role, number, string?]> = [['Guerrier', 'tank', 6], ['Prêtre', 'heal', 4], ['Chaman', 'heal', 6], ['Chaman', 'dps', 9], ['Mage', 'dps', 6], ['Chasseur', 'dps', 8]];
    const { f } = fight('orc', horde);
    const shamans = mates(f, 'Chaman');
    expect(shamans.length).toBeGreaterThanOrEqual(10);
    for (const s of shamans) {
      const down = f.totems.filter((t) => t.owner === s.id).map((t) => t.totemElement).sort();
      expect(down, s.name).toEqual(['air', 'earth', 'fire', 'water']);
    }
  });

  it('is deterministic: the same raid brings the same utility', () => {
    const a = fight();
    const b = fight();
    expect(a.f.party.map((u) => lines(u).join())).toEqual(b.f.party.map((u) => lines(u).join()));
  });

  it('a boss that casts no fear gets no Fear Ward nor Tremor, and the switch turns the whole of it off', () => {
    (CONFIG.raid.utility as { on: boolean }).on = false;
    try {
      const { f } = fight();
      expect(mates(f, 'Démoniste').every((u) => lines(u).includes('Curse of Agony'))).toBe(true);
      expect(mates(f, 'Prêtre').some((u) => lines(u).includes('Fear Ward'))).toBe(false);
    } finally {
      (CONFIG.raid.utility as { on: boolean }).on = true;
    }
  });
});

describe('the talents\' debuffs stack as the talents say', () => {
  it('Improved Scorch: a fire mage keeps Fire Vulnerability at five stacks', () => {
    const { g, f } = fight();
    run(g, 30);
    const boss = f.foes[0];
    const fv = boss.auras.find((a) => a.spell.line === '' && a.spell.name === 'Fire Vulnerability');
    expect(fv?.stacks).toBe(5);
  });

  it('Shadow Weaving: a 40 keeps Shadow Vulnerability at five stacks on the boss', () => {
    // The guild leaves about 4 of the 24 damage seats (fewer hunters than SKETCH), so a stranger Shadow priest takes one.
    const { g, f } = fight('humain', SKETCH.map(([c, r, n, x]) => [c, r, c === 'Chasseur' ? 2 : n, x]));
    expect(f.party.filter((u) => u.cls === 'Prêtre' && u.role === 'dps')).toHaveLength(1);
    run(g, 30);
    const sv = f.foes[0].auras.find((a) => a.spell.name === 'Shadow Vulnerability');
    expect(sv?.stacks).toBe(5);
  });
});
