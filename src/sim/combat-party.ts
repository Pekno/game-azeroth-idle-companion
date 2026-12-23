import { spellById } from '../content/index.ts';
import type { Content, ShapeshiftForm, SpellDef } from '../content/types.ts';
import { ROTATION_SLOTS, isHeal, isStrike } from './bar.ts';
import { onBar } from './uses.ts';
import { afterHiding, cost, isHidden } from './combat/spells.ts';
import { applyForm, passivesFor, compact, heroUnit, recompute, highestKnown, hunterPetRotation, petUnit, resolveRotation, talentSetOf, type Fight, type Unit } from './combat/index.ts';
import { CONFIG, type TagRule } from './config.ts';
import type { Game } from './game.ts';
import { ensureGear, generateGear, gsOf, personUnit } from './mate-gear.ts';
import { wearResist } from './resist-gear.ts';
import { petLevelOf } from './hunter-pet.ts';
import { petsOf, strangerPet, type StrangerPet } from './pet.ts';
import { retreatKit } from './combat/retreat.ts';
import { activePosture, beastFormSpell, formOfSpell, postureIsAuto, postureSpell, resolvePosture } from './posture.ts';
import { knownSet } from './known.ts';
import { appliedPoisons, autoPoisons, heroHands } from './poisons.ts';
import { heroTotemDrops, totemDrops } from './totems.ts';
import { buildLines, heldLines, mateTalents, npcTalents, npcVariant, type Talents } from './talents.ts';
import { enemyTraits, type PvpEnemy } from './pvp.ts';
import { heroRotation, heroStealthRotation } from './trainer.ts';
import { masteryOf, mateMastery, matePvpMastery, playPercents, pvpMasteryOf } from './mastery.ts';
import type { MagicSchool, Mate, Role, Trait } from './types.ts';

/*
 * The zone fight's two sides, from the game: the group's Mates become the engine's units (the hero from its sheet and its
 * known spells, a partner from the items it wears: mate-gear.ts, a hunter's pet from the dump's pet stats) and the
 * units' life, mana and rage/energy are written back onto the Mates every tick (the HUD, the render, the meals and the
 * save all read the Mates, in percent). The engine knows nothing of the game; this is the bridge.
 */

const M = CONFIG.combat.mods;

/** The unit ids of a fight: the hero's, a partner's (by name), a pet's (by its owner's Mate name). */
export const HERO_ID = 'hero';
export const mateId = (m: Mate): string => (m.me ? HERO_ID : m.pet ? `pet:${m.owner}` : `m:${m.name}`);
export const foeId = (i: number): string => `foe${i}`;

/**
 * The lines someone plays by default in a role at a level: their form's own (a cat's: what it can cast), as the hero's default bar
 * has them, else the role's or, for someone on a build, their variant's (`variant`, sim/talents.ts buildLines). `known`: their
 * ranks (null: every rank the level allows). A form's lines too are the ones they hold: a talent's line only with its talent.
 */
function defaultLines(g: Game, cls: string, role: Role, known: ReadonlySet<number> | null, level: number, talents?: Talents, variant: number | null = null): readonly string[] {
  const line = resolvePosture(g.content, cls, role, known, level, true, talents);
  const form = line ? formOfSpell(highestKnown(g.content, cls, line, known, level, talents)) : null;
  const fights = form && isHidden(form) ? afterHiding(form) : form;
  const own = fights && fights !== 'none' ? g.content.classes[cls]?.hero?.formRotations?.[fights] : undefined;
  return own ? heldLines(g.content, cls, own, talents).slice(0, ROTATION_SLOTS) : buildLines(g.content, cls, role, talents, variant);
}

