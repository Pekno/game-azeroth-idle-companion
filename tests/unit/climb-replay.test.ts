import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { rareUp, zoneRares } from '../../src/sim/rares.ts';
import { CONTENT, game, saveWith } from './helpers/content.ts';


/*
 * A recorded session, pinned: a hero three levels over Durotar's band with auto-travel on plays 6 game hours of the autopilot,
 * crosses a zone change and sees a down rare come back. The hash was recorded on the code BEFORE the climb's speed-up (the
 * rares' return stored as a game time, the travel question remembered): no step of that work may re-record it, a difference is a
 * bug of the optimisation, never a balance move.
 */

// Three levels over the band since #481 caught up with the towns of #502 (at the band's top the hero still has kills that pay in Durotar and stays there to level 13, past any
// horizon a test can play; over the band nothing pays him there and he leaves within five hours). 6 game hours since #481 (on the route the hero, who has no quest in Durotar and grinds there, leaves it in his fifth hour with « Sacs pleins » on by default; by the eighth someone else has killed the rare again). Seed 1, 5 game hours since #470 (the inn-to-master walk lengthens a zone change: the hero no longer left Durotar within two hours); seed 1 since the real walks (#285, the flat walk gone): at seed 7 the hero killed the rare again before it left the zone, so it was down again at the end.
// Seed 6 since #514 (1 before): this Alliance healer in the Horde's Durotar leaves it in 2 seeds of 8, before and after the path skirts every camp, and seed 1 is no longer one of them.
// Seed 8 since #545 (6 before): the real chests move the walk, and of seeds 1 to 10 only 8 still leaves Durotar within the 6 hours.
// Seed 2 since #569 (8 before): a partner's or a stranger's off hand waits for Dual Wield, and seed 8 no longer leaves Durotar within the 6 hours.
// Still seed 2 with #579's casts' pushback on top of it (which alone had moved the seed to 1): seed 8 does not leave under the two rules either.
const SEED = 2;
const START = 'zone:14';
const HOURS = 6;
const RARE_LEFT_MS = 5 * 60_000;
const hash = (g: ReturnType<typeof game>): string => createHash('sha1').update(fingerprint(g)).digest('hex');

const zone = CONTENT.zones.find((z) => z.id === START)!;
const rare = zoneRares(zone)[0];
const save = (): ReturnType<typeof saveWith> =>
  saveWith({ role: 'heal', zone: START, level: zone.maxLevel + 3, xp: 0, settings: { ...saveWith().settings, autoTravel: true }, rareDown: { [rare.id]: RARE_LEFT_MS } });

