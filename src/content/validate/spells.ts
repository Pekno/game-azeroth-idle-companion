import { MEAL_KINDS } from '../../sim/types.ts';
import { AURA_KINDS, DISPEL_MECHANICS, DISPEL_TYPES, SCHOOLS, SHAPESHIFT_FORMS, SPELL_MOD_OPS } from '../types.ts';
import { isObj, isStr, isNum, nonNeg, whole, school, power, side } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const spellGroups: Validator = (ctx) => {
  const { err, p } = ctx;
  // The spells, the creatures' combat sheets, the classes' spells and the level tables (the importer's combat sections).

  const groupIds = new Set<number>();
  ctx.groupIds = groupIds;
  if (!Array.isArray(p.spellGroups)) err('spellGroups', 'expected a list');
  else
    p.spellGroups.forEach((g, i) => {
      const at = `spellGroups[${i}]`;
      if (!isObj(g)) return err(at, 'expected a group');
      if (!(whole(g.id) && g.id > 0) || groupIds.has(g.id)) err(`${at}.id`, 'expected a unique whole id');
      else groupIds.add(g.id);
      if (g.rule !== 'unique' && g.rule !== 'perCaster') err(`${at}.rule`, 'expected unique or perCaster');
      if (!isStr(g.name)) err(`${at}.name`, 'expected a name');
    });
};

