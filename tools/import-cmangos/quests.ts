import type { QuestGoal, QuestSummon } from '../../src/content/types.ts';
import { Cols } from './cols.ts';
import type { Value } from './sql.ts';
import type { Summoner } from './summons.ts';

/*
 * The zones' quests as Classic plays them (v120): which of them a hero can do with the game's means, what each asks (the dump's own
 * objectives), who it is for (RequiredRaces) and how they chain. Pure: build.ts passes in what it knows of the world (the zones'
 * monsters, where creatures and objects are spawned) and takes back, per quest, its goals or the reason it is left out.
 *
 * A quest is kept when every line of it can be done in its own zone: a creature spawned there to kill or to loot, an object spawned
 * there to open or use, an item given at the start, made by a spell from the given item, rewarded by an earlier part of its chain or
 * sold by a vendor, a place to find (areatrigger), a creature to escort (script_waypoint), a standing to reach. The others are listed
 * with their reason (local/import/quests-excluded.txt).
 */

/** Alliance races' bits of RequiredRaces (human 1, dwarf 4, night elf 8, gnome 64) and Horde's (orc 2, undead 16, tauren 32, troll 128). */
export const ALLIANCE_MASK = 1 | 4 | 8 | 64;
export const HORDE_MASK = 2 | 16 | 32 | 128;
/** The dump's race ids (ChrRaces) → the base's race ids; a race's bit in RequiredRaces is 1 << (id - 1). */
export const RACE_IDS: Readonly<Record<number, string>> = { 1: 'humain', 2: 'orc', 3: 'nain', 4: 'elfe-de-la-nuit', 5: 'mort-vivant', 6: 'tauren', 7: 'gnome', 8: 'troll' };

/** A quest's side and races from RequiredRaces: 0 and the full mask of both sides mean everyone (no field). */
export function sideOfRaces(mask: number): { side?: 'alliance' | 'horde'; races?: string[] } {
  const m = mask & (ALLIANCE_MASK | HORDE_MASK);
  if (m === 0 || m === (ALLIANCE_MASK | HORDE_MASK)) return {};
  const list = Object.entries(RACE_IDS).filter(([id]) => m & (1 << (Number(id) - 1))).map(([, race]) => race);
  if ((m & ~ALLIANCE_MASK) === 0) return m === ALLIANCE_MASK ? { side: 'alliance' } : { side: 'alliance', races: list };
  if ((m & ~HORDE_MASK) === 0) return m === HORDE_MASK ? { side: 'horde' } : { side: 'horde', races: list };
  return { races: list };
}

/** What the importer plans for a kept quest. */
export interface QuestPlan {
  zone: number;
  goals: QuestGoal[];
  give?: { item: string; count: number };
  cost?: number;
  lines?: string[];
  /** The dump's faction id of a standing goal (build.ts checks the world keeps it). */
  standing?: number;
  /** The quest's escortee, when it has one. */
  escort?: number;
  /** The kept quests of the zone whose reward or given item this quest's lines use: they come first (an ordering the sim needs, because the hero must hold the item). */
  needs?: number[];
  /** The creatures of the plan that have no spawn point: a summoner of the zone brings each (the goal's `summon` says which). */
  summoned?: number[];
}

export interface QuestInput {
  T: (name: string) => Cols;
  qt: Cols;
  ct: Cols;
  it: Cols;
  got: Cols;
  templates: ReadonlyMap<number, Value[]>;
  itemRows: ReadonlyMap<number, Value[]>;
  /** The quests to plan, by entry, with the zone (the config's id) each belongs to. */
  candidates: ReadonlyMap<number, number>;
  /** The zones (config ids) each creature entry is spawned in, the entries with a spawn point on an instance map, and those with a spawn row anywhere. */
  creatureZones: ReadonlyMap<number, ReadonlySet<number>>;
  creatureInstance: ReadonlySet<number>;
  creatureAnywhere: ReadonlySet<number>;
  /** Whether the world can draw and fight this creature (a model, a life, not a service NPC, invisible or untouchable) / draw this object (a model). */
  mobOk: (entry: number) => boolean;
  objectOk: (entry: number) => boolean;
  /** Seasonal loot rows (holiday conditions): never counted. */
  seasonal: ReadonlySet<number>;
  /** The conditions never met whatever the world keeps (loot-conditions.ts: a skill the game has no profession for, an aura, a PvP rank…): their rows never drop, so are never counted either. */
  neverMet: ReadonlySet<number>;
  /** Quests left out because their loot goal cannot drop once the world is built (a condition on an item or a quest the world lacks): the entry and what blocks it. Found by a build, handed to the next one. */
  blocked: ReadonlyMap<number, string>;
  /** The id of a mob in a zone. */
  mobId: (entry: number, zone: number) => string;
  /** Who summons each creature (summons.ts), for the creatures the candidates name and the droppers of the items they ask. */
  summoners?: ReadonlyMap<number, Summoner[]>;
}

