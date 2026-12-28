import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { encounterAt, startFight } from '../../src/sim/run.ts';
import { reach } from '../../src/sim/combat/area.ts';
import { foeOf } from '../../src/sim/combat/rotation.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * The raid encounters fought together (issue #158, CONFIG.raid.encounters): the first boss node the route reaches pulls the encounter's
 * bosses not yet down, the win clears all their nodes and keeps each in the lock, DKP and renown are paid once, and the tables roll by the
 * encounter's rule. The scripts themselves are tested in their own files.
 */

const NAXX = 'raid:533';
const AQ40 = 'raid:531';

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

function raidGame(raidId: string): Game {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  // Naxxramas's door (Honored with its faction and the attunement bought): open, as the balance block's raidGame opens it.
  for (const [raidId, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
    if (!p.attuned.includes(raidId)) p.attuned.push(raidId);
  }
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId, weekId: 'w1' })).toBe(true);
  return g;
}

/** The route's boss node of creature `id`. */
const nodeOf = (g: Game, id: string) => g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === id)!;

/** Every foe of the fight falls (a script's life to 0), then the run plays the win. */
function winNow(g: Game): void {
  const f = g.run!.fight!.combat;
  for (const u of [...f.foes]) f.setLife(u, 0, f.party[0]);
  for (let t = 0; t < 2000 && g.run!.mode === 'fight'; t += CONFIG.tickMs) g.step();
}

describe('the raid encounters fought together', () => {
  it('every encounter of the config names bosses of one raid of the world, each once', () => {
    const seen = new Set<string>();
    for (const e of CONFIG.raid.encounters) {
      const raid = CONTENT.raids.find((r) => e.bosses.every((b) => r.bosses.some((x) => x.id === b)));
      expect(raid, e.name).toBeTruthy();
      for (const b of e.bosses) {
        expect(seen.has(b)).toBe(false);
        seen.add(b);
      }
    }
  });

  it('the first Horseman the route reaches pulls the four, and the win clears their four nodes, DKP paid once', () => {
    const g = raidGame(NAXX);
    const r = g.run!;
    const first = r.map.route.find((n) => n.t === 'boss' && CONFIG.raid.encounters[2].bosses.includes((n.def as BossDef).id))!;
    const enc = encounterAt(r, first)!;
    expect(enc.def.name).toBe('Les quatre cavaliers');
    expect(enc.nodes.length).toBe(4);
    startFight(g, first);
    expect(r.fight!.combat.foes.map((u) => u.creature?.id).sort()).toEqual([...CONFIG.raid.encounters[2].bosses].sort());
    expect(r.fight!.combat.encounter?.bosses.length).toBe(4);
    const dkp = g.player.dkp;
    winNow(g);
    expect(enc.nodes.every((n) => n.cleared)).toBe(true);
    expect(r.raid!.down.length).toBe(4);
    expect(g.player.dkp - dkp).toBe(CONFIG.raid.dkp.perBoss);
  });

  it('a boss fought alone (Anub’Rekhan) is no encounter', () => {
    const g = raidGame(NAXX);
    expect(encounterAt(g.run!, nodeOf(g, 'npc:15956'))).toBeNull();
  });

  it('the bug trio drops only the last one’s table', () => {
    const g = raidGame(AQ40);
    const r = g.run!;
    const yauj = nodeOf(g, 'npc:15543');
    startFight(g, yauj);
    const f = r.fight!;
    expect(f.combat.foes.length).toBe(3);
    // Kri last: his table alone rolls (its own group of four items).
    const kri = f.combat.foes.find((u) => u.creature?.id === 'npc:15511')!;
    for (const u of f.combat.foes) if (u !== kri) f.combat.setLife(u, 0, f.combat.party[0]);
    expect(f.encounter!.fell.length).toBe(2);
    f.combat.setLife(kri, 0, f.combat.party[0]);
    expect(f.encounter!.fell[2]).toBe(kri.id);
  });

  it('a boss of an encounter of several stands apart: its own area reaches only those engaged with it', () => {
    const g = raidGame(NAXX);
    const r = g.run!;
    startFight(g, nodeOf(g, 'npc:16065'));
    const f = r.fight!.combat;
    const korth = f.foes.find((u) => u.creature?.id === 'npc:16064')!;
    const spell = { ...Object.values(CONTENT.spells)[0], maxTargets: 0 } as never;
    const hit = reach(f, korth, { r: 10, at: 'caster' }, spell, null);
    expect(hit.length).toBeGreaterThan(0);
    for (const u of hit) expect(u.id === korth.target || u.holds === korth.id || foeOf(u, f) === korth).toBe(true);
    // The raid's DPS are on the focus, another horseman: Korth'azz's area does not reach them.
    expect(hit.length).toBeLessThan(f.party.filter((u) => u.alive).length / 2);
  });

  it('Vek’lor makes no melee blow (his script keeps him out of melee), Vek’nilash does', () => {
    const g = raidGame(AQ40);
    const r = g.run!;
    startFight(g, nodeOf(g, 'npc:15276'));
    for (let t = 0; t < 15_000 && r.mode === 'fight'; t += CONFIG.tickMs) g.step();
    const f = r.fight!.combat;
    const swings = (id: string) => f.foes.find((u) => u.creature?.id === id)!.meter.bySpell.get(0)?.n ?? 0;
    expect(swings('npc:15276')).toBe(0);
    expect(swings('npc:15275')).toBeGreaterThan(0);
  });
});