export const spellDefs: Validator = (ctx) => {
  const { err, creatures, spells, groupIds, gathering } = ctx;
  const effectDef = (at: string, e: unknown): void => {
    if (!isObj(e)) return err(at, 'expected an effect');
    for (const k of ['coef', 'apCoef']) if (e[k] != null && !nonNeg(e[k])) err(`${at}.${k}`, 'expected a number of 0 or more');
    const nums = (...keys: string[]) => {
      for (const k of keys) if (!isNum(e[k])) err(`${at}.${k}`, 'expected a number');
    };
    // The area of a damage, weapon or aura effect: its radius in yards, and where it is centred.
    if ((e.kind === 'damage' || e.kind === 'weapon' || e.kind === 'aura' || e.kind === 'powerDrain' || e.kind === 'powerBurn') && e.area != null) {
      const a = e.area;
      if (!isObj(a)) err(`${at}.area`, 'expected { r, at, ground? }');
      else {
        if (!(isNum(a.r) && a.r > 0)) err(`${at}.area.r`, 'expected a radius in yards, above 0');
        if (!['caster', 'cone', 'target'].includes(a.at as string)) err(`${at}.area.at`, 'expected caster, cone or target');
        if (a.ground != null && a.ground !== true) err(`${at}.area.ground`, 'expected true or absent');
      }
    }
    switch (e.kind) {
      case 'damage':
        nums('min', 'max', 'perLevel');
        if (!school(e.school)) err(`${at}.school`, `unknown school "${String(e.school)}"`);
        break;
      case 'weapon':
        if (!isNum(e.pct) && !isNum(e.flat)) err(at, 'a weapon effect needs pct or flat');
        break;
      case 'heal':
        nums('min', 'max', 'perLevel');
        if (!side(e.target)) err(`${at}.target`, 'unknown target');
        break;
      case 'aura':
        nums('min', 'max', 'perLevel');
        if (!(AURA_KINDS as readonly unknown[]).includes(e.aura)) err(`${at}.aura`, `unknown aura "${String(e.aura)}"`);
        if (!side(e.target)) err(`${at}.target`, 'unknown target');
        if (e.periodMs != null && !nonNeg(e.periodMs)) err(`${at}.periodMs`, 'expected a number of ms');
        if (e.charges != null && !(whole(e.charges) && e.charges >= 1)) err(`${at}.charges`, 'expected a count of 1 or more');
        // A mana leech's gain (the share of the drained mana the caster gets) and a reflect's schools' mask.
        if (e.manaGain != null && !(isNum(e.manaGain) && e.manaGain > 0)) err(`${at}.manaGain`, 'expected a number above 0 or absent');
        if ((e.manaGain != null) !== (e.aura === 'manaLeech')) err(`${at}.manaGain`, 'a manaLeech aura carries its gain, and only a manaLeech aura does');
        if (e.aura === 'reflect' && !(whole(e.misc) && (e.misc as number) >= 1 && (e.misc as number) <= 127)) err(`${at}.misc`, 'a reflect aura needs the schools mask it reflects (1 to 127)');
        if (e.mech != null && !(whole(e.mech) && e.mech >= 1 && e.mech <= 31)) err(`${at}.mech`, 'expected a mechanic id from 1 to 31 or absent');
        // An immunity says what it is immune to: a school mask (1-127), a mechanic id (1-31), an aura id, a dispel type (1-9: the 5 and 6 are stealth and invisibility, Faerie Fire's) or an effect id.
        if (typeof e.aura === 'string' && e.aura.startsWith('immune')) {
          const m = e.misc;
          const ok = e.aura === 'immuneSchool' || e.aura === 'immuneDamage' ? whole(m) && (m as number) >= 1 && (m as number) <= 255
            : e.aura === 'immuneMechanic' ? whole(m) && (m as number) >= 1 && (m as number) <= 31
            : e.aura === 'immuneDispel' ? m == null || (whole(m) && (m as number) >= 1 && (m as number) <= 9)
            : whole(m) && (m as number) >= 1;
          if (!ok) err(`${at}.misc`, `an ${e.aura} aura needs its misc value (${e.aura === 'immuneSchool' || e.aura === 'immuneDamage' ? 'a schools mask' : e.aura === 'immuneMechanic' ? 'a mechanic id' : e.aura === 'immuneDispel' ? 'a dispel type' : 'an id'})`);
        }
        // (A healingTakenPct aura may carry one too: it then counts only for the heals of its caster's spells the mask meets, Healing Way's.)
        if ((e.aura === 'spellMod') !== (e.mod != null) && !(e.aura === 'healingTakenPct' && e.mod != null)) err(`${at}.mod`, 'a spellMod aura carries its mod, and only a spellMod aura does (a healingTakenPct one may too)');
        if (e.mod != null) {
          const m = isObj(e.mod) ? e.mod : {};
          if (!(SPELL_MOD_OPS as readonly unknown[]).includes(m.op)) err(`${at}.mod.op`, `unknown op "${String(m.op)}"`);
          if (!(typeof m.mask === 'string' && /^[0-9]+$/.test(m.mask) && whole(m.fam))) err(`${at}.mod`, 'expected a family number and a decimal mask');
        }
        break;
      case 'energize':
        nums('amount', 'perLevel');
        if (!power(e.power)) err(`${at}.power`, 'unknown power');
        break;
      case 'combo': case 'extraAttacks':
        nums('n');
        break;
      case 'threat':
        nums('amount');
        break;
      case 'threatPct':
        nums('pct');
        break;
      case 'powerDrain':
      case 'powerBurn':
        nums('min', 'max', 'perLevel', 'gain');
        if (!power(e.power)) err(`${at}.power`, 'unknown power');
        if (!side(e.target)) err(`${at}.target`, 'unknown target');
        break;
      case 'resurrect':
        nums('hp', 'mana');
        break;
      case 'lifeTap':
      case 'petTap':
        nums('amount', 'perLevel');
        break;
      case 'shapeshift':
        if (!SHAPESHIFT_FORMS.includes(e.form as never)) err(`${at}.form`, `expected one of ${SHAPESHIFT_FORMS.join(', ')}`);
        break;
      case 'conjure': {
        if (!MEAL_KINDS.includes(e.supply as never)) err(`${at}.supply`, 'expected food or drink');
        if (!(whole(e.n) && e.n >= 1)) err(`${at}.n`, 'expected a count of 1 or more');
        const t = e.tier;
        if (!isObj(t) || !isStr(t.name) || !t.name || !(whole(t.level) && t.level >= 1) || (t.heal != null && !nonNeg(t.heal)) || (t.seconds != null && !nonNeg(t.seconds))) err(`${at}.tier`, 'expected a supply tier { level, name, heal?, seconds? }');
        break;
      }
      case 'conjureItem':
        // A stone: an item of the world, which holds what it casts (`cast`) or gives the weapon (`heldProc`).
        if (!(isStr(e.item) && e.item in ctx.items)) err(`${at}.item`, `unknown item "${String(e.item)}"`);
        break;
      case 'summon':
        if (!(e.what === 'pet' || e.what === 'minion' || e.what === 'totem' || e.what === 'add')) err(`${at}.what`, 'expected pet, minion, totem or add');
        if (!(isStr(e.creature) && e.creature in creatures)) err(`${at}.creature`, `unknown creature "${String(e.creature)}"`);
        if (e.totemSpell != null && !(whole(e.totemSpell) && String(e.totemSpell) in spells)) err(`${at}.totemSpell`, 'unknown spell');
        if (e.absorb != null && !(nonNeg(e.absorb) && e.what === 'totem')) err(`${at}.absorb`, 'expected a number of 0 or more, on a totem');
        break;
      case 'dispel':
        nums('n');
        if (!side(e.target)) err(`${at}.target`, 'unknown target');
        if (e.type == null && e.mechanic == null) err(at, 'a dispel needs a type or a mechanic');
        if (e.type != null && !DISPEL_TYPES.includes(e.type as never)) err(`${at}.type`, `expected one of ${DISPEL_TYPES.join(', ')}`);
        if (e.mechanic != null && !DISPEL_MECHANICS.includes(e.mechanic as never)) err(`${at}.mechanic`, `expected one of ${DISPEL_MECHANICS.join(', ')}`);
        break;
      case 'trigger':
        nums('spell');
        if (e.when != null && !['enemy', 'ally', 'dispelled'].includes(e.when as string)) err(`${at}.when`, 'expected enemy, ally, dispelled or absent');
        break;
      case 'weaponEnchant': {
        if (e.target != null && !side(e.target)) err(`${at}.target`, 'unknown target');
        const reach = e.reach;
        if (reach != null && !(isObj(reach) && whole(reach.fam) && typeof reach.mask === 'string' && /^[1-9][0-9]*$/.test(reach.mask))) err(`${at}.reach`, 'expected { fam: a family number, mask: the flags as a decimal string, above 0 }');
        const pr = e.proc;
        if (pr != null) {
          if (!isObj(pr)) err(`${at}.proc`, 'expected { chance?, extraAttacks?, damagePct?, school?, spell? }');
          else {
            if (pr.chance != null && !(isNum(pr.chance) && pr.chance > 0 && pr.chance <= 100)) err(`${at}.proc.chance`, 'expected a percent above 0, at most 100');
            // A rate is one of: a flat chance, procs per minute of weapon speed, or percent per second of it (the core's fallback).
            for (const k of ['ppm', 'perSec']) if (pr[k] != null && !(isNum(pr[k]) && (pr[k] as number) > 0)) err(`${at}.proc.${k}`, 'expected a number above 0');
            if ([pr.chance, pr.ppm, pr.perSec].filter((x) => x != null).length > 1) err(`${at}.proc`, 'expected one rate at most: chance, ppm or perSec');
            if (pr.spell != null && !(whole(pr.spell) && String(pr.spell) in spells)) err(`${at}.proc.spell`, `unknown spell "${String(pr.spell)}"`);
          }
        }
        break;
      }
      case 'interrupt':
        if (e.mech != null && !(whole(e.mech) && e.mech >= 1 && e.mech <= 31)) err(`${at}.mech`, 'expected a mechanic id from 1 to 31 or absent');
        break;
      case 'taunt': case 'judgement': case 'dropThreat': case 'selfKill':
        break;
      case 'resetCooldowns':
        if (e.school != null && !SCHOOLS.includes(e.school as never)) err(`${at}.school`, `expected one of ${SCHOOLS.join(', ')}`);
        if (e.fam != null && typeof e.fam !== 'number') err(`${at}.fam`, 'expected a number');
        break;
      default:
        err(`${at}.kind`, `unknown effect "${String(e.kind)}"`);
    }
  };

  for (const [id, s] of Object.entries(spells)) {
    const at = `spells.${id}`;
    if (!isObj(s) || String(s.id) !== id) {
      err(at, 'expected a spell whose id is its key');
      continue;
    }
    if (!isStr(s.name)) err(`${at}.name`, 'expected a name');
    if (!(whole(s.rank) && s.rank >= 1)) err(`${at}.rank`, 'expected a rank of 1 or more');
    if (typeof s.line !== 'string') err(`${at}.line`, 'expected a line name (empty for a creature’s spell)');
    for (const k of ['level', 'spellLevel', 'maxLevel', 'cost', 'costPct', 'costPerLevel', 'castMs', 'cooldownMs', 'gcdMs', 'durationMs', 'range', 'family']) if (!nonNeg(s[k])) err(`${at}.${k}`, 'expected a number of 0 or more');
    if (!(isNum(s.minRange) && s.minRange >= 0 && (!isNum(s.range) || s.minRange <= s.range))) err(`${at}.minRange`, 'expected a number of 0 or more, at most the range');
    if (s.dispel != null && !DISPEL_TYPES.includes(s.dispel as never)) err(`${at}.dispel`, `expected one of ${DISPEL_TYPES.join(', ')}`);
    if (s.stances != null && !whole(s.stances)) err(`${at}.stances`, 'expected a whole number');
    if (!school(s.school)) err(`${at}.school`, `unknown school "${String(s.school)}"`);
    if (!power(s.power)) err(`${at}.power`, `unknown power "${String(s.power)}"`);
    if (!['none', 'magic', 'melee', 'ranged'].includes(s.dmgClass as string)) err(`${at}.dmgClass`, 'expected none, magic, melee or ranged');
    if (s.mech != null && !(whole(s.mech) && s.mech >= 1 && s.mech <= 31)) err(`${at}.mech`, 'expected a mechanic id from 1 to 31 or absent');
    for (const k of ['noAvoid', 'alwaysHit']) if (s[k] != null && s[k] !== true) err(`${at}.${k}`, 'expected true or absent');
    if (typeof s.familyFlags !== 'string') err(`${at}.familyFlags`, 'expected a string');
    if (!Array.isArray(s.multiplier) || !s.multiplier.every(isNum)) err(`${at}.multiplier`, 'expected a list of numbers');
    if (s.icon != null && !isStr(s.icon)) err(`${at}.icon`, 'expected an icon name');
    if (s.maxTargets != null && !(whole(s.maxTargets) && s.maxTargets >= 1)) err(`${at}.maxTargets`, 'expected a whole count of 1 or more');
    if (s.stacks != null && !(whole(s.stacks) && s.stacks >= 2)) err(`${at}.stacks`, 'expected a whole count of 2 or more');
    if (s.prevention != null && !(whole(s.prevention) && s.prevention > 0)) err(`${at}.prevention`, 'expected a whole number above 0');
    for (const k of ['unique', 'perCaster', 'unshifted', 'peaceful', 'needsShield', 'needsDagger', 'steady']) if (s[k] != null && s[k] !== true) err(`${at}.${k}`, 'expected true or absent');
    if (s.stancesNot != null && !(whole(s.stancesNot) && s.stancesNot > 0)) err(`${at}.stancesNot`, 'expected a whole bitmask above 0 or absent');
    if (s.precast != null && !(Array.isArray(s.precast) && s.precast.length > 0 && s.precast.every((x) => whole(x) && String(x) in spells))) err(`${at}.precast`, 'expected a non-empty list of spells of the world');
    if (s.groups != null && !(Array.isArray(s.groups) && s.groups.length > 0 && s.groups.every((g) => whole(g) && groupIds.has(g)))) err(`${at}.groups`, 'expected a non-empty list of spellGroups ids');
    if (s.judgementSpell != null && !(whole(s.judgementSpell) && String(s.judgementSpell) in spells)) err(`${at}.judgementSpell`, 'unknown spell');
    if (s.breaksOnDamage != null && s.breaksOnDamage !== true) err(`${at}.breaksOnDamage`, 'expected true or absent');
    if (s.creatureTypes != null && !(Array.isArray(s.creatureTypes) && s.creatureTypes.length > 0 && s.creatureTypes.every((t) => whole(t) && t >= 1 && t <= 31))) err(`${at}.creatureTypes`, 'expected a non-empty list of creature types (1 to 31)');
    if (s.morph != null && !(isStr(s.morph) && s.morph in creatures)) err(`${at}.morph`, `unknown creature "${String(s.morph)}"`);
    if (s.keepsStealth != null && s.keepsStealth !== true) err(`${at}.keepsStealth`, 'expected true or absent');
    if (s.reactive != null && s.reactive !== 'dodged' && s.reactive !== 'defended') err(`${at}.reactive`, 'expected dodged, defended or absent');
    // A gathering spell (a profession's cast) models no effect: its lock, skill and skinning effects are the sim's.
    if (!Array.isArray(s.effects) || (!s.effects.length && !gathering.has(Number(id)))) err(`${at}.effects`, 'expected at least one effect');
    else s.effects.forEach((e, i) => effectDef(`${at}.effects[${i}]`, e));
  }
};

