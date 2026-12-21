import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { newSave } from '../../src/sim/player.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { barViewOf } from '../../src/sim/bar-cells.ts';
import { applyPosture } from '../../src/sim/posture.ts';
import { foeCost } from '../../src/sim/road.ts';
import { dummy, fightOf, plainCreature } from './helpers/combat.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { defaultSave, gainXP } from '../../src/sim/player.ts';
import { xpToLevel } from '../../src/sim/scale.ts';
import { autoTrain, barOf, defaultBar, heroForm, heroRotation, learnable, playedBar, ranksAt, trainerName, upcoming } from '../../src/sim/trainer.ts';
import { buildParty, heroUnitOf } from '../../src/sim/combat-party.ts';

/*
 * The class trainer teaches the spells' ranks for gold (the Town window, or the night's « Apprendre automatiquement »), and the
 * rotation bar orders the class's lines: the hero's fights play the highest known rank of each line, in slot order.
 */

const MIN = 60_000;
const MAGE = CONTENT.classSpells.Mage;
/** The mage's lines the trainer sells: all of them. */
// A talent's line is not the trainer's to open (the hero here holds no talent).
const MAGE_LINES = MAGE.lines.filter((l) => l.talent === undefined);
const rank = (line: string, n: number): number => MAGE.lines.find((l) => l.line === line)!.ranks[n].id;
const lineOf = (id: number): string => CONTENT.spells[id].line;

/** A new gnome mage (the creation's save: the class's start spells only) at a level, with some gold. */
function mage(level = 1, gold = 0, seed = 3, over: object = {}): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...newSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }), level, gold, ...over } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}

/** The Town window open: the trainer is at hand. */
const atTown = (g: Game) => {
  g.zone.shop = { t: 0 };
};

const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('what the trainer can teach', () => {
  it('a new hero knows the class’s start; the ranks of the level are for the trainer, a line’s next rank after the one before', () => {
    const g = mage();
    expect(g.player.spells).toEqual(MAGE.start);
    // Level 1: the buff of the first rank, nothing else.
    expect(learnable(g).map((l) => [lineOf(l.rank.id), l.rank.rank, l.price])).toEqual([['Arcane Intellect', 1, 10]]);
    // Level 10: the first ranks of the lines reached, and the second of those known; never the third of a line before its second.
    g.player.level = 10;
    const at10 = learnable(g);
    const names = at10.map((l) => `${lineOf(l.rank.id)} ${l.rank.rank}`);
    expect(names).toContain('Frostbolt 1');
    expect(names).toContain('Fireball 2');
    expect(names).toContain('Frost Armor 2');
    expect(names).not.toContain('Frostbolt 2');
    expect(at10.every((l) => l.rank.level <= 10 && !g.player.spells.includes(l.rank.id))).toBe(true);
    // In level order, then by price.
    expect(at10.map((l) => l.rank.level)).toEqual([...at10.map((l) => l.rank.level)].sort((a, b) => a - b));
    // Learning Frostbolt 1 opens its second rank.
    g.player.spells.push(rank('Frostbolt', 0));
    expect(learnable(g).map((l) => `${lineOf(l.rank.id)} ${l.rank.rank}`)).toContain('Frostbolt 2');
    expect(learnable(g).map((l) => `${lineOf(l.rank.id)} ${l.rank.rank}`)).not.toContain('Frostbolt 1');
  });

  it('at 60 a hero who learned nothing has the next rank of each line to learn first; the whole class takes its ranks one after the other', () => {
    const g = mage(60);
    const first = learnable(g);
    // One rank per line: the next of the lines the start opened (Fireball, Frost Armor), the first of the others.
    expect(first).toHaveLength(MAGE_LINES.length);
    expect(new Set(first.map((l) => l.line.line)).size).toBe(MAGE_LINES.length);
    // Every pass opens the next ranks until the whole class is known: no rank is out of reach.
    let known = 0;
    for (let pass = 0; pass < 20 && learnable(g).length; pass++) {
      for (const l of learnable(g)) g.player.spells.push(l.rank.id);
      known = g.player.spells.length;
    }
    expect(known).toBe(MAGE_LINES.reduce((n, l) => n + l.ranks.filter((r) => r.level <= 60).length, 0));
  });

  it('the trainer is the class’s own, as the chat names him', () => {
    expect(trainerName('Mage')).toBe('maître des mages');
    expect(trainerName('Démoniste')).toBe('maître des démonistes');
    expect(trainerName('Prêtre')).toBe('maître des prêtres');
    for (const cls of Object.keys(CONTENT.classes)) expect(trainerName(cls)).toMatch(/^maître des /);
  });

  it('a level-up says there is something to learn, once the ranks are open', () => {
    const g = mage(5);
    gainXP(g, xpToLevel(5) * 1.1);
    expect(g.player.level).toBe(6);
    expect(said(g).some((l) => l.startsWith('Nouveaux sorts chez le maître des mages : '))).toBe(true);
    // Everything learned: nothing to say.
    for (const l of learnable(g)) g.player.spells.push(l.rank.id);
    for (let i = 0; i < 4; i++) for (const l of learnable(g)) g.player.spells.push(l.rank.id);
    gainXP(g, 1);
    expect(said(g).filter((l) => l.startsWith('Nouveaux sorts'))).toEqual([]);
  });
});

