import { describe, expect, it } from 'vitest';
import type { Content } from '../../src/content/types.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { defaultSave, knownSpells } from '../../src/sim/player.ts';
import { canLearn, classTabs, freePoints, legal, pointsAt, setRole, specLabel, specTab, spent, spentIn, tabTalents } from '../../src/sim/talents.ts';
import { money } from '../../src/sim/text.ts';
import { learnable, ranksAt, respecPrice, specName } from '../../src/sim/trainer.ts';
import type { Role } from '../../src/sim/types.ts';
import { CONTENT, game, saveWith } from './helpers/content.ts';
import { FILLERS, withBuilds } from './helpers/talent-builds.ts';
import { FIXTURE_ARCANE, FIXTURE_ARMS, FIXTURE_IDS as ID, withTalents } from './helpers/talents.ts';

/*
 * The hero's talent state (sim/talents.ts) on the fixture trees (helpers/talents.ts): the points by level, the rule of spending
 * (tiers, prerequisites, maximum ranks), the all-or-nothing `learnTalents`, an active talent's spell and its place on the bar, the
 * trainer's reset on its gold ladder, the free change of role, the spec the trees name, the journal's replay, and the real content
 * (no trees yet), where all of it is inert.
 */

const WHIRLWIND_1 = 1680;
const WHIRLWIND_2 = 99_001;

/** The fixture with Mortal Strike on the first tier (so a low level can learn it) and a second rank of Whirlwind for the trainer to teach. */
function open(): Content {
  const c = withTalents();
  c.talents[ID.mortalStrike].tier = 0;
  const line = c.classSpells.Guerrier.lines.find((l) => l.line === 'Whirlwind')!;
  c.spells[WHIRLWIND_2] = { ...c.spells[WHIRLWIND_1], id: WHIRLWIND_2, rank: 2 };
  line.ranks.push({ id: WHIRLWIND_2, rank: 2, level: 40, price: 100 });
  return c;
}

const warrior = (c: Content, level: number, over: Record<string, unknown> = {}, role: Role = 'dps'): Game =>
  new Game({ content: c, seed: 1, save: { ...defaultSave(c), name: 'Testeur', race: 'humain', cls: 'Guerrier', role, level, zone: 'zone:40', gold: 1_000_000, ...over } });

