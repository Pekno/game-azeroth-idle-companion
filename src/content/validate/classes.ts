import { CONFIG } from '../../sim/config.ts';
import { ROLES } from '../../sim/types.ts';
import { ARMOR_TYPES, POSTURE_KINDS, SHAPESHIFT_FORMS, STAT_KEYS, TOTEM_ELEMENTS } from '../types.ts';
import { isObj, isStr, isNum, isStrList, effectsOf } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const classDefs: Validator = (ctx) => {
  const { err, p } = ctx;
  const classes = isObj(p.classes) ? p.classes : (err('classes', 'expected an object'), {});
  ctx.classes = classes;
  const classIds = new Set(Object.keys(classes));
  ctx.classIds = classIds;
  const playable = new Set<string>();
  ctx.playable = playable;
  for (const [id, c] of Object.entries(classes)) {
    if (!isObj(c) || !isStr(c.color)) {
      err(`classes.${id}`, 'expected { color }');
      continue;
    }
    if (c.dualWield !== undefined && !(Number.isInteger(c.dualWield) && (c.dualWield as number) >= 1)) err(`classes.${id}.dualWield`, 'expected the level it is learned at (a whole number, 1 or more)');
    if (c.hero == null) continue;
    const at = `classes.${id}.hero`;
    const h = c.hero;
    if (!isObj(h)) {
      err(at, 'expected an object');
      continue;
    }
    playable.add(id);
    for (const k of ['desc', 'armor']) if (!isStr(h[k])) err(`${at}.${k}`, 'expected a string');
    const armorRank = (a: unknown) => (ARMOR_TYPES as readonly unknown[]).indexOf(a);
    if (isStr(h.armor) && armorRank(h.armor) < 0) err(`${at}.armor`, `expected one of ${ARMOR_TYPES.join(', ')}`);
    if (h.armorUp != null) {
      const up = h.armorUp;
      if (!isObj(up) || armorRank(up.armor) < 0 || !Number.isInteger(up.level) || (up.level as number) < 2) err(`${at}.armorUp`, 'expected { armor, level } with a known armor type and an integer level of 2 or more');
      else if (armorRank(up.armor) <= armorRank(h.armor)) err(`${at}.armorUp.armor`, 'expected an armor heavier than "armor"');
    }
    if (h.nameF != null && !isStr(h.nameF)) err(`${at}.nameF`, 'expected a string');
    if (!isStrList(h.roles) || !h.roles.every((r) => ROLES.includes(r as never))) err(`${at}.roles`, 'expected a non-empty list of roles');
    // One spec per role of the class, and no other.
    if (!isObj(h.specs)) err(`${at}.specs`, 'expected an object keyed by the class’s roles');
    else {
      const roles = Array.isArray(h.roles) ? h.roles : [];
      for (const r of roles) if (!(r in h.specs)) err(`${at}.specs.${r}`, `missing: the class plays "${r}"`);
      for (const [r, s] of Object.entries(h.specs)) {
        const sp = `${at}.specs.${r}`;
        if (!roles.includes(r)) err(sp, `"${r}" isn't one of the class's roles`);
        if (!isObj(s) || !isStr(s.name)) {
          err(sp, 'expected { name, stats, armor }');
          continue;
        }
        if (!isObj(s.stats)) err(`${sp}.stats`, 'expected an object of stat weights');
        else {
          for (const [k, w] of Object.entries(s.stats)) {
            if (!(STAT_KEYS as readonly string[]).includes(k)) err(`${sp}.stats.${k}`, `unknown stat (expected ${STAT_KEYS.join(', ')})`);
            else if (!isNum(w) || w < 0 || w > 1) err(`${sp}.stats.${k}`, 'expected a weight between 0 and 1');
          }
        }
        if (!isNum(s.armor) || s.armor < 0 || s.armor > 1) err(`${sp}.armor`, 'expected a number between 0 and 1');
      }
    }
    // Classic's powers: a class without mana fights with rage or energy, one with mana (no `power`) with its mana.
    if (h.power != null && h.power !== 'rage' && h.power !== 'energy') err(`${at}.power`, 'expected "rage" or "energy"');
  }
  if (!isStr(p.ninjaClass)) err('ninjaClass', 'expected a class id');
  else if (!classIds.has(p.ninjaClass)) err('ninjaClass', `unknown class "${p.ninjaClass}"`);
};

