/*
 * The gear of a guild progressing through the raids (the balance report's raid measures: the `bosses` block's raid fights, the `routes`
 * block's raids, the `raid` block). Classic's guilds entered Blackwing Lair in what Molten Core gave them, Ahn'Qiraj in what Blackwing Lair
 * added and Naxxramas in what Ahn'Qiraj added, not in dungeon blues: measured in blues the later raids were walls by construction.
 * Tooling only: the game's guild members keep their own gear rules (sim/mate-gear.ts).
 */
import type { Content } from '../../src/content/types.ts';
import { wearOn, dressed, refreshGs } from '../../src/sim/mate-gear.ts';
import { itemValue } from '../../src/sim/item-value.ts';
import { instantiate, expectedDrops } from '../../src/sim/loot-table.ts';
import { fnv1a, Rng } from '../../src/sim/rng.ts';
import { SLOTS, type Gear, type GuildMember, type Item, type SlotKey } from '../../src/sim/types.ts';
import { buildParty } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Game } from '../../src/sim/game.ts';
import { guildMate } from '../../src/sim/members.ts';
import { enchantOf } from '../../src/sim/enchant.ts';
import { enchantGear } from './tier-enchants.ts';

/** Naxxramas's id: the raid whose guild is dressed boss by boss (the wings below). */
export const NAXX_ID = 'raid:533';

/** A wing of Naxxramas: the kills it asks in the order a guild took them (a kill is a boss, or the Four Horsemen's four at once), and the wings cleared before it. */
export interface NaxxWing {
  id: string;
  name: string;
  /** The kills in order, each the creature ids it holds (the Four Horsemen die together and share one chest). */
  kills: readonly (readonly string[])[];
  /** The wings a guild had cleared when it came to this one. */
  after: readonly string[];
}

/**
 * Naxxramas wing by wing, in the order Classic's guilds took them: the Arachnid and Plague Quarters first (side by side: each in Ahn'Qiraj's
 * gear and its own wing's loot, a guild alternating the two), then the Military Quarter in those two wings' loot, then the Construct Quarter
 * in the three's, and the Frostwyrm Lair last (Sapphiron, then Kel'Thuzad), which opens only once the four quarters are down. Within a wing,
 * the order its bosses were fought in: Anub'Rekhan, Faerlina, Maexxna; Noth, Heigan, Loatheb; Razuvious, Gothik, the Four Horsemen (one
 * kill, one chest); Patchwerk, Grobbulus, Gluth, Thaddius.
 */
export const NAXX_WINGS: readonly NaxxWing[] = [
  { id: 'arachnid', name: 'Arachnid Quarter', kills: [['npc:15956'], ['npc:15953'], ['npc:15952']], after: [] },
  { id: 'plague', name: 'Plague Quarter', kills: [['npc:15954'], ['npc:15936'], ['npc:16011']], after: [] },
  { id: 'military', name: 'Military Quarter', kills: [['npc:16061'], ['npc:16060'], ['npc:16065', 'npc:16064', 'npc:16062', 'npc:16063']], after: ['arachnid', 'plague'] },
  { id: 'construct', name: 'Construct Quarter', kills: [['npc:16028'], ['npc:15931'], ['npc:15932'], ['npc:15928']], after: ['arachnid', 'plague', 'military'] },
  { id: 'frostwyrm', name: 'Frostwyrm Lair', kills: [['npc:15989'], ['npc:15990']], after: ['arachnid', 'plague', 'military', 'construct'] },
];

/** The bosses (creature ids) whose loot a guild wears when it comes to `bossId` of Naxxramas: the wings cleared before, and the kills before it in its own wing. Undefined: not a boss of the table. */
export function naxxBefore(bossId: string): string[] | undefined {
  for (const wing of NAXX_WINGS) {
    const k = wing.kills.findIndex((kill) => kill.includes(bossId));
    if (k < 0) continue;
    const wings = wing.after.flatMap((id) => NAXX_WINGS.find((w) => w.id === id)!.kills.flat());
    return [...wings, ...wing.kills.slice(0, k).flat()];
  }
  return undefined;
}

/** The wing a boss of Naxxramas stands in. */
export function naxxWingOf(bossId: string): NaxxWing | undefined {
  return NAXX_WINGS.find((w) => w.kills.some((kill) => kill.includes(bossId)));
}

/** The last boss of Naxxramas's table: the stage of a guild that has everything the raid drops before its last kill. */
export const NAXX_LAST = 'npc:15990';

/**
 * The raids whose loot a raid's guild wears: raid id → the raids whose epics the members have collected when they come to it. The raids
 * that stand first (Molten Core, Onyxia, Zul'Gurub, Ruins of Ahn'Qiraj: an Ahn'Qiraj 20 is a tier-1.5 raid) hold no entry: their guild is in dungeon blues.
 * Each tier wears what the ones before it dropped (Zul'Gurub and Ruins of Ahn'Qiraj being side raids a guild clears on the way).
 */
