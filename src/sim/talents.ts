import { enOf } from '../content/names.ts';
import { tr } from '../i18n/index.ts';
import { spentInTab, talentGate } from '../content/talent-rules.ts';
import type { BuildDef, ClassSpellLine, Content, TalentDef, TalentTab } from '../content/types.ts';
import type { Game } from './game.ts';
import { canWear } from './items.ts';
import { bagPut, countOf } from './player.ts';
import { postureChanged } from './posture.ts';
import { poisonsChanged } from './poisons.ts';
import { fnv1a } from './rng.ts';
import { ROLE_LABEL, money } from './text.ts';
import { ROTATION_SLOTS, rotationOf } from './bar.ts';
import { liveFight, resetBlock, respecPrice, roleBlock, specName } from './trainer.ts';
import { bagRoom } from './road.ts';
import { BAR_FORMS, DOLL_SLOTS, type BarForm, type ClassId, type Mate, type Role } from './types.ts';

/*
 * The hero's talents (Classic's trees: the world's talentTabs and talents): the points by level, the rules of spending them (shared
 * with the talent window, which validates its pending clicks with `canLearn` and sends them all at once in `learnTalents`), the
 * trainer's reset, the free change of role, the spec the trees give, and the builds of everyone else: a partner, a guild member, an
 * enemy player or a raid seat holds the first points of a suggested build of their class and role (`npcTalents`), the same rule for
 * everyone. Pure of the DOM, the clock and Math.random. With a world that has no trees (the table empty) everything here is inert.
 */

/** A talent set as the sim holds it: talent id → rank. */
export type Talents = Readonly<Record<number, number>>;

/* ---------- the content's index ---------- */

interface Index {
  /** The class's tabs, in `order`. */
  tabs: Map<string, TalentTab[]>;
  /** A tab's talents, in tier then column order. */
  byTab: Map<number, TalentDef[]>;
  /** A class's talents by name (a build names them). */
  byName: Map<string, Map<string, TalentDef>>;
  tabById: Map<number, TalentTab>;
}

const indexes = new WeakMap<Content, Index>();

function indexOf(content: Content): Index {
  let ix = indexes.get(content);
  if (ix) return ix;
  const tabs = new Map<string, TalentTab[]>();
  const tabById = new Map<number, TalentTab>();
  for (const t of content.talentTabs) {
    tabById.set(t.id, t);
    (tabs.get(t.cls) ?? tabs.set(t.cls, []).get(t.cls)!).push(t);
  }
  for (const list of tabs.values()) list.sort((a, b) => a.order - b.order);
  const byTab = new Map<number, TalentDef[]>();
  const byName = new Map<string, Map<string, TalentDef>>();
  for (const d of Object.values(content.talents)) {
    (byTab.get(d.tab) ?? byTab.set(d.tab, []).get(d.tab)!).push(d);
    const cls = tabById.get(d.tab)?.cls;
    if (cls) (byName.get(cls) ?? byName.set(cls, new Map()).get(cls)!).set(enOf(d), d);
  }
  for (const list of byTab.values()) list.sort((a, b) => a.tier - b.tier || a.col - b.col);
  ix = { tabs, byTab, byName, tabById };
  indexes.set(content, ix);
  return ix;
}

/* ---------- the points ---------- */

/** The talent points a hero of that level has earned in all (`talentPoints`: one a level from 10, 51 at 60); 0 when the world has no trees. */
export const pointsAt = (content: Content, level: number): number => content.talentPoints[Math.min(Math.max(0, Math.floor(level)), content.talentPoints.length - 1)] ?? 0;

/** The points a set holds in one tree. */
export const spentIn = (content: Content, talents: Talents, tabId: number): number => spentInTab(content.talents, talents, tabId);

/** The points a set holds in all. */
export const spent = (talents: Talents): number => Object.values(talents).reduce((n, r) => n + r, 0);

/** The points still to spend (never below 0). */
export const freePoints = (content: Content, level: number, talents: Talents): number => Math.max(0, pointsAt(content, level) - spent(talents));

/** A class's three trees in order (empty for a world without talents). */
export const classTabs = (content: Content, cls: ClassId): readonly TalentTab[] => indexOf(content).tabs.get(cls) ?? [];

/** A tree's talents in tier then column order. */
export const tabTalents = (content: Content, tabId: number): readonly TalentDef[] => indexOf(content).byTab.get(tabId) ?? [];

