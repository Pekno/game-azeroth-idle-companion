import type { ClassSpells, RacialDef, SpellDef, TalentFx, WorldRacials } from '../../src/content/types.ts';
import { classifyEffects } from './talents.ts';
import type { GateSources, Outcome } from './talents.ts';
import type { RawSpell, SpellParser } from './spells.ts';

/*
 * Classic's racials (the config's `racials`, the dump's spell_template): up to 5 per playable race, 29 in all. A PASSIVE goes through the talents'
 * classification gate (`classifyEffects`: the same stat, mod and proc outcomes, the same aura table), with spell_pet_auras for what the owner's pet gets
 * (Command, `to: 'pet'`); what the gate cannot place comes from the HAND TABLE `tools/import-cmangos/racials.json`, keyed by spell id with a checked
 * English `name`: a `world` effect (reputation, the ghost run, rest, a profession's skill) or an `fx` list. An ACTIVE is parsed strict like a class line (its
 * icon required) and its spells join the world's spells, marked `racial`; the sim reads them as one-rank lines of the race's classes.
 * An unplaced effect, a misnamed spell or a spell the dump lacks is an error, collected and thrown once. Pure: everything it reads is passed in.
 */

/** One race's racials in the config: the passives by [name, spell id], the actives by [name, the spell of each power]. */
export interface RacialConfig {
  passive: Array<[string, number]>;
  active: Array<[string, number[]]>;
}

/** An entry of the hand table `racials.json`, keyed by the racial's spell id. */
export interface RacialHandEntry {
  /** The spell's English name: checked against the dump. */
  name: string;
  /** An effect outside the fight; `v` a number, or `"e<idx>"` for the points of the spell's own effect `idx` (0-based). */
  world?: { what: 'rep' | 'ghostSpeed' | 'rest' | 'skill'; misc?: number; v: number | string };
  /** Effects the gate cannot read, written like a talent's hand entry. */
  fx?: TalentFx[];
}

/** What the report says of each racial. */
export interface RacialReport {
  lines: Array<{ race: string; id: number; name: string; kind: 'passive' | 'active'; rows: string[] }>;
}

export interface RacialsOut {
  racials: WorldRacials;
  /** The actives' spells (strict, with their icons), to join `world.spells`. */
  spells: SpellDef[];
  report: RacialReport;
  errors: string[];
}

const WORLD_WHAT: readonly string[] = ['rep', 'ghostSpeed', 'rest', 'skill'];

const outcomeFx = (o: Outcome): { fx: TalentFx[]; note: string } | { why: string } => {
  switch (o.tag) {
    case 'stat': case 'mod': case 'proc': case 'hand': return { fx: o.fx, note: `${o.tag}: ${o.note}` };
    case 'none': case 'handNone': return { why: `no mechanic in the game (${o.code}: ${o.note}): hand table it` };
    case 'pending': return { why: `pending: ${o.text}` };
    case 'bad': return { why: o.why };
  }
};

export interface RacialSources {
  src: GateSources;
  classes: Record<string, ClassSpells>;
  /** spell_pet_auras: the owner's spell → the spells its pet gets. */
  petAuras: ReadonlyMap<number, readonly number[]>;
}

/**
 * Builds the world's racials from the config. `config` keys starting with `//` are notes. `hasIcon` says whether the client has an icon.
 * `sources` is what the gate reads of the dump (spell_affect, spell_proc_event, spell_pet_auras).
 */
