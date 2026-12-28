import { tr } from '../i18n/index.ts';
import { lineOf } from '../content/index.ts';
import type { Content, PoisonsDef, SpellDef } from '../content/types.ts';
import { dualWields } from './items.ts';
import type { PoisonEnchant, Unit } from './combat/types.ts';
import { highestKnown } from './combat/spells.ts';
import type { Game } from './game.ts';
import { knownSet, knownSpell } from './known.ts';
import { whenText } from './posture.ts';
import type { ClassId, Role } from './types.ts';

/*
 * The class's weapon poisons (the rogue's), chosen like the shaman's enchants but one per hand: `Player.poisons[hand]` (no entry:
 * automatic, the role's default among the lines the hero knows, at the highest rank; a line: pinned; 'none': nothing on that
 * hand). A pick is a real cast (the zone's `cast` phase, 3 s for Instant Poison, as Classic), made when the group is next
 * walking, one hand at a time, and the poison stays on the weapon until changed: `ZoneState.poisons` holds the spell applied to
 * each hand, the fight reads it (heroUnitOf). No item or coin, as for the imbues. A partner or an enemy player of the class
 * carries the automatic pick at their level, on every hand they have.
 */

/** `Player.poisons[hand]` for « Aucun »: nothing on that hand. */
export const NO_POISON = 'none';

export const POISON_HANDS = ['main', 'off'] as const;
export type PoisonHand = (typeof POISON_HANDS)[number];

/** The French names of the hands, for the chat and the spellbook (the tab's sections). */
export const HAND_FR: Record<PoisonHand, string> = { main: tr('Main droite'), off: tr('Main gauche') };

/** The class's poisons declaration (base.json `hero.poisons`), or null for a class without one. */
export const poisonsDef = (content: Content, cls: ClassId): PoisonsDef | null => content.classes[cls]?.hero?.poisons ?? null;

/** Every poison line of the class. */
export const poisonLines = (content: Content, cls: ClassId): readonly string[] => poisonsDef(content, cls)?.lines ?? [];

/** The hands the hero holds a poison-able weapon in: the main hand's weapon, and a one-hand weapon in the off hand of a class that dual wields (as combat/stats.ts). */
export function heroHands(g: Game): Record<PoisonHand, boolean> {
  const p = g.player;
  const eq = p.equipment;
  const dual = dualWields(g.content, p.cls, p.level);
  return { main: !!eq.weapon, off: dual && !!eq.weapon && eq.weapon.hand !== 'two' && !!eq.offhand && eq.offhand.kind !== 'shield' };
}

/**
 * The automatic poison of a role on a hand: the first default line with a learned rank (`known` null: any rank the level allows), or
 * null. The off hand reads its own list when the class gives one (`offDefaults`), else the main hand's.
 */
export function resolvePoison(content: Content, cls: ClassId, role: Role, known: ReadonlySet<number> | readonly number[] | null, level: number, talents?: Readonly<Record<number, number>>, hand: PoisonHand = 'main'): string | null {
  const def = poisonsDef(content, cls);
  const list = (hand === 'off' ? def?.offDefaults?.[role] : undefined) ?? def?.defaults[role] ?? [];
  for (const line of list) if (highestKnown(content, cls, line, known, level, talents)) return line;
  return null;
}

/** Whether the hero leaves a hand to the automatic pick (no pick, or a pinned line they have not learned). */
export function poisonIsAuto(g: Game, hand: PoisonHand): boolean {
  const pick = g.player.poisons[hand];
  if (!pick) return true;
  if (pick === NO_POISON) return false;
  return !(poisonLines(g.content, g.player.cls).includes(pick) && knownSpell(g, pick));
}

/** The poison line the hero's pick asks for on a hand now (pinned when learned, none, or the automatic one); null when the hand holds no weapon for it. */
export function wantedPoison(g: Game, hand: PoisonHand): string | null {
  const p = g.player;
  if (!poisonsDef(g.content, p.cls) || !heroHands(g)[hand]) return null;
  const pick = p.poisons[hand];
  if (pick === NO_POISON) return null;
  if (pick && poisonLines(g.content, p.cls).includes(pick) && knownSpell(g, pick)) return pick;
  return resolvePoison(g.content, p.cls, g.hero.role, knownSet(p), p.level, undefined, hand);
}

