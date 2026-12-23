import { heroLook } from '../assets/index.ts';
import { DRAWN } from '../assets/drawn.ts';
import { dualWields } from '../sim/items.ts';
import type { ClassLook, HeroLook } from '../assets/types.ts';
import { classColor, petLines } from '../content/index.ts';
import type { Content } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { guildTagOf } from '../sim/guild.ts';
import { heroRank, personRank, rankTitle } from '../sim/honor.ts';
import { heroSide } from '../sim/loot-conditions.ts';
import { raceById, startOutfit } from '../sim/hero.ts';
import { knownSpell } from '../sim/known.ts';
import { mountK, roadByLevel, roadK } from '../sim/mount.ts';
import { creatureOf, isCasterPet } from '../sim/pet.ts';
import { activePosture, beastOfRole, formOfSpell, postureSpell } from '../sim/posture.ts';
import { mateTalents, npcTalents } from '../sim/talents.ts';
import type { Gender, Item, ItemKind, Mate, Role, SlotKey } from '../sim/types.ts';
import { bodyFrame, LYING_HELD, POSE_FRAMES, type Pose } from './body.ts';
import type { FoeSpec } from './monsters.ts';
import { canvas, type Ctx2D } from './pixel.ts';
import { fallFrame, frameByDistance, frameByTime } from './clock.ts';
import type { Act } from './combat.ts';
import { heroSheetOf, shadowShade, sheetClip, sheetSprite, type SheetRef } from './sheet.ts';
import { npcSheetKey, type NpcRole } from '../assets/npc-sheets.ts';

/*
 * Characters ready to draw: who they are (ActorSpec, resolved from a teammate, the hero's gear or
 * an NPC look), then either cut from their baked sheet (render/sheet.ts: every legal race × class × gender, the look
 * they were baked with) or painted by body.ts (NPCs, a pair Classic never had), outlined, tinted and mirrored, then
 * cached by everything that changes a pixel. The scenes face the party right, toward the monsters.
 */

export interface ActorSpec {
  /** What the outfit is cached under: the class id, or the NPC's id. */
  id: string;
  race: string;
  gender: Gender;
  /** The tunic: the class color. */
  col: string;
  look: ClassLook;
  weapon?: ItemKind;
  offhand?: ItemKind;
  quiver?: boolean;
  /** A face of its own instead of the race's (a monster's: kobold, murloc, the undead). */
  face?: HeroLook;
  /** The baked sheet this character is drawn from (assets/sheets.ts); none: painted (a pair Classic never had). */
  sheet?: SheetRef;
}

/** white: the hit and level-up flash; grey: away or disconnected; ghost: a dead character's spirit; shadow: a priest in Shadowform (the client's #270042 mixed in). */
export type Tint = 'none' | 'white' | 'grey' | 'ghost' | 'shadow';

export interface ActorOpts {
  /** Facing left (monsters' side), mirrored. */
  left?: boolean;
  tint?: Tint;
  /** A light outline: the hovered character. */
  lit?: boolean;
  /** Eyes straight ahead, as on the creation screen (the scenes look sideways). */
  front?: boolean;
}

export interface Sprite {
  c: HTMLCanvasElement;
  /** The anchor in the canvas: the feet's middle, on the ground. */
  ax: number;
  ay: number;
}

const FALLBACK: ClassLook = { armor: 'cloth', head: 'none', trim: '#8a7a5a', attack: 'cast', school: 'arcane' };

/** A class's outfit; a class without one is drawn in cloth with a staff. */
export const outfitOf = (cls: string): ClassLook => DRAWN.outfits[cls] ?? FALLBACK;

const starter = (content: Content, cls: string, race: string): ItemKind | undefined => startOutfit(content, cls, race).find((it) => it.slot === 'weapon')?.kind;

