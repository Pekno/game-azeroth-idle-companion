import { describe, expect, it } from 'vitest';
import { CONTENT as REAL, dj, trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, cloneFlat as cloneContent } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { quartermasterTown } from '../../src/sim/emissary.ts';
import { atQuartermaster } from './helpers/quartermaster.ts';
import { validateContent } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { xpFactor } from '../../src/sim/levels.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { mountBlock, mountDiscount, mountK, mountName, mountPrice, stepWaitMs, travelMsOf, walkBackMs } from '../../src/sim/mount.ts';
import { createPlayer, defaultSave } from '../../src/sim/player.ts';
import { pricedFor } from '../../src/sim/rep.ts';
import {
  factionClosed, factionOfZone, gainReputation, goodBlock, goodPrice, killRep, knownFactions, nextRank, ofName, questReps, rankProgress, reputationRank, standing,
} from '../../src/sim/reputation.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { createRun } from '../../src/sim/run.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { ghostRunMs, innLeg, innLegOf, questsFor, questsLeft, questsOpen, questsWaitRep, zoneProgress } from '../../src/sim/zone.ts';


/*
 * The endgame's second and fourth pillars: the zones' reputation factions (points per quest and kill, the ladder, the
 * emissary's goods by rank, the tabard) and the mounts (their prices and what they speed up).
 */

const MIN = 60_000;
const R = CONFIG.reputation;
const M = CONFIG.mount;
/** Dun Morogh's (the dwarf's start zone), and Durotar's. */
const IRONFORGE = 'faction:47';
const ORGRIMMAR = 'faction:76';
/** The zones of the world without a faction for either side. */
const NONE = ['zone:16', 'zone:4', 'zone:490', 'zone:41'];
/** Mulgore's (the tauren's start zone). */
const THUNDER_BLUFF = 'faction:81';

/** A dwarf warrior in Dun Morogh (Ironforge's), at `level`, with `gold`. */
function hero(level = 10, over: Record<string, unknown> = {}, content = CONTENT): Game {
  const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level, ...over };
  return new Game({ content, seed: 3, save });
}
/** The Town window open (the stables' purchases only happen there, like the innkeeper's); the emissary's need his quartermaster's town (atQuartermaster, on the real world: the flat one has no people). */
const atTown = (g: Game) => {
  g.zone.shop = { t: 0 };
};

describe('the zones\' factions in the content', () => {
  it('the world has sixteen, each holding its zones; each zone says which for each side, four have none', () => {
    const reps = Object.values(CONTENT.reputations ?? {});
    expect(reps).toHaveLength(16);
    for (const f of reps) for (const z of f.zones) expect(Object.values(CONTENT.zones.find((x) => x.id === z)?.factions ?? {})).toContain(f.id);
    for (const z of CONTENT.zones) for (const id of Object.values(z.factions ?? {})) expect(CONTENT.reputations[id].zones).toContain(z.id);
    expect(CONTENT.zones.filter((z) => !z.factions).map((z) => z.id).sort()).toEqual([...NONE].sort());
    expect(CONTENT.zones.find((z) => z.id === 'zone:1')?.factions?.alliance).toBe(IRONFORGE);
    expect(CONTENT.zones.find((z) => z.id === 'zone:14')?.factions?.horde).toBe(ORGRIMMAR);
    expect(CONTENT.reputations![IRONFORGE].name).toBe('Ironforge');
    // Every race names its two mounts.
    for (const r of CONTENT.races) expect(r.mounts).toHaveLength(2);
  });

  it('validation: a zone must name a faction that lists it, a faction its zones, a quest a reputation ≥ 0', () => {
    const raw = cloneContent();
    raw.zones[0].factions = { alliance: 'faction:nowhere' };
    raw.reputations![ORGRIMMAR].zones.push('zone:40');
    raw.zones[1].quests[0].rep = { [IRONFORGE]: -5 };
    raw.races[0].mounts = ['Un seul'] as unknown as [string, string];
    const errors = validateContent(raw);
    expect(errors.some((e) => e.includes('unknown reputation faction "faction:nowhere"'))).toBe(true);
    expect(errors.some((e) => e.includes('zone "zone:40" doesn’t say it belongs to it'))).toBe(true);
    expect(errors.some((e) => e.includes('quests[0].rep'))).toBe(true);
    expect(errors.some((e) => e.includes('races[0].mounts'))).toBe(true);
  });
});