/** The poisons the hero's picks ask for now, per hand (a hand with none is absent). */
export function wantedPoisons(g: Game): Partial<Record<PoisonHand, string>> {
  const out: Partial<Record<PoisonHand, string>> = {};
  for (const hand of POISON_HANDS) {
    const line = wantedPoison(g, hand);
    if (line) out[hand] = line;
  }
  return out;
}

/** The spell (the highest rank known) the hero's pick asks for on a hand, or null. */
export function wantedPoisonSpell(g: Game, hand: PoisonHand): SpellDef | null {
  const line = wantedPoison(g, hand);
  return line ? knownSpell(g, line) : null;
}

/** What the poison spell puts on a weapon: its proc spell and chance (percent); null for a spell that is not a poison. */
export function poisonEnchantOf(content: Content, spell: SpellDef | null | undefined): PoisonEnchant | null {
  const e = spell?.effects.find((x) => x.kind === 'weaponEnchant');
  const proc = e && e.kind === 'weaponEnchant' ? e.proc : undefined;
  const hit = proc?.spell != null ? content.spells[proc.spell] : undefined;
  return spell && proc && hit ? { spell: spell.id, proc: hit, chance: proc.chance ?? 100 } : null;
}

/** The poisons the hero's weapons carry once applied (ZoneState.poisons holds the spell ids), as the engine reads them. */
export function appliedPoisons(g: Game): Unit['poisons'] {
  const out: NonNullable<Unit['poisons']> = {};
  const hands = heroHands(g);
  // (While the zone is being made, the poisons applied are the boot's: the picks' own.)
  const applied = g.zone ? g.zone.poisons : bootPoisons(g);
  for (const hand of POISON_HANDS) {
    const id = applied[hand];
    const e = hands[hand] && id != null ? poisonEnchantOf(g.content, g.content.spells[id]) : null;
    if (e) out[hand] = e;
  }
  return out.main || out.off ? out : undefined;
}

/**
 * The poisons of a person who has no picks (a partner, an enemy player, the hero in a seat that is not their spec): the role's
 * automatic one on each hand `hands` says they hold, at the highest rank their level allows (or `known`).
 */
export function autoPoisons(content: Content, cls: ClassId, role: Role, known: ReadonlySet<number> | readonly number[] | null, level: number, hands: Record<PoisonHand, boolean>, talents?: Readonly<Record<number, number>>): Unit['poisons'] {
  const out: NonNullable<Unit['poisons']> = {};
  for (const hand of POISON_HANDS) {
    if (!hands[hand]) continue;
    const line = resolvePoison(content, cls, role, known, level, talents, hand);
    const e = line ? poisonEnchantOf(content, highestKnown(content, cls, line, known, level, talents)) : null;
    if (e) out[hand] = e;
  }
  return out.main || out.off ? out : undefined;
}

/** One choice of a hand in the poisons tab: a line (learned or not), « Par défaut » (automatic) or « Aucun ». */
export interface PoisonOption {
  /** What `setPoison` takes: the line, null (automatic) or NO_POISON. */
  value: string | null;
  kind: 'line' | 'auto' | 'none';
  /** The line's French name, « Par défaut », « Aucun ». */
  label: string;
  /** The spell of a line, at the known rank; absent while the line is not learned (the UI shows a locked row). */
  spell?: SpellDef;
}

/** The choices of a hand: « Par défaut », every line (with its spell once learned) and « Aucun ». Empty for a hand with no weapon, or a class with no poisons. */
export function poisonOptions(g: Game, hand: PoisonHand): PoisonOption[] {
  const def = poisonsDef(g.content, g.player.cls);
  if (!def || !heroHands(g)[hand]) return [];
  const out: PoisonOption[] = [{ value: null, kind: 'auto', label: tr('Par défaut') }];
  for (const line of def.lines) out.push({ value: line, kind: 'line', label: lineOf(g.content, g.player.cls, line).fr, spell: knownSpell(g, line) ?? undefined });
  out.push({ value: NO_POISON, kind: 'none', label: tr('Aucun') });
  return out;
}

