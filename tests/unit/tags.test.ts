import { describe, expect, it } from 'vitest';
import { CONFIG, type TagRule } from '../../src/sim/config.ts';
import { hashTags, masteryOf } from '../../src/sim/mastery.ts';
import { newMember } from '../../src/sim/members.ts';
import { playerName } from '../../src/sim/names.ts';
import { Rng } from '../../src/sim/rng.ts';
import { TRAITS, type Role, type Trait } from '../../src/sim/types.ts';
import { CONTENT, game } from './helpers/content.ts';
import before from './fixtures/strangers-before-tags.json';
import runBefore from './fixtures/run-before-tag-rules.json';
import { strippedRun } from './helpers/tagsrun.ts';

/*
 * The tags of the hash (sim/mastery.ts hashTags): the 17 new tags a name carries, given by the name alone, like the rival guilds.
 * The 9 old ones are still rolled on a stream in members.ts newMember, in the same order as before: a seed's strangers keep their
 * names, classes, roles and old traits (the fixture was recorded before the hash tags existed).
 */

const T = CONFIG.tags;
const rules: Readonly<Record<Trait, TagRule>> = T.rules;
const NAMES = Array.from({ length: 4000 }, (_, i) => playerName(CONTENT, i, 'horde'));
const OLD: readonly Trait[] = ['leeroy', 'afk', 'ninja', 'quitter', 'gear', 'pro', 'generous', 'steady', 'carry'];
const lineOf = (t: Trait): string | undefined => Object.entries(T.lines).find(([, tags]) => tags.includes(t))?.[0];

describe('the tags of the hash', () => {
  it('gives each tag to about its share of the people whose line is free', () => {
    const got = new Map<Trait, number>();
    for (const n of NAMES) for (const t of hashTags(n, [])) got.set(t, (got.get(t) ?? 0) + 1);
    for (const t of TRAITS) {
      const share = rules[t].share;
      if (share === undefined) {
        expect(got.get(t) ?? 0, t).toBe(0);
        continue;
      }
      expect((got.get(t) ?? 0) / NAMES.length, t).toBeGreaterThan(share - 0.015);
      expect((got.get(t) ?? 0) / NAMES.length, t).toBeLessThan(share + 0.015);
    }
  });

  it('never gives two tags of a line, nor more than the cap, and the same tags to the same name', () => {
    for (const n of NAMES) {
      const tags = hashTags(n, []);
      expect(tags).toEqual(hashTags(n, []));
      expect(tags.length).toBeLessThanOrEqual(T.max);
      const lines = tags.map(lineOf);
      expect(new Set(lines).size, n).toBe(lines.length);
    }
  });

  it('skips a line the person already has an old tag of, and counts the old ones in the cap', () => {
    for (const n of NAMES.slice(0, 1000)) {
      for (const t of hashTags(n, ['pro'])) expect(lineOf(t), `${n} pro`).not.toBe('level');
      for (const t of hashTags(n, ['steady'])) expect(lineOf(t), `${n} steady`).not.toBe('connection');
      for (const t of hashTags(n, ['generous'])) expect(lineOf(t), `${n} generous`).not.toBe('loot');
      expect(hashTags(n, ['leeroy', 'ninja', 'quitter']).length).toBe(0);
      expect(hashTags(n, ['leeroy', 'ninja']).length).toBeLessThanOrEqual(1);
    }
  });

  it('a carry has none', () => {
    for (const n of NAMES.slice(0, 500)) expect(hashTags(n, ['carry'])).toEqual([]);
  });

  it('most people carry none or one', () => {
    const counts = [0, 0, 0, 0];
    for (const n of NAMES) counts[hashTags(n, []).length]++;
    expect((counts[0] + counts[1]) / NAMES.length).toBeGreaterThan(0.5);
    expect(counts[3] / NAMES.length).toBeLessThan(0.08);
  });
});

describe('a stranger with the tags', () => {
  const roles: Role[] = ['tank', 'heal', 'dps', 'dps', 'dps'];

  it('keeps the name, the class, the role and the old traits a seed gave before the tags existed', () => {
    for (const [seed, recorded] of Object.entries(before.seeds)) {
      const g = game(Number(seed));
      for (let i = 0; i < recorded.length; i++) {
        const m = newMember(g, g.rng.queue, roles[i % roles.length], false, i % 7 === 0);
        const r = recorded[i];
        expect({ name: m.name, cls: m.cls, role: m.role, traits: m.traits.filter((t) => OLD.includes(t)), level: m.level ?? null }, `seed ${seed} #${i}`).toEqual(r);
      }
    }
  });

  it('carries their mastery, from the name and every tag; a replacement stays without any', () => {
    const g = game(3);
    for (let i = 0; i < 100; i++) {
      const m = newMember(g, g.rng.queue, roles[i % roles.length]);
      expect(m.mastery).toBe(masteryOf(m.name, m.traits));
      for (const t of m.traits.filter((x) => !OLD.includes(x))) expect(hashTags(m.name, m.traits.filter((x) => OLD.includes(x)))).toContain(t);
    }
    const clean = newMember(g, new Rng(4), 'dps', true);
    expect(clean.traits).toEqual([]);
  });

  it('draws on no stream for the hash: two games give the same tags from the same names', () => {
    const a = game(11);
    const b = game(11);
    const ta = Array.from({ length: 30 }, (_, i) => newMember(a, a.rng.queue, roles[i % 5]).traits);
    const tb = Array.from({ length: 30 }, (_, i) => newMember(b, b.rng.queue, roles[i % 5]).traits);
    expect(ta).toEqual(tb);
    for (const k of Object.keys(a.rng) as Array<keyof typeof a.rng>) expect(a.rng[k].state, k).toBe(b.rng[k].state);
  });
});

