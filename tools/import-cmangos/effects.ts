import type { ItemCombat, ItemSuffixDef, MagicSchool, StatBonus } from '../../src/sim/types.ts';
import type { Table } from '../lib/item-icons.ts';
import type { Value } from './sql.ts';

/*
 * What an item's spells and random suffixes say, as the tooltip's French lines. The dump gives an item `spellid_1..5` with a
 * `spelltrigger_n` (0 use, 1 equip, 2 chance on hit); a spell's auras (spell_template: Effect 6 = apply aura) are named by
 * `EffectApplyAuraName`, with the value in `EffectBasePoints` (+ its dice, as the food and drink code reads it) and what it
 * applies to in `EffectMiscValue`. The random suffixes (« of the Monkey ») are item_enchantment_template (the item's
 * RandomProperty → its suffixes, with a chance) → the client's ItemRandomProperties (a name and five enchantments) →
 * SpellItemEnchantment (type 3 = an equip spell, which carries the stat; 2 = weapon damage, 4 = armor). A table-driven
 * formatter: the auras it knows are lines (stats go to the stats), the rest are named by their spell, in English like Classic's own
 * names, and counted for the report. Display only: none of it feeds the sim's score.
 */

/** The columns of spell_template the formatter reads (build.ts's Cols). */
export interface SpellCols {
  rows: Value[][];
  num(row: Value[], col: string): number;
  str(row: Value[], col: string): string;
}

/** The suffix a template rolls on a drop (src/sim/types.ts Item.suffixes). */
export type SuffixDef = ItemSuffixDef;

/** SPELL_AURA_MOD_STAT's misc value → the game's stat name. */
const STAT_OF_MISC: Record<number, string> = { 0: 'Force', 1: 'Agilité', 2: 'Endurance', 3: 'Intelligence', 4: 'Esprit' };
/** The item stat codes (item_template stat_type, SpellItemEnchantment type 5's arg). */
const STAT_OF_CODE: Record<number, string> = { 3: 'Agilité', 4: 'Force', 5: 'Intelligence', 6: 'Esprit', 7: 'Endurance' };

/** Spell schools (a mask in the auras' misc value, a number in a spell's School): the name and « de <école> ». */
const SCHOOLS: Array<[number, string, string]> = [
  [1, 'Physique', 'de Physique'],
  [2, 'Sacré', 'de Sacré'],
  [4, 'Feu', 'de Feu'],
  [8, 'Nature', 'de Nature'],
  [16, 'Givre', 'de Givre'],
  [32, 'Ombre', 'd’Ombre'],
  [64, 'Arcane', 'd’Arcane'],
];
const ALL_MAGIC = 126;
/** « de Feu », « d’Ombre »: a mask's schools after « sorts »; several read « de Feu et Givre ». */
const ofSchools = (mask: number): string => {
  const one = SCHOOLS.find(([bit]) => bit === mask);
  return one ? one[2] : `de ${schoolNames(mask)}`;
};
/** « Feu », « Feu et Givre »: the schools of a mask. */
const schoolNames = (mask: number): string => {
  const n = SCHOOLS.filter(([bit]) => mask & bit).map(([, name]) => name);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} et ${n[n.length - 1]}` : (n[0] ?? '');
};

/** « résistance <au Feu> »: a school's resistance, by its mask bit. */
const RESIST: Record<number, string> = { 2: 'au Sacré', 4: 'au Feu', 8: 'à la Nature', 16: 'au Givre', 32: 'à l’Ombre', 64: 'à l’Arcane' };

/** item_template's own resistance columns, by school bit. */
const RESIST_COLS: Array<[string, number]> = [['holy_res', 2], ['fire_res', 4], ['nature_res', 8], ['frost_res', 16], ['shadow_res', 32], ['arcane_res', 64]];
/** An item template's flat resistances (« +10 à la résistance au Feu »), the lines its tooltip starts with. */
export const resistanceLines = (res: (col: string) => number): string[] =>
  RESIST_COLS.flatMap(([col, bit]) => (res(col) > 0 ? [`+${res(col)} à la résistance ${RESIST[bit]}`] : []));

/** Skills (the aura's misc value is a SkillLine id). */
const SKILLS: Record<number, string> = {
  43: 'Épées', 44: 'Haches', 45: 'Arcs', 46: 'Armes à feu', 54: 'Masses', 55: 'Épées à deux mains', 95: 'Défense',
  136: 'Bâtons', 160: 'Masses à deux mains', 162: 'Mains nues', 172: 'Haches à deux mains', 173: 'Dagues', 176: 'Armes de jet',
  226: 'Arbalètes', 228: 'Baguettes', 229: 'Armes d’hast', 356: 'Pêche', 393: 'Dépeçage',
};

/** Creature types (the aura's misc value is a mask of 1 << (type - 1)): the plural. */
const CREATURES = ['bêtes', 'draconiens', 'démons', 'élémentaires', 'géants', 'morts-vivants', 'humanoïdes', 'bestioles', 'mécaniques'];
const creatures = (mask: number): string => {
  const n = CREATURES.filter((_, i) => mask & (1 << i));
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} et ${n[n.length - 1]}` : (n[0] ?? '');
};