/** The hands that have a pick to make (a weapon in them), in order; none for a class without poisons. */
export const poisonHands = (g: Game): PoisonHand[] => (poisonsDef(g.content, g.player.cls) ? POISON_HANDS.filter((h) => heroHands(g)[h]) : []);

/** The spell ids applied at boot: what the hero's picks ask for, free (as the posture is, and the long buffs at the pull). */
export function bootPoisons(g: Game): { main: number | null; off: number | null } {
  return { main: wantedPoisonSpell(g, 'main')?.id ?? null, off: wantedPoisonSpell(g, 'off')?.id ?? null };
}

/** The cast of a poison queued for a hand: the real cast the hero makes when the group is next walking (zone.ts beginCast). */
function queuePoisonCast(g: Game, hand: PoisonHand, spell: SpellDef): void {
  g.zone.cast = { line: spell.line, spell: spell.id, ms: spell.castMs, why: 'poison', from: 0, hand };
  const when = whenText(g);
  if (when) g.say(tr`${lineOf(g.content, g.player.cls, spell.line).fr} (${HAND_FR[hand].toLowerCase()}) : ${when}.`, 'faint');
  g.touch('hud', 'party');
}

/** The poison cast ends: the weapon of that hand carries it, until changed. */
export function applyPoison(g: Game, hand: PoisonHand, spell: number): void {
  g.zone.poisons[hand] = spell;
  g.touch('party', 'hud', 'save');
  g.say(tr`${lineOf(g.content, g.player.cls, g.content.spells[spell].line).fr} : ${HAND_FR[hand].toLowerCase()}, en vigueur.`, 'faint');
}

/**
 * The hero's wanted poisons may have changed (a pick, a rank learned, a respec, a weapon swapped): a hand wanting none is bare at
 * once; a hand whose applied spell differs from the wanted one is cast anew, one hand at a time (the first now, the next when its
 * cast ends: zone.ts finishCast calls this again). A pick undone before its cast cancels it. A cast of another kind waiting
 * (a posture, a utility) goes first.
 */
export function poisonsChanged(g: Game): void {
  const z = g.zone;
  if (!poisonsDef(g.content, g.player.cls)) return;
  const want = { main: wantedPoisonSpell(g, 'main'), off: wantedPoisonSpell(g, 'off') };
  for (const hand of POISON_HANDS) {
    if (!want[hand] && z.poisons[hand] !== null) {
      z.poisons[hand] = null;
      g.touch('party', 'hud', 'save');
    }
  }
  const c = z.cast;
  if (c?.why === 'poison') {
    const w = want[c.hand!];
    if (w && w.id === c.spell && z.poisons[c.hand!] !== w.id) return;
    z.cast = null;
  } else if (c) return;
  for (const hand of POISON_HANDS) {
    const w = want[hand];
    if (w && z.poisons[hand] !== w.id) return queuePoisonCast(g, hand, w);
  }
}

/**
 * « Choisir » in the poisons tab (the `setPoison` command): a line the hero has learned, null for the automatic pick, or NO_POISON
 * for none, on a hand that holds a weapon for it. The cast is queued by poisonsChanged.
 */
export function setPoison(g: Game, hand: PoisonHand, line: string | null): boolean {
  const p = g.player;
  const def = poisonsDef(g.content, p.cls);
  if (!def || !heroHands(g)[hand]) return false;
  if (line !== null && line !== NO_POISON && (!def.lines.includes(line) || !knownSpell(g, line))) {
    g.say(tr('Tu ne connais pas ce poison.'), 'red');
    return false;
  }
  if ((p.poisons[hand] ?? null) === line) return false;
  if (line === null) delete p.poisons[hand];
  else p.poisons[hand] = line;
  g.touch('save', 'hud');
  poisonsChanged(g);
  return true;
}