type Rows = Map<number, Value[][]>;
const byEntry = (t: Cols, key = 'entry'): Rows => {
  const m: Rows = new Map();
  for (const r of t.rows) {
    const k = t.num(r, key);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
};

const num = (n: number): number => Math.round(n * 10000) / 10000;

/** A loot table's items with the chance one roll of it gives at least one of each (references followed, groups shared). */
export class LootChances {
  private memo = new Map<string, Map<number, number>>();
  private t: Cols;
  private rows: Rows;
  private refs: Rows;
  private refT: Cols;
  private seasonal: ReadonlySet<number>;
  constructor(t: Cols, rows: Rows, refs: Rows, refT: Cols, seasonal: ReadonlySet<number>) {
    this.t = t;
    this.rows = rows;
    this.refs = refs;
    this.refT = refT;
    this.seasonal = seasonal;
  }

  of(id: number, depth = 0): Map<number, number> {
    const key = String(id);
    const had = this.memo.get(key);
    if (had) return had;
    const out = new Map<number, number>();
    this.memo.set(key, out);
    this.read(this.t, this.rows.get(id) ?? [], out, depth);
    return out;
  }

  private ref(id: number, depth: number): Map<number, number> {
    const key = `r${id}`;
    const had = this.memo.get(key);
    if (had) return had;
    const out = new Map<number, number>();
    this.memo.set(key, out);
    if (depth < 6) this.read(this.refT, this.refs.get(id) ?? [], out, depth + 1);
    return out;
  }

  private read(t: Cols, rows: Value[][], out: Map<number, number>, depth: number): void {
    const add = (item: number, p: number) => out.set(item, 1 - (1 - (out.get(item) ?? 0)) * (1 - Math.min(1, p)));
    const groups = new Map<number, Value[][]>();
    for (const r of rows) {
      if (this.seasonal.has(t.num(r, 'condition_id'))) continue;
      const g = t.num(r, 'groupid');
      if (g > 0) {
        const list = groups.get(g);
        if (list) list.push(r);
        else groups.set(g, [r]);
        continue;
      }
      const p = Math.abs(t.num(r, 'ChanceOrQuestChance')) / 100;
      this.row(t, r, p, add, depth);
    }
    for (const list of groups.values()) {
      const explicit = list.reduce((s, r) => s + Math.abs(t.num(r, 'ChanceOrQuestChance')), 0);
      const even = list.filter((r) => t.num(r, 'ChanceOrQuestChance') === 0).length;
      const share = even ? Math.max(0, 100 - explicit) / even : 0;
      for (const r of list) {
        const c = Math.abs(t.num(r, 'ChanceOrQuestChance'));
        this.row(t, r, (c || share) / 100, add, depth);
      }
    }
  }

  private row(t: Cols, r: Value[], p: number, add: (item: number, p: number) => void, depth: number): void {
    if (p <= 0) return;
    const ref = t.num(r, 'mincountOrRef');
    if (ref < 0) {
      const times = Math.max(1, t.num(r, 'maxcount'));
      for (const [item, q] of this.ref(-ref, depth)) add(item, p * Math.min(1, q * times));
    } else add(t.num(r, 'item'), p);
  }
}

/** The quest planner: built once with the world's facts, then asked to `run` (and `prune` once the world's factions are known). */
export class QuestPlanner {
  private qrows = new Map<number, Value[]>();
  /** The creatures that give credit for a creature (KillCredit1/2). */
  private credit = new Map<number, number[]>();
  /** The items each creature / object (type 3 chests) loot gives, with the chance, among those the quests ask. */
  private droppers = new Map<number, Array<{ creature: number; chance: number }>>();
  private chests = new Map<number, Array<{ object: number; chance: number }>>();
  /** Items found only by pickpocketing, skinning, fishing or in a container. */
  private odd = new Map<number, string>();
  private makes = new Map<number, number[]>();
  /** The spells some item casts when used. */
  private itemSpells = new Set<number>();
  private vendors = new Map<number, number>();
  private questRows = new Set<number>();
  private rewardedBy = new Map<number, number[]>();
  /** The needs of the quests as last planned (a quest left out has none): what the no-cycle rule reads. */
  private needsOf = new Map<number, Set<number>>();
  private parents = new Map<number, number[]>();
  private explore = new Map<number, number>();
  private events = new Set<number>();
  private waypoints = new Set<number>();
  private givers = new Map<number, number[]>();
  private enders = new Map<number, number[]>();
  private wanted = new Set<number>();
  /** Why each quest was left out, by entry (cleared when it is kept). */
  readonly left = new Map<number, string>();

  private I: QuestInput;
  private objectZones: ReadonlyMap<number, ReadonlySet<number>> = new Map();
  private objectAnywhere: ReadonlySet<number> = new Set();
  private spells: Map<number, Value[]>;
  private st: Cols;
  private summoners: ReadonlyMap<number, Summoner[]>;
  /** The summoned creatures the plan being evaluated uses. */
  private summonedNow = new Set<number>();

  constructor(input: QuestInput) {
    this.I = input;
    this.summoners = input.summoners ?? new Map();
    const I = input;
    const { qt, ct, it, T } = I;
    for (const r of qt.rows) this.qrows.set(qt.num(r, 'entry'), r);
    for (const r of ct.rows) {
      for (const k of ['KillCredit1', 'KillCredit2'] as const) {
        const c = ct.num(r, k);
        if (c > 0) (this.credit.get(c) ?? this.credit.set(c, []).get(c)!).push(ct.num(r, 'Entry'));
      }
    }
    // Every item the candidates ask.
    for (const q of I.candidates.keys()) {
      const r = this.qrows.get(q)!;
      for (let k = 1; k <= 4; k++) if (qt.num(r, `ReqItemId${k}`) > 0) this.wanted.add(qt.num(r, `ReqItemId${k}`));
    }
    // Items spells make (CREATE_ITEM): the parts of those that are made by using an item are wanted too (found in the zone, then put together).
    const st = T('spell_template');
    const users = new Map<number, number[]>();
    for (const [id, row] of I.itemRows) {
      for (let k = 1; k <= 5; k++) {
        if (it.num(row, `spellid_${k}`) > 0 && it.num(row, `spelltrigger_${k}`) === 0) {
          this.itemSpells.add(it.num(row, `spellid_${k}`));
          (users.get(it.num(row, `spellid_${k}`)) ?? users.set(it.num(row, `spellid_${k}`), []).get(it.num(row, `spellid_${k}`))!).push(id);
        }
      }
    }
    this.spells = new Map(st.rows.map((r) => [st.num(r, 'Id'), r]));
    this.st = st;
    for (const r of st.rows) {
      for (let k = 1; k <= 3; k++) {
        if (st.num(r, `Effect${k}`) === 24 && st.num(r, `EffectItemType${k}`) > 0) {
          const item = st.num(r, `EffectItemType${k}`);
          if (!this.wanted.has(item)) continue;
          (this.makes.get(item) ?? this.makes.set(item, []).get(item)!).push(st.num(r, 'Id'));
        }
      }
    }
    for (const [item, spells] of [...this.makes]) {
      for (const m of spells) {
        if (!this.itemSpells.has(m)) continue;
        const sp = this.spells.get(m)!;
        for (let k = 1; k <= 8; k++) if (st.num(sp, `Reagent${k}`) > 0) this.wanted.add(st.num(sp, `Reagent${k}`));
        for (const u of users.get(m) ?? []) this.wanted.add(u);
      }
      void item;
    }
    // Who drops them.
    const seasonal = new Set([...I.seasonal, ...I.neverMet]);
    const clt = T('creature_loot_template');
    const rlt = T('reference_loot_template');
    const refs = byEntry(rlt);
    const creatureLoot = new LootChances(clt, byEntry(clt), refs, rlt, seasonal);
    const seen = new Map<number, Map<number, number>>();
    for (const r of ct.rows) {
      const loot = ct.num(r, 'LootId');
      if (loot <= 0) continue;
      let chances = seen.get(loot);
      if (!chances) seen.set(loot, (chances = creatureLoot.of(loot)));
      for (const [item, chance] of chances) {
        if (!this.wanted.has(item)) continue;
        const list = this.droppers.get(item) ?? this.droppers.set(item, []).get(item)!;
        list.push({ creature: ct.num(r, 'Entry'), chance });
      }
    }
    const glt = T('gameobject_loot_template');
    const objectLoot = new LootChances(glt, byEntry(glt), refs, rlt, seasonal);
    for (const r of I.got.rows) {
      if (I.got.num(r, 'type') !== 3 || I.got.num(r, 'data1') <= 0) continue;
      for (const [item, chance] of objectLoot.of(I.got.num(r, 'data1'))) {
        if (!this.wanted.has(item)) continue;
        const list = this.chests.get(item) ?? this.chests.set(item, []).get(item)!;
        list.push({ object: I.got.num(r, 'entry'), chance });
      }
    }
    // Items some loot table drops as a quest row (negative chance): a quest item to farm, never to buy.
    for (const [t] of [[clt], [glt], [rlt]] as const) {
      for (const r of t.rows) if (t.num(r, 'ChanceOrQuestChance') < 0 && t.num(r, 'mincountOrRef') > 0) this.questRows.add(t.num(r, 'item'));
    }
    // Items found only in odd places.
    const mark = (table: string, why: string, ids?: Set<number>): void => {
      const t = T(table);
      const rows = byEntry(t);
      const loot = new LootChances(t, rows, refs, rlt, seasonal);
      const entries = ids ?? new Set(rows.keys());
      for (const id of entries) for (const item of loot.of(id).keys()) if (this.wanted.has(item) && !this.odd.has(item)) this.odd.set(item, why);
    };
    mark('pickpocketing_loot_template', 'pickpocketing', new Set(ct.rows.map((r) => ct.num(r, 'PickpocketLootId')).filter((x) => x > 0)));
    mark('skinning_loot_template', 'skinning', new Set(ct.rows.map((r) => ct.num(r, 'SkinningLootId')).filter((x) => x > 0)));
    mark('fishing_loot_template', 'fishing');
    mark('item_loot_template', 'a container');
    const vendorEntries = new Set<number>();
    const templates = new Set<number>();
    for (const r of ct.rows) {
      if (I.creatureAnywhere.has(ct.num(r, 'Entry'))) {
        vendorEntries.add(ct.num(r, 'Entry'));
        if (ct.num(r, 'VendorTemplateId') > 0) templates.add(ct.num(r, 'VendorTemplateId'));
      }
    }
    const nv = T('npc_vendor');
    for (const r of nv.rows) if (nv.num(r, 'maxcount') === 0 && vendorEntries.has(nv.num(r, 'entry')) && this.wanted.has(nv.num(r, 'item'))) this.vendors.set(nv.num(r, 'item'), 1);
    const nvt = T('npc_vendor_template');
    for (const r of nvt.rows) if (nvt.num(r, 'maxcount') === 0 && templates.has(nvt.num(r, 'entry')) && this.wanted.has(nvt.num(r, 'item'))) this.vendors.set(nvt.num(r, 'item'), 1);
    // Chains: the rewards of each quest, and its parents.
    for (const r of qt.rows) {
      const q = qt.num(r, 'entry');
      const rewards: number[] = [...[1, 2, 3, 4].map((k) => qt.num(r, `RewItemId${k}`)), ...[1, 2, 3, 4, 5, 6].map((k) => qt.num(r, `RewChoiceItemId${k}`))].filter((x) => x > 0);
      const given = qt.num(r, 'SrcItemId');
      if (given > 0) rewards.push(given);
      for (const item of new Set(rewards)) if (this.wanted.has(item)) (this.rewardedBy.get(item) ?? this.rewardedBy.set(item, []).get(item)!).push(q);
      const prev = qt.num(r, 'PrevQuestId');
      if (prev !== 0) (this.parents.get(q) ?? this.parents.set(q, []).get(q)!).push(Math.abs(prev));
      const next = qt.num(r, 'NextQuestId');
      if (next > 0) (this.parents.get(next) ?? this.parents.set(next, []).get(next)!).push(q);
    }
    for (const [name, map] of [['creature_questrelation', this.givers], ['creature_involvedrelation', this.enders]] as const) {
      const t = T(name);
      for (const r of t.rows) (map.get(t.num(r, 'quest')) ?? map.set(t.num(r, 'quest'), []).get(t.num(r, 'quest'))!).push(t.num(r, 'id'));
    }
    // Places to find, scripted events the dump can finish, creatures with a path.
    const ai = T('areatrigger_involvedrelation');
    for (const r of ai.rows) this.explore.set(ai.num(r, 'quest'), ai.num(r, 'id'));
    const ev = T('creature_ai_scripts');
    for (const r of ev.rows) {
      for (let k = 1; k <= 3; k++) {
        const type = ev.num(r, `action${k}_type`);
        if (type === 15 || type === 16 || type === 26) this.events.add(ev.num(r, `action${k}_param1`));
      }
    }
    for (const name of ['dbscripts_on_gossip', 'dbscripts_on_quest_end', 'dbscripts_on_quest_start', 'dbscripts_on_event', 'dbscripts_on_creature_death', 'dbscripts_on_go_use', 'dbscripts_on_go_template_use', 'dbscripts_on_spell', 'dbscripts_on_relay', 'dbscripts_on_creature_movement']) {
      const t = T(name);
      for (const r of t.rows) if (t.num(r, 'command') === 7) this.events.add(t.num(r, 'datalong'));
    }
    const sw = T('script_waypoint');
    for (const r of sw.rows) this.waypoints.add(sw.num(r, 'Entry'));
    void it;
  }

  /** The game objects the candidates name or may loot an item from: build.ts finds where they stand, then `setObjects`. */
  candidateObjects(): Set<number> {
    const out = new Set<number>();
    for (const q of this.I.candidates.keys()) {
      const r = this.qrows.get(q)!;
      for (let k = 1; k <= 4; k++) if (this.I.qt.num(r, `ReqCreatureOrGOId${k}`) < 0) out.add(-this.I.qt.num(r, `ReqCreatureOrGOId${k}`));
    }
    for (const list of this.chests.values()) for (const c of list) out.add(c.object);
    for (const list of this.summoners.values()) for (const s of list) if (s.by === 'object') out.add(s.object);
    return out;
  }

  /** The creatures whose summoners are to be read: those the candidates name, their credits, and the droppers of the items they ask. */
  candidateCreatures(): Set<number> {
    const out = new Set<number>();
    const add = (e: number): void => {
      out.add(e);
      for (const c of this.credit.get(e) ?? []) out.add(c);
    };
    for (const q of this.I.candidates.keys()) {
      const r = this.qrows.get(q)!;
      for (let k = 1; k <= 4; k++) if (this.I.qt.num(r, `ReqCreatureOrGOId${k}`) > 0) add(this.I.qt.num(r, `ReqCreatureOrGOId${k}`));
    }
    for (const list of this.droppers.values()) for (const d of list) out.add(d.creature);
    return out;
  }

  /** Hands the planner who summons the creatures `candidateCreatures` named (before `candidateObjects`, which adds the summoning objects). */
  setSummoners(summoners: ReadonlyMap<number, Summoner[]>): void {
    this.summoners = summoners;
  }

  /** A summoner of `creature` the zone can reach (the quest itself or an earlier part of its chain, an item it gives or asks, an object spawned in the zone, a creature of the zone), as the goal's `summon`. */
  private summonedIn(creature: number, q: number, r: Value[], zone: number, needs: ReadonlySet<number>): QuestSummon | undefined {
    const list = this.summoners.get(creature);
    if (!list?.length || !this.I.mobOk(creature)) return undefined;
    const { qt } = this.I;
    const anc = this.ancestors(q);
    const items = new Set([qt.num(r, 'SrcItemId'), ...[1, 2, 3, 4].map((k) => qt.num(r, `ReqItemId${k}`))].filter((x) => x > 0));
    const found: QuestSummon[] = [];
    for (const s of list) {
      if (s.by === 'quest' && (s.quest === q || (anc.has(s.quest) && this.I.candidates.has(s.quest)) || needs.has(s.quest))) found.push({ by: 'quest' });
      else if (s.by === 'item' && items.has(s.item)) found.push({ by: 'item', id: `item:${s.item}` });
      else if (s.by === 'object' && this.objectZones.get(s.object)?.has(zone) && this.I.objectOk(s.object)) found.push({ by: 'object', id: `object:${s.object}` });
      else if (s.by === 'mob' && this.inZone(s.creature, zone)) found.push({ by: 'mob', id: this.I.mobId(s.creature, zone) });
    }
    return found.sort((a, b) => a.by.localeCompare(b.by) || (a.id ?? '').localeCompare(b.id ?? ''))[0];
  }

  /** Whether a creature has no spawn point anywhere (only a summon can bring it). */
  private unspawned(entry: number): boolean {
    return !(this.I.creatureZones.get(entry)?.size) && !this.I.creatureInstance.has(entry) && !this.I.creatureAnywhere.has(entry);
  }

  /** The zones (config ids) each of those objects is spawned in, and every object with a spawn row anywhere. */
  setObjects(zones: ReadonlyMap<number, ReadonlySet<number>>, anywhere: ReadonlySet<number>): void {
    this.objectZones = zones;
    this.objectAnywhere = anywhere;
  }

  /** A creature the quests name that cannot be attacked (UnitFlags non-attackable, immune to players or to creatures, uninteractible): its credit is for using it. */
  private interactOnly(entry: number): boolean {
    const r = this.I.templates.get(entry);
    return !!r && (this.I.ct.num(r, 'UnitFlags') & (0x2 | 0x100 | 0x200 | 0x2000000)) !== 0;
  }

  /** Whether a creature may be a source of drops: not a vendor, a trainer or other service NPC. */
  private dropperOk(entry: number): boolean {
    const r = this.I.templates.get(entry);
    return !!r && !(this.I.ct.num(r, 'NpcFlags') & ~3) && !this.interactOnly(entry);
  }

  /** Whether a creature of the zone can be fought or looted (spawned in it, drawable). */
  private inZone(entry: number, zone: number): boolean {
    return !!this.I.creatureZones.get(entry)?.has(zone) && this.I.mobOk(entry);
  }

  /** The reason nothing of `entries` can be reached in `zone`. */
  private whyNotCreature(entries: number[], zone: number, what: string): string {
    const spawned = entries.filter((e) => this.I.creatureZones.get(e)?.has(zone));
    if (spawned.length) return `${what}: not a creature the world can draw or fight`;
    if (entries.some((e) => (this.I.creatureZones.get(e)?.size ?? 0) > 0)) return `${what}: spawned in another zone only`;
    if (entries.some((e) => this.I.creatureInstance.has(e))) return `${what}: in an instance only`;
    if (entries.some((e) => this.I.creatureAnywhere.has(e))) return `${what}: spawned outside the zones`;
    return `${what}: summoned (no spawn point)`;
  }

  /** Ancestors of a quest in the chain graph. */
  private ancestors(q: number): Set<number> {
    const out = new Set<number>();
    const stack = [...(this.parents.get(q) ?? [])];
    while (stack.length) {
      const p = stack.pop()!;
      if (out.has(p)) continue;
      out.add(p);
      stack.push(...(this.parents.get(p) ?? []));
    }
    return out;
  }

  /** Whether `x` already depends on `q`, by its chain or by the needs recorded for it (so `q` needing `x` would close a cycle). */
  private dependsOn(x: number, q: number): boolean {
    const seen = new Set<number>();
    const stack = [x];
    while (stack.length) {
      const n = stack.pop()!;
      if (n === q) return true;
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...(this.parents.get(n) ?? []), ...(this.needsOf.get(n) ?? []));
    }
    return false;
  }

  /** The spells that make an item by combining others (the use spell of an item: Create Samophlange Manual), not a profession's craft. */
  private combiners(item: number): number[] {
    const used = this.itemSpells;
    return (this.makes.get(item) ?? []).filter((m) => used.has(m));
  }

  /** The goals that bring `count` of an item: where it is found, or the parts that are found and put together (depth 1: the parts themselves are found, not made). */
  private itemGoals(q: number, zone: number, r: Value[], item: number, count: number, kept: ReadonlySet<number>, needs: Set<number>, depth = 0): QuestGoal[] | string {
    const direct = this.itemGoal(q, zone, r, item, count, kept, needs);
    if (typeof direct !== 'string') return [direct];
    if (depth > 0) return direct;
    // Made by combining parts that are found in the zone (or given).
    const makers = this.combiners(item);
    let why = direct;
    for (const m of makers) {
      const sp = this.spells.get(m)!;
      let parts = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => [this.st.num(sp, `Reagent${k}`), this.st.num(sp, `ReagentCount${k}`)] as const).filter(([e]) => e > 0);
      if (!parts.length) {
        const user = [...this.I.itemRows].find(([, row]) => [1, 2, 3, 4, 5].some((k) => this.I.it.num(row, `spellid_${k}`) === m));
        if (user) parts = [[user[0], 1]];
      }
      if (!parts.length || parts.some(([e]) => e === item)) continue;
      const goals: QuestGoal[] = [];
      let ok = true;
      // Each maker is tried with its own needs and summoned creatures, merged only when it succeeds (a failed one leaves nothing behind).
      const tryNeeds = new Set(needs);
      const summonedBefore = new Set(this.summonedNow);
      for (const [e, n] of parts) {
        const g = this.itemGoal(q, zone, r, e, n * count, kept, tryNeeds);
        if (typeof g === 'string') {
          why = g;
          ok = false;
          break;
        }
        goals.push(g);
      }
      if (ok) {
        for (const x of tryNeeds) needs.add(x);
        return [...goals, { kind: 'bring', item: `item:${item}`, count, via: 'made' }];
      }
      this.summonedNow = summonedBefore;
    }
    return makers.length ? `${why} (to make it)` : why;
  }

  private itemGoal(q: number, zone: number, r: Value[], item: number, count: number, kept: ReadonlySet<number>, needs: Set<number>): QuestGoal | string {
    const { qt, itemRows } = this.I;
    const id = `item:${item}`;
    if (!itemRows.has(item)) return 'an item missing from item_template';
    const src = qt.num(r, 'SrcItemId');
    if (src === item) return { kind: 'bring', item: id, count, via: 'given' };
    // Sold by a vendor without limit, and no quest item to farm: bought, not hunted.
    if (this.vendors.has(item) && !(this.I.it.num(itemRows.get(item)!, 'class') === 12 && this.questRows.has(item))) {
      const row = itemRows.get(item)!;
      const unit = Math.round(this.I.it.num(row, 'BuyPrice') / Math.max(1, this.I.it.num(row, 'BuyCount')));
      return { kind: 'bring', item: id, count, via: 'vendor', ...(unit > 0 ? { price: unit } : {}) };
    }
    // Dropped by creatures of the zone.
    const from = (this.droppers.get(item) ?? []).filter((d) => this.inZone(d.creature, zone) && this.dropperOk(d.creature));
    // Or by creatures a summoner of the zone brings.
    const summonedFrom = from.length ? [] : (this.droppers.get(item) ?? []).filter((d) => this.unspawned(d.creature) && this.dropperOk(d.creature)).map((d) => ({ d, summon: this.summonedIn(d.creature, q, r, zone, needs) })).filter((x): x is { d: { creature: number; chance: number }; summon: QuestSummon } => !!x.summon);
    if (summonedFrom.length) {
      const best = new Map<number, { chance: number; summon: QuestSummon }>();
      for (const { d, summon } of summonedFrom) if (d.chance > (best.get(d.creature)?.chance ?? 0)) best.set(d.creature, { chance: d.chance, summon });
      for (const c of best.keys()) this.summonedNow.add(c);
      return { kind: 'loot', item: id, count, from: [...best].sort((a, b) => b[1].chance - a[1].chance || a[0] - b[0]).map(([c, v]) => ({ mob: this.I.mobId(c, zone), chance: num(v.chance), summon: v.summon })).filter((x) => x.chance > 0) };
    }
    if (from.length) {
      const best = new Map<number, number>();
      for (const d of from) best.set(d.creature, Math.max(best.get(d.creature) ?? 0, d.chance));
      return { kind: 'loot', item: id, count, from: [...best].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c, chance]) => ({ mob: this.I.mobId(c, zone), chance: num(chance) })).filter((x) => x.chance > 0) };
    }
    // In objects spawned in the zone.
    const objs = (this.chests.get(item) ?? []).filter((d) => this.objectZones.get(d.object)?.has(zone) && this.I.objectOk(d.object));
    if (objs.length) {
      const best = new Map<number, number>();
      for (const d of objs) best.set(d.object, Math.max(best.get(d.object) ?? 0, d.chance));
      return { kind: 'gather', item: id, count, from: [...best].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([o, chance]) => ({ object: `object:${o}`, chance: num(chance) })) };
    }
    // Made by a spell from the item the quest gives.
    const makers = this.makes.get(item) ?? [];
    if (src > 0 && makers.length) {
      const srcRow = itemRows.get(src);
      if (!srcRow) return 'an item missing from item_template';
      const uses = new Set([1, 2, 3, 4, 5].map((k) => this.I.it.num(srcRow, `spellid_${k}`)));
      const spellSrc = qt.num(r, 'SrcSpell');
      for (const m of makers) {
        const sp = this.spells.get(m)!;
        const reagents = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((k) => this.st.num(sp, `Reagent${k}`)));
        if (uses.has(m) || spellSrc === m || reagents.has(src)) return { kind: 'bring', item: id, count, via: 'made' };
      }
    }
    // Made by a spell from an item that a kept quest of the zone rewards or gives (that quest comes first).
    if (makers.length) {
      const sources = new Set<number>();
      for (const m of makers) {
        const sp = this.spells.get(m)!;
        for (let k = 1; k <= 8; k++) if (this.st.num(sp, `Reagent${k}`) > 0) sources.add(this.st.num(sp, `Reagent${k}`));
        for (const [e, row] of itemRows) if ([1, 2, 3, 4, 5].some((k) => this.I.it.num(row, `spellid_${k}`) === m)) sources.add(e);
      }
      sources.delete(item);
      const first = [...sources].flatMap((s) => this.rewardedBy.get(s) ?? []).sort((a, b) => a - b).find((x) => x !== q && kept.has(x) && this.I.candidates.get(x) === zone && !this.dependsOn(x, q) && !this.ancestors(x).has(q));
      if (first !== undefined) {
        needs.add(first);
        return { kind: 'bring', item: id, count, via: 'made' };
      }
    }
    // The reward of an earlier part of the chain.
    const rewarders = this.rewardedBy.get(item) ?? [];
    if (rewarders.length) {
      const anc = this.ancestors(q);
      if (rewarders.some((x) => anc.has(x) && kept.has(x))) return { kind: 'bring', item: id, count, via: 'chain' };
      // Or a kept quest of the same zone that doesn't depend on this one: it comes first (the lowest entry, for a stable choice).
      const first = [...rewarders].sort((a, b) => a - b).find((x) => x !== q && kept.has(x) && this.I.candidates.get(x) === zone && !this.dependsOn(x, q));
      if (first !== undefined) {
        needs.add(first);
        return { kind: 'bring', item: id, count, via: 'chain' };
      }
    }
    // Sold by a vendor.
    if (this.vendors.has(item)) {
      const row = itemRows.get(item)!;
      const unit = Math.round(this.I.it.num(row, 'BuyPrice') / Math.max(1, this.I.it.num(row, 'BuyCount')));
      return { kind: 'bring', item: id, count, via: 'vendor', ...(unit > 0 ? { price: unit } : {}) };
    }
    // Why not.
    const dropped = (this.droppers.get(item) ?? []).map((d) => d.creature);
    if (dropped.length) return this.whyNotCreature(dropped, zone, 'an item dropped by creatures');
    const chest = (this.chests.get(item) ?? []).map((d) => d.object);
    if (chest.length) return chest.some((o) => this.objectAnywhere.has(o)) ? 'an item in objects spawned elsewhere' : 'an item in objects never spawned';
    if (this.odd.has(item)) return `an item found only by ${this.odd.get(item)}`;
    if (makers.length) return rewarders.length ? 'an item made by a spell or rewarded by a quest outside the chain' : 'an item made by a spell from an item the quest does not give';
    if (rewarders.length) return 'an item rewarded by a quest outside the chain';
    return 'an item found nowhere';
  }

  /** The plan of a quest, or the reason it is left out. `kept` is the set of quests still kept (an earlier part's reward counts only if it is). */
  evaluate(q: number, kept: ReadonlySet<number>): QuestPlan | string {
    const { qt, ct, templates } = this.I;
    const r = this.qrows.get(q)!;
    const zone = this.I.candidates.get(q)!;
    // World PvP (the Plaguelands' towers, Silithyst, the Gurubashi arena, Alterac's messages) is out, like the battlegrounds.
    if (qt.num(r, 'Type') === 41) return 'a PvP quest (world PvP and battlegrounds are out)';
    const blocked = this.I.blocked.get(q);
    if (blocked) return blocked;
    const goals: QuestGoal[] = [];
    const plan: QuestPlan = { zone, goals };
    const needs = new Set<number>();
    this.summonedNow = new Set();
    const src = qt.num(r, 'SrcItemId');
    if (src > 0 && this.I.itemRows.has(src)) plan.give = { item: `item:${src}`, count: Math.max(1, qt.num(r, 'SrcItemCount')) };
    const money = qt.num(r, 'RewOrReqMoney');
    if (money < 0) plan.cost = -money;
    const lines = [1, 2, 3, 4].map((k) => qt.str(r, `ObjectiveText${k}`).replace(/\r\n?/g, '\n').trim()).filter(Boolean);
    if (lines.length) plan.lines = lines;
    const event = (qt.num(r, 'SpecialFlags') & 2) !== 0;
    // The creatures and objects it names.
    for (let k = 1; k <= 4; k++) {
      const id = qt.num(r, `ReqCreatureOrGOId${k}`);
      const count = Math.max(1, qt.num(r, `ReqCreatureOrGOCount${k}`));
      const spell = qt.num(r, `ReqSpellCast${k}`);
      if (id === 0) {
        if (spell > 0) goals.push({ kind: 'use', count });
        continue;
      }
      if (id < 0) {
        const o = -id;
        if (!this.objectZones.get(o)?.has(zone)) return this.objectAnywhere.has(o) ? 'an object spawned elsewhere' : 'an object never spawned';
        if (!this.I.objectOk(o)) return 'an object without a model';
        goals.push({ kind: 'use', count, object: `object:${o}` });
        continue;
      }
      // A creature: itself, or the creatures that give credit for it.
      const credits = (this.credit.get(id) ?? []).filter((e) => this.inZone(e, zone));
      const self = this.inZone(id, zone);
      let summon: QuestSummon | undefined;
      let summonedTarget = 0;
      if (!self && !credits.length) {
        const all = [id, ...(this.credit.get(id) ?? [])];
        const why = this.whyNotCreature(all, zone, spell > 0 ? 'a creature to cast on' : 'a creature to kill');
        if (!why.endsWith('summoned (no spawn point)')) return why;
        for (const e of all) {
          summon = this.unspawned(e) ? this.summonedIn(e, q, r, zone, needs) : undefined;
          if (summon) {
            summonedTarget = e;
            break;
          }
        }
        if (!summon) return why;
        this.summonedNow.add(summonedTarget);
      }
      const target = summonedTarget || (self ? id : credits[0]);
      const others = summonedTarget ? [] : (self ? credits : credits.slice(1)).filter((e) => e !== target);
      // A creature that can't be attacked (a sleeping peon, a tower, a corpse) gives its credit when it is used or talked to.
      if (spell > 0 || this.interactOnly(target)) goals.push({ kind: 'use', count, target: this.I.mobId(target, zone), ...(summon ? { summon } : {}) });
      else goals.push({ kind: 'kill', target: this.I.mobId(target, zone), count, ...(others.length ? { credit: others.map((e) => this.I.mobId(e, zone)) } : {}), ...(summon ? { summon } : {}) });
    }
    // The items it asks.
    for (let k = 1; k <= 4; k++) {
      const item = qt.num(r, `ReqItemId${k}`);
      if (item <= 0) continue;
      const g = this.itemGoals(q, zone, r, item, Math.max(1, qt.num(r, `ReqItemCount${k}`)), kept, needs);
      if (typeof g === 'string') return g;
      goals.push(...g);
    }
    // An object that is opened for its item is not a second thing to use.
    const gathered = new Set(goals.flatMap((g) => (g.kind === 'gather' ? g.from.map((f) => f.object) : [])));
    for (let i = goals.length - 1; i >= 0; i--) {
      const g = goals[i];
      if (g.kind === 'use' && g.object && gathered.has(g.object)) goals.splice(i, 1);
    }
    // Places, escorts, standings.
    if (this.explore.has(q)) {
      const name = lines[0] || qt.str(r, 'EndText').trim() || qt.str(r, 'Title').trim();
      goals.push({ kind: 'explore', name });
    } else if (event) {
      const who = [...(this.givers.get(q) ?? []), ...(this.enders.get(q) ?? []), ...[1, 2, 3, 4].map((k) => qt.num(r, `ReqCreatureOrGOId${k}`)).filter((x) => x > 0)];
      const escortee = who.find((e) => this.waypoints.has(e) && templates.has(e));
      if (escortee) {
        goals.push({ kind: 'escort', npc: `npc:${escortee}` });
        plan.escort = escortee;
      } else if (!goals.length && !this.events.has(q)) return 'a scripted event the dump cannot complete';
    }
    const rep = qt.num(r, 'RepObjectiveFaction');
    if (rep > 0 && qt.num(r, 'RepObjectiveValue') > 0) {
      goals.push({ kind: 'standing', faction: `faction:${rep}`, min: qt.num(r, 'RepObjectiveValue') });
      plan.standing = rep;
    }
    void ct;
    if (needs.size) plan.needs = [...needs].sort((a, b) => a - b);
    if (this.summonedNow.size) plan.summoned = [...this.summonedNow].sort((a, b) => a - b);
    return plan;
  }

  /** Plans every candidate, dropping those that can't be done until the rest is stable (an earlier part's reward needs that part kept). */
  run(): Map<number, QuestPlan> {
    const kept = new Set(this.I.candidates.keys());
    const plans = new Map<number, QuestPlan>();
    for (;;) {
      let changed = false;
      for (const q of [...kept]) {
        const p = this.evaluate(q, kept);
        if (typeof p === 'string') {
          kept.delete(q);
          this.left.set(q, p);
          this.needsOf.delete(q);
          plans.delete(q);
          changed = true;
        } else {
          plans.set(q, p);
          if (p.needs) this.needsOf.set(q, new Set(p.needs));
          else this.needsOf.delete(q);
        }
      }
      if (!changed) break;
    }
    return plans;
  }

  /** Re-plans after the world's gates (quests removed, factions not kept): the quests that no longer work are dropped, repeatedly. Returns the entries removed. */
  prune(plans: Map<number, QuestPlan>, factions: ReadonlySet<number>): number[] {
    const removed: number[] = [];
    for (;;) {
      const kept = new Set(plans.keys());
      let changed = false;
      for (const [q, old] of [...plans]) {
        const p = old.standing !== undefined && !factions.has(old.standing) ? 'a standing with a faction the world does not keep' : this.evaluate(q, kept);
        if (typeof p === 'string') {
          plans.delete(q);
          this.needsOf.delete(q);
          this.left.set(q, p);
          removed.push(q);
          changed = true;
        } else {
          plans.set(q, p);
          if (p.needs) this.needsOf.set(q, new Set(p.needs));
          else this.needsOf.delete(q);
        }
      }
      if (!changed) return removed;
    }
  }
}

