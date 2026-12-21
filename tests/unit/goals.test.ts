import { describe, expect, it, vi } from 'vitest';
import { CONTENT, game, openDoors, trainedSave } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { nextGoals, type Goal } from '../../src/sim/goals.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { mountPrice } from '../../src/sim/mount.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { bagPut } from '../../src/sim/player.ts';
import { professionOf } from '../../src/sim/professions.ts';
import { learnable } from '../../src/sim/trainer.ts';
import { turnInNeed, turnInsOf } from '../../src/sim/turnin.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';

/*
 * The absence summary's « À faire maintenant » (sim/goals.ts): what the game's own checks say the hero can do now, most pressing
 * first, four at most, read without touching anything; and the `goTown` command its Town goals send.
 */

vi.setConfig({ testTimeout: 60_000 });

const MIN = 60_000;
const WK = '2026-W45';
const I = CONFIG.zone.inn;
const RICH = 100_000_000;
/** Searing Gorge (Thorium Brotherhood's), Western Plaguelands (Argent Dawn's). */
const GORGE = 'zone:51';
const WPL = 'zone:28';
const THORIUM = 'faction:59';
const DAWN = 'faction:529';
const ORE = 'item:11370';
const NAXX = 'raid:533';
/** Elwynn Forest (Stormwind's), and the water one of its turn-ins asks. */
const ELWYNN = 'zone:12';
const STORMWIND = 'faction:72';
const WATER = 'item:159';

const member = (name: string, role: Role = 'dps', over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60, gs: 500, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12, ...over,
});

const hero = (over: Record<string, unknown> = {}): Game =>
  new Game({ content: CONTENT, seed: 3, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: GORGE, gold: RICH, ...over } });

const ids = (g: Game): string[] => nextGoals(g, WK).map((x) => x.id);
const goal = (g: Game, id: Goal['id']): Goal | undefined => nextGoals(g, WK).find((x) => x.id === id);

