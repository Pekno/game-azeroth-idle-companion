import { tr } from '../i18n/index.ts';
import { lineOf } from '../content/index.ts';
import type { Content, PostureDef, ShapeshiftForm, SpellDef } from '../content/types.ts';
import { holderOf, talentSetOf } from './combat/mods.ts';
import { castMsOf, highestKnown, isHidden } from './combat/spells.ts';
import type { Game } from './game.ts';
import { petsOf } from './pet.ts';
import { knownSet, knownSpell } from './known.ts';
import type { ClassId, Role } from './types.ts';

/*
 * The class's posture: one passive choice from the class's list (the warrior's stance, the druid's form, the rogue's stealth,
 * the warlock's demon, the paladin's aura, the hunter's aspect, the mage's armor, the shaman's imbue; the priest has none),
 * cast once when picked and kept between fights. The hero's pick is `Player.posture` (null: automatic, the spec's default for
 * the role among the lines they know, following the training and the respec; a line: pinned; 'none': none, refused when the
 * class requires one). What is in effect is `ZoneState.posture`; a change is a real cast (zone.ts: the cast phase), queued here.
 */

/** `Player.posture` for « Aucune »: no posture at all. */
export const NO_POSTURE = 'none';

/** The class's posture declaration (base.json `hero.posture`), or null for a class without one. */
export const postureDef = (content: Content, cls: ClassId): PostureDef | null => content.classes[cls]?.hero?.posture ?? null;

/** The lines the class picks its posture from (empty for the priest). */
export const postureLines = (content: Content, cls: ClassId): readonly string[] => postureDef(content, cls)?.lines ?? [];

/**
 * The automatic posture of a role (alone, or in a group: the class's `grouped` lists when they exist): the first line of the defaults for it that has a learned rank (`known`, else any
 * rank the level allows: a line a talent grants then needs `talents`, a person's build). Null when the class has no posture, the role has no default (the caster druid) or none is learned yet.
 */
export function resolvePosture(content: Content, cls: ClassId, role: Role, known: ReadonlySet<number> | readonly number[] | null, level: number, grouped = false, talents?: Readonly<Record<number, number>>): string | null {
  const def = postureDef(content, cls);
  if (!def) return null;
  for (const line of (grouped ? def.grouped?.[role] : undefined) ?? def.defaults[role] ?? []) {
    if (!highestKnown(content, cls, line, known, level, talents)) continue;
    const waits = def.waits?.[line];
    if (!waits || highestKnown(content, cls, waits, known, level, talents)) return line;
  }
  return null;
}

/** The posture the hero's pick asks for now: pinned (when learned), none, or the automatic one for their spec. */
export function wantedPosture(g: Game): string | null {
  const p = g.player;
  const def = postureDef(g.content, p.cls);
  if (!def) return null;
  if (p.posture === NO_POSTURE && !def.required) return null;
  if (p.posture && p.posture !== NO_POSTURE && def.lines.includes(p.posture) && knownSpell(g, p.posture)) return p.posture;
  return resolvePosture(g.content, p.cls, g.hero.role, knownSet(p), p.level, g.mode !== 'zone' || g.group.length > 1);
}

/** Whether the hero leaves their posture to the automatic pick (no pick, or a pinned line they have not learned). */
export function postureIsAuto(g: Game): boolean {
  const p = g.player;
  const def = postureDef(g.content, p.cls);
  if (!def) return true;
  if (!p.posture) return true;
  if (p.posture === NO_POSTURE) return !!def.required;
  return !(def.lines.includes(p.posture) && knownSpell(g, p.posture));
}

/**
 * The posture in effect (the line, or null for none): what the hero's units are built in, what the cast bar last put on. While
 * the zone is still being made (its first track is priced by the hero's unit) it is the wanted one, free, as at boot.
 */
export const activePosture = (g: Game): string | null => {
  const z = g.zone as Game['zone'] | undefined;
  return z ? z.posture : wantedPosture(g);
};

/** The hero's spell of a posture line at the rank they know (null when none is learned). */
export const postureSpell = (g: Game, line: string): SpellDef | null => knownSpell(g, line);