/** One apply-aura effect of a spell. */
interface Aura {
  aura: number;
  /** The real value: base points plus the dice (at least 1), as the genre's tooltips show it. */
  v: number;
  misc: number;
  amp: number;
  trigger: number;
}

/** What a spell comes to: stats (an enchantment's), tooltip lines, the numbers the fight plays, the aura types nothing in this table names. */
export interface Described {
  stats: StatBonus[];
  lines: string[];
  /** The numbers behind the lines (attack and spell power, healing, mp5, hit, crit, dodge, parry, block, defense, resistances). */
  combat: ItemCombat;
  unmapped: number[];
}

/** The magic schools of a school mask (2 holy … 64 arcane), by name. */
const MAGIC_BITS: Array<[number, MagicSchool]> = [[2, 'holy'], [4, 'fire'], [8, 'nature'], [16, 'frost'], [32, 'shadow'], [64, 'arcane']];

/** An item template's flat resistances as combat numbers, by school. */
export const resistanceNumbers = (res: (col: string) => number): Partial<Record<MagicSchool, number>> => {
  const out: Partial<Record<MagicSchool, number>> = {};
  for (const [col, bit] of RESIST_COLS) {
    const school = MAGIC_BITS.find(([b]) => b === bit)?.[1];
    if (school && res(col) > 0) out[school] = res(col);
  }
  return out;
};

/** Adds `v` to a flat number of an item's combat sheet. */
function addTo(c: ItemCombat, key: 'ap' | 'rap' | 'sp' | 'healing' | 'mp5' | 'hit' | 'crit' | 'spellHit' | 'spellCrit' | 'dodge' | 'parry' | 'block' | 'blockValue' | 'defense', v: number): void {
  c[key] = (c[key] ?? 0) + v;
}

/** Adds `v` to the bonus of every magic school in the mask (`sp` when the mask is all of them), in `spBySchool` or `resist`. */
function addSchools(c: ItemCombat, mask: number, v: number, into: 'sp' | 'resist'): void {
  if (into === 'sp' && (mask & ALL_MAGIC) === ALL_MAGIC) {
    addTo(c, 'sp', v);
    return;
  }
  for (const [bit, school] of MAGIC_BITS) {
    if (!(mask & bit)) continue;
    const m = (into === 'sp' ? (c.spBySchool ??= {}) : (c.resist ??= {})) as Partial<Record<MagicSchool, number>>;
    m[school] = (m[school] ?? 0) + v;
  }
}

const EQUIP = 'Équipé : ';

export class SpellBook {
  private spells = new Map<number, Value[]>();
  private t: SpellCols;
  constructor(t: SpellCols) {
    this.t = t;
    for (const r of t.rows) this.spells.set(t.num(r, 'Id'), r);
  }

  private row(id: number): Value[] {
    const r = this.spells.get(id);
    if (!r) throw new Error(`spell ${id} is not in spell_template`);
    return r;
  }

  /** The spell's English name (Classic's own). */
  name(id: number): string {
    const n = this.t.str(this.row(id), 'SpellName').trim();
    if (!n) throw new Error(`spell ${id} has no name`);
    return n;
  }