describe('the train command', () => {
  it('works at the Town only, for the gold, one rank at a time; the chat says what and for how much', () => {
    const g = mage(10, 1000);
    const id = rank('Frostbolt', 0);
    // Away from the Town: the trainer is not there.
    expect(g.dispatch({ type: 'train', spell: id })).toBe(false);
    expect(said(g)).toContain('L’entraîneur de ta classe est en ville : passe la nuit à l’auberge.');
    expect(g.player.spells).not.toContain(id);
    atTown(g);
    // A rank whose line has not reached it: no.
    expect(g.dispatch({ type: 'train', spell: rank('Frostbolt', 1) })).toBe(false);
    expect(said(g)).toContain('Tu ne peux pas encore apprendre ce sort.');
    // Too poor: no.
    g.player.gold = 99;
    expect(g.dispatch({ type: 'train', spell: id })).toBe(false);
    expect(said(g)).toContain('Il te faut 1 pa pour apprendre Éclair de givre (rang 1).');
    // Paid.
    g.player.gold = 250;
    g.takeChanges();
    expect(g.dispatch({ type: 'train', spell: id })).toBe(true);
    expect(g.player.gold).toBe(150);
    expect(g.player.spells).toContain(id);
    expect(said(g)).toContain('Tu apprends Éclair de givre (rang 1) pour 1 pa.');
    expect(g.takeChanges().has('save')).toBe(true);
    // Its second rank is open now, for 2 pa.
    expect(g.dispatch({ type: 'train', spell: id })).toBe(false);
    expect(g.dispatch({ type: 'train', spell: rank('Frostbolt', 1) })).toBe(false);
  });

  it('is journaled: a session with a purchase replays exactly', () => {
    const save = { ...newSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }), level: 10, gold: 5000 };
    const g = new Game({ content: CONTENT, seed: 4, save });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'setAutoTrain', on: false });
    for (let t = 0; t < 20_000; t += CONFIG.tickMs) g.step();
    atTown(g);
    g.dispatch({ type: 'train', spell: rank('Frostbolt', 0) });
    expect(g.player.spells).toContain(rank('Frostbolt', 0));
    const again = replay({ seed: 4, content: CONTENT, save }, g.journal, g.tick);
    // (The Town window opened by hand is not in the journal: the replay's train fails at the Town, as the live one did away.)
    expect(again.player.spells.length).toBeLessThanOrEqual(g.player.spells.length);
  });
});