/** A partner's rotation: the class's default for their role and form, every rank their level allows. */
function mateRotation(g: Game, m: Pick<Mate, 'cls' | 'role' | 'name'>, level: number) {
  const talents = npcTalents(g.content, m.cls, m.role, m.name, level);
  const lines = defaultLines(g, m.cls, m.role, null, level, talents, npcVariant(g.content, m.cls, m.role, m.name));
  const rot = compact(resolveRotation(g.content, m.cls, lines, null, level, talents));
  // Nothing to strike or heal with yet (a mage's Fireball is no line of the spec's rotation): the class's starting spells play too, as the hero's do.
  if (!rot.some((r) => isStrike(r.spell) || isHeal(r.spell))) {
    const start = (g.content.classSpells[m.cls]?.start ?? []).map((id) => spellById(g.content, id).line).filter((l) => l && !lines.includes(l) && onBar(g.content, m.cls, l));
    rot.push(...compact(resolveRotation(g.content, m.cls, start, null, level, talents)));
  }
  return rot;
}

/**
 * What a hidden partner plays until they are seen (Unit.stealthRotation): their form's own lines, a druid's Prowl and its openers, every
 * rank their level allows. Null for a rogue: their role's rotation holds their openers and the rest.
 */
function mateOpeners(g: Game, cls: string, form: ShapeshiftForm, level: number, talents?: Talents) {
  const lines = g.content.classes[cls]?.hero?.formRotations?.[form];
  return lines ? compact(resolveRotation(g.content, cls, heldLines(g.content, cls, lines, talents).slice(0, ROTATION_SLOTS), null, level, talents)) : null;
}

/**
 * Someone built like a partner in their role's automatic posture at their level, grouped: hidden with what they open with, unless `hides` is false.
 * `taken` false: a partner who joined and has not cast it yet (sim/pet.ts queueMateCast) fights out of it.
 */
function mateInPosture(g: Game, u: Unit, cls: string, role: Role, level: number, hides: boolean, taken = true): void {
  if (!taken) return;
  const talents = npcTalents(g.content, cls, role, u.name, level);
  const line = resolvePosture(g.content, cls, role, null, level, true, talents);
  inPosture(g.content, u, line ? highestKnown(g.content, cls, line, null, level, talents) : null, hides);
  const form = formOfSpell(u.posture);
  if (form && isHidden(form)) u.stealthRotation = mateOpeners(g, cls, form, level, talents);
}

/** The pets of these enemy players (healer first, as `enemyUnits` orders them), with the place of each one's owner. */
export function enemyPets(g: Game, ordered: readonly PvpEnemy[]): Array<StrangerPet & { owner: number }> {
  return ordered.flatMap((e, owner) => {
    const pet = strangerPet(g, e);
    return pet ? [{ ...pet, owner }] : [];
  });
}

/** What a spell costs this partner, in their percent of mana (the hero's: uses.ts castCostPct). `strangerGs`: a raid's (the gear a stranger is made with the first time). */
export function mateCostPct(g: Game, m: Mate, spell: SpellDef, strangerGs?: number): number {
  const u = buildParty(g, null, { mates: [m], run: true, strangerGs }).party[0];
  return u.manaMax > 0 ? (100 * cost(u, spell)) / u.manaMax : 0;
}

/**
 * What a partner pays, in their percent of mana, for the cast of a posture spell (the hero's: uses.ts castCostPct): Prowl is paid as the cat
 * form it is cast from, a rage or energy spell costs no mana (a stance, Stealth).
 */
export function mateCastPct(g: Game, m: Mate, spell: SpellDef, strangerGs?: number): number {
  const level = m.level ?? g.player.level;
  const paid = formOfSpell(spell) === 'prowl' ? beastFormSpell(g.content, m.cls, m.role, level, mateTalents(g, m)) ?? spell : spell;
  return paid.power === 'mana' ? Math.min(100, mateCostPct(g, m, paid, strangerGs)) : 0;
}

/**
 * A druid who has just taken their beast's form pays it (the hero: zone.ts finishCast): this partner, who drank at the group's rest,
 * in their percent of mana; they are back in it for the walk on.
 */
