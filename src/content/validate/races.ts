import { DOLL_SLOTS, PERKS } from '../../sim/types.ts';
import { isObj, isStr, isNum, isStrList } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const factions: Validator = (ctx) => {
  const { err, p } = ctx;
  const factionIds = new Set<string>();
  ctx.factionIds = factionIds;
  if (!Array.isArray(p.factions) || !p.factions.length) err('factions', 'expected a non-empty list');
  else p.factions.forEach((f, i) => {
    if (!isObj(f) || !isStr(f.id) || !isStr(f.name)) return err(`factions[${i}]`, 'expected { id, name }');
    if (factionIds.has(f.id)) err(`factions[${i}].id`, `duplicate id "${f.id}"`);
    factionIds.add(f.id);
  });
};

export const races: Validator = (ctx) => {
  const { err, p, playable, factionIds, playsOf } = ctx;
  const raceIds = new Set<string>();
  ctx.raceIds = raceIds;
  const raceSide = new Map<string, string>();
  ctx.raceSide = raceSide;
  if (!Array.isArray(p.races) || !p.races.length) err('races', 'expected a non-empty list');
  else p.races.forEach((r, i) => {
    const at = `races[${i}]`;
    if (!isObj(r)) return err(at, 'expected an object');
    if (!isStr(r.id)) err(`${at}.id`, 'expected a string');
    else if (raceIds.has(r.id)) err(`${at}.id`, `duplicate id "${r.id}"`);
    else raceIds.add(r.id);
    if (isStr(r.id) && isStr(r.faction)) raceSide.set(r.id, r.faction);
    for (const k of ['name', 'desc', 'perkName', 'perkDesc']) if (!isStr(r[k])) err(`${at}.${k}`, 'expected a string');
    if (r.nameF != null && !isStr(r.nameF)) err(`${at}.nameF`, 'expected a string');
    if (r.mounts != null && !(isStrList(r.mounts, 2) && (r.mounts as string[]).length === 2 && (r.mounts as string[]).every((x) => x.length > 0))) err(`${at}.mounts`, 'expected [first mount, epic mount]');
    const posInt = (x: unknown): boolean => isNum(x) && Number.isInteger(x) && x > 0;
    if (!(Array.isArray(r.mountDisplays) && r.mountDisplays.length === 2 && r.mountDisplays.every(posInt))) err(`${at}.mountDisplays`, 'expected [first, epic] CreatureDisplayInfo ids (positive integers)');
    if (r.forms != null && !(isObj(r.forms) && posInt(r.forms.bear) && posInt(r.forms.cat) && (r.forms.travel == null || posInt(r.forms.travel)) && (r.forms.moonkin == null || posInt(r.forms.moonkin)))) err(`${at}.forms`, 'expected { bear, cat, travel?, moonkin? } display ids (positive integers)');
    if (r.pet != null && !(isObj(r.pet) && isStr(r.pet.name) && r.pet.name.length > 0 && isStr(r.pet.family) && r.pet.family.length > 0 && posInt(r.pet.display))) err(`${at}.pet`, 'expected { name, family, display } (display a positive integer)');
    if (!PERKS.includes(r.perk as never)) err(`${at}.perk`, `unknown perk "${String(r.perk)}"`);
    if (!factionIds.has(r.faction as string)) err(`${at}.faction`, `unknown faction "${String(r.faction)}"`);
    if (r.classes != null) {
      if (!isStrList(r.classes)) err(`${at}.classes`, 'expected a non-empty list of class ids');
      else for (const c of r.classes) if (!playable.has(c)) err(`${at}.classes`, `"${c}" is not a playable class`);
    }
  });
  // The character races that staff towns without being playable (the goblin): ids unique, none a playable race's.
  const npcRaceIds = new Set<string>();
  ctx.npcRaceIds = npcRaceIds;
  if (!Array.isArray(p.npcRaces)) err('npcRaces', 'expected a list of { id, name }');
  else p.npcRaces.forEach((r, i) => {
    const at = `npcRaces[${i}]`;
    if (!isObj(r) || !isStr(r.id) || !r.id || !isStr(r.name) || !r.name) return err(at, 'expected { id, name } strings');
    if (raceIds.has(r.id)) err(`${at}.id`, `"${r.id}" is already a race of the base`);
    else if (npcRaceIds.has(r.id)) err(`${at}.id`, `duplicate id "${r.id}"`);
    npcRaceIds.add(r.id);
  });
  // The genre's pairs: the classes each race can play (all of them when a race doesn't say).
  const raceDefs: Obj[] = Array.isArray(p.races) ? p.races.filter(isObj) : [];
  ctx.raceDefs = raceDefs;
  // A race that can play the Druide wears its bear and cat forms.
  raceDefs.forEach((r, i) => {
    if (playsOf(r).includes('Druide') && !(isObj(r.forms) && isNum(r.forms.bear) && isNum(r.forms.cat))) err(`races[${i}].forms`, 'a race that can play the Druide needs { bear, cat } display ids');
  });
  // A race that can play the Chasseur tames its basic pet.
  raceDefs.forEach((r, i) => {
    if (playsOf(r).includes('Chasseur') && !(isObj(r.pet) && isStr(r.pet.name) && isNum(r.pet.display))) err(`races[${i}].pet`, 'a race that can play the Chasseur needs a pet { name, family, display }');
  });
  for (const c of playable) if (raceDefs.length && !raceDefs.some((r) => playsOf(r).includes(c))) err(`classes.${c}`, 'no race can play it');
};