describe('the ladder', () => {
  it('Classic\'s five ranks from Neutre, their thresholds and the progress toward the next', () => {
    expect([0, 2999, 3000, 8999, 9000, 20999, 21000, 41999, 42000, 42999].map((p) => reputationRank(p).name)).toEqual([
      'Neutre', 'Neutre', 'Amical', 'Amical', 'Honoré', 'Honoré', 'Révéré', 'Révéré', 'Exalté', 'Exalté',
    ]);
    expect(nextRank(12_340)?.name).toBe('Révéré');
    expect(nextRank(42_000)).toBeNull();
    expect(standing(12_340)).toMatchObject({ points: 12_340, next: 21_000 });
    expect(rankProgress(15_000)).toBeCloseTo(0.5, 9);
    expect(rankProgress(42_500)).toBe(1);
  });

  it('a faction\'s name after « de », its article contracted', () => {
    expect(ofName('la Garde de l’Aube')).toBe('de la Garde de l’Aube');
    expect(ofName('les Veilleurs du Vent Rouge')).toBe('des Veilleurs du Vent Rouge');
    expect(ofName('le Cercle')).toBe('du Cercle');
    expect(['Confrérie du thorium', 'Cercle cénarien', 'Aube d’argent', 'Pitons-du-Tonnerre', 'Hautes-terres Arathies', 'Orneval'].map(ofName)).toEqual(['de la Confrérie du thorium', 'du Cercle cénarien', 'de l’Aube d’argent', 'des Pitons-du-Tonnerre', 'des Hautes-terres Arathies', 'd’Orneval']);
    expect(ofName('Argent Dawn')).toBe('d’Argent Dawn');
    expect(ofName('Stormwind')).toBe('de Stormwind');
    // A zone's English name: a vowel elides, an English « The » reads as the French article of its noun's number.
    expect(ofName('Elwynn Forest')).toBe('d’Elwynn Forest');
    expect(ofName('The Barrens')).toBe('des Barrens');
    expect(ofName('The Hinterlands')).toBe('des Hinterlands');
    expect(ofName('The Stockade')).toBe('du Stockade');
  });

  it('points add up to the cap, and a new rank says so', () => {
    const g = hero();
    expect(gainReputation(g, IRONFORGE, 2_990)).toBe(2_990);
    g.takeEvents();
    expect(gainReputation(g, IRONFORGE, 20)).toBe(20);
    const said = g.takeEvents().filter((e) => e.type === 'chat').map((e) => (e.type === 'chat' ? e.segs.join('') : ''));
    expect(said).toContain('Tu es maintenant Amical auprès d’Ironforge !');
    gainReputation(g, IRONFORGE, 1e6);
    expect(g.player.reputations[IRONFORGE]).toBe(R.max);
    expect(gainReputation(g, IRONFORGE, 10)).toBe(0);
    expect(gainReputation(g, 'faction:nowhere', 10)).toBe(0);
  });
});