export function reshiftMate(g: Game, m: Mate): void {
  const spell = beastFormSpell(g.content, m.cls, m.role, m.level ?? g.player.level, mateTalents(g, m));
  if (spell) m.mana = Math.max(0, m.mana - mateCostPct(g, m, spell));
}

/**
 * The enemy players of a PvP step as the foe side's units (CONFIG.pvp): a partner's build (class, role, level, real items,
 * a rotation and a posture like a partner's, a rogue's or a feral druid's hidden until their opener, their totems and their pet) on the
 * foe side, at full life. A druid has just paid for their form. Ids `foeId(i)`, the healer first (the party focuses the first foe standing),
 * the pets after every player (`opts`: another side and ids, a battleground's own team; the pets follow their owner's side). Their gear share is a share of a green doll's at their level: the enemy's own (a ganker's) or CONFIG.pvp.gs.
 */
export function enemyUnits(g: Game, enemies: readonly PvpEnemy[], opts: { side: 'party' | 'foe'; idOf: (i: number) => string } = { side: 'foe', idOf: foeId }): Unit[] {
  const ordered = [...enemies].sort((a, b) => Number(b.role === 'heal') - Number(a.role === 'heal'));
  const tagged: Array<{ u: Unit; traits: readonly Trait[] }> = [];
  const players = ordered.map((e, i) => {
    const tags = enemyTraits(e);
    const mastery = masteryOf(e.name, tags);
    const who = { name: e.name, cls: e.cls, role: e.role, level: e.level, mastery, traits: tags };
    const u = personUnit(g.content, { ...who, id: opts.idOf(i), race: e.race, rotation: mateRotation(g, e, e.level), side: opts.side }, generateGear(g.content, who, e.gs ?? CONFIG.pvp.gs));
    tagged.push({ u, traits: tags });
    mateInPosture(g, u, e.cls, e.role, e.level, true);
    // Same rules for everyone: an enemy player plays at the skill their name and their tags give (pvp.ts enemyTraits).
    // (Their gear keeps the PvE value; they play on their JcJ Maîtrise.)
    applySkill(u, pvpMasteryOf(e.name), tags);
    const shift = beastFormSpell(g.content, e.cls, e.role, e.level, npcTalents(g.content, e.cls, e.role, e.name, e.level));
    if (shift) u.mana = Math.max(0, u.mana - cost(u, shift));
    const drops = totemDrops(g.content, e.cls, e.role, null, e.level, true, undefined, npcTalents(g.content, e.cls, e.role, e.name, e.level));
    if (drops.length) u.totemDrops = drops;
    mateWithPoisons(g, u, e.cls, e.role, e.level, e.name);
    return u;
  });
  applyCallers(tagged);
  const pets = enemyPets(g, ordered).map((p, k) => {
    const owner = players[p.owner];
    const u = petUnit(g.content, owner, p.creature, p.level ?? owner.level, opts.idOf(players.length + k), hunterPetRotation(g.content, p.creature, p.level ?? owner.level));
    u.role = p.role;
    u.name = p.name;
    return u;
  });
  return [...players, ...pets];
}

/** The poison a person without picks carries (a partner, an enemy player): the role's automatic one at their level, on each hand their weapons fill. */
function mateWithPoisons(g: Game, u: Unit, cls: string, role: Role, level: number, name: string): void {
  const poisons = autoPoisons(g.content, cls, role, null, level, { main: !!u.stats.mainHand, off: !!u.stats.offHand }, npcTalents(g.content, cls, role, name, level));
  if (poisons) u.poisons = poisons;
}

/** Percent life and mana of a Mate onto a unit (a unit never starts dead). */
function setLife(u: Unit, m: Mate): void {
  u.hp = Math.max(1, (u.stats.hpMax * Math.min(100, Math.max(0, m.hp))) / 100);
  if (u.manaMax > 0) u.mana = (u.manaMax * Math.min(100, Math.max(0, m.mana))) / 100;
}

