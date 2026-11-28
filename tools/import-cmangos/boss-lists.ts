import type { CreatureCast, SpellEffectDef } from '../../src/content/types.ts';

/*
 * The written boss lists (tools/import-cmangos/bosses/*.json, one file per instance): what each boss casts and when, transcribed
 * from CMaNGOS's scripts and database lists, for the bosses the dump has no timers for. Pure: the files are passed in already
 * parsed (index.ts reads them), the world's facts through `BossCtx`. The check is strict, each error naming the file, the boss and
 * the cast; in lenient mode (`onFail` records instead of throwing) a failing cast is dropped and the rest goes on.
 */

/** A file of the folder, parsed. */
export interface BossFile {
  file: string;
  data: unknown;
}

/** What the lists are checked against. */
export interface BossCtx {
  /** Whether the entry is a boss of a dungeon or a raid of the world. */
  isBoss: (entry: number) => boolean;
  /** The creature's name in the dump, undefined when it has no creature_template. */
  creatureName: (entry: number) => string | undefined;
  /** The spell's name in spell_template, undefined when the dump lacks the spell. */
  spellName: (id: number) => string | undefined;
  /** Whether the spell parses to at least one effect the fight plays. */
  fights: (id: number) => boolean;
}

/** One boss of the written lists. */
export interface ListedBoss {
  file: string;
  entry: number;
  name: string;
  /** The casts that passed the checks (in the file's order); null when the boss is declared silent. */
  casts: CreatureCast[] | null;
  /** Why a silent boss casts nothing. */
  silent?: string;
  /** BossDef.startHp: the percent of its life it is pulled at, from its script (1..100). */
  startHp?: number;
  /** BossDef.awayMs: how long after the pull it stays away, from its script. */
  awayMs?: number;
  /**
   * The spells its encounter's script casts (src/sim/combat/boss-scripts: a weakness of Ossirian's crystals, Yauj's Brood), not on a timer: each in
   * the dump under that name and parsing to an effect the fight plays, so the world keeps it (and what it summons).
   */
  scripted?: number[];
  /** How many creatures a scripted spell's script summons each time (spell id → n), set on the spell's add summons by `applySummonCounts`. */
  counts?: Record<number, number>;
}

const TARGETS: readonly string[] = ['self', 'victim', 'ally', 'random', 'other', 'ranged', 'melee', 'hateful'];
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const whole = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const range = (x: unknown, max = Infinity): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => whole(v) && v >= 0 && v <= max) && x[0] <= x[1];

/** Checks one cast; returns the cast or the reason it fails. */
function checkCast(c: unknown, ctx: BossCtx): CreatureCast | string {
  if (!isObj(c)) return 'expected an object';
  if (!whole(c.spell) || c.spell < 1) return 'expected a spell id';
  const dumpName = ctx.spellName(c.spell);
  if (dumpName === undefined) return 'the spell is not in spell_template';
  if (c.name !== dumpName) return `its name is "${String(c.name)}", the dump's is "${dumpName}"`;
  if (!ctx.fights(c.spell)) return 'the spell parses to no effect the fight plays: move it to "left"';
  if (!range(c.initial)) return 'expected initial as [min, max] ms, whole, min <= max';
  if (c.once != null && c.once !== true) return 'once must be true or absent';
  if (c.once !== true && !range(c.repeat)) return 'expected repeat as [min, max] ms (required unless once)';
  if (c.repeat != null && !range(c.repeat)) return 'expected repeat as [min, max] ms, whole, min <= max';
  if (c.weight != null && !(whole(c.weight) && c.weight >= 0)) return 'expected a whole weight of 0 or more';
  if (c.availability != null && !(whole(c.availability) && c.availability >= 1 && c.availability <= 100)) return 'expected an availability percent from 1 to 100';
  if (c.hp != null && !range(c.hp, 100)) return 'expected hp as [min, max] percents within 0..100';
  if (typeof c.target !== 'string' || !TARGETS.includes(c.target)) return `unknown target "${String(c.target)}" (${TARGETS.join(', ')})`;
  if (c.pick != null && !(typeof c.pick === 'string' && c.pick.length)) return 'pick must be a non-empty group name';
  if (c.ifMissing != null && c.ifMissing !== true) return 'ifMissing must be true or absent';
  if (c.outOfReach != null && c.outOfReach !== true) return 'outOfReach must be true or absent';
  if (c.top != null && !(whole(c.top) && c.top >= 1)) return 'expected top as a whole number of 1 or more';
  if (c.top != null && c.target !== 'hateful') return "top belongs to the hateful target (the units of the threat list it picks among)";
  return {
    spell: c.spell,
    initial: c.initial as [number, number],
    repeat: (c.repeat as [number, number] | undefined) ?? [0, 0],
    weight: (c.weight as number | undefined) ?? 0,
    ...(c.availability != null && c.availability < 100 ? { availability: c.availability as number } : {}),
    target: c.target as CreatureCast['target'],
    ...(c.pick != null ? { pick: c.pick as string } : {}),
    ...(c.hp != null ? { hp: c.hp as [number, number] } : {}),
    ...(c.once === true ? { once: true as const } : {}),
    ...(c.ifMissing === true ? { ifMissing: true as const } : {}),
    ...(c.top != null ? { top: c.top as number } : {}),
    ...(c.outOfReach === true ? { outOfReach: true as const } : {}),
  };
}

/**
 * Loads the files. `onFail` gets each failure's message (`file: boss <entry> <name>: cast <spell> <name>: reason`); it throws
 * in strict mode, and a lenient one returns, so the failing cast (or boss) is dropped and the next is checked.
 */