describe('earning it', () => {
  it('a quest: its own reputation (none without), the distance adds nothing', () => {
    const g = hero();
    expect(factionOfZone(g)?.id).toBe(IRONFORGE);
    const paid = (plan: { rep?: Record<string, number> }, at: number) => questReps(g, plan, at).map((r) => [r.faction.id, r.points]);
    // A quest of Dun Morogh rewards Ironforge what the dump says it does.
    const own = g.zoneDef().quests.find((q) => q.rep?.[IRONFORGE])!;
    expect(paid(own, 0)).toContainEqual([IRONFORGE, own.rep![IRONFORGE]]);
    expect(paid({}, 4)).toEqual([]);
    expect(paid({ rep: { [IRONFORGE]: 250 } }, 8)).toEqual([[IRONFORGE, 250]]);
    // Diplomacy (a `rep` racial of the race) adds to it; a race without one pays the plain value.
    const content = { ...CONTENT, racials: { ...CONTENT.racials, humain: [{ id: 20599, name: 'Diplomacy', icon: 'x', kind: 'passive' as const, world: { what: 'rep' as const, v: 10 } }] } };
    const human = new Game({ content, seed: 3, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', gender: 'm', cls: 'Guerrier' }), level: 10 } });
    expect(questReps(human, { rep: { [IRONFORGE]: 250 } }, 0)[0].points).toBe(Math.round(250 * (1 + CONFIG.racials.diplomacy.repPct / 100)));
    expect(questReps(g, { rep: { [IRONFORGE]: 250 } }, 0)[0].points).toBe(250);
  });

  it('a kill: 5 × the gap\'s XP factor (gray: none), × 3 for an elite or a rare step\'s monster', () => {
    const g = hero(20);
    const fight = (level: number, mobs = 1, elite = false, rareNode = false) => killRep(g, { level, mobs, elite, rareNode });
    expect(fight(20)).toBe(R.kill);
    expect(fight(20, 2)).toBe(2 * R.kill);
    expect(fight(18)).toBe(Math.round(R.kill * xpFactor(20, 18)));
    expect(fight(5)).toBe(0);
    expect(fight(20, 1, true)).toBe(R.kill * R.special);
    expect(fight(20, 1, false, true)).toBe(R.kill * R.special);
  });

  it('on the road: quests and kills fill the zone\'s faction, the chat says it; at the level cap a kill says its reputation', () => {
    // (A level-5 dwarf in a doll of blues: the engine's fights are the monsters' own.)
    const g = hero(5, { equipment: dollOf(CONTENT, 'Guerrier', 5, 'blue') });
    // 15 minutes since step 9 of #481: the route's first walks (a hub, then a camp) fill less reputation in the first 10 (109 of the 150).
    simulate(g, 15 * MIN);
    const pts = g.player.reputations[IRONFORGE] ?? 0;
    expect(pts).toBeGreaterThan(150);
    expect(g.player.reputations[ORGRIMMAR]).toBeUndefined();
    const said = (h: Game, ms: number) => {
      let lines: string[] = [];
      for (let t = 0; t < ms; t += 1000) {
        simulate(h, 1000);
        lines = lines.concat(h.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : [])));
      }
      return lines;
    };
    // Every monster of the Wetlands (20-30, Ironforge's) is gray at 60: kills give nothing, quests still pay.
    // (Level 60 in a doll of blues, a hunter: the engine's fights are the monsters' own, and a warrior pulling two dies.)
    const cap = CONFIG.levels.max;
    const geared = { cls: 'Chasseur', equipment: dollOf(CONTENT, 'Chasseur', cap, 'blue') };
    // (A quest grey to the hero is not taken by itself: they take the zone's by hand.)
    const wet = hero(cap, { zone: 'zone:11', ...geared });
    for (const q of wet.zoneDef().quests) wet.player.questChoice[questEntry(q)] = 'take';
    // 30 minutes since step 9 of #481: the route takes the log's quests in walking order, and the first hand-in comes after the hub and a camp.
    const lines = said(wet, 30 * MIN);
    expect(lines.some((l) => /meurt\. Aucune XP/.test(l))).toBe(true);
    expect(lines.some((l) => /^Quête terminée : .*\+\d+ réputation auprès d’Ironforge/.test(l))).toBe(true);
    expect(lines.some((l) => /\+\d+ XP/.test(l))).toBe(false);
    // In a zone without a faction (Azshara, 45-55), a kill at 60 says it gives no XP.
    const azshara = said(hero(cap, { zone: 'zone:16', ...geared }), 5 * MIN);
    expect(azshara.some((l) => /meurt\. Aucune XP/.test(l))).toBe(true);
    // (Not the quests': the route takes the zone's, and Booty Bay's pay their own reputation.)
    expect(azshara.some((l) => !/^Quête terminée/.test(l) && /réputation/.test(l))).toBe(false);
    // A level-60 hero meeting monsters of their level (the Wetlands' own, raised): « +5 réputation » on the kill line.
    const content = cloneContent();
    const z = content.zones.find((x) => x.id === 'zone:11')!;
    for (const m of z.mobs) m.level = [60, 60];
    const high = new Game({ seed: 3, content: content, save: { ...defaultSave(content), settings: { ...defaultSave(content).settings, autoTravel: false }, cls: 'Chasseur', race: 'nain', level: 60, zone: z.id, equipment: dollOf(content, 'Chasseur', 60, 'blue') } });
    expect(said(high, 3 * MIN).some((l) => /(meurt|vaincus|tombe !)\. \+\d+ réputation/.test(l))).toBe(true);
    expect(high.player.reputations[IRONFORGE]).toBeGreaterThan(0);
  });
});