export const TIER_LOOT: Readonly<Record<string, readonly string[]>> = {
  'raid:469': ['raid:409', 'raid:249'],
  'raid:531': ['raid:469', 'raid:409', 'raid:249', 'raid:309', 'raid:509'],
  'raid:533': ['raid:531', 'raid:469', 'raid:409', 'raid:249', 'raid:309', 'raid:509'],
};

/**
 * The share of a member's slots dressed in the tier's epics when the guild *enters* a tier. A guild entering Blackwing Lair wore maybe 60-80 % Molten Core epics
 * (the rest were the blues and the older greens its raiders still had: nobody had every drop, the loot is shared among forty, and a
 * piece nobody of the class wanted went to a rival); 0.7 is the middle. Each slot is drawn once per member, from the member's name.
 */
export const TIER_SHARE = 0.7;

/** The share at the tier's last boss: a guild that has been farming the raid. */
export const TIER_SHARE_LAST = 1;

/**
 * The share of the slots dressed at a boss's stage: TIER_SHARE with nothing killed, rising linearly to TIER_SHARE_LAST at the raid's last boss, counted
 * by the bosses killed before the stage (Naxxramas: `naxxBefore`, out of the 18 kill ids of `NAXX_WINGS`: 15 bosses, the Horsemen four; the other raids: the boss's index). No boss, or one the raid
 * does not hold (the weekly raid block): a guild entering the tier.
 */
export function stageShare(content: Content, raidId: string, bossId: string | undefined): number {
  if (!bossId) return TIER_SHARE;
  let killed: number;
  let n: number;
  if (raidId === NAXX_ID) {
    const before = naxxBefore(bossId);
    if (!before) return TIER_SHARE;
    killed = before.length;
    n = NAXX_WINGS.reduce((s, w) => s + w.kills.reduce((t, k) => t + k.length, 0), 0);
  } else {
    const bosses = content.raids.find((r) => r.id === raidId)?.bosses ?? [];
    killed = bosses.findIndex((b) => b.id === bossId);
    if (killed < 0) return TIER_SHARE;
    n = bosses.length;
  }
  if (n < 2) return TIER_SHARE;
  return TIER_SHARE + ((TIER_SHARE_LAST - TIER_SHARE) * killed) / (n - 1);
}

/** A short word for what a raid's guild wears, for the blocks' header lines: the share of the slots (or its range), and whether the members are enchanted. */
export function tierLabel(content: Content, raidId: string | undefined, opts: { share?: number | [number, number]; enchanted?: boolean } = {}): string {
  const from = raidId ? TIER_LOOT[raidId] : undefined;
  if (!from) return 'dungeon blues';
  const names = from.map((id) => content.raids.find((r) => r.id === id)?.name ?? id);
  const pct = (x: number): number => Math.round(x * 100);
  const share = opts.share ?? TIER_SHARE;
  const [lo, hi] = Array.isArray(share) ? share : [share, share];
  const of = pct(lo) === pct(hi) ? `${pct(lo)} %` : `${pct(lo)}-${pct(hi)} %`;
  const rising = pct(lo) === pct(hi) ? '' : ' (rising boss by boss)';
  return `${names.join(' + ')} epics on ${of} of the slots${rising}, dungeon blues for the rest${opts.enchanted ? ', enchanted' : ''}`;
}

/** What a boss's guild wears, for the headers: the raids' epics, and the loot (the tier 3 pieces its tokens turn into too) of the bosses before it in Naxxramas's table. */
export function stageLabel(content: Content, raidId: string, bossId: string | undefined): string {
  const base = tierLabel(content, raidId, { share: stageShare(content, raidId, bossId) });
  const before = raidId === NAXX_ID && bossId ? naxxBefore(bossId) : undefined;
  if (!before) return base;
  const raid = content.raids.find((r) => r.id === raidId)!;
  const names = before.map((id) => raid.bosses.find((b) => b.id === id)?.name ?? id);
  return `${base}, plus the loot of ${names.length ? names.join(', ') : 'no boss'} before it`;
}

const pools = new WeakMap<Content, Map<string, string[]>>();

