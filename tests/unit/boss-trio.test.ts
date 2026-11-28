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
 * The bug trio's script (src/sim/combat/boss-scripts/trio.ts, CMaNGOS boss_bug_trio.cpp): when one of the three falls the others are healed
 * after the walk and the devour delay, Yauj's fall brings her Brood, Vem's gives Vengeance to the bugs still standing, and only the last to fall
 * drops. Lord Kri's poison cloud is not played (a persistent area creature the fight cannot play yet).
 */

const AQ40 = 'raid:531';
const YAUJ = 'npc:15543';
const KRI = 'npc:15511';
const VEM = 'npc:15544';
const BROOD = 'npc:15621';
const VENGEANCE = 25790;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

function raidGame(): Game {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  for (const [raidId, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
    if (!p.attuned.includes(raidId)) p.attuned.push(raidId);
  }
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: AQ40, weekId: 'w1' })).toBe(true);
  return g;
}

/** The trio's fight, pulled at Yauj's node: the combat and the three bosses by creature id. */
function pulled(g = raidGame()) {
  const yaujNode = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === YAUJ)!;
  startFight(g, yaujNode);
  const f = g.run!.fight!.combat;
  const boss = (id: string) => f.foes.find((u) => u.creature?.id === id)!;
  return { g, f, yauj: boss(YAUJ), kri: boss(KRI), vem: boss(VEM) };
}

const slay = (f: Fight, u: Unit) => f.setLife(u, 0, f.party[0]);
const brood = (f: Fight) => f.foes.filter((u) => u.creature?.id === BROOD);

describe('the bug trio', () => {
  it('the others go back to full life after the walk and hold still for the devour delay', () => {
    const { f, yauj, kri, vem } = pulled();
    kri.hp = kri.stats.hpMax / 2;
    vem.hp = vem.stats.hpMax / 2;
    const at = f.now;
    slay(f, yauj);
    // They are held (no swing, no cast) for the walk and the 2 s, and not yet healed.
    expect(kri.stunnedUntil).toBe(at + 2500);
    expect(vem.stunnedUntil).toBe(at + 2500);
    expect(kri.hp).toBeLessThan(kri.stats.hpMax * 0.6);
    f.advance(at + 600);
    expect(kri.alive && vem.alive).toBe(true);
    expect(kri.hp).toBeGreaterThan(kri.stats.hpMax * 0.9);
    expect(vem.hp).toBeGreaterThan(vem.stats.hpMax * 0.9);
  });

  it('the second to fall is eaten by the last, who is healed again', () => {
    const { f, yauj, kri, vem } = pulled();
    slay(f, yauj);
    f.advance(f.now + 3000);
    vem.hp = vem.stats.hpMax / 2;
    const at = f.now;
    slay(f, kri);
    expect(vem.stunnedUntil).toBe(at + 2500);
    f.advance(at + 600);
    expect(vem.hp).toBeGreaterThan(vem.stats.hpMax * 0.9);
  });

  it('a survivor that falls on the way is not healed', () => {
    const { f, yauj, kri } = pulled();
    slay(f, yauj);
    slay(f, kri);
    f.advance(f.now + 1000);
    expect(kri.alive).toBe(false);
    expect(kri.hp).toBeLessThanOrEqual(0);
  });

  it('Yauj’s fall brings ten of her Brood, and the fight is not won while they stand, even after the last boss', () => {
    const { f, yauj, kri, vem } = pulled();
    expect(brood(f).length).toBe(0);
    slay(f, yauj);
    expect(brood(f).length).toBe(10);
    expect(brood(f).every((u) => u.alive && u.side === 'foe')).toBe(true);
    slay(f, kri);
    slay(f, vem);
    expect(f.over).toBeNull();
    const young = brood(f);
    for (let k = 0; k < young.length; k++) {
      expect(f.over).toBeNull();
      slay(f, young[k]);
    }
    expect(f.over).toBe('win');
  });

  it('Vem’s fall gives Vengeance to the two others, and only to them', () => {
    const { f, yauj, kri, vem } = pulled();
    const has = (u: Unit) => u.auras.some((a) => a.id === VENGEANCE);
    slay(f, vem);
    expect(has(yauj) && has(kri)).toBe(true);
    expect(f.foes.filter(has).length).toBe(2);
    expect(brood(f).length).toBe(0);
  });

  it('Vem last has no one left to give Vengeance to, Kri’s fall casts nothing', () => {
    const { f, yauj, kri, vem } = pulled();
    slay(f, kri);
    expect([yauj, vem].some((u) => u.auras.some((a) => a.id === VENGEANCE))).toBe(false);
    expect(f.foes.length).toBe(3);
    slay(f, yauj);
    slay(f, vem);
    expect(f.foes.filter((u) => u.creature?.id === BROOD).length).toBe(10);
  });

  it('only the last to fall drops: its table alone is rolled', () => {
    const { g, f, yauj, kri, vem } = pulled();
    const r = g.run!;
    slay(f, yauj);
    slay(f, kri);
    slay(f, vem);
    expect(r.fight!.encounter!.fell).toEqual([yauj.id, kri.id, vem.id]);
    for (const u of brood(f)) slay(f, u);
    for (let t = 0; t < 3000 && r.mode === 'fight'; t += CONFIG.tickMs) g.step();
    expect(r.mode).not.toBe('fight');
    // Vem's table holds its own group and the 100 % Insignia the three share; Yauj's and Kri's own sets did not roll.
    const own = (id: string): string[] => {
      const t = CONTENT.lootTables[`creature:${id.slice(4)}`];
      return (t.groups ?? []).flat().flatMap((x) => (x && 'item' in x && x.item ? [x.item] : []));
    };
    const vemsOwn = new Set(own(VEM));
    const others = [...own(YAUJ), ...own(KRI)].filter((i) => !vemsOwn.has(i));
    expect(others.length).toBeGreaterThan(0);
    for (const i of others) expect(r.dropped.has(i)).toBe(false);
    expect(r.dropped.has('item:21229')).toBe(true);
  });
});