const atTown = (g: Game): void => {
  g.zone.shop = { t: 0 } as never;
};
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('the points and the rule', () => {
  const C = withTalents();

  it('a point a level from 10, 51 at 60, and none in a world without trees', () => {
    expect([9, 10, 11, 30, 60].map((l) => pointsAt(C, l))).toEqual([0, 1, 2, 21, 51]);
    expect(pointsAt(C, 99)).toBe(51);
    expect(pointsAt({ ...CONTENT, talentPoints: [] }, 60)).toBe(0);
    expect(freePoints(C, 20, { [ID.deflection]: 2 })).toBe(11 - 2);
    expect(freePoints(C, 10, { [ID.deflection]: 2 })).toBe(0);
  });

  it('knows the class’s trees in order, and a tree’s talents by tier', () => {
    expect(classTabs(C, 'Guerrier').map((t) => t.name)).toEqual(['Arms', 'Fury', 'Protection']);
    expect(classTabs(C, 'Paladin')).toEqual([]);
    expect(tabTalents(C, FIXTURE_ARMS).map((t) => t.id)).toEqual([ID.heroicStrike, ID.deflection, ID.angerManagement, ID.impale, ID.flurry, ID.unbridledWrath, ID.mortalStrike]);
    expect(spentIn(C, { [ID.deflection]: 2, [ID.heroicStrike]: 1, [ID.arcaneFocus]: 2 }, FIXTURE_ARMS)).toBe(3);
    expect(spent({ [ID.deflection]: 2, [ID.heroicStrike]: 1 })).toBe(3);
  });

  it('refuses a point with its reason: the class, the budget, the last rank, the tier, the prerequisite', () => {
    expect(canLearn(C, 'Guerrier', 20, {}, ID.heroicStrike)).toBeNull();
    expect(canLearn(C, 'Guerrier', 20, {}, ID.arcaneFocus)).toBe('Ce talent n’est pas celui de ta classe.');
    expect(canLearn(C, 'Guerrier', 20, {}, 424_242)).toBe('Ce talent n’est pas celui de ta classe.');
    expect(canLearn(C, 'Guerrier', 9, {}, ID.heroicStrike)).toBe('Tu n’as plus de point de talent à dépenser.');
    expect(canLearn(C, 'Guerrier', 10, { [ID.heroicStrike]: 1 }, ID.deflection)).toBe('Tu n’as plus de point de talent à dépenser.');
    expect(canLearn(C, 'Guerrier', 20, { [ID.deflection]: 2 }, ID.deflection)).toBe('Deflection est déjà à son dernier rang.');
    // Tier 1 needs 5 points in the tree; the prerequisite is the talent's last rank.
    expect(canLearn(C, 'Guerrier', 30, {}, ID.impale)).toBe('Il faut 5 points en Arms.');
    expect(canLearn(C, 'Guerrier', 30, { [ID.heroicStrike]: 2, [ID.deflection]: 2, [ID.angerManagement]: 1 }, ID.impale)).toBe('Il faut Improved Heroic Strike au rang 3.');
    expect(canLearn(C, 'Guerrier', 30, { [ID.heroicStrike]: 3, [ID.deflection]: 2 }, ID.impale)).toBeNull();
    // Tier 2 needs 10: the other tree's points do not count (the fixture's tier 0 and 1 hold 8).
    expect(canLearn(C, 'Guerrier', 30, { [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.angerManagement]: 1, [ID.impale]: 2, [ID.arcaneFocus]: 2 }, ID.flurry)).toBe('Il faut 10 points en Arms.');
    const B = withBuilds().content;
    expect(canLearn(B, 'Guerrier', 30, { [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.angerManagement]: 1, [FILLERS[0]]: 5, [ID.impale]: 1 }, ID.flurry)).toBeNull();
  });

  it('replays a whole set: tier by tier is enough, any order of the same set is as legal', () => {
    const B = withBuilds().content;
    const full = { [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.angerManagement]: 1, [FILLERS[0]]: 5, [ID.impale]: 2, [ID.flurry]: 1 };
    expect(legal(B, 'Guerrier', 30, full)).toBe(true);
    expect(legal(B, 'Guerrier', 30, {})).toBe(true);
    // 14 points: legal from level 23 (14 points), over budget a level before.
    expect(legal(B, 'Guerrier', 23, full)).toBe(true);
    expect(legal(B, 'Guerrier', 22, full)).toBe(false);
    // Impale without its tree's points or its prerequisite, a foreign talent, a rank past the last, a zero rank.
    expect(legal(C, 'Guerrier', 60, { [ID.impale]: 1 })).toBe(false);
    expect(legal(C, 'Guerrier', 60, { [ID.heroicStrike]: 2, [ID.deflection]: 2, [ID.angerManagement]: 1, [ID.impale]: 1 })).toBe(false);
    expect(legal(C, 'Guerrier', 60, { [ID.arcaneFocus]: 1 })).toBe(false);
    expect(legal(C, 'Guerrier', 60, { [ID.deflection]: 3 })).toBe(false);
    expect(legal(C, 'Guerrier', 60, { [ID.deflection]: 0 })).toBe(false);
    expect(legal(C, 'Mage', 60, { [ID.arcaneFocus]: 2, [ID.improvedFireball]: 3 })).toBe(true);
  });
});