export const hero: Validator = (ctx) => {
  const { err, p, playable, raceIds, raceDefs, playsOf } = ctx;
  if (!isObj(p.hero)) err('hero', 'expected an object');
  else {
    const h = p.hero;
    if (!isStr(h.defaultClass) || !playable.has(h.defaultClass)) err('hero.defaultClass', `expected a playable class, got "${String(h.defaultClass)}"`);
    if (!isStr(h.defaultRace) || !raceIds.has(h.defaultRace)) err('hero.defaultRace', `unknown race "${String(h.defaultRace)}"`);
    const dr = raceDefs.find((r) => r.id === h.defaultRace);
    if (dr && playable.has(h.defaultClass as string) && !playsOf(dr).includes(h.defaultClass as string)) {
      err('hero.defaultClass', `the race "${String(h.defaultRace)}" can't play "${String(h.defaultClass)}"`);
    }
    if (!isStr(h.defaultName)) err('hero.defaultName', 'expected a string');
    if (!isObj(h.nameParts) || !isStrList(h.nameParts.first) || !isStrList(h.nameParts.second)) err('hero.nameParts', 'expected { first: [], second: [] }');
  }
};

export const startOutfits: Validator = (ctx) => {
  const { err, p, items } = ctx;
  // What a new hero wears: every pair a race can play, a weapon in hand, each item in a slot, and a weapon or a shield made for the class (Classic dresses a warrior in cloth trousers).
  const outfits: Obj = isObj(p.startOutfits) ? p.startOutfits : {};
  if (!isObj(p.startOutfits)) err('startOutfits', 'expected an object');
  for (const r of Array.isArray(p.races) ? p.races : []) {
    if (!isObj(r) || !isStr(r.id)) continue;
    const by = isObj(outfits[r.id]) ? (outfits[r.id] as Obj) : {};
    const classes = isObj(p.classes) ? Object.keys(p.classes).filter((c) => isObj((p.classes as Obj)[c]) && ((p.classes as Obj)[c] as Obj).hero) : [];
    for (const c of Array.isArray(r.classes) ? (r.classes as string[]) : classes) {
      const at = `startOutfits.${r.id}.${c}`;
      const ids = by[c];
      if (!Array.isArray(ids) || !ids.length) {
        err(at, 'expected a non-empty list of items');
        continue;
      }
      for (const id of ids) {
        const it = isStr(id) ? items[id] : undefined;
        if (!isObj(it)) err(at, `unknown item "${String(id)}"`);
        else if (!DOLL_SLOTS.includes(it.slot as never)) err(at, `"${String(id)}" has no slot`);
        else if (!['Tissu', 'Cuir', 'Mailles', 'Plaques'].includes(it.type as string) && Array.isArray(it.use) && !it.use.includes(c)) err(at, `"${c}" can't use "${String(id)}"`);
      }
      if (!ids.some((id) => isStr(id) && isObj(items[id]) && (items[id] as Obj).slot === 'weapon')) err(at, 'expected a weapon');
    }
  }
};

export const heroStart: Validator = (ctx) => {
  const { err, p, raceIds, raceSide, zoneIds, zoneSide } = ctx;
  if (isObj(p.hero)) {
    const h = p.hero;
    if (h.startLevel != null && !(isNum(h.startLevel) && h.startLevel >= 1)) err('hero.startLevel', 'expected a level');
    if (!isObj(h.startZone)) err('hero.startZone', 'expected { race id: zone id }');
    else {
      for (const [race, z] of Object.entries(h.startZone)) {
        if (!raceIds.has(race)) err(`hero.startZone.${race}`, 'unknown race');
        if (!isStr(z) || !zoneIds.has(z)) err(`hero.startZone.${race}`, `unknown zone "${String(z)}"`);
        // A race starts on its own side's ground: a zone of the other side, or a contested one, is wrong data (checked once the world has sides at all).
        else if (zoneSide.size > 0 && raceSide.has(race) && zoneSide.get(z) !== raceSide.get(race)) err(`hero.startZone.${race}`, `"${z}" is ${zoneSide.has(z) ? `${zoneSide.get(z)} territory` : 'contested'}, the race is ${raceSide.get(race)}`);
      }
      // Every race starts somewhere.
      for (const race of raceIds) if (!(race in h.startZone)) err(`hero.startZone.${race}`, 'missing: every race needs a start zone');
    }
  }
};