describe('a run without the new tags draws as before', () => {
  // Re-recorded on 2026-12-22 (issue #569: Dual Wield is learned at 20, so the Deadmines' hunters and warriors wear no second blade below it): seeds 3, 2q and 4q's prints, streams and mates; the summary and the two wipes are the same.
  // Re-recorded on 2026-12-06 (the quest log, issue #24: Player.questChoice joined the save, so the four prints move; the summary, wipes, stream and mates are the same).
  // Re-recorded on 2026-12-04 (issue #224: the death recap joined the Game and the run's wipe beat is the release's mourn): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-12-03 (issue #16: the partners eat from a stock of their own, and a crit table in place of the curve): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-12-02 (the re-import of the world, issue #37's real patrols and the others: the Deadmines' route has 44 packs, not 47, the three walkers being patrols no step pulls, so the run's fights, its stream, who is replaced and the print move in the four runs; the summary and the two wipes are the same. Seed 4q's run moved once more when the patrols got their real paths (the Deadmines' 25 patrols have `near` entries, a run can plan one at a fight near it); the other three are as before).
  // Re-recorded again on 2026-12-01 (issue #5, the racials played: every hero and mate carries its race's racials, Human Spirit's +5 % spirit, the weapon skills, Endurance's life…, so the fights' numbers move): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-12-01 (issue #5, the racials: the invented rest trait is gone, so the default hero's rests last as a race without it): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-30 (issue #37, real patrols: the invented patrol is gone and a slot is placed only on a fight that has a kind to play, so a run's incident draws move): seeds 1 and 4q's prints (seed 1's again after the review: a slot that plays nothing leaves the run's incidents), and 4q's stream and who is replaced; the summary and the two wipes are the same in the four runs.
  // Re-recorded on 2026-11-29 (issue #67: every spell's cooldown carries from one fight to the next): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-25 (work/raid-gear: a tank warrior or paladin keeps its shield and takes no two-hander, so a stranger tank's gear, who dies and who replaces them move): seeds 3, 2q and 4q's prints, streams and mates; the summary and the two wipes are the same in the four runs.
  // Re-recorded on 2026-11-25 (resistances played as Classic's: a creature's level bonus and CMaNGOS's partial table cut the spells, the raid's seats wear their resistance pieces): seeds 1, 3 and 2q's prints only; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-11-24 (work/loose-adds: the tanks pull with the first blow's threat, a ten-player dungeon seats three tanks): seeds 1 and 2q's prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-12-25 (#164: the world gains the Priest's, Paladin's and Shaman's rez lines, out of combat only): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-24 (work/threat-mind: a damage dealer waits for the tank and keeps under a share of its threat, threat.ts mindHold): the dungeon's fights last differently, so the four prints move; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-11-24 (the bosses' linked adds): the Deadmines' Mr. Smite, Captain Greenskin and Edwin VanCleef fight beside the monsters CMaNGOS links to them (and their steps' packs are gone), so the fights, the run stream, who is replaced and the print move; the summary and the two wipes are the same in the four runs.
  // Re-recorded on 2026-11-24 with the two together (feat/boss-walls: the threat rule and the linked adds on one branch): the prints, streams and who is replaced move; the summary and the two wipes are the same in the four runs.
  // Re-recorded on 2026-11-22 (issue #185: the estimate prices a caster that stands back as the engine plays it, no 0.85 cut on its spells): seed 1's print, and seed 4q's stream and who is replaced (a dungeon's pulls follow the estimate); the summary and the wipes are the same in the four runs.
  // Re-recorded on 2026-12-19 (step 5 of #481: the route replaces the rolled track, so the road's steps and draws move; the print only: the summary, wipes, stream and mates are as recorded).
  // Re-recorded on 2026-12-19 (step 9 of #481): the fingerprint loses `outingSteps`, so the four prints move; the summary, wipes, stream and mates are as recorded.
  // Re-recorded on 2026-12-19 (#481, plan choice 2: « Sacs pleins » is on by default, and the fingerprint reads it): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-16 (issue #61): each stranger takes their posture with a real cast as they arrive, so the arrival lasts their cast times (the fingerprint's game time `t`, and with it the meters' active time, move); the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-11-13 (issue #31): the world's other players take rares down (`rareDown`, rares.ts stepOthers), so the run's setup fights different monsters; the print only, the summary, wipes, stream and mates unchanged.
  // Re-recorded again on 2026-11-13 (issues #44 and #29): a dungeon node is cleared pull after pull and the group takes breaks between pulls, so the run, its stream, its group and its print all move.
  // Re-recorded on 2026-11-13 (issues #8 and #4): teammates no longer Need what is no upgrade for them and the hero is no longer charged for a slot-filling Need, so other people win the rolls and the run stream, its print and who is replaced move; the summary and the two wipes are the same.
  // Re-recorded on 2026-11-14 (issue #145): the vote on a ninja is counted member by member on the run's stream (group-kick.ts castVotes), so the stream, the print and who is replaced move; the summary and the two wipes are the same in the four runs.
  // Re-recorded on 2026-11-13 (issue #1): the strangers hold the talents of their build and nobody has the flat share, so the fights last differently; the summary and the two wipes are the same in the four runs, the stream and the group too in the two without a quitter (the print only), and in the two with one other people are replaced.
  // Re-recorded on 2026-11-14 (issue #134): the creatures' own immunity masks (Creature::IsImmuneToSpell) refuse what the party casts at the Deadmines' monsters that hold one, so seeds 3 and 2q's prints move (the summary, wipes, stream and mates are the same; taking the masks off brings the old print back, and #139's rule of not casting into an immunity moves them again).
  // Re-recorded on 2026-11-15 (issue #77): the fingerprint drops its `friends` key (no friends list any more), so the four prints move; the summary, wipes, streams and mates are the same.
  // And again on 2026-11-15 (issues #75/#76): `settings.hideOffline` joined the save and the fingerprint reads the settings, so the four prints move; the summary, wipes, streams and mates are the same.
  // And again on 2026-11-15 (issues #14, #111, #156: the raid walls): the forms play their passive spells, a creature's melee counts its attack power once, cones and areas reach as the server says and a capped area draws its targets on the fight's stream, so the fights, the run stream, the print and who is replaced move; the summary and the two wipes are the same in the four runs.
  // Re-recorded on 2026-11-15 on top of the raid walls (issues #125, #132, #72): the talents' class spells come into the fights (a paladin's Blessing of Protection, the new buffs), the starting shirt leaves the chest for its own slot and the regenerated world's items move, so the four prints move; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-11-16 (the hunter's estimate, work/hp-estimate): Arcane Shot is resisted, not cut by armor, Hunter's Mark, Rapid Fire and the Aspect count and the lines of one cooldown category take turns, so a dungeon's pulls follow the hunter's new ttk: seed 1's print only; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-11-16 (issues #53, #54, #55: the demons' and the beasts' lines): seed 1's print only; the summary, wipes, stream and mates are the same (taking the dagger rule off the world leaves the same print: it is the pets').
  // Re-recorded once more on 2026-11-16 on the hunter-and-pets branch with every lane together on v150 (the strangers' join casts, the beasts' and demons' lines, the hunter's estimate with the pet's share and Mend Pet): the four prints; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-11-16 (issue #27's contract): the save's supplies gain the mana potion's key and `autoBag`, so the four prints move; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-16 (issue #27's sim lane: the mana potion is a supply of every hero with a mana pool, the merchant sells only the Lesser potions, quests pay the dump's money only (#43), `mealK` 1 (#66), the meals are measured against the player frame's life and mana (#136)): the four prints move; the summary, wipes, streams and mates are the same.
  // Re-recorded on 2026-11-16 on top of v152 (the economy feature caught up with the hunter's pets): the four prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-22 (issue #226, the dungeons' real maps): the Deadmines' route is the walk over the real floors, so the print moves; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded again on 2026-11-22 (issue #226, the route's placement): the walk follows the spawns by short hops and the packs stand on their own monsters, so the Deadmines' route and the print move; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-11-23 (issue #231, the dungeons' authored routes): the Deadmines' route is the owner's, 50 packs pulled whole and 8 bosses, so the fights, the run stream, who is replaced and the print all move; the summary and the two wipes are the same in the four runs.
  // Re-recorded on 2026-12-01 when the world-import batch caught up with main (issues #10, #37, #139, #19): the two prints only; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-30 (issue #52: the break's healers cast real heals and the breaks change length): the four prints only; the summary, wipes, stream and mates are the same in the four runs.
  // Re-recorded on 2026-12-08 (issue #225, the hunter's pet): the save gains `hunterPet`, which the fingerprint reads, so seed 1's print moves; the summary, wipes, stream and mates are the same.
  // Re-recorded on 2026-11-24 (issue #231, the routes' packs at their entry radius): the authored routes build their steps with the entry's own radius (Blackrock Depths 20, Scholomance and Stratholme 18, the raids 20 to 40), then trimmed where simulated groups gave up, and a pack of the route is pulled whole, so the Deadmines run's fights, stream, who is replaced and print move; the summary and the two wipes are the same in the four runs.
  // The fixture was recorded BEFORE the tags acted in runs (a seed's Deadmines run, two wipes, with the old tags only), then its
  // hash re-recorded on the regenerated world (the bosses' casts and the save's new fields move the fingerprint; again on 2026-11-07 when the ranged creatures, their EventAI casts and the flee came in, and once more when the estimate priced them: the dungeon pulls follow it; and on 2026-11-07 when every creature cast what its EventAI says: the Deadmines packs’ casts move the print, not the streams or the wipes; and on 2026-11-07 when the casters stopped white-swinging and shot their wands between casts: the print of seeds 3 and 4q moved, not their streams or wipes; and on 2026-11-07 when the estimate priced the dots' lag and the held spells' first cast (seed 3: the dungeon pulls follow it) and the creatures' spells went back to Classic's own damage, `spellK` 1 (seeds 2q and 4q), the streams and the wipes unchanged again; and on 2026-11-07 when Drain Life became a heal for oneself, played under half life, and the estimate counted the time the held lines take from the filler (seed 3: the print only); and on 2026-11-08 when Polymorph joined the mage's default bar (phase 5d; verified by taking it off the bar again: the old print came back; seed 4q: the print only); and on 2026-11-09 when the road's resource nodes came to the zone's real share: the first track's draws move the zone stream, so the print only); and on 2026-11-09 when `settings.awayDungeons` joined the save (R4: the print only); and on 2026-11-11 when the world’s quests came with their goals, sides and chains (v120: the zones’ quest lists changed; seed 3 only, the print only); and on 2026-11-11 when the quests played from the dump’s goals (v121: the player’s new `questsLater` and `questGot` are in the print; the streams and wipes unchanged); and on 2026-11-11 when the dungeon’s XP became Classic’s (each creature’s own, split by the group’s rate: the print only, the streams, wipes and mates unchanged); and on 2026-11-11 when it paid only the creatures the group fought, not the node’s whole spawn (v121: the print only, the summary, wipes, streams and mates unchanged): the streams
  // and the mates were the same as in the first recording, which is the point.
  for (const [key, rec] of Object.entries(runBefore)) {
    it(`seed ${key}: the same fingerprint, stream and group`, () => {
      const { r, print } = strippedRun(Number.parseInt(key, 10), key.endsWith('q'));
      expect({ summary: r.summary, wipes: r.wipes, rng: r.rng.state, mates: r.mates.map((m) => `${m.name}${m.gone ? '-' : ''}`) }).toEqual({ summary: rec.summary, wipes: rec.wipes, rng: rec.rng, mates: rec.mates });
      expect(print).toBe(rec.print);
    });
  }
});