describe('learning, all or nothing', () => {
  it('writes the points in order, says one line and flags the window', () => {
    const g = warrior(withTalents(), 20);
    chat(g);
    g.takeChanges();
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike, ID.heroicStrike, ID.deflection] })).toBe(true);
    expect(g.player.talents).toEqual({ [ID.heroicStrike]: 2, [ID.deflection]: 1 });
    expect(chat(g)).toEqual(['Tu apprends Improved Heroic Strike (rang 2), Deflection (rang 1).']);
    const flags = g.takeChanges();
    expect(flags.has('talents')).toBe(true);
    expect(flags.has('save')).toBe(true);
    // The next batch adds to them.
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike, ID.deflection] })).toBe(true);
    expect(g.player.talents).toEqual({ [ID.heroicStrike]: 3, [ID.deflection]: 2 });
    expect(g.journal.filter((j) => j.cmd.type === 'learnTalents')).toHaveLength(2);
  });

  it('refuses the whole batch when one pick fails, and changes nothing', () => {
    const g = warrior(withTalents(), 20);
    chat(g);
    // Impale before its prerequisite: the batch fails as a whole.
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike, ID.deflection, ID.impale] })).toBe(false);
    expect(g.player.talents).toEqual({});
    expect(chat(g)).toContain('Il faut 5 points en Arms.');
    // More points than the level has.
    const low = warrior(withTalents(), 10);
    expect(low.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike, ID.heroicStrike] })).toBe(false);
    expect(low.player.talents).toEqual({});
    // Nothing chosen, junk, another class's talent.
    expect(g.dispatch({ type: 'learnTalents', picks: [] })).toBe(false);
    expect(g.dispatch({ type: 'learnTalents', picks: [1.5] })).toBe(false);
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.arcaneFocus] })).toBe(false);
    expect(g.player.talents).toEqual({});
    // The same picks in an order that is legal go through (Impale after its five points).
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike, ID.heroicStrike, ID.heroicStrike, ID.deflection, ID.deflection, ID.impale] })).toBe(true);
    expect(g.player.talents).toEqual({ [ID.heroicStrike]: 3, [ID.deflection]: 2, [ID.impale]: 1 });
  });

  it('refuses in a fight, in the zone or in a run, and allows it between fights', () => {
    const g = warrior(withTalents(), 20);
    let t = 0;
    while (g.zone.phase !== 'fight' && t < 600_000) {
      g.step();
      t += CONFIG.tickMs;
    }
    expect(g.zone.phase).toBe('fight');
    chat(g);
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike] })).toBe(false);
    expect(chat(g)).toContain('Tu ne peux pas changer tes talents en plein combat.');
    expect(g.player.talents).toEqual({});
    while (g.zone.phase === 'fight' || g.zone.phase === 'die') g.step();
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike] })).toBe(true);
  });

  it('an active talent grants its line’s first rank, and its place on an arranged bar', () => {
    const c = open();
    const g = warrior(c, 20);
    expect(g.player.spells).not.toContain(WHIRLWIND_1);
    // An automatic bar stays automatic.
    expect(g.dispatch({ type: 'learnTalents', picks: [ID.mortalStrike] })).toBe(true);
    expect(g.player.spells).toContain(WHIRLWIND_1);
    expect(g.player.bar).toBeNull();
    // An arranged bar: the line takes the first empty slot.
    const h = warrior(c, 20);
    h.player.bar = ['Charge', null, 'Heroic Strike', null, null, null, null, null, null, null];
    h.player.formBars = { battle: [null, 'Charge'], cat: [null] };
    expect(h.dispatch({ type: 'learnTalents', picks: [ID.mortalStrike] })).toBe(true);
    expect(h.player.bar![1]).toBe('Whirlwind');
    expect(h.player.formBars.battle).toEqual(['Whirlwind', 'Charge']);
    expect(h.player.formBars.cat).toEqual([null]);
    // A second point in a talent already known adds nothing twice.
    const k = warrior(c, 20);
    k.player.bar = Array(10).fill('Charge');
    k.dispatch({ type: 'learnTalents', picks: [ID.mortalStrike] });
    expect(k.player.bar).toEqual(Array(10).fill('Charge'));
    expect(k.player.spells.filter((id) => id === WHIRLWIND_1)).toHaveLength(1);
  });
});