/** One choice of the posture tab: a learned line, « Par défaut » (automatic) or « Aucune ». */
export interface PostureOption {
  /** What `setPosture` takes: the line, null (automatic) or NO_POSTURE. */
  value: string | null;
  kind: 'line' | 'auto' | 'none';
  /** The line's French name, « Par défaut », « Aucune ». */
  label: string;
  /** The spell of a line, at the known rank. */
  spell?: SpellDef;
}

/** The choices the hero has: « Par défaut », the learned lines, and « Aucune » unless the class requires a posture. Empty for the priest. */
export function postureOptions(g: Game): PostureOption[] {
  const def = postureDef(g.content, g.player.cls);
  if (!def) return [];
  const out: PostureOption[] = [{ value: null, kind: 'auto', label: tr('Par défaut') }];
  for (const line of def.lines) {
    const spell = knownSpell(g, line);
    if (spell) out.push({ value: line, kind: 'line', label: lineOf(g.content, g.player.cls, line).fr, spell });
  }
  if (!def.required) out.push({ value: NO_POSTURE, kind: 'none', label: tr('Aucune') });
  return out;
}

/** The form a posture spell puts its caster in (the shapeshift effect's), or null (an aura, a demon…). */
export function formOfSpell(spell: SpellDef | null | undefined): ShapeshiftForm | null {
  const e = spell?.effects.find((x) => x.kind === 'shapeshift');
  return e && e.kind === 'shapeshift' ? e.form : null;
}

/**
 * The druid form the automatic posture of someone in a role at a level makes of them (a beast, or Moonkin for a Balance build: a
 * partner, an enemy player: combat-party.ts builds them in that same posture), or null: a druid before their form's level, a healer,
 * any other class.
 */
export function beastOfRole(content: Content, cls: ClassId, role: Role, level: number, talents?: Readonly<Record<number, number>>): 'bear' | 'cat' | 'moonkin' | null {
  const line = resolvePosture(content, cls, role, null, level, true, talents);
  const form = line ? formOfSpell(highestKnown(content, cls, line, null, level, talents)) : null;
  return form === 'bear' || form === 'moonkin' ? form : form === 'cat' || form === 'prowl' ? 'cat' : null;
}

/** The spell a druid's form (a beast's, or Moonkin) is paid with for someone in a role at a level (a partner, an enemy player), or null: Prowl pays for the cat, as the hero's does (uses.ts castCostPct). */
export function beastFormSpell(content: Content, cls: ClassId, role: Role, level: number, talents?: Readonly<Record<number, number>>): SpellDef | null {
  const line = resolvePosture(content, cls, role, null, level, true, talents);
  const spell = line ? highestKnown(content, cls, line, null, level, talents) : null;
  const form = formOfSpell(spell);
  if (form === 'prowl') return postureLines(content, cls).map((l) => highestKnown(content, cls, l, null, level, talents)).find((s) => formOfSpell(s) === 'cat') ?? spell;
  return form === 'bear' || form === 'cat' || form === 'moonkin' ? spell : null;
}

/** Whether a unit with this posture began its fight hidden (its form may have changed since: the opener ends it). */
export const startsHidden = (posture: SpellDef | null | undefined): boolean => isHidden(formOfSpell(posture) ?? 'none');

/** The creature a posture spell summons as a pet (`npc:<entry>`), or null. */
export function demonOf(spell: SpellDef | null | undefined): string | null {
  const e = spell?.effects.find((x) => x.kind === 'summon' && x.what === 'pet');
  return e && e.kind === 'summon' ? e.creature : null;
}

/** The speed points a stealth spell takes off the walk to the monster (its self `slow` aura: −50 at rank 1), 0 when it has none. */
export function stealthSlow(spell: SpellDef | null | undefined): number {
  const e = spell?.effects.find((x) => x.kind === 'aura' && x.aura === 'slow' && x.target === 'self');
  return e && e.kind === 'aura' ? e.min : 0;
}

/**
 * How fast the two sides close: 1, or the pace of the slowest who hides, whoever they are (the hero, a partner, an enemy player: the slower
 * start to each fight). Before a fight is set, the hero's posture in effect alone.
 */