export const spellLines: Validator = (ctx) => {
  const { err, p, playable, creatures, spells } = ctx;
  // The classes' spells: every playable class has lines of ranks that resolve, trainable at levels 1 to 60.
  const cs: Obj = isObj(p.classSpells) ? p.classSpells : (err('classSpells', 'expected { class: { start, lines } }'), {});
  ctx.cs = cs;
  const lineNames = new Map<string, Set<string>>();
  ctx.lineNames = lineNames;
  // The per-line checks of a class's or a demon's lines: names, ranks that resolve, levels 1-60, prices, ranks going up.
  const checkLines = (at: string, lines: unknown[]): { names: Set<string>; inLines: Set<number> } => {
    const names = new Set<string>();
    const inLines = new Set<number>();
    lines.forEach((l, i) => {
      const lt = `${at}.lines[${i}]`;
      if (!isObj(l) || !isStr(l.line) || !isStr(l.fr)) return err(lt, 'expected { line, fr, ranks }');
      if (names.has(l.line)) err(`${lt}.line`, `duplicate line "${l.line}"`);
      names.add(l.line);
      if (!Array.isArray(l.ranks) || !l.ranks.length) return err(`${lt}.ranks`, 'expected at least one rank');
      let prevRank = 0;
      (l.ranks as unknown[]).forEach((r, k) => {
        const rt = `${lt}.ranks[${k}]`;
        if (!isObj(r) || !whole(r.id) || !(String(r.id) in spells)) return err(rt, 'expected a rank whose spell is in the world’s spells');
        inLines.add(r.id);
        if (!(whole(r.level) && r.level >= 1 && r.level <= 60)) err(`${rt}.level`, 'expected a level from 1 to 60');
        if (!nonNeg(r.price)) err(`${rt}.price`, 'expected a price in copper');
        if (!(whole(r.rank) && r.rank >= 1)) err(`${rt}.rank`, 'expected a rank number');
        else if (k > 0 && r.rank <= prevRank) err(`${rt}.rank`, 'ranks must go up');
        prevRank = isNum(r.rank) ? r.rank : prevRank;
      });
    });
    return { names, inLines };
  };
  for (const id of playable) {
    const at = `classSpells.${id}`;
    const c = cs[id];
    if (!isObj(c) || !Array.isArray(c.lines) || !c.lines.length || !Array.isArray(c.start)) {
      err(at, 'expected { start, lines } for every playable class');
      continue;
    }
    const { names, inLines } = checkLines(at, c.lines);
    lineNames.set(id, names);
    for (const s of c.start) if (!whole(s) || !inLines.has(s)) err(`${at}.start`, `the starting spell ${String(s)} is in none of the lines`);
  }
  for (const id of Object.keys(cs)) if (!playable.has(id)) err(`classSpells.${id}`, 'not a playable class');
  // The demons' ability lines: a creature of the world with pet stats, lines that resolve.
  const demons: Obj = isObj(p.petSpells) ? p.petSpells : (err('petSpells', 'expected { creature: { lines } }'), {});
  ctx.demons = demons;
  for (const [id, d] of Object.entries(demons)) {
    const at = `petSpells.${id}`;
    if (!(id in creatures)) err(at, 'expected a creature of the world');
    if (!isObj(p.petStats) || !(id in p.petStats)) err(at, 'expected a creature with pet stats');
    if (!isObj(d) || !Array.isArray(d.lines) || !d.lines.length) err(at, 'expected { lines } with at least one line');
    else checkLines(at, d.lines);
  }
};