/** The zone fight's party: units by id and the Mate each stands for. */
export interface Party {
  party: Unit[];
  /** Unit id → the Mate it stands for (the pets included: a hunter's beast, a warlock's demon). */
  units: Map<string, Mate>;
  hero: Unit;
}

/**
 * What the group's traits and the hero's race change in the fight, as multipliers on the units (CONFIG.combat.mods): a carry adds
 * to the damage the whole party deals. (A pro lifts nobody: they are a better player, `applySkill`.)
 */
export function applyMods(g: Game, party: readonly Unit[], mates: readonly Mate[] = g.group): void {
  const carry = mates.some((m) => m.traits.includes('carry'));
  const all = carry ? M.carry.damageDone : 0;
  if (all) for (const u of party) u.base.damageDone.all = (u.base.damageDone.all ?? 0) + all;
}

/**
 * How a person plays, on their unit (CONFIG.mastery.play): `mastery` is kept on it, and the damage and healing it does move by the
 * points from 50 and by the tags' `play`; a tank also takes less damage and makes more threat. Nothing is written for an amount of
 * 0, so a middle player without such a tag leaves the unit as it was. Called wherever a person's unit is built, once.
 */
export function applySkill(u: Unit, mastery: number, traits: readonly Trait[]): void {
  u.mastery = mastery;
  // How they move out of a creature's area (combat/area.ts): points, a factor, a factor on the instant areas alone, from their tags.
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  let pts = 0;
  let k = 1;
  let instantK = 1;
  for (const t of traits) {
    pts += rules[t].avoid ?? 0;
    k *= rules[t].avoidK ?? 1;
    instantK *= rules[t].instantAvoidK ?? 1;
  }
  if (pts) u.avoidPts = pts;
  if (k !== 1) u.avoidK = k;
  if (instantK !== 1) u.instantAvoidK = instantK;
  const p = playPercents(mastery, traits);
  const b = u.base;
  if (p.damage) b.damageDone.all = (b.damageDone.all ?? 0) + p.damage;
  if (p.heal) b.healDone += p.heal;
  if (u.role === 'tank') {
    if (p.taken) b.damageTaken.all = (b.damageTaken.all ?? 0) - p.taken;
    if (p.threat) b.threatMult *= 1 + p.threat / 100;
  }
}

/**
 * The callers of a group (the `caller` tag): each other person of the group moves out of an area more often, by
 * CONFIG.tags.rules.caller.groupAvoid points for each caller, `CONFIG.tags.callersMax` of them at most; a caller does not help themselves.
 * `people`: the group's persons, a unit and its tags each. Pets and totems are no persons.
 */
export function applyCallers(people: ReadonlyArray<{ u: Unit; traits: readonly Trait[] }>): void {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  const points = rules.caller.groupAvoid ?? 0;
  if (!points) return;
  const callers = people.filter((p) => p.traits.includes('caller'));
  if (!callers.length) return;
  for (const p of people) {
    const n = Math.min(CONFIG.tags.callersMax, callers.length - (p.traits.includes('caller') ? 1 : 0));
    if (n > 0) p.u.avoidPts = (p.u.avoidPts ?? 0) + n * points;
  }
}

/** The hero's rotation in a seat that is not their spec: the class's default for that role, at the ranks they know. */
function seatRotation(g: Game, seat: Role) {
  const p = g.player;
  const known = new Set(p.spells);
  return compact(resolveRotation(g.content, p.cls, defaultLines(g, p.cls, seat, known, p.level), known, p.level));
}

/**
 * A unit in its posture: a form or a stance (stats.ts applyForm), and the spell itself as `posture` for the buffs the pull
 * resolves (an aura, an aspect, an armor, an imbue). `hides` false: a partner away from the keyboard, who never acts: no monster
 * could ever see them, and a fight with only them left standing would never end. A rogue then has no posture, a feral druid is a plain cat.
 */
