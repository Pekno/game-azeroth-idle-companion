import { describe, expect, it } from 'vitest';
import { CONTENT, dj, openDoors } from './helpers/content.ts';
import { assertContent } from '../../src/content/index.ts';
import { easyDungeon } from './helpers/fight.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import { runTracker } from '../../src/ui/run-tracker.ts';

/*
 * The tracker's one block for a dungeon and a raid: every line but the time explains itself in the game's tooltip
 * (`data-stip`), never a native `title`, which the block's redraws (every 250 ms) would never let show.
 */

/** The block's lines: their class, text and tip. */
const linesOf = (html: string): { text: string; tip: string | null }[] =>
  [...html.matchAll(/<div class="[^"]*"(?: style="[^"]*")?(?: data-stip="([^"]*)")?>(.*?)<\/div>/g)].map((m) => ({
    tip: m[1] ?? null,
    text: m[2].replace(/<[^>]+>/g, ''),
  }));

function expectExplained(html: string): void {
  expect(html).not.toContain('title=');
  const bare = linesOf(html).filter((l) => !l.tip);
  expect(bare.map((l) => l.text.split(' ')[0])).toEqual(['Temps']);
}

function inDungeon(): { g: Game; r: Run } {
  const content = assertContent(easyDungeon(CONTENT, 'dungeon:36'));
  const g = new Game({ content, seed: 1, save: { ...defaultSave(CONTENT), level: 20 } });
  const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  const r = createRun(g, dj('dungeon:36'), 7, mates, false);
  g.run = r;
  g.mode = 'dungeon';
  return { g, r };
}

function inRaid(): { g: Game; r: Run } {
  const g = new Game({ content: CONTENT, seed: 1, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  const role = (i: number) => (i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps') as 'tank' | 'heal' | 'dps';
  for (let i = 0; i < 39; i++) {
    const r = role(i);
    p.guild.members.push({ name: `M${String(i).padStart(2, '0')}`, cls: r === 'tank' ? 'Guerrier' : r === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role: r, level: 60, loyalty: 60, gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 });
  }
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: 'raid:409', weekId: 'w1' })).toBe(true);
  return { g, r: g.run! };
}

describe('the run tracker', () => {
  it('explains every line of a dungeon but the time', () => {
    const { g, r } = inDungeon();
    const { width, html } = runTracker(g, r);
    expect(width).toBe(124);
    expectExplained(html);
    const lines = linesOf(html);
    expect(lines.find((l) => l.text.startsWith('Patience'))?.tip).toContain('vote pour t’exclure');
    expect(lines.find((l) => l.text.startsWith('Wipes'))?.tip).toContain('le groupe renonce');
    expect(lines.find((l) => l.text.startsWith('Rép.'))?.tip).toContain('Réputation');
    expect(lines.some((l) => l.text === 'Groupe soudé')).toBe(true);
    // The moments a run only has for a while: tips too.
    r.mode = 'rest';
    r.att = 1;
    expectExplained(runTracker(g, r).html);
    expect(linesOf(runTracker(g, r).html).some((l) => l.text === 'Le groupe se repose')).toBe(true);
  });

  it('explains every line of a raid but the time, and its own lines stay its own', () => {
    const { g, r } = inRaid();
    const { width, html } = runTracker(g, r);
    expect(width).toBe(150);
    expectExplained(html);
    const lines = linesOf(html);
    expect(lines.some((l) => l.text.startsWith('Préparation'))).toBe(true);
    expect(lines.some((l) => l.text.startsWith('Combats') || l.text.startsWith('Rép.') || l.text.startsWith('Prime'))).toBe(false);
    expect(lines.find((l) => l.text.startsWith('Wipes'))?.tip).toContain('pour la semaine');
  });

  it('shows the raid’s patience only under the master looter', () => {
    const { g, r } = inRaid();
    r.raid!.rule = 'dkp';
    expect(runTracker(g, r).html).not.toContain('Patience');
    r.raid!.rule = 'master';
    expect(runTracker(g, r).html).toContain('Patience');
  });
});

