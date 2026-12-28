import { tr } from '../i18n/index.ts';
import { spellById } from '../content/index.ts';
import type { ClassSpellLine, ClassSpellRank, SpellDef } from '../content/types.ts';
import { ROTATION_SLOTS, isHeal, isStrike } from './bar.ts';
import { compact, resolveRotation, type Form, type Resolved, type Unit } from './combat/index.ts';
import { racialLinesOf, racialSpellIds } from './combat/racials.ts';
import { afterHiding, highestKnown, isHidden } from './combat/spells.ts';
import { HERO_ID } from './combat-party.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { poisonsChanged } from './poisons.ts';
import { activePosture, formOfSpell, postureChanged, postureDef, postureSpell, resolvePosture } from './posture.ts';
import { buildLines, heldLines, matchingVariant, npcTalents } from './talents.ts';
import { onBar } from './uses.ts';
import { money, ROLE_LABEL } from './text.ts';
import { BAR_FORMS, type ClassId, type Mate, type Role } from './types.ts';

/* The Town's class trainer: Classic's talent reset costs gold on a ladder; the role (Player.role) is free to change (sim/talents.ts holds both commands). */

const RESPEC = CONFIG.respec;

/** The next talent reset's price in copper: Classic's ladder by reset so far (CONFIG.respec.costs), the last kept. Not priced by reputation. */
export const respecPrice = (g: Game): number => RESPEC.costs[Math.min(g.player.respecs, RESPEC.costs.length - 1)];

/** The class trainer is at the Town: his service only happens while the Town window is open, like the innkeeper's. */
const TOWN = tr('L’entraîneur de ta classe est en ville : passe la nuit à l’auberge.');

/** The spec's name for a role of the hero's class (« Ombre »; the role's label when the base has none). */
export const specName = (g: Game, role: Role): string => g.hero.def.specs[role]?.name ?? ROLE_LABEL[role];

/** The hero can't change their role or forget their talents in a group, nor away from the Town (the class trainer's service happens while the Town window is open). */
function trainerBlock(g: Game, what: string): string | null {
  if (g.mode !== 'zone' || g.queue) return tr`Tu ne peux pas ${what} en groupe.`;
  if (!g.zone.shop) return TOWN;
  return null;
}

/** Why the hero can't take that role now (null: they can, free): in a group, the Town, a role the class lacks, the same role. */
export function roleBlock(g: Game, role: Role): string | null {
  const away = trainerBlock(g, tr('changer de spécialisation'));
  if (away) return away;
  if (!g.hero.roles.includes(role)) return tr`${g.hero.gender === 'f' ? tr('Une') : tr('Un')} ${g.hero.clsName.toLowerCase()} ne peut pas tenir ce rôle.`;
  if (role === g.player.role) return tr('C’est déjà ta spécialisation.');
  return null;
}

/** Why the hero can't forget their talents now (null: they can): in a group, the Town, no talent to forget, the gold. */
export function resetBlock(g: Game): string | null {
  const away = trainerBlock(g, tr('oublier tes talents'));
  if (away) return away;
  if (!Object.keys(g.player.talents).length) return tr('Tu n’as aucun talent à oublier.');
  const price = respecPrice(g);
  if (g.player.gold < price) return tr`Il te faut ${money(price)} pour oublier tes talents.`;
  return null;
}

/* ---------- the spells: the trainer teaches the ranks, the bar orders the lines ---------- */

/** The class's trainer, as the chat names him (« le maître des mages »). */
const TRAINER: Record<string, string> = {
  Guerrier: tr('guerriers'), Paladin: tr('paladins'), Chasseur: tr('chasseurs'), Voleur: tr('voleurs'), 'Prêtre': tr('prêtres'), Chaman: 'chamans',
  Mage: 'mages', 'Démoniste': tr('démonistes'), Druide: tr('druides'),
};
export const trainerName = (cls: ClassId): string => tr`maître des ${TRAINER[cls] ?? cls.toLowerCase()}`;

/** The class's lines (the world's `classSpells`). */
const linesOf = (g: Game): ClassSpellLine[] => (g.content.classSpells[g.player.cls]?.lines ?? []).filter((l) => !l.races || l.races.includes(g.player.race));

/** The form of the posture in effect, what the hero's next fight starts in. */
function postureForm(g: Game): Form {
  const line = activePosture(g);
  return (line ? formOfSpell(postureSpell(g, line)) : null) ?? 'none';
}

/** The fight under way, the zone's or the run's. */
export function liveFight(g: Game) {
  const z = g.zone;
  if (g.mode === 'zone') return z.fight && (z.phase === 'fight' || z.phase === 'die') ? z.fight : null;
  const r = g.run;
  return r?.fight && r.mode === 'fight' ? r.fight : null;
}