  /** The apply-aura effects of a spell. */
  private auras(r: Value[]): Aura[] {
    const out: Aura[] = [];
    for (let j = 1; j <= 3; j++) {
      const aura = this.t.num(r, `EffectApplyAuraName${j}`);
      if (this.t.num(r, `Effect${j}`) !== 6 || !aura) continue;
      out.push({
        aura,
        v: this.t.num(r, `EffectBasePoints${j}`) + Math.max(1, this.t.num(r, `EffectBaseDice${j}`)),
        misc: this.t.num(r, `EffectMiscValue${j}`),
        amp: this.t.num(r, `EffectAmplitude${j}`),
        trigger: this.t.num(r, `EffectTriggerSpell${j}`),
      });
    }
    return out;
  }

  /**
   * An equip spell (or an enchantment's) as lines: « Équipé : … » for most, a bare « +10 à la résistance au Feu » for resistances,
   * and for an enchantment (`stats`) a stat aura is a stat bonus. An aura with no line here makes « Équipé : <spell name>. ».
   */
  describe(id: number, stats: boolean): Described {
    const r = this.row(id);
    const left = this.auras(r);
    const out: Described = { stats: [], lines: [], combat: {}, unmapped: [] };
    const c = out.combat;
    const school = this.t.num(r, 'School');
    const take = (aura: number, v?: number, misc?: number): Aura | undefined => {
      const i = left.findIndex((a) => a.aura === aura && (v === undefined || a.v === v) && (misc === undefined || a.misc === misc));
      return i < 0 ? undefined : left.splice(i, 1)[0];
    };
    const line = (s: string): void => void out.lines.push(`${EQUIP}${s}`);
    const bare = (s: string): void => void out.lines.push(s);
    while (left.length) {
      const a = left.shift()!;
      const { aura, v, misc } = a;
      const abs = Math.abs(v);
      switch (aura) {
        case 29: {
          // MOD_STAT: one stat, or (-1) all of them.
          const stat = STAT_OF_MISC[misc];
          if (stats && stat) out.stats.push({ stat, v });
          else if (stat) line(`Augmente votre ${stat} de ${v}.`);
          else if (misc === -1) line(`Augmente toutes vos caractéristiques de ${v}.`);
          else out.unmapped.push(aura);
          break;
        }
        case 13: {
          // MOD_DAMAGE_DONE: with the same healing on all magic, « dégâts et soins ».
          if (misc === ALL_MAGIC && take(135, v)) {
            line(`Augmente les dégâts et les soins produits par les sorts et effets magiques de ${v} au maximum.`);
            addTo(c, 'healing', v);
            addSchools(c, misc, v, 'sp');
          } else if (misc === ALL_MAGIC) {
            line(`Augmente les dégâts infligés par les sorts et effets magiques de ${v} au maximum.`);
            addSchools(c, misc, v, 'sp');
          } else if (schoolNames(misc)) {
            line(`Augmente les dégâts infligés par les sorts ${ofSchools(misc)} de ${v} au maximum.`);
            addSchools(c, misc, v, 'sp');
          } else out.unmapped.push(aura);
          break;
        }
        case 135: line(`Augmente les soins prodigués par les sorts et effets de ${v} au maximum.`); addTo(c, 'healing', v); break;
        case 99:
          if (take(124, v)) addTo(c, 'rap', v);
          line(`+${v} à la puissance d’attaque.`);
          addTo(c, 'ap', v);
          break;
        case 124: line(`+${v} à la puissance d’attaque à distance.`); addTo(c, 'rap', v); break;
        case 102:
          if (!creatures(misc)) out.unmapped.push(aura);
          else {
            const ranged = take(131, v, misc);
            line(`+${v} à la puissance d’attaque${ranged ? '' : ' en mêlée'} contre les ${creatures(misc)}.`);
          }
          break;
        case 131: line(`+${v} à la puissance d’attaque à distance contre les ${creatures(misc)}.`); break;
        case 59: line(`Augmente les dégâts infligés aux ${creatures(misc)} de ${v}.`); break;
        case 85: line(`Rend ${v} points de mana toutes les 5 sec.`); if (misc === 0) addTo(c, 'mp5', v); break;
        case 161: line(`Rend ${v} points de vie toutes les 5 sec.`); break;
        case 8: a.amp ? line(`Rend ${v} points de vie toutes les ${a.amp / 1000} sec.`) : out.unmapped.push(aura); break;
        case 52: line(`Augmente vos chances d’infliger un coup critique de ${v} %.`); addTo(c, 'crit', v); break;
        case 57:
        case 71: line(`Augmente vos chances d’infliger un coup critique avec les sorts de ${v} %.`); addTo(c, 'spellCrit', v); break;
        case 54: line(`Augmente vos chances de toucher de ${v} %.`); addTo(c, 'hit', v); break;
        case 55: line(`Augmente vos chances de toucher avec les sorts de ${v} %.`); addTo(c, 'spellHit', v); break;
        case 49: line(`Augmente vos chances d’esquiver une attaque de ${v} %.`); addTo(c, 'dodge', v); break;
        case 47: line(`Augmente vos chances de parer une attaque de ${v} %.`); addTo(c, 'parry', v); break;
        case 51: line(`Augmente vos chances de bloquer une attaque avec un bouclier de ${v} %.`); addTo(c, 'block', v); break;
        case 158: line(`Augmente la valeur de blocage de votre bouclier de ${v}.`); addTo(c, 'blockValue', v); break;
        case 123: line(`Diminue les résistances magiques des cibles de vos sorts de ${abs}.`); break;
        case 31: line(`Augmente la vitesse de déplacement de ${v} %.`); break;
        case 30: {
          const skill = SKILLS[misc];
          if (!skill) out.unmapped.push(aura);
          else {
            line(misc === 95 ? `Défense augmentée de +${v}.` : `Compétence ${skill} augmentée de +${v}.`);
            if (misc === 95) addTo(c, 'defense', v);
          }
          break;
        }
        case 22:
          // MOD_RESISTANCE: armor (1) or schools.
          if (misc === 1) {
            bare(`+${v} à l’armure`);
            (c.resist ??= {}).armor = (c.resist.armor ?? 0) + v;
          } else if (misc === ALL_MAGIC) {
            bare(`+${v} à toutes les résistances`);
            addSchools(c, misc, v, 'resist');
          } else if (RESIST[misc]) {
            bare(`+${v} à la résistance ${RESIST[misc]}`);
            addSchools(c, misc, v, 'resist');
          } else out.unmapped.push(aura);
          break;
        case 15: line(`Renvoie ${v} points de dégâts${school ? ` ${SCHOOLS.find(([bit]) => bit === 1 << school)?.[2] ?? ''}` : ''} aux attaquants.`); break;
        case 42: {
          // PROC_TRIGGER_SPELL: named by the spell it casts.
          if (a.trigger) bare(`Chances quand vous touchez : ${this.name(a.trigger)}`);
          else out.unmapped.push(aura);
          break;
        }
        default: out.unmapped.push(aura);
      }
    }
    if (out.unmapped.length) out.lines.push(`${EQUIP}${this.name(id)}.`);
    return out;
  }

