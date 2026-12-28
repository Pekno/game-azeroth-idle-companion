import { MOB_RANKS } from '../types.ts';
import { isObj, isStr, isNum, nonNeg, whole, school } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const combatSheets: Validator = (ctx) => {
  const { err, p } = ctx;
  // The creatures' combat sheets (npc:<entry>) and the spells: what monsters, bosses and packs resolve in (checked below).
  const creatures: Obj = isObj(p.creatures) ? p.creatures : (err('creatures', 'expected { npc:<entry>: creature }'), {});
  ctx.creatures = creatures;
  const spells: Obj = isObj(p.spells) ? p.spells : (err('spells', 'expected { spell id: spell }'), {});
  ctx.spells = spells;
};

export const creatureDefs: Validator = (ctx) => {
  const { err, creatures, spells } = ctx;
  const lvRange = (v: unknown): boolean => Array.isArray(v) && v.length === 2 && v.every(nonNeg) && (v[0] as number) <= (v[1] as number);
  const pairKey = /^npc:\d+$/;
  for (const [id, c] of Object.entries(creatures)) {
    const at = `creatures.${id}`;
    if (!pairKey.test(id) || !isObj(c) || c.id !== id) {
      err(at, 'expected a creature whose id is its key (npc:<entry>)');
      continue;
    }
    if (!isStr(c.name)) err(`${at}.name`, 'expected a name');
    if (!(whole(c.display) && c.display >= 0)) err(`${at}.display`, 'expected a display id');
    if (!lvRange(c.level) || (c.level as number[])[0] < 1) err(`${at}.level`, 'expected [min, max] levels');
    if (!MOB_RANKS.includes(c.rank as never)) err(`${at}.rank`, `unknown rank "${String(c.rank)}"`);
    if (!['warrior', 'paladin', 'rogue', 'mage'].includes(c.cls as string)) err(`${at}.cls`, 'expected warrior, paladin, rogue or mage');
    if (!lvRange(c.hp)) err(`${at}.hp`, 'expected [min, max] life');
    if (!lvRange(c.mana)) err(`${at}.mana`, 'expected [min, max] mana');
    if (!lvRange(c.dmg)) err(`${at}.dmg`, 'expected [min, max] melee damage (0 allowed)');
    for (const k of ['armor', 'ap']) if (!nonNeg(c[k])) err(`${at}.${k}`, 'expected a number of 0 or more');
    if (!(isNum(c.speedMs) && c.speedMs > 0)) err(`${at}.speedMs`, 'expected a swing time in ms');
    if (!(isNum(c.dmgK) && c.dmgK > 0)) err(`${at}.dmgK`, 'expected a damage multiplier');
    if (!(isNum(c.run) && c.run > 0)) err(`${at}.run`, 'expected a run speed multiplier');
    if (!school(c.school)) err(`${at}.school`, `unknown school "${String(c.school)}"`);
    if (!isObj(c.resist) || !Object.entries(c.resist).every(([k, v]) => school(k) && nonNeg(v))) err(`${at}.resist`, 'expected { school: points }');
    if ('spells' in c) err(`${at}.spells`, 'the bar of spells is gone: a creature casts its casts');
    // The casts (absent: the creature has no timers).
    if (c.casts != null) {
      // An empty list is a boss that casts nothing by itself (declared silent in its instance's file).
      if (!Array.isArray(c.casts)) err(`${at}.casts`, 'expected null or a list');
      else c.casts.forEach((l, i) => {
        const lt = `${at}.casts[${i}]`;
        if (!isObj(l) || !(whole(l.spell) && String(l.spell) in spells)) return err(lt, 'expected a spell of the world');
        if (!lvRange(l.initial) || !lvRange(l.repeat)) err(lt, 'expected initial and repeat as [min, max] ms');
        if (!nonNeg(l.weight)) err(`${lt}.weight`, 'expected a weight of 0 or more');
        if (l.availability != null && !(whole(l.availability) && l.availability >= 1 && l.availability <= 100)) err(`${lt}.availability`, 'expected a percent from 1 to 100');
        if (!['self', 'victim', 'ally', 'random', 'other', 'ranged', 'melee', 'hateful'].includes(l.target as string)) err(`${lt}.target`, 'unknown target');
        if (l.pick != null && !(typeof l.pick === 'string' && l.pick.length)) err(`${lt}.pick`, 'expected a non-empty group name');
        if (l.hp != null && !(lvRange(l.hp) && (l.hp as number[])[1] <= 100)) err(`${lt}.hp`, 'expected [min, max] life percent within 0..100');
        if (l.once != null && l.once !== true) err(`${lt}.once`, 'expected true or absent');
        if (l.ifMissing != null && l.ifMissing !== true) err(`${lt}.ifMissing`, 'expected true or absent');
        if (l.mode != null && l.mode !== 'ranged' && l.mode !== 'melee') err(`${lt}.mode`, 'expected ranged, melee or absent');
        if (l.near != null && l.near !== true) err(`${lt}.near`, 'expected true or absent');
        if (l.free != null && l.free !== true) err(`${lt}.free`, 'expected true or absent');
        if (l.chance != null && !(Array.isArray(l.chance) && l.chance.length === 2 && l.chance.every((x) => isNum(x) && x >= 0 && x <= 100))) err(`${lt}.chance`, 'expected [ranged, melee] percents from 0 to 100');
        if (l.fire != null && !(whole(l.fire) && l.fire >= 1 && l.fire <= 99)) err(`${lt}.fire`, 'expected a percent from 1 to 99');
        if (l.mana != null && !(lvRange(l.mana) && (l.mana as number[])[1] <= 100)) err(`${lt}.mana`, 'expected [min, max] mana percent within 0..100');
        if (l.targetHp != null && !(lvRange(l.targetHp) && (l.targetHp as number[])[1] <= 100)) err(`${lt}.targetHp`, 'expected [min, max] life percent within 0..100');
        if (l.whenCasting != null && l.whenCasting !== true) err(`${lt}.whenCasting`, 'expected true or absent');
        if (l.allyHurt != null) {
          const a = l.allyHurt;
          if (!isObj(a) || !nonNeg(a.missing) || (a.percent != null && a.percent !== true) || (a.percent === true && (a.missing as number) > 100)) err(`${lt}.allyHurt`, 'expected { missing: points or percent, percent?: true }');
          else if (l.target !== 'ally' && l.target !== 'self' && l.target !== 'victim') err(`${lt}.allyHurt`, 'a friend-life condition goes with an ally, self or victim cast');
        }
      });
    }
    // A ranged creature: its main spells are entries of its casts; the distance it keeps and the life percents are in range.
    if (c.ranged != null) {
      const rt = `${at}.ranged`;
      const r = c.ranged;
      if (!isObj(r)) err(rt, 'expected { main, chase }');
      else {
        if (!Array.isArray(c.casts)) err(rt, 'a ranged creature needs casts');
        const inCasts = new Set(Array.isArray(c.casts) ? c.casts.map((x) => (isObj(x) ? x.spell : undefined)) : []);
        if (!Array.isArray(r.main) || !r.main.length) err(`${rt}.main`, 'expected a list of spells');
        else r.main.forEach((m, i) => {
          if (!(whole(m) && String(m) in spells)) err(`${rt}.main[${i}]`, 'expected a spell of the world');
          else if (!inCasts.has(m)) err(`${rt}.main[${i}]`, 'expected a spell that is an entry of casts');
        });
        if (!(isNum(r.chase) && r.chase > 0)) err(`${rt}.chase`, 'expected a distance over 0');
        if (r.noMelee != null && r.noMelee !== true) err(`${rt}.noMelee`, 'expected true or absent');
        if (r.meleeBelow != null && !(whole(r.meleeBelow) && r.meleeBelow >= 1 && r.meleeBelow <= 99)) err(`${rt}.meleeBelow`, 'expected a life percent from 1 to 99');
      }
    }
    if (c.flee != null && !(whole(c.flee) && c.flee >= 1 && c.flee <= 99)) err(`${at}.flee`, 'expected a life percent from 1 to 99');
    if (c.ctype != null && !(whole(c.ctype) && c.ctype >= 1 && c.ctype <= 31)) err(`${at}.ctype`, 'expected a creature type (1 to 31) or absent');
    if (c.mechImmune != null && !(whole(c.mechImmune) && c.mechImmune >= 1)) err(`${at}.mechImmune`, 'expected a mechanic mask (a whole number above 0) or absent');
    for (const k of ['effectImmune', 'auraImmune'] as const) {
      const l = c[k];
      if (l != null && !(Array.isArray(l) && l.length > 0 && l.every((x) => whole(x) && x >= 0 && x < 192))) err(`${at}.${k}`, 'expected a list of dump ids (0 to 191) or absent');
    }
    if (c.schoolImmune != null && !(whole(c.schoolImmune) && c.schoolImmune >= 1 && c.schoolImmune <= 127)) err(`${at}.schoolImmune`, 'expected a schools mask (1 to 127) or absent');
  }
};