/** The hero's unit of the fight under way. */
const fightUnit = (g: Game): Unit | undefined => liveFight(g)?.combat.units.get(HERO_ID);

/** The form the hero's unit of the fight under way is in (the player frame's life reads it); none out of a fight. */
export const fightForm = (g: Game): Form => fightUnit(g)?.form ?? 'none';

/** The form the hero is in now: in a fight the unit's own (a rogue's stealth ends at the opener), else the posture's. */
export const heroForm = (g: Game): Form => fightUnit(g)?.form ?? postureForm(g);

/**
 * Whether a member of the group looks hidden: out of a fight by their form (the hero's posture, a partner's role's automatic one), in
 * one if it began hidden, which their unit's posture says (the engine's stealth ends at the opener's record, a moment before the screen
 * plays it: the choreography's `seen` says when they are seen). A pet never is.
 */
export function memberHidden(g: Game, m: Pick<Mate, 'me' | 'pet' | 'cls' | 'role' | 'level'> & { name?: string }): boolean {
  if (m.pet) return false;
  const f = liveFight(g);
  for (const [id, x] of f?.units ?? []) if (x === m) return isHidden(formOfSpell(f!.combat.units.get(id)?.posture) ?? 'none');
  if (m.me) return isHidden(postureForm(g));
  const level = m.level ?? g.player.level;
  const talents = npcTalents(g.content, m.cls, m.role, m.name ?? '', level);
  const line = resolvePosture(g.content, m.cls, m.role, null, level, true, talents);
  const form = line ? formOfSpell(highestKnown(g.content, m.cls, line, null, level, talents)) : null;
  return !!form && isHidden(form);
}

/** The bar the player arranged for a form (out of the forms with a bar: their own); null: they have not, its default plays. */
function arrangedBar(g: Game, form: Form = heroForm(g)): Array<string | null> | null {
  const key = BAR_FORMS.find((f) => f === form);
  return key ? g.player.formBars[key] ?? null : g.player.bar;
}

/**
 * The role whose rotation a form plays by default: a beast's, the one that declares that form its default (bear the tank's, cat the
 * DPS's), whatever the spec, since a beast casts its own lines only (combat/spells.ts formAllowsSpell). Any other leaves the spec's role.
 */
function defaultBarRole(g: Game, form: Form): Role {
  if (form !== 'bear' && form !== 'cat') return g.hero.role;
  const def = postureDef(g.content, g.player.cls);
  const line = def?.lines.find((l) => formOfSpell(postureSpell(g, l)) === form);
  if (!def || !line) return g.hero.role;
  if (def.defaults[g.hero.role]?.includes(line)) return g.hero.role;
  return (Object.keys(def.defaults) as Role[]).find((r) => def.defaults[r]?.includes(line)) ?? g.hero.role;
}

/** The line names of a form's default bar (by default, the form the hero is in): the rotation of their spec or of their beast, padded to the bar's ten slots with nulls. */
export function defaultBar(g: Game, form: Form = heroForm(g)): Array<string | null> {
  const { cls, talents } = g.player;
  const own = form !== 'none' ? g.content.classes[cls]?.hero?.formRotations?.[form] : undefined;
  const role = defaultBarRole(g, form);
  // A form's own lines, the ones the hero holds; else the rotation of the build their talents look like (sim/talents.ts), or the role's.
  const lines: Array<string | null> = own ? heldLines(g.content, cls, own, talents).slice(0, ROTATION_SLOTS) : [...buildLines(g.content, cls, role, talents, matchingVariant(g.content, cls, role, talents))];
  while (lines.length < ROTATION_SLOTS) lines.push(null);
  return lines;
}

/** The bar as it plays: the one the player arranged for the form the hero is in, else that form's default. Always ten slots. */
export const barOf = (g: Game): Array<string | null> => {
  const form = heroForm(g);
  const own = arrangedBar(g, form);
  const bar = own ? [...own] : defaultBar(g, form);
  while (bar.length < ROTATION_SLOTS) bar.push(null);
  return bar.slice(0, ROTATION_SLOTS);
};

/**
 * The line names the bar plays now: `barOf`, and, on the spec's default bar that has nothing to strike or heal with yet, the
 * class's starting spells in its empty slots (a full bar: in the last slots whose line the hero has no rank of yet, a mage's
 * Frostbolt before level 4: the slot plays nothing), as `heroRotation` adds them for the fight. What the bar shows (sim/bar-cells.ts) and
 * what its commands start from, so a first click on a line that only the fallback plays moves that line.
 */
