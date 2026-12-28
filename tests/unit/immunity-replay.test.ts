import { describe, expect, it } from 'vitest';
import type { CreatureDef, SpellDef } from '../../src/content/types.ts';
import { creatureUnit, newFight, type Unit } from '../../src/sim/combat/index.ts';
import { fnv1a, Rng } from '../../src/sim/rng.ts';
import { CONTENT } from './helpers/content.ts';
import { creatureNamed, hero, mate } from './helpers/combat.ts';

/*
 * A fight without any immunity replays record for record (issues #134, #139): the creatures' own masks (`mechImmune`, `schoolImmune`) and the
 * rotation's rule against casting into an immunity change only the fights that hold one. Real fights of the world are played against copies of
 * their creatures with both masks taken off, and each fight is checked to have met no immunity at all (no `immune` record, no spell that lays an
 * immunity aura). The hashes were pinned on the branch after #138 (the hit roll and the immunity checks of Unit.cpp) and before #134 and #139.
 */

/** The creature without its innate immunities. */
const bare = (name: string): CreatureDef => {
  const { mechImmune: _m, schoolImmune: _s, ...rest } = creatureNamed(name);
  return rest as CreatureDef;
};
/**
 * `noFlight` also takes off its flight: a creature that flees (CreatureDef.flee, at 15 % life for most) is `away` while it runs, and an away unit is
 * immune to everything (damageImmune), so a fight that reaches the flight records `immune` for the blows that land on it. Cookie of the Deadmines
 * reaches it since the re-import of 2026-12-02 moved the mates' gear (the world has 39 more items); the other fights never flee, and keep theirs.
 */
const foe = (name: string, level: number, id: string, noFlight = false): Unit => {
  const { flee: _f, ...unflying } = bare(name);
  return creatureUnit(CONTENT, noFlight ? (unflying as CreatureDef) : bare(name), level, { id });
};
const group = (level: number, n: number): Unit[] => {
  const kinds: Array<[string, 'tank' | 'heal' | 'dps']> = [['Guerrier', 'tank'], ['Prêtre', 'heal'], ['Mage', 'dps'], ['Voleur', 'dps'], ['Chasseur', 'dps'], ['Démoniste', 'dps'], ['Paladin', 'heal'], ['Chaman', 'heal']];
  return Array.from({ length: n }, (_, i) => mate(kinds[i % kinds.length][0], level, kinds[i % kinds.length][1], `p${i}`));
};

/** The group with a priest healer in the paladin's seat. */
const noPaladin = (units: Unit[]): Unit[] => units.map((u) => (u.cls === 'Paladin' ? mate('Prêtre', 60, 'heal', u.id) : u));

const laysImmunity = (s: SpellDef | undefined): boolean => !!s?.effects.some((e) => e.kind === 'aura' && e.aura.startsWith('immune'));

interface Setup { name: string; seed: number; ms: number; build(): { party: Unit[]; foes: Unit[] } }

const SETUPS: Setup[] = [
  { name: 'zone: a Guerrier and a Mage against two Defias Pillagers', seed: 11, ms: 120_000, build: () => ({ party: [hero('Guerrier', 14), mate('Mage', 14, 'dps', 'Zed')], foes: [foe('Defias Pillager', 14, 'f0'), foe('Defias Pillager', 14, 'f1')] }) },
  { name: "Deadmines: five against Rhahk'Zor and Cookie", seed: 12, ms: 180_000, build: () => ({ party: group(20, 5), foes: [foe("Rhahk'Zor", 19, 'f0'), foe('Cookie', 20, 'f1', true)] }) },
  // (In the two raid fights a priest heals in the paladin's seat: the paladin's Blessing of Protection, a real immunity since the talent data, would land on a
  // hurt friend, and a druid's Faerie Fire lays the core's dispel immunities on its target.)
  { name: 'Molten Core: twelve against Baron Geddon', seed: 13, ms: 120_000, build: () => ({ party: noPaladin(group(60, 12)), foes: [foe('Baron Geddon', 63, 'f0')] }) },
  { name: "Zul'Gurub: ten against Bloodlord Mandokir", seed: 14, ms: 120_000, build: () => ({ party: noPaladin(group(60, 10)), foes: [foe('Bloodlord Mandokir', 63, 'f0')] }) },
  ...['Guerrier', 'Mage', 'Prêtre', 'Voleur', 'Chasseur', 'Démoniste', 'Paladin', 'Chaman', 'Druide'].map((cls, i): Setup => ({
    name: `${cls} at 30 against a Defias Pillager`, seed: 20 + i, ms: 90_000,
    build: () => ({ party: [hero(cls, 30, 'dps'), mate('Prêtre', 30, 'heal', 'Hel')], foes: [foe('Defias Pillager', 30, 'f0')] }),
  })),
];

