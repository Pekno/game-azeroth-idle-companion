import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import { prepScore, preparedKit, type Preparing } from '../../src/sim/prepared.ts';
import type { ClassId, GuildMember, Role, Trait } from '../../src/sim/types.ts';

/*
 * A raid's members come prepared (sim/prepared.ts, CONFIG.potion.prepared): before a boss pull each brings their seat's real consumables, free, as
 * many as their mastery and tags say, deterministic by name; the hero keeps their own bags.
 */

const MC = 'raid:409';
const aura = (item: string): number => CONTENT.buffs[item].aura;
const who = (name: string, cls: ClassId, role: Role, mastery: number, traits: Trait[]): Preparing => ({ name, cls, role, level: 60, mastery, traits });

describe('a member’s kit', () => {
  it('a tryhard tank brings Fortitude, Greater Defense, a Sunfruit and a healing potion; a slacker brings nothing', () => {
    const t = preparedKit(CONTENT, who('Tryhard', 'Guerrier', 'tank', 65, ['tryhard']));
    expect(t.items).toEqual(['item:3825', 'item:13810', 'item:8951']);
    expect(t.healing).toBe(true);
    const s = preparedKit(CONTENT, who('Slacker', 'Guerrier', 'tank', 40, ['slacker']));
    expect(s.items).toEqual([]);
    expect(s.healing).toBe(false);
  });

  it('each seat has its own: a healer a flask of wisdom and the Sages, a caster the flask of power, a melee the Mongoose', () => {
    const heal = preparedKit(CONTENT, who('Pro Healer', 'Prêtre', 'heal', 80, ['pro']));
    expect(heal.items).toEqual(['item:13447', 'item:13813', 'item:9179', 'item:13511']);
    const mage = preparedKit(CONTENT, who('Pro Mage', 'Mage', 'dps', 80, ['pro']));
    expect(mage.items).toEqual(['item:13454', 'item:13813', 'item:13447', 'item:13512']);
    const rogue = preparedKit(CONTENT, who('Pro Rogue', 'Voleur', 'dps', 80, ['pro']));
    expect(rogue.items.slice(0, 3)).toEqual(['item:13452', 'item:13810', 'item:9206']);
  });

  it('the more prepared archetypes bring more, by tag and mastery', () => {
    const n = (mastery: number, traits: Trait[]) => preparedKit(CONTENT, who('Same Name', 'Mage', 'dps', mastery, traits)).items.length;
    expect(n(60, ['nolife'])).toBeGreaterThan(n(60, []));
    expect(n(60, [])).toBeGreaterThan(n(60, ['casual']));
    expect(n(60, ['casual'])).toBeGreaterThanOrEqual(n(60, ['slacker']));
    expect(n(90, [])).toBeGreaterThan(n(30, []));
  });

  it('comes from the person alone: the same name gives the same kit, the score never reads a stream', () => {
    const p = who('Bouclidur', 'Paladin', 'tank', 55, ['careful']);
    expect(preparedKit(CONTENT, p)).toEqual(preparedKit(CONTENT, { ...p }));
    expect(prepScore(p)).toBe(prepScore({ ...p }));
    expect(prepScore(p)).not.toBe(prepScore({ ...p, name: 'Autre' }));
  });
});

const member = (name: string, role: Role, mastery: number, traits: Trait[]): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits, mastery, dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Molten Core at its first boss, the fight built: a prepared tank (M00), a slacker mage (M20), the rest plain. */
function raidFight(): { g: Game; f: Fight } {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  g.player.role = 'dps';
  g.refreshHero();
  Object.assign(g.player.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) {
    const role: Role = i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps';
    const m = member(`M${String(i).padStart(2, '0')}`, role, 50, []);
    if (i === 0) Object.assign(m, { mastery: 70, traits: ['tryhard'] });
    if (i === 20) Object.assign(m, { mastery: 30, traits: ['slacker'] });
    g.player.guild.members.push(m);
  }
  g.player.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: MC, weekId: 'w1' })).toBe(true);
  startFight(g, g.run!.map.route.find((n) => n.t === 'boss')!);
  return { g, f: g.run!.fight!.combat };
}

const has = (u: Unit, spell: number): boolean => u.auras.some((a) => a.id === spell);

describe('a raid pull', () => {
  it('lays the kit on each member, the hero and the slacker left bare', () => {
    const { g, f } = raidFight();
    const named = (n: string) => f.party.find((u) => u.name === n)!;
    const tank = named('M00');
    for (const id of ['item:3825', 'item:13810', 'item:8951']) expect(has(tank, aura(id))).toBe(true);
    const slacker = named('M20');
    for (const id of ['item:13454', 'item:13813', 'item:13512']) expect(has(slacker, aura(id))).toBe(false);
    const hero = f.party.find((u) => u.kind === 'hero')!;
    expect(g.player.buffs).toHaveLength(0);
    for (const id of ['item:3825', 'item:8951', 'item:13452', 'item:13454', 'item:13511', 'item:13512']) expect(has(hero, aura(id))).toBe(false);
  });

  it('builds the same raid twice', () => {
    const a = raidFight().f.party.map((u) => `${u.name}:${u.auras.map((x) => x.id).sort().join(',')}`);
    const b = raidFight().f.party.map((u) => `${u.name}:${u.auras.map((x) => x.id).sort().join(',')}`);
    expect(a).toEqual(b);
  });
});