/** A teammate: the class's starting weapon (a shooter's bow), a shield when the class carries one, a second blade. */
export function mateSpec(content: Content, m: Pick<Mate, 'cls' | 'race' | 'gender' | 'role' | 'level'>): ActorSpec {
  const look = outfitOf(m.cls);
  const shoots = look.attack === 'shoot';
  const weapon = shoots ? (look.ranged ?? 'bow') : (starter(content, m.cls, m.race) ?? (look.attack === 'cast' ? 'staff' : 'sword'));
  const offhand = look.shield === 'always' || (look.shield === 'tank' && m.role === 'tank') ? 'shield' : look.dual && !shoots && (m.level === undefined || dualWields(content, m.cls, m.level)) ? weapon : undefined;
  return { id: m.cls, race: m.race, gender: m.gender, col: classColor(content, m.cls), look, weapon, offhand, quiver: shoots && weapon !== 'gun', sheet: sheetOf(content, m) };
}

const sheetOf = heroSheetOf;

/**
 * The hero, as their gear says: the main hand (a shooter's ranged weapon, else the class's bow)
 * and the off hand. On the creation screen, `equipment` is the starting outfit.
 */
export function heroSpec(
  content: Content,
  p: { cls: string; race: string; gender: Gender; level?: number; equipment: Partial<Record<SlotKey, Pick<Item, 'kind'>>> },
): ActorSpec {
  const look = outfitOf(p.cls);
  const E = p.equipment;
  const shoots = look.attack === 'shoot';
  const weapon = shoots ? (E.ranged?.kind ?? look.ranged ?? 'bow') : (E.weapon?.kind ?? starter(content, p.cls, p.race));
  // A second blade is drawn only once Dual Wield is learned (an old save read on the character select may still hold one).
  const kind = E.offhand?.kind;
  const offhand = kind && kind !== 'shield' && kind !== 'offhand' && p.level !== undefined && !dualWields(content, p.cls, p.level) ? undefined : kind;
  return { id: p.cls, race: p.race, gender: p.gender, col: classColor(content, p.cls), look, weapon, offhand, quiver: shoots && weapon !== 'gun', sheet: sheetOf(content, p) };
}

/** The starting outfit as a hero's equipment (the creation screen's hero). */
export function starterEquipment(content: Content, cls: string, race: string): Partial<Record<SlotKey, Item>> {
  const out: Partial<Record<SlotKey, Item>> = {};
  for (const it of startOutfit(content, cls, race)) if (it.slot) out[it.slot] = it;
  return out;
}

/** How opaque a hidden character is drawn: a rogue in Stealth, a druid in Prowl. */
export const HIDDEN_ALPHA = 0.5;

/**
 * The beast a member is drawn as (a druid's bear or cat, in the display their race wears), or null. The hero's is the form of
 * the posture in effect (sim/posture.ts: kept between fights and on the road); a partner's is their role's automatic one at their
 * level, as they fight in it. A druid whose race has no forms is an error (the validation checks each).
 */
export function formOf(game: Game, m: Mate, role = m.me ? game.hero.style : m.role): FoeSpec | null {
  // A pet is a world creature drawn like a form: the hunter's is its race's beast, the warlock's the demon of their posture.
  if (m.pet) {
    const pet = creatureOf(game, m);
    if (!pet) throw new Error(`The ${m.cls} ${m.owner} has no pet creature to draw`);
    return { display: pet.display };
  }
  return beastSpec(game, m.race, shapeOf(game, m, role));
}

/** A druid's drawn shape: a beast of melee, or the Moonkin that casts (the form of the same names in their race's `forms`). */
export type DruidShape = 'bear' | 'cat' | 'moonkin';

