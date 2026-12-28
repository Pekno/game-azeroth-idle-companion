import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { spendBuild } from '../../src/sim/headless.ts';
import { classRoles, playableClasses, soloStyle } from '../../src/sim/hero.ts';
import { suggestZone, typicalFoe } from '../../src/sim/zone.ts';
import { soloPull } from '../../src/sim/road.ts';
import { buildParty, foeId } from '../../src/sim/combat-party.ts';
import { creatureUnitOf, newFight, ttk } from '../../src/sim/combat/index.ts';
import { Rng } from '../../src/sim/rng.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { RACE_OF } from './helpers/combat.ts';
import { dollOf } from './helpers/gear.ts';
import { CONTENT, game } from './helpers/content.ts';

/*
 * The estimate's gap by class at 58 (issue #27): each class on its solo build 0 in greens, as the builds block's cell plays it
 * (tools/balance/lib.ts combatCell: the zone's typical foe at the solo pull, with the hunter's beast and the warlock's demon),
 * the estimated time to kill against the engine's mean over 12 seeds. BOUND is a ratchet: what each class measures today, rounded up
 * to the next 0.05; the later steps tighten it towards 0.30.
 *
 * (Step 7, the rogue's scripts: Voleur +29.9 % -> +27.2 %.)
 * (Step 6, the finisher cycle: Voleur +54.2 % -> +29.9 %; the Druide (build 0 plays no cat) stays −6.3 %.)
 * (Step 5 moved neither the mage, the druid nor the hunter: build 0 holds no Ignite, Master of Elements, Omen of Clarity or Improved Aspect of the Hawk at rank; their gaps stay -10.1 %, -6.3 %, -2.0 %, the bounds as they were.)
 * (Step 4 moved neither the paladin nor the warrior: build 0 holds no Seal of Command, Deep Wounds or Anger Management at rank.)
 * Measured at the start of #27 (est / sim - 1, before any of its steps): Guerrier +2.8 %, Paladin -6.4 %, Chasseur -2.0 %, Voleur +54.2 %,
 * Prêtre -21.1 %, Chaman -8.1 %, Mage -10.1 %, Démoniste +0.4 %, Druide -6.3 %.
 */
const SEEDS = 12;
/**
 * The casters who pull with a spell and have no pet: the estimate counts the monster's walk to them (freeSec), its run's own since the walk is no flat 2 s,
 * so their fights are pulled here too, over 60 seeds (12 swing by 15 points: the priest reads -50.9 % on 12, -36.5 % on 60, -35.9 % on 200). Their bounds are unchanged.
 */
const PULLED: ReadonlySet<ClassId> = new Set<ClassId>(['Prêtre', 'Mage', 'Druide']);
const PULLED_SEEDS = 60;
const LEVEL = 58;

