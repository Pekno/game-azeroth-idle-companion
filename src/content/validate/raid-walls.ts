import { isObj, isNum, nonNeg, whole, effectsOf } from './context.ts';
import type { Obj, Validator } from './context.ts';

/*
 * The fields the raid walls' fixes added to the content (the diagnosis of issue #14, `docs/design/decisions/combat.md`): the importer reads them from the
 * dump and the boss scripts, the fight plays them. Each is checked where it is meant: a cone's angle, a form's passives and a trigger's spell resolve,
 * a creature's summons are creatures of the world, a boss's start life is a percent, a hateful cast says how many units of the threat list it picks among.
 */
export const raidWalls: Validator = (ctx) => {
  const { err, p, creatures, spells } = ctx;
  const known = (id: unknown): boolean => whole(id) && String(id) in spells;

  for (const [id, s] of Object.entries(spells)) {
    if (!isObj(s)) continue;
    const at = `spells.${id}`;
    effectsOf(s).forEach((e, i) => {
      const et = `${at}.effects[${i}]`;
      // A cone's angle in degrees (negative: behind the caster), on a cone only.
      if (isObj(e.area) && e.area.angle != null && !(isNum(e.area.angle) && e.area.angle >= -360 && e.area.angle <= 360 && e.area.at === 'cone')) err(`${et}.area.angle`, 'expected an angle in degrees from -360 to 360, on a cone');
      if (e.kind === 'shapeshift' && e.passives != null) {
        if (!(Array.isArray(e.passives) && e.passives.length > 0 && e.passives.every(known))) err(`${et}.passives`, 'expected a non-empty list of spells of the world');
      }
      if (e.kind === 'summon') {
        if (e.n != null && !(whole(e.n) && e.n >= 1 && e.what === 'add')) err(`${et}.n`, 'expected a count of 1 or more, on a summon of adds');
        if (e.what === 'add' && !(typeof e.creature === 'string' && e.creature in creatures)) err(`${et}.creature`, `unknown creature "${String(e.creature)}"`);
      }
      // A trigger names a spell of the world (a trigger whose spell the importer left out is dropped there, not kept).
      if (e.kind === 'trigger' && !known(e.spell)) err(`${et}.spell`, `unknown spell "${String(e.spell)}"`);
      if (e.kind === 'damage') {
        if (e.lifePct != null && !(isNum(e.lifePct) && e.lifePct > 0 && e.lifePct <= 100)) err(`${et}.lifePct`, 'expected a percent above 0, at most 100');
        if (e.floor != null && !(nonNeg(e.floor) && e.lifePct != null)) err(`${et}.floor`, 'expected a number of 0 or more, with lifePct');
      }
      if (e.kind === 'aura' && e.ticks != null) {
        const ticks = e.ticks;
        if (!(e.aura === 'periodicTrigger' && Array.isArray(ticks) && ticks.length > 0 && ticks.every(nonNeg))) err(`${et}.ticks`, 'expected a non-empty list of points, on a periodicTrigger');
        else if (isNum(e.periodMs) && e.periodMs > 0 && isNum(s.durationMs) && s.durationMs > 0 && ticks.length !== Math.round(s.durationMs / e.periodMs)) err(`${et}.ticks`, `expected one value per tick (${Math.round(s.durationMs / e.periodMs)})`);
      }
    });
  }

  for (const [id, c] of Object.entries(creatures)) {
    if (!isObj(c)) continue;
    const at = `creatures.${id}`;
    if (c.startMana != null && !nonNeg(c.startMana)) err(`${at}.startMana`, 'expected a number of 0 or more');
    if (Array.isArray(c.casts)) {
      c.casts.forEach((k, i) => {
        if (!isObj(k)) return;
        const kt = `${at}.casts[${i}]`;
        if (k.top != null && !(whole(k.top) && k.top >= 1 && k.target === 'hateful')) err(`${kt}.top`, 'expected a whole count of 1 or more, on a hateful cast');
        if (k.outOfReach != null && k.outOfReach !== true) err(`${kt}.outOfReach`, 'expected true or absent');
      });
    }
  }

  for (const list of [p.dungeons, p.raids]) {
    if (!Array.isArray(list)) continue;
    list.forEach((d, i) => {
      if (!isObj(d) || !Array.isArray(d.bosses)) return;
      d.bosses.forEach((b: Obj, k: number) => {
        if (!isObj(b)) return;
        const bt = `${list === p.raids ? 'raids' : 'dungeons'}[${i}].bosses[${k}]`;
        if (b.startHp != null && !(whole(b.startHp) && b.startHp >= 1 && b.startHp <= 100)) err(`${bt}.startHp`, 'expected a whole percent from 1 to 100');
        if (b.awayMs != null && !(whole(b.awayMs) && b.awayMs > 0)) err(`${bt}.awayMs`, 'expected a whole number of ms above 0');
      });
    });
  }
};