export function buildRacials(parser: SpellParser, config: Record<string, RacialConfig | string>, hand: Record<string, RacialHandEntry | string>, hasIcon: (name: string) => boolean, sources: RacialSources): RacialsOut {
  const errors: string[] = [];
  const racials: WorldRacials = {};
  const spells: SpellDef[] = [];
  const report: RacialReport = { lines: [] };
  const handUsed = new Set<string>();
  const seen = new Set<number>();

  /** The icon of a racial's spell, which the client must have. */
  const iconOf = (id: number, where: string): string => {
    const icon = parser.iconOf(id);
    if (!icon || !hasIcon(icon)) {
      errors.push(`${where}: the icon ${icon ? `"${icon}" is not in the client's icons` : 'is not in the client'}`);
      return '';
    }
    return icon;
  };

  for (const [race, entry] of Object.entries(config)) {
    if (race.startsWith('//') || typeof entry === 'string') continue;
    const list: RacialDef[] = (racials[race] = []);

    for (const [name, id] of entry.passive) {
      const where = `racials ${race} / ${name} [spell ${id}]`;
      if (seen.has(id)) errors.push(`${where}: the spell is listed twice`);
      seen.add(id);
      if (!parser.has(id)) {
        errors.push(`${where}: not in spell_template`);
        continue;
      }
      if (parser.name(id) !== name) {
        errors.push(`${where}: the dump's spell ${id} is "${parser.name(id)}", not "${name}"`);
        continue;
      }
      const line = { race, id, name, kind: 'passive' as const, rows: [] as string[] };
      report.lines.push(line);
      const def: RacialDef = { id, name, icon: iconOf(id, where), kind: 'passive' };
      const raw = parser.describe(id);
      const h = hand[String(id)];
      if (h !== undefined && typeof h !== 'string') {
        handUsed.add(String(id));
        if (h.name !== name) errors.push(`${where}: the hand entry says "${h.name}", the racial is "${name}"`);
        if (h.world) {
          const v = typeof h.world.v === 'string' ? handPoints(h.world.v, raw) : h.world.v;
          if (!WORLD_WHAT.includes(h.world.what)) errors.push(`${where}: the hand entry's world.what "${h.world.what}" is not one of ${WORLD_WHAT.join(', ')}`);
          else if (v === undefined) errors.push(`${where}: the hand entry's v "${String(h.world.v)}" names an effect the spell lacks`);
          else def.world = { what: h.world.what, ...(h.world.misc !== undefined ? { misc: h.world.misc } : {}), v };
          line.rows.push(`hand world ${h.world.what}${h.world.misc !== undefined ? ` misc ${h.world.misc}` : ''}: ${String(v)}`);
        }
        if (h.fx?.length) {
          def.fx = h.fx;
          line.rows.push(`hand fx: ${h.fx.map((f) => f.k).join(', ')}`);
        }
        if (!h.world && !h.fx?.length) errors.push(`${where}: the hand entry has neither world nor fx`);
      } else {
        // The spell's own effects through the shared gate; what its pet gets through the pet auras' spells, `to: 'pet'`.
        const petIds = sources.petAuras.get(id);
        const fx: TalentFx[] = [];
        const read = (ranks: RawSpell[], label: string, pet: boolean): void => {
          for (const { idx, outcome } of classifyEffects(parser, ranks, { src: sources.src, classes: sources.classes, cls: '' })) {
            const o = outcomeFx(outcome);
            if ('why' in o) {
              errors.push(`${where}: ${label}e${idx} ${o.why}`);
              line.rows.push(`${label}e${idx} UNCLASSIFIED: ${o.why}`);
              continue;
            }
            fx.push(...o.fx.map((f) => (pet ? { ...f, to: 'pet' as const } : f)));
            line.rows.push(`${label}e${idx} ${o.note}${pet ? ' (to the pet)' : ''}`);
          }
        };
        if (petIds?.length) {
          for (const pid of petIds) {
            if (!parser.has(pid)) errors.push(`${where}: the pet aura ${pid} is not in spell_template`);
            else read([parser.describe(pid)], `pet ${pid} `, true);
          }
        } else read([raw], '', false);
        if (fx.length) def.fx = fx;
      }
      if (!def.fx?.length && !def.world) errors.push(`${where}: no effect the game plays and no hand entry`);
      list.push(def);
    }

    for (const [name, ids] of entry.active) {
      const where = `racials ${race} / ${name} [spells ${ids.join(', ')}]`;
      const line = { race, id: ids[0], name, kind: 'active' as const, rows: [] as string[] };
      report.lines.push(line);
      const defs: SpellDef[] = [];
      for (const id of ids) {
        if (seen.has(id)) errors.push(`${where}: the spell ${id} is listed twice`);
        seen.add(id);
        if (!parser.has(id)) {
          errors.push(`${where}: the spell ${id} is not in spell_template`);
          continue;
        }
        if (parser.name(id) !== name) {
          errors.push(`${where}: the dump's spell ${id} is "${parser.name(id)}", not "${name}"`);
          continue;
        }
        try {
          const d = parser.parse(id, { strict: true, icon: true })!;
          if (d.icon && !hasIcon(d.icon)) throw new Error(`the icon "${d.icon}" is not in the client's icons`);
          d.line = name;
          d.rank = 1;
          d.racial = true;
          defs.push(d);
          line.rows.push(`spell ${id}: ${d.power}, ${d.effects.map((e) => e.kind).join(', ')}`);
        } catch (e) {
          errors.push(`${where}: the spell ${id} does not parse strict: ${(e as Error).message.replace(/^spell \d+ /, '')}`);
          line.rows.push(`spell ${id} UNPARSED: ${(e as Error).message}`);
        }
      }
      if (!defs.length) continue;
      const powers = defs.map((d) => d.power);
      if (new Set(powers).size !== powers.length) errors.push(`${where}: two spells of the same power (${powers.join(', ')})`);
      spells.push(...defs);
      list.push({ id: ids[0], name, icon: defs[0].icon ?? '', kind: 'active', spells: defs.map((d) => d.id) });
    }
  }

  for (const k of Object.keys(hand)) {
    if (k.startsWith('//')) continue;
    if (!/^\d+$/.test(k)) errors.push(`racials.json: the key "${k}" is not a spell id`);
    else if (!handUsed.has(k)) errors.push(`racials.json: the entry ${k} (${typeof hand[k] === 'string' ? hand[k] : (hand[k] as RacialHandEntry).name}) matches no passive of the config`);
  }
  return { racials, spells, report, errors };
}

/** The points of a spell's own effect `e<idx>` (the die's minimum), undefined when it has none. */
function handPoints(ref: string, raw: RawSpell): number | undefined {
  const m = /^e(\d)$/.exec(ref);
  return m ? raw.effects.find((e) => e.idx === Number(m[1]))?.min : undefined;
}

/** The report's « Racials » lines: each race's racials and each effect's outcome. */
export function formatRacialReport(r: RacialReport): string[] {
  const out: string[] = [];
  let race = '';
  for (const l of r.lines) {
    if (l.race !== race) out.push(`${(race = l.race)}:`);
    out.push(`  ${l.name} (${l.kind}, spell ${l.id})`);
    for (const row of l.rows) out.push(`    ${row}`);
  }
  return out;
}