const BOUND: Record<ClassId, number> = {
  // Re-recorded with the Alterac Valley import (#236, 44 goods in the world): the hunter's green doll picks a better ranged weapon, est -15.6 % under the engine, the bound 0.16; the rogue's +32.0 %, the bound 0.33.
  Chasseur: 0.16,
  // Re-recorded (#12 step 2): the solo warlock now channels Drain Life as a damage line, which the estimate prices as a plain channel: est +10.1 % over the engine (it was -17 % while the line was skipped), so the bound is 0.15, as the mage's.
  'Démoniste': 0.15,
  // Step 8: the druid's -6.3 % is the engine's rotation, not a priced line. Line by line (12 fights, build 0 at 58, the healer role the solo style gives):
  // the engine casts Wrath 0.45 a second against the estimate's 0.57, because it spends the time between on Rejuvenation (0.17 a second) and Swiftmend, on itself.
  // The estimate prices damage lines only. Left as measured; a follow-up issue (see the notes' ## Open).
  // Re-recorded (#5 step 6): the tauren's invented +8.7 % damage is gone, so the engine's druid is slower by that share: est -12.8 % under the engine, the bound 0.14.
  // (#579: the estimate does not price the casts' pushback: est -26.0 % under the engine, the bound 0.27, was 0.14.)
  // (#604: the pushback's CMaNGOS numbers: est -33.3 %, the bound 0.34.)
  Druide: 0.34,
  Guerrier: 0.05,
  // (#579: the casts' pushback, unpriced: est -22.2 % under the engine, the bound 0.24, was 0.15.)
  Mage: 0.24,
  Paladin: 0.1,
  // Step 8: the priest's -21.1 % is the same engine choice: Smite 0.39 a cast a second in the engine (168 damage a second) against 0.50 in the estimate (214),
  // the missing 0.1 s of every second going to Renew (0.22 a second, on itself). Shadowform, Mind Flay and Spirit Tap are not in a build-0 rotation. Left as measured.
  // (#579: the casts' pushback, unpriced: est -37.8 % under the engine, the bound 0.39, was 0.25.)
  // (#604: the pushback's CMaNGOS numbers: est -39.1 %, the bound 0.40.)
  'Prêtre': 0.40,
  // (#579: the casts' pushback, unpriced: est -23.2 % under the engine, the bound 0.25, was 0.1.)
  // (#604: the pushback's CMaNGOS numbers: est -25.1 % under the engine, the bound 0.26.)
  Chaman: 0.26,
  // The rogue's finisher cycle (step 6) brought it from +54.2 % to +29.9 %, the scripts of step 7 (Relentless Strikes, Ruthlessness, Blade Flurry) to +27.2 %.
  // The target (0.30): what is left is the engine's own rotation (the builder and finishers it casts from the energy left, the engine's points wasted at the cap), which the cycle prices as the ideal one.
  Voleur: 0.33,
};

/** The class's gap: the estimate over the engine's mean time to kill, minus 1. */
function gapOf(cls: ClassId): { est: number; sim: number; gap: number } {
  const roles = classRoles(CONTENT, cls);
  // The role the class levelled on before the damage default (#26): heal, else tank, else dps; the bounds were measured there.
  const role = roles.includes('heal') ? 'heal' : roles.includes('tank') ? 'tank' : soloStyle(roles);
  const save = { cls, race: RACE_OF[cls], level: LEVEL, role, equipment: dollOf(CONTENT, cls, LEVEL, 'green', role) };
  // The zone a green-geared hero of the level is sent to (the builds cell's: tools/balance/lib.ts gearHero).
  const g = game(1, { ...save, zone: suggestZone(game(1, save)).id });
  spendBuild(g, 0);
  g.player.autoEquip = false;
  const { mob, level: foeLevel } = typicalFoe(g);
  const pull = soloPull(g);
  const foesOf = () => Array.from({ length: pull }, (_, i) => creatureUnitOf(CONTENT, mob.id, foeLevel, { id: foeId(i), name: mob.name }));
  const times: number[] = [];
  const opener = PULLED.has(cls);
  for (let s = 1; s <= (opener ? PULLED_SEEDS : SEEDS); s++) {
    const f = newFight({ content: CONTENT, rng: new Rng(s), party: buildParty(g, null).party, foes: foesOf(), log: false, opener });
    f.run(CONFIG.combat.maxMs);
    times.push(f.now / 1000);
  }
  const sim = times.reduce((a, b) => a + b, 0) / times.length;
  const est = ttk(buildParty(g, null).party, foesOf());
  return { est, sim, gap: est / sim - 1 };
}

describe('the estimate against the engine, by class at 58', () => {
  for (const cls of playableClasses(CONTENT) as ClassId[]) {
    it(`${cls}: est / sim within its bound`, { timeout: 120_000 }, () => {
      const { est, sim, gap } = gapOf(cls);
      expect(Math.abs(gap), `${cls}: est ${est.toFixed(1)} s, sim ${sim.toFixed(1)} s`).toBeLessThan(BOUND[cls]);
    });
  }
});
