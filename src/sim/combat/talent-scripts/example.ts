import type { TalentScript } from './index.ts';

/*
 * The registry's template and its test: one script that uses every hook once, wired to the fixture talent « Unbridled Wrath »
 * (tests/unit/helpers/talents.ts: id `fixture`, `v` 8 / 16, `v2` 1 / 2). It is not a Classic talent: no real talent names it.
 *
 * - `stats`: `v` points of attack power;
 * - `mods`: while the unit is hurt (a condition of the moment), `v2` percentage points of crit on every spell;
 * - `onDamage`: `v` percent more damage on a foe under half its life;
 * - `onEvent`: a melee crit gives `v2` rage (or energy: the unit's power) back;
 * - `onCast`: notes the spell in `Unit.lastFinisher`, a field the fixture's fights never read.
 */

export const SCRIPTS_EXAMPLE: Record<string, TalentScript> = {
  fixture: {
    stats(s, _u, v) {
      s.ap += v;
    },
    mods(u, _spell, m, _v, v2) {
      if (u.hp < u.stats.hpMax) m.crit += v2;
    },
    onDamage(_by, to, _spell, v) {
      return to.hp < to.stats.hpMax / 2 ? 1 + v / 100 : 1;
    },
    onEvent(_fight, by, _to, ev, _spell, crit, _v, v2) {
      if (ev === 'meleeHit' && crit && by.power !== 'mana') by.pow = Math.min(by.powMax, by.pow + v2);
    },
    onCast(_fight, u, spell) {
      u.lastFinisher = `fixture:${spell.id}`;
    },
  },
};
