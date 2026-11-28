import { PROFESSIONS } from '../types.ts';
import { isObj, isStr, isNum } from './context.ts';
import type { Validator } from './context.ts';

export const professions: Validator = (ctx) => {
  const { err, p, spells } = ctx;
  // The professions: three, each once; their four ranks' trainer rows and gathering spells (spells with no modeled effect).
  const gathering = new Set<number>();
  ctx.gathering = gathering;
  {
    const list = p.professions;
    if (!Array.isArray(list)) err('professions', 'expected a list of the three gathering professions');
    else {
      const seen = new Set<string>();
      list.forEach((pr, i) => {
        const at = `professions[${i}]`;
        if (!isObj(pr)) return err(at, 'expected an object');
        if (!(PROFESSIONS as readonly unknown[]).includes(pr.id)) err(`${at}.id`, `unknown profession "${String(pr.id)}"`);
        else if (seen.has(pr.id as string)) err(`${at}.id`, `duplicate profession "${String(pr.id)}"`);
        else seen.add(pr.id as string);
        if (!isStr(pr.name)) err(`${at}.name`, 'expected a name');
        if (!isStr(pr.icon)) err(`${at}.icon`, 'expected an icon name');
        if (!(isNum(pr.skill) && Number.isInteger(pr.skill) && pr.skill >= 1)) err(`${at}.skill`, 'expected a SkillLine id (a positive whole number)');
        if (!Array.isArray(pr.ranks) || pr.ranks.length !== 4) err(`${at}.ranks`, 'expected 4 ranks');
        else {
          let prev = 0;
          pr.ranks.forEach((r, k) => {
            const rt = `${at}.ranks[${k}]`;
            if (!isObj(r)) return err(rt, 'expected { spell, cost, reqSkill, level }');
            if (!(isNum(r.spell) && Number.isInteger(r.spell) && r.spell >= 1)) err(`${rt}.spell`, 'expected a spell id');
            if (!(isNum(r.cost) && Number.isInteger(r.cost) && r.cost >= 0)) err(`${rt}.cost`, 'expected a whole price in copper');
            if (!(isNum(r.level) && Number.isInteger(r.level) && r.level >= 0)) err(`${rt}.level`, 'expected a whole level of 0 or more');
            if (!(isNum(r.reqSkill) && Number.isInteger(r.reqSkill) && r.reqSkill >= prev)) err(`${rt}.reqSkill`, `expected a whole skill, not under the rank before it (${prev}, the first from 0)`);
            else prev = r.reqSkill;
          });
        }
        if (!Array.isArray(pr.castSpells) || pr.castSpells.length !== 4) err(`${at}.castSpells`, 'expected 4 spells (one per rank)');
        else pr.castSpells.forEach((sp, k) => {
          if (!(isNum(sp) && Number.isInteger(sp) && String(sp) in spells)) err(`${at}.castSpells[${k}]`, `unknown spell "${String(sp)}"`);
          else gathering.add(sp);
        });
        if (!Array.isArray(pr.castMs) || pr.castMs.length !== 4 || !pr.castMs.every((x) => isNum(x) && x > 0)) err(`${at}.castMs`, 'expected 4 cast times in ms, above 0');
      });
      for (const id of PROFESSIONS) if (!seen.has(id)) err('professions', `missing the profession "${id}"`);
    }
    const names = p.professionNames;
    if (!isObj(names)) err('professionNames', 'expected { mining, herbalism, skinning: { name, cast } }');
    else for (const id of PROFESSIONS) {
      const n = names[id];
      if (!isObj(n) || !isStr(n.name) || !isStr(n.cast)) err(`professionNames.${id}`, 'expected { name, cast }, both non-empty');
    }
    if (!(Array.isArray(p.professionRanks) && p.professionRanks.length === 4 && p.professionRanks.every(isStr))) err('professionRanks', 'expected 4 rank names');
  }
};