/** The form a member of the party is in (null: their own shape, a pet is not one), by the hero's posture or a partner's role at their level. */
function shapeOf(game: Game, m: Mate, role: Role): DruidShape | null {
  if (m.pet || !outfitOf(m.cls).forms) return null;
  if (!m.me) return beastOfRole(game.content, m.cls, role, m.level ?? game.player.level, mateTalents(game, { ...m, role })) as DruidShape | null;
  // The hero's posture decides, not the role: a druid with no posture is a caster, in their own shape.
  const line = activePosture(game);
  const form = line ? formOfSpell(postureSpell(game, line)) : null;
  return form === 'prowl' ? 'cat' : form === 'bear' || form === 'cat' || form === 'moonkin' ? form : null;
}

/** Whether a member is a Moonkin: drawn as the bird, but it stands with the casters and casts (it is not a melee form). */
export const isMoonkin = (game: Game, m: Mate, role = m.me ? game.hero.style : m.role): boolean => shapeOf(game, m, role) === 'moonkin';

/** A race's form as a drawn creature. */
function beastSpec(game: Game, race: string, shape: DruidShape | null): FoeSpec | null {
  if (!shape) return null;
  const display = raceById(game.content, race)?.forms?.[shape];
  if (!display) throw new Error(`The race ${race} has no ${shape} form for its druid`);
  return { display };
}

/** The beast an enemy player is drawn as: the same as a partner in that role at that level. */
export const enemyFormOf = (game: Game, e: { cls: string; race: string; role: Role; level: number; name?: string }): FoeSpec | null =>
  outfitOf(e.cls).forms ? beastSpec(game, e.race, (beastOfRole(game.content, e.cls, e.role, e.level, npcTalents(game.content, e.cls, e.role, e.name ?? '', e.level)) as DruidShape | null)) : null;

/**
 * The cheetah a druid walks the road as while they are in the Travel Form they cast for this walk (sim/zone.ts queueShift: a road shift
 * is a paid cast at the walk's start, so roadK is above the mount's only then; none taken, a mount faster: on foot or on it), or null.
 * A hunter's Cheetah keeps their sprite.
 */
export function travelFormOf(game: Game): FoeSpec | null {
  if (!outfitOf(game.player.cls).forms || !knownSpell(game, 'Travel Form') || roadK(game) <= mountK(game)) return null;
  const display = raceById(game.content, game.player.race)?.forms?.travel;
  if (!display) throw new Error(`The race ${game.player.race} has no travel form for its druid`);
  return { display };
}

/** What someone goes along the road on: the display of the steed they ride, or the beast they run as. */
export interface RoadShape {
  steed: number | null;
  beast: FoeSpec | null;
}

/**
 * What a partner or an enemy player goes along the road on, by their level: as the hero, their race's mount from its level, or a druid's
 * Travel Form while no mount of theirs is faster. Null: on foot, or in the form they fight in.
 */
export function roadShapeOf(game: Game, who: { cls: string; race: string; level: number }): RoadShape | null {
  const { tier, travel } = roadByLevel(game.content, who.cls, who.level);
  const race = raceById(game.content, who.race);
  if (travel && outfitOf(who.cls).forms) {
    const display = race?.forms?.travel;
    if (!display) throw new Error(`The race ${who.race} has no travel form for its druid`);
    return { steed: null, beast: { display } };
  }
  if (!tier) return null;
  if (!race) throw new Error(`The race ${who.race} is not one of the base's`);
  return { steed: race.mountDisplays[tier - 1], beast: null };
}

/**
 * The creature a member's unit-frame portrait is cut from (null: their own face), following the zone scene's choice of what to draw
 * (render/zone-scene.ts drawParty): the cheetah on the road (the hero's Travel Form, a partner's by their level), their own face on
 * a mount, a partner out of their form at a zone rest (they drink), the form of the posture or the role otherwise. A pet keeps its
 * own frame; `onRoad`: the group is walking the road.
 */