export function loadBossLists(files: readonly BossFile[], ctx: BossCtx, onFail: (message: string) => void): Map<number, ListedBoss> {
  const out = new Map<number, ListedBoss>();
  for (const { file, data } of files) {
    if (!isObj(data) || typeof data.instance !== 'string' || !Array.isArray(data.bosses)) {
      onFail(`${file}: expected { instance, bosses: [...] }`);
      continue;
    }
    for (const b of data.bosses as unknown[]) {
      if (!isObj(b) || !whole(b.entry)) {
        onFail(`${file}: a boss without a whole "entry"`);
        continue;
      }
      const at = `${file}: boss ${b.entry} ${String(b.name)}`;
      if (!ctx.isBoss(b.entry)) {
        onFail(`${at}: not a boss of a dungeon or a raid of the world`);
        continue;
      }
      const dump = ctx.creatureName(b.entry);
      if (b.name !== dump) {
        onFail(`${at}: the creature's name in the dump is "${String(dump)}"`);
        continue;
      }
      const had = out.get(b.entry);
      if (had) {
        onFail(`${at}: already listed in ${had.file}`);
        continue;
      }
      if (b.startHp != null && !(whole(b.startHp) && b.startHp >= 1 && b.startHp <= 100)) {
        onFail(`${at}: expected startHp as a whole percent from 1 to 100`);
        continue;
      }
      if (b.awayMs != null && !(whole(b.awayMs) && b.awayMs > 0)) {
        onFail(`${at}: expected awayMs as a whole number of ms above 0`);
        continue;
      }
      const hasCasts = b.casts != null;
      const hasSilent = b.silent != null;
      if (hasCasts === hasSilent) {
        onFail(`${at}: expected either "casts" (non-empty) or "silent" (a reason)`);
        continue;
      }
      if (hasSilent) {
        if (typeof b.silent !== 'string' || !b.silent.trim()) onFail(`${at}: "silent" must be a reason`);
        else out.set(b.entry, { file, entry: b.entry, name: b.name as string, casts: null, silent: b.silent, ...(b.startHp != null ? { startHp: b.startHp as number } : {}), ...(b.awayMs != null ? { awayMs: b.awayMs as number } : {}) });
        continue;
      }
      if (!Array.isArray(b.casts) || !b.casts.length) {
        onFail(`${at}: "casts" must be a non-empty list (a boss that casts nothing is "silent")`);
        continue;
      }
      // The spells the encounter's script casts: checked like a cast's spell, kept by id.
      const scripted: number[] = [];
      const counts: Record<number, number> = {};
      if (b.scripted != null) {
        if (!Array.isArray(b.scripted)) onFail(`${at}: "scripted" must be a list of { spell, name, why, n? }`);
        else for (const x of b.scripted as unknown[]) {
          if (!isObj(x) || !whole(x.spell)) { onFail(`${at}: scripted: expected { spell, name, why, n? }`); continue; }
          const dumpName = ctx.spellName(x.spell);
          if (dumpName === undefined) onFail(`${at}: scripted ${x.spell}: the spell is not in spell_template`);
          else if (x.name !== dumpName) onFail(`${at}: scripted ${x.spell}: its name is "${String(x.name)}", the dump's is "${dumpName}"`);
          else if (typeof x.why !== 'string' || !x.why.trim()) onFail(`${at}: scripted ${x.spell}: "why" must say what the script does with it`);
          else if (!ctx.fights(x.spell)) onFail(`${at}: scripted ${x.spell} ${dumpName}: the spell parses to no effect the fight plays`);
          else if (x.n !== undefined && !(whole(x.n) && x.n >= 1)) onFail(`${at}: scripted ${x.spell}: expected n as a whole count of 1 or more`);
          else {
            scripted.push(x.spell);
            if (x.n !== undefined) counts[x.spell] = x.n as number;
          }
        }
      }
      const casts: CreatureCast[] = [];
      (b.casts as unknown[]).forEach((raw, i) => {
        const r = checkCast(raw, ctx);
        if (typeof r === 'string') {
          const c = isObj(raw) ? `${String(raw.spell)} ${String(raw.name)}` : `#${i}`;
          onFail(`${at}: cast ${c}: ${r}`);
        } else casts.push(r);
      });
      out.set(b.entry, { file, entry: b.entry, name: b.name as string, casts, ...(b.startHp != null ? { startHp: b.startHp as number } : {}), ...(b.awayMs != null ? { awayMs: b.awayMs as number } : {}), ...(scripted.length ? { scripted } : {}), ...(Object.keys(counts).length ? { counts } : {}) });
    }
  }
  return out;
}

/**
 * Sets the script's count on the add summons of the spells the boss lists give an `n`. A spell with no add summon (or not parsed) is a failure:
 * the count would land nowhere.
 */
export function applySummonCounts(
  parsed: Map<number, { name: string; effects: SpellEffectDef[] }>,
  listed: Map<number, ListedBoss>,
  onFail: (message: string) => void,
): void {
  for (const b of listed.values()) {
    for (const [key, n] of Object.entries(b.counts ?? {})) {
      const spell = Number(key);
      const adds = (parsed.get(spell)?.effects ?? []).filter((e): e is Extract<SpellEffectDef, { kind: 'summon' }> => e.kind === 'summon' && e.what === 'add');
      if (!adds.length) onFail(`${b.file}: boss ${b.entry} ${b.name}: scripted ${spell}: n given but the spell summons no add`);
      for (const e of adds) e.n = n;
    }
  }
}
