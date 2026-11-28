import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { eatBlock } from '../../src/sim/zone.ts';

/*
 * The `eat` command (zone.ts eatByHand, #105): on the walk between two pulls, a right click on the food or the drink makes the hero sit and
 * eat (or drink) one now, the walk going on from where it stopped once the rest is over; refused with a red line otherwise.
 */

const kit = { supplies: { food: 5, drink: 5, potion: 0, mana: 0 }, restock: { food: 5, drink: 5, potion: 0, mana: 0 } };

/** A level-20 human mage in Westfall (a doll of blues), the group alone. */
function hero(over: object = {}, seed = 5): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' }), zone: 'zone:40', level: 20, equipment: dollOf(CONTENT, 'Mage', 20, 'blue'), ...kit, ...over } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}

const said = (g: Game): Array<{ text: string; tone?: string }> =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [{ text: e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join(''), tone: e.tone }] : []));

/** Half-way through the walk to the next step, the hero hurt and short of mana. */
function midWalk(g: Game): void {
  for (let t = 0; t < 2000; t += CONFIG.tickMs) g.step();
  expect(g.zone.phase).toBe('wait');
  g.group[0].hp = 60;
  g.group[0].mana = 50;
  g.takeEvents();
}

describe('eat', () => {
  it('on the walk: the hero sits down now, one food is eaten, and the walk goes on from where it stopped once rested', () => {
    const g = hero();
    midWalk(g);
    const at = g.zone.t;
    g.dispatch({ type: 'eat', kind: 'food' });
    expect(g.zone.phase).toBe('rest');
    expect(g.player.supplies.food).toBe(4);
    expect(g.zone.meal.food.left).toBeGreaterThan(0);
    expect(g.zone.walkFrom).toBe(at);
    expect(g.zone.track[g.zone.outing].meals).toBe(1);
    const lines = said(g);
    expect(lines.some((l) => /^Tu t’assois pour manger : .+ \(encore 4\)\.$/.test(l.text))).toBe(true);
    // The other kind joins the meal under way (no second sit-down); the same kind again is refused.
    g.dispatch({ type: 'eat', kind: 'drink' });
    expect(g.player.supplies.drink).toBe(4);
    expect(g.zone.meal.drink.left).toBeGreaterThan(0);
    expect(said(g).some((l) => l.text.startsWith('Tu bois aussi : '))).toBe(true);
    g.dispatch({ type: 'eat', kind: 'food' });
    expect(said(g)).toContainEqual({ text: 'Tu manges déjà.', tone: 'red' });
    expect(g.player.supplies.food).toBe(4);
    // Rested: back on the road at the walk's own moment, and the rest of it before the next step.
    for (let t = 0; g.zone.phase === 'rest' && t < 120_000; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('wait');
    expect(g.zone.t).toBeGreaterThanOrEqual(at);
    expect(g.zone.t).toBeLessThan(at + 2 * CONFIG.tickMs);
    expect(g.zone.walkFrom).toBe(0);
    let left = 0;
    for (; g.zone.phase === 'wait'; left += CONFIG.tickMs) g.step();
    expect(left).toBeCloseTo(stepWaitMs(g) - at, -2);
  });

  it('refused with a red line: at full life, none left, in a fight, dead', () => {
    const g = hero();
    for (let t = 0; t < 1000; t += CONFIG.tickMs) g.step();
    g.group[0].hp = 100;
    g.group[0].mana = 100;
    g.takeEvents();
    g.dispatch({ type: 'eat', kind: 'food' });
    g.dispatch({ type: 'eat', kind: 'drink' });
    expect(said(g)).toEqual([{ text: 'Tu es déjà en pleine forme.', tone: 'red' }, { text: 'Ton mana est déjà au maximum.', tone: 'red' }]);
    expect(g.zone.phase).toBe('wait');

    const none = hero({ supplies: { food: 0, drink: 5, potion: 0, mana: 0 } });
    midWalk(none);
    none.dispatch({ type: 'eat', kind: 'food' });
    expect(said(none)).toEqual([{ text: 'Tu n’as plus rien à manger.', tone: 'red' }]);
    expect(none.zone.phase).toBe('wait');

    const busy = hero();
    for (let t = 0; busy.zone.phase !== 'fight' && t < 60_000; t += CONFIG.tickMs) busy.step();
    busy.group[0].hp = 50;
    busy.takeEvents();
    expect(eatBlock(busy, 'food')).toBe('busy');
    busy.dispatch({ type: 'eat', kind: 'food' });
    expect(said(busy)).toEqual([{ text: 'Tu ne peux manger qu’en chemin, entre deux étapes.', tone: 'red' }]);
    expect(busy.player.supplies.food).toBe(5);

    const dead = hero();
    midWalk(dead);
    dead.group[0].hp = 0;
    expect(eatBlock(dead, 'food')).toBe('dead');
  });

  it('a hero who drinks nothing has no drink to take', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 10, ...kit } });
    expect(eatBlock(g, 'drink')).toBe('none');
  });

  it('replays exactly: the journal carries the command', () => {
    const init = { seed: 9, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' }), zone: 'zone:40', level: 20, equipment: dollOf(CONTENT, 'Mage', 20, 'blue'), ...kit } };
    const g = new Game(init);
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    // (Nothing outside the journal touches the game: the hero eats when the fights have hurt them, on a walk.)
    for (let i = 0; i < 2000 && g.player.supplies.food === 5; i++) {
      for (let t = 0; t < 10; t++) g.step();
      if (g.zone.phase === 'wait' && g.group[0].hp < 95) g.dispatch({ type: 'eat', kind: 'food' });
    }
    expect(g.journal.some((j) => j.cmd.type === 'eat')).toBe(true);
    for (let t = 0; t < 2000; t++) g.step();
    expect(fingerprint(replay(init, g.journal, g.tick))).toBe(fingerprint(g));
  });
});