function runUntil(g: Game, done: () => boolean, max = 5 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

describe('the goals', () => {
  it('a hero with nothing to do has none', () => {
    expect(nextGoals(game(1), WK)).toEqual([]);
  });

  it('the mount: from its level and its price, the next tier, to the stables', () => {
    const g = game(1, { level: CONFIG.mount.level[0] });
    g.player.gold = mountPrice(g, 1) - 1;
    expect(goal(g, 'mount')).toBeUndefined();
    g.player.gold = mountPrice(g, 1);
    expect(goal(g, 'mount')).toMatchObject({ label: 'Aller aux écuries', to: { kind: 'town', tab: 'stables' } });
    expect(goal(g, 'mount')!.text).toMatch(/^Monture : .* coûte .*, tu as /);
    const epic = hero({ mount: 1 });
    expect(goal(epic, 'mount')!.text).toContain(CONTENT.races.find((r) => r.id === 'nain')!.mounts![1]);
    expect(goal(hero({ mount: 2 }), 'mount')).toBeUndefined();
  });

  it('the spells: only with the automatic training off, and with the gold for the next rank', () => {
    const g = game(1, { level: 20 });
    g.player.spells = [];
    g.player.gold = RICH;
    expect(goal(g, 'spells')).toBeUndefined();
    g.settings.autoTrain = false;
    expect(goal(g, 'spells')).toMatchObject({ to: { kind: 'town', tab: 'trainer' } });
    g.player.gold = learnable(g)[0].price - 1;
    expect(goal(g, 'spells')).toBeUndefined();
  });

  it('the registrar: the charter with five recruits and its price, then a place', () => {
    const g = hero();
    expect(goal(g, 'registrar')).toBeUndefined();
    for (let i = 0; i < CONFIG.guild.charter.signatures; i++) g.player.guild.members.push(member(`Ami${i}`));
    expect(goal(g, 'registrar')).toMatchObject({ to: { kind: 'town', tab: 'guild' } });
    expect(goal(g, 'registrar')!.text).toContain('charte');
    Object.assign(g.player.guild, { founded: true, places: 1 });
    expect(goal(g, 'registrar')!.text).toContain('place de groupe');
  });

  it('the recruits on trial: counted, to the guild’s roster', () => {
    const g = game(1);
    Object.assign(g.player.guild, { founded: true });
    g.player.guild.members.push(member('Essai1', 'dps', { trial: true }), member('Essai2', 'dps', { trial: true }), member('Ancien'));
    expect(goal(g, 'trial')).toMatchObject({ text: 'Recrues : 2 à l’essai, à titulariser ou rejeter.', to: { kind: 'guild', tab: 'roster' } });
  });

  it('a profession’s next rank, only for one the hero practices, off the Town', () => {
    const rank = professionOf(CONTENT, 'mining').ranks[1];
    const g = game(1, { level: rank.level, gold: rank.cost, professions: { mining: { skill: rank.reqSkill, max: 75 } } });
    expect(g.zone.shop).toBeNull();
    expect(goal(g, 'rank')).toMatchObject({ to: { kind: 'town', tab: 'professions' } });
    expect(goal(g, 'rank')!.text).toContain('Minage');
    g.player.gold = rank.cost - 1;
    expect(goal(g, 'rank')).toBeUndefined();
    expect(goal(game(1, { level: 60, gold: RICH }), 'rank')).toBeUndefined();
  });

  it('the emissary: the attunement before a turn-in before the tabard', () => {
    const door = hero({ zone: WPL, mount: 2, reputations: { [DAWN]: 10_000 } });
    expect(goal(door, 'emissary')!.text).toContain('harmonisation de Naxxramas');
    expect(goal(door, 'emissary')!.to).toEqual({ kind: 'town', tab: 'emissary', town: 'town:flight:12596' });
    door.player.attuned.push(NAXX);
    expect(goal(door, 'emissary')?.text ?? '').not.toContain('harmonisation');

    const g = hero({ mount: 2, reputations: { [THORIUM]: 3_500 } });
    expect(goal(g, 'emissary')!.text).toContain('tabard');
    bagPut(g, instantiate(g.content, ORE)!, 10);
    expect(goal(g, 'emissary')!.text).toMatch(/^Faveur : tu as de quoi remettre 10 × Dark Iron Ore à Thorium Brotherhood\.$/);
  });

  it('a turn-in of food or drink is no goal, though the emissary would take it', () => {
    const g = hero({ zone: ELWYNN, gold: 0, mount: 2, reputations: { [STORMWIND]: 9_400 } });
    bagPut(g, instantiate(g.content, WATER)!, 5);
    const water = turnInsOf(g, STORMWIND).find((t) => t.items.some((i) => i.item === WATER))!;
    expect(turnInNeed(g, water)).toBeNull();
    expect(goal(g, 'emissary')?.text ?? '').not.toContain('Refreshing Spring Water');
  });

  it('a bag the hero can pay, by name and size, only with « Acheter chaque nuit un plus grand sac » off (on, the night buys it)', () => {
    const g = game(1, { gold: RICH, autoBag: false });
    expect(goal(game(1, { gold: RICH, autoBag: true }), 'bag')).toBeUndefined();
    expect(goal(g, 'bag')!.text).toMatch(/^Sac : .* \(\d+ cases\) coûte /);
    expect(goal(g, 'bag')!.to).toEqual({ kind: 'town', tab: 'merchant' });
  });

  it('the Dungeon Set: at 60, with what is missing, to the character window', () => {
    const g = hero({ gold: 0 });
    expect(goal(g, 'set')).toMatchObject({ label: 'Voir la Tenue', to: { kind: 'character' } });
    expect(goal(g, 'set')!.text).toMatch(/^Tenue de donjon : 0 sur (\d+), compléments 0 sur (\d+) : (\d+) pièces à viser\.$/);
    const [, a, b, n] = goal(g, 'set')!.text.match(/0 sur (\d+), compléments 0 sur (\d+) : (\d+)/)!;
    expect(Number(a) + Number(b)).toBe(Number(n));
    expect(goal(game(1, { level: 30 }), 'set')).toBeUndefined();
  });

  it('a raid the guild can start: free, then under way, gone when locked, to the guild’s calendar tab', () => {
    const g = openDoors(hero({ gold: 0 }));
    expect(goal(g, 'raid')).toBeUndefined();
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    for (let i = 0; i < 39; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
    const first = CONTENT.raids[0];
    expect(goal(g, 'raid')).toMatchObject({ text: `Raid : ${first.name} est libre cette semaine.`, to: { kind: 'guild', tab: 'calendar' } });
    // Locked out of the first (every boss down): the next one, then that one under way.
    g.player.raidLocks[first.id] = { weekId: WK, down: first.bosses.map((_, i) => i) };
    const next = CONTENT.raids[1];
    expect(goal(g, 'raid')!.text).toBe(`Raid : ${next.name} est libre cette semaine.`);
    g.player.raidLocks[next.id] = { weekId: WK, down: [0] };
    expect(goal(g, 'raid')!.text).toContain(`1/${next.bosses.length} boss vaincus`);
    expect(ids(g)[0]).toBe('raid');
  });

  it('most pressing first, four at most', () => {
    const g = hero({ autoBag: false });
    for (let i = 0; i < CONFIG.guild.charter.signatures; i++) g.player.guild.members.push(member(`Ami${i}`));
    g.player.guild.members.push(member('Essai', 'dps', { trial: true }));
    expect(ids(g)).toEqual(['mount', 'registrar', 'trial', 'bag']);
  });

  it('reading them changes nothing: no news marked, no stream drawn', () => {
    const save = () => ({ ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: GORGE, gold: RICH });
    const a = new Game({ content: CONTENT, seed: 9, save: save() });
    const b = new Game({ content: CONTENT, seed: 9, save: save() });
    const before = JSON.stringify(a.player);
    expect(nextGoals(a, WK).length).toBeGreaterThan(0);
    expect(JSON.stringify(a.player)).toBe(before);
    expect(a.zone.registrar).toEqual([]);
    simulate(a, MIN);
    simulate(b, MIN);
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
});

describe('going to the Town for a goal', () => {
  const walker = (seed = 1): Game => {
    const g = new Game({ content: CONTENT, seed, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
    g.settings.invitePolicy = 'none';
    return g;
  };
  /** The night's errands in a few ticks. */
  const night = (g: Game) => Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });

  it('uses the hearthstone once, and the window opens on the asked tab', () => {
    const g = walker();
    expect(g.dispatch({ type: 'goTown', tab: 'stables' })).toBe(true);
    expect(g.zone.hearth).toBe(true);
    // A second ask doesn't put the hearthstone away.
    g.dispatch({ type: 'goTown', tab: 'stables' });
    expect(g.zone.hearth).toBe(true);
    runUntil(g, () => !!g.zone.shop);
    expect(g.zone.shop!.asked).toBe('stables');
    expect(g.zone.townAsk).toBeNull();
  });

  it('opens a night that had nothing to say; the next night stays shut', () => {
    const g = walker(2);
    const shutNight = () => {
      night(g);
      runUntil(g, () => g.zone.shopDone);
    };
    // The first night spends the news of the session.
    shutNight();
    if (g.zone.shop) g.dispatch({ type: 'closeShop' });
    shutNight();
    expect(g.zone.shop).toBeNull();
    // Already at the inn, the hearthstone is blocked: the ask waits for a night.
    expect(g.dispatch({ type: 'goTown', tab: 'guild' })).toBe(true);
    expect(g.zone.hearth).toBe(false);
    expect(g.zone.townAsk).toBe('guild');
    shutNight();
    expect(g.zone.shop!.asked).toBe('guild');
    g.dispatch({ type: 'closeShop' });
    shutNight();
    expect(g.zone.shop).toBeNull();
  });

  it('is refused with the window open and for an unknown tab', () => {
    const g = walker();
    expect(g.dispatch({ type: 'goTown', tab: 'nowhere' as never })).toBe(false);
    expect(g.zone.townAsk).toBeNull();
    g.zone.shop = { t: 0 };
    expect(g.dispatch({ type: 'goTown', tab: 'forge' })).toBe(false);
    expect(g.zone.townAsk).toBeNull();
  });

  it('replays from the journal', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' });
    const g = new Game({ content: CONTENT, seed: 4, save: structuredClone(save) });
    simulate(g, 5_000);
    g.dispatch({ type: 'goTown', tab: 'forge' });
    simulate(g, 2 * MIN);
    const again = replay({ seed: 4, content: CONTENT, save: structuredClone(save) }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });
});