export function playedBar(g: Game): Array<string | null> {
  const p = g.player;
  const bar = barOf(g);
  if (arrangedBar(g, heroForm(g))) return bar;
  const lines = bar.filter((l): l is string => !!l && onBar(g.content, p.cls, l));
  if (compact(resolveRotation(g.content, p.cls, lines, new Set([...p.spells, ...racialSpellIds(g.content, p.race, p.cls)]), p.level)).some((r) => isStrike(r.spell) || isHeal(r.spell))) return bar;
  const start = (g.content.classSpells[p.cls]?.start ?? []).map((id) => spellById(g.content, id).line).filter((l) => l && !bar.includes(l) && onBar(g.content, p.cls, l));
  const known = new Set([...p.spells, ...racialSpellIds(g.content, p.race, p.cls)]);
  const unplayed = (l: string | null): boolean => !!l && onBar(g.content, p.cls, l) && !highestKnown(g.content, p.cls, l, known, p.level);
  for (const line of start) {
    const hole = bar.indexOf(null);
    const at = hole >= 0 ? hole : bar.findLastIndex(unplayed);
    if (at < 0) break;
    bar[at] = line;
  }
  return bar;
}

/**
 * The hero's rotation for the engine: each line of the bar, in slot order, at the highest rank they know (a line with no
 * known rank is skipped, the empty slots too). A default bar that has nothing to strike or heal with yet (a mage's
 * Fireball is not in the spec's rotation, a feral druid learns his forms at 10) plays the class's starting spells too, so
 * a first-level hero is never left to its fists.
 */
export function heroRotation(g: Game, form: Form = postureForm(g)): Resolved[] {
  const p = g.player;
  // Stealth ends at the opener: the fight goes on with the bar of the form it leaves (heroStealthRotation is the one in it).
  const fights = isHidden(form) ? afterHiding(form) : form;
  const own = arrangedBar(g, fights);
  // (The bar plays rotation lines only: a posture, a road spell or a utility alone is never on it.)
  const lines = (own ?? defaultBar(g, fights)).filter((l): l is string => !!l && onBar(g.content, p.cls, l));
  // (A racial the player dragged onto the bar resolves: the race's actives are known to it.)
  const known = new Set([...p.spells, ...racialSpellIds(g.content, p.race, p.cls)]);
  const rot = compact(resolveRotation(g.content, p.cls, lines, known, p.level));
  if (!own && !rot.some((r) => isStrike(r.spell) || isHeal(r.spell))) {
    const start = (g.content.classSpells[p.cls]?.start ?? []).map((id) => spellById(g.content, id).line).filter((l) => l && !lines.includes(l) && onBar(g.content, p.cls, l));
    rot.push(...compact(resolveRotation(g.content, p.cls, start, known, p.level)));
  }
  return rot;
}

/**
 * What a hidden hero plays until they are seen (Unit.stealthRotation): the bar arranged in that form, else its default. Null for a
 * rogue on default bars: `heroRotation` holds their openers and the rest, as it always has. A druid's Prowl always has its own: its
 * openers are no line of the cat's bar.
 */
export function heroStealthRotation(g: Game, form: Form = 'stealth'): Resolved[] | null {
  const p = g.player;
  if (form === 'stealth' && !p.bar && !p.formBars.stealth) return null;
  const lines = (arrangedBar(g, form) ?? defaultBar(g, form)).filter((l): l is string => !!l && onBar(g.content, p.cls, l));
  return compact(resolveRotation(g.content, p.cls, lines, new Set([...p.spells, ...racialSpellIds(g.content, p.race, p.cls)]), p.level));
}

/** A rank the trainer can teach now. */
export interface Learnable {
  line: ClassSpellLine;
  rank: ClassSpellRank;
  spell: SpellDef;
  /** Copper. */
  price: number;
}

/**
 * The ranks of the class's lines the hero can learn: their level reached, not known yet, and the rank before it (if any)
 * known. In level order (then price, then the line's name).
 */
export function learnable(g: Game): Learnable[] {
  const p = g.player;
  const known = new Set(p.spells);
  const out: Learnable[] = [];
  for (const line of linesOf(g)) {
    // A talent's line: its first rank comes from the talent (sim/talents.ts learnTalents), the later ones from the trainer once the hero holds it.
    if (line.talent !== undefined && !p.talents[line.talent]) continue;
    for (let i = 0; i < line.ranks.length; i++) {
      const rank = line.ranks[i];
      if (known.has(rank.id)) continue;
      if (i === 0 && line.talent !== undefined) break;
      if (rank.level <= p.level && (i === 0 || known.has(line.ranks[i - 1].id))) out.push({ line, rank, spell: spellById(g.content, rank.id), price: rank.price });
      break;
    }
  }
  return out.sort((a, b) => a.rank.level - b.rank.level || a.price - b.price || (a.line.line < b.line.line ? -1 : 1));
}