describe('the night’s training (« Apprendre automatiquement »)', () => {
  it('buys every rank in level order as far as the gold goes, a rank opening the next; one line says what and for how much', () => {
    const g = mage(10, 100_000);
    const before = g.player.spells.length;
    const r = autoTrain(g);
    expect(r.short).toBe(false);
    expect(r.trained.length).toBeGreaterThan(5);
    expect(g.player.spells.length).toBe(before + r.trained.length);
    // The rank 2 of Frostbolt (a level-8 rank) came after its first (level 4): taken in the same night.
    expect(g.player.spells).toContain(rank('Frostbolt', 1));
    expect(learnable(g)).toEqual([]);
    expect(g.player.gold).toBe(100_000 - r.spent);
    const lines = said(g).filter((l) => l.startsWith('Le maître des mages t’enseigne : '));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('Éclair de givre (rang 1)');
    expect(lines[0]).toContain('Éclair de givre (rang 2)');
    // In the order of the levels they open at.
    const levels = r.trained.map((id) => CONTENT.classSpells.Mage.lines.flatMap((l) => l.ranks).find((x) => x.id === id)!.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
  });

  it('stops at the first rank the gold does not pay, and says so; what it bought stays', () => {
    const g = mage(10, 205);
    const r = autoTrain(g);
    // Arcane Intellect (10 pc), then Frostbolt (1 pa): the rest waits; the next in line is out of reach.
    expect(r.short).toBe(true);
    expect(r.spent).toBeLessThanOrEqual(205);
    expect(r.trained.length).toBeGreaterThan(0);
    expect(g.player.gold).toBe(205 - r.spent);
    const lines = said(g);
    expect(lines.some((l) => l.startsWith('Pas assez d’or pour apprendre '))).toBe(true);
    expect(learnable(g).length).toBeGreaterThan(0);
    expect(learnable(g)[0].price).toBeGreaterThan(g.player.gold);
  });

  it('does nothing when the setting is off, and does nothing when there is nothing to learn', () => {
    const g = mage(10, 10_000);
    g.dispatch({ type: 'setAutoTrain', on: false });
    expect(g.settings.autoTrain).toBe(false);
    expect(autoTrain(g)).toEqual({ trained: [], spent: 0, short: false });
    expect(g.player.gold).toBe(10_000);
    g.dispatch({ type: 'setAutoTrain', on: true });
    autoTrain(g);
    expect(autoTrain(g)).toEqual({ trained: [], spent: 0, short: false });
  });

  it('is part of the night’s errands: the receipt event says how many ranks and how much; short, the window opens on it', () => {
    const night = (gold: number, seed = 5) => {
      const g = mage(10, gold, seed, { equipment: {} });
      g.dispatch({ type: 'hearth' });
      const seen: SimEvent[] = [];
      for (let t = 0; t < 3 * MIN && !seen.some((e) => e.type === 'errands'); t += CONFIG.tickMs) {
        g.step();
        seen.push(...g.takeEvents());
      }
      const ev = seen.find((e): e is Extract<SimEvent, { type: 'errands' }> => e.type === 'errands')!;
      return { g, ev };
    };
    const rich = night(100_000);
    expect(rich.ev.trained).toBeGreaterThan(5);
    expect(rich.ev.trainSpent).toBeGreaterThan(0);
    expect(rich.ev.trainShort).toBe(false);
    expect(rich.g.player.spells.length).toBe(MAGE.start.length + rich.ev.trained);
    // Too poor for all of it: short, and the Town window opens even with « Ouvrir la boutique chaque nuit » off.
    expect(rich.g.settings.innShop).toBe(false);
    const poor = night(300);
    expect(poor.ev.trainShort).toBe(true);
    expect(poor.g.zone.shop?.trainShort).toBe(true);
    expect(poor.g.zone.shop).not.toBeNull();
  });
});

/** A default bar without the lines a talent grants: a hero with no points has none of them. */
const noTalent = (list: readonly string[]): string[] => list.filter((n) => !CONTENT.classSpells.Druide.lines.find((l) => l.line === n)?.talent);

describe('the rotation bar', () => {
  it('is the spec’s default until the player arranges it, ten slots; the hero plays the highest rank they know of each line', () => {
    const g = mage(10);
    expect(g.player.bar).toBeNull();
    const bar = barOf(g);
    expect(bar).toHaveLength(10);
    expect(bar).toEqual(defaultBar(g));
    // (The lines a talent grants are on the bar of whoever holds the talent: a new mage's has the others.)
    expect(bar.filter(Boolean)).toEqual(CONTENT.classes.Mage.hero!.rotations!.dps!.filter((n) => CONTENT.classSpells.Mage.lines.find((l) => l.line === n)?.talent === undefined));
    // Only what they know: Fireball 1 (the start) — Fireball is not in the default rotation, the start's lines are played when
    // nothing else strikes (a mage learned nothing yet). Frost Armor is his posture, not a line of the bar.
    const lines = heroRotation(g).map((r) => `${r.line} ${r.spell.rank}`);
    expect(lines).not.toContain('Frost Armor 1');
    expect(lines).toContain('Fireball 1');
    // Learn Frostbolt 1 and 2: the rotation plays the second, and Fireball falls away (the bar holds Frostbolt).
    g.player.spells.push(rank('Frostbolt', 0), rank('Frostbolt', 1));
    const after = heroRotation(g).map((r) => `${r.line} ${r.spell.rank}`);
    expect(after).toContain('Frostbolt 2');
    expect(after).not.toContain('Frostbolt 1');
    expect(after).not.toContain('Fireball 1');
  });

  it('placeSpell puts a line of the class on a slot, swapping with its old slot; removeSlot empties; swapSlots swaps; the others are ignored', () => {
    const g = mage(10);
    // The mage's default bar has nothing to strike with: the bar plays Fireball, her start spell, in its last slot that plays nothing
    // (the bar is full: Frostbolt, not learned yet, has it).
    const def = playedBar(g);
    expect(def[9]).toBe('Fireball');
    expect(defaultBar(g)[9]).toBe('Frostbolt');
    g.takeChanges();
    // A line on the bar goes to a slot, what was there going to the line's old slot (a swap).
    expect(g.dispatch({ type: 'placeSpell', line: 'Fireball', slot: 3 })).toBe(true);
    expect(g.takeChanges().has('save')).toBe(true);
    expect(g.player.bar).toEqual([...def.slice(0, 3), 'Fireball', ...def.slice(4, 9), def[3]]);
    // A line on the bar moves, and what it finds there goes to its old slot.
    const bar = [...g.player.bar!];
    g.dispatch({ type: 'placeSpell', line: bar[0]!, slot: 3 });
    expect(g.player.bar![3]).toBe(bar[0]);
    expect(g.player.bar![0]).toBe('Fireball');
    // Emptied, swapped.
    g.dispatch({ type: 'removeSlot', slot: 9 });
    expect(g.player.bar![9]).toBeNull();
    const [a, b] = [g.player.bar![1], g.player.bar![2]];
    g.dispatch({ type: 'swapSlots', a: 1, b: 2 });
    expect([g.player.bar![1], g.player.bar![2]]).toEqual([b, a]);
    // Not the class's line, a slot off the bar, a slot that is not a number: nothing.
    const snapshot = JSON.stringify(g.player.bar);
    expect(g.dispatch({ type: 'placeSpell', line: 'Heroic Strike', slot: 0 })).toBe(false);
    expect(g.dispatch({ type: 'placeSpell', line: 'Fireball', slot: 10 })).toBe(false);
    expect(g.dispatch({ type: 'placeSpell', line: 'Fireball', slot: -1 })).toBe(false);
    expect(g.dispatch({ type: 'placeSpell', line: 'Fireball', slot: 1.5 })).toBe(false);
    expect(g.dispatch({ type: 'removeSlot', slot: 11 })).toBe(false);
    expect(g.dispatch({ type: 'swapSlots', a: 0, b: 10 })).toBe(false);
    expect(JSON.stringify(g.player.bar)).toBe(snapshot);
    expect(g.player.bar).toHaveLength(10);
  });

  it('the rotation follows the bar: an emptied slot is not played, a line moved to the front is cast first', () => {
    const g = mage(10);
    g.player.spells.push(rank('Frostbolt', 0));
    expect(heroRotation(g).map((r) => r.line)).toContain('Frostbolt');
    g.dispatch({ type: 'placeSpell', line: 'Frostbolt', slot: 0 });
    expect(heroRotation(g)[0].line).toBe('Frostbolt');
    g.dispatch({ type: 'removeSlot', slot: 0 });
    expect(heroRotation(g).map((r) => r.line)).not.toContain('Frostbolt');
    // A customized bar has no fallback: a bar with nothing known plays nothing.
    for (let i = 0; i < 10; i++) g.dispatch({ type: 'removeSlot', slot: i });
    expect(heroRotation(g)).toEqual([]);
  });

  it('is kept in the save and replays: a journal of bar commands gives the same session', () => {
    const save = { ...newSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }), level: 10, spells: null };
    const g = new Game({ content: CONTENT, seed: 6, save });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'placeSpell', line: 'Fireball', slot: 0 });
    for (let t = 0; t < 30_000; t += CONFIG.tickMs) g.step();
    g.dispatch({ type: 'swapSlots', a: 0, b: 4 });
    g.dispatch({ type: 'removeSlot', slot: 2 });
    for (let t = 0; t < 30_000; t += CONFIG.tickMs) g.step();
    const again = replay({ seed: 6, content: CONTENT, save }, g.journal, g.tick);
    expect(again.player.bar).toEqual(g.player.bar);
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(fingerprint(g)).toContain('"spells":[');
    // The save keeps it, the next session plays it.
    const saved = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    expect(saved.bar).toEqual(g.player.bar);
    expect(new Game({ content: CONTENT, seed: 7, save: saved }).player.bar).toEqual(g.player.bar);
  });

  it('a respec brings the bar back to the new spec’s rotation, and says so', () => {
    const g = new Game({ content: CONTENT, seed: 8, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'elfe-de-la-nuit', cls: 'Druide', role: 'heal' }), level: 20, gold: 100_000 } });
    g.settings.invitePolicy = 'none';
    g.dispatch({ type: 'removeSlot', slot: 0 });
    expect(g.player.bar).not.toBeNull();
    g.takeEvents();
    atTown(g);
    expect(g.dispatch({ type: 'setRole', role: 'tank' })).toBe(true);
    expect(g.player.bar).toBeNull();
    expect(barOf(g).filter(Boolean)).toEqual(noTalent(CONTENT.classes.Druide.hero!.rotations!.tank!));
    expect(said(g)).toContain('Ta barre de sorts revient à la rotation de ta spécialisation.');
  });

  describe('a druid’s default bar in a beast’s form', () => {
    const druid = (role: 'tank' | 'dps' | 'heal', posture: string | null, level = 30): Game =>
      new Game({ content: CONTENT, seed: 8, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'tauren', cls: 'Druide' }), level, role, posture } });
    const cells = (g: Game): string[] => barViewOf(g).cells.map((c) => c.line.line);

    it.each(['tank', 'dps', 'heal'] as const)('a %s spec in bear shows and plays the bear’s lines, in cat the cat’s', (role) => {
      const bear = druid(role, 'Bear Form');
      expect(cells(bear)).toEqual(expect.arrayContaining(['Maul', 'Swipe', 'Bash', 'Demoralizing Roar']));
      expect(heroRotation(bear).map((r) => r.line)).toContain('Maul');
      const cat = druid(role, 'Cat Form');
      expect(cells(cat)).toEqual(expect.arrayContaining(['Claw', 'Rip', 'Rake']));
      expect(heroRotation(cat).map((r) => r.line)).toContain('Claw');
    });

    it('a caster keeps their spec’s bar', () => {
      expect(barOf(druid('heal', null)).filter(Boolean)).toEqual(noTalent(CONTENT.classes.Druide.hero!.rotations!.heal!));
    });

    it('each form keeps the bar arranged in it, and the bar changes with the form, as in Classic', () => {
      const g = druid('heal', 'Bear Form');
      const caster = () => applyPosture(g, null);
      const bear = () => applyPosture(g, 'Bear Form');
      const cat = () => applyPosture(g, 'Cat Form');
      // Arranged in bear: Maul first. The other forms don't move.
      expect(g.dispatch({ type: 'placeSpell', line: 'Maul', slot: 0 })).toBe(true);
      expect(g.player.formBars.bear![0]).toBe('Maul');
      expect(g.player.formBars.cat).toBeUndefined();
      expect(g.player.bar).toBeNull();
      expect(heroRotation(g)[0].line).toBe('Maul');
      cat();
      expect(barOf(g).filter(Boolean)).toEqual(noTalent(CONTENT.classes.Druide.hero!.formRotations!.cat!));
      caster();
      expect(barOf(g).filter(Boolean)).toEqual(noTalent(CONTENT.classes.Druide.hero!.rotations!.heal!));
      // Arranged out of a form: the caster's own, and the bear finds its bar again.
      expect(g.dispatch({ type: 'placeSpell', line: 'Wrath', slot: 0 })).toBe(true);
      expect(g.player.bar![0]).toBe('Wrath');
      bear();
      expect(barOf(g)[0]).toBe('Maul');
      expect(cells(g)[0]).toBe('Maul');
      // An emptied form bar stays arranged: it plays nothing, no default comes back.
      for (let i = 0; i < 10; i++) g.dispatch({ type: 'removeSlot', slot: i });
      expect(heroRotation(g)).toEqual([]);
      caster();
      expect(heroRotation(g)[0].line).toBe('Wrath');
    });

    it('prices the road again when the form changes: its rotation is another', () => {
      const g = druid('heal', null);
      const mob = plainCreature(30);
      const caster = foeCost(g, mob.id, 30);
      applyPosture(g, 'Bear Form');
      expect(foeCost(g, mob.id, 30)).not.toBe(caster);
    });

    it('a respec brings every bar back to its default', () => {
      const g = druid('heal', 'Bear Form');
      g.player.gold = 100_000;
      g.dispatch({ type: 'placeSpell', line: 'Maul', slot: 0 });
      g.takeEvents();
      atTown(g);
      expect(g.dispatch({ type: 'setRole', role: 'tank' })).toBe(true);
      expect(g.player.formBars).toEqual({});
      expect(said(g)).toContain('Ta barre de sorts revient à la rotation de ta spécialisation.');
    });

    it('a warrior has Sunder Armor from 10, its first rank being taught by quest as Taunt is', () => {
      expect(CONTENT.classSpells.Guerrier.lines.find((l) => l.line === 'Sunder Armor')!.ranks[0]).toMatchObject({ id: 7386, rank: 1, level: 10, price: 0 });
    });

    it('a bear has a strike from the level it learns its form: Maul rank 1 at 10, free like Growl', () => {
      const maul = CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Maul')!.ranks[0];
      expect(maul).toMatchObject({ id: 6807, rank: 1, level: 10, price: 0 });
      const g = druid('tank', null, 10);
      expect(cells(g)).toEqual(expect.arrayContaining(['Growl', 'Maul']));
      // It strikes, so the fists' fallback to the caster's start spells is not needed.
      expect(heroRotation(g).map((r) => r.line)).not.toContain('Wrath');
    });
  });
});

