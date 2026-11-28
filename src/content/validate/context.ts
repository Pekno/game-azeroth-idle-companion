import { SCHOOLS } from '../types.ts';

/*
 * What the validators share (../validate.ts runs them in order): the content being checked, the error list, the predicates, and the
 * maps and sets a validator fills in for the ones after it (the classes' ids, the items, the loot tables, the creatures…). A field
 * stays at its empty value until the validator that computes it has run, so a validator reads only what the ones before it publish.
 */

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isStrList = (v: unknown, min = 1): v is string[] =>
  Array.isArray(v) && v.length >= min && v.every((x) => typeof x === 'string');

export const nonNeg = (v: unknown): v is number => isNum(v) && v >= 0;
export const whole = (v: unknown): v is number => isNum(v) && Number.isInteger(v);
export const school = (v: unknown): boolean => (SCHOOLS as readonly unknown[]).includes(v);
export const power = (v: unknown): boolean => v === 'mana' || v === 'rage' || v === 'energy' || v === 'focus';
export const side = (v: unknown): boolean => ['self', 'enemy', 'ally', 'party', 'enemies', 'pet', 'owner'].includes(v as string);

export const effectsOf = (s: Obj): Obj[] => (Array.isArray(s.effects) ? (s.effects.filter(isObj) as Obj[]) : []);

export interface Ctx {
  /** The messages so far, in the order the validators found them. */
  errors: string[];
  err: (path: string, what: string) => void;
  /** The content being checked (an object: validateContent returns early otherwise). */
  p: Obj;
  /* --- filled in by the validator that computes them --- */
  classes: Obj;
  classIds: Set<string>;
  /** The classes a hero can be (those with a `hero` block). */
  playable: Set<string>;
  factionIds: Set<string>;
  raceIds: Set<string>;
  raceSide: Map<string, string>;
  npcRaceIds: Set<string>;
  raceDefs: Obj[];
  items: Obj;
  tables: Obj;
  /** The creatures' combat sheets (npc:<entry>) and the spells. */
  creatures: Obj;
  spells: Obj;
  reps: Obj;
  /** The sides' cities: each held by one side at most. */
  heldBy: Map<string, string>;
  zoneIds: Set<string>;
  /** The zones' territory (those with a `side`; the others are contested). */
  zoneSide: Map<string, string>;
  groupIds: Set<number>;
  /** The spells that are a gathering profession's cast. */
  gathering: Set<number>;
  /** The classes' spells, by class, and each playable class's line names. */
  cs: Obj;
  lineNames: Map<string, Set<string>>;
  demons: Obj;
  /* --- helpers that read the fields above when called --- */
  knownClass: (path: string, list: unknown) => void;
  ability: (path: string, a: unknown) => void;
  /** The classes a race can play (all the playable ones when it doesn't say). */
  playsOf: (r: Obj) => string[];
  /** The ranks' spells of a class's (or a demon's) line. */
  spellAt: (c: Obj, line: string) => Obj[];
}

/** One block of checks: reads the context, reports with `ctx.err`, publishes what the later ones need. */
export type Validator = (ctx: Ctx) => void;

export function createContext(p: Obj): Ctx {
  const errors: string[] = [];
  const ctx: Ctx = {
    errors,
    err: (path, what) => void errors.push(`${path}: ${what}`),
    p,
    classes: {},
    classIds: new Set(),
    playable: new Set(),
    factionIds: new Set(),
    raceIds: new Set(),
    raceSide: new Map(),
    npcRaceIds: new Set(),
    raceDefs: [],
    items: {},
    tables: {},
    creatures: {},
    spells: {},
    reps: {},
    heldBy: new Map(),
    zoneIds: new Set(),
    zoneSide: new Map(),
    groupIds: new Set(),
    gathering: new Set(),
    cs: {},
    lineNames: new Map(),
    demons: {},
    knownClass: (path, list) => {
      if (!isStrList(list)) return ctx.err(path, 'expected a non-empty list of class ids');
      for (const c of list) if (!ctx.classIds.has(c)) ctx.err(path, `unknown class "${c}"`);
    },
    ability: (path, a) => {
      if (!isObj(a) || !isStr(a.icon) || !isStr(a.name) || !isStr(a.desc)) ctx.err(path, 'expected { icon, name, desc }');
    },
    playsOf: (r) => (isStrList(r.classes) ? r.classes : [...ctx.playable]),
    spellAt: (c, line) => {
      const l = (Array.isArray(c.lines) ? c.lines : []).find((x) => isObj(x) && x.line === line);
      return (isObj(l) && Array.isArray(l.ranks) ? l.ranks : []).map((r) => (isObj(r) ? ctx.spells[String(r.id)] : undefined)).filter(isObj) as Obj[];
    },
  };
  return ctx;
}