describe('a talent’s line is gated at the trainer and in the old saves', () => {
  it('the trainer never offers the first rank, and the later ones only with the talent', () => {
    const c = open();
    const g = warrior(c, 40);
    // (A hero trained for free on the level: the content's lines with their talents' gate.)
    g.player.spells = g.player.spells.filter((id) => id !== WHIRLWIND_1 && id !== WHIRLWIND_2);
    expect(learnable(g).some((l) => l.line.line === 'Whirlwind')).toBe(false);
    expect(ranksAt(g, 36).some((l) => l.line.line === 'Whirlwind')).toBe(false);
    // The talent held but the first rank somehow not known: still not the trainer's.
    g.player.talents = { [ID.mortalStrike]: 1 };
    expect(learnable(g).some((l) => l.line.line === 'Whirlwind')).toBe(false);
    // The first rank known: the second is the trainer's, at its level.
    g.player.spells.push(WHIRLWIND_1);
    expect(learnable(g).filter((l) => l.line.line === 'Whirlwind').map((l) => l.rank.rank)).toEqual([2]);
    expect(ranksAt(g, 40).filter((l) => l.line.line === 'Whirlwind').map((l) => l.rank.rank)).toEqual([2]);
    // Training buys it.
    atTown(g);
    expect(g.dispatch({ type: 'train', spell: WHIRLWIND_2 })).toBe(true);
    expect(g.player.spells).toContain(WHIRLWIND_2);
  });

  it('an old save’s granted spells skip the lines its talents do not unlock', () => {
    const c = open();
    const ids = [WHIRLWIND_1, WHIRLWIND_2];
    expect(knownSpells(c, 'Guerrier', 60, null).spells.some((id) => ids.includes(id))).toBe(false);
    expect(knownSpells(c, 'Guerrier', 60, null, { [ID.mortalStrike]: 1 }).spells).toEqual(expect.arrayContaining(ids));
    // A listed spell of the line is dropped without the talent.
    expect(knownSpells(c, 'Guerrier', 60, [WHIRLWIND_1, 78]).spells).toEqual([78]);
    // Through the game: a level-60 hero with no spell list and no talent has no Whirlwind.
    expect(warrior(c, 60, { spells: null }).player.spells.some((id) => ids.includes(id))).toBe(false);
    expect(warrior(c, 60, { spells: null, talents: { [ID.mortalStrike]: 1 } }).player.spells).toEqual(expect.arrayContaining(ids));
  });

  it('createPlayer drops foreign talents and keeps none of an illegal set', () => {
    const c = withTalents();
    expect(warrior(c, 30, { talents: { [ID.heroicStrike]: 3, [ID.arcaneFocus]: 2, 7: 1 } }).player.talents).toEqual({ [ID.heroicStrike]: 3 });
    // Over budget (level 12 has 3 points), or a tier that was never open: none at all.
    expect(warrior(c, 12, { talents: { [ID.heroicStrike]: 3, [ID.deflection]: 2 } }).player.talents).toEqual({});
    expect(warrior(c, 30, { talents: { [ID.impale]: 1 } }).player.talents).toEqual({});
    expect(warrior(c, 30, { talents: { [ID.heroicStrike]: 9 } }).player.talents).toEqual({});
  });
});

