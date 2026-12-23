import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import { trainerSave } from './helpers/towns.ts';
import { NO_POSITIONS } from './helpers/no-positions.ts';
import { dollOf, veteranSave } from './helpers/gear.ts';
import { toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { Game } from '../../src/sim/game.ts';
import { offlineMembers } from '../../src/sim/guild.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { questOpensAt, fullGreenGs } from '../../src/sim/levels.ts';
import { gameWish } from '../../src/sim/sets.ts';
import { gotItem } from '../../src/sim/wishlist.ts';
import { gearScoreOf, memberStanding } from '../../src/sim/mate-gear.ts';
import { personCrafts, placeOrder } from '../../src/sim/artisans.ts';
import { recipeById } from '../../src/sim/crafting.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { playerName } from '../../src/sim/names.ts';
import { sanitizeV4 } from '../../src/save/sanitize/index.ts';
import { beginCatchUp, catchUp, catchUpBlock, endCatchUp, greyZone, OFFLINE_PILOT, offlineSeed, playCatchUp, xpTotal } from '../../src/sim/offline.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { ofName } from '../../src/sim/reputation.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { xpToLevel } from '../../src/sim/scale.ts';
import { statOf } from '../../src/sim/stats.ts';
import type { ClassId, GuildMember, Item, Quality, Role } from '../../src/sim/types.ts';
import { questEntry, questOfEntry, questZone } from '../../src/sim/quests.ts';


/*
 * The offline catch-up (sim/offline.ts): the absence played as the zone would have played it, capped at 8 h, no dungeon
 * in it, the guild's members progressing meanwhile, and the report the summary shows on return.
 */

const H = 3_600_000;
const O = CONFIG.offline;
/**
 * A level-25 night elf hunter in Ashenvale (18-30, Darnassus's) in a doll of blues (the engine's fights are the monsters' own:
 * a bare hero of 25 never levels there, and a druid in greens dies thirty times in two hours), on 20-step outings: deaths,
 * quests, items, a faction.
 */
const zoneOnly = <T extends { settings: object }>(save: T): T => ({ ...save, settings: { ...save.settings, awayDungeons: false, autoTravel: false } });
const HARD = { ...zoneOnly(defaultSave(CONTENT)), cls: 'Chasseur', level: 25, zone: 'zone:331', equipment: dollOf(CONTENT, 'Chasseur', 25, 'blue'), autoEquip: false };

const member = (name: string, role: Role, cls: ClassId, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls, race: 'humain', gender: 'm', role, level: 20, loyalty: 60, gs: 100, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

describe('how much is caught up', () => {
  it('under a minute is a plain resume; from it, the absence plays in game time', () => {
    const g = new Game({ content: CONTENT, seed: 1 });
    expect(catchUpBlock(g, O.minMs - 1)).toBe('short');
    expect(catchUp(g, O.minMs - 1)).toBeNull();
    expect(g.time).toBe(0);
    const r = catchUp(g, O.minMs)!;
    expect(r).toMatchObject({ absent: O.minMs, played: O.minMs, capped: false });
    expect(g.time).toBe(O.minMs);
  });

  it('capped at 8 h like Poke’Catch: 30 h away play 8 h', () => {
    expect(O.capMs).toBe(8 * H);
    const g = new Game({ content: CONTENT, seed: 2 });
    const r = catchUp(g, 30 * H)!;
    // (A run crossing the end plays on, up to the overrun: a dungeon run is Classic's length, 30 to 60 min.)
    expect(r).toMatchObject({ absent: 30 * H, capped: true });
    expect(r.played).toBeGreaterThanOrEqual(8 * H);
    expect(r.played).toBeLessThanOrEqual(8 * H + O.dungeons.overrunMs);
    expect(g.time).toBe(r.played);
    // Exactly the cap is not capped.
    expect(catchUp(new Game({ content: CONTENT, seed: 2 }), 8 * H)!.capped).toBe(false);
  }, 60_000);

  it('in slices: the same game as all at once', () => {
    const a = new Game({ content: CONTENT, seed: 3, save: HARD });
    const b = new Game({ content: CONTENT, seed: 3, save: HARD });
    const run = beginCatchUp(a, 2 * H)!;
    let slices = 0;
    while (!playCatchUp(run, 7 * 60_000 + 20)) slices++;
    expect(slices).toBeGreaterThan(10);
    expect(JSON.stringify(endCatchUp(run))).toBe(JSON.stringify(catchUp(b, 2 * H)));
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
});

describe('what runs in absence', () => {
  it('a run that retreats counts it (#573), beside the deaths', () => {
    // (A level-25 mage in greens in Ashenvale: pulls it breaks off from, Frost Nova first.)
    const save = { ...HARD, cls: 'Mage', equipment: dollOf(CONTENT, 'Mage', 25, 'green') };
    const g = new Game({ content: CONTENT, seed: 3, save });
    const r = catchUp(g, 2 * H)!;
    expect(r.retreats).toBeGreaterThan(0);
    expect(r.retreats).toBe(statOf(g, 'retreats'));
  });

  it('with « Donjons en mon absence » off: no dungeon and no raid, a queue is left, nothing is queued, a run under way is not caught up', () => {
    const g = new Game({ content: CONTENT, seed: 4, save: { ...zoneOnly(defaultSave(CONTENT)), level: 18, zone: 'zone:40' } });
    g.dispatch({ type: 'startQueue', roles: ['heal'], dungeons: [], random: true });
    expect(g.queue).not.toBeNull();
    const from = g.journal.length;
    const run = beginCatchUp(g, 3 * H)!;
    expect(run.leftQueue).toBe(true);
    expect(g.queue).toBeNull();
    while (!playCatchUp(run, 60_000)) {
      expect(g.mode).toBe('zone');
      expect(g.queue).toBeNull();
      expect(g.run).toBeNull();
    }
    const r = endCatchUp(run);
    expect(r.leftQueue).toBe(true);
    // The pilot's commands: never a queue, a raid, a purchase or a recruit.
    const sent = new Set(g.journal.slice(from).map((j) => j.cmd.type));
    expect(sent.has('leaveQueue')).toBe(true);
    for (const t of ['startQueue', 'acceptProposal', 'enterDungeon', 'startRaid', 'charter', 'buyPlace', 'buyTier', 'buyTabard', 'turnIn', 'buyAttunement', 'buyMount', 'buyBag', 'setRole', 'resetTalents', 'recruitMate', 'recruitOffer', 'acceptInvite']) {
      expect(sent.has(t as never), t).toBe(false);
    }
    // « Recrutement » is the player's own rule: by default (« Je décide ») nobody joins in absence.
    expect(g.settings.recruitPolicy).toBe('manual');
    expect(g.members).toHaveLength(0);
    // In a dungeon, the run waits for the player.
    const d = new Game({ content: CONTENT, seed: 4 });
    d.mode = 'dungeon';
    expect(catchUpBlock(d, 3 * H)).toBe('dungeon');
    expect(catchUp(d, 3 * H)).toBeNull();
    expect(d.time).toBe(0);
  });

  it('dates what is earned meanwhile from the start of the absence (the clock command, per slice); without it, stamp 0', () => {
    const since = 1_900_000_000_000;
    const dated = new Game({ content: CONTENT, seed: 5, save: HARD });
    dated.takeEvents();
    const run = beginCatchUp(dated, 2 * H, { since })!;
    playCatchUp(run);
    const stamps = Object.values(dated.player.achievements);
    expect(dated.journal.filter((j) => j.cmd.type === 'clock')).toHaveLength(120);
    expect(dated.clock).toBe(since + 2 * H - 60_000);
    expect(Object.keys(dated.player.achievements).length).toBeGreaterThan(0);
    expect(stamps.every((at) => at === 0 || (at >= since && at <= since + 2 * H))).toBe(true);
    expect(stamps.some((at) => at >= since)).toBe(true);
    // Not told, nothing is dated.
    const plain = new Game({ content: CONTENT, seed: 5, save: HARD });
    catchUp(plain, 2 * H);
    expect(plain.journal.some((j) => j.cmd.type === 'clock')).toBe(false);
    expect(Object.values(plain.player.achievements).every((at) => at === 0)).toBe(true);
  });

  it('the zone at full yield: the same numbers as live play from the same seed', () => {
    // (A doll of greens that wears what is better: with the monsters' own drops alone, and no gear share, a hero in blues keeps nothing in two hours.)
    const save = { ...HARD, equipment: dollOf(CONTENT, 'Chasseur', 25, 'green'), autoEquip: true };
    // (The numbers read below are the yield of the step with no spot, 40 yards where the hero stands: the catch-up and the live play are the same engine in the real walks too, the fingerprints below are equal there as well, but the real distances halve the outings and the loot of these two hours.)
    const live = new Game({ content: NO_POSITIONS, seed: 6, save });
    const away = new Game({ content: NO_POSITIONS, seed: 6, save });
    const counted = { deaths: 0, outings: 0, items: [] as Item[] };
    const tally = (es: SimEvent[]) => {
      for (const e of es) {
        if (e.type === 'death') counted.deaths++;
        if (e.type === 'inn' && e.leg === 'stay') counted.outings++;
        if (e.type === 'item') counted.items.push(e.item);
      }
    };
    const b = { level: live.player.level, xp: live.player.xp, gold: live.player.gold, rep: { ...live.player.reputations } };
    for (let t = 0; t < 2 * H; t += 60_000) {
      simulate(live, 60_000, OFFLINE_PILOT);
      tally(live.takeEvents());
    }
    const r = catchUp(away, 2 * H)!;
    expect(fingerprint(away)).toBe(fingerprint(live));
    const p = live.player;
    // The report against the before/after of the player, and the events counted live.
    expect(r.level).toEqual({ from: b.level, to: p.level });
    expect(p.level).toBeGreaterThan(b.level);
    let pts = 0;
    for (let l = b.level; l < p.level; l++) pts += xpToLevel(l);
    expect(r.xp).toBe(Math.round(pts + p.xp * xpToLevel(p.level) - b.xp * xpToLevel(b.level)));
    expect(r.xp).toBe(Math.round(xpTotal(p.level, p.xp) - xpTotal(b.level, b.xp)));
    expect(r.gold).toEqual({ net: p.gold - b.gold, supplies: live.zone.spent, repairs: live.zone.repaired, earned: p.gold - b.gold + live.zone.spent + live.zone.repaired });
    expect(r.gold.supplies).toBeGreaterThan(0);
    expect(r.quests).toBe(live.zone.quests);
    expect(r.quests).toBeGreaterThan(10);
    expect(r.deaths).toBe(counted.deaths);
    // (The hero rests under what a fight costs and takes what it can kill: a two-hour absence may go by with no death.)
    expect(r.deaths).toBeGreaterThanOrEqual(0);
    expect(r.outings).toBe(counted.outings);
    expect(r.outings).toBeGreaterThan(10);
    // The items kept: got, and still worn or in the bag for the hero (not the innkeeper's).
    const kept = Object.values(r.items).reduce((s, n) => s + n, 0);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThanOrEqual(counted.items.length);
    const order: Quality[] = ['gray', 'white', 'green', 'blue', 'purple'];
    const top = order.filter((q) => r.items[q] > 0).pop()!;
    expect(r.best?.quality).toBe(top);
    expect(r.rares).toEqual(Object.entries(p.rares).map(([id, kills]) => ({ id, name: expect.any(String), kills })));
    const f = 'faction:69';
    // Every faction gained with (a quest pays all those it rewards), the zone's among them, with a new rank.
    const gained = Object.keys(p.reputations).filter((id) => p.reputations[id] > (b.rep[id] ?? 0));
    expect(r.reputation).toEqual(gained.map((id) => ({ id, name: CONTENT.reputations![id].name, gained: p.reputations[id] - (b.rep[id] ?? 0), points: p.reputations[id], rank: expect.any(String), up: expect.any(Boolean) })));
    expect(r.reputation.find((x) => x.id === f)?.up).toBe(true);
    expect(r.zone).toEqual({ from: 'zone:331', to: 'zone:331' });
    // The highlights: the last level reached first and once, then the gold lines marked (ranks, the rares' prizes…),
    // a faction's last rank once (the idle player waits out each loot window, sim/loot-window.ts).
    const text = r.highlights.map((s) => s.map((x) => (typeof x === 'string' ? x : x.item.name)).join(''));
    expect(text[0]).toBe(`Tu as atteint le niveau ${p.level} !`);
    expect(text.filter((t) => t.startsWith('Tu as atteint le niveau'))).toHaveLength(1);
    // (The rank reached is the dump's quests' reputation alone since v121, no distance bonus on it: Amical in two hours, Honoré before.)
    expect(r.reputation[0]).toMatchObject({ id: f, rank: 'Amical' });
    expect(text.filter((t) => t.startsWith('Tu es maintenant'))).toEqual([`Tu es maintenant ${r.reputation[0].rank} auprès ${ofName(CONTENT.reputations![f].name)} !`]);
    expect(text.length).toBeLessThanOrEqual(6);
  });

  it('deterministic: the same save and seed catch up the same, and seed + save + journal replay it', () => {
    const save = { ...HARD, guild: { ...HARD.guild, founded: true, members: [member('Bouclidur', 'tank', 'Guerrier')] } };
    const a = new Game({ content: CONTENT, seed: offlineSeed(77), save });
    const b = new Game({ content: CONTENT, seed: offlineSeed(77), save });
    const ra = catchUp(a, 3 * H);
    const rb = catchUp(b, 3 * H);
    expect(JSON.stringify(ra)).toBe(JSON.stringify(rb));
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(offlineSeed(77)).not.toBe(77);
    // The members' gains are a journaled command too: the replay has them.
    expect(a.journal.at(-1)?.cmd).toEqual({ type: 'guildAway', hours: 3 });
    const again = replay({ seed: offlineSeed(77), content: CONTENT, save }, a.journal, a.tick);
    again.dispatch(a.journal.at(-1)!.cmd);
    expect(fingerprint(again)).toBe(fingerprint(a));
  }, 20_000);

  it('its save is the live game’s start: the outing under way and the progress carry over', () => {
    const g = new Game({ content: CONTENT, seed: 6, save: HARD });
    catchUp(g, 1 * H);
    const s = toSave(g.player, outingSave(g), 123);
    expect(s.savedAt).toBe(123);
    const live = new Game({ content: CONTENT, seed: 99, save: s });
    expect(live.player.level).toBe(g.player.level);
    expect(live.player.gold).toBe(g.player.gold);
    expect(live.zone.outing).toBe(g.zone.outing);
  });

  it('no quest above the hero: the list waits for their level, so no reward of a higher quest is worn early', () => {
    // A level-42 hero in Stranglethorn Vale (30-45), its quests done up to the first one that asks more than 42: a quest
    // reward asks no level (Classic's quests were their gate), so a list that didn't wait handed them out at once.
    const STV = 'zone:33';
    const zd = CONTENT.zones.find((z) => z.id === STV)!;
    const mine = CONTENT.zones.find((z) => z.id === STV)!.quests.filter((q) => !q.side || q.side === 'alliance');
    const k = mine.findIndex((q) => questOpensAt(q) > 42);
    expect(k).toBeGreaterThan(0);
    const inZone = new Set(mine.map(questEntry));
    const before = new Set(mine.slice(0, k).map(questEntry));
    for (const q of mine) for (const id of [...(q.prev ?? []), ...(q.prevOne ?? [])]) if (!inZone.has(Number(id.slice(6)))) before.add(Number(id.slice(6)));
    const g = new Game({ content: CONTENT, seed: 4, save: { ...zoneOnly(defaultSave(CONTENT)), level: 42, zone: STV, equipment: {}, questsDone: [...before].sort((a, b) => a - b) } });
    const run = beginCatchUp(g, 2 * H)!;
    let done = false;
    while (!done) {
      done = playCatchUp(run, 60_000);
      const L = g.player.level;
      for (const n of g.zone.track) if (n.plan) expect(questOpensAt(questOfEntry(questZone(g.content, n.plan.quest) ?? zd, n.plan.quest)!), n.plan.name).toBeLessThanOrEqual(L);
      for (const it of Object.values(g.player.equipment)) if (it) expect(it.req ?? 0, it.name).toBeLessThanOrEqual(L);
    }
    endCatchUp(run);
    // The list moved on only as far as the hero's level opened it (the quests done since are all open at their level).
    expect(zd.quests.filter((q) => g.player.questsDone.includes(questEntry(q)) && !before.has(questEntry(q))).every((q) => questOpensAt(q) <= g.player.level)).toBe(true);
  });

  it('the professions: each one used or risen in, with what it gathered (the nodes, the corpses skinned), the totals beside', () => {
    const save = { ...HARD, professions: { mining: { skill: 60, max: 150 }, skinning: { skill: 130, max: 225 } } };
    // (Four hours: a walk that skirts the camps and mines on its way skins a handful of corpses, none in two hours at half the seeds.)
    const g = new Game({ content: CONTENT, seed: 4, save });
    const r = catchUp(g, 4 * H)!;
    const by = (id: string) => r.professions.find((x) => x.id === id);
    // Ashenvale has veins and beasts (skinning 130: the level-25 beasts' 125), both used; herbalism (not known) is not in the report.
    expect(by('mining')?.gathers).toBeGreaterThan(0);
    expect(by('skinning')?.gathers).toBeGreaterThan(0);
    expect(by('herbalism')).toBeUndefined();
    expect(by('mining')!.gathers).toBe(r.nodes);
    expect(by('skinning')!.gathers).toBe(r.skins);
    expect(by('mining')!.from).toBe(60);
    expect(by('skinning')!.from).toBe(130);
    for (const x of r.professions) expect(x.to).toBe(g.player.professions[x.id]!.skill);
  });
});

/** A level-45 hunter in Stranglethorn Vale in greens: the dungeons are open to them. */
const MID = { ...defaultSave(CONTENT), cls: 'Chasseur', level: 45, zone: 'zone:33', equipment: dollOf(CONTENT, 'Chasseur', 45, 'green'), autoEquip: false };
const withSettings = <T extends { settings: object }>(save: T, settings: object): T => ({ ...save, settings: { ...save.settings, ...settings } });
const sent = (g: Game): Set<string> => new Set(g.journal.map((j) => j.cmd.type));

describe('random dungeons in absence (R4)', () => {
  it('the setting is on by default and the share is a quarter', () => {
    expect(defaultSave(CONTENT).settings.awayDungeons).toBe(true);
    expect(O.dungeons.share).toBe(0.25);
  });

  it('a level-45 hero plays runs in about the share of the time; never a raid; the hero ends in the zone', () => {
    const g = new Game({ content: CONTENT, seed: 11, save: MID });
    const run = beginCatchUp(g, 2 * H)!;
    expect(run.share).toBe(O.dungeons.share);
    playCatchUp(run);
    const r = endCatchUp(run);
    // (A run is Classic's length, 30 to 60 min: a quarter of 2 h is about one.)
    expect(r.dungeons.runs).toBeGreaterThan(0);
    // (The pilot stops queueing once the runs' time reaches the share; the run under way then plays on to its end, up to the overrun.)
    expect(run.dungeonMs).toBeGreaterThanOrEqual(O.dungeons.share * 2 * H);
    expect(run.dungeonMs).toBeLessThanOrEqual(O.dungeons.share * 2 * H + O.dungeons.overrunMs + 2 * 60 * 60_000);
    expect(r.dungeons.done + r.dungeons.gaveUp + r.dungeons.kicked).toBe(r.dungeons.runs);
    expect(r.dungeons.names.reduce((s, x) => s + x.n, 0)).toBe(r.dungeons.runs);
    expect(sent(g).has('startRaid')).toBe(false);
    expect(g.mode).toBe('zone');
    expect(g.run).toBeNull();
    expect(g.queue).toBeNull();
    expect(r.played).toBeGreaterThanOrEqual(2 * H);
  }, 30_000);

  it('share 0 is the zone-only catch-up, whether it is the option or the setting', () => {
    const a = new Game({ content: CONTENT, seed: 12, save: MID });
    const b = new Game({ content: CONTENT, seed: 12, save: withSettings(MID, { awayDungeons: false }) });
    const c = new Game({ content: CONTENT, seed: 12, save: MID });
    const ra = catchUp(a, 90 * 60_000, { dungeonShare: 0 })!;
    const rb = catchUp(b, 90 * 60_000)!;
    expect(ra.dungeons.runs).toBe(0);
    expect(sent(a).has('startQueue')).toBe(false);
    expect(JSON.stringify(ra)).toBe(JSON.stringify(rb));
    a.settings.awayDungeons = false;
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(catchUp(c, 90 * 60_000)!.dungeons.runs).toBeGreaterThan(0);
  }, 30_000);

  it('under 15 min of absence, a locked level, or the setting off: no run, no queue, no red line', () => {
    const short = new Game({ content: CONTENT, seed: 13, save: MID });
    expect(catchUp(short, 14 * 60_000)!.dungeons.runs).toBe(0);
    expect(sent(short).has('startQueue')).toBe(false);
    const low = new Game({ content: CONTENT, seed: 13, save: { ...defaultSave(CONTENT), level: 3 } });
    const reds: string[] = [];
    const run = beginCatchUp(low, 20 * 60_000)!;
    while (!playCatchUp(run, 60_000)) for (const e of low.takeEvents()) if (e.type === 'chat' && /Aucun donjon|file/.test(JSON.stringify(e.segs))) reds.push('x');
    expect(endCatchUp(run).dungeons.runs).toBe(0);
    expect(sent(low).has('startQueue')).toBe(false);
    expect(reds).toEqual([]);
    const off = new Game({ content: CONTENT, seed: 13, save: withSettings(MID, { awayDungeons: false }) });
    expect(catchUp(off, 2 * H)!.dungeons.runs).toBe(0);
    expect(sent(off).has('startQueue')).toBe(false);
  }, 30_000);

  it('in slices: the same game as all at once, runs in them; seed + save + journal replay it', () => {
    const a = new Game({ content: CONTENT, seed: 14, save: MID });
    const b = new Game({ content: CONTENT, seed: 14, save: MID });
    const run = beginCatchUp(a, 90 * 60_000)!;
    while (!playCatchUp(run, 7 * 60_000 + 20));
    const ra = endCatchUp(run);
    expect(ra.dungeons.runs).toBeGreaterThan(0);
    expect(JSON.stringify(ra)).toBe(JSON.stringify(catchUp(b, 90 * 60_000)));
    expect(fingerprint(a)).toBe(fingerprint(b));
    const again = replay({ seed: 14, content: CONTENT, save: MID }, b.journal.slice(0, -1), b.tick);
    again.dispatch(b.journal.at(-1)!.cmd);
    expect(fingerprint(again)).toBe(fingerprint(b));
  }, 60_000);

  it('a run crossing the end plays on and ends in the zone; past the overrun the group gives up (giveUpRun)', () => {
    // A share of 1, no time kept free at the end and 5 min of absence: the queue opens at once and the run (30-60 min) crosses the end.
    const D = O.dungeons as { minLeftMs: number; overrunMs: number };
    const [left, over] = [D.minLeftMs, D.overrunMs];
    D.minLeftMs = 0;
    D.overrunMs = 3 * 3_600_000;
    try {
      let crossed = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const g = new Game({ content: CONTENT, seed, save: MID });
        const run = beginCatchUp(g, 5 * 60_000, { dungeonShare: 1 })!;
        playCatchUp(run);
        expect(g.mode).toBe('zone');
        expect(g.run).toBeNull();
        expect(g.queue).toBeNull();
        expect(run.played).toBe(run.total);
        if (run.over > 0) {
          crossed++;
          expect(endCatchUp(run).dungeons.runs).toBeGreaterThan(0);
          expect(sent(g).has('giveUpRun')).toBe(false);
        }
      }
      expect(crossed).toBeGreaterThan(0);
      D.overrunMs = 0;
      let gave = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const g = new Game({ content: CONTENT, seed, save: MID });
        const run = beginCatchUp(g, 5 * 60_000, { dungeonShare: 1 })!;
        playCatchUp(run);
        expect(g.mode).toBe('zone');
        expect(g.run).toBeNull();
        if (sent(g).has('giveUpRun')) {
          gave++;
          expect(endCatchUp(run).dungeons.gaveUp).toBeGreaterThan(0);
        }
      }
      expect(gave).toBeGreaterThan(0);
    } finally {
      D.minLeftMs = left;
      D.overrunMs = over;
    }
  }, 120_000);

  // (Seed 17, not 15: the run changed when every spell's cooldown began to outlive a fight, #67.)
  it('the rolls the hero left unanswered lapse with « Je décide » and never with the fair roll', () => {
    const manual = new Game({ content: CONTENT, seed: 17, save: withSettings(MID, { rollPolicy: 'manual' }) });
    const fair = new Game({ content: CONTENT, seed: 17, save: withSettings(MID, { rollPolicy: 'fair' }) });
    expect(catchUp(manual, 2 * H)!.dungeons.rollsLapsed).toBeGreaterThan(0);
    expect(catchUp(fair, 2 * H)!.dungeons.rollsLapsed).toBe(0);
  }, 60_000);

  it('the commands: setAwayDungeons sets the option; giveUpRun does nothing outside a run', () => {
    const g = new Game({ content: CONTENT, seed: 16, save: MID });
    g.dispatch({ type: 'setAwayDungeons', on: false });
    expect(g.settings.awayDungeons).toBe(false);
    g.dispatch({ type: 'giveUpRun' });
    expect(g.run).toBeNull();
  });
});

describe('a zone grey to the hero (#97)', () => {
  // A level-30 human warrior in Elwynn Forest (1-10): grey to him (its top at his gray level, 22, or under), on his own settings.
  const GREY = { ...zoneOnly(defaultSave(CONTENT)), cls: 'Guerrier', level: 30, zone: 'zone:12', equipment: dollOf(CONTENT, 'Guerrier', 30, 'green') };

  it('auto-travel off: the whole absence in the grey zone, its time and its id in the report', () => {
    const g = new Game({ content: CONTENT, seed: 21, save: { ...GREY, settings: { ...GREY.settings, autoTravel: false } } });
    expect(greyZone(g)).toBe(true);
    const r = catchUp(g, H)!;
    expect(r.zone).toEqual({ from: 'zone:12', to: 'zone:12' });
    expect(r.grey.zone).toBe('zone:12');
    expect(r.grey.ms).toBe(r.played);
  }, 60_000);

  it('auto-travel on: the hero sets off within minutes, so the grey time is the minutes before the trip and the trip', () => {
    const g = new Game({ content: CONTENT, seed: 21, save: { ...GREY, settings: { ...GREY.settings, autoTravel: true } } });
    const r = catchUp(g, H)!;
    expect(r.zone.to).not.toBe('zone:12');
    // (The minutes before the trip and the trip itself, played for real since #339 step 3: the hero is in Elwynn until he lands, 26 minutes by the road to Ashenvale.)
    expect(r.grey.ms).toBeLessThan(45 * 60_000);
  }, 60_000);

  it('a zone of the hero’s level is not grey: nothing in the report', () => {
    const g = new Game({ content: CONTENT, seed: 22, save: HARD });
    expect(greyZone(g)).toBe(false);
    const r = catchUp(g, 30 * 60_000)!;
    expect(r.grey).toEqual({ ms: 0, zone: '' });
  }, 60_000);
});

describe('the travel of an absence (#339)', () => {
  // The same level-30 warrior in Elwynn Forest, grey to him: auto-travel moves him on within minutes, and the report counts what the sim did.
  const GREY = { ...zoneOnly(defaultSave(CONTENT)), cls: 'Guerrier', level: 30, zone: 'zone:12', equipment: dollOf(CONTENT, 'Guerrier', 30, 'green') };

  it('counts the zone changes, their legs, the time and the fares the sim made, and the masters learned', () => {
    const g = new Game({ content: CONTENT, seed: 21, save: { ...GREY, settings: { ...GREY.settings, autoTravel: true } } });
    const taxi = g.player.taxi.length;
    const gold = g.player.gold;
    const r = catchUp(g, 2 * H)!;
    const t = r.travel;
    expect(t.n).toBeGreaterThanOrEqual(1);
    expect(t.ms).toBeGreaterThan(0);
    // (He knows no master yet: the way is on foot, and the masters of the towns he passes are learned.)
    expect(t.flights).toBe(0);
    expect(t.fare).toBe(0);
    expect(t.learned.length).toBeGreaterThan(0);
    expect(t.learned.length).toBe(g.player.taxi.length - taxi);
    expect(r.zone.to).not.toBe(r.zone.from);
    // The fares are copper taken from the purse: no more than the purse could have held.
    expect(t.fare).toBeLessThanOrEqual(gold + r.gold.earned);
  }, 120_000);

  it('counts nothing when the hero never leaves his zone', () => {
    const g = new Game({ content: CONTENT, seed: 21, save: { ...GREY, settings: { ...GREY.settings, autoTravel: false } } });
    const r = catchUp(g, H)!;
    expect(r.travel).toEqual({ n: 0, ms: 0, flights: 0, boats: 0, fare: 0, broke: 0, fights: 0, fightDeaths: 0, gaveUp: 0, learned: [] });
  }, 60_000);

  it('counts the fights of a trip, the deaths in them and a trip given up (the `tripFight` events)', () => {
    const g = new Game({ content: CONTENT, seed: 21, save: { ...GREY, settings: { ...GREY.settings, autoTravel: false } } });
    const run = beginCatchUp(g, H)!;
    g.emit({ type: 'tripFight', died: false, gaveUp: false });
    g.emit({ type: 'tripFight', died: true, gaveUp: false });
    g.emit({ type: 'tripFight', died: true, gaveUp: true });
    playCatchUp(run, 20);
    const r = endCatchUp(run);
    expect(r.travel).toMatchObject({ fights: 3, fightDeaths: 2, gaveUp: 1 });
  }, 60_000);

  it('a zone change with no route is still a change (the `travel` event without a route)', () => {
    const g = new Game({ content: CONTENT, seed: 21, save: { ...GREY, settings: { ...GREY.settings, autoTravel: false } } });
    const run = beginCatchUp(g, H)!;
    g.emit({ type: 'travel', to: 'zone:40' });
    g.emit({ type: 'fare', copper: 250 });
    g.emit({ type: 'travel', to: 'zone:40', route: { ms: 60_000, flights: 2, boats: 1, walkedFor: true } });
    g.emit({ type: 'taxiLearned', id: 'nope' });
    playCatchUp(run, 20);
    const r = endCatchUp(run);
    expect(r.travel).toMatchObject({ n: 2, ms: 60_000, flights: 2, boats: 1, fare: 250, broke: 1, learned: ['nope'] });
  }, 60_000);
});
describe('PvP in absence', () => {
  it('the road’s PvP steps are played like any other, and the report counts them (fights, deaths, honorable kills)', () => {
    // A level-20 orc in Westfall (the Alliance's: frequent PvP steps), in a doll of blues.
    const save = { ...zoneOnly(defaultSave(CONTENT)), race: 'orc', cls: 'Guerrier', level: 20, zone: 'zone:40', equipment: dollOf(CONTENT, 'Guerrier', 20, 'blue'), autoEquip: false };
    const g = new Game({ content: CONTENT, seed: 4, save });
    const r = catchUp(g, 3 * H)!;
    expect(r.pvp.fights).toBe(statOf(g, 'pvpFights'));
    expect(r.pvp.fights).toBeGreaterThan(0);
    expect(r.pvp.deaths).toBe(statOf(g, 'pvpDeaths'));
    expect(r.pvp.hks).toBe(statOf(g, 'honorKills'));
    expect(r.pvp.deaths).toBeLessThanOrEqual(r.deaths);
    // Nobody hearths by themselves for them: the outings still end at the inn.
    expect(r.outings).toBeGreaterThan(0);
  });

  it('none in the hero’s own territory: the report counts zero', () => {
    const save = { ...zoneOnly(defaultSave(CONTENT)), race: 'orc', cls: 'Guerrier', level: 20, zone: 'zone:130', equipment: dollOf(CONTENT, 'Guerrier', 20, 'blue'), autoEquip: false };
    const g = new Game({ content: CONTENT, seed: 4, save });
    expect(catchUp(g, 2 * H)!.pvp).toEqual({ fights: 0, deaths: 0, hks: 0, honor: 0 });
  });
});

describe('the guild meanwhile', () => {
  it('each member but the companion gains half a level an hour, past the hero (the level cap only), and finds gear toward the curve', () => {
    const G = CONFIG.guild;
    const save = {
      ...defaultSave(CONTENT),
      level: 30,
      zone: 'zone:45',
      companion: 'Bouclidur',
      guild: {
        ...defaultSave(CONTENT).guild,
        founded: true,
        members: [
          member('Bouclidur', 'tank', 'Guerrier', { level: 20 }),
          member('Lumifoi', 'heal', 'Prêtre', { level: 20, gs: Math.round(fullGreenGs(20) * 0.7) }),
          member('Flèchevive', 'dps', 'Chasseur', { level: 28, xp: 0.5 }),
          member('Ombrelame', 'dps', 'Voleur', { level: 30, gs: Math.round(fullGreenGs(34) * 1.58) }),
        ],
      },
    };
    const g = new Game({ content: CONTENT, seed: 7, save });
    g.takeEvents();
    const by = (n: string) => g.members.find((m) => m.name === n)!;
    const gearBefore = new Map(g.members.map((m) => [m.name, JSON.stringify(m.gear)]));
    const behind = (n: string) => { const st = memberStanding(CONTENT, by(n)); return st.avg / st.target; };
    const [lumiBefore, ombreBefore] = [behind('Lumifoi'), behind('Ombrelame')];
    const levels = offlineMembers(g, 8);
    expect(G.offline.levelPerHour * 8).toBe(4);
    // The companion walked with the hero (their quests): nothing more.
    expect(by('Bouclidur')).toMatchObject({ level: 20 });
    expect(by('Lumifoi')).toMatchObject({ level: 24, xp: 0 });
    // Their gear: the hours' road finds took Lumifoi (behind the curve at their new level) up toward it, and their score follows.
    expect(JSON.stringify(by('Lumifoi').gear)).not.toBe(gearBefore.get('Lumifoi'));
    expect(behind('Lumifoi')).toBeGreaterThan(lumiBefore);
    expect(behind('Lumifoi')).toBeGreaterThan(0.8);
    expect(by('Lumifoi').gs).toBe(gearScoreOf(CONTENT, by('Lumifoi'), by('Lumifoi').gear!));
    // Past the hero's level (30: they climb on their own); Ombrelame was ahead of the curve and stays as they are.
    expect(by('Flèchevive')).toMatchObject({ level: 32, xp: 0.5 });
    expect(by('Ombrelame').level).toBe(34);
    expect(ombreBefore).toBeGreaterThan(1);
    expect(JSON.stringify(by('Ombrelame').gear)).toBe(gearBefore.get('Ombrelame'));
    expect(levels).toBe(4 + 4 + 4);
    // Quietly: no chat line.
    expect(g.takeEvents().filter((e) => e.type === 'chat')).toEqual([]);
  });

  it('recruits too, and the report counts the levels (their own climb while the catch-up plays them, and the absence’s share)', () => {
    const save = { ...HARD, guild: { ...HARD.guild, members: [member('Racinelle', 'heal', 'Druide', { level: 18 })] } };
    const g = new Game({ content: CONTENT, seed: 8, save });
    const r = catchUp(g, 4 * H)!;
    const to = g.members[0].level;
    // Two levels from the absence's share (CONFIG.guild.offline.levelPerHour), more from their own sessions.
    expect(to).toBeGreaterThan(20);
    expect(r.members).toContainEqual({ name: 'Racinelle', from: 18, to });
    expect(r.memberLevels).toBe(to - 18);
  });
});

describe('a complement got in absence', () => {
  it('shows in the highlights under the wish mark, like a set piece', () => {
    const save = { ...zoneOnly(defaultSave(CONTENT)), level: 60, zone: 'zone:139', role: 'dps' as Role };
    const g = new Game({ content: CONTENT, seed: offlineSeed(5), save });
    const id = gameWish(g).extras[0].item;
    g.dispatch({ type: 'wish', item: id });
    const run = beginCatchUp(g, 2 * H)!;
    playCatchUp(run, 60_000);
    g.player.bag.push(structuredClone(CONTENT.items[id]));
    gotItem(g, g.player.bag[g.player.bag.length - 1]);
    playCatchUp(run);
    const r = endCatchUp(run);
    const text = r.highlights.map((s) => s.map((x) => (typeof x === 'string' ? x : x.item.name)).join(''));
    expect(text.some((t) => t.includes('Ta liste de souhaits') && t.includes(CONTENT.items[id].name))).toBe(true);
  });
});

describe('a rival guild courting in the absence (#25)', () => {
  const H8 = 8 * 3_600_000;
  const mate = (name: string, loyalty: number): GuildMember => ({
    name, cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', level: 18, loyalty, gs: 150, xp: 0, traits: [],
    online: true, nextToggle: 1e12, dkp: 0, pace: 1,
  });
  const absent = (gold: number, loyalty: number) => {
    const g = new Game({ content: CONTENT, seed: 5, save: veteranSave(CONTENT) });
    Object.assign(g.player.guild, { founded: true, tier: 3, places: 6 });
    for (let i = 0; i < 4; i++) g.player.guild.members.push(mate(`M${i}`, loyalty + i));
    g.player.gold = gold;
    g.settings.invitePolicy = 'none';
    const report = catchUp(g, H8, { dungeonShare: 0 })!;
    return { g, report };
  };

  it('starts at most one courtship and reports every resolved one; the pilot talks with gold', () => {
    const { g, report } = absent(1_000_000, 20);
    expect(report.poached.length).toBeLessThanOrEqual(CONFIG.rivals.poach.awayMax);
    expect(report.poached.length + (g.player.guild.courtship ? 1 : 0)).toBeGreaterThanOrEqual(1);
    expect(report.poached.length).toBeGreaterThanOrEqual(1);
    for (const x of report.poached) expect(x.outcome).toBe('kept');
    expect(g.poachLeft).toBeNull();
  });

  it('caps the courtships while away and lifts the cap on return', () => {
    const g = new Game({ content: CONTENT, seed: 5, save: veteranSave(CONTENT) });
    const run = beginCatchUp(g, H8, { dungeonShare: 0 })!;
    expect(g.poachLeft).toBe(CONFIG.rivals.poach.awayMax);
    endCatchUp(run);
    expect(g.poachLeft).toBeNull();
  });

  it('with no gold a member under 30 leaves and is reported', () => {
    const { g, report } = absent(0, 10);
    const left = report.poached.filter((x) => x.outcome === 'left');
    expect(left.length).toBe(report.poached.length);
    expect(left.length).toBeGreaterThanOrEqual(1);
    for (const x of left) expect(g.member(x.name)).toBeUndefined();
  });
});

describe('guild crafters’ orders in an absence', () => {
  const POTION = 'recipe:2330';
  const ALCH = Array.from({ length: 600 }, (_, i) => playerName(CONTENT, i, 'alliance')).find((n) => personCrafts(n).includes('alchemy'))!;
  const ordered = (seed: number): Game => {
    const save = { ...HARD, guild: { ...HARD.guild, founded: true, members: [member(ALCH, 'tank', 'Guerrier', { level: 60 })] } };
    const g = new Game({ content: CONTENT, seed, save });
    for (const x of recipeById(CONTENT, POTION)!.reagents) {
      const it = instantiate(CONTENT, x.item)!;
      it.count = x.count;
      g.player.bag.push(it);
    }
    Object.assign(g.members[0], { online: true, nextToggle: 1e12 });
    expect(placeOrder(g, ALCH, POTION)).toBe(true);
    return g;
  };

  it('are cast and delivered in the catch-up, and listed in the report', () => {
    const g = ordered(31);
    const r = catchUp(g, 8 * H)!;
    expect(g.player.craftOrders[0].state).toBe('done');
    expect(r.orders).toEqual([{ member: ALCH, recipe: recipeById(CONTENT, POTION)!.name, state: 'done' }]);
  }, 60_000);

  it('end as the same seed played live for the same time ends', () => {
    const away = ordered(32);
    const live = ordered(32);
    for (let t = 0; t < 4 * H; t += 60_000) simulate(live, 60_000, OFFLINE_PILOT);
    catchUp(away, 4 * H);
    expect(away.player.craftOrders).toEqual(live.player.craftOrders);
    expect(away.members[0].crafts).toEqual(live.members[0].crafts);
  }, 60_000);

  it('a save taken mid-cast, reloaded, finishes the order', () => {
    const g = ordered(33);
    g.advance(1000);
    expect(g.player.craftOrders[0].state).toBe('cast');
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    const h = new Game({ content: CONTENT, seed: 33, save: s });
    expect(h.player.craftOrders).toHaveLength(1);
    for (let t = 0; t < 10_000; t += 500) h.advance(500);
    expect(h.player.craftOrders[0].state).toBe('ready');
  });
});

describe('the calendar nights missed in absence', () => {
  const MC = 'raid:409';
  const DAY = 86_400_000;
  const since = Date.UTC(2026, 10, 30, 12);
  const founded = (): Game => {
    const g = new Game({ content: CONTENT, seed: 5, save: HARD });
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    g.dispatch({ type: 'clock', now: since });
    g.takeEvents();
    return g;
  };
  const plan = (g: Game, at: number, repeat: boolean): void => {
    expect(g.dispatch({ type: 'planEvent', kind: 'raid', raidId: MC, at, tz: 0, repeat })).toBe(true);
  };

  it('a night inside the absence is reported once, and no raid is started', () => {
    const g = founded();
    plan(g, since + 3 * H, false);
    const locks = JSON.stringify(g.player.raidLocks);
    const r = catchUp(g, 6 * H, { since })!;
    expect(r.missed).toHaveLength(1);
    expect(r.missed[0]).toMatchObject({ raidId: MC, n: 1, repeat: false, name: CONTENT.raids.find((x) => x.id === MC)!.name });
    expect(g.run?.raid ?? null).toBeNull();
    expect(JSON.stringify(g.player.raidLocks)).toBe(locks);
    expect(g.missed).toEqual([]);
  });

  it('three weeks away over a weekly night: one entry of ×3, though only 8 h are played', () => {
    const g = founded();
    plan(g, since + 3 * H, true);
    const r = catchUp(g, 21 * DAY, { since })!;
    expect(r.played).toBeLessThanOrEqual(O.capMs);
    expect(r.missed).toHaveLength(1);
    expect(r.missed[0]).toMatchObject({ n: 3, repeat: true });
    expect(g.player.calendar.events.some((e) => !e.missed && e.at > since + 21 * DAY)).toBe(true);
  });

  it('a catch-up spanning a window grants nothing a catch-up without the event does not', () => {
    const run = (withEvent: boolean) => {
      const g = founded();
      if (withEvent) plan(g, since + 3 * H, false);
      const r = catchUp(g, 6 * H, { since })!;
      return { r, g };
    };
    const a = run(false);
    const b = run(true);
    expect(b.r.missed).toHaveLength(1);
    expect(b.r.xp).toBe(a.r.xp);
    expect(b.r.gold).toEqual(a.r.gold);
    expect(b.g.player.level).toBe(a.g.player.level);
    expect(b.g.player.gold).toBe(a.g.player.gold);
    expect(JSON.stringify(b.g.player.raidLocks)).toBe(JSON.stringify(a.g.player.raidLocks));
  }, 60_000);

  it('no event: nothing missed', () => {
    const g = founded();
    expect(catchUp(g, 2 * H, { since })!.missed).toEqual([]);
  });
});

describe('the honor week in absence', () => {
  const hero = () => ({ ...zoneOnly(defaultSave(CONTENT)), race: 'orc', cls: 'Guerrier', level: 20, zone: 'zone:40', equipment: dollOf(CONTENT, 'Guerrier', 20, 'blue'), autoEquip: false });
  it('a catch-up one week later settles first: the old week is in `last`, the absence’s honor in the new week, the report says both', () => {
    const g = new Game({ content: CONTENT, seed: 4, save: hero() });
    Object.assign(g.player.honor, { week: '2026-W10', kills: 20, points: 3000 });
    const r = catchUp(g, 3 * H, { weekId: '2026-W11' })!;
    expect(g.player.honor.week).toBe('2026-W11');
    expect(g.player.honor.last).toMatchObject({ week: '2026-W10', kills: 20, points: 3000 });
    expect(r.settled.length).toBeGreaterThan(0);
    expect(r.pvp.honor).toBe(g.player.honor.points);
    expect(g.player.honor.kills).toBe(r.pvp.hks);
  }, 60_000);
  it('with no week turned, or no id, nothing is settled', () => {
    const g = new Game({ content: CONTENT, seed: 4, save: hero() });
    Object.assign(g.player.honor, { week: '2026-W11', kills: 3, points: 100 });
    const r = catchUp(g, 3 * H, { weekId: '2026-W11' })!;
    expect(r.settled).toEqual([]);
    expect(g.player.honor.last).toBeNull();
    expect(g.player.honor.points - 100).toBe(r.pvp.honor);
    expect(catchUp(new Game({ content: CONTENT, seed: 4, save: hero() }), 3 * H)!.settled).toEqual([]);
  }, 60_000);
});

describe('a battleground night in absence', () => {
  const BG = 'bg:3';
  const since = Date.UTC(2026, 10, 30, 12);
  const mate = (i: number): GuildMember => ({
    name: `Mate${String(i).padStart(2, '0')}`, cls: 'Mage', race: 'humain', gender: 'm', role: i < 4 ? 'tank' : 'dps', level: 60, loyalty: 100,
    gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12,
  });
  const nightGame = (level = 60, seed = 5, at = since + H): Game => {
    const g = new Game({ content: CONTENT, seed, save: defaultSave(CONTENT) });
    g.player.level = 60;
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    for (let i = 0; i < 20; i++) g.player.guild.members.push(mate(i));
    g.dispatch({ type: 'clock', now: since });
    expect(g.dispatch({ type: 'planEvent', kind: 'bg', bg: BG, at, tz: 0, repeat: false })).toBe(true);
    g.player.level = level;
    g.takeEvents();
    return g;
  };

  it('plays the night inside the absence: matches, a report, never « missed »', () => {
    const g = nightGame();
    const r = catchUp(g, 4 * H, { since, dungeonShare: 0 })!;
    expect(r.nights).toHaveLength(1);
    const n = r.nights[0]!;
    expect(n).toMatchObject({ kind: 'bg', bg: BG, at: since + H });
    expect(n.result.matches).toBeGreaterThanOrEqual(2);
    expect(n.result.away).toBe(true);
    expect(n.result.honor).toBeGreaterThan(0);
    expect(r.missed).toEqual([]);
    expect(g.player.calendar.events[0]!.done).toBe(true);
    expect(g.away).toBe(false);
  });

  it('a hero under the battleground\'s level misses it', () => {
    const g = nightGame(1, 5, since + 10 * 60_000);
    const r = catchUp(g, 4 * H, { since, dungeonShare: 0 })!;
    expect(r.nights).toEqual([]);
    expect(r.missed).toHaveLength(1);
    expect(r.missed[0]).toMatchObject({ kind: 'bg', bg: BG });
  });

  it('no dungeon is played inside the window, and its time is out of the share', () => {
    const g = nightGame();
    const run = beginCatchUp(g, 4 * H, { since, dungeonShare: 0.25 })!;
    let inWindow = 0;
    while (!playCatchUp(run, 60_000)) {
      const t = g.clock - since;
      if (g.mode === 'dungeon' && t > H + 60_000 && t < H + CONFIG.calendar.windowMs) inWindow++;
    }
    endCatchUp(run);
    expect(inWindow).toBe(0);
    expect(run.nightMs).toBeGreaterThan(H);
  });

  it('a match outlasting the end is forfeited past the overrun, so the catch-up ends', () => {
    // (Seed 1 since 2026-12-18, issue #497: the camps are the clusters of whole-yard points, the hour of zone play before the night drew other fights, and seed 5's match was won inside the ten minutes; the other eight seeds tried (1 to 9) outlast the end, as the test needs.)
    // (Seed 2 since #579: the casts' pushback moved the fights and seeds 1 and 8 no longer outlast it; 2 to 7, 9 and 10 do.)
    const g = nightGame(60, 2);
    // The night opens an hour in: the absence ends ten minutes into its first match; the overrun is cut to a minute so the
    // match is still going when it is out.
    const was = O.dungeons.overrunMs;
    (O.dungeons as { overrunMs: number }).overrunMs = 60_000;
    const run = beginCatchUp(g, H + 10 * 60_000, { since, dungeonShare: 0 })!;
    try {
      playCatchUp(run);
    } finally {
      (O.dungeons as { overrunMs: number }).overrunMs = was;
    }
    expect(g.journal.some((j) => j.cmd.type === 'bgForfeit')).toBe(true);
    expect(g.mode).toBe('zone');
    expect(g.match).toBeNull();
    // A match did start in the window, and the forfeit past the overrun lost it.
    const r = g.player.calendar.events[0]!.result!;
    expect(r.matches).toBe(1);
    expect(r.wins).toBe(0);
    endCatchUp(run);
  });

  it('bgForfeit loses the match with no deserter and no renown cost', () => {
    const g = nightGame();
    g.dispatch({ type: 'clock', now: since + H });
    for (let t = 0; t < 40 * 60_000 && g.mode !== 'bg'; t += 1000) g.advance(1000);
    expect(g.mode).toBe('bg');
    expect(g.dispatch({ type: 'bgForfeit' })).toBe(true);
    expect(g.mode).toBe('zone');
    expect(g.player.bg.deserterMs).toBe(0);
    const r = g.player.calendar.events[0]!.result!;
    expect(r.matches).toBe(1);
    expect(r.wins).toBe(0);
    expect(r.renown).toBe(0);
  });

  describe('the nights after the cap', () => {
    const day = 24 * H;
    const plan = (g: Game, at: number): void => {
      expect(g.dispatch({ type: 'planEvent', kind: 'bg', bg: BG, at, tz: 0, repeat: false })).toBe(true);
    };

    it('a 30 h absence plays the night at hour 20, the played time staying the cap', () => {
      const g = nightGame(60, 5, since + 20 * H);
      const r = catchUp(g, 30 * H, { since, dungeonShare: 0, capMs: 2 * H })!;
      expect(r.capped).toBe(true);
      expect(r.played).toBe(2 * H);
      expect(r.nights).toHaveLength(1);
      expect(r.nights[0]!.result.matches).toBeGreaterThanOrEqual(1);
      expect(r.nights[0]!.result.away).toBe(true);
      expect(r.missed).toEqual([]);
      expect(g.away).toBe(false);
    }, 120_000);

    it('four nights past the cap: three are played, the fourth is missed', () => {
      const g = nightGame(60, 5, since + 2 * H);
      for (let k = 1; k < 4; k++) plan(g, since + 2 * H + k * day);
      const run = beginCatchUp(g, 3 * day + 6 * H, { since, dungeonShare: 0, capMs: H })!;
      const seen: string[] = [];
      while (!playCatchUp(run, 60_000)) if (run.nightNow) seen.push(`${run.nightNow.i}/${run.nightNow.n}`);
      expect(run.phase).toBe('nights');
      expect(run.nightNow).toBeNull();
      expect(new Set(seen)).toEqual(new Set(['1/3', '2/3', '3/3']));
      const r = endCatchUp(run);
      expect(r.nights).toHaveLength(CONFIG.calendar.awayNights);
      expect(r.missed).toHaveLength(1);
      expect(r.missed[0]).toMatchObject({ kind: 'bg', at: since + 2 * H + 3 * day });
    }, 240_000);

    it('an absence ending inside a window leaves the event done, not stopped, the window still open', () => {
      const g = nightGame(60, 5, since + 4 * H);
      const r = catchUp(g, 5 * H, { since, dungeonShare: 0, capMs: H })!;
      const ev = g.player.calendar.events[0]!;
      expect(r.nights).toHaveLength(1);
      expect(ev.done).toBe(true);
      expect(ev.missed).toBeFalsy();
      expect(ev.result?.stopped).toBeFalsy();
      expect(g.clock).toBe(since + 5 * H);
      expect(g.mode).toBe('zone');
    }, 120_000);

    it('without the absence\'s start there is no nights phase', () => {
      const g = nightGame(60, 5, since + 20 * H);
      const run = beginCatchUp(g, 30 * H, { dungeonShare: 0, capMs: H })!;
      playCatchUp(run);
      expect(run.phase).toBe('road');
      endCatchUp(run);
    }, 120_000);
  });
});

describe('a raid night in absence', () => {
  const RAID = 'raid:409';
  const since = Date.UTC(2026, 10, 30, 12);
  const mate = (i: number): GuildMember => ({
    name: `Raider${String(i).padStart(2, '0')}`, cls: i < 6 ? 'Guerrier' : i < 16 ? 'Prêtre' : i % 2 ? 'Mage' : 'Voleur', race: 'humain', gender: 'm',
    role: i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps', level: 60, loyalty: 60, gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
  });
  const raidGame = (n = 40, at = since + H, seed = 3): Game => {
    const g = new Game({ content: CONTENT, seed, save: { ...defaultSave(CONTENT), level: 60 } });
    g.player.role = 'dps';
    g.refreshHero();
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    for (let i = 0; i < n; i++) g.player.guild.members.push({ ...mate(i), gs: raidRec() });
    g.settings.invitePolicy = 'none';
    openDoors(g);
    g.dispatch({ type: 'clock', now: since });
    g.player.calendar.events.push({ id: 1, kind: 'raid', raidId: RAID, at, tz: 0, weekId: '2026-W49' });
    g.player.calendar.nextId = 2;
    g.takeEvents();
    return g;
  };
  const sent = (g: Game, type: string): number => g.journal.filter((j) => j.cmd.type === type).length;

  it('plays the raid inside the absence, with a report, not counted as a dungeon', () => {
    const g = raidGame();
    const run = beginCatchUp(g, 2 * H, { since, dungeonShare: 0 })!;
    playCatchUp(run);
    expect(run.dungeons.runs).toBe(0);
    expect(run.nightMs).toBeGreaterThan(0);
    const r = endCatchUp(run);
    expect(sent(g, 'raidNight')).toBeGreaterThanOrEqual(1);
    expect(r.nights).toHaveLength(1);
    expect(r.nights[0]!.kind).toBe('raid');
    expect(r.nights[0]!.result.raid).toBeDefined();
    expect(r.nights[0]!.result.away).toBe(true);
    expect(r.dungeons.runs).toBe(0);
    expect(g.player.calendar.events[0]!.done).toBe(true);
    expect(g.mode).toBe('zone');
  }, 120_000);

  it('an absence ending soon after the hour leaves the raid, back in the zone', () => {
    const g = raidGame();
    const was = O.dungeons.overrunMs;
    (O.dungeons as { overrunMs: number }).overrunMs = 60_000;
    const run = beginCatchUp(g, H + 5 * 60_000, { since, dungeonShare: 0 })!;
    try {
      expect(playCatchUp(run)).toBe(true);
    } finally {
      (O.dungeons as { overrunMs: number }).overrunMs = was;
    }
    const r = endCatchUp(run);
    expect(sent(g, 'raidLeaveAway')).toBe(1);
    expect(r.nights[0]!.result.raid!.why).toBe('absence');
    expect(g.mode).toBe('zone');
    expect(g.run).toBeNull();
  }, 120_000);

  it('a night past the cap is played in the nights phase', () => {
    const g = raidGame(40, since + 20 * H);
    const run = beginCatchUp(g, 30 * H, { since, dungeonShare: 0, capMs: 2 * H })!;
    const was = O.dungeons.overrunMs;
    (O.dungeons as { overrunMs: number }).overrunMs = 60_000;
    try {
      expect(playCatchUp(run)).toBe(true);
    } finally {
      (O.dungeons as { overrunMs: number }).overrunMs = was;
    }
    const r = endCatchUp(run);
    expect(r.nights).toHaveLength(1);
    expect(r.nights[0]!.result.raid).toBeDefined();
    expect(g.run).toBeNull();
  }, 240_000);

  it('a guild too small misses the night with its reason, a few commands at most', () => {
    const g = raidGame(5);
    const r = catchUp(g, 4 * H, { since, dungeonShare: 0 })!;
    expect(r.nights).toEqual([]);
    expect(r.missed).toHaveLength(1);
    expect(r.missed[0]!.block).toBe('roster');
    expect(sent(g, 'raidNight')).toBeLessThan(10);
  }, 120_000);

  it('seed + save + journal replay the night', () => {
    const save = JSON.parse(JSON.stringify(toSave(raidGame(40, since + 10 * 60_000).player))) as ReturnType<typeof defaultSave>;
    const mk = (): Game => {
      const x = new Game({ content: CONTENT, seed: 3, save });
      x.settings.invitePolicy = 'none';
      return x;
    };
    const g = mk();
    g.dispatch({ type: 'clock', now: since });
    catchUp(g, H, { since, dungeonShare: 0 });
    expect(sent(g, 'raidNight')).toBeGreaterThanOrEqual(1);
    // A replay does not set `away` (the catch-up does, unjournaled): the same loop with it on until the guild's last command.
    const back = mk();
    back.away = true;
    let j = 0;
    for (let t = 0; t < g.tick; t++) {
      while (j < g.journal.length && g.journal[j]!.tick === back.tick) {
        const c = g.journal[j++]!.cmd;
        if (c.type === 'guildAway') back.away = false;
        back.dispatch(c);
      }
      back.step(CONFIG.tickMs);
    }
    back.away = false;
    while (j < g.journal.length) back.dispatch(g.journal[j++]!.cmd);
    expect(fingerprint(back)).toBe(fingerprint(g));
  }, 240_000);
});

describe('the towns in the catch-up (issue #502)', () => {
  it('ends the first trip night at the same town as the live game on the same seed', () => {
    const save = trainerSave();
    const nights = (g: Game, run: ((ms: number) => void)): string[] => {
      const seen: string[] = [];
      let last = '';
      for (let i = 0; i < 90; i++) {
        run(60_000);
        const z = g.zone;
        const key = z.phase === 'inn' && z.town ? `${z.town}:${z.trainMs}` : '';
        if (key && key !== last) seen.push(key);
        last = key;
      }
      return seen;
    };
    // (Seed 13: with the retreat (#573) seed 11's two games leave on the trip from different places, so its length differs.)
    const live = new Game({ seed: 13, content: CONTENT, save });
    const liveNights = nights(live, (ms) => simulate(live, ms, OFFLINE_PILOT));
    const away = new Game({ seed: 13, content: CONTENT, save });
    const caught = beginCatchUp(away, 90 * 60_000, { minMs: 0 })!;
    expect(caught).not.toBeNull();
    const awayNights = nights(away, (ms) => void playCatchUp(caught, ms));
    expect(liveNights.length).toBeGreaterThan(0);
    expect(liveNights.some((n) => !n.endsWith(':0'))).toBe(true);
    // (The first trip's night of each: the same town, the same trip. The nights around it are not compared: the absence queues for its share of dungeons from the first tick,
    // so the two games' outings end at different times, and since #499 what the walk meets parts them further: the away hero's first night is the trip, the live one's second.)
    const trip = (ns: string[]): string | undefined => ns.find((n) => !n.endsWith(':0'));
    expect(trip(awayNights)).toBeDefined();
    expect(trip(awayNights)).toBe(trip(liveNights));
  });
});