export function frameForm(game: Game, m: Mate, onRoad: boolean): FoeSpec | null {
  if (m.pet || !outfitOf(m.cls).forms) return null;
  if (onRoad) {
    if (m.me) return travelFormOf(game) ?? (game.player.mount ? null : formOf(game, m));
    const road = roadShapeOf(game, { cls: m.cls, race: m.race, level: m.level ?? game.player.level });
    if (road?.beast) return road.beast;
    return road?.steed != null ? null : formOf(game, m);
  }
  if (!m.me && game.mode === 'zone' && game.zone.phase === 'rest') return null;
  return formOf(game, m);
}

/** Anyone in a group: the hero with their gear, a teammate with their class's kit. */
export const specOf = (game: Game, m: Mate): ActorSpec => (m.me ? heroSpec(game.content, game.player) : mateSpec(game.content, atHeroLevel(game, m)));

/** A mate with no level of their own (the zone's strangers and partners) is at the hero's: their second blade follows it. */
export const atHeroLevel = (game: Game, m: Mate): Mate => ({ ...m, level: m.level ?? game.player.level });

/**
 * A person of the world (the quest giver, the escorted villager, the Town's people), drawn from the baked sheet of their
 * role × race × gender (`variant`: the quest givers' outfits). The look is only the fallback record of ActorSpec. A sheet
 * the world lacks throws where it is drawn (assets/sheets.ts `npcSheet`).
 */
export function npcSpec(role: NpcRole, look: { race: string; gender: Gender }, variant = 1): ActorSpec {
  return { id: role, race: look.race, gender: look.gender, col: '#9a8a6a', look: FALLBACK, sheet: { kind: 'npc', key: npcSheetKey(role, look.race, look.gender, variant) } };
}

/**
 * Who fights as what: a character in a beast's form (a druid's, the hunter's pet) fights in melee, and so does a
 * hunter or partner hunter when the caller says so (`melee`: the sim's `closed`, the monsters have been on them long enough
 * that Classic's ranged weapon cannot be used); with a tank or the pet in front, they shoot. A caster pet (the Imp, from
 * its creature's class) casts the school of its first damage line, standing where it is. Everyone else is `specOf`.
 */
export function fightSpec(game: Game, m: Mate, melee: boolean, role?: Role): ActorSpec {
  const spec = specOf(game, m);
  if (m.pet && m.creature && isCasterPet(game.content, m.creature)) return casterPetSpec(game.content, m.creature, spec);
  const asMelee = (!!formOf(game, m, role) && !isMoonkin(game, m, role)) || (m.cls === 'Chasseur' && spec.look.attack === 'shoot' && melee);
  return asMelee ? { ...spec, look: { ...spec.look, attack: 'melee' as const } } : spec;
}

/** A caster pet's (the Imp's) spec: it casts the school of its first damage line, standing where it is. */
export function casterPetSpec(content: Content, creature: string, spec: ActorSpec): ActorSpec {
  const effects = petLines(content, creature).flatMap((l) => content.spells[l.ranks[0].id]?.effects ?? []);
  const school = effects.find((e) => e.kind === 'damage');
  return { ...spec, look: { ...spec.look, attack: 'cast' as const, school: school && school.kind === 'damage' && school.school in DRAWN.schools ? (school.school as typeof spec.look.school) : 'fire' } };
}

/** A beast pet's spec: it fights in melee, as `fightSpec` has every beast's form. */
export const beastPetSpec = (spec: ActorSpec): ActorSpec => ({ ...spec, look: { ...spec.look, attack: 'melee' as const } });

/** The frame of a pose at time `now` (ms), `ms` per frame; `seed` offsets characters from each other. */
export const frameAt = (pose: Pose, now: number, ms = 260, seed = 0): number => (((now / ms) | 0) + seed) % POSE_FRAMES[pose];

/**
 * The pose a gatherer works in, the client's way (Mining's spell visual plays EmoteWork, the pick in hand; herbs and skinning kneel, as
 * does the hero at a road chest, zone-scene.ts): the pick at a vein, the kneel at an herb bush or a skinned corpse. Any other cast is the cast pose.
 */