describe('a replayed climb session', () => {
  const g = game(SEED, save());
  const startZone = g.player.zone;
  const downAtStart = !rareUp(g.player, rare);
  simulate(g, HOURS * 3_600_000, {});

  it('starts with the rare down, leaves the zone and sees the rare come back', () => {
    expect(downAtStart).toBe(true);
    expect(g.player.zone).not.toBe(startZone);
    expect(rareUp(g.player, rare)).toBe(true);
  });

  it('ends on the pinned fingerprint', () => {
    // Re-recorded on 2026-12-28 on the walk (a monster walks to a victim at range at its own run in place of the flat 2 s; the old record returns with the 2 s back in `walkInMs`), the old record being: 300d35863174c8ce2b3790d45d429a26d4dd9f20.
    // Re-recorded on 2026-12-21 on the zones' real chests in place of the rolled one (issue #545), seed 8 instead of 6, the old record being: 21c19ecf0e602acba7c81e34a861e6afb4ce344c.
    // Re-recorded on 2026-12-21 on the path that skirts every camp that attacks on sight (issue #514), the ground across a border cached by the ends' zones (#541) and the spells bought before the potions (#522), seed 6 instead of 1, the old record being: d42356ae3ccf15591b35e3cbdae175fc7173f3c3.
    // Re-recorded on 2026-12-21 on the trip to the trainer (issue #522: only when the gold covers every rank waiting, or a rank of a line on the bar), the old record being: 0b6e95dc6956f1a291bbe78d7fed06d8f83cdf70.
    // Re-recorded on 2026-12-19 on the road moments (issue #482 step 4: the pilot takes each frame's default the tick it opens, a rare, a node, an elite met or a camp being passed unplayed), the old record being: 9f4df6be19bf2ced7b63ddfdeaac28a8f39b5e27.
    // Re-recorded on 2026-12-19 on the trip to a class trainer (issue #502: with ranks to buy and no class trainer at home, the outing ends at the nearest town that has one), the old record being: 27d1d8e5900c2c0fa3727a9943d934b917579c71.
    // Re-recorded on 2026-12-18 on the towns (issue #502: the night is spent in a town of the world, and its errands follow the town's pages), the old record being: 5fcb2c23ad5fb61cc8250f33ac8d3797371a661a.
    // Re-recorded on 2026-12-18 on the spawn grid (issue #497: the monsters' and nodes' camps are the clusters of their spawn points rounded to the yard, so a cluster of a few of them moved a little, 1,492 of 2,586 monsters'; clustering the unrounded points reproduces the old camps for all 2,961), the old record being: 3ec97776a14840391b4d1c513895300ae9c68097.
    // Re-recorded on 2026-12-18 on the DPS shaman's pull (issue #492: Lightning Bolt is the second line of his bar, cast at a foe no blow has reached, so the fights a shaman partner is in move), the old record being: 6ec55fc92b1b06011e0e7ea229dde48078e2e1fb.
    // Re-recorded on 2026-12-16 on the planner's start-zone rule (issue #469: a hero's own starting zone with work keeps another race's out of his plan; a zone's chain counted), the old record being: 1d06b6f1f672155349f9ecb8bbee4d4650089018.
    // Re-recorded on 2026-12-16 on the walk from the inn to the flight master (issue #470, seed 1, horizon 2 h to 5 h), the old record being: 1d06b6f1f672155349f9ecb8bbee4d4650089018.
    // Re-recorded on 2026-12-12 on the horizon planner (issue #339 step 5a: the zone is chosen by the XP earned over `horizonMs`, a trip earning nothing, the rest at the base pace; the log puts off a met quest of another zone to make room), the old record being: 1e4892b5931c3934dabfe7105cf0d6c7d3e61166.
    // Re-recorded on 2026-12-12 on the planner (issue #339 step 3: one function, `bestWork`, says which zone the hero works in; the quests' round trips and the zone-change rule are gone, a zone is finished before it is left), the old record being: 20cd809410af2d7a5f3b83687daeeb2708cbb8a7.
    // Re-recorded on 2026-12-12 on the zone change as a played route (issue #339 step 2: real flights between the masters the hero knows, the fare paid, boats with their wait, discovery on landing), the old record being: a18ad03b31474e26187e403bd4e5e568530db4ad.
    // Re-recorded on 2026-12-09 on the quest trips caught up with main (issue #298 on top of the one-death rule and the swim and lift walks), the old record being: e118e2d2476d534a04faf33602d764e671496b90.
    // Re-recorded on 2026-12-19 on the towns (issue #502: the night's town and its trips; seed 4 now, the old record at seed 1 being: 9b6bdacbbeb104c2edd3e075899e897c5706678c).
    // Re-recorded on 2026-12-09 on the one-death rule (issue #281: a quest that kills the hero is given up at once and comes back two levels on), the old record being: b2bb94b04bb1fa0b36f1d6b02ed361a69685952e.
    // Re-recorded on 2026-12-09 on the quest trips' offers (issue #298 step 4: a giver in another zone or a capital is offered by a trip), the old record being: fc3d593a9a64fb0c7b69495fbbf714c537a381b2.
    // Re-recorded on 2026-12-09 on the quest trips (issue #298: a quest whose ender stands in another zone is handed in by a trip), the old record being: b2bb94b04bb1fa0b36f1d6b02ed361a69685952e.
    // Re-recorded on 2026-12-09 on the walk grids (issue #286: the walks follow the paths over the zone's grid, not the straight line), the old record being: f4590e3bf9c03f492abd2894577f5659597be37c.
    // Re-recorded on 2026-12-08 on the real walks (issue #285, the flat walk removed: the hero walks the real distances, seed 1), the old record being: 9a5144abafb59b5ba9f665da1c686c7fb0f1c78f.
    // Re-recorded on 2026-12-06 with the quest log (issue #24): a giver offers every open quest, the hero works them in the log and hands them in at the next giver, a grey quest is not taken by itself; the old record being: e105b9dd55fb2420fcff7c8ebea5a5979da54eac.
    // Before the order fix of the same day (the easiest quest first, a skull passed over, a full log making room, a dry geared zone left), the record was 8c74708233347081cc9ea2e196ae6f45c09f0752.
    // Before: re-recorded on 2026-12-01 after the world-import batch caught up with main (issues #10, #37, #139 and #19 on top of #5, Frost Armor's chill, the guild's versions), the old record of #5 being: bc66342c8b8c589f564b38a06813960d0800e047.
    // Before: after issue #5 (Classic's racials played: the hero's race now gives its passives and actives, so the hours' fights, loot and walk move).
    // Before that, recorded on 2026-11-30 after issue #31 (the walk regenerates the real seconds walked, the loot window once); before that, on 2026-11-28 before issue #307.
    // Re-recorded on 2026-12-18, step 3 of #481: kill and loot lines walk to the grid's nearest camp, the old record being: 5fcb2c23ad5fb61cc8250f33ac8d3797371a661a.
    // Re-recorded on 2026-12-19, step 5 of #481: the route replaces the rolled track, the old record being: b2f68c492ca65939879f25af1764ac7bad15ef76.
    // Re-recorded on 2026-12-19 on #481's stuck-climb fixes (no extras on an extra's walk, a stop with no path given up, no distance damage on a route, the death cap's window, the planner's pardon) and the horizon of 8 hours, the old record being: 4f2eb89ff7994371039d4da26e509f623b93a2e1.
    // Re-recorded on 2026-12-19, step 1 of #499: a killed spawn point's respawn is rolled between the dump's minimum and maximum and the fingerprint holds the points down, the old record being: a5d7fa2f2f8f2a12cde0a861c9767c89a24b6a71.
    // Re-recorded on 2026-12-19, step 9 part B of #481: the fingerprint loses `outingSteps` (the length is gone), the old record being: 22eb187a3d7e7b559d4e3204469f6e69b9e201fe.
    // Re-recorded on 2026-12-19 on #481's plan choice 2 (« Sacs pleins » on by default, which the fingerprint reads and which sends the hero home with a full bag) and the horizon of 6 hours, the old record being: 50a52edac4232968db693754b2dd3e9c00597ea3.
    // Re-recorded on 2026-12-19, step 3 of #482: a road moment raises on a rare, a node, an elite met or a camp, and the pilot lets it time out to its default (a skip), the old record being: a5d7fa2f2f8f2a12cde0a861c9767c89a24b6a71.
    // Re-recorded on 2026-12-19 on #481 caught up with the towns of #502 (the night's town, the trips to a class trainer) and the hero three levels over the band, the old record being: 0053e32785f3b7faefe5074a7540d7030c4bdc9d.
    // Re-recorded on 2026-12-19, step 3 of #499: the pools' limits keep only their standing members up (and draw them on the spawn stream), the old record being: 499f16190561091560d735aff2536573b18b66f9.
    // Re-recorded on 2026-12-20, #499 with the factions of #535: a walk meets only what attacks the hero on sight, a pack is one faction's call for help, a pack the group would not pull and what killed him are gone around, the old record being: 060b04fd691194fac97f9377b9d17f2987ce830f.
    // Re-recorded on 2026-12-21, #532: a giver passed by, a stranger under attack and an arrival hurt raise road moments (the pilot lets each time out to its default), the old record being: 3fa54589d238a5195629385096646cdff03011d9.
    // Re-recorded on 2026-12-22 on Dual Wield learned at 20 (issue #569: a gameplay change to the gear of hunters and warriors), seed 2 instead of 8, the old record being: be0f943f93fe516545c8fea2e6d315a3d7aa24ca.
    // Re-recorded for #579 on the casts' pushback (a balance move) on top of #569, the old record being: 9d2b5eafd7fa0c7e2bacfbf87b373d8f6695aa0c.
    // Re-recorded on 2026-12-24 on the pull from range (issue #576: a zone fight's opener is cast on a monster not yet fighting) on top of #569 and #579, the old record being: e881fb117161026967d56212770249c94b0808ba.
    // Re-recorded on 2026-12-24 on the estimate pricing the pull's free time (issue #576: a petless caster's fight costs less, so pull sizes and the rest floor move), on top of #569 and #579, the old record being: f42391f9ff3ffdd53be5454f916dc4aff652263a.
    // Re-recorded on 2026-12-24 on the pull from range's review (issue #576: a puller's own weapon waits for the pull, so a Druid's first swing falls after it), on top of #569 and #579, the old record being: 56380b287ab72722230bccb9e2c3d06c2ab205b7.
    // Re-recorded on 2026-12-24 on the retreat from a lost fight (issue #573: a member breaks off, with no kill or loot; with no kit he fights a melee foe out under a quarter of his life), on top of #576, the old record being: c353a28697a41a0960f3cde44445db8dc07e046d.
    // Re-recorded on 2026-12-24 on the pushback's CMaNGOS numbers (issue #604, a balance move), on top of #573 and #579's re-import, the old record being: a8e284d1afcad12b46ddb294eaba65ac6ef5948b.
    // Re-recorded on 2026-12-27 on the planner leaving a zone with no work (issue #631: he leaves Durotar at his first decision instead of grinding there), the old record being: 666b08972b94f4013c17a800b54bc4b94fcebac8.
    expect(hash(g)).toBe('1fb551122bd328acc0681e28ef2b092d5c5fa1ca');
  });

  it('replays from its seed and journal to the same fingerprint', () => {
    const r = replay({ content: CONTENT, seed: SEED, save: saveWith(save()) }, g.journal, g.tick);
    expect(fingerprint(r)).toBe(fingerprint(g));
  });
});