/** Every epic that can be worn in the raids' loot (bosses, their adds and the packs' monsters, rows and references resolved), by id. */
export function raidEpics(content: Content, raidIds: readonly string[]): string[] {
  let cache = pools.get(content);
  if (!cache) pools.set(content, (cache = new Map()));
  const key = [...raidIds].sort().join(',');
  const known = cache.get(key);
  if (known) return known;
  const ids = new Set<string>();
  for (const id of raidIds) {
    const raid = content.raids.find((r) => r.id === id);
    if (!raid) throw new Error(`tier gear: no raid ${id} in the world`);
    const tables = [
      ...raid.bosses.flatMap((b) => [b.loot, ...(b.adds ?? []).map((a) => a.loot)]),
      ...raid.packs.flatMap((p) => p.mobs.map((m) => m.loot)),
    ];
    for (const t of tables) for (const item of expectedDrops(content, t).keys()) ids.add(item);
  }
  const out = [...ids].filter((id) => content.items[id]?.quality === 'purple' && content.items[id]?.slot).sort();
  cache.set(key, out);
  return out;
}

const bossTables = (content: Content, raidId: string, bossIds: readonly string[]) => {
  const raid = content.raids.find((r) => r.id === raidId);
  if (!raid) throw new Error(`tier gear: no raid ${raidId} in the world`);
  return bossIds.flatMap((id) => {
    const b = raid.bosses.find((x) => x.id === id);
    if (!b) throw new Error(`tier gear: no boss ${id} in ${raidId}`);
    return [b.loot, ...(b.adds ?? []).map((a) => a.loot)];
  });
};

/**
 * The epics (with a slot) the loot of these bosses of the raid and of their adds can give, by id. The tier 3 tokens ("Desecrated ...", junk
 * with no slot) are not among them: they turn into pieces at the Argent Dawn's emissary (`bossTierPieces`).
 */
export function bossEpics(content: Content, raidId: string, bossIds: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const t of bossTables(content, raidId, bossIds)) for (const item of expectedDrops(content, t).keys()) ids.add(item);
  return [...ids].filter((id) => content.items[id]?.quality === 'purple' && content.items[id]?.slot).sort();
}

/**
 * The tier 3 pieces of a class that the tokens of these bosses' loot turn into (World.exchanges: the token is the exchange's "Desecrated ..." item), by id:
 * the guild of a boss's stage has the tokens of the bosses killed before it and the Argent Dawn's standing and materials (the exchange's other terms are
 * not modeled: the share of slots the tier dresses, TIER_SHARE, is the guild's own luck with them).
 */
export function bossTierPieces(content: Content, raidId: string, bossIds: readonly string[], cls: string): string[] {
  const dropped = new Set<string>();
  for (const t of bossTables(content, raidId, bossIds)) for (const item of expectedDrops(content, t).keys()) dropped.add(item);
  return content.exchanges
    .filter((x) => x.cls === cls && x.items.some((i) => dropped.has(i.item) && /^Desecrated /.test(content.items[i.item]?.name ?? '')))
    .map((x) => x.reward)
    .sort();
}

/** The epics of these bosses' loot that cannot be worn (no slot: the tier 3 tokens, which `bossTierPieces` turns into pieces, the Phylactery), by id. */
export function unwornLoot(content: Content, raidId: string, bossIds: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const t of bossTables(content, raidId, bossIds)) for (const item of expectedDrops(content, t).keys()) ids.add(item);
  return [...ids].filter((id) => content.items[id]?.quality === 'purple' && !content.items[id]?.slot).sort();
}

const dressings = new WeakMap<Content, Map<string, Gear>>();

/**
 * A member's gear for the raid `raidId`: their blues, with the tier's epics put on by the game's own rule (mate-gear.ts wearOn: an upgrade for their
 * class and role at 60, in the slot where it gains the most, Pawn's sum). The slots dressed are drawn once from the member's name (TIER_SHARE);
 * the best piece first, so each takes the slot it is best in, and a slot takes one. Deterministic, no game stream. A raid with no tier: the member's gear unchanged.
 */
