import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { fell, noRetreat } from './helpers/fight.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { newMember } from '../../src/sim/members.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';
import { fallenMs, ghostRunMs, rezzer } from '../../src/sim/zone.ts';
import { zoneRez } from '../../src/sim/zone/trip.ts';

/* The zone's fallen phase pays the rez spell (#618): its cast, its mana, the rank's amounts, and a drink first when short. */

type Partner = [Role, string, ClassId, number];

/** What the game said since the last call. */
const said = (g: Game): string[] =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('')] : []));

/** A level-20 hero with these partners, the `down` one dead in the group's first fight, stepped to the wait that follows the win. */
function fallen(partners: Partner[], down: number, cls: ClassId = 'Mage', race = 'gnome', role?: Role): Game {
  const g = new Game({ seed: 21, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls, role }), level: 20 } });
  g.settings.invitePolicy = 'none';
  // (Staging: a member a hair from death would break off, #573.)
  noRetreat();
  for (const [r, name, c, level] of partners) g.group.push({ ...newMember(g, g.rng.zone, r, true), name, cls: c, level, gender: 'm' as const, temp: true, questsLeft: 9, traits: [] });
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  const until = (done: () => boolean) => {
    for (let i = 0; !done(); i++) {
      if (i > 50000) throw new Error(`never (phase ${g.zone.phase})`);
      g.step();
    }
  };
  until(() => g.zone.phase === 'fight');
  said(g);
  // (The monsters outlast the blow that fells, then die at the next.)
  const foes = g.zone.fight!.combat.foes;
  for (const u of foes) u.hp = u.base.hpMax = u.stats.hpMax = 1e7;
  fell(g, g.group[down]);
  until(() => g.group[down].hp <= 0);
  for (const u of foes) u.hp = 1;
  until(() => g.zone.phase === 'fallen');
  return g;
}

/** Steps until the body stands; returns the ticks it took and the caster's mana just before the cast landed. */
function raise(g: Game, body: Mate, by: Mate): { ticks: number; manaBefore: number } {
  let ticks = 0;
  let manaBefore = by.mana;
  while (body.hp <= 0) {
    if (ticks > 50000) throw new Error('never stood');
    manaBefore = by.mana;
    g.step();
    ticks++;
  }
  return { ticks, manaBefore };
}

const PRIEST: Partner = ['heal', 'Aelwyn', 'Prêtre', 12];

describe('the rez of the zone', () => {
  it('a priest partner raises the fallen mage with rank 1’s amounts after the spell’s cast, paying its cost', () => {
    const g = fallen([PRIEST], 0);
    const [me, priest] = g.group;
    priest.mana = 90;
    const rez = zoneRez(g)!;
    expect(rez.spell.name).toBe('Resurrection');
    expect(fallenMs(g)).toBe(rez.spell.castMs);
    expect(rez.costPct).toBeGreaterThan(0);
    const hpMax = heroUnitOf(g).stats.hpMax;
    const { ticks, manaBefore } = raise(g, me, priest);
    expect(Math.abs(ticks * CONFIG.tickMs - rez.spell.castMs)).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    // Rank 1: 70 life, whatever the body's pool.
    expect(me.hp).toBeCloseTo((100 * 70) / hpMax, 6);
    expect(me.hp).toBeLessThan(100);
    // (Within a tick of regeneration.)
    expect(priest.mana).toBeCloseTo(manaBefore - rez.costPct, 0);
    const lines = said(g);
    expect(lines).toContain('Aelwyn lance Résurrection sur toi (10 s).');
    expect(lines).toContain('Tu te relèves.');
    expect(lines.filter((l) => l.includes('boit avant'))).toHaveLength(0);
  });

  it('with no mana and no drink, the rezzer waits on the natural regeneration, and the wait is bounded', () => {
    const g = fallen([PRIEST], 0);
    const [me, priest] = g.group;
    priest.mana = 0;
    priest.stock = { food: 0, drink: 0 };
    delete priest.meal;
    const { costPct, ms } = zoneRez(g)!;
    said(g);
    const { ticks } = raise(g, me, priest);
    const took = ticks * CONFIG.tickMs;
    expect(took).toBeGreaterThan(ms + 1000);
    expect(took).toBeLessThanOrEqual((costPct / CONFIG.zone.rest.natural) * 1000 + ms + 3 * CONFIG.tickMs);
    const lines = said(g);
    // Nothing is drunk, so no line says so.
    expect(lines.filter((l) => l.includes('boit avant'))).toHaveLength(0);
    expect(lines.filter((l) => l.startsWith('Aelwyn lance Résurrection'))).toHaveLength(1);
  });

  it('a rezzer short of mana drinks from their stock and casts sooner', () => {
    const g = fallen([PRIEST], 0);
    const [me, priest] = g.group;
    priest.mana = 0;
    priest.stock = { food: 0, drink: 5 };
    delete priest.meal;
    const { costPct, ms } = zoneRez(g)!;
    said(g);
    const { ticks } = raise(g, me, priest);
    expect(said(g).filter((l) => l === 'Aelwyn boit avant de lancer Résurrection.')).toHaveLength(1);
    expect(priest.stock.drink).toBeLessThan(5);
    expect(ticks * CONFIG.tickMs).toBeLessThan((costPct / CONFIG.zone.rest.natural) * 1000 + ms);
    expect(priest.meal).toBeUndefined();
  });

  it('a retribution paladin hero raises a partner', () => {
    const g = fallen([['dps', 'Brokk', 'Guerrier', 20]], 1, 'Paladin', 'humain', 'dps');
    const [me, brokk] = g.group;
    expect(rezzer(g)).toBe(me);
    me.mana = 100;
    const { ms, rise } = zoneRez(g)!;
    raise(g, brokk, me);
    expect(brokk.hp).toBe(rise.hp);
    // (A warrior has no mana pool.)
    expect(brokk.mana).toBe(100);
    const lines = said(g);
    expect(lines).toContain(`Tu lances Rédemption sur Brokk (${ms / 1000} s).`);
    expect(lines).toContain('Brokk se relève.');
  });

  it('a group with no class that raises still waits for the ghost run', () => {
    const g = fallen([['dps', 'Brokk', 'Guerrier', 20]], 1);
    const brokk = g.group[1];
    expect(rezzer(g)).toBeNull();
    expect(zoneRez(g)).toBeNull();
    expect(fallenMs(g)).toBe(ghostRunMs(g));
    raise(g, brokk, g.group[0]);
    expect(brokk.hp).toBe(CONFIG.zone.death.rezAt);
  });
});