/* ---------- chains ---------- */

/** What a quest's chain fields are, by entry. */
export interface QuestLinks {
  prev?: number[];
  prevOne?: number[];
  exclusive?: number;
  breadcrumbFor?: number;
}

export interface ChainResult {
  links: Map<number, QuestLinks>;
  /** Each zone's quests, in the order they open, a prerequisite always before what needs it. */
  order: Map<number, number[]>;
  stats: {
    /** Prerequisites dropped because their quest is left out or in no zone, by cause. */
    droppedLeftOut: number;
    droppedOutside: number;
    droppedCycle: number;
    droppedStanding: number;
    droppedBreadcrumb: number;
    /** Quests whose only way in was a dropped prerequisite. */
    broken: Array<{ quest: number; prereq: number; why: string }>;
    chains: number[];
  };
}

/**
 * The chain fields of the kept quests: `prev` (PrevQuestId, and the reverse of NextQuestId), `prevOne` (an exclusive group's NextQuestId),
 * `exclusive` and `breadcrumbFor`, each pointing at kept quests only; and each zone's list put in order. `kept`: the zone of every
 * kept quest; `order`: each zone's quests as the importer sorted them; `late`: the quests that ask a standing (they stay last); `opens`:
 * the level each opens at (levels.ts questOpensAt). A quest that needs another of its zone is put after it by its `effective` opening level, the
 * highest of its own and its prerequisites' (the list stays in the order the quests can be done, which the sim's level cut reads).
 */