export const tradePose = (prof: import('../content/types.ts').ProfessionId | undefined): 'mine' | 'gather' | 'cast' => (prof === 'mining' ? 'mine' : prof === 'herbalism' || prof === 'skinning' ? 'gather' : 'cast');

/** The frame of a pose by time for this character: a baked sheet's row plays at its own pace (a frame lasts the clip's), a painted one at `ms` a frame. */
export const clockAt = (spec: ActorSpec, pose: Pose, now: number, ms = 260, seed = 0): number =>
  spec.sheet ? frameByTime(now, sheetClip(spec.sheet, pose).ms, seed, POSE_FRAMES[pose]) : frameAt(pose, now, ms, seed);

/**
 * The frame of someone lying `since` ms after they fell: a baked sheet plays its fall (the client's Death clip) once at
 * its own pace, then holds the body on the ground; no `since` (they lay there already), the body on the ground.
 */
export const lyingFrame = (spec: ActorSpec, since?: number): number =>
  spec.sheet && since !== undefined ? fallFrame(since, sheetClip(spec.sheet, 'lying').ms, POSE_FRAMES.lying) : LYING_HELD;

/** The frame a fight's choreography gives a character: a baked sheet's walk row follows the ground the run covered (`Act.trod`), the rest keep the choreography's own. `k`: their slot. */
export const actFrame = (spec: ActorSpec, act: Act, k = 0): number =>
  act.pose === 'lying' ? lyingFrame(spec, act.since)
  : spec.sheet && act.trod !== undefined && act.pose === 'walk' ? frameByDistance(act.trod, sheetClip(spec.sheet, 'walk').px, k, POSE_FRAMES.walk) : act.frame;

/* ---------- painting ---------- */

function rgbOf(c: string): [number, number, number] {
  if (c[0] === '#') {
    const n = parseInt(c.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const m = c.match(/\d+/g);
  return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [128, 128, 128];
}

function tinted(c: string, tint: Tint): string {
  if (tint === 'none') return c;
  if (tint === 'white') return '#ffffff';
  const [r, g, b] = rgbOf(c);
  if (tint === 'shadow') return `rgb(${shadowShade(r, g, b).join(',')})`;
  const l = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  if (tint === 'grey') {
    const v = Math.round(48 + l * 110);
    return `rgb(${v},${v},${v + 8})`;
  }
  return `rgb(${Math.round(110 + l * 130)},${Math.round(140 + l * 105)},${Math.round(190 + l * 65)})`;
}

const OUTLINE: Record<Tint, string> = { none: '#07060c', white: '#07060c', grey: '#07060c', ghost: '#1c2a48', shadow: '#07060c' };

const sprites = new Map<string, Sprite>();

/** A character in a pose, outlined, cached. */
export function actorSprite(spec: ActorSpec, pose: Pose, frame = 0, o: ActorOpts = {}): Sprite {
  if (spec.sheet) return sheetSprite(spec.sheet, pose, frame, o);
  const tint = o.tint ?? 'none';
  const key = [spec.id, spec.race, spec.gender, spec.col, spec.weapon, spec.offhand, spec.quiver, pose, frame, tint, o.left, o.lit, o.front].join('|');
  const hit = sprites.get(key);
  if (hit) return hit;
  if (o.left) {
    const r = actorSprite(spec, pose, frame, { ...o, left: false });
    const [c, x] = canvas(r.c.width, r.c.height);
    x.translate(r.c.width, 0);
    x.scale(-1, 1);
    x.drawImage(r.c, 0, 0);
    const out = { c, ax: r.c.width - r.ax, ay: r.ay };
    sprites.set(key, out);
    return out;
  }
  const fr = bodyFrame(
    {
      look: spec.face ?? heroLook(spec.race),
      gender: spec.gender,
      col: spec.col,
      outfit: spec.look,
      weapon: spec.weapon,
      offhand: spec.offhand,
      quiver: spec.quiver,
      school: DRAWN.schools[spec.look.school],
      side: !o.front,
    },
    pose,
    frame,
  );
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y, w, h] of fr.rects) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  }
  const [c, g] = canvas(x1 - x0 + 2, y1 - y0 + 2);
  g.fillStyle = o.lit ? '#fff3c0' : OUTLINE[tint];
  for (const [x, y, w, h] of fr.rects) for (const [ox, oy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) g.fillRect(x - x0 + ox, y - y0 + oy, w, h);
  for (const [x, y, w, h, col] of fr.rects) {
    g.fillStyle = tinted(col, tint);
    g.fillRect(x - x0 + 1, y - y0 + 1, w, h);
  }
  const out = { c, ax: fr.ax - x0 + 1, ay: fr.ay - y0 + 1 };
  sprites.set(key, out);
  return out;
}

