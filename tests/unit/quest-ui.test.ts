import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { playQuest } from './helpers/quest-play.ts';
import { questNamed } from './helpers/quests.ts';
import { chainOf, chainWords, linesHTML, offerBlock, planLines, whereText } from '../../src/ui/quest-lines.ts';
import { bagFull, bagPut } from '../../src/sim/player.ts';
import { planQuest } from '../../src/sim/zone.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * What the quest windows say beyond the counts (v121, ui/quest-lines.ts): where an item line comes from, the chain a quest belongs to,
 * the lines of a plan, the reason an offer can't be taken. The windows' look is the e2e's.
 */

const ELWYNN = 'zone:12';
const WOLVES = 33;

const keeper = (n: number): Item => ({ name: `Anneau du futur ${n}`, quality: 'green', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 30, req: 30, price: 1, stats: [{ stat: 'Force', v: 5 }] });

describe('the objective lines', () => {
  const g = playQuest(CONTENT, ELWYNN, WOLVES, { level: 8, until: () => true }).g;
  const plan = planQuest(g, questNamed(CONTENT, ELWYNN, 'Wolves Across the Border'));

  it('a loot line says where the item drops, counted from the bag', () => {
    const [l] = planLines(g, plan);
    expect(l.text).toBe('Tough Wolf Meat : 0/8');
    expect(l.met).toBe(false);
    expect(l.where).toMatch(/^sur .*(Prowler|Young Wolf)/);
    expect(whereText(g, plan.goals[0])).toBe(l.where);
  });

  it('a quest done reads all met, and the html greys it with its lozenge and its place', () => {
    const [l] = planLines(g, plan, null, true);
    expect(l.text).toBe('Tough Wolf Meat : 8/8');
    expect(l.met).toBe(true);
    const html = linesHTML(planLines(g, plan));
    expect(html).toContain('◆ Tough Wolf Meat : 0/8');
    expect(html).toContain('qwhere');
  });
});

describe('chains: Classic’s titles, the steps counted from prev', () => {
  const g = playQuest(CONTENT, ELWYNN, WOLVES, { level: 8, until: () => true }).g;

  it('a part says its step and its length, the first its title; a quest on its own has none', () => {
    expect(chainOf(g, questNamed(CONTENT, ELWYNN, 'Wolves Across the Border'))).toEqual({ step: 3, of: 6, first: 'A Threat Within' });
    expect(CONTENT.zones.flatMap((z) => z.quests).some((q) => !chainOf(g, q))).toBe(true);
    let seen = 0;
    for (const z of CONTENT.zones) {
      for (const q of z.quests) {
        const c = chainOf(g, q);
        if (!c) continue;
        seen++;
        expect(c.step).toBeGreaterThanOrEqual(1);
        expect(c.of).toBeGreaterThanOrEqual(Math.max(2, c.step));
        if (c.step === 1) expect(c.first).toBe(q.name);
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('a successor is one step further in the same chain', () => {
    let checked = 0;
    for (const z of CONTENT.zones) {
      for (const q of z.quests) {
        const prev = q.prev?.length === 1 ? CONTENT.zones.flatMap((x) => x.quests).find((p) => p.id === q.prev![0]) : undefined;
        const a = prev && chainOf(g, prev);
        const b = chainOf(g, q);
        if (!a || !b || (q.side && q.side !== g.hero.race.faction)) continue;
        expect(b.first).toBe(a.first);
        expect(b.step).toBe(a.step + 1);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('its words: « 1re étape sur 2 », « 3e étape sur 13 »', () => {
    expect(chainWords({ step: 1, of: 2 })).toBe('1re étape sur 2');
    expect(chainWords({ step: 3, of: 13 })).toBe('3e étape sur 13');
  });
});

describe('the offer that can’t be taken', () => {
  it('a full bag blocks it with its reason, a free cell lifts it (what « Détruire » does)', () => {
    let g!: Parameters<typeof offerBlock>[0];
    playQuest(CONTENT, ELWYNN, WOLVES, {
      level: 8,
      before: (x) => {
        g = x;
        for (let i = 0; !bagFull(x); i++) bagPut(x, keeper(i), 1, true);
      },
      until: (x) => x.zone.phase === 'event' && x.zone.event?.kind === 'offer',
    });
    expect(offerBlock(g)).toBe('Ton sac est plein : il faut 1 place pour cette quête.');
    expect(g.dispatch({ type: 'destroyItem', bagIndex: 0 })).toBe(true);
    expect(offerBlock(g)).toBeNull();
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(true);
  });
});