function inPosture(content: Content, u: Unit, spell: SpellDef | null, hides: boolean): void {
  if (!spell) return;
  const form = formOfSpell(spell);
  if (!hides && form === 'stealth') return;
  if (!hides && form === 'prowl') {
    applyForm(u, 'cat', passivesFor(content, 'cat', u.level));
    return;
  }
  u.posture = spell;
  if (form) applyForm(u, form, passivesFor(content, form, u.level, spell));
}

/**
 * The hero alone as the engine sees them (full life and mana, their mods): the road's estimate of what a fight costs
 * (road.ts fightDamage) and the zone fight's own hero unit. In a `seat` that is not their spec (a dungeon's off-spec
 * hero) they play the class's default rotation of that role, and their gear gives CONFIG.offSpec.statK of its power (1: all of it).
 */
export function heroUnitOf(g: Game, me?: Mate, seat?: Role, grouped = false, pvp = false): Unit {
  const off = !!seat && seat !== g.hero.role;
  // In their posture: the one in effect, or the seat's default when they play a seat that is not their spec.
  // (In a group, the automatic pick is the grouped one: the warrior tank's Defensive Stance.)
  const line = off ? resolvePosture(g.content, g.player.cls, seat!, knownSet(g.player), g.player.level, grouped)
    : grouped && postureIsAuto(g) ? resolvePosture(g.content, g.player.cls, g.hero.role, knownSet(g.player), g.player.level, true) : activePosture(g);
  const posture = line ? postureSpell(g, line) : null;
  const form = formOfSpell(posture) ?? 'none';
  const u = heroUnit(g.content, g.player, { role: seat ?? g.hero.role }, off ? seatRotation(g, seat!) : heroRotation(g, form), { id: HERO_ID, name: g.player.name, talentSet: talentSetOf(g.content, g.player.cls, g.player.talents) });
  if (off) {
    const k = CONFIG.offSpec.statK;
    const b = u.base;
    b.ap *= k; b.rap *= k; b.sp *= k; b.healing *= k; b.armor *= k; b.itemArmor *= k; b.hpMax = Math.round(b.hpMax * k);
    for (const s of Object.keys(b.spBySchool) as Array<keyof typeof b.spBySchool>) b.spBySchool[s] = (b.spBySchool[s] ?? 0) * k;
    // (The stats are made again from the scaled base: the life is the sheet's, passives and all.)
    u.dirty = true;
    recompute(u);
    u.hp = u.stats.hpMax;
  }
  inPosture(g.content, u, posture, true);
  applySkill(u, pvp ? g.player.pvpMastery : g.player.mastery, []);
  if (form === 'prowl' || (form === 'stealth' && !off)) u.stealthRotation = heroStealthRotation(g, form);
  // The totems it plants at the pull (their picks, or the seat's defaults off-spec; the grouped ones in a group).
  const drops = heroTotemDrops(g, seat, grouped);
  if (drops.length) u.totemDrops = drops;
  // The poison on its weapons: the ones its casts applied, or the seat's automatic one off-spec.
  const poisons = off ? autoPoisons(g.content, g.player.cls, seat!, knownSet(g.player), g.player.level, heroHands(g)) : appliedPoisons(g);
  if (poisons) u.poisons = poisons;
  if (me) setLife(u, me);
  return u;
}

/**
 * What a warrior or a druid of a damage seat plays as an off-tank (Unit.offTank): the tank seat's bar, and the stance or form its automatic
 * posture gives, from the same lines a tank of the class is built with. Null for another class or a level with no such posture.
 */
function offTankKit(g: Game, u: Unit, cls: string, level: number, hero: boolean): Unit['offTank'] | null {
  if (cls !== 'Guerrier' && cls !== 'Druide') return null;
  const known = hero ? knownSet(g.player) : null;
  const talents = hero ? undefined : npcTalents(g.content, cls, 'tank', u.name, level);
  const line = resolvePosture(g.content, cls, 'tank', known, level, true, talents);
  const posture = line ? highestKnown(g.content, cls, line, known, level, talents) : null;
  const form = formOfSpell(posture);
  const rotation = hero ? seatRotation(g, 'tank') : mateRotation(g, { cls, role: 'tank', name: u.name }, level);
  if (!posture || !form || !rotation.length) return null;
  return { rotation, form, passives: passivesFor(g.content, form, level, posture), posture, was: null };
}