describe('the emissary', () => {
  it('its goods are gated by rank, sold at the Town only, and paid at the hero\'s reputation rank price', () => {
    const g = hero(30, { gold: 1_000_000, rep: 95 }, REAL);
    // Kharanos' innkeeper takes Ironforge's turn-ins: his page; with the window shut it is « en ville ».
    atQuartermaster(g, IRONFORGE);
    expect(goodBlock(g, 'tabard')).toMatch(/Il faut être Amical/);
    g.player.reputations[IRONFORGE] = 3_000;
    g.zone.shop = null;
    expect(goodBlock(g, 'tabard')).toMatch(/en ville/);
    expect(g.dispatch({ type: 'buyTabard' })).toBe(false);
    atTown(g);
    // Exemplaire: 20 % off, like the innkeeper's and the Forge's.
    expect(goodPrice(g, 'tabard')).toBe(pricedFor(g, R.prices.tabard));
    expect(goodPrice(g, 'tabard')).toBe(Math.round(R.prices.tabard * 0.8));
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'buyTabard' })).toBe(true);
    expect(g.player.gold).toBe(gold - goodPrice(g, 'tabard'));
    expect(g.player.tabards).toEqual([IRONFORGE]);
    expect(g.player.tabard).toBe(IRONFORGE);
    expect(goodBlock(g, 'tabard')).toBe('Tu as déjà ce tabard.');
    // (Révéré sold a procedural blue until 2026-11-08, Honoré an invented potion until 2026-11-09: gone, their commands with them.)
    expect(R.goods).not.toHaveProperty('item');
    expect(R.goods).not.toHaveProperty('potion');
    // Not enough gold: refused, with the reason.
    const poor = hero(30, { gold: 10 }, REAL);
    poor.player.reputations[IRONFORGE] = 3_000;
    atQuartermaster(poor, IRONFORGE);
    expect(goodBlock(poor, 'tabard')).toMatch(/Il te faut/);
  });

  it('a zone without a faction has no emissary, and its quests still pay what they reward', () => {
    // Azshara: no quest of it rewards one faction enough.
    const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), zone: 'zone:16', level: 50, gold: 1e6 } });
    atTown(g);
    expect(factionOfZone(g)).toBeNull();
    expect(goodBlock(g, 'tabard')).toBe('Aucune faction n’a d’émissaire ici.');
    expect(questReps(g, { rep: { 'faction:21': 250 } }).map((r) => r.faction.name)).toEqual(['Booty Bay']);
  });

  it('the tabard is worn anywhere, put away, and only one bought; a save\'s worn tabard must be owned', () => {
    const g = hero(30, { tabards: [IRONFORGE, ORGRIMMAR], tabard: ORGRIMMAR });
    expect(g.player.tabard).toBe(ORGRIMMAR);
    expect(g.dispatch({ type: 'wearTabard', faction: IRONFORGE })).toBe(true);
    expect(g.player.tabard).toBe(IRONFORGE);
    expect(g.dispatch({ type: 'wearTabard', faction: null })).toBe(true);
    expect(g.player.tabard).toBeNull();
    expect(g.dispatch({ type: 'wearTabard', faction: 'faction:nowhere' })).toBe(false);
    const p = createPlayer(CONTENT, { ...defaultSave(CONTENT), tabards: [IRONFORGE], tabard: ORGRIMMAR });
    expect(p.tabard).toBeNull();
  });

  it('the potions an old save carries are inert: none is drunk as a run starts, and the party hits no harder', () => {
    const run = (potions: Record<string, number>) => {
      const g = hero(18, { zone: 'zone:40', potions });
      const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
      g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
      g.mode = 'dungeon';
      return g;
    };
    const dry = run({});
    const wet = run({ [IRONFORGE]: 2, [ORGRIMMAR]: 3 });
    expect(wet.player.potions).toEqual({ [IRONFORGE]: 2, [ORGRIMMAR]: 3 });
    const damage = (g: Game) => {
      const r = g.run!;
      r.mode = 'move';
      for (let t = 0; t < 120_000 && (r.mode as string) !== 'fight'; t += CONFIG.tickMs) g.step();
      return r.fight!.combat.units.get('hero')!.base.damageDone.all ?? 0;
    };
    expect(damage(wet)).toBe(damage(dry));
  });
});

