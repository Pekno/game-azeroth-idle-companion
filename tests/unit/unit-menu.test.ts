import { describe, expect, it } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { createRun } from '../../src/sim/run.ts';
import { menuEntries } from '../../src/ui/unit-menu.ts';

/* The unit menu's lines (issue #145): the exclusion's wording by group, greyed with its reason, absent from a guild row. */

const labels = (g: Game, name: string, fromGuild: boolean): string[] => menuEntries(g, name, fromGuild).map((e) => e.label);

function inRun(raid: boolean): { g: Game; name: string } {
  const g = new Game({ content: CONTENT, seed: 1 });
  const me = meMate(g, 'dps');
  const mates = [me, ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => ({ ...newMember(g, g.rng.queue, role, true), traits: [], known: [] }))];
  g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
  g.run.mode = 'move';
  g.mode = 'dungeon';
  if (raid) g.run.raid = { members: [], others: [], def: { minLevel: 1 } } as never;
  return { g, name: mates[1].name };
}

describe('the unit menu’s lines', () => {
  it('a zone partner: Inspecter, Exclure du groupe, Annuler', () => {
    const g = new Game({ content: CONTENT, seed: 1 });
    const m = { ...newMember(g, g.rng.queue, 'heal', true), traits: [], known: [] };
    g.group.push(m);
    expect(labels(g, m.name, false)).toEqual(['Inspecter', 'Profil', 'Exclure du groupe', 'Annuler']);
    expect(menuEntries(g, m.name, false)[2].why).toBeUndefined();
  });

  it('a finder dungeon: the same wording; greyed with the reason while a vote is under way', () => {
    const { g, name } = inRun(false);
    expect(labels(g, name, false)).toEqual(['Inspecter', 'Profil', 'Exclure du groupe', 'Annuler']);
    g.run!.kickVote = name;
    expect(menuEntries(g, name, false)[2].why).toBe('Un vote est en cours.');
  });

  it('a raid says « Retirer du raid »', () => {
    const { g, name } = inRun(true);
    expect(labels(g, name, false)[2]).toBe('Retirer du raid');
  });

  it('a guild row has only Inspecter and Annuler, in the group or not', () => {
    const { g, name } = inRun(false);
    expect(labels(g, name, true)).toEqual(['Inspecter', 'Annuler']);
  });
});