/** The class a talent belongs to, or undefined (no such talent). */
const classOfTalent = (content: Content, def: TalentDef | undefined): ClassId | undefined => (def ? indexOf(content).tabById.get(def.tab)?.cls : undefined);

/* ---------- the rule ---------- */

/**
 * Whether one more point may go into talent `id` for a hero of that class and level holding `talents`: null when it may, else the
 * reason, in French, for the player: not the class's talent, no free point, already at its last rank, the tree lacks points
 * (« Il faut 5 points en Arms »: a tier t needs 5 × t points spent in its tree) or the prerequisite is not at its rank.
 */
export function canLearn(content: Content, cls: ClassId, level: number, talents: Talents, id: number): string | null {
  const def = content.talents[id];
  if (!def || classOfTalent(content, def) !== cls) return tr('Ce talent n’est pas celui de ta classe.');
  if (freePoints(content, level, talents) <= 0) return tr('Tu n’as plus de point de talent à dépenser.');
  if ((talents[id] ?? 0) >= def.ranks.length) return tr`${def.name} est déjà à son dernier rang.`;
  const gate = talentGate(content.talents, def, talents);
  if (gate?.kind === 'tier') return tr`Il faut ${gate.need} points en ${indexOf(content).tabById.get(def.tab)?.name ?? tr('cet arbre')}.`;
  if (gate?.kind === 'req') return tr`Il faut ${content.talents[gate.talent]?.name ?? tr('un autre talent')} au rang ${gate.rank}.`;
  return null;
}

/**
 * Whether a whole set is a legal spending for a hero of that class and level: some order exists in which every point was legal.
 * Tier by tier is enough: a point of tier t only asks for points of lower tiers of its own tree (5 × t of them) and its prerequisite
 * (a lower tier, at its last rank), and a point of a higher tier never helps a lower one, so adding the set's points in ascending
 * tier order (every rank of a talent together) lets each point see all the lower-tier points the set holds, the most any order
 * could give it. The points' budget is checked as the replay goes (`canLearn`).
 */
export function legal(content: Content, cls: ClassId, level: number, talents: Talents): boolean {
  const ids = Object.keys(talents).map(Number);
  for (const id of ids) {
    const def = content.talents[id];
    const r = talents[id];
    if (!def || classOfTalent(content, def) !== cls || !Number.isInteger(r) || r < 1 || r > def.ranks.length) return false;
  }
  const built: Record<number, number> = {};
  for (const id of ids.sort((a, b) => content.talents[a].tier - content.talents[b].tier || a - b)) {
    for (let k = 0; k < talents[id]; k++) {
      if (canLearn(content, cls, level, built, id)) return false;
      built[id] = (built[id] ?? 0) + 1;
    }
  }
  return true;
}

/* ---------- the spec the trees give ---------- */

/** The tree with the most points (ties to the lower `order`); null with no point. */
export function specTab(content: Content, cls: ClassId, talents: Talents): TalentTab | null {
  let best: TalentTab | null = null;
  let most = 0;
  for (const t of classTabs(content, cls)) {
    const n = spentIn(content, talents, t.id);
    if (n > most) {
      best = t;
      most = n;
    }
  }
  return best;
}

/** The hero's spec as the UI and the chat name it: their strongest tree's name, else the name of their role's spec (« Ombre »). */
export const specLabel = (g: Game): string => specTab(g.content, g.player.cls, g.player.talents)?.name ?? specName(g, g.player.role);

/* ---------- learning ---------- */

/** The rank-1 spell line a talent grants (an active talent: `TalentDef.line`), or null. */
const grantedLine = (g: Game, def: TalentDef): ClassSpellLine | null => (def.line ? g.content.classSpells[g.player.cls]?.lines.find((l) => l.line === def.line) ?? null : null);

/** Why these picks cannot be learned now (null: they can, all of them, in this order): a fight under way, or a pick `canLearn` refuses. */
export function learnTalentsBlock(g: Game, picks: readonly number[]): string | null {
  const p = g.player;
  if (!Array.isArray(picks) || !picks.length || !picks.every((n) => Number.isInteger(n))) return tr('Aucun talent choisi.');
  if (liveFight(g)) return tr('Tu ne peux pas changer tes talents en plein combat.');
  const have: Record<number, number> = { ...p.talents };
  for (const id of picks) {
    const why = canLearn(g.content, p.cls, p.level, have, id);
    if (why) return why;
    have[id] = (have[id] ?? 0) + 1;
  }
  return null;
}