  /** The tooltip lines of an item's spells (use, equip, chance on hit), the numbers of its equip spells and the aura types left unmapped. */
  itemLines(spells: Array<{ id: number; trigger: number }>): { lines: string[]; unmapped: number[]; combat: ItemCombat } {
    const lines: string[] = [];
    const unmapped: number[] = [];
    const combat: ItemCombat = {};
    for (const { id, trigger } of spells) {
      if (trigger === 1) {
        const d = this.describe(id, false);
        lines.push(...d.lines);
        unmapped.push(...d.unmapped);
        mergeCombat(combat, d.combat);
      } else if (trigger === 0) lines.push(`Utiliser : ${this.name(id)}`);
      else if (trigger === 2) lines.push(`Chances quand vous touchez : ${this.name(id)}`);
      else throw new Error(`spell ${id}: spelltrigger ${trigger} is not one the importer knows (0 use, 1 equip, 2 chance on hit)`);
    }
    return { lines: [...new Set(lines)], unmapped, combat };
  }
}

/** Adds an equip spell's numbers to the item's. */
export function mergeCombat(into: ItemCombat, from: ItemCombat): void {
  for (const [k, v] of Object.entries(from)) {
    if (typeof v === 'number') (into as Record<string, number>)[k] = ((into as Record<string, number | undefined>)[k] ?? 0) + v;
    else if (v) {
      const m = ((into as Record<string, Record<string, number>>)[k] ??= {});
      for (const [s, n] of Object.entries(v as Record<string, number>)) m[s] = (m[s] ?? 0) + n;
    }
  }
}