export const roleClasses: Validator = (ctx) => {
  const { err, p, knownClass, factionIds, raceDefs, playsOf } = ctx;
  if (!isObj(p.roleClasses)) err('roleClasses', 'expected an object');
  else {
    for (const r of ROLES) knownClass(`roleClasses.${r}`, p.roleClasses[r]);
    // Strangers are drawn among the classes the hero's side can play: each side needs one for every role.
    for (const side of factionIds) {
      const plays = new Set(raceDefs.filter((r) => r.faction === side).flatMap(playsOf));
      for (const r of ROLES) {
        const list = p.roleClasses[r];
        if (isStrList(list) && plays.size && !list.some((c) => plays.has(c))) err(`roleClasses.${r}`, `no class the ${side} races can play`);
      }
    }
  }
};

export const restAbility: Validator = (ctx) => {
  const { p, ability } = ctx;
  ability('restAbility', p.restAbility);
};

export const rotations: Validator = (ctx) => {
  const { err, classes, playable, cs, lineNames, spellAt } = ctx;
  // The default rotations: lines of the class, at most 10 per role, none of them a posture, a road spell or a utility alone (they have other moments: sim/uses.ts).
  for (const [id, c] of Object.entries(classes)) {
    if (!isObj(c) || !isObj(c.hero) || !playable.has(id)) continue;
    const h = c.hero;
    const at = `classes.${id}.hero.rotations`;
    if (!isObj(h.rotations)) {
      err(at, 'expected { role: [line names] }');
      continue;
    }
    const names = lineNames.get(id) ?? new Set<string>();
    const roles: string[] = Array.isArray(h.roles) ? (h.roles as string[]) : [];
    const lineObjs = (isObj(cs[id]) && Array.isArray((cs[id] as Obj).lines) ? (cs[id] as Obj).lines : []) as unknown[];
    const talentLines = new Set(lineObjs.filter((l): l is Obj => isObj(l) && l.talent != null).map((l) => l.line));
    for (const r of roles) {
      const list = (h.rotations as Obj)[r];
      // (A line a talent grants may be listed past the ten: a bar plays the first ten lines the person can know, sim/bar.ts rotationOf.)
      if (!Array.isArray(list) || !list.length || !list.every(isStr) || list.filter((n) => !talentLines.has(n)).length > 10) {
        err(`${at}.${r}`, 'expected 1 to 10 line names (the lines a talent grants come on top)');
        continue;
      }
      if (new Set(list).size !== list.length) err(`${at}.${r}`, 'a line twice');
      for (const n of list) if (!names.has(n)) err(`${at}.${r}`, `"${n}" is not a line of the class's spells`);
      const posture: string[] = isObj(h.posture) && Array.isArray(h.posture.lines) ? (h.posture.lines as string[]) : [];
      const cls: Obj = isObj(cs[id]) ? (cs[id] as Obj) : {};
      for (const n of list as string[]) {
        if (posture.includes(n)) err(`${at}.${r}`, `"${n}" is the class's posture, picked once (sim/posture.ts), not a rotation line`);
        else if (n in CONFIG.mount.roadSpells) err(`${at}.${r}`, `"${n}" speeds the road (CONFIG.mount.roadSpells), not a rotation line`);
        else if (names.has(n) && spellAt(cls, n).length && spellAt(cls, n).every((s) => effectsOf(s).every((e) => e.kind === 'conjure' || e.kind === 'conjureItem'))) err(`${at}.${r}`, `"${n}" is a utility alone (played out of fights), not a rotation line`);
      }
    }
    for (const r of Object.keys(h.rotations)) if (!roles.includes(r)) err(`${at}.${r}`, `"${r}" isn't one of the class's roles`);
    // The mark of each talent line on a role's rotation: "push" or "room" (sim/bar.ts rotationOf).
    const tat = `classes.${id}.hero.talentLines`;
    const onRotation = new Set<unknown>(Object.values(h.rotations).filter(Array.isArray).flat());
    const marks = h.talentLines;
    if (marks !== undefined && !isObj(marks)) err(tat, 'expected { line: "push" | "room" }');
    else {
      for (const [line, mark] of Object.entries(marks ?? {})) {
        if (mark !== 'push' && mark !== 'room') err(`${tat}.${line}`, `"${line}": expected "push" or "room"`);
        if (!talentLines.has(line)) err(`${tat}.${line}`, `"${line}" is not a line a talent grants`);
        else if (!onRotation.has(line)) err(`${tat}.${line}`, `"${line}" is on no role's rotation`);
      }
      for (const line of onRotation) if (talentLines.has(line) && !(isStr(line) && marks !== undefined && line in marks)) err(tat, `"${String(line)}" is a talent's line on the role's rotation: mark it "push" or "room"`);
    }
    // What an automatic posture waits for: lines of the class.
    if (isObj(h.posture) && h.posture.waits !== undefined) {
      const wat = `classes.${id}.hero.posture.waits`;
      if (!isObj(h.posture.waits)) err(wat, 'expected { line: line }');
      else for (const [line, waits] of Object.entries(h.posture.waits)) {
        if (!names.has(line)) err(`${wat}.${line}`, `"${line}" is not a line of the class's spells`);
        if (!isStr(waits) || !names.has(waits)) err(`${wat}.${line}`, `"${String(waits)}" is not a line of the class's spells`);
      }
    }
    // A form's own default bar: lines of the class, at most 10 (the lines a talent grants come on top, as for a role's), none of them a posture.
    if (h.formRotations !== undefined) {
      const fat = `classes.${id}.hero.formRotations`;
      if (!isObj(h.formRotations)) err(fat, 'expected { form: [line names] }');
      else {
        const posture: string[] = isObj(h.posture) && Array.isArray(h.posture.lines) ? (h.posture.lines as string[]) : [];
        for (const [form, list] of Object.entries(h.formRotations)) {
          if (!SHAPESHIFT_FORMS.includes(form as never)) err(`${fat}.${form}`, `expected one of ${SHAPESHIFT_FORMS.join(', ')}`);
          const formLineObjs = (isObj(cs[id]) && Array.isArray((cs[id] as Obj).lines) ? (cs[id] as Obj).lines : []) as unknown[];
          const formTalentLines = new Set(formLineObjs.filter((l): l is Obj => isObj(l) && l.talent != null).map((l) => l.line));
          if (!Array.isArray(list) || !list.length || !list.every(isStr) || list.filter((n) => !formTalentLines.has(n)).length > 10) {
            err(`${fat}.${form}`, 'expected 1 to 10 line names (the lines a talent grants come on top)');
            continue;
          }
          for (const n of list as string[]) {
            if (!names.has(n)) err(`${fat}.${form}`, `"${n}" is not a line of the class's spells`);
            else if (posture.includes(n)) err(`${fat}.${form}`, `"${n}" is the class's posture, not a rotation line`);
          }
        }
      }
    }
  }
};