/** What a fight's party is made of beyond the zone's group: a dungeon's mates, a raid's other seats, the hero's seat. */
export interface PartyOpts {
  /** The roster (default: the zone's group). The hero is the one with `me`. */
  mates?: readonly Mate[];
  /** A raid's other seats: units like the mates, with no pet (forty fighters, five drawn). */
  extra?: readonly Mate[];
  /** The hero's seat when it is not their spec (heroUnitOf). */
  seat?: Role;
  /** A stranger's gear share of a full green doll's at their level (a raid's `strangerGs`); the par stranger's when absent (mate-gear.ts kOf). */
  strangerGs?: number;
  /** A raid boss whose school calls for resistance (sim/resist-gear.ts): the raid's partners and seats wear the resistance pieces they own for it; the hero keeps their own gear. */
  resist?: { raidId: string; school: MagicSchool };
  /** Damage seats a raid encounter seats as tanks (CONFIG.raid.encounters `tanks`, raid.ts encounterTanks): built as tanks of their class, their Mate left as it is. */
  asTank?: ReadonlySet<Mate>;
  /** A dungeon's or a raid's fight (a hero's unit built for the run). */
  run?: boolean;
  /** A PvP step's fight: the hero and the partners play on their JcJ Maîtrise (the road's enemy players: enemyUnits). */
  pvp?: boolean;
  /** A zone fight's pull: the hero and the partners get their retreat kit (Unit.kit), pets none. */
  retreat?: boolean;
}

/**
 * The group's units for a fight, hero first, then the partners in group order, then every standing pet (a pet down waits
 * for its revival), then a raid's other seats. `afk`: the healer who is away from the keyboard (acts never).
 */