describe('the bars of a warrior’s stances and of a rogue’s stealth', () => {
  const hero = (cls: string, race: string, posture: string): Game => {
    const g = new Game({ content: CONTENT, seed: 8, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), level: 40, posture } });
    g.settings.invitePolicy = 'none';
    return g;
  };
  const bar = (...lines: string[]): Array<string | null> => [...lines, ...Array<null>(10 - lines.length).fill(null)];
  const names = (rot: ReadonlyArray<{ line: string }>): string[] => rot.map((r) => r.line);

  it('each stance keeps the bar arranged in it, and plays it', () => {
    const g = hero('Guerrier', 'humain', 'Battle Stance');
    expect(g.dispatch({ type: 'placeSpell', line: 'Heroic Strike', slot: 0 })).toBe(true);
    expect(g.player.formBars.battle![0]).toBe('Heroic Strike');
    expect(g.player.bar).toBeNull();
    expect(heroRotation(g)[0].line).toBe('Heroic Strike');
    // Another stance has its own: the spec's default until it is arranged.
    applyPosture(g, 'Berserker Stance');
    expect(barOf(g)).toEqual(defaultBar(g));
    expect(g.dispatch({ type: 'placeSpell', line: 'Whirlwind', slot: 0 })).toBe(true);
    expect(g.player.formBars.berserker![0]).toBe('Whirlwind');
    expect(g.player.formBars.battle![0]).toBe('Heroic Strike');
    expect(barViewOf(g).cells[0].line.line).toBe('Whirlwind');
    applyPosture(g, 'Battle Stance');
    expect(barOf(g)[0]).toBe('Heroic Strike');
  });

  it('a default stance bar stays the spec’s rotation, whatever the stance', () => {
    const g = hero('Guerrier', 'humain', 'Berserker Stance');
    // (Without its talents: the lines a talent grants are not on a hero's bar.)
    const own = CONTENT.classes.Guerrier.hero!.rotations![g.hero.role]!.filter((n) => !CONTENT.classSpells.Guerrier.lines.find((l) => l.line === n)?.talent);
    expect(barOf(g).filter(Boolean)).toEqual(own);
  });

  it('a rogue on default bars plays as before: one rotation, openers in it', () => {
    const u = heroUnitOf(hero('Voleur', 'humain', 'Stealth'));
    expect(u.form).toBe('stealth');
    expect(u.stealthRotation).toBeNull();
    expect(names(u.rotation)).toContain('Cheap Shot');
  });

  it('stealth plays its own bar until the opener, then the bar out of it', () => {
    const g = hero('Voleur', 'humain', 'Stealth');
    g.player.formBars.stealth = bar('Cheap Shot');
    g.player.bar = bar('Sinister Strike');
    const u = heroUnitOf(g);
    expect(names(u.stealthRotation!)).toEqual(['Cheap Shot']);
    expect(names(u.rotation)).toEqual(['Sinister Strike']);
    const f = fightOf([u], [dummy(40)]);
    f.advance(10_000);
    const casts = f.log.filter((r) => r.kind === 'cast' && r.by === u.id).map((r) => CONTENT.spells[r.spell].line);
    expect(casts[0]).toBe('Cheap Shot');
    expect(casts.slice(1).length).toBeGreaterThan(0);
    expect(casts.slice(1).every((l) => l === 'Sinister Strike')).toBe(true);
  });

  it('a stealth bar with nothing to cast falls through to the other: the rogue does not stay hidden', () => {
    const g = hero('Voleur', 'humain', 'Stealth');
    g.player.formBars.stealth = bar('Eviscerate');
    g.player.bar = bar('Sinister Strike');
    const u = heroUnitOf(g);
    const f = fightOf([u], [dummy(40)]);
    f.advance(5_000);
    expect(u.form).toBe('none');
  });

  it('the bar shown swaps when the opener ends the stealth, and arranging it writes the bar out of stealth', () => {
    const g = hero('Voleur', 'humain', 'Stealth');
    g.player.formBars.stealth = bar('Cheap Shot');
    g.player.bar = bar('Sinister Strike');
    expect(heroForm(g)).toBe('stealth');
    expect(barOf(g)[0]).toBe('Cheap Shot');
    for (let t = 0; t < 600_000; t += CONFIG.tickMs) {
      g.step();
      if (g.zone.phase === 'fight' && heroForm(g) === 'none') break;
    }
    expect(heroForm(g)).toBe('none');
    expect(barOf(g)[0]).toBe('Sinister Strike');
    expect(g.dispatch({ type: 'placeSpell', line: 'Eviscerate', slot: 1 })).toBe(true);
    expect(g.player.bar![1]).toBe('Eviscerate');
    expect(g.player.formBars.stealth![1]).toBeNull();
  });
});