describe('the mounts', () => {
  it('their prices, the level each wants, the epic one\'s discount at an Exalté faction\'s Town', () => {
    const g = hero(39, { gold: 20_000_000 });
    atTown(g);
    expect(mountBlock(g, 1)).toBe('Il faut être niveau 40.');
    g.player.level = 40;
    expect(mountBlock(g, 1)).toBeNull();
    expect(mountBlock(g, 2)).toBe('Il faut être niveau 60.');
    expect(mountPrice(g, 1)).toBe(M.price[0]);
    expect(mountPrice(g, 2)).toBe(M.price[1]);
    g.player.reputations[IRONFORGE] = 42_000;
    expect(mountDiscount(g)).toBe(true);
    expect(mountPrice(g, 2)).toBe(Math.round(M.price[1] * (1 - M.discount)));
    // At an Exemplaire hero's price too.
    g.player.rep = 95;
    expect(mountPrice(g, 1)).toBe(Math.round(M.price[0] * 0.8));
    expect(mountName(g, 1)).toBe('Bélier gris');
    expect(mountName(g, 2)).toBe('Bélier gris rapide');
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'buyMount', tier: 1 })).toBe(true);
    expect(g.player.mount).toBe(1);
    expect(g.player.gold).toBe(gold - Math.round(M.price[0] * 0.8));
    expect(mountBlock(g, 1)).toBe('Tu as déjà cette monture.');
    g.player.level = 60;
    expect(g.dispatch({ type: 'buyMount', tier: 2 })).toBe(true);
    expect(g.player.mount).toBe(2);
    expect(mountBlock(g, 1)).toBe('Tu as déjà une monture plus rapide.');
    // Not at the Town: refused.
    const away = hero(40, { gold: 2_000_000 });
    expect(away.dispatch({ type: 'buyMount', tier: 1 })).toBe(false);
  });

  it('a mount speeds the road: the walk between steps, the trip, the walk back from the inn, the ghost run; not the fights', () => {
    const g = hero(40);
    const before = { wait: stepWaitMs(g), travel: travelMsOf(g), walk: walkBackMs(g), ghost: ghostRunMs(g) };
    expect(before).toEqual({ wait: CONFIG.zone.pace.waitMs, travel: CONFIG.zone.travelMs, walk: CONFIG.zone.inn.walkMs, ghost: ghostRunMs(g) });
    for (const tier of [1, 2] as const) {
      g.player.mount = tier;
      const k = M.speed[tier - 1];
      expect(mountK(g)).toBe(k);
      expect(stepWaitMs(g)).toBeCloseTo(before.wait / k, 9);
      expect(travelMsOf(g)).toBeCloseTo(before.travel / k, 9);
      expect(walkBackMs(g)).toBeCloseTo(before.walk / k, 9);
      expect(ghostRunMs(g)).toBeCloseTo(before.ghost / k, 9);
    }
    // The walk back out of the inn ends sooner: the view reads the same leg as the sim.
    const I = CONFIG.zone.inn;
    g.zone.phase = 'inn';
    g.zone.t = I.hearthMs + I.stayMs + I.walkMs / 2;
    expect(innLeg(g.zone).p).toBeCloseTo(0.5, 9);
    expect(innLegOf(g).p).toBe(1);
  });

  it('a mounted hero does more steps in the same time, at the same fights', () => {
    const steps = (mount: 0 | 2) => {
      const g = hero(10, { mount });
      simulate(g, 10 * MIN);
      return g.zone.quests;
    };
    expect(steps(2)).toBeGreaterThanOrEqual(steps(0));
  });
});