/**
 * What the trainer will teach later (the book's « Plus tard »): per line, the next rank the hero doesn't know when its level is still
 * ahead, so a line shows once, never every future rank, and never beside its own `learnable` rank. Same race filter and talent rule as
 * `learnable`. In level order, then the line's name.
 */
export function upcoming(g: Game): Learnable[] {
  const p = g.player;
  const known = new Set(p.spells);
  const out: Learnable[] = [];
  for (const line of linesOf(g)) {
    if (line.talent !== undefined && !p.talents[line.talent]) continue;
    const i = line.ranks.findIndex((r) => !known.has(r.id));
    if (i < 0 || (i === 0 && line.talent !== undefined)) continue;
    const rank = line.ranks[i];
    if (rank.level > p.level) out.push({ line, rank, spell: spellById(g.content, rank.id), price: rank.price });
  }
  return out.sort((a, b) => a.rank.level - b.rank.level || (a.line.fr < b.line.fr ? -1 : a.line.fr > b.line.fr ? 1 : 0));
}

/**
 * The ranks the class trainer starts teaching at `level` (Classic's: each rank has its level), the ones the hero doesn't know
 * yet, in the class's line order: what the level-up announces (ui/ding.ts). The rank before one that isn't learned is no
 * condition here (the trainer lists it when it comes up); `price` is the trainer's.
 */
export function ranksAt(g: Game, level: number): Learnable[] {
  const known = new Set(g.player.spells);
  const out: Learnable[] = [];
  for (const line of linesOf(g)) {
    if (line.talent !== undefined && !g.player.talents[line.talent]) continue;
    for (const [i, rank] of line.ranks.entries()) {
      if (i === 0 && line.talent !== undefined) continue;
      if (rank.level === level && !known.has(rank.id)) out.push({ line, rank, spell: spellById(g.content, rank.id), price: rank.price });
    }
  }
  return out;
}

/** A rank as the chat writes it: « Boule de feu (rang 4) » (no rank for a line of one). */
export const rankText = (l: Learnable): string => `${l.line.fr}${l.line.ranks.length > 1 ? tr` (rang ${l.rank.rank})` : ''}`;

/** Why the hero can't learn that spell now (null: they can): the Town, the rank, the gold. */
export function trainBlock(g: Game, id: number): string | null {
  if (g.mode !== 'zone' || !g.zone.shop) return TOWN;
  const l = learnable(g).find((x) => x.rank.id === id);
  if (!l) return tr('Tu ne peux pas encore apprendre ce sort.');
  if (g.player.gold < l.price) return tr`Il te faut ${money(l.price)} pour apprendre ${rankText(l)}.`;
  return null;
}

/** Learns one rank: its price paid, the spell known. */
function learn(g: Game, l: Learnable): void {
  g.player.gold -= l.price;
  g.player.spells.push(l.rank.id);
  // A rank the posture's automatic pick may be waiting for (Bear Form at 10, the Voidwalker…).
  postureChanged(g);
  poisonsChanged(g);
}

/** « Apprendre » in the Town window (the `train` command): one rank for its price, a line of the chat. */
export function trainSpell(g: Game, id: number): boolean {
  const why = trainBlock(g, id);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const l = learnable(g).find((x) => x.rank.id === id)!;
  learn(g, l);
  g.say(tr`Tu apprends ${rankText(l)} pour ${money(l.price)}.`, 'gold', 'loot');
  g.touch('save', 'hud', 'shop');
  return true;
}

/**
 * Spells wait (issues #502, #522): « Apprendre automatiquement » is on and the purse pays every rank `learnable` lists (one rank a line:
 * a rank opens the next of its line only once learned), or pays a rank of a line on the bar. The hero then ends his outing at the nearest
 * town that has his class trainer; otherwise he buys at the next night spent in a town that has it.
 */
export const trainWaits = (g: Game): boolean => {
  if (!g.settings.autoTrain) return false;
  const list = learnable(g);
  if (list.reduce((sum, l) => sum + l.price, 0) <= g.player.gold && list.length) return true;
  const bar = playedBar(g);
  return list.some((l) => l.price <= g.player.gold && bar.includes(l.line.line));
};

/** What the night's training did: the ranks learned, the copper spent, and whether the gold ran out before the list did. */
export interface TrainResult {
  trained: number[];
  spent: number;
  short: boolean;
}