/**
 * « Apprendre » in the talent window (the `learnTalents` command): the picks in click order, all or nothing. Each newly learned active
 * talent grants its line's first rank and takes the first empty slot of the bar the hero arranged (an automatic bar plays the rotation's lines).
 */
export function learnTalents(g: Game, picks: readonly number[]): boolean {
  const why = learnTalentsBlock(g, picks);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const before = p.talents;
  const next: Record<number, number> = { ...before };
  for (const id of picks) next[id] = (next[id] ?? 0) + 1;
  p.talents = next;
  for (const id of picks) {
    if (before[id]) continue;
    const line = grantedLine(g, g.content.talents[id]);
    if (!line) continue;
    const first = line.ranks[0].id;
    if (!p.spells.includes(first)) p.spells.push(first);
    // Each bar the player arranged (the one out of forms and the forms' own, a beast's aside: it casts its own lines only) seats it in its first empty slot.
    for (const bar of [p.bar, ...BAR_FORMS.filter((f) => !BEAST_BAR_FORMS.includes(f)).map((f) => p.formBars[f])]) {
      if (!bar || bar.includes(line.line)) continue;
      const hole = bar.indexOf(null);
      if (hole >= 0) bar[hole] = line.line;
      else if (bar.length < ROTATION_SLOTS) bar.push(line.line);
    }
  }
  g.refreshHero();
  postureChanged(g);
  poisonsChanged(g);
  const names: string[] = [];
  for (const id of new Set(picks)) {
    const def = g.content.talents[id];
    names.push(def.ranks.length > 1 ? tr`${def.name} (rang ${next[id]})` : def.name);
  }
  g.say(tr`Tu apprends ${names.join(', ')}.`, 'gold', 'loot');
  g.touch('save', 'hud', 'talents');
  return true;
}

/**
 * « Oublier tes talents » at the class trainer (the `resetTalents` command, in the Town): pays the ladder's price (`respecPrice`), empties
 * the talents and takes back every spell a talent granted, every rank of it (the first from the talent, the later ones bought at the
 * trainer), with its place on the bars, the totem and poison picks and the posture.
 */
export function resetTalents(g: Game): boolean {
  const why = resetBlock(g);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  // A piece worn only by a talent's weapon skill (a two-hander of Two-Handed Axes and Maces) goes back to the bag with the talent: no room, no reset.
  const lost = DOLL_SLOTS.filter((k) => {
    const it = p.equipment[k];
    return !!it && !canWear(it, g.content, p.cls, p.level, {});
  });
  if (lost.length && p.bag.length + lost.length > bagRoom(g)) {
    g.say(tr('Ton sac est trop plein pour y ranger ce que tes talents te laissaient porter.'), 'red');
    return false;
  }
  const price = respecPrice(g);
  p.gold -= price;
  p.respecs++;
  p.talents = {};
  for (const k of lost) {
    const it = p.equipment[k]!;
    delete p.equipment[k];
    bagPut(g, it, countOf(it), true);
  }
  const lines = (g.content.classSpells[p.cls]?.lines ?? []).filter((l) => l.talent !== undefined);
  const names = new Set(lines.map((l) => l.line));
  const ids = new Set(lines.flatMap((l) => l.ranks.map((r) => r.id)));
  p.spells = p.spells.filter((id) => !ids.has(id));
  const strip = (bar: Array<string | null>): Array<string | null> => bar.map((l) => (l && names.has(l) ? null : l));
  if (p.bar) p.bar = strip(p.bar);
  for (const [form, bar] of Object.entries(p.formBars)) p.formBars[form as keyof typeof p.formBars] = strip(bar);
  for (const [el, line] of Object.entries(p.totems)) if (line && names.has(line)) delete p.totems[el as keyof typeof p.totems];
  for (const [hand, line] of Object.entries(p.poisons)) if (line && names.has(line)) delete p.poisons[hand as keyof typeof p.poisons];
  if (p.posture && names.has(p.posture)) p.posture = null;
  g.refreshHero();
  postureChanged(g);
  poisonsChanged(g);
  g.say(tr`Tu oublies tes talents. ${money(price)}`, 'gold');
  g.touch('save', 'hud', 'inventory', 'shop', 'party', 'talents');
  return true;
}