describe('the trainer: the reset on its ladder, the role for free', () => {
  it('forgets the talents, pays the ladder and takes back every rank of the lines they gave', () => {
    const c = open();
    const g = warrior(c, 40, { gold: 1_000_000 });
    atTown(g);
    g.dispatch({ type: 'learnTalents', picks: [ID.mortalStrike, ID.heroicStrike] });
    g.player.spells.push(WHIRLWIND_2);
    g.player.bar = ['Charge', 'Whirlwind', null, null, null, null, null, null, null, null];
    g.player.formBars = { battle: ['Whirlwind', 'Charge'] };
    chat(g);
    expect(g.dispatch({ type: 'resetTalents' })).toBe(true);
    expect(g.player.gold).toBe(1_000_000 - 10_000);
    expect(g.player.respecs).toBe(1);
    expect(g.player.talents).toEqual({});
    expect(g.player.spells).not.toContain(WHIRLWIND_1);
    expect(g.player.spells).not.toContain(WHIRLWIND_2);
    expect(g.player.bar).toEqual(['Charge', null, null, null, null, null, null, null, null, null]);
    expect(g.player.formBars.battle).toEqual([null, 'Charge']);
    expect(chat(g)).toContain(`Tu oublies tes talents. ${money(10_000)}`);
    // The next one costs 5 po (Classic's ladder), once there is something to forget again.
    expect(respecPrice(g)).toBe(50_000);
    expect(g.dispatch({ type: 'resetTalents' })).toBe(false);
    expect(chat(g)).toContain('Tu n’as aucun talent à oublier.');
    g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike] });
    expect(g.dispatch({ type: 'resetTalents' })).toBe(true);
    expect(g.player.gold).toBe(1_000_000 - 10_000 - 50_000);
    expect(g.player.respecs).toBe(2);
  });

  it('leaves a totem, a posture or a poison pick that is a talent’s line, empty', () => {
    const c = open();
    const g = warrior(c, 40);
    atTown(g);
    g.dispatch({ type: 'learnTalents', picks: [ID.mortalStrike] });
    g.player.posture = 'Whirlwind';
    g.player.poisons = { main: 'Whirlwind' };
    expect(g.dispatch({ type: 'resetTalents' })).toBe(true);
    expect(g.player.posture).toBeNull();
    expect(g.player.poisons).toEqual({});
  });

  it('each refusal costs nothing and says why', () => {
    const c = open();
    const g = warrior(c, 40);
    g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike] });
    chat(g);
    expect(g.dispatch({ type: 'resetTalents' })).toBe(false);
    expect(chat(g).join('|')).toMatch(/en ville/);
    atTown(g);
    g.player.gold = 9_999;
    expect(g.dispatch({ type: 'resetTalents' })).toBe(false);
    expect(chat(g).join('|')).toMatch(/Il te faut .* pour oublier tes talents/);
    expect(g.player.gold).toBe(9_999);
    expect(g.player.talents).toEqual({ [ID.heroicStrike]: 1 });
    expect(g.player.respecs).toBe(0);
    g.player.gold = 1_000_000;
    g.queue = {} as never;
    expect(g.dispatch({ type: 'resetTalents' })).toBe(false);
    expect(chat(g).join('|')).toMatch(/en groupe/);
  });

  it('changing role is free, leaves the talents and the ladder alone, and says who you are now', () => {
    const c = withTalents();
    const g = warrior(c, 30, { gold: 0 });
    atTown(g);
    g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike] });
    chat(g);
    expect(g.dispatch({ type: 'setRole', role: 'tank' })).toBe(true);
    expect(g.player.role).toBe('tank');
    expect(g.player.gold).toBe(0);
    expect(g.player.respecs).toBe(0);
    expect(g.player.talents).toEqual({ [ID.heroicStrike]: 1 });
    expect(g.group.find((m) => m.me)!.role).toBe('tank');
    expect(chat(g)).toContain('Te voilà Arms (Tank).');
    // The same role again, a role the class lacks: refused.
    expect(setRole(g, 'tank')).toBe(false);
    expect(setRole(g, 'heal')).toBe(false);
  });
});