export const postures: Validator = (ctx) => {
  const { err, classes, playable, cs, lineNames, spellAt } = ctx;
  // The postures: the lines are lines of the class, their effects match the kind, the defaults pick among the lines for the class's roles.
  const KIND_NEEDS: Record<string, (s: Obj) => boolean> = {
    form: (s) => effectsOf(s).some((e) => e.kind === 'shapeshift'),
    stance: (s) => effectsOf(s).some((e) => e.kind === 'shapeshift'),
    stealth: (s) => effectsOf(s).some((e) => e.kind === 'shapeshift'),
    demon: (s) => effectsOf(s).some((e) => e.kind === 'summon' && e.what === 'pet'),
    aura: (s) => effectsOf(s).some((e) => e.kind === 'aura'),
    aspect: (s) => effectsOf(s).some((e) => e.kind === 'aura'),
    armor: (s) => effectsOf(s).some((e) => e.kind === 'aura'),
    imbue: (s) => effectsOf(s).some((e) => e.kind === 'aura' || e.kind === 'weaponEnchant'),
  };
  for (const [id, c] of Object.entries(classes)) {
    if (!isObj(c) || !isObj(c.hero) || !playable.has(id) || c.hero.posture == null) continue;
    const h = c.hero;
    const at = `classes.${id}.hero.posture`;
    const po = h.posture;
    if (!isObj(po)) {
      err(at, 'expected { kind, label, lines, defaults }');
      continue;
    }
    if (!POSTURE_KINDS.includes(po.kind as never)) err(`${at}.kind`, `unknown kind "${String(po.kind)}"`);
    if (!isStr(po.label) || !po.label) err(`${at}.label`, 'expected a label');
    if (po.required != null && typeof po.required !== 'boolean') err(`${at}.required`, 'expected a boolean');
    if (po.bar != null && typeof po.bar !== 'boolean') err(`${at}.bar`, 'expected a boolean');
    const cls: Obj = isObj(cs[id]) ? (cs[id] as Obj) : {};
    const names = lineNames.get(id) ?? new Set<string>();
    if (!Array.isArray(po.lines) || !po.lines.length || !po.lines.every(isStr)) {
      err(`${at}.lines`, 'expected a list of line names');
      continue;
    }
    const lines = po.lines as string[];
    if (new Set(lines).size !== lines.length) err(`${at}.lines`, 'a line twice');
    for (const n of lines) {
      if (!names.has(n)) {
        err(`${at}.lines`, `"${n}" is not a line of the class's spells`);
        continue;
      }
      const need = KIND_NEEDS[String(po.kind)];
      for (const s of spellAt(cls, n)) if (need && !need(s)) err(`${at}.lines`, `"${n}" has a rank (${String(s.name)}) whose effects don't match the kind "${String(po.kind)}"`);
    }
    const roles: string[] = Array.isArray(h.roles) ? (h.roles as string[]) : [];
    if (!isObj(po.defaults)) {
      err(`${at}.defaults`, 'expected { role: [line names] }');
      continue;
    }
    for (const [r, list] of Object.entries(po.defaults)) {
      if (!roles.includes(r)) err(`${at}.defaults.${r}`, `"${r}" isn't one of the class's roles`);
      if (!Array.isArray(list) || !list.every(isStr)) {
        err(`${at}.defaults.${r}`, 'expected a list of line names');
        continue;
      }
      for (const n of list) if (!lines.includes(n)) err(`${at}.defaults.${r}`, `"${n}" is not one of the posture's lines`);
      if (po.required === true && !list.length) err(`${at}.defaults.${r}`, 'a required posture needs a default for the role');
      // A required posture is there from the first level: some default of each role (the last of the preference list) has a rank at level 1.
      if (po.required === true && list.length) {
        const atOne = list.some((n) => {
          const l = (Array.isArray(cls.lines) ? cls.lines : []).find((x) => isObj(x) && x.line === n);
          return isObj(l) && Array.isArray(l.ranks) && isObj(l.ranks[0]) && l.ranks[0].level === 1;
        });
        if (!atOne) err(`${at}.defaults.${r}`, 'a required posture needs a default with a rank at level 1');
      }
    }
    if (po.grouped != null) {
      if (!isObj(po.grouped)) err(`${at}.grouped`, 'expected { role: [line names] }');
      else for (const [r, list] of Object.entries(po.grouped)) {
        if (!roles.includes(r)) err(`${at}.grouped.${r}`, `"${r}" isn't one of the class's roles`);
        if (!Array.isArray(list) || !list.every(isStr)) err(`${at}.grouped.${r}`, 'expected a list of line names');
        else for (const n of list) if (!lines.includes(n)) err(`${at}.grouped.${r}`, `"${n}" is not one of the posture's lines`);
      }
    }
    if (po.required === true) for (const r of roles) if (!Array.isArray(po.defaults[r])) err(`${at}.defaults.${r}`, 'a required posture needs a default for every role');
  }
};