// [records, the log's hash, the stream's last state], per fight.
// (Baron Geddon's Inferno pacifies him now: his melee waits for its end, which moved his fight. The two raid groups seat a priest healer for the paladin since the talent data, new setups.)
// (Moved on 2026-11-16, the loot conditions, issue #168: four level-59 pieces dropped only behind a quest the world doesn't keep (Swiftwalker Boots, Hands of the Exalted Herald, High Priestess Boots, Ebonsteel Spaulders: conditions 950), so the rows are left out and mate-gear.ts `reachable` no longer offers them to a raid party, and the Timbermaw Hold quests now in Winterspring add their reward gear to it: the two raid fights moved, the zone and dungeon ones did not.)
// (Moved on 2026-11-23, the authored instance routes, issue #231: the Molten Core and Zul'Gurub fights moved with the world's creatures and the gear the raid parties are offered; the zone, Deadmines and Pillager fights did not.)
// (Moved on 2026-11-30, Frost Armor's chill, issue #28: the Defias Pillager wears Frost Armor, so a melee blow on him now lays Chilled on his attacker. Checked pin by pin with `meleeTakenTriggers.lines` emptied: the Voleur, Paladin and Druide pins return to their old values exactly, and the Guerrier's never moved (its warrior's blows land on the Pillager, but the chill is a chance roll and none came up in that fight); the Guerrier + Mage, Molten Core and Zul'Gurub groups hold mages, who wear the armor too.)
// (Moved by spell pushback, issue #579: a hit on a player-like caster now delays their cast; every pin that moved returns to its old value with the hook in `Fight.strike` off.)
// (Moved by issue #604, the pushback's CMaNGOS numbers: 1000 ms then less, not 500; every pin that moved returns to its old value with the sim of the commit before.)
// (PIN_IMMUNITY_REPLAY=1 prints them: a pin moves only for a change that is not about immunities, and that change says why.)
// (Moved on 2026-11-15, the raid walls, issues #14 and #156: a creature's melee counts its attack power once, so the Pillager fights deal other blows on the same stream; the druid's cat plays its form's passive; the three boss fights also follow the forms' passives, the areas' reach and the cones' angles.)
const PINNED: Record<string, [number, number, number]> = {
  'zone: a Guerrier and a Mage against two Defias Pillagers': [89, 3102435260, 1128212657],
  // (Moved on 2026-12-02, the re-import of the world (39 more items, 51 more creatures, the patrols, Elemental Fire and Onyxia's breaths as scripted spells): the mates' gear and the raid fights moved with it (the raids again once the patrols had real paths); the zone and the nine class fights did not. The Deadmines' Cookie no longer flees in it: see `foe`.)
  "Deadmines: five against Rhahk'Zor and Cookie": [424, 4283582917, -805175852],
  // (Moved on 2026-12-13, the import of Alterac Valley, issue #236: its 44 goods join the gear the raid parties are offered, so the two raid fights moved; the others did not.)
  // (Moved on 2026-12-28, a monster walks to a victim at range at its own run in place of the flat 2 s: both return to [1315, 1196137453, -136373387] and [582, 1010490057, 578801584] with the 2 s back in `walkInMs`.)
  'Molten Core: twelve against Baron Geddon': [1315, 1462824165, -136373387],
  "Zul'Gurub: ten against Bloodlord Mandokir": [581, 559534541, 578801584],
  'Guerrier at 30 against a Defias Pillager': [33, 3063778354, 376070902],
  'Mage at 30 against a Defias Pillager': [25, 3558936484, 440012100],
  'Prêtre at 30 against a Defias Pillager': [21, 2824800972, 440012101],
  'Voleur at 30 against a Defias Pillager': [34, 4177064863, 312129708],
  'Chasseur at 30 against a Defias Pillager': [27, 1649251586, 1007906576],
  'Démoniste at 30 against a Defias Pillager': [27, 1548051702, 440012104],
  'Paladin at 30 against a Defias Pillager': [34, 2367025732, -255764762],
  // (Re-pinned: the damage shaman now swings in melee and plays the Enhancement bar, #12; again on 2026-12-18, #492: he pulls with Lightning Bolt.)
  'Chaman at 30 against a Defias Pillager': [17, 3571793833, 440012106],
  'Druide at 30 against a Defias Pillager': [47, 2540755261, -951541627],
};

describe('a fight without any immunity replays record for record', () => {
  for (const s of SETUPS) {
    it(s.name, () => {
      const { party, foes } = s.build();
      const f = newFight({ content: CONTENT, rng: new Rng(s.seed), party, foes, log: true, logMax: 5_000_000 });
      f.run(s.ms);
      expect(f.log.filter((r) => r.kind === 'immune').length, 'an immune record').toBe(0);
      expect(f.log.filter((r) => laysImmunity(CONTENT.spells[r.spell])).map((r) => r.spell), 'a spell that lays an immunity').toEqual([]);
      const got: [number, number, number] = [f.log.length, fnv1a(JSON.stringify(f.log)), f.rng.state];
      if (process.env.PIN_IMMUNITY_REPLAY) console.log(`PIN ${JSON.stringify(s.name)}: ${JSON.stringify(got)},`);
      expect(got).toEqual(PINNED[s.name]);
    });
  }
});