/** Draws a character with its feet's middle on (x, feetY), `scale` canvas px per pixel. */
export function drawActor(g: Ctx2D, spec: ActorSpec, pose: Pose, frame: number, x: number, feetY: number, o: ActorOpts & { scale?: number } = {}): void {
  const s = o.scale ?? 1;
  const sp = actorSprite(spec, pose, frame, o);
  g.drawImage(sp.c, Math.round(x - sp.ax * s), Math.round(feetY - sp.ay * s), sp.c.width * s, sp.c.height * s);
}

/** Which nameplate dragon a plate's bar ends in: a rare's silver (even a rare elite), an elite's gold, else none. */
export function plateDragon(p: Pick<Plate, 'elite' | 'rare'>): 'rareNameplate' | 'eliteNameplate' | null {
  return p.rare ? 'rareNameplate' : p.elite ? 'eliteNameplate' : null;
}

/** A name over someone's head in a scene (canvas px): ui/plates.ts puts it in the DOM. */
export interface Plate {
  /** Stable while the same someone is on screen. */
  key: string;
  name: string;
  col: string;
  kind: 'mate' | 'foe' | 'npc';
  /** Middle, and the top of the head. */
  x: number;
  y: number;
  /** A monster's life, 0..1. */
  hp?: number;
  /** The nameplate's elite dragon at the bar's right end (an elite, a boss). */
  elite?: boolean;
  /** A rare monster (rare or rare elite): the nameplate's silver dragon in the elite dragon's place (issue #152). */
  rare?: boolean;
  /** The client's skull in the level's place (a boss, a « ?? » too strong to read), as Classic's nameplate. */
  skull?: boolean;
  me?: boolean;
  /** The guild they wear, under the name as « <name> » (the hero's own: `guildOwn`, in green). */
  guild?: string;
  guildOwn?: boolean;
  /** Their honor rank's title, before the name (« Sergeant »); none without a rank. */
  title?: string;
  /** A word under the name (« AFK »). */
  tag?: string;
  /** Whose party frame lights up with it: the index in the group, -1 for the hero's pet frame. */
  frame?: number;
}

/** What a plate says of someone's guild (sim/guild.ts guildTagOf). */
export const guildPlate = (game: Game, m: Mate): Pick<Plate, 'guild' | 'guildOwn' | 'title'> => {
  const side = heroSide(game);
  // A pet is no person: no rank title.
  const rank = m.pet ? 0 : m.me ? heroRank(game.player) : personRank(m.name, m.level ?? game.player.level);
  return { guild: guildTagOf(game, m), guildOwn: !!(m.me || m.guild), title: rankTitle(side, rank) || undefined };
};

/** The top of a character in a pose (its first frame; lying, the body on the ground), feet on `feet`: where their name goes. */
export const poseTop = (spec: ActorSpec, pose: Pose, feet: number): number => feet - actorSprite(spec, pose, pose === 'lying' ? LYING_HELD : 0).ay;

/** The top of a character standing idle: where their name goes. */
export const headTop = (spec: ActorSpec, feet: number): number => poseTop(spec, 'idle', feet);