describe('the tags’ lines (base.json tagLines)', () => {
  const fr = (n: number): string => String(Math.abs(n)).replace('.', ',');
  const sign = (n: number): string => `${n < 0 ? '−' : '+'}${fr(n)}`;
  // [tag, rule key, how the line writes the rule's value]
  const QUOTED: ReadonlyArray<[Trait, keyof TagRule, (v: number) => string]> = [
    ['pro', 'mastery', (v) => `${sign(v)} de maîtrise JcE`],
    ['noob', 'mastery', (v) => `${sign(v)} de maîtrise JcE`],
    ['boosted', 'mastery', (v) => `${sign(v)} de maîtrise JcE`],
    ['reroll', 'mastery', (v) => `(${sign(v)} de maîtrise JcE)`],
    ['tunnel', 'play', (v) => `${sign(v)} de jeu`],
    ['careful', 'play', (v) => `${sign(v)} de jeu`],
    ['careful', 'avoid', (v) => `(${sign(v)})`],
    ['caller', 'groupAvoid', (v) => `(${sign(v)})`],
    ['mentor', 'groupGrowth', (v) => `×${fr(v)}`],
    ['hopper', 'leaveBelow', (v) => `sous ${v} de loyauté`],
  ];
  it('has one line per tag and quotes the config’s numbers', () => {
    for (const t of TRAITS) expect(CONTENT.tagLines[t], t).toBeTruthy();
    for (const [t, key, fmt] of QUOTED) {
      const v = rules[t][key];
      expect(typeof v, `${t}.${key}`).toBe('number');
      expect(CONTENT.tagLines[t], t).toContain(fmt(v as number));
    }
  });
});