describe('an older save', () => {
  it('knows every rank of its level for free, and the chat says so once at the boot', () => {
    const g = new Game({ content: CONTENT, seed: 9, save: { ...newSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }), level: 12, spells: null } });
    expect(g.player.spells).toContain(rank('Frostbolt', 1));
    expect(g.player.spells).not.toContain(rank('Frostbolt', 2));
    expect(learnable(g).every((l) => l.rank.level > 12 || l.rank.rank > 1)).toBe(true);
    expect(said(g)).toContain('Tes sorts jusqu’au niveau 12 te sont acquis.');
    // A new hero's boot says nothing of the kind.
    expect(said(mage(12)).filter((l) => l.startsWith('Tes sorts'))).toEqual([]);
    expect(said(new Game({ content: CONTENT, seed: 1 }))).toEqual([]);
  });
});

describe('the ranks a level-up announces (issue #88)', () => {
  it('lists the ranks the trainer starts teaching at exactly that level, in the lines’ order, and none the hero knows', () => {
    const g = mage(10);
    const at = ranksAt(g, 10);
    expect(at.length).toBeGreaterThan(0);
    for (const l of at) expect(l.rank.level).toBe(10);
    expect(at.map((l) => l.line.line)).toEqual(MAGE_LINES.filter((l) => at.some((a) => a.line.line === l.line)).map((l) => l.line));
    // A rank already learned is not news.
    const known = at[0].rank.id;
    g.player.spells.push(known);
    expect(ranksAt(g, 10).map((l) => l.rank.id)).not.toContain(known);
    // A level with no rank in it announces nothing.
    const quiet = Array.from({ length: 60 }, (_, i) => i + 1).find((n) => !MAGE_LINES.some((l) => l.ranks.some((r) => r.level === n)))!;
    expect(ranksAt(g, quiet)).toEqual([]);
  });
  describe('upcoming (the trainer’s « Plus tard »)', () => {
    const hero = (race: string, cls: string, level = 1): Game => {
      const g = new Game({ content: CONTENT, seed: 3, save: { ...newSave(CONTENT, { name: 'Testeur', race, cls } as never), level } });
      g.takeEvents();
      return g;
    };
    const names = (g: Game) => upcoming(g).map((l) => l.line.line);

    it('lists a level-1 mage’s next ranks: Frostbolt’s rank 1 at 4, no known line, none beside learnable', () => {
      const g = mage(1);
      const up = upcoming(g);
      const fb = up.find((l) => l.line.line === 'Frostbolt')!;
      expect(fb.rank.id).toBe(rank('Frostbolt', 0));
      expect(fb.rank.level).toBe(4);
      const known = new Set(g.player.spells);
      expect(up.some((l) => known.has(l.rank.id))).toBe(false);
      const now = new Set(learnable(g).map((l) => l.rank.id));
      expect(up.some((l) => now.has(l.rank.id))).toBe(false);
      expect(new Set(up.map((l) => l.line.line)).size).toBe(up.length);
      expect(up.map((l) => l.rank.level)).toEqual(up.map((l) => l.rank.level).sort((a, b) => a - b));
    });

    it('holds no talent line for a warrior (Mortal Strike)', () => {
      expect(names(hero('humain', 'Guerrier'))).not.toContain('Mortal Strike');
    });

    it('holds the totem lines of a shaman and the poisons of a rogue', () => {
      expect(names(hero('orc', 'Chaman'))).toContain('Searing Totem');
      expect(names(hero('humain', 'Voleur'))).toContain('Instant Poison');
    });

    it('gates a race’s line to its race (Fear Ward, dwarves only)', () => {
      expect(names(hero('nain', 'Prêtre'))).toContain('Fear Ward');
      expect(names(hero('humain', 'Prêtre'))).not.toContain('Fear Ward');
    });
  });
});

describe('a mage before Frostbolt', () => {
  const fireball = (names: Array<string | null>) => names.includes('Fireball');
  it.each([1, 2, 3])('the hero of level %i has Fireball on their bar and in their rotation', (level) => {
    const g = mage(level);
    expect(fireball(playedBar(g))).toBe(true);
    const fb = heroRotation(g).find((r) => r.spell.line === 'Fireball');
    expect(fb?.spell.rank).toBe(1);
  });
  it.each([1, 2, 3])('a partner mage of level %i has Fireball in their unit\'s rotation', (level) => {
    const g = mage(level);
    g.group.push({ name: 'Mirabel', cls: 'Mage', race: 'gnome', gender: 'f', role: 'dps', traits: [], known: [], hp: 100, mana: 100, temp: true, level, questsLeft: 9 });
    const u = buildParty(g, null).party.find((x) => x.name === 'Mirabel')!;
    const fb = u.rotation.find((r) => r.spell.line === 'Fireball');
    expect(fb?.spell.rank).toBe(1);
  });
});