/**
 * « Changer » at the class trainer (the `setRole` command, in the Town): sets the role, free, rebuilds the hero's kit and seats them in
 * it in the zone group. The gear stays on: what it is worth follows the new role. The talents are the player's own and stay.
 */
export function setRole(g: Game, role: Role): boolean {
  const why = roleBlock(g, role);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  p.role = role;
  g.refreshHero();
  // A posture the hero pinned was for the other role: the new one starts on its automatic pick.
  if (p.posture !== null) p.posture = null;
  postureChanged(g);
  poisonsChanged(g);
  for (const m of g.group) if (m.me) m.role = role;
  g.say(tr`Te voilà ${specLabel(g)} (${ROLE_LABEL[role]}).`, 'gold');
  // The new role plays its own rotation: the bars the player arranged were for the other one.
  if (p.bar || Object.keys(p.formBars).length) {
    p.bar = null;
    p.formBars = {};
    g.say(tr('Ta barre de sorts revient à la rotation de ta spécialisation.'), 'faint');
  }
  g.touch('save', 'hud', 'inventory', 'shop', 'party', 'queue', 'talents');
  return true;
}

/* ---------- the builds of everyone else ---------- */

const NONE: Talents = Object.freeze({});

/** The bars of the druid's beasts: they cast their own lines only, a talent's spell does not go on them. */
const BEAST_BAR_FORMS: readonly BarForm[] = ['bear', 'cat', 'prowl'];

/** A class's suggested builds for a role (`classes.<cls>.hero.builds`): 1 to 3 variants, each an ordered list of picks, some with their rotation. */
const variantsOf = (content: Content, cls: ClassId, role: Role): readonly BuildDef[] => content.classes[cls]?.hero?.builds?.[role] ?? [];

/** The picks of a variant, whichever way it is written. */
const picksOf = (b: BuildDef): readonly string[] => (Array.isArray(b) ? b : b.picks);

/** The variants a class has for a role. */
export const buildCount = (content: Content, cls: ClassId, role: Role): number => variantsOf(content, cls, role).length;

/** The rotation a variant carries (`{ picks, rotation }`), or null: the role's rotation serves. `variant` wraps around. */
export function buildRotation(content: Content, cls: ClassId, role: Role, variant: number): readonly string[] | null {
  const variants = variantsOf(content, cls, role);
  if (!variants.length) return null;
  const b = variants[((variant % variants.length) + variants.length) % variants.length];
  return Array.isArray(b) ? null : (b.rotation ?? null);
}

/** The lines of a list a person holds: every line no talent grants, and a talent's line with that talent. */
export function heldLines(content: Content, cls: ClassId, list: readonly string[], talents: Talents | undefined): string[] {
  const lines = content.classSpells[cls]?.lines ?? [];
  return list.filter((name) => {
    const t = lines.find((l) => l.line === name)?.talent;
    return t === undefined || !!talents?.[t];
  });
}

/**
 * The lines someone with these talents plays by default in a role, out of a form with a bar of its own: their variant's rotation
 * once they hold one of the talent lines it lists (the first ten lines of it they hold), else the role's rotation as `rotationOf`
 * gives it. So a person without a talent line plays the role's old ten, and one whose build is not complete yet plays their
 * variant's list without the lines they do not hold, the next ones of the list taking their place. `variant` null or a variant
 * without a rotation: the role's.
 */
export function buildLines(content: Content, cls: ClassId, role: Role, talents: Talents | undefined, variant: number | null): readonly string[] {
  const own = variant === null ? null : buildRotation(content, cls, role, variant);
  if (own && talents) {
    const lines = content.classSpells[cls]?.lines ?? [];
    const holdsOne = own.some((name) => {
      const t = lines.find((l) => l.line === name)?.talent;
      return t !== undefined && !!talents[t];
    });
    if (holdsOne) return heldLines(content, cls, own, talents).slice(0, ROTATION_SLOTS);
  }
  return rotationOf(content, cls, role, talents);
}

/**
 * The variant whose rotation suits the talents someone holds (the hero, who follows no build): the one listing the most talent
 * lines they hold, the first on a tie; null when none lists any (the role's rotation serves).
 */
