import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint } from '../../src/sim/headless.ts';
import { repairBill } from '../../src/sim/forge.ts';
import type { Item } from '../../src/sim/types.ts';
import { poor, suggestZone } from '../../src/sim/zone.ts';


/*
 * The broke hero's way out (issue #66, point 5): worn gear broken and no gold (nor junk) to pay the Forge. With « Voyager
 * automatiquement » they set off for the zone suggested for five levels below their own, and the rule that moves a hero up out
 * of a zone below their level waits; once the bill is paid for, the usual rule takes them back. Without it, one line per spell
 * of poverty. Read from the state: nothing saved.
 */

const TANARIS = 'zone:440';
const STRANGLETHORN = 'zone:33';

/** A level-50 chest worth the Forge's bill: Classic's 100 points, repaired by the plate column. */
const chest = (over: Partial<Item> = {}): Item => ({ name: 'Plastron d’essai', quality: 'green', kind: 'chest', slot: 'chest', use: ['Guerrier'], level: 50, price: 20_000, armor: 400, stats: [{ stat: 'Endurance', v: 30 }], maxDur: 100, dcost: 23, ...over });

/** A level-50 warrior in Tanaris in a green doll that is all broken, with `gold` copper. */
function broke(gold = 0, seed = 5): Game {
  const equipment = dollOf(CONTENT, 'Guerrier', 50, 'green');
  equipment.chest = chest({ dur: 0 });
  // Every piece with durability broken: a bill the gold and the junk of a few minutes' road don't reach.
  for (const it of Object.values(equipment)) if (it?.maxDur) it.dur = 0;
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 50, zone: TANARIS, gold, equipment } });
  g.settings.invitePolicy = 'none';
  g.settings.autoTravel = true;
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 10 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, zone ${g.player.zone})`);
    g.step();
  }
}

const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
const LINE = 'Ton équipement est cassé et tu n’as pas de quoi le réparer';

describe('poor(g)', () => {
  it('is a broken worn piece and gold plus junk short of the Forge’s bill', () => {
    const g = broke(0);
    expect(repairBill(g)).toBeGreaterThan(0);
    expect(poor(g)).toBe(true);
    g.player.gold = repairBill(g) - 1;
    expect(poor(g)).toBe(true);
    g.player.gold = repairBill(g);
    expect(poor(g)).toBe(false);
  });

  it('counts the junk the hero carries, as homeWorn does', () => {
    const g = broke(0);
    const junk: Item = { name: 'Croc d’essai', quality: 'gray', kind: 'junk', use: [], level: 1, price: repairBill(g), stats: [] };
    g.player.bag.push(junk);
    expect(poor(g)).toBe(false);
  });

  it('needs a broken piece: a worn one that is merely damaged is not poverty', () => {
    const g = broke(0);
    for (const it of Object.values(g.player.equipment)) if (it?.maxDur) it.dur = 10;
    expect(repairBill(g)).toBeGreaterThan(0);
    expect(poor(g)).toBe(false);
  });
});

describe('the broke hero with « Voyager automatiquement »', () => {
  it('sets off for the zone suggested for five levels below, though their own zone holds their level', () => {
    const g = broke(0);
    const below = suggestZone(g, 45);
    expect(below.id).toBe(STRANGLETHORN);
    until(g, () => !!g.zone.travel || g.zone.phase === 'travel');
    expect(g.zone.travel?.to ?? g.player.zone).toBe(STRANGLETHORN);
    until(g, () => g.player.zone === STRANGLETHORN && g.zone.phase === 'wait');
    expect(poor(g)).toBe(true);
  });

  it('stays where it is better off: the easier zone is never the one they are in, nor one of a higher band', () => {
    const g = broke(0);
    g.player.zone = STRANGLETHORN;
    until(g, () => g.zone.phase === 'wait');
    for (let t = 0; t < 60_000; t += CONFIG.tickMs) g.step();
    expect(g.zone.travel).toBeNull();
    expect(g.player.zone).toBe(STRANGLETHORN);
  });

  it('the usual rule waits while broke, and takes them back to their level’s zone once the bill is paid for', () => {
    const g = broke(0);
    g.player.zone = STRANGLETHORN;
    until(g, () => g.zone.phase === 'wait');
    // Level 50 over a band that ends at 45: with gold the usual rule would move them up at once.
    for (let t = 0; t < 30_000; t += CONFIG.tickMs) g.step();
    expect(g.player.zone).toBe(STRANGLETHORN);
    expect(g.zone.travel).toBeNull();
    // The hero earned the bill: not broke, the way up opens.
    g.player.gold = repairBill(g);
    expect(poor(g)).toBe(false);
    until(g, () => !!g.zone.travel || g.zone.phase === 'travel');
    expect((g.zone.travel?.to ?? g.player.zone) !== STRANGLETHORN).toBe(true);
    const to = g.zone.travel?.to;
    if (to) expect(CONTENT.zones.find((z) => z.id === to)!.maxLevel).toBeGreaterThanOrEqual(50);
  });

  it('the Forge’s night pays the bill, and the hero goes back up', () => {
    const g = broke(0);
    g.player.zone = STRANGLETHORN;
    until(g, () => g.zone.phase === 'wait');
    expect(g.player.equipment.chest!.dur).toBe(0);
    // Money comes in (a quest, a sale), then the night at the Town: the Forge repairs, no gear is broken.
    g.player.gold = 100_000;
    g.dispatch({ type: 'hearth' });
    until(g, () => g.zone.phase === 'inn');
    until(g, () => g.zone.phase !== 'inn');
    expect(g.player.equipment.chest!.dur).toBeUndefined();
    expect(poor(g)).toBe(false);
    until(g, () => g.player.zone !== STRANGLETHORN && g.zone.phase !== 'travel' && !g.zone.travel, 20 * 60_000);
    expect(CONTENT.zones.find((z) => z.id === g.player.zone)!.maxLevel).toBeGreaterThanOrEqual(50);
  });

  it('is deterministic: a journal replays to the same game', () => {
    const play = (): Game => {
      const g = broke(0, 9);
      for (let t = 0; t < 5 * 60_000; t += CONFIG.tickMs) g.step();
      return g;
    };
    const a = play();
    expect(a.player.zone).toBe(STRANGLETHORN);
    expect(fingerprint(a)).toBe(fingerprint(play()));
  });
});

describe('the broke hero without « Voyager automatiquement »', () => {
  it('is told once per spell of poverty, naming the easier zone, and goes nowhere', () => {
    const g = broke(0);
    g.settings.autoTravel = false;
    for (let t = 0; t < 2 * 60_000; t += CONFIG.tickMs) g.step();
    const lines = said(g).filter((l) => l.startsWith(LINE));
    expect(lines).toEqual([`${LINE} : une zone plus facile (Stranglethorn Vale) t’aiderait à te refaire.`]);
    expect(g.player.zone).toBe(TANARIS);
    // Still broke: not said again.
    for (let t = 0; t < 2 * 60_000; t += CONFIG.tickMs) g.step();
    expect(said(g).filter((l) => l.startsWith(LINE))).toHaveLength(0);
  });

  it('says it again after a spell of poverty has ended', () => {
    const g = broke(0);
    g.settings.autoTravel = false;
    for (let t = 0; t < 60_000; t += CONFIG.tickMs) g.step();
    expect(said(g).filter((l) => l.startsWith(LINE))).toHaveLength(1);
    // The spell ends (a tick with the bill paid for), then the money is gone again.
    g.player.gold = 100_000;
    g.step();
    expect(poor(g)).toBe(false);
    g.player.gold = 0;
    // Said at the next pause of the walk.
    until(g, () => said(g).some((l) => l.startsWith(LINE)), 3 * 60_000);
  });

  it('says nothing to a hero who can pay, or whose gear holds', () => {
    const rich = broke(100_000);
    rich.settings.autoTravel = false;
    for (let t = 0; t < 60_000; t += CONFIG.tickMs) rich.step();
    expect(said(rich).filter((l) => l.startsWith(LINE))).toHaveLength(0);
  });
});