export const totems: Validator = (ctx) => {
  const { err, classes, playable, cs, lineNames, spellAt } = ctx;
  // The totems: the elements are the known ones, the lines are totem lines of the class (a summon of a totem), every totem line is listed once, the defaults pick among the lines of the same element.
  const summonsTotem = (s: Obj): boolean => effectsOf(s).some((e) => e.kind === 'summon' && e.what === 'totem');
  for (const [id, c] of Object.entries(classes)) {
    if (!isObj(c) || !isObj(c.hero) || !playable.has(id)) continue;
    const h = c.hero;
    const cls: Obj = isObj(cs[id]) ? (cs[id] as Obj) : {};
    const names = lineNames.get(id) ?? new Set<string>();
    const totemLines = [...names].filter((n) => spellAt(cls, n).slice(0, 1).some(summonsTotem));
    const at = `classes.${id}.hero.totems`;
    const to = h.totems;
    if (to == null) {
      if (totemLines.length) err(at, `the class has totem lines (${totemLines.join(', ')}) and no totems declaration`);
      continue;
    }
    if (!isObj(to)) {
      err(at, 'expected { label, elements, defaults }');
      continue;
    }
    if (!isStr(to.label) || !to.label) err(`${at}.label`, 'expected a label');
    if (!isObj(to.elements)) {
      err(`${at}.elements`, 'expected { element: [line names] }');
      continue;
    }
    const roles: string[] = Array.isArray(h.roles) ? (h.roles as string[]) : [];
    const listed = new Map<string, string>();
    for (const [el, list] of Object.entries(to.elements)) {
      if (!TOTEM_ELEMENTS.includes(el as never)) err(`${at}.elements.${el}`, `unknown element "${el}"`);
      if (!Array.isArray(list) || !list.length || !list.every(isStr)) {
        err(`${at}.elements.${el}`, 'expected a list of line names');
        continue;
      }
      for (const n of list) {
        if (!names.has(n)) err(`${at}.elements.${el}`, `"${n}" is not a line of the class's spells`);
        else if (!totemLines.includes(n)) err(`${at}.elements.${el}`, `"${n}" does not summon a totem`);
        if (listed.has(n)) err(`${at}.elements.${el}`, `"${n}" is already listed under "${listed.get(n)}"`);
        listed.set(n, el);
      }
    }
    for (const n of totemLines) if (!listed.has(n)) err(`${at}.elements`, `the totem line "${n}" is listed under no element`);
    if (to.reserve != null) {
      if (!Array.isArray(to.reserve) || !to.reserve.every(isStr)) err(`${at}.reserve`, 'expected a list of line names');
      else for (const n of to.reserve) if (!listed.has(n)) err(`${at}.reserve`, `"${n}" is not one of the totem lines listed under an element`);
    }
    for (const key of ['defaults', 'grouped'] as const) {
      const by = to[key];
      if (by == null && key === 'grouped') continue;
      if (!isObj(by)) {
        err(`${at}.${key}`, 'expected { role: { element: [line names] } }');
        continue;
      }
      for (const [r, per] of Object.entries(by)) {
        if (!roles.includes(r)) err(`${at}.${key}.${r}`, `"${r}" isn't one of the class's roles`);
        if (!isObj(per)) {
          err(`${at}.${key}.${r}`, 'expected { element: [line names] }');
          continue;
        }
        for (const [el, list] of Object.entries(per)) {
          const here = `${at}.${key}.${r}.${el}`;
          if (!TOTEM_ELEMENTS.includes(el as never)) err(here, `unknown element "${el}"`);
          if (!Array.isArray(list) || !list.every(isStr)) {
            err(here, 'expected a list of line names');
            continue;
          }
          for (const n of list) if (listed.get(n) !== el) err(here, `"${n}" is not one of the lines listed under "${el}"`);
        }
      }
    }
  }
};