export function matchingVariant(content: Content, cls: ClassId, role: Role, talents: Talents): number | null {
  const lines = content.classSpells[cls]?.lines ?? [];
  let best: number | null = null;
  let most = 0;
  variantsOf(content, cls, role).forEach((b, v) => {
    if (Array.isArray(b) || !b.rotation) return;
    const n = b.rotation.filter((name) => {
      const t = lines.find((l) => l.line === name)?.talent;
      return t !== undefined && !!talents[t];
    }).length;
    if (n > most) [best, most] = [v, n];
  });
  return best;
}

/** A variant expanded to one talent id per point, in order (`"Name:3"` is the talent three times). Cached per content. */
const expanded = new WeakMap<Content, Map<string, readonly number[]>>();

/**
 * The talents of a build as one id per point, in order, or an empty list (no build for this class and role, or a world without trees).
 * `variant` wraps around the variants the role has.
 */
export function buildPoints(content: Content, cls: ClassId, role: Role, variant: number): readonly number[] {
  const variants = variantsOf(content, cls, role);
  if (!variants.length || !content.talentPoints.length) return [];
  const v = ((variant % variants.length) + variants.length) % variants.length;
  const key = `${cls}|${role}|${v}`;
  let cache = expanded.get(content);
  if (!cache) expanded.set(content, (cache = new Map()));
  let list = cache.get(key);
  if (!list) {
    const byName = indexOf(content).byName.get(cls);
    const out: number[] = [];
    for (const pick of picksOf(variants[v])) {
      const at = pick.lastIndexOf(':');
      const def = byName?.get(pick.slice(0, at));
      if (!def) throw new Error(`The build of ${cls} (${role}) names no talent: "${pick}"`);
      for (let k = Number(pick.slice(at + 1)); k > 0; k--) out.push(def.id);
    }
    cache.set(key, (list = Object.freeze(out)));
  }
  return list;
}

/** A class's talent id by name, or null (no such talent for this class). */
export const talentIdByName = (content: Content, cls: ClassId, name: string): number | null => indexOf(content).byName.get(cls)?.get(name)?.id ?? null;

/** The index of the first build of the class and role that holds the talent (any rank), or null. */
export function variantHolding(content: Content, cls: ClassId, role: Role, talent: string): number | null {
  const at = variantsOf(content, cls, role).findIndex((b) => picksOf(b).some((p) => p.slice(0, p.lastIndexOf(':')) === talent));
  return at < 0 ? null : at;
}

/** The variant of a build a person has: a hash of their name (FNV-1a, a prefix salt: see mastery.ts). */
export const buildVariant = (name: string, variants: number): number => (variants > 0 ? fnv1a(`build:${name}`) % variants : 0);

/** The variant of a named person of that class and role, or null: no build. */
export const npcVariant = (content: Content, cls: ClassId, role: Role, name: string): number | null => {
  const n = buildCount(content, cls, role);
  return n ? buildVariant(name, n) : null;
};

const resolved = new WeakMap<Content, Map<string, Talents>>();

/**
 * The talents of a person who is not the hero (a partner, a guild member, an enemy player, a raid seat), by the same rules for
 * everyone: the first `pointsAt(level)` points of the variant of the build of their class and role that their name picks
 * (`fnv1a('build:' + name) % variants`). A class and role with no build, or a world without trees, gives the empty set (one frozen
 * shared object). The result is shared and frozen: never mutate it.
 */
export function npcTalents(content: Content, cls: ClassId, role: Role, name: string, level: number): Talents {
  const variants = variantsOf(content, cls, role);
  if (!variants.length || !content.talentPoints.length) return NONE;
  const variant = buildVariant(name, variants.length);
  const points = pointsAt(content, level);
  if (points <= 0) return NONE;
  const key = `${cls}|${role}|${variant}|${points}`;
  let cache = resolved.get(content);
  if (!cache) resolved.set(content, (cache = new Map()));
  let out = cache.get(key);
  if (!out) {
    const ranks: Record<number, number> = {};
    for (const id of buildPoints(content, cls, role, variant).slice(0, points)) ranks[id] = (ranks[id] ?? 0) + 1;
    out = Object.freeze(ranks);
    cache.set(key, out);
  }
  return out;
}

/** `npcTalents` of a Mate of the group, the run or the guild (their level, else the hero's). */
export const mateTalents = (g: Game, m: Pick<Mate, 'cls' | 'role' | 'name' | 'level'>): Talents => npcTalents(g.content, m.cls, m.role, m.name, m.level ?? g.player.level);