/** The client's two tables and the dump's, read into the random suffixes of each RandomProperty. */
export class Suffixes {
  private props = new Map<string, Table['rows'][number]>();
  private enchants = new Map<string, Table['rows'][number]>();
  private byEntry = new Map<number, Array<{ ench: number; chance: number }>>();
  private book: SpellBook;
  /** The enchantments' unmapped aura types, for the report. */
  readonly unmapped: number[] = [];
  /** The world's suffixes (« suffix:<ItemRandomProperties id> », each once) and pools (« pool:<RandomProperty> » → [suffix, weight]). */
  readonly defs: Record<string, ItemSuffixDef> = {};
  readonly pools: Record<string, Array<[string, number]>> = {};
  constructor(
    book: SpellBook,
    templates: { rows: Value[][]; num(row: Value[], col: string): number },
    properties: Table,
    enchantments: Table,
  ) {
    this.book = book;
    const need = (t: Table, name: string, cols: string[]): void => {
      const lacking = cols.filter((c) => !t.columns.includes(c));
      if (lacking.length) throw new Error(`The ${name} table has no ${lacking.join(', ')} column.`);
    };
    need(properties, 'ItemRandomProperties', ['ID', 'Name_lang', 'Enchantment']);
    need(enchantments, 'SpellItemEnchantment', ['ID', 'Name_lang', 'Effect', 'EffectPointsMin', 'EffectArg']);
    for (const r of properties.rows) this.props.set(r.ID, r);
    for (const r of enchantments.rows) this.enchants.set(r.ID, r);
    for (const r of templates.rows) {
      const entry = templates.num(r, 'entry');
      const list = this.byEntry.get(entry) ?? [];
      list.push({ ench: templates.num(r, 'ench'), chance: templates.num(r, 'chance') });
      this.byEntry.set(entry, list);
    }
  }

  /**
   * The pool of an item with this RandomProperty (« pool:<RandomProperty> »): each suffix it can roll, with the dump's chance
   * as its weight. The pool and its suffixes are registered once, however many items share them.
   */
  of(randomProperty: number, item: number): string {
    const id = `pool:${randomProperty}`;
    if (this.pools[id]) return id;
    const rows = this.byEntry.get(randomProperty);
    if (!rows?.length) throw new Error(`item ${item}: RandomProperty ${randomProperty} has no row in item_enchantment_template`);
    this.pools[id] = rows.map(({ ench, chance }) => [this.define(ench, item), chance]);
    return id;
  }

  private define(ench: number, item: number): string {
    const key = `suffix:${ench}`;
    if (this.defs[key]) return key;
    {
      const p = this.props.get(String(ench));
      if (!p) throw new Error(`item ${item}: the random property ${ench} is not in the client's ItemRandomProperties`);
      const stats: StatBonus[] = [];
      const effects: string[] = [];
      for (const eid of p.Enchantment.split(',').map(Number).filter((n) => n > 0)) {
        const e = this.enchants.get(String(eid));
        if (!e) throw new Error(`random property ${ench}: the enchantment ${eid} is not in the client's SpellItemEnchantment`);
        const type = e.Effect.split(',').map(Number);
        const min = e.EffectPointsMin.split(',').map(Number);
        const arg = e.EffectArg.split(',').map(Number);
        type.forEach((t, i) => {
          if (!t) return;
          if (t === 3) {
            const d = this.book.describe(arg[i], true);
            for (const s of d.stats) addStat(stats, s);
            effects.push(...d.lines);
            this.unmapped.push(...d.unmapped);
          } else if (t === 5 && STAT_OF_CODE[arg[i]]) addStat(stats, { stat: STAT_OF_CODE[arg[i]], v: min[i] });
          else if (t === 2) effects.push(`+${min[i]} aux dégâts`);
          else if (t === 4 && arg[i] === 0) effects.push(`+${min[i]} à l’armure`);
          else throw new Error(`enchantment ${eid} (${e.Name_lang}): effect type ${t} (arg ${arg[i]}) is not one the importer knows`);
        });
      }
      if (!stats.length && !effects.length) throw new Error(`random property ${ench} (${p.Name_lang}) gives nothing`);
      const def: ItemSuffixDef = { name: p.Name_lang, stats };
      if (effects.length) def.effects = effects;
      this.defs[key] = def;
      return key;
    }
  }
}

function addStat(into: StatBonus[], s: StatBonus): void {
  const at = into.find((x) => x.stat === s.stat);
  if (at) at.v += s.v;
  else into.push({ ...s });
}