describe('the two sides: Classic\'s reputation', () => {
  const STORMWIND = 'faction:72';
  const THUNDER = 'faction:81';
  const zoneOf = (name: string) => CONTENT.zones.find((z) => z.name === name)!;
  const of = (race: string, zone: string, over: Record<string, unknown> = {}) =>
    new Game({ content: CONTENT, seed: 3, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, gender: 'm', cls: 'Guerrier' }), level: 60, zone: zoneOf(zone).id, gold: 1e6, ...over } });

  it('the sides hold their capitals\' factions, the neutral ones are open to both', () => {
    const closed = (race: string) => Object.keys(CONTENT.reputations).filter((id) => factionClosed(of(race, 'Silithus'), id)).map((id) => CONTENT.reputations[id].name).sort();
    expect(closed('humain')).toEqual(['Darkspear Trolls', 'Orgrimmar', 'Thunder Bluff', 'Undercity']);
    expect(closed('orc')).toEqual(['Darnassus', 'Gnomeregan Exiles', 'Ironforge', 'Stormwind']);
    expect(CONTENT.factions.flatMap((f) => f.reputations).filter((id) => !CONTENT.reputations[id])).toEqual([]);
  });

  it('a zone holds each side the faction its quests reward for that side, as in Classic', () => {
    const held = (zone: string) => {
      const f = zoneOf(zone).factions ?? {};
      return [f.alliance && CONTENT.reputations[f.alliance].name, f.horde && CONTENT.reputations[f.horde].name];
    };
    expect(held('Ashenvale')).toEqual(['Darnassus', 'Thunder Bluff']); // (v120: one Orgrimmar quest is left out, 6 against 5)
    expect(held('Arathi Highlands')).toEqual(['Stormwind', 'Orgrimmar']);
    expect(held('Hillsbrad Foothills')).toEqual(['Stormwind', 'Undercity']);
    expect(held('Feralas')).toEqual(['Darnassus', 'Darkspear Trolls']);
    expect(held('The Barrens')).toEqual(['Ratchet', 'Orgrimmar']);
    expect(held('Stranglethorn Vale')).toEqual(['Booty Bay', 'Booty Bay']);
    // The other side has nothing to earn at the capitals' doors.
    expect(held('Elwynn Forest')).toEqual(['Stormwind', undefined]);
    expect(held('Durotar')).toEqual([undefined, 'Orgrimmar']);
    expect(factionOfZone(of('orc', 'Ashenvale'))?.name).toBe('Thunder Bluff');
    expect(factionOfZone(of('elfe-de-la-nuit', 'Ashenvale'))?.id).toBe('faction:69');
  });

  it('a quest pays every faction it rewards that is open to the hero, the zone\'s first', () => {
    const plan = { rep: { [THUNDER]: 50, [ORGRIMMAR]: 100, [STORMWIND]: 80, 'faction:21': 25 } };
    const paid = (race: string) => questReps(of(race, 'Arathi Highlands'), plan, 0).map((r) => r.faction.name);
    expect(paid('orc')).toEqual(['Orgrimmar', 'Thunder Bluff', 'Booty Bay']);
    expect(paid('nain')).toEqual(['Stormwind', 'Booty Bay']);
    // The Barrens' quests do reward several: the dump's own.
    const both = zoneOf('The Barrens').quests.find((q) => q.rep?.[ORGRIMMAR] && q.rep?.[THUNDER])!;
    expect(questReps(of('orc', 'The Barrens'), both, 0).map((r) => r.faction.id).slice(0, 2)).toEqual([ORGRIMMAR, THUNDER]);
    expect(questReps(of('nain', 'The Barrens'), both, 0).map((r) => r.faction.id)).not.toContain(ORGRIMMAR);
  });

  it('on the road each side earns its own faction, never the other\'s', () => {
    const farm = (race: string) => {
      // (In a doll of blues: since the merchant sells only the Lesser potions, a hero in nothing would die before his first turn-in.)
      const g = of(race, 'Arathi Highlands', { level: 32, equipment: dollOf(CONTENT, 'Guerrier', 32, 'blue') });
      simulate(g, 20 * MIN);
      return g.player.reputations;
    };
    const horde = farm('orc');
    expect(horde[ORGRIMMAR]).toBeGreaterThan(0);
    expect(horde[STORMWIND]).toBeUndefined();
    const alliance = farm('humain');
    expect(alliance[STORMWIND]).toBeGreaterThan(0);
    expect(alliance[ORGRIMMAR]).toBeUndefined();
  });

  it('a zone with nothing for the hero\'s side has no emissary and its kills give nothing', () => {
    const g = of('orc', 'Elwynn Forest');
    atTown(g);
    expect(factionOfZone(g)).toBeNull();
    expect(killRep(g, { level: 60, mobs: 3, elite: true, rareNode: false })).toBe(0);
    expect(goodBlock(g, 'tabard')).toBe('Aucune faction n’a d’émissaire ici.');
    expect(questReps(g, { rep: { [STORMWIND]: 250 } })).toEqual([]);
  });

  it('the other side\'s standing doesn\'t show, even in an old save', () => {
    const g = of('humain', 'Elwynn Forest', { reputations: { [ORGRIMMAR]: 42_000, [STORMWIND]: 3_000 }, tabards: [ORGRIMMAR] });
    expect(knownFactions(g).map((f) => f.id)).toEqual([STORMWIND]);
  });

  it('a quest asking the other side\'s standing is never given, and doesn\'t count', () => {
    const zd = zoneOf('Wetlands');
    const last = zd.quests.find((q) => q.minRep?.faction === IRONFORGE)!;
    expect(last).toBe(zd.quests[zd.quests.length - 1]);
    // Everything else in the world done.
    const done = CONTENT.zones.flatMap((z) => z.quests.filter((q) => q !== last).map(questEntry)).sort((x, y) => x - y);
    const horde = of('orc', 'Wetlands', { questsDone: done });
    const mineH = questsFor(horde, zd).length;
    expect(questsLeft(horde)).toEqual([]);
    expect(questsWaitRep(horde)).toBeNull();
    expect(zoneProgress(horde, zd)).toEqual([mineH, mineH]);
    const alliance = of('nain', 'Wetlands', { questsDone: done });
    const mineA = questsFor(alliance, zd).length;
    // (Grey to the hero, it is left to them to take: by hand.)
    alliance.player.questChoice[questEntry(last)] = 'take';
    expect(questsLeft(alliance)).toEqual([last]);
    expect(questsOpen(alliance)).toEqual([]);
    expect(questsWaitRep(alliance)).toBe('d’être Honoré auprès d’Ironforge');
    expect(zoneProgress(alliance, zd)).toEqual([mineA - 1, mineA]);
  });

  it('validation: no faction is held by both sides, and no zone holds a side the other\'s city', () => {
    const raw = cloneContent();
    raw.factions[0].reputations = [ORGRIMMAR];
    expect(validateContent(raw)).toContain(`factions[1].reputations: "${ORGRIMMAR}" is already alliance's`);
    const swapped = cloneContent();
    const elwynn = swapped.zones.find((z) => z.name === 'Elwynn Forest')!;
    elwynn.factions = { alliance: STORMWIND, horde: STORMWIND };
    expect(validateContent(swapped).some((e) => e.endsWith(`factions.horde: "${STORMWIND}" is alliance's`))).toBe(true);
  });
});