export const poisons: Validator = (ctx) => {
  const { err, classes, playable, spells, cs, lineNames, spellAt } = ctx;
  // The poisons: lines of the class whose every rank is a weapon enchant that procs a spell (the world's), the defaults pick among the lines for a role of the class.
  for (const [id, c] of Object.entries(classes)) {
    if (!isObj(c) || !isObj(c.hero) || !playable.has(id)) continue;
    const h = c.hero;
    const po = h.poisons;
    if (po == null) continue;
    const at = `classes.${id}.hero.poisons`;
    if (!isObj(po)) {
      err(at, 'expected { label, lines, defaults }');
      continue;
    }
    if (!isStr(po.label) || !po.label) err(`${at}.label`, 'expected a label');
    const cls: Obj = isObj(cs[id]) ? (cs[id] as Obj) : {};
    const names = lineNames.get(id) ?? new Set<string>();
    const lines: string[] = Array.isArray(po.lines) && po.lines.length && po.lines.every(isStr) ? (po.lines as string[]) : [];
    if (!lines.length) err(`${at}.lines`, 'expected a list of line names');
    for (const n of lines) {
      if (!names.has(n)) {
        err(`${at}.lines`, `"${n}" is not a line of the class's spells`);
        continue;
      }
      const ranks = spellAt(cls, n);
      for (const s of ranks) {
        const en = effectsOf(s).find((e) => e.kind === 'weaponEnchant');
        const proc = en && isObj(en.proc) ? en.proc : null;
        if (!proc || !isObj(spells[String(proc.spell)]) || !(typeof proc.chance === 'number' && proc.chance > 0 && proc.chance <= 100)) err(`${at}.lines`, `"${n}" (spell ${String(s.id)}) is not a weapon enchant with a proc (a spell and a chance)`);
      }
    }
    const roles: string[] = Array.isArray(h.roles) ? (h.roles as string[]) : [];
    for (const key of ['defaults', 'offDefaults'] as const) {
      const lists = po[key];
      if (key === 'offDefaults' && lists == null) continue;
      if (!isObj(lists)) {
        err(`${at}.${key}`, 'expected { role: [line names] }');
        continue;
      }
      for (const [r, list] of Object.entries(lists)) {
        if (!roles.includes(r)) err(`${at}.${key}.${r}`, `"${r}" isn't one of the class's roles`);
        if (!Array.isArray(list) || !list.every(isStr)) err(`${at}.${key}.${r}`, 'expected a list of line names');
        else for (const n of list) if (!lines.includes(n)) err(`${at}.${key}.${r}`, `"${n}" is not one of the poison lines`);
      }
    }
  }
};