export function tierGear(content: Content, m: Pick<GuildMember, 'name' | 'cls' | 'role' | 'level' | 'mastery' | 'traits'>, blues: Gear, raidId: string | undefined, opts: { share?: number; bossId?: string } = {}): Gear {
  const { share = TIER_SHARE, bossId } = opts;
  const from = raidId ? TIER_LOOT[raidId] : undefined;
  if (!from) return blues;
  // (A boss of Naxxramas's table: the raids' epics plus those of the bosses before it in its wing and of the wings cleared before. The slots drawn are the member's own, the same at every stage, so a later stage wears at least what an earlier one did.)
  const before = raidId === NAXX_ID && bossId ? naxxBefore(bossId) : undefined;
  let cache = dressings.get(content);
  if (!cache) dressings.set(content, (cache = new Map()));
  const key = `${raidId}|${before ? bossId : ''}|${share}|${m.name}|${m.cls}|${m.role}|${m.level}|${m.mastery ?? ''}|${JSON.stringify(blues)}`;
  const known = cache.get(key);
  if (known) return known;
  const rng = new Rng(fnv1a(`${m.name}|tier|${raidId}`));
  const open = new Set<SlotKey>();
  for (const slot of SLOTS) if (rng.next() < share) open.add(slot);
  const who = { name: m.name, cls: m.cls, role: m.role, level: m.level, mastery: m.mastery, traits: m.traits };
  const items = [...new Set([...raidEpics(content, from), ...(before ? [...bossEpics(content, raidId!, before), ...bossTierPieces(content, raidId!, before, m.cls)] : [])])]
    .map((id) => instantiate(content, id))
    .filter((it): it is Item => !!it)
    .map((it) => ({ it, v: itemValue(it, m.cls, m.role, m.level) }))
    .sort((a, b) => b.v - a.v || (a.it.id! < b.it.id! ? -1 : 1));
  const gear: Gear = { ...blues };
  const filled = new Set<SlotKey>();
  for (const { it } of items) {
    const trial: Gear = { ...gear };
    const slot = wearOn(content, who, trial, it);
    if (!slot || !open.has(slot) || filled.has(slot)) continue;
    // (A two-hander pushes the off hand out, an off hand a two-hander: the slots they free stay as the trial left them.)
    Object.assign(gear, trial);
    for (const s of Object.keys(gear) as SlotKey[]) if (!trial[s]) delete gear[s];
    filled.add(slot);
  }
  cache.set(key, gear);
  return gear;
}

/** The member dressed for the raid: their gear and score replaced (a raid with no tier leaves them alone). */
export function dressForRaid(content: Content, m: GuildMember, raidId: string | undefined, opts: { bossId?: string; mode: 'tier' | 'flat' }): GuildMember {
  if (!raidId || !TIER_LOOT[raidId] || !m.gear) return m;
  const share = opts.mode === 'flat' ? TIER_SHARE : stageShare(content, raidId, opts.bossId);
  m.gear = tierGear(content, m, m.gear, raidId, { share, bossId: opts.bossId });
  // (Members at 60 carry the best plain enchants; `content` is then the report's `enchantedContent`.)
  if (opts.mode === 'tier') m.gear = enchantGear(content, { name: m.name, cls: m.cls, role: m.role, level: m.level, mastery: m.mastery, traits: m.traits }, m.gear);
  refreshGs(content, m);
  return m;
}

/** The raid's guild in numbers, for the header: the members' average gear score and what the 40 wear on average (attack power, spell power, armor). */
export function gearSummary(content: Content, members: readonly GuildMember[]): { gs: number; ap: number; sp: number } {
  let ap = 0;
  let sp = 0;
  for (const m of members) {
    const eq = dressed(content, m, m.gear ?? {}).equipment;
    for (const it of Object.values(eq)) {
      const en = enchantOf(content, it)?.combat;
      ap += (it?.combat?.ap ?? 0) + (en?.ap ?? 0);
      sp += (it?.combat?.sp ?? 0) + (en?.sp ?? 0);
    }
  }
  const n = Math.max(1, members.length);
  return { gs: members.reduce((s, m) => s + m.gs, 0) / n, ap: ap / n, sp: sp / n };
}

/**
 * What a guild wears, for the stage table, read off the fight's own units (combat-party.ts buildParty: each member in their role's posture or
 * form, a warrior in its stance, a druid tank in Bear Form, with the class's base, the Strength and Agility that become attack power, the talents
 * and the gear; **no buff**, neither the raid's consumables nor the party auras, for every number): the casters' (Mage, Démoniste and Prêtre
 * damage dealers) average spell power, the healers' average spell power apart, the other damage dealers' average attack power, and the tanks'
 * average life (`stats.hpMax`).
 */
export function stageNumbers(g: Game, members: readonly GuildMember[]): { casterSp: number; healerSp: number; ap: number; tankLife: number } {
  const { party, units } = buildParty(g, null, { mates: members.map((m) => guildMate(m, false)), run: true, strangerGs: CONFIG.raid.strangerGs });
  const caster: number[] = [];
  const healer: number[] = [];
  const ap: number[] = [];
  const life: number[] = [];
  for (const u of party) {
    const m = units.get(u.id);
    if (!m || m.me || m.pet) continue;
    if (m.role === 'tank') life.push(u.stats.hpMax);
    else if (m.role === 'heal') healer.push(u.stats.sp);
    else if (CASTERS.has(m.cls)) caster.push(u.stats.sp);
    else ap.push(u.stats.ap);
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  return { casterSp: mean(caster), healerSp: mean(healer), ap: mean(ap), tankLife: mean(life) };
}

/** The classes whose damage dealers cast: their spell power is what they bring, not attack power. */
const CASTERS: ReadonlySet<string> = new Set(['Mage', 'Démoniste', 'Prêtre']);