export function approachK(g: Game): number {
  const z = g.zone;
  const f = z.phase === 'come' ? z.fight?.combat : null;
  const line = z.posture;
  const spells = f ? [...f.party, ...f.foes].map((u) => u.posture) : [line ? knownSpell(g, line) : null];
  let k = 1;
  for (const spell of spells) if (startsHidden(spell)) k = Math.min(k, Math.max(0.1, 1 + stealthSlow(spell) / 100));
  return k;
}

/** When a cast queued now will start, for the chat's line (null: at once, the group is walking). */
export function whenText(g: Game): string | null {
  if (g.mode === 'dungeon') return tr('après le donjon');
  switch (g.zone.phase) {
    case 'wait': case 'cast': return null;
    case 'rest': case 'inn': case 'travel': return tr('en repartant');
    default: return tr('après ce combat');
  }
}

/**
 * How long a cast out of a fight holds the caster and the group: the cast time, or the spell's global cooldown when that is longer (an
 * instant form or aspect: the dump's `gcdMs`, 1.5 s; a stance and Stealth have none: 0). It is the cast bar's length (zone.ts beginCast),
 * and the effect lands at its end, as a Life Tap's does (uses.ts).
 */
export const holdMsOf = (castMs: number, spell: SpellDef): number => Math.max(castMs, spell.gcdMs);

/**
 * Queues the cast of a posture line: the real cast the hero makes when the group is next walking (zone.ts beginCast), a second
 * one replacing the first. `why`: the hero's pick, the demon summoned again after its fall, the druid's form again after a drink.
 * `quiet`: no line in the chat (the pick resolved again at load). Returns false when the line has no learned rank.
 */
export function queuePostureCast(g: Game, line: string, why: 'pick' | 'resummon' | 'reshift', quiet = false): boolean {
  const spell = knownSpell(g, line);
  if (!spell) return false;
  // (The cast is the hero's: a talent that shortens it counts on the road as in a fight, Master Summoner's on the demon.)
  const ms = holdMsOf(castMsOf(holderOf(talentSetOf(g.content, g.player.cls, g.player.talents)), spell), spell);
  g.zone.cast = { line, spell: spell.id, ms, why, from: 0 };
  const when = whenText(g);
  if (why === 'pick' && when && !quiet) g.say(tr`${lineOf(g.content, g.player.cls, line).fr} : ${when}.`, 'faint');
  g.touch('hud', 'party');
  return true;
}

/**
 * The posture is in effect (the cast ended, or it was dropped): the zone remembers it, the demon of a warlock stands beside
 * them at full life (petsOf replaces it), the render flashes the shift.
 */
export function applyPosture(g: Game, line: string | null): void {
  const z = g.zone;
  z.posture = line;
  z.demonGone = false;
  petsOf(g);
  g.touch('party', 'hud', 'save');
  g.emit({ type: 'posture', line });
}

/**
 * The hero's wanted posture may have changed (a pick, a rank learned, a respec): what is in effect is cast anew when it
 * differs. A drop to none applies at once; a pick undone before its cast cancels it. `quiet`: no line in the chat (the load's).
 */
export function postureChanged(g: Game, quiet = false): void {
  const z = g.zone;
  const want = wantedPosture(g);
  if (want === z.posture) {
    if (z.cast?.why === 'pick') z.cast = null;
    return;
  }
  if (want === null) {
    if (z.cast?.why === 'pick') z.cast = null;
    applyPosture(g, null);
    return;
  }
  queuePostureCast(g, want, 'pick', quiet);
}

/**
 * « Choisir » in the posture tab (the `setPosture` command): a line the hero has learned, null for the automatic pick, or
 * NO_POSTURE for none (refused when the class requires one). The cast is queued by postureChanged.
 */
export function setPosture(g: Game, line: string | null): boolean {
  const p = g.player;
  const def = postureDef(g.content, p.cls);
  if (!def) return false;
  if (line === NO_POSTURE) {
    if (def.required) {
      g.say(tr('Cette classe doit avoir une posture.'), 'red');
      return false;
    }
  } else if (line !== null && (!def.lines.includes(line) || !knownSpell(g, line))) {
    g.say(tr('Tu ne connais pas cette posture.'), 'red');
    return false;
  }
  if (p.posture === line) return false;
  p.posture = line;
  g.touch('save', 'hud');
  postureChanged(g);
  return true;
}