export function buildParty(g: Game, afk: Mate | null, opts: PartyOpts = {}): Party {
  const roster = opts.mates ?? g.group;
  const units = new Map<string, Mate>();
  const party: Unit[] = [];
  const unitOf = new Map<Mate, Unit>();
  let hero!: Unit;
  const add = (u: Unit, m: Mate) => {
    units.set(u.id, m);
    unitOf.set(m, u);
    party.push(u);
  };
  const addMate = (m: Mate) => {
    let u: Unit;
    if (m.me) {
      u = heroUnitOf(g, m, opts.seat, !!opts.run || roster.length > 1, !!opts.pvp);
      hero = u;
      if (opts.retreat) u.kit = retreatKit(g.content, g.player.cls, knownSet(g.player), g.player.level, g.player.talents);
    } else {
      const level = m.level ?? g.player.level;
      const role: Role = opts.asTank?.has(m) ? 'tank' : m.role;
      let gear = ensureGear(g, m, gsOf(g, m) == null ? opts.strangerGs : undefined);
      if (opts.resist) gear = wearResist(g.content, { name: m.name, cls: m.cls, role, level, mastery: mateMastery(g, m), traits: m.traits }, gear, opts.resist.raidId, opts.resist.school);
      // (Two members of a name — a raid's forty can draw one twice — are two units all the same.)
      let id = mateId(m);
      for (let k = 2; units.has(id); k++) id = `${mateId(m)}#${k}`;
      u = personUnit(g.content, { id, name: m.name, cls: m.cls, race: m.race, role, level, rotation: mateRotation(g, { cls: m.cls, role, name: m.name }, level) }, gear);
      // (A partner who joined and has not cast their posture yet fights out of it; a raid's other seats never joined, and the encounter's tanks are in their stance for it.)
      mateInPosture(g, u, m.cls, role, level, m !== afk, !g.unposed.has(m.name) || !!opts.extra?.includes(m) || !!opts.asTank?.has(m));
      applySkill(u, opts.pvp ? matePvpMastery(g, m) : mateMastery(g, m), m.traits);
      // A partner shaman plants their role's defaults at their level, a raid's extra seat too (the grouped defaults, as the hero's in a raid; they have no pet).
      const drops = totemDrops(g.content, m.cls, role, null, level, true, undefined, mateTalents(g, m));
      if (drops.length) u.totemDrops = drops;
      if (!opts.extra?.includes(m)) mateWithPoisons(g, u, m.cls, role, level, m.name);
      setLife(u, m);
      if (m === afk) u.idle = true;
      // (The ranks and talents their rotation is resolved with: mateRotation.)
      if (opts.retreat) u.kit = retreatKit(g.content, m.cls, null, level, npcTalents(g.content, m.cls, role, m.name, level));
    }
    // A damage seat's warrior or druid of a raid or a ten-player group takes a loose monster as an off-tank (Fight.offTankStep).
    const seat = m.me ? opts.seat ?? g.hero.role : opts.asTank?.has(m) ? 'tank' : m.role;
    if (opts.extra?.length && seat === 'dps') {
      const kit = offTankKit(g, u, m.me ? g.player.cls : m.cls, u.level, !!m.me);
      if (kit) u.offTank = kit;
    }
    add(u, m);
  };
  for (const m of roster) addMate(m);
  // The pets come right after the roster, before a raid's other seats: a creature's area (area.ts reach) takes the melee clump, and the pets fight in it with their owners, not behind the forty.
  for (const pet of petsOf(g)) {
    if (pet.hp <= 0) continue;
    const owner = roster.find((m) => m.name === pet.owner);
    const ownerUnit = owner && unitOf.get(owner);
    const creature = pet.creature ?? pet.beast;
    if (!ownerUnit || !creature) continue;
    const level = pet.beast ? petLevelOf(g, pet) : ownerUnit.level;
    const u = petUnit(g.content, ownerUnit, creature, level, mateId(pet), hunterPetRotation(g.content, creature, level));
    // A tank pet (the hunter's beast, the Voidwalker) growls; the others fight as damage dealers.
    u.role = pet.role;
    setLife(u, pet);
    add(u, pet);
  }
  for (const m of opts.extra ?? []) addMate(m);
  applyMods(g, party, [...roster, ...(opts.extra ?? [])]);
  // The callers of the group help the others move out of the areas (combat/area.ts).
  applyCallers([...roster, ...(opts.extra ?? [])].flatMap((m) => { const u = unitOf.get(m); return u ? [{ u, traits: m.traits }] : []; }));
  return { party, units, hero };
}

/**
 * Writes the units' state onto their Mates: life and mana in percent, and the rage or energy of the form they fight in
 * (`Mate.power`, 0..100). A unit down is at 0 life.
 */
export function syncMates(units: ReadonlyMap<string, Mate>, fight: Fight): void {
  for (const [id, m] of units) {
    const u = fight.units.get(id);
    if (!u) continue;
    // (A member who ran off alive keeps the life he left with.)
    m.hp = u.alive || u.left ? Math.min(100, (100 * u.hp) / Math.max(1, u.stats.hpMax)) : 0;
    if (u.manaMax > 0) m.mana = Math.min(100, Math.max(0, (100 * u.mana) / u.manaMax));
    if ((u.power === 'rage' || u.power === 'energy') && u.powMax > 0 && u.kind !== 'pet') {
      const v = Math.min(100, (100 * u.pow) / u.powMax);
      if (m.power && m.power.kind === u.power) m.power.v = v;
      else m.power = { kind: u.power, v };
    } else if (m.power) delete m.power;
  }
}

/** The fight is over: nobody carries a fight's rage any more. */
export function clearPower(units: ReadonlyMap<string, Mate>): void {
  for (const m of units.values()) delete m.power;
}