/**
 * The night's training (« Apprendre automatiquement »): every learnable rank in level order, as far as the gold goes (a
 * rank opens the next of its line, which comes in its turn); one line names them. It stops at the first rank the gold
 * doesn't pay. A purse short of the whole list buys the ranks of the bar's lines first.
 */
export function autoTrain(g: Game): TrainResult {
  const res: TrainResult = { trained: [], spent: 0, short: false };
  if (!g.settings.autoTrain) return res;
  const learned: string[] = [];
  let shortOf: Learnable | null = null;
  for (;;) {
    // A purse short of the whole list buys the bar's ranks first (the trip was made for them); one that covers it keeps the level order.
    const list = learnable(g);
    const bar = playedBar(g);
    const poor = list.reduce((sum, l) => sum + l.price, 0) > g.player.gold;
    const next = (poor && list.find((l) => l.price <= g.player.gold && bar.includes(l.line.line))) || list[0];
    if (!next) break;
    if (next.price > g.player.gold) {
      shortOf = next;
      break;
    }
    learn(g, next);
    res.trained.push(next.rank.id);
    res.spent += next.price;
    learned.push(rankText(next));
  }
  if (learned.length) {
    g.say(tr`Le ${trainerName(g.player.cls)} t’enseigne : ${learned.join(', ')} (${money(res.spent)}).`, 'gold', 'loot');
    g.touch('save', 'hud');
  }
  if (shortOf) {
    res.short = true;
    g.say(tr`Pas assez d’or pour apprendre ${rankText(shortOf)} : ${money(shortOf.price)}.`, 'orange');
  }
  return res;
}

/** « Nouveaux sorts chez le maître des mages » once a level-up opens ranks. */
export function trainerNews(g: Game): void {
  const open = learnable(g);
  if (!open.length) return;
  const at = tr`Nouveaux sorts chez le ${trainerName(g.player.cls)}`;
  // What happens next: the night's training (zone/inn.ts) when the setting is on and the purse pays; an order to a town (zone/step.ts) learns from a master within reach there.
  const then = !g.settings.autoTrain
    ? tr('à apprendre en ville, à l’onglet « Entraîneur » (ou coche « Apprendre les sorts automatiquement » dans Aventure).')
    : trainWaits(g)
      ? tr('ton héros les apprend à son prochain passage en ville (pour l’y envoyer : un clic sur une auberge de la carte).')
      : tr`il te faut ${money(Math.min(...open.map((l) => l.price)))} ; ton héros les apprend en ville dès que l’or suffit.`;
  g.say(`${at} : ${then}`, 'gold');
}

export function setAutoTrain(g: Game, on: boolean): void {
  g.settings.autoTrain = !!on;
  g.touch('save', 'shop');
}

/* ---------- the bar ---------- */

/** The bar's slot as a valid index. */
const slotOk = (n: number): boolean => Number.isInteger(n) && n >= 0 && n < ROTATION_SLOTS;

/** Writes a new bar (always ten slots) for the form the hero is in: the player's own from now on. */
function setBar(g: Game, bar: Array<string | null>): void {
  const form = BAR_FORMS.find((f) => f === heroForm(g));
  if (form) g.player.formBars[form] = bar;
  else g.player.bar = bar;
  g.touch('save', 'hud');
}

/**
 * Puts a line of the class on a slot: what was there goes to the line's old slot when it was on the bar (a swap), else it
 * is replaced.
 */
export function placeSpell(g: Game, line: string, slot: number): boolean {
  // (A racial active is a line the hero holds from the start: the race's, never another's.)
  const mine = linesOf(g).some((l) => l.line === line) || racialLinesOf(g.content, g.player.race, g.player.cls).some((l) => l.line === line);
  if (!slotOk(slot) || !mine || !onBar(g.content, g.player.cls, line)) return false;
  const bar = playedBar(g);
  const from = bar.indexOf(line);
  if (from === slot) return true;
  if (from >= 0) bar[from] = bar[slot];
  bar[slot] = line;
  setBar(g, bar);
  return true;
}

/** Empties a slot. */
export function removeSlot(g: Game, slot: number): boolean {
  if (!slotOk(slot)) return false;
  const bar = playedBar(g);
  bar[slot] = null;
  setBar(g, bar);
  return true;
}

/** Swaps two slots. */
export function swapSlots(g: Game, a: number, b: number): boolean {
  if (!slotOk(a) || !slotOk(b)) return false;
  const bar = playedBar(g);
  [bar[a], bar[b]] = [bar[b], bar[a]];
  setBar(g, bar);
  return true;
}