describe('the spec the trees name', () => {
  it('is the tree with the most points, ties to the lower order, none with no point', () => {
    const c = withTalents();
    c.talents[9301] = { id: 9301, tab: 9002, tier: 0, col: 0, name: 'Fury Filler', icon: 'x', ranks: [1, 2, 3], fx: [{ k: 'stat', aura: 'parry', v: [1, 2, 3] }] };
    expect(specTab(c, 'Guerrier', {})).toBeNull();
    expect(specTab(c, 'Guerrier', { [ID.deflection]: 2 })!.name).toBe('Arms');
    expect(specTab(c, 'Guerrier', { [ID.deflection]: 1, 9301: 2 })!.name).toBe('Fury');
    expect(specTab(c, 'Guerrier', { [ID.deflection]: 2, 9301: 2 })!.name).toBe('Arms');
    expect(specTab(c, 'Mage', { [ID.arcaneFocus]: 1 })!.id).toBe(FIXTURE_ARCANE);
    expect(specTab(CONTENT, 'Guerrier', {})).toBeNull();
  });

  it('labels the hero: their strongest tree, else their role’s spec', () => {
    const g = warrior(withTalents(), 30, {}, 'tank');
    expect(specLabel(g)).toBe(specName(g, 'tank'));
    g.dispatch({ type: 'learnTalents', picks: [ID.deflection] });
    expect(specLabel(g)).toBe('Arms');
  });
});

describe('the journal', () => {
  it('a session with learnTalents, resetTalents and setRole replays to the same fingerprint', () => {
    const c = open();
    const init = { seed: 5, content: c, save: { ...defaultSave(c), name: 'Testeur', race: 'humain', cls: 'Guerrier', role: 'dps' as Role, level: 40, zone: 'zone:40', gold: 1_000_000 } };
    const live = new Game(init);
    const play = (ticks: number) => {
      for (let i = 0; i < ticks; i++) live.step(CONFIG.tickMs);
    };
    live.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike, ID.heroicStrike, ID.mortalStrike] });
    play(300);
    expect(live.player.talents).toEqual({ [ID.heroicStrike]: 2, [ID.mortalStrike]: 1 });
    // The Town window is no command: a replay cannot reopen it, so the trainer's two are tried (and refused alike) in both.
    live.dispatch({ type: 'setRole', role: 'tank' });
    live.dispatch({ type: 'resetTalents' });
    play(300);
    const again = replay(init, live.journal, live.tick);
    expect(again.player.talents).toEqual(live.player.talents);
    expect(JSON.parse(fingerprint(live)).talents).toEqual({ [ID.heroicStrike]: 2, [ID.mortalStrike]: 1 });
    expect(fingerprint(again)).toBe(fingerprint(live));
  });

  it('a hero with no talents has the fingerprint it always had', () => {
    expect(JSON.parse(fingerprint(game(1))).talents).toBeUndefined();
  });
});

describe('the save', () => {
  it('round trips through the sanitizer and the save', () => {
    const c = withTalents();
    const g = warrior(c, 30);
    g.dispatch({ type: 'learnTalents', picks: [ID.heroicStrike, ID.deflection] });
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.talents).toEqual({ [ID.heroicStrike]: 1, [ID.deflection]: 1 });
    expect(sanitizeV4(saved, defaultSave(c), c).talents).toEqual(saved.talents);
    const back = new Game({ seed: 1, content: c, save: sanitizeV4(saved, defaultSave(c), c) });
    expect(back.player.talents).toEqual(saved.talents);
  });
});

describe('the real content: a hero who spent no point', () => {
  it('learns no unknown talent, has nothing to forget, and is labelled by role', () => {
    const g = game(1, { cls: 'Guerrier', race: 'humain', level: 60, gold: 1_000_000 });
    atTown(g);
    expect(g.dispatch({ type: 'learnTalents', picks: [99999999] })).toBe(false);
    expect(g.dispatch({ type: 'resetTalents' })).toBe(false);
    expect(g.player.talents).toEqual({});
    expect(freePoints(CONTENT, 60, g.player.talents)).toBe(51);
    expect(specLabel(g)).toBe(specName(g, g.player.role));
    expect(saveWith({ talents: { 99999999: 1 } }).talents).toEqual({ 99999999: 1 });
    expect(game(1, { talents: { 99999999: 1 } }).player.talents).toEqual({});
  });
});