export function chainQuests(qt: Cols, kept: ReadonlyMap<number, number>, left: ReadonlyMap<number, string>, order: ReadonlyMap<number, number[]>, late: ReadonlySet<number>, opens: ReadonlyMap<number, number>, needs: ReadonlyMap<number, number[]> = new Map()): ChainResult {
  const stats: ChainResult['stats'] = { droppedLeftOut: 0, droppedOutside: 0, droppedCycle: 0, droppedStanding: 0, droppedBreadcrumb: 0, broken: [], chains: [] };
  const rows = new Map<number, Value[]>();
  for (const r of qt.rows) rows.set(qt.num(r, 'entry'), r);
  const prev = new Map<number, Set<number>>();
  const prevOne = new Map<number, Set<number>>();
  const edge = (to: number, from: number, one: boolean): void => {
    if (!kept.has(to)) return;
    if (!kept.has(from)) {
      if (left.has(from)) stats.droppedLeftOut++;
      else stats.droppedOutside++;
      stats.broken.push({ quest: to, prereq: from, why: left.get(from) ?? 'outside the zones' });
      return;
    }
    if (from === to) return;
    const map = one ? prevOne : prev;
    (map.get(to) ?? map.set(to, new Set()).get(to)!).add(from);
  };
  for (const q of kept.keys()) {
    const r = rows.get(q)!;
    const p = qt.num(r, 'PrevQuestId');
    if (p !== 0) edge(q, Math.abs(p), false);
    const next = qt.num(r, 'NextQuestId');
    if (next > 0) {
      // A quest that leads on only when it is the first of an exclusive group goes to prevOne; every other one is needed.
      const group = qt.num(r, 'ExclusiveGroup');
      if (kept.has(next) || !left.has(next)) edge(next, q, group > 0);
    }
  }
  for (const [q, one] of prevOne) {
    const all = prev.get(q);
    if (all) for (const x of one) all.delete(x);
  }
  // The prerequisites a quest's item asks for: never cut by a pass below.
  const fixed = new Set<string>();
  for (const [q, list] of needs) {
    if (!kept.has(q)) continue;
    for (const n of list) {
      if (n === q || !kept.has(n)) continue;
      (prev.get(q) ?? prev.set(q, new Set()).get(q)!).add(n);
      fixed.add(`${q}<${n}`);
    }
  }
  // Cycles: an edge back to a quest being visited is dropped.
  const state = new Map<number, number>();
  const visit = (q: number): void => {
    state.set(q, 1);
    for (const map of [prev, prevOne]) {
      for (const p of [...(map.get(q) ?? [])]) {
        if (state.get(p) === 1) {
          if (fixed.has(`${q}<${p}`)) throw new Error(`quest ${q} needs quest ${p}'s item, and closes a cycle with it`);
          map.get(q)!.delete(p);
          stats.droppedCycle++;
          stats.broken.push({ quest: q, prereq: p, why: 'a cycle' });
        } else if (!state.has(p)) visit(p);
      }
    }
    state.set(q, 2);
  };
  for (const q of [...kept.keys()].sort((a, b) => a - b)) if (!state.has(q)) visit(q);
  // A quest that asks no standing can't need, in its own zone, one that does (those close the list).
  for (const [q, zone] of kept) {
    if (late.has(q)) continue;
    for (const map of [prev, prevOne]) {
      for (const p of [...(map.get(q) ?? [])]) {
        if (late.has(p) && kept.get(p) === zone) {
          if (fixed.has(`${q}<${p}`)) throw new Error(`quest ${q} needs quest ${p}'s item, but ${p} asks a standing and closes the zone's list`);
          map.get(q)!.delete(p);
          stats.droppedStanding++;
          stats.broken.push({ quest: q, prereq: p, why: 'it asks a standing and closes the zone’s list' });
        }
      }
    }
  }
  const links = new Map<number, QuestLinks>();
  const groups = new Map<number, number[]>();
  for (const q of kept.keys()) {
    const r = rows.get(q)!;
    const l: QuestLinks = {};
    if (prev.get(q)?.size) l.prev = [...prev.get(q)!].sort((a, b) => a - b);
    if (prevOne.get(q)?.size) l.prevOne = [...prevOne.get(q)!].sort((a, b) => a - b);
    const g = qt.num(r, 'ExclusiveGroup');
    if (g > 0) (groups.get(g) ?? groups.set(g, []).get(g)!).push(q);
    const b = qt.num(r, 'BreadcrumbForQuestId');
    if (b > 0) {
      if (kept.has(b)) l.breadcrumbFor = b;
      else stats.droppedBreadcrumb++;
    }
    links.set(q, l);
  }
  for (const [g, list] of groups) if (list.length > 1) for (const q of list) links.get(q)!.exclusive = g;
  // Each zone's order: its sorted list, every prerequisite of the zone pulled before what needs it.
  const out = new Map<number, number[]>();
  for (const [zone, original] of order) {
    const placed = new Set<number>();
    const result: number[] = [];
    const here = new Set(original);
    const effective = new Map<number, number>();
    const eff = (q: number, depth = 0): number => {
      const had = effective.get(q);
      if (had !== undefined) return had;
      let e = opens.get(q) ?? 1;
      if (depth < 400) for (const p of [...(links.get(q)?.prev ?? []), ...(links.get(q)?.prevOne ?? [])]) if (here.has(p)) e = Math.max(e, eff(p, depth + 1));
      effective.set(q, e);
      return e;
    };
    const rank = new Map(original.map((q, i) => [q, i]));
    const list = [...original].sort((a, b) => eff(a) - eff(b) || rank.get(a)! - rank.get(b)!);
    const emit = (q: number, depth = 0): void => {
      if (placed.has(q)) return;
      placed.add(q);
      if (depth < 400) {
        const l = links.get(q);
        for (const p of [...(l?.prev ?? []), ...(l?.prevOne ?? [])]) if (here.has(p)) emit(p, depth + 1);
      }
      result.push(q);
    };
    for (const q of list.filter((x) => !late.has(x))) emit(q);
    for (const q of list.filter((x) => late.has(x))) emit(q);
    out.set(zone, result);
  }
  // Chain lengths: the longest path of each connected set of two or more quests.
  const depth = new Map<number, number>();
  const longest = (q: number): number => {
    if (depth.has(q)) return depth.get(q)!;
    depth.set(q, 1);
    const l = links.get(q)!;
    const d = 1 + Math.max(0, ...[...(l.prev ?? []), ...(l.prevOne ?? [])].map(longest));
    depth.set(q, d);
    return d;
  };
  const has = new Set<number>();
  for (const [q, l] of links) {
    for (const p of [...(l.prev ?? []), ...(l.prevOne ?? [])]) {
      has.add(q);
      has.add(p);
    }
  }
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)!)!);
      x = parent.get(x)!;
    }
    return x;
  };
  for (const q of has) parent.set(q, q);
  for (const [q, l] of links) for (const p of [...(l.prev ?? []), ...(l.prevOne ?? [])]) parent.set(find(q), find(p));
  const best = new Map<number, number>();
  for (const q of has) best.set(find(q), Math.max(best.get(find(q)) ?? 0, longest(q)));
  stats.chains = [...best.values()];
  return { links, order: out, stats };
}