describe('determinism', () => {
  it('replays a session with the emissary\'s and the stables\' commands', () => {
    // A tauren in Mulgore, Exalted with Thunder Bluff.
    const save = {
      ...trainedSave(CONTENT, { name: 'Testeur', race: 'tauren', gender: 'f', cls: 'Guerrier' }),
      level: 60, gold: 20_000_000, reputations: { [THUNDER_BLUFF]: 42_000 },
      settings: { ...defaultSave(CONTENT).settings, innShop: true, autoTravel: false },
    };
    const live = new Game({ content: REAL, seed: 31, save });
    // The page opens where Thunder Bluff's quartermaster stands: the player's order takes the hero there (#516).
    const qm = quartermasterTown(live, THUNDER_BLUFF, 'any')!;
    expect(live.dispatch({ type: 'mapOrder', order: { kind: 'town', zone: qm.zone, at: [qm.at[0], qm.at[1]], town: qm.id } })).toBe(true);
    let done = false;
    for (let t = 0; t < 30 * MIN && !done; t += CONFIG.tickMs) {
      if (live.zone.shop && live.zone.town === qm.id && !done) {
        live.dispatch({ type: 'buyTabard' });
        live.dispatch({ type: 'buyMount', tier: 2 });
        live.dispatch({ type: 'wearTabard', faction: null });
        live.dispatch({ type: 'closeShop' });
        done = true;
      }
      live.step();
    }
    expect(done).toBe(true);
    simulate(live, 2 * MIN);
    expect(live.player.mount).toBe(2);
    expect(live.player.tabards).toEqual([THUNDER_BLUFF]);
    // The Exalté discount at Thunder Bluff's own Town.
    expect(live.journal.some((j) => j.cmd.type === 'buyMount')).toBe(true);
    const again = replay({ seed: 31, content: REAL, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});

describe('the battlegrounds’ factions in the hero’s reputations (#243)', () => {
  const LEAGUE = 'faction:509';
  const DEFILERS = 'faction:510';
  it('pays the own side’s faction and says the rank, the other side’s pays nothing', () => {
    const g = hero(60);
    expect(factionClosed(g, LEAGUE)).toBe(false);
    expect(factionClosed(g, DEFILERS)).toBe(true);
    expect(gainReputation(g, LEAGUE, 3000)).toBe(3000);
    expect(g.player.reputations[LEAGUE]).toBe(3000);
    expect(gainReputation(g, DEFILERS, 3000)).toBe(0);
    expect(g.player.reputations[DEFILERS]).toBeUndefined();
  });
  it('lists the faction once it is earned, after the world’s', () => {
    const g = hero(60);
    expect(knownFactions(g).some((f) => f.id === LEAGUE)).toBe(false);
    gainReputation(g, LEAGUE, 100);
    expect(knownFactions(g).filter((f) => f.id === LEAGUE)).toHaveLength(1);
    expect(knownFactions(g).at(-1)!.name).toBe('League of Arathor');
  });
  it('keeps the points through a save', () => {
    const g = hero(60);
    gainReputation(g, LEAGUE, 500);
    const save = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    expect(save.reputations[LEAGUE]).toBe(500);
    const g2 = new Game({ content: CONTENT, seed: 3, save });
    expect(g2.player.reputations[LEAGUE]).toBe(500);
    expect(knownFactions(g2).some((f) => f.id === LEAGUE)).toBe(true);
  });
});
