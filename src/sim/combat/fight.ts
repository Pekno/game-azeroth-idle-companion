import { enOf } from '../../content/names.ts';
import { creatureOf } from '../../content/index.ts';
import { CRIT_FORM, SCHOOLS, type Content, type ProcEvent, type School, type SpellArea, type SpellDef, type SpellEffectDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Rng } from '../rng.ts';
import { aiChoose, aiRepeat, aiTimers, castsChoose, setupAi } from './ai.ts';
import { bossScript, type EncounterState } from './boss-scripts/index.ts';
import { sameGroup } from './group.ts';
import { areaOf, avoidChance, avoidShape, capTargets, mayAvoid, reach } from './area.ts';
import { openerFor, pullerOf } from './opener.ts';
import { diminish, drCategoryOf, isPvp, noteDrEnd } from './diminishing.ts';
import { applyAura, auraKey, stackCap, groupRulesOf, crowdOf, crowdSpell, refresh, removeAura } from './auras.ts';
import { absorb, absorbBonus, armorReduction, coefficient, healAmount, mitigate, pctMult, pointsRange, scalingLevel, spellDamage, spellPoints, takenFlat, weaponBlow, weaponDamage } from './damage.ts';
import { damageMult, emptyUnitMods, enchantNumbers, healBonus, matches, modAurasOn, modded, modsOf, NO_MODS, ppmChance } from './mods.ts';
import { pushable, pushbackMs, pushbackResist, resisted } from './pushback.ts';
import { damageImmune, enemyKinds, hostile, reflectable, reflectChance, purgedBy, refusesAura, refusesEffect, refusesSpell, refusesTaunt, chargedWard } from './immunity.ts';
import { energyTick, focusTick, gain, manaTick, rageFromDamage, rageTaken, spend, takePower, usesPower } from './power.ts';
import { lockSchool, lockTail, pacifiedUntil, reactMs } from './lock.ts';
import { alliesOf, breakFreeAt, compact, EMERGENCY_CONDS, focusFoe, foeOf, healRank, healsAlly, interruptAt, looseFoe, pickTarget } from './rotation.ts';
import { approachMs, atRange, closed, closesAt, meleeHeld, meleeReach, reachTarget, shooter, updateMode, wanding } from './range.ts';
import { afterHiding, castBlock, isHidden, DRUID_FORMS, FORM_BITS, formSpellIds, canCast, castTime, categoryCooldownMs, categoryMsOf, cost, durationMs, formAllows, isRez, isStone, ownCooldownMs, pointsOn, readyAt } from './spells.ts';
import { chainHits } from './chain.ts';
import { retreatKind } from './retreat.ts';
import { applyForm, creatureUnit, passivesFor, totemUnit } from './stats.ts';
import { critChance, critMult, isBinary, meleeTable, rollMelee, rollsHit, spellHit, spellTable, whiteCritMult, type MeleeOutcome } from './table.ts';
import { addThreat, defaultTarget, dropThreat, isPlayerFoe, dealsDamage, mindHold, threatFiller, noteDamage, playerTarget, retarget, taunt, threatOf } from './threat.ts';
import type { Aura, CombatRecord, Fight, HandResult, FightOptions, Form, ImbueProc, PotionOptions, RecordKind, StoneOptions, TotemDrop, Unit } from './types.ts';

/*
 * The fight: a binary min-heap of timed events (swings, cast ends, aura ticks and expiries, regen, wake-ups, creature spell
 * timers, stun ends) ordered by time then sequence, so ties replay the same. `advance(toMs)` handles every event due,
 * `run()` plays the fight out. One Rng, passed in, draws everything: same seed, same units, same fight. The party's
 * members choose their next spell from their rotation (rotation.ts) whenever they are free; creatures cast from their
 * spell lists (ai.ts). A shaman's totems are planted at the pull and dropped again when they end, once the summon's cooldown allows it (plantTotems, below). Ranges, movement and line of sight are not modeled, except the hunter's dead zone (range.ts): a monster
 * takes a walk (range.ts walkInMs) to reach a victim at range, and a hunter it has reached fights in melee, not with his bow.
 */

const K = CONFIG.combat;
/** A resting unit (Unit.rests) looks again at its chains this often: a script's spare tank is back in the fight within it. */
const REST_LOOK_MS = 500;
/** The spells whose damage is divided among the targets they reach (SpellEffects.cpp 251: the Meteors, 24340 (Ruins of Ahn'Qiraj), 26558 (the Anubisath Defender's), 28884 (the Four Horsemen's), and 26789, the Shard of the Fallen Star). */
const DIVIDED: ReadonlySet<number> = new Set([24340, 26558, 28884, 26789]);
/** The fight ms a unit kept away by a script (`keepAway`) is held to: no fight is that long, `bringIn` ends it. */
const AWAY_FOR_GOOD = 1e9;

type EvKind = 'swing' | 'offSwing' | 'rangedSwing' | 'castEnd' | 'auraTick' | 'auraExpire' | 'regen' | 'wake' | 'aiCast' | 'aiReady' | 'aiAct' | 'stunEnd' | 'totemEnd' | 'totemDrop' | 'stoneRise' | 'spiritEnd' | 'mode' | 'fleeEnd' | 'fleeOut' | 'encounter' | 'pull' | 'leave' | 'breakOff';
interface Ev {
  at: number;
  seq: number;
  kind: EvKind;
  unit: Unit;
  aura?: Aura;
  /** An AI timer index (an `aiReady`'s: the cast entry), or the cast's end time. */
  n?: number;
  spell?: SpellDef;
  /** A totem to drop again once its summon's cooldown is over. */
  drop?: TotemDrop;
  /** Runs after the other events of the same time (a totem's end: its last tick, at the very end of its duration, still lands). */
  late?: boolean;
}

class Heap {
  private a: Ev[] = [];
  get size(): number { return this.a.length; }
  peek(): Ev | undefined { return this.a[0]; }
  /** Takes out every event the predicate says yes to and returns them (a sorted array is a heap: the rest keeps its order). */
  pull(pred: (e: Ev) => boolean): Ev[] {
    const out = this.a.filter(pred);
    if (!out.length) return out;
    this.a = this.a.filter((e) => !pred(e)).sort((x, y) => (this.less(x, y) ? -1 : 1));
    return out;
  }
  private less(x: Ev, y: Ev): boolean { return x.at < y.at || (x.at === y.at && (!!x.late === !!y.late ? x.seq < y.seq : !x.late)); }
  push(e: Ev): void {
    const a = this.a;
    let i = a.length;
    a.push(e);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(e, a[p])) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = e;
  }
  pop(): Ev | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop() as Ev;
    if (a.length) {
      let i = 0;
      const n = a.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.less(a[c + 1], a[c])) c++;
        if (!this.less(a[c], last)) break;
        a[i] = a[c];
        i = c;
      }
      a[i] = last;
    }
    return top;
  }
}

/** The schools of the spells of a family's cooldown categories (`resetCooldowns` frees a category when one of its spells is of the school), built once a content and family. */
const CATEGORY_SCHOOLS = new WeakMap<Content, Map<number, Map<number, Set<School>>>>();
function categorySchools(content: Content, family: number): Map<number, Set<School>> {
  let byFamily = CATEGORY_SCHOOLS.get(content);
  if (!byFamily) CATEGORY_SCHOOLS.set(content, (byFamily = new Map()));
  let m = byFamily.get(family);
  if (!m) {
    m = new Map();
    for (const s of Object.values(content.spells)) {
      if (!s.category || s.family !== family) continue;
      let set = m.get(s.category);
      if (!set) m.set(s.category, (set = new Set()));
      set.add(s.school);
    }
    byFamily.set(family, m);
  }
  return m;
}


/** The aura kinds whose value is the spell's own stat (an attack power or haste buff): the `auraValue` modifier changes them. */
const OWN_STAT_AURAS: ReadonlySet<string> = new Set(['ap', 'meleePower', 'rap', 'haste', 'rangedHaste', 'castSpeed']);


/** Per-spell-cast memory of the hit roll on each enemy. */
interface Roll {
  ok: boolean;
  crit: boolean;
  /** The target's reflect turned the spell back on its caster (Unit.cpp:2940 SPELL_MISS_REFLECT): its effects land on the caster. */
  reflect?: boolean;
}

/**
 * What a nested resolution knows of the cast it belongs to (area.ts): `root` the spell the creature cast (how it announced itself),
 * `tick` set for the pulse of a periodic-trigger aura (a channelled Inferno): the key of its « out of this cast » memory and its end.
 */
interface Via {
  root: SpellDef;
  tick?: { key: string; until: number };
  /**
   * The unit a periodic trigger fires from, when it is not the caster: the aura's holder (CMaNGOS Aura::TriggerSpell casts the triggered spell
   * from the holder, `triggerCaster = triggerTarget`, the original caster kept for who is hostile). Its `self` effects land on the holder and
   * an area around the caster is centred on it.
   */
  holder?: Unit;
  /** The points the triggered spell's damage deals at this tick, a script's ramp (the effect's `ticks`: Inferno). */
  points?: number;
}

/** The hero's potion in a fight: the pocket, the fight clock it is ready again at, and the meters as the fight began. */
type Pocket = PotionOptions & { readyAt: number; taken0: number; dealt0: number };
/** The hero's mana potion: a pocket, with the mana the unit had as the fight began and what the potions have given back since (the pace of the mana spent is judged net of them). */
type ManaPocket = Pocket & { mana0: number; drunk: number };
/** A conjured stone of the hero's in a fight: its options, the fight clock it is ready again at, and the meters as the fight began (the race of a Healthstone is judged on this fight's share). */
type StonePocket = StoneOptions & { readyAt: number; used: boolean; taken0: number; dealt0: number };

/** The hero's unit id (combat-party.ts HERO_ID, not imported: that module imports this one). */
const HAND_UNIT = 'hero';

class FightImpl implements Fight {
  now = 0;
  minding: boolean;
  versus: boolean;
  over: null | 'win' | 'wipe' | 'fled' = null;
  units = new Map<string, Unit>();
  party: Unit[];
  foes: Unit[];
  rng: Rng;
  /** The avoid rolls' own stream, branched from `rng` at the build without advancing it (area.ts): a fight where nobody avoids replays as before. */
  private avoidRng: Rng;
  private resistRng: Rng;
  /** Feign Death's resist roll, branched the same way (salt « feig »): a fight where nobody feigns replays as before, and a feign moves no other draw. */
  private feignRng: Rng;
  /** The poisons' proc rolls, branched the same way (salt « pois »): a fight with no poison replays as before, and a proc moves no other roll's draw. */
  private poisonRng: Rng;
  /** The talents' procs' rolls (salt « proc »), branched the same way: a fight where nobody has a proc replays as before, and a proc moves no other roll's draw. */
  procRng: Rng;
  /** The chain growth's cap (salt « chai »), branched the same way: a fight with no growing chain replays as before. */
  private chainRng: Rng;
  private fleeRng: Rng;
  /** The pushback resist rolls (a side stream: they never advance the fight's). */
  private pushbackRng: Rng;
  lastBlow = 0;
  lastTaken = 0;
  /** What the blow a script is told of (`fire`'s hit events) took off its victim: kept apart from `lastTaken`, which a sweep or a poison after the blow rewrites (Blade Flurry's copy reads it). */
  blow = 0;
  /** Inside a proc's spell: it does not proc again (Classic: a triggered spell seldom does, and a proc that procs itself would not end). */
  private inProc = 0;
  /** The stacks of the caster's healing-taken auras as they stood before a cast's own proc (`resolve`), for a heal of that very cast; null outside it. */
  private stackBase: Map<Aura, number> | null = null;
  /** The per-tick amount a script's `trigger` gives the damage over time of the spell it casts (addAura). */
  private forced: number | undefined;
  /** The lock ends a 'mode' event is already scheduled for (`<unit>|<time>`): one per time. */
  private lockAt = new Set<string>();
  readonly pickKey?: string;
  log: CombatRecord[] = [];
  logOn: boolean;
  logMax: number;
  seq = 0;
  /** The active racials cast, drained into chat lines by combat-log.ts `pullRecords`. */
  racialCasts: Array<{ unit: string; spell: number }> = [];
  events = 0;
  content: Content;
  focus: string | null = null;
  /** The raid encounter this fight plays (FightOptions.encounter, boss-scripts/index.ts), null for any other. */
  encounter: EncounterState | null = null;
  totems: Unit[] = [];
  /** The standing totems whose spell is a party aura (Strength of Earth…), by totem id: a unit that joins the party gets them too. */
  private standing = new Map<string, SpellDef>();
  private heap = new Heap();
  private evSeq = 0;
  pulledAt: number | null = 0;
  /** The unit whose opener is in the air, the one party unit that acts until the pack wakes. */
  private puller: Unit | null = null;
  private onFall?: (u: Unit, by?: Unit | null) => void;
  private onAdd?: (u: Unit) => void;
  onReinforce?: (fleer: Unit, n: number) => void;
  private onBlow?: (by: Unit, to: Unit) => void;
  private onKill?: (u: Unit, by: Unit | null) => void;
  private onRez?: (u: Unit, by: Unit, spell: SpellDef) => void;
  private onStone?: (holder: Unit, by: Unit, spell: SpellDef) => void;
  /**
   * The hero's healing potion: its pocket (`count` goes down), the fight clock it is ready again at, and the meters as the
   * fight began (a unit's meters may run over several fights: the race is judged on this one's share).
   */
  private potion?: Pocket;
  /** The hero's mana potion: the same, sharing the healing potion's cooldown (the potion category's: one drink of either starts it for both). */
  private manaPotion?: ManaPocket;
  /** A raid's members' Major Mana Potion (FightOptions.memberMana) and the fight clock each is ready again at. */
  private memberMana?: { opt: NonNullable<FightOptions['memberMana']>; readyAt: Map<string, number>; taken0: Map<string, number>; dealt0: number };
  /** The hero's conjured stones (a Healthstone, a Spellstone: sim/stones.ts). */
  private stones: StonePocket[] = [];

  constructor(o: FightOptions) {
    this.content = o.content;
    this.rng = o.rng;
    this.avoidRng = o.rng.branch(0x6176_6f69);
    this.resistRng = o.rng.branch(0x6d65_6368);
    this.feignRng = o.rng.branch(0x6665_6967);
    this.poisonRng = o.rng.branch(0x706f_6973);
    this.procRng = o.rng.branch(0x7072_6f63);
    this.chainRng = o.rng.branch(0x6368_6169);
    this.fleeRng = o.rng.branch(0x666c_6565);
    this.pushbackRng = o.rng.branch(0x7075_7368);
    this.pickKey = o.pickKey;
    this.minding = o.minding ?? true;
    this.versus = o.versus ?? false;
    this.party = o.party;
    this.foes = o.foes;
    this.logOn = !!o.log;
    this.logMax = o.logMax ?? K.logMax;
    this.onFall = o.onFall;
    this.onAdd = o.onAdd;
    this.onReinforce = o.onReinforce;
    this.onBlow = o.onBlow;
    this.onKill = o.onKill;
    this.onRez = o.onRez;
    this.onStone = o.onStone;
    if (o.potion && o.potion.count > 0) {
      const u = this.party.find((x) => x.id === o.potion?.unit);
      this.potion = { ...o.potion, readyAt: o.potion.readyIn, taken0: u?.meter.taken ?? 0, dealt0: this.party.reduce((s, x) => s + x.meter.dealt, 0) };
    }
    if (o.memberMana) this.memberMana = { opt: o.memberMana, readyAt: new Map(), taken0: new Map(this.party.map((x) => [x.id, x.meter.taken])), dealt0: this.party.reduce((t, x) => t + x.meter.dealt, 0) };
    if (o.manaPotion && o.manaPotion.count > 0) {
      const u = this.party.find((x) => x.id === o.manaPotion?.unit);
      this.manaPotion = { ...o.manaPotion, readyAt: o.manaPotion.readyIn, taken0: u?.meter.taken ?? 0, dealt0: this.party.reduce((s, x) => s + x.meter.dealt, 0), mana0: u?.mana ?? 0, drunk: 0 };
    }
    for (const st of o.stones ?? []) {
      const u = this.party.find((x) => x.id === st.unit);
      this.stones.push({ ...st, readyAt: st.readyIn, used: false, taken0: u?.meter.taken ?? 0, dealt0: this.party.reduce((t, x) => t + x.meter.dealt, 0) });
    }
    for (const u of this.party) this.enter(u);
    for (const u of this.foes) this.enter(u);
    for (const u of this.foes) { u.target = (isPlayerFoe(u) ? playerTarget(u, this) : defaultTarget(this))?.id ?? null; u.targetSince = 0; }
    for (const u of this.foes) this.modeCheck(u);
    if (o.tanks) this.shareTanks(o.tanks.units, o.tanks.hold);
    this.carry(o.carried);
    o.onStart?.(this.units);
    this.buffsOn(o.buffs);
    this.prebuff(!o.prebuffOnly && !this.versus);
    if (o.encounter) {
      const bosses = o.encounter.bosses.map((id) => this.units.get(id)).filter((u): u is Unit => !!u);
      this.encounter = { id: o.encounter.script, script: bossScript(o.encounter.script), bosses, state: {} };
      if (!o.prebuffOnly) this.encounter.script.onPull?.(this);
    }
    if (!o.prebuffOnly) {
      if (!(o.opener && !this.versus && !o.encounter && this.openPull())) {
        this.plantTotems();
        for (const u of this.party) this.decide(u);
      }
      // (Enemy players play their rotation too: the monsters have none, so this is a no-op for them.)
      for (const u of this.foes) if (u.kind !== 'mob') this.decide(u);
    }
  }

  /**
   * The pull from range (opener.ts): the puller casts its opener on monsters that are not fighting yet. Until the pack wakes (`wakePack`)
   * the foes are `idle` with no victim and only their regeneration runs, no other party unit swings or decides, and the puller's own
   * melee waits (his shot or wand does not). A hunter with no opener to cast (none known yet, no mana) pulls with his bow. False: nobody opens.
   */
  private openPull(): boolean {
    const puller = pullerOf(this.party);
    const foe = puller && !puller.idle ? focusFoe(this) : null;
    const spell = puller && foe ? openerFor(this, puller, foe) : null;
    if (!puller || !foe || (!spell && !shooter(puller))) return false;
    this.pulledAt = null;
    this.puller = puller;
    for (const f of this.foes) {
      f.idle = true;
      f.target = null;
      if (f.ranged) f.ranged.reachAt = null;
    }
    this.heap.pull((e) => (e.unit.side === 'foe' ? e.kind !== 'regen' : (e.kind === 'swing' || e.kind === 'offSwing' || e.kind === 'rangedSwing') && (e.unit !== puller || (e.kind !== 'rangedSwing' && this.holdsMelee(puller)))));
    if (!spell) {
      // (His Auto Shot is the opener: his rotation starts with it, and a shot that misses pulls too.)
      this.wake(puller, puller.rangedAt);
      this.sched(puller.rangedAt, 'pull', puller, { late: true });
      return true;
    }
    // (The end of the cast, hit, miss or cut: `late`, so the cast's own end at the same time lands first.)
    this.sched(this.now + castTime(puller, spell), 'pull', puller, { late: true });
    puller.standYd = spell.range;
    this.startCast(puller, spell, foe);
    return true;
  }

  /**
   * The pack enters combat: at the opener's end, or at the first blow that reaches it. Each monster takes a victim and starts its walk
   * (its first white blow comes `approachMs` from now, its timers are drawn from now), the puller's melee starts, and the rest of the party
   * starts, its totems with it.
   */
  private wakePack(): void {
    if (this.pulledAt !== null) return;
    this.pulledAt = this.now;
    for (const f of this.foes) f.idle = false;
    if (this.over) return;
    for (const f of this.foes) {
      if (!f.alive) continue;
      const victim = defaultTarget(this);
      f.target = victim?.id ?? null;
      f.targetSince = this.now;
      if (f.ranged) f.modeSince = this.now;
      this.modeCheck(f);
      if (!isHidden(f.form)) this.swingAgain(f, victim ? approachMs(this, f, victim) : K.closeMs);
      this.schedAi(f);
    }
    this.plantTotems();
    for (const u of this.party) {
      if (!u.alive) continue;
      // (The puller's shot or wand ran on and he is at his opener: only his melee starts.)
      if (u === this.puller) { if (!isHidden(u.form)) this.meleeAgain(u); continue; }
      if (!isHidden(u.form)) this.swingAgain(u);
      this.decide(u);
    }
  }

  /** Whether a party unit waits for the pull: the opener is in the air and it is not the puller. */
  private awaitsPull(u: Unit): boolean {
    return this.pulledAt === null && u.side === 'party' && u !== this.puller;
  }

  /**
   * A raid's tanks share the pull: each foe turns on a tank, one each and round again, the first tank on the focus, with the
   * threat of the first blow; each tank then fights the one it holds (rotation.ts foeOf, which picks up the loose ones after).
   */
  shareTanks(tanks: readonly Unit[], hold = true): void {
    if (!tanks.length) return;
    if (hold) for (const t of tanks) t.holds = null;
    this.foes.forEach((f, k) => {
      const t = tanks[k % tanks.length];
      if (hold) t.holds ??= f.id;
      f.target = t.id;
      addThreat(f, t, 1);
    });
  }

  /** What the last fights left: the casters' battle rez still on cooldown, and the stones still held, as they were laid. */
  private carry(carried: FightOptions['carried']): void {
    if (!carried) return;
    for (const u of this.party) {
      // (Every spell's own cooldown and category first; the battle rez's and the stone's below are the ones it keeps itself.)
      const sp = carried.spells?.get(u.id);
      if (sp) {
        for (const [id, left] of sp.cds) u.cds.set(id, left);
        for (const [cat, left] of sp.cats) u.catCds.set(cat, left);
      }
      const left = carried.cooldowns.get(u.id);
      if (left) for (const r of u.rotation) if ((r.cond === 'rez' || r.cond === 'stone') && r.spell.category) u.catCds.set(r.spell.category, left);
      const held = this.versus ? undefined : carried.stones.get(u.id);
      if (!held) continue;
      const spell = this.content.spells[held.spell];
      const effect = spell.effects.findIndex((e) => e.kind === 'aura' && e.aura === 'soulstone');
      const e = spell.effects[effect] as Extract<SpellEffectDef, { kind: 'aura' }>;
      const { aura } = applyAura(u, { id: spell.id, kind: 'soulstone', key: auraKey(spell, effect, 'soulstone', held.by), by: held.by, target: u.id, until: held.left, amount: e.min, school: spell.school, stacks: 1, misc: e.misc, spell, effect });
      this.sched(held.left, 'auraExpire', u, { aura });
    }
  }

  /**
   * The hero's timed buffs (consumables: sim/buffs.ts) are on at the start, each with the game time it has left: every aura effect of the
   * buff's spell is laid on its unit with that end (Player.buffs ticks in game time, so a fight that begins mid-buff ends it when it ends).
   * Placed before the long buffs, so the unit's mana and life pools they raise are what the pull starts from.
   */
  private buffsOn(list: FightOptions['buffs']): void {
    if (!list) return;
    for (const b of list) {
      const u = this.units.get(b.unit);
      const spell = this.content.spells[b.spell];
      if (!u || !spell || !u.alive || b.left <= 0) continue;
      spell.effects.forEach((e, i) => { if (e.kind === 'aura') this.addAura(u, u, spell, i, e, 0, b.left); });
    }
  }

  /**
   * The long buffs (Arcane Intellect, Mark of the Wild, Power Word: Fortitude, a blessing, an armor…: `buffMinMs` or more)
   * are cast out of combat, before the pull, as a group does between two fights: they are on at the start, at no cost
   * (CONFIG.combat.prebuff). Each fight is a new engine, so without this every pull would pay for them again. The unit's
   * posture comes first when it is a buff (an aura, an aspect, an armor, an imbue): it was cast when it was picked, and
   * stays. A stance, a form or a demon is not resolved here: the unit was built in it (stats.ts applyForm) or has its pet.
   * A warlock's Soulstone is one of them: conjured and laid between two fights, on its holder at the pull.
   */
  private prebuff(stones: boolean): void {
    if (!K.prebuff) return;
    for (const u of [...this.party, ...this.foes]) {
      if (u.kind === 'mob' || u.idle || (u.kind === 'pet' && !u.rotation.length)) continue;
      const post = u.posture;
      if (post && !post.effects.some((e) => e.kind === 'shapeshift' || e.kind === 'summon')) this.resolve(u, post, u, 0);
      // (A unit built in its form carries what the form lays on the shift: the passives, and Moonkin's aura on the party.)
      this.formSpells(u, u.form, true);
      for (const r of u.rotation) {
        if (r.cond === 'stone') {
          const t = stones && (u.catCds.get(r.spell.category ?? 0) ?? 0) <= this.now ? pickTarget(u, r, this) : null;
          if (t) this.resolve(u, r.spell, t, 0);
          continue;
        }
        if ((r.cond !== 'buff' && r.cond !== 'magicBuff') || !(r.spell.permanent || r.spell.durationMs >= K.conditions.buffMinMs)) continue;
        // (A charged modifier is a cooldown the person spends, not a buff laid before the pull: Inner Focus.)
        if (r.spell.effects.some((e) => e.kind === 'aura' && e.aura === 'spellMod')) continue;
        for (let k = 0; k < 2 * alliesOf(u, this).length + 2; k++) {
          const t = pickTarget(u, r, this);
          if (!t) break;
          this.resolve(u, r.spell, t, 0);
        }
      }
    }
  }

  /**
   * The shamans' totems (Unit.totemDrops), an enemy shaman's too, planted before the first rotation pass, each in its owner's order
   * while the owner can pay its mana. An away (idle) or dead owner plants nothing. Nothing is planted in a prebuff-only fight (the auras helper).
   */
  private plantTotems(): void {
    for (const u of [...this.party, ...this.foes]) for (const d of u.totemDrops ?? []) if (!d.reserve) this.drop(u, d);
  }

  /**
   * A reserve totem (Mana Tide, `TotemDrop.reserve`) is dropped over its element's usual totem when its owner's mana runs low (a player's moment for it, the
   * same line as Evocation's and Innervate's: `conditions.evocationBelow`), once its cooldown is over and while none of its kind stands.
   */
  private reserveTotems(u: Unit): void {
    for (const d of u.totemDrops ?? []) {
      if (!d.reserve || u.manaMax <= 0 || u.mana >= K.conditions.evocationBelow * u.manaMax) continue;
      if (this.totems.some((x) => x.alive && x.owner === u.id && x.totemSummon === d.spell)) continue;
      if ((d.spell.category ? u.catCds.get(d.spell.category) ?? 0 : 0) > this.now || (u.cds.get(d.spell.id) ?? 0) > this.now) continue;
      this.drop(u, d);
    }
  }

  /**
   * One totem dropped by `owner`: it pays the summon spell's mana (the five-second rule starts) and starts its cooldown, a `cast`
   * record, a unit that is in `totems` and `units` (never `party` or `foes`), its spell resolved onto the party (a permanent aura,
   * or the passive that triggers a spell every period: Magma, Windfury…) or its Attack timer set (Searing), the shield of its
   * summon (Stoneclaw) and its end scheduled. An owner without the mana skips it. A re-drop reuses the id and replaces the old unit.
   */
  private drop(owner: Unit, d: TotemDrop): void {
    if (!owner.alive || owner.idle || owner.mana < cost(owner, d.spell)) return;
    refresh(owner);
    spend(owner, d.spell, this.now);
    if (d.spell.cooldownMs > 0) owner.cds.set(d.spell.id, this.now + ownCooldownMs(owner, d.spell));
    if (d.spell.category && (d.spell.categoryMs ?? 0) > 0) owner.catCds.set(d.spell.category, this.now + categoryCooldownMs(owner, d.spell));
    this.rec('cast', owner.id, owner.id, d.spell.id, d.spell.school);
    const t = totemUnit(this.content, owner, d);
    // (A reserve totem comes down on its element's usual one, which goes with its auras.)
    const standing = this.totems.find((x) => x.id === t.id && x.alive);
    if (standing) this.retire(standing);
    this.units.set(t.id, t);
    const old = this.totems.findIndex((x) => x.id === t.id);
    if (old >= 0) this.totems.splice(old, 1);
    this.totems.push(t);
    refresh(t);
    const ts = t.totemSpell;
    if (ts && ts.effects.some((e) => e.kind === 'damage')) {
      t.ai = setupAi(this.content, t);
      for (const x of aiTimers(t, this.rng)) this.sched(this.now + x.in, 'aiCast', t, { n: x.idx });
    } else if (ts) {
      this.standing.set(t.id, ts);
      this.resolve(t, ts, t, 0);
      this.armAtPlant(t, ts);
    }
    this.shield(owner, t, d.spell);
    // (The totem's life takes its owner's talents: Improved Fire Totems shortens Fire Nova's.)
    const life = durationMs(owner, d.spell);
    if (life > 0) this.sched(this.now + life, 'totemEnd', t, { spell: d.spell, late: true });
  }

  /**
   * The passives that hand the party something to hold (a weapon enchant: Windfury, Flametongue; a spell magnet: Grounding) act
   * the moment the totem stands, then again at each of their periods; the ones that strike or mend (Magma, Fire Nova, the
   * cleansings, Stoneclaw's pulse, Earthbind's slow) wait for their first period, as the ticks of the other totems do.
   */
  private armAtPlant(t: Unit, ts: SpellDef): void {
    for (const e of ts.effects) {
      if (e.kind !== 'aura' || e.aura !== 'periodicTrigger' || e.spell == null) continue;
      const s = this.content.spells[e.spell];
      if (s?.effects.some((x) => x.kind === 'weaponEnchant' || (x.kind === 'aura' && x.aura === 'spellMagnet'))) this.resolve(t, s, t, 1);
    }
  }

  /** The summon's own absorb points (Stoneclaw Totem: a shield on the owner for as long as the totem stands, taken off with it). */
  private shield(owner: Unit, t: Unit, summon: SpellDef): void {
    const idx = summon.effects.findIndex((x) => x.kind === 'summon' && x.absorb != null);
    const e = summon.effects[idx];
    if (!e || e.kind !== 'summon' || !e.absorb) return;
    // (The owner's talents on the summon's points: Earth's Grasp, +25 / 50 % on Stoneclaw's shield.)
    const m = modsOf(owner, summon);
    const absorb = modded(e.absorb, m.ptsPct, m.ptsFlat);
    const aura: Aura = { id: summon.id, kind: 'absorb', key: `${auraKey(summon, idx, 'absorb', owner.id)}|${t.id}`, by: t.id, target: owner.id, until: Infinity, amount: absorb, school: summon.school, stacks: 1, misc: 127, spell: summon, effect: idx };
    applyAura(owner, aura);
    refresh(owner);
    this.rec('gain', t.id, owner.id, summon.id, summon.school, Math.round(absorb));
  }

  /**
   * A totem's time is up (or it was destroyed: Grounding's spell, Stoneclaw's life): its auras and enchants come off every unit
   * (a `fade` record each; no rotation looks again, as the totem has none), it leaves `totems` and falls, and its owner, if
   * alive, with the fight still on and the mana for it, drops it again, once the summon's cooldown is over (Fire Nova's 15 s).
   */
  private onTotemEnd(t: Unit, spell: SpellDef): void {
    if (!t.alive) return;
    this.retire(t);
    const owner = t.owner ? this.units.get(t.owner) : undefined;
    if (!owner || !t.totemElement || this.over) return;
    // A reserve totem (Mana Tide) leaves its element's usual totem to plant again; any other plants itself.
    const reserve = owner.totemDrops?.some((x) => x.reserve && x.spell === spell);
    const usual = reserve ? owner.totemDrops?.find((x) => !x.reserve && x.element === t.totemElement) : undefined;
    if (reserve && !usual) return;
    const again: TotemDrop = usual ?? { element: t.totemElement, spell, totemSpell: t.totemSpell ?? null };
    const at = Math.max(this.now, owner.cds.get(again.spell.id) ?? 0, again.spell.category ? owner.catCds.get(again.spell.category) ?? 0 : 0);
    if (at > this.now) this.sched(at, 'totemDrop', owner, { drop: again });
    else this.drop(owner, again);
  }

  /** A totem comes down: its auras and enchants come off every unit (a `fade` record each) and it leaves `totems`. */
  private retire(t: Unit): void {
    t.alive = false;
    this.standing.delete(t.id);
    const i = this.totems.indexOf(t);
    if (i >= 0) this.totems.splice(i, 1);
    for (const x of this.units.values()) {
      let off = false;
      for (let k = x.auras.length - 1; k >= 0; k--) {
        const a = x.auras[k];
        if (a.by !== t.id) continue;
        this.unaura(x, a);
        this.rec('fade', t.id, x.id, a.id, a.school);
        off = true;
      }
      if (x.enchant?.by === t.id) { x.enchant = x.imbue ?? null; x.imbue = null; }
      if (off) refresh(x);
    }
    // (Classic's area auras apply again at once: another shaman's standing totem of the same line, blocked by this stronger one, lands now.)
    const gone = t.totemSpell;
    if (!gone || this.over) return;
    for (const o of [...this.totems]) {
      const ts = this.standing.get(o.id);
      if (!o.alive || !ts || o === t) continue;
      if (ts.line && gone.line ? ts.line !== gone.line : ts.name !== gone.name) continue;
      // (Its aura effects only: the plant's other effects, a summon or a strike, are not played again.)
      this.resolve(o, { ...ts, effects: ts.effects.filter((e) => e.kind === 'aura') }, o, 0);
    }
  }

  /** Who a unit's blows and heals count for: a totem's go to its owner (one row per shaman in the meters, and the owner's threat). */
  private credit(u: Unit): Unit {
    return u.kind === 'totem' && u.owner ? this.units.get(u.owner) ?? u : u;
  }

  /* ---------- the clock ---------- */

  advance(toMs: number): void {
    const h = this.heap;
    while (!this.over) {
      const e = h.peek();
      if (!e || e.at > toMs) break;
      h.pop();
      this.now = e.at;
      this.handle(e);
    }
    if (!this.over) this.now = Math.max(this.now, toMs);
    this.settle();
  }

  run(maxMs: number = K.maxMs): 'win' | 'wipe' | 'fled' | 'timeout' {
    const h = this.heap;
    while (!this.over) {
      const e = h.peek();
      if (!e || e.at > maxMs) break;
      h.pop();
      this.now = e.at;
      this.handle(e);
    }
    this.settle();
    return this.over ?? 'timeout';
  }

  /** Fills the meters' active time. */
  private settle(): void {
    for (const u of this.units.values()) if (u.alive) u.meter.activeMs = this.now;
    // (The foes give up a chase: none is left running, feared or not.)
    if (this.over === 'fled') for (const f of this.foes) if ((f.fleeUntil ?? 0) > this.now) f.fleeUntil = this.now;
  }

  private sched(at: number, kind: EvKind, unit: Unit, extra?: { aura?: Aura; n?: number; spell?: SpellDef; drop?: TotemDrop; late?: boolean }): void {
    const e: Ev = { at, seq: this.evSeq++, kind, unit };
    if (extra) { e.aura = extra.aura; e.n = extra.n; e.spell = extra.spell; e.drop = extra.drop; e.late = extra.late; }
    this.heap.push(e);
  }

  /** Looks again at a unit's rotation at that time (once per distinct earliest time). */
  private wake(u: Unit, at: number): void {
    if (u.wakeAt > this.now && u.wakeAt <= at) return;
    u.wakeAt = at;
    this.sched(at, 'wake', u);
  }

  private rec(kind: RecordKind, by: string, to: string, spell: number, school: School, amount?: number, over?: number, partial?: number): void {
    this.seq++;
    // A retreat's two records are kept with the log off too: the zone writes its chat lines from them.
    if (!this.logOn && kind !== 'retreat' && kind !== 'leave') return;
    const r: CombatRecord = { t: this.now, kind, by, to, spell, school };
    if (amount !== undefined) r.amount = amount;
    if (over !== undefined) r.over = over;
    if (partial !== undefined) r.partial = partial;
    if (this.log.length >= this.logMax) this.log.shift();
    this.log.push(r);
  }

  /* ---------- units ---------- */

  /** Puts a unit in the fight: its first swings, its regen, its AI timers. */
  private enter(u: Unit): void {
    this.units.set(u.id, u);
    u.enteredAt = this.now;
    refresh(u);
    u.hp = Math.min(u.hp, u.stats.hpMax);
    const st = u.stats;
    const first = this.rng.range(K.firstSwingMs[0], K.firstSwingMs[1]);
    u.swingAt = this.now + first;
    u.offSwingAt = u.swingAt + (st.offHand ? st.offHand.speedMs / 2 : 0);
    u.rangedAt = this.now + this.rng.range(K.firstSwingMs[0], K.firstSwingMs[1]);
    // A stealthed unit swings from its opener on (unstealth).
    if (!isHidden(u.form)) this.schedSwings(u);
    this.sched(this.now + K.regenMs, 'regen', u);
    // A boss kept away for the first part of the fight: immune and acting on nobody (a stun) until then; `stunEnd` brings it in (awayEnd).
    if (u.awayMs) {
      u.away = true;
      u.awayUntil = this.now + u.awayMs;
      u.stunnedUntil = Math.max(u.stunnedUntil, u.awayUntil);
      this.sched(u.awayUntil, 'stunEnd', u);
    }
    if (u.creature?.ranged) {
      // (A caster or a shooter starts standing back; range.ts updateMode decides when it walks in.)
      u.mode = 'ranged';
      u.modeSince = this.now;
      u.ranged = { oom: false, off: false, reachAt: null };
    }
    if (u.creature) {
      u.ai ??= setupAi(this.content, u, { rng: this.rng, pickKey: this.pickKey });
      this.schedAi(u);
    }
  }

  /** A creature's spell timers, drawn from now. */
  private schedAi(u: Unit): void {
    if (!u.creature) return;
    // (A creature with timed casts: its timers make an entry ready, they do not cast.)
    const kind = u.ai?.casts ? 'aiReady' : 'aiCast';
    for (const t of aiTimers(u, this.rng)) this.sched(this.now + t.in, kind, u, { n: t.idx });
  }

  /** A unit's white-blow chains, from its first swings (enter, and a rogue leaving stealth). */
  private schedSwings(u: Unit): void {
    const st = u.stats;
    // A hunter keeps both chains (his melee weapon and his bow) and strikes with the one his distance allows (range.ts).
    const both = shooter(u);
    if ((u.autoMelee || both) && st.mainHand) this.sched(u.swingAt, 'swing', u);
    if ((u.autoMelee || both) && st.offHand) this.sched(u.offSwingAt, 'offSwing', u);
    if (both) this.sched(u.rangedAt, 'rangedSwing', u);
    else if (!u.autoMelee && st.ranged && u.cls === 'Chasseur') this.sched(u.rangedAt, 'rangedSwing', u);
    else if (wanding(u)) this.sched(u.rangedAt, 'rangedSwing', u);
  }

  /**
   * A stealthed unit's first spell that is not a shapeshift ends the stealth (the opener of the rogue): the form goes, the
   * swings start as a pull's do, the foes look again for whom to hit (a stealthed unit was not a target), and in a PvP fight
   * the other side's players, who may have had nobody to act on, look again too.
   */
  private unstealth(u: Unit): void {
    this.shift(u, afterHiding(u.form));
    this.swingAgain(u);
    for (const f of this.foes) if (f.alive) retarget(f, this);
    for (const o of u.side === 'party' ? this.foes : this.party) if (o.alive && o.kind !== 'mob') this.wake(o, this.now);
  }

  /**
   * A unit takes a form (stats.ts applyForm, which lays the passives the core casts on every shift: a Moonkin's +360 % of its items' armor) and the
   * aura the form triggers (Moonkin Aura on the party) is laid, that of the form it leaves taken off.
   */
  private shift(u: Unit, form: Form, passives?: readonly SpellDef[]): void {
    const from = u.form;
    applyForm(u, form, passives);
    if (from !== form) this.formSpells(u, from, false);
    this.formSpells(u, form, true);
  }

  /** Lays (`on`) or takes off the spells of a form (spells.ts formSpellIds) that `u` holds on whoever has them: a laid one replaces its older copy. */
  private formSpells(u: Unit, form: Form, on: boolean): void {
    for (const id of formSpellIds(this.content, form)) {
      const spell = this.content.spells[id];
      if (!spell) continue;
      if (on) { if (u.alive) this.trigger(u, spell, u); continue; }
      for (const t of this.units.values()) {
        let off = false;
        for (let k = t.auras.length - 1; k >= 0; k--) {
          const a = t.auras[k];
          if (a.by === u.id && a.spell === spell) { this.unaura(t, a); off = true; }
        }
        if (off) { t.dirty = true; refresh(t); }
      }
    }
  }

  /** The melee chains a script's `meleeOff` has ended (onSwing drops them), by creature: `meleeOn` restarts only what ended, so a chain still queued never doubles. */
  private chainsEnded = new Map<Unit, Set<'main' | 'off'>>();

  /** A unit's white blows start now, as at a pull: a rogue out of stealth, a unit standing again. `delay`: after a walk (a pulled monster). */
  private swingAgain(u: Unit, delay = 0): void {
    const st = u.stats;
    u.swingAt = this.now + delay + this.rng.range(K.firstSwingMs[0], K.firstSwingMs[1]);
    u.offSwingAt = u.swingAt + (st.offHand ? st.offHand.speedMs / 2 : 0);
    u.rangedAt = this.now + delay + this.rng.range(K.firstSwingMs[0], K.firstSwingMs[1]);
    this.schedSwings(u);
  }

  /** A held puller's melee chains start, at the pull (`holdsMelee`; his wand was never taken out). Draws nothing for who was not held. */
  private meleeAgain(u: Unit): void {
    if (!this.holdsMelee(u)) return;
    const st = u.stats;
    u.swingAt = this.now + this.rng.range(K.firstSwingMs[0], K.firstSwingMs[1]);
    u.offSwingAt = u.swingAt + (st.offHand ? st.offHand.speedMs / 2 : 0);
    if (st.mainHand) this.sched(u.swingAt, 'swing', u);
    if (st.offHand) this.sched(u.offSwingAt, 'offSwing', u);
  }

  /** Whether a puller's melee waits for the pull. Not a hunter's: with no monster after him the dead zone idles it already (range.ts `closed`). */
  private holdsMelee(u: Unit): boolean {
    return u.autoMelee && !shooter(u);
  }

  addFoe(u: Unit): void {
    // (A patrol that walks in while the opener is in the air: the fight is on.)
    this.wakePack();
    u.side = 'foe';
    this.foes.push(u);
    this.enter(u);
    u.target = (isPlayerFoe(u) ? playerTarget(u, this) : defaultTarget(this))?.id ?? null;
    u.targetSince = this.now;
    this.modeCheck(u);
    if (u.kind !== 'mob') this.decide(u);
  }

  addParty(u: Unit): void {
    u.side = 'party';
    this.party.push(u);
    this.enter(u);
    this.underTotems(u);
    this.decide(u);
  }

  /** The standing totems' auras on a unit that was not there when they were planted, or lost them dying. */
  private underTotems(u: Unit): void {
    for (const [id, ts] of this.standing) {
      const t = this.units.get(id);
      if (t?.alive && t.side === u.side) ts.effects.forEach((e, i) => { if (e.kind === 'aura' && e.target === 'party') this.addAura(t, u, ts, i, e, 0); });
    }
  }

  castNow(unit: Unit, spell: SpellDef, target: Unit | null): void {
    this.startCast(unit, spell, target ?? unit);
  }

  /* ---------- events ---------- */

  private handle(e: Ev): void {
    this.events++;
    const u = e.unit;
    switch (e.kind) {
      case 'swing': this.onSwing(u, 'main'); break;
      case 'offSwing': this.onSwing(u, 'off'); break;
      case 'rangedSwing': this.onSwing(u, 'ranged'); break;
      case 'castEnd': this.onCastEnd(e); break;
      case 'auraTick': this.onAuraTick(e); break;
      case 'auraExpire': this.onAuraExpire(e); if (u.ranged) this.modeCheck(u); break;
      case 'regen': this.onRegen(u); break;
      case 'wake': if (u.wakeAt <= this.now) u.wakeAt = Infinity; this.decide(u); break;
      case 'aiCast': this.onAi(u, e.n ?? -1); break;
      case 'aiReady': this.onReady(u, e.n ?? -1); break;
      case 'aiAct': if (u.ai && (u.ai.askAt ?? Infinity) <= this.now) u.ai.askAt = Infinity; this.aiAct(u); break;
      case 'stunEnd': if (u.away && this.now >= (u.awayUntil ?? 0)) this.awayEnd(u); this.decide(u); if (u.ai?.casts) this.aiAct(u); break;
      case 'totemEnd': this.onTotemEnd(u, e.spell as SpellDef); break;
      case 'totemDrop': if (!this.over && e.drop) this.drop(u, e.drop); break;
      case 'stoneRise': this.onStoneRise(u, e.aura as Aura); break;
      case 'spiritEnd': this.onSpiritEnd(u, e.n ?? 0, e.aura); break;
      case 'mode': this.modeCheck(u); break;
      case 'fleeOut': this.onFleeOut(u); break;
      case 'fleeEnd': this.onFleeEnd(u); break;
      case 'encounter': if (!this.over) this.encounter?.script.onTimer?.(this, e.n ?? 0, u); break;
      case 'pull': if (!this.over) this.wakePack(); break;
      // (A unit that fell on the way, and stood up again, has lost its run.)
      case 'leave': if (!this.over && u.alive && u.runUntil === this.now) this.leave(u); break;
      case 'breakOff': this.breakOff(u); break;
    }
  }

  /** The away boss comes into the fight: it can be hit, it picks its victim, and everyone looks at their bar again (the party waited for it). */
  private awayEnd(u: Unit): void {
    u.away = false;
    retarget(u, this);
    for (const p of this.party) if (p.alive && !p.idle && p.kind !== 'mob') this.wake(p, this.now);
  }

  private onRegen(u: Unit): void {
    if (!u.alive) return;
    refresh(u);
    manaTick(u, this.now);
    // The mana potion's unit, dry, may not be able to cast again: its pool is looked at on the regeneration tick too.
    if (this.manaPotion && u.id === this.manaPotion.unit) this.drinkMana(u);
    if (this.memberMana) this.drinkMember(u);
    energyTick(u);
    focusTick(u);
    for (const s of u.scripts ?? []) s.script.onRegen?.(this, u, s.v, s.v2);
    this.sched(this.now + K.regenMs, 'regen', u);
    if (u.totemDrops) this.reserveTotems(u);
    if (u.ranged) this.modeCheck(u);
    this.decide(u);
  }

  /**
   * Reads a ranged creature's mode again (range.ts updateMode) and, when it has started to walk to a victim, wakes it at the moment it
   * gets there (a 'mode' event, once per start: `reachAt` is set when the walk begins and cleared when it ends).
   */
  private modeCheck(u: Unit): void {
    const r = u.ranged;
    if (!r || !u.alive || this.over) return;
    const before = r.reachAt;
    updateMode(this, u);
    if (r.reachAt !== null && r.reachAt !== before && r.reachAt > this.now) this.sched(r.reachAt, 'mode', u);
  }

  /**
   * A lock or a silence on `u` ends at `at`: the unit looks again then. A ranged creature reads its mode (its main spell may no longer be
   * prevented: one 'mode' event per time), a creature with timed casts is asked to act, a person decides.
   */
  private lockWake(u: Unit, at: number): void {
    if (u.ranged) {
      const key = `${u.id}|${at}`;
      if (!this.lockAt.has(key)) { this.lockAt.add(key); this.sched(at, 'mode', u); }
    }
    if (u.ai?.casts) this.askAt(u, at);
    if (u.kind !== 'mob' && u.kind !== 'totem') this.wake(u, at);
  }

  /**
   * A creature's life crossed a threshold (after any damage): under `ranged.meleeBelow` % a caster stays in melee for good (the core's
   * SET_RANGED_MODE 0 on a life event); under `flee` % it runs, once per fight (the core's FLEE_FOR_ASSIST event is not repeatable).
   */
  private lowLife(u: Unit): void {
    const c = u.creature;
    if (!c || !u.alive || this.over) return;
    const pct = (u.hp / u.stats.hpMax) * 100;
    if (u.ranged && !u.ranged.off && c.ranged?.meleeBelow !== undefined && pct <= c.ranged.meleeBelow) { u.ranged.off = true; this.modeCheck(u); }
    // (Not while a run is on, a fear's included: the run keeps its own end, and the next hit crosses the threshold again.)
    if (c.flee !== undefined && !u.fled && pct <= c.flee && (u.fleeUntil ?? 0) <= this.now) this.startFlee(u);
  }

  /**
   * The core's DoFlee (SetInPanic, CreatureFamilyFleeDelay): the creature stops its cast and runs for `fleeMs`, no add called; its
   * swings and casts stop like a stun's. It keeps its threat and keeps taking hits (the party chases it); no random number.
   */
  private startFlee(u: Unit, until?: number): void {
    // A fear on a monster is a flee for the aura's length: the same window and roll, no `fled` (the life threshold's flee is its own, once per fight).
    const feared = until !== undefined;
    const running = (u.fleeUntil ?? 0) > this.now;
    if (!feared) u.fled = true;
    const end = feared ? until : this.now + K.creature.fleeMs;
    u.fleeUntil = running ? Math.max(u.fleeUntil as number, end) : end;
    if (running) {
      // (Already running: a later fear only lengthens the run; the old end event finds `fleeUntil` later and is dropped.)
      if (u.escaped) u.awayUntil = u.fleeUntil;
      // (A run that was shorter than the window had no fleeOut; one lengthened past it gets its own now. A duplicate is dropped by onFleeOut.)
      else if (u.fleeFrom !== undefined && u.fleeFrom + K.creature.escapeMs >= this.now && u.fleeFrom + K.creature.escapeMs < u.fleeUntil) this.sched(u.fleeFrom + K.creature.escapeMs, 'fleeOut', u);
      this.sched(u.fleeUntil, 'fleeEnd', u);
      return;
    }
    u.fleeFrom = this.now;
    if (u.escaped) u.escaped = false;
    u.reinforce = undefined;
    this.cancelCast(u);
    u.queuedSwing = null;
    this.rec('flee', u.id, u.id, 0, 'physical');
    if (!feared || this.now + K.creature.escapeMs < u.fleeUntil) this.sched(this.now + K.creature.escapeMs, 'fleeOut', u);
    this.sched(u.fleeUntil, 'fleeEnd', u);
  }

  /** A fear that sent a monster running came off early (dispel, damage, an immunity, Tremor Totem): the run ends now, the monster comes back. */
  private endFlee(u: Unit): void {
    if ((u.fleeUntil ?? 0) <= this.now || u.fleeFrom === undefined) return;
    u.fleeUntil = this.now;
    this.onFleeEnd(u);
  }

  /**
   * The party's window to kill a fleer ran out (`escapeMs`): it is off screen, away and unhittable until its run ends, and the
   * reinforcement roll is made on the fleer's own branch stream (a rare comes back alone). A monster killed inside the window never gets here.
   */
  private onFleeOut(u: Unit): void {
    if (!u.alive || this.over || u.fleeFrom === undefined || (u.fleeUntil ?? 0) <= this.now || u.escaped || this.now !== u.fleeFrom + K.creature.escapeMs) return;
    u.away = true;
    u.awayUntil = u.fleeUntil;
    u.escaped = true;
    if (u.rank === 'rare' || u.rank === 'rareElite') { u.reinforce = 0; return; }
    const w = K.creature.reinforce;
    u.reinforce = this.fleeRng.weighted([0, 1, 2], (n) => w[n]);
  }

  /** The flee is over: it reads its mode, picks up its casts (the swing chains wake by themselves, blocked()) and its victim. */
  private onFleeEnd(u: Unit): void {
    if (!u.alive || this.over || u.fleeFrom === undefined || (u.fleeUntil ?? 0) > this.now) return;
    u.fleeFrom = undefined;
    if (u.escaped && u.away) this.awayEnd(u);
    if (u.escaped && (u.reinforce ?? 0) > 0) {
      this.rec('reinforce', u.id, u.id, 0, 'physical', u.reinforce as number);
      this.onReinforce?.(u, u.reinforce as number);
    }
    if (u.ranged) this.modeCheck(u);
    retarget(u, this);
    if (u.ai?.casts) this.aiAct(u);
  }

  /**
   * When a party unit in melee may strike `t` if it has just started to flee: a fleeing foe is chased, so a party melee unit (not at
   * range, a pet included) turns on it for its reaction (reactMs, by its mastery) after the flee starts. Returns now when nothing
   * holds it: ranged hits and spells go on, as do a foe's blows and a foe that is not running.
   */
  private chaseAt(u: Unit, t: Unit): number {
    if (u.side !== 'party' || t.fleeUntil === undefined || t.fleeUntil <= this.now || atRange(this, u)) return this.now;
    return (t.fleeFrom ?? t.fleeUntil - K.creature.fleeMs) + reactMs(u);
  }

  /** A unit started a timed cast: the foes that hold an interrupt wake when it has run for their reaction time (rotation.ts pickTarget). */
  private noteCast(u: Unit): void {
    const c = u.casting;
    if (!c) return;
    for (const o of this.enemiesOf(u)) {
      if (!o.alive || o.kind === 'mob' || o.kind === 'totem' || !o.rotation.some((r) => r.cond === 'interrupt')) continue;
      const at = c.start + reactMs(o);
      if (at < c.until) this.wake(o, at);
    }
  }

  /** Whether a unit can act: alive, not idle, over its stun. Returns false (and reschedules the chain) otherwise. */
  private blocked(u: Unit, kind: EvKind): boolean {
    if (!u.alive || u.idle) return true;
    if (u.rests) { this.sched(this.now + REST_LOOK_MS, kind, u); return true; }
    if (u.stunnedUntil > this.now) { this.sched(u.stunnedUntil, kind, u); return true; }
    // (A fleeing creature is out of the fight like a stunned one: its chains pick up where the flee ends.)
    if ((u.fleeUntil ?? 0) > this.now) { this.sched(u.fleeUntil as number, kind, u); return true; }
    if (u.casting) { this.sched(Math.max(u.casting.until, this.now), kind, u); return true; }
    return false;
  }

  private onSwing(u: Unit, hand: 'main' | 'off' | 'ranged'): void {
    const kind: EvKind = hand === 'main' ? 'swing' : hand === 'off' ? 'offSwing' : 'rangedSwing';
    // (A creature a script keeps out of melee, `meleeOff`: its white-blow chain ends.)
    if (u.kind === 'mob' && !u.autoMelee && hand !== 'ranged') {
      let ended = this.chainsEnded.get(u);
      if (!ended) this.chainsEnded.set(u, ended = new Set());
      ended.add(hand);
      return;
    }
    if (this.awaitsPull(u) || this.blocked(u, kind)) return;
    refresh(u);
    // A disarmed creature's white blows wait for the end of the disarm (Riposte). A disarmed player goes on swinging: the main hand with
    // their fists, the off hand and the ranged weapon as they are (auras.ts recompute; CMaNGOS Unit::CanUseEquippedWeapon, Unit.h 1200).
    if (u.kind !== 'hero' && u.kind !== 'mate') {
      let disarm = 0;
      for (const a of u.auras) if (a.kind === 'disarm' && a.until > disarm) disarm = a.until;
      if (disarm > this.now && Number.isFinite(disarm)) { this.sched(disarm, kind, u); return; }
    }
    // A pacified unit makes no melee blow (Unit.cpp AttackerStateUpdate); its chain looks again when the pacify ends (or each second under one that never does).
    if (hand !== 'ranged') {
      const pac = pacifiedUntil(u);
      if (pac > this.now) { this.sched(Number.isFinite(pac) ? pac : this.now + 1000, kind, u); return; }
    }
    const st = u.stats;
    let target = this.swingTarget(u);
    // A rooted monster whose victim is out of reach turns on the party unit at it with the most threat (range.ts reachTarget); its victim stays.
    if (u.side === 'foe' && hand !== 'ranged' && target && meleeHeld(this, u)) target = reachTarget(this, u);
    // A party melee unit turns to chase a foe that has just started to flee: its white blow waits for its reaction (lock.ts reactMs).
    if (target && hand !== 'ranged') {
      const at = this.chaseAt(u, target);
      if (at > this.now) { this.sched(at, kind, u); return; }
    }
    // A damage dealer minding its threat holds its blows (threat.ts mindHold): the chain waits its poll, drawing nothing.
    if (target) {
      const at = mindHold(u, target, this);
      if (at > this.now) { this.sched(at, kind, u); return; }
    }
    const w = hand === 'main' ? st.mainHand : hand === 'off' ? st.offHand : st.ranged;
    if (!w) return;
    const haste = hand === 'ranged' ? st.rangedHaste : st.haste;
    const delay = Math.max(100, w.speedMs / Math.max(0.2, 1 + haste));
    if (u.ranged && hand !== 'ranged') {
      // A creature that stands back neither swings nor walks in before its time: a chain pushed by a switch to melee (range.ts) waits.
      const due = hand === 'main' ? u.swingAt : u.offSwingAt;
      if (u.mode !== 'ranged' && this.now < due) { this.sched(due, kind, u); return; }
      if (u.mode === 'ranged') {
        if (hand === 'main') u.swingAt = this.now + delay;
        else u.offSwingAt = this.now + delay;
        this.sched(this.now + delay, kind, u);
        // (It still reads threat and whom it stands before, as a creature that swings does after each blow.)
        retarget(u, this);
        this.modeCheck(u);
        return;
      }
    }
    if (!target || (shooter(u) && (hand === 'ranged') === closed(this, u)) || (hand === 'ranged' && this.wandHeld(u)) || (hand !== 'ranged' && !meleeReach(this, u, target))) {
      // (No victim, or a hunter's chain the dead zone idles: it waits its delay without striking.)
      if (hand === 'main') u.swingAt = this.now + delay;
      else if (hand === 'off') u.offSwingAt = this.now + delay;
      else u.rangedAt = this.now + delay;
      this.sched(this.now + delay, kind, u);
      return;
    }
    if (hand === 'main' && u.queuedSwing) {
      const s = u.queuedSwing;
      u.queuedSwing = null;
      this.resolve(u, s, target, 0);
    } else this.whiteSwing(u, target, hand);
    if (u.side === 'foe') retarget(u, this);
    if (u.ranged) this.modeCheck(u);
    if (hand === 'main') u.swingAt = this.now + delay;
    else if (hand === 'off') u.offSwingAt = this.now + delay;
    else u.rangedAt = this.now + delay;
    if (u.alive && !this.over) this.sched(this.now + delay, kind, u);
  }

  /**
   * Whether a wand caster holds its Shoot: a healer wands only while nobody of its side needs a heal (an ally under the life a heal is
   * cast at, rotation.ts: `tankHealBelow`); a damage dealer always shoots between its casts.
   */
  private wandHeld(u: Unit): boolean {
    if (!u.stats.ranged?.wand || u.role !== 'heal') return false;
    for (const o of u.side === 'party' ? this.party : this.foes) if (o.alive && o.stats.hpMax > 0 && o.hp < o.stats.hpMax * K.conditions.tankHealBelow) return true;
    return false;
  }

  /** The unit a swing hits: the party hits the focus, a creature its threat victim. */
  private swingTarget(u: Unit): Unit | null {
    if (u.side === 'party') return foeOf(u, this);
    // (An enemy player looks again each swing: a healer who stands up, a new top damage dealer.)
    if (isPlayerFoe(u)) retarget(u, this);
    const t = u.target ? this.units.get(u.target) : undefined;
    if (t && t.alive) return t;
    retarget(u, this);
    const t2 = u.target ? this.units.get(u.target) : undefined;
    return t2 && t2.alive ? t2 : null;
  }

  /* ---------- the rotation ---------- */

  /**
   * A damage seat's off-tank (Unit.offTank): a monster loose on someone who is no tank, that no tank holds, makes them take the tank bar and
   * its stance or form, one reaction (reactMs) later, and hold that monster (the bar's taunt does the rest); while it stands they hold it, a
   * next loose one when it falls, and with none loose they are damage dealers again, as they were.
   */
  private offTankStep(u: Unit): void {
    const k = u.offTank!;
    const loose = looseFoe(this);
    if (!k.was) {
      if (!loose) return;
      const at = loose.targetSince + reactMs(u);
      if (at > this.now) { this.wake(u, at); return; }
      k.was = { rotation: u.rotation, form: u.form, posture: u.posture, role: u.role };
      u.rotation = k.rotation;
      u.role = 'tank';
      u.posture = k.posture;
      u.holds = loose.id;
      this.shift(u, k.form, k.passives);
      return;
    }
    const held = u.holds ? this.units.get(u.holds) : undefined;
    if (held?.alive && !held.away) return;
    // (A monster on them, one that turned on them as they struck it, is theirs while it stands: given back, it would be loose on a damage dealer.)
    const onMe = loose ?? this.foes.find((x) => x.alive && !x.away && x.target === u.id && !isPlayerFoe(x));
    if (onMe) { u.holds = onMe.id; return; }
    const was = k.was;
    k.was = null;
    u.rotation = was.rotation;
    u.role = was.role;
    u.posture = was.posture;
    u.holds = undefined;
    this.shift(u, was.form);
  }

  private decide(u: Unit, depth = 0): void {
    if (!this.acts(u) || u.idle || this.over || this.awaitsPull(u)) return;
    if (u.kind === 'mob' || u.kind === 'totem' || (u.kind === 'pet' && !u.rotation.length)) return;
    if (u.rests) { this.wake(u, this.now + REST_LOOK_MS); return; }
    if (u.stunnedUntil > this.now) {
      // A fear or a knockout can be answered by an immunity to it (Berserker Rage: usable while feared; the immunity takes the aura off, `purge`).
      if (u.kind !== 'pet' && this.breakFree(u)) return;
      // (A racial that frees from it is cast once its caster has noticed the aura: reactMs, by their mastery.)
      this.wake(u, Math.min(u.stunnedUntil, breakFreeAt(u, this)));
      return;
    }
    if (u.casting) return;
    refresh(u);
    if (u.offTank) this.offTankStep(u);
    if (isPlayerFoe(u)) retarget(u, this);
    let next = Infinity;
    // (A stealth bar with nothing to cast falls through to the rest: a rogue never stays hidden for good.)
    const hidden = isHidden(u.form) ? u.stealthRotation : null;
    // (A raid encounter's own preferred cast comes before the bar: Viscidus's frost spells, until he is frozen.)
    const pref = this.encounter?.script.preferCast?.(this, u);
    const bar = hidden ? [...hidden, ...u.rotation] : u.spirit ? u.rotation.filter((r) => healsAlly(r.spell)) : u.rotation;
    for (const r of pref ? [{ line: pref.line, spell: pref, cond: 'always' as const }, ...bar] : bar) {
      const s = r.spell;
      if (!canCast(u, s, this)) {
        const t = readyAt(u, s, this.now);
        if (t > this.now && t < next) next = t;
        // A blow from behind is worth its energy: while it could land, nothing cheaper below it spends what it waits for (a cat's Shred over Claw).
        if (r.cond === 'behind' && formAllows(u, s) && pickTarget(u, r, this)) break;
        continue;
      }
      const t = pickTarget(u, r, this);
      if (!t) continue;
      // (A melee ability on a foe that has just started to flee waits for the chase.)
      if (s.dmgClass === 'melee') {
        const at = this.chaseAt(u, t);
        if (at > this.now) { if (at < next) next = at; continue; }
      }
      // (A damage dealer minding its threat holds its damaging spells; buffs, heals, taunts and kicks go on.)
      if (dealsDamage(s) && t.side === 'foe') {
        const at = mindHold(u, t, this);
        if (at > this.now) { if (at < next) next = at; continue; }
      }
      // (A heal is cast at the lowest rank that covers what is missing, rotation.ts `healRank`.)
      this.startCast(u, r.cond === 'heal' && r.ranks ? healRank(u, r, t, this) : s, t, depth);
      return;
    }
    // A tank with nothing better to press keeps the foe on it with its debuff of flat threat, up or not (Classic's Sunder Armor spam).
    for (const r of u.spirit ? [] : u.rotation) {
      if (!threatFiller(u, r.spell) || !canCast(u, r.spell, this)) continue;
      const t = foeOf(u, this);
      if (!t || t.away) continue;
      this.startCast(u, r.spell, t, depth);
      return;
    }
    // A hunter a monster is coming for switches to melee on time (range.ts).
    if (shooter(u)) { const c = closesAt(this, u); if (c > this.now && c < next) next = c; }
    // A cast of a foe worth answering once it has run for this unit's reaction time: wake for the kick.
    if (u.rotation.some((r) => r.cond === 'interrupt')) { const k = interruptAt(u, this); if (k < next) next = k; }
    // A root or a slow, a poison: a racial that frees from it comes once it is noticed.
    if (u.rotation.some((r) => r.cond === 'breakFree')) { const k = breakFreeAt(u, this); if (k < next) next = k; }
    if (next < Infinity) this.wake(u, next);
    // A hidden enemy player with nobody in sight steps out: the whole party hidden too, neither side would ever open.
    if (isHidden(u.form) && isPlayerFoe(u) && !u.target) this.unstealth(u);
  }

  /** A held unit casts its spell that breaks a fear or a knockout (rotation.ts `breakFree`), if it has one that is ready; true when it did. */
  private breakFree(u: Unit): boolean {
    for (const r of u.rotation) {
      if (r.cond !== 'breakFree' || !canCast(u, r.spell, this)) continue;
      if (pickTarget(u, r, this) !== u) continue;
      this.startCast(u, r.spell, u);
      return true;
    }
    return false;
  }

  /** Pays, starts the global cooldown and cooldowns, then casts (instant), channels, queues on the next swing or begins a timed cast. */
  private startCast(u: Unit, spell: SpellDef, target: Unit, depth = 0): void {
    const now = this.now;
    if (isHidden(u.form) && !spell.keepsStealth && !spell.effects.some((e) => e.kind === 'shapeshift')) this.unstealth(u);
    // A druid in a beast form shifts out for a Rebirth, and back when it is over: the rage is lost, the armor gone for the cast.
    const back = isRez(spell) && DRUID_FORMS.has(u.form) ? u.form : undefined;
    if (back) this.shift(u, 'none');
    spend(u, spell, now);
    // A raid encounter's script reads what the party casts (Loatheb's Corrupted Mind).
    if (u.side === 'party') this.encounter?.script.onCast?.(this, u, spell);
    // The hero's mana potion looks at their pool after their own cast pays.
    if (this.manaPotion && u.id === this.manaPotion.unit) this.drinkMana(u);
    if (this.memberMana) this.drinkMember(u);
    // Overpower and Revenge spend their window (Classic: the proc is consumed by the cast, whatever the blow does).
    if (spell.reactive && u.reactive) delete u.reactive[spell.reactive];
    if (spell.comboReq) u.lastFinisher = spell.line;
    if (spell.gcdMs > 0) u.gcdUntil = now + spell.gcdMs;
    if (spell.cooldownMs > 0) u.cds.set(spell.id, now + ownCooldownMs(u, spell));
    if (spell.category) {
      const cat = categoryCooldownMs(u, spell);
      if (cat > 0) u.catCds.set(spell.category, now + cat);
    }
    if (spell.onNextSwing) {
      u.queuedSwing = spell;
      this.rec('cast', u.id, target.id, spell.id, spell.school);
      if (depth < 8) this.decide(u, depth + 1);
      return;
    }
    // An active racial's cast is told once (a chat line: combat-log.ts `pullRecords`).
    if (spell.racial) this.racialCasts.push({ unit: u.id, spell: spell.id });
    const ct = castTime(u, spell);
    if (ct > 0) {
      u.casting = { spell, target: target.id, until: now + ct, start: now, full: ct, ...(back ? { back } : {}) };
      this.rec('cast', u.id, target.id, spell.id, spell.school);
      this.sched(now + ct, 'castEnd', u, { n: now + ct, spell });
      this.noteCast(u);
      return;
    }
    this.rec('cast', u.id, target.id, spell.id, spell.school);
    if (spell.channelMs && spell.channelMs > 0) {
      u.casting = { spell, target: target.id, until: now + spell.channelMs, start: now, full: spell.channelMs, channel: true };
      this.sched(now + spell.channelMs, 'castEnd', u, { n: now + spell.channelMs, spell });
    }
    this.resolve(u, spell, target, 0);
    if (this.acts(u) && !this.over && depth < 8) this.decide(u, depth + 1);
    else if (this.acts(u) && !this.over) this.wake(u, now + 1);
  }

  private onCastEnd(e: Ev): void {
    const u = e.unit;
    const c = u.casting;
    if (!c || c.spell !== e.spell || c.until !== e.n) return;
    u.casting = null;
    // A channel the hits cut short ends before its auras do: they come off now.
    if (c.channel && c.until < c.start + c.full) this.dropChannel(u, c);
    if (!this.acts(u)) return;
    if (!c.channel) {
      let target = this.units.get(c.target) ?? null;
      // (A cast whose target died is aimed again: the party at its focus, an enemy player at its own pick; a monster keeps the old rule.)
      if (target && !target.alive && c.spell.effects.some(enemyKinds)) target = u.kind === 'mob' ? focusFoe(this) : this.pickEnemy(u, null);
      // (A Polymorph whose target became the party's focus, or the last foe, on the way is lost: no one is sheeped for want of another to fight.)
      if (target && crowdSpell(c.spell) && (u.side === 'party' || isPlayerFoe(u))) {
        const mine = u.side === 'party' ? this.foes : this.party;
        if (target === (u.side === 'party' ? focusFoe(this) : u.target ? this.units.get(u.target) : null) || !mine.some((f) => f.alive && f !== target)) target = null;
      }
      if (target && (target.alive || isRez(c.spell) || c.spell.effects.every((x) => x.kind === 'summon'))) this.resolve(u, c.spell, target, 0);
    }
    if (c.back) this.shift(u, c.back);
    this.decide(u);
    if (u.ai?.casts) this.aiAct(u);
  }

  /** A unit loses its cast (interrupted, stunned, killed): a channel ends and takes its auras off. */
  private cancelCast(u: Unit): void {
    const c = u.casting;
    if (!c) return;
    u.casting = null;
    // A battle rez lost on the way: the druid's form comes back, and nothing was spent but the mana (the cooldown starts when it lands).
    if (c.back) this.shift(u, c.back);
    if ((isRez(c.spell) || isStone(c.spell)) && c.spell.category) u.catCds.delete(c.spell.category);
    if (c.channel) this.dropChannel(u, c);
  }

  /**
   * A channel's auras come off every unit that still holds one. On a channel the hits cut short, a tick due at its new end is played
   * first; a whole channel plays none here (an unshortened one cancelled on its last instant loses that tick, as before pushback).
   */
  private dropChannel(u: Unit, c: NonNullable<Unit['casting']>): void {
    const lastTick = this.now === c.until && c.until < c.start + c.full;
    for (const t of this.units.values()) {
      for (let i = t.auras.length - 1; i >= 0; i--) {
        const a = t.auras[i];
        if (!a || a.by !== u.id || a.spell !== c.spell) continue;
        if (lastTick && a.nextTick === this.now) this.onAuraTick({ at: this.now, seq: 0, kind: 'auraTick', unit: t, aura: a });
        if (t.auras.includes(a)) this.unaura(t, a);
      }
    }
  }

  /**
   * A hit taken while casting (pushback.ts): unless resisted, the cast ends later, never further off than its full time; a channel ends sooner.
   * A pushback the cap swallows still counts in the cast's series, as in the core.
   */
  private pushback(u: Unit): void {
    const c = u.casting;
    if (!c) return;
    if (resisted(pushbackResist(u, c.spell), this.pushbackRng)) return;
    const ms = pushbackMs(c.pushbacks ?? 0);
    c.pushbacks = (c.pushbacks ?? 0) + 1;
    const until = c.channel ? Math.max(this.now, c.until - ms) : Math.min(c.until + ms, this.now + c.full);
    if (c.channel ? until >= c.until : until <= c.until) return;
    c.until = until;
    // The `castEnd` already queued no longer matches `until` and is dropped (onCastEnd).
    this.sched(until, 'castEnd', u, { n: until, spell: c.spell });
  }

  /* ---------- creature spells ---------- */

  /** An entry's timer fires: the spell is ready, and the creature is asked to act. It is not cast here. */
  private onReady(u: Unit, idx: number): void {
    const e = u.ai?.casts?.[idx];
    if (!e || !u.alive || this.over) return;
    // A cast with a `chance` rolls at the list's tick (the core's 1.2 s), on the fight's own stream: its ranged or its melee share.
    if (e.cast.chance && !e.ready) {
      const pct = e.cast.chance[u.mode === 'ranged' ? 0 : 1];
      if (!this.rng.chance(pct / 100)) { this.sched(this.now + K.creature.listTickMs, 'aiReady', u, { n: idx }); return; }
    }
    e.ready = true;
    this.aiAct(u);
  }

  /** Asks a creature with timed casts to act at that time (once per distinct earliest time, like `wake`). */
  private askAt(u: Unit, at: number): void {
    const ai = u.ai;
    if (!ai) return;
    const t = Math.max(at, this.now);
    const pending = ai.askAt ?? Infinity;
    if (pending > this.now && pending <= t) return;
    ai.askAt = t;
    this.sched(t, 'aiAct', u);
  }

  /**
   * A creature with timed casts is asked to act (a timer fired, a stun or a cast ended, a request of its own): if it is alive, not
   * away, not stunned and not casting, and `creature.gcdMs` has passed since its last cast, it casts one of its ready entries that are
   * castable now (ai.ts castsChoose). Whatever stops it asks again for the moment that frees it: the stun's or the cast's end, the gcd's;
   * ready entries not castable (an hp window not reached) are asked again every gcdMs. A cast starts the entry's next timer
   * (now + repeat) unless it is `once`; the other ready entries stay ready.
   */
  private aiAct(u: Unit): void {
    const ai = u.ai;
    const casts = ai?.casts;
    if (!ai || !casts || !u.alive || u.idle || this.over) return;
    if (!casts.some((e) => e.ready)) return;
    if (u.stunnedUntil > this.now) { this.askAt(u, u.stunnedUntil); return; }
    if ((u.fleeUntil ?? 0) > this.now) { this.askAt(u, u.fleeUntil as number); return; }
    if (u.casting) { this.askAt(u, u.casting.until); return; }
    const free = (ai.lastCast ?? -Infinity) + K.creature.gcdMs;
    if (free > this.now) { this.askAt(u, free); return; }
    let pick = castsChoose(u, this);
    // A main spell it cannot pay in ranged mode (the core's CAST_FAIL_POWER) sends it to melee: it chooses again as what it is now.
    if (u.ranged?.oom && u.mode === 'ranged') { this.modeCheck(u); if (u.mode !== 'ranged') pick = castsChoose(u, this); }
    if (pick === null) return;
    if (pick === 'wait') { this.askAt(u, this.now + K.creature.gcdMs); return; }
    const { entry, target } = pick;
    const idx = casts.indexOf(entry);
    entry.ready = false;
    if (entry.cast.once) entry.spent = true;
    else this.sched(this.now + aiRepeat(u, idx, this.rng), 'aiReady', u, { n: idx });
    // An event with a chance per firing (EventAI event_chance) rolls it as it fires, its conditions holding: a failed roll costs the timer, not the cast's gcd (CreatureEventAI::ProcessEvent).
    if (entry.cast.fire !== undefined && !this.rng.chance(entry.cast.fire / 100)) { this.aiAct(u); return; }
    ai.lastCast = this.now;
    this.castList(u, entry.spell, target, entry.cast.free === true);
    if (u.ranged && u.alive && !this.over) { retarget(u, this); this.modeCheck(u); }
    if (u.alive && !this.over && casts.some((e) => e.ready)) this.askAt(u, this.now + K.creature.gcdMs);
  }

  /** A creature's list cast: a cast time makes it a cast in progress, a channel holds the creature while it runs, else it lands at once. */
  private castList(u: Unit, spell: SpellDef, target: Unit, free = false): void {
    // (The creature pays its cost, mana, now; a `free` cast, triggered or forced in the core, costs nothing and is instant.)
    if (!free) spend(u, spell, this.now);
    const ct = free ? 0 : castTime(u, spell);
    this.rec('cast', u.id, target.id, spell.id, spell.school);
    if (ct > 0) {
      u.casting = { spell, target: target.id, until: this.now + ct, start: this.now, full: ct };
      this.sched(this.now + ct, 'castEnd', u, { n: this.now + ct, spell });
      this.noteCast(u);
      return;
    }
    if (spell.channelMs && spell.channelMs > 0) {
      u.casting = { spell, target: target.id, until: this.now + spell.channelMs, start: this.now, full: spell.channelMs, channel: true };
      this.sched(this.now + spell.channelMs, 'castEnd', u, { n: this.now + spell.channelMs, spell });
      this.noteCast(u);
    }
    this.resolve(u, spell, target, 0);
    if (u.alive && !this.over && this.encounter?.bosses.includes(u)) this.encounter.script.onFoeCast?.(this, u, spell);
  }

  private onAi(u: Unit, idx: number): void {
    if (!u.alive || u.idle || this.over) return;
    const next = this.now + Math.max(200, aiRepeat(u, idx, this.rng));
    this.sched(next, 'aiCast', u, { n: idx });
    if (u.kind === 'totem') {
      // Searing's Attack is thrown instantly at each pulse: the cast time IS the interval (a `casting` state would skip every other pulse).
      const attack = u.ai?.list?.[idx]?.spell;
      const foe = u.side === 'party' ? focusFoe(this) : this.pickEnemy(u, null);
      if (attack && foe) {
        this.rec('cast', u.id, foe.id, attack.id, attack.school);
        this.resolve(u, attack, foe, 0);
      }
      return;
    }
    if (u.stunnedUntil > this.now || (u.fleeUntil ?? 0) > this.now || u.casting) return;
    const pick = aiChoose(u, this, idx);
    if (!pick) return;
    const { spell, target } = pick;
    spend(u, spell, this.now);
    const ct = castTime(u, spell);
    this.rec('cast', u.id, target.id, spell.id, spell.school);
    if (ct > 0) {
      u.casting = { spell, target: target.id, until: this.now + ct, start: this.now, full: ct };
      this.sched(this.now + ct, 'castEnd', u, { n: this.now + ct, spell });
    } else this.resolve(u, spell, target, 0);
  }

  /* ---------- blows ---------- */

  /**
   * A blow's outcome, for the reactive spells (types.ts `Unit.reactive`): a dodge opens Overpower for the attacker (on that foe), a dodge, a
   * parry or a block opens Revenge for the defender, each for `reactiveMs`. The person has noticed it `reactMs` later, their mastery's, and
   * wakes then if their bar holds the spell. No random number.
   */
  private noteOutcome(by: Unit, to: Unit, out: MeleeOutcome): void {
    if (out !== 'dodge' && out !== 'parry' && out !== 'block') return;
    const until = this.now + K.conditions.reactiveMs;
    if (out === 'dodge' && by.kind !== 'mob' && by.kind !== 'totem' && by.rotation.some((r) => r.cond === 'reactive')) {
      const from = this.now + reactMs(by);
      (by.reactive ??= {}).dodged = { on: to.id, from, until };
      this.wake(by, from);
    }
    // (A rogue's dodge opens nothing: CMaNGOS's « skip Rogue Riposte », its parry does.)
    if (to.kind !== 'mob' && to.kind !== 'totem' && !(out === 'dodge' && to.cls === 'Voleur') && to.rotation.some((r) => r.cond === 'reactive')) {
      const from = this.now + reactMs(to);
      (to.reactive ??= {}).defended = { from, until };
      this.wake(to, from);
    }
    // A block spends the blocker's charged block (Shield Block's one charge, Improved Shield Block's second).
    if (out === 'block') this.spendBlockCharge(to);
    // The talents' procs of the one who avoided it (Riposte, Lightning Reflexes…).
    if (to.procs || to.scripts) this.fire(to, by, out);
  }

  /** A talent script's extra blow (Blade Flurry's copy): `amount` of physical damage on `to`, through its armor and absorbs, as the spell `spellId`'s. */
  extraBlow(by: Unit, to: Unit, amount: number, spellId: number): void {
    this.strike(by, to, amount, 'physical', spellId, 'hit', false, false);
  }

  private whiteSwing(u: Unit, target: Unit, hand: 'main' | 'off' | 'ranged', extra = false): void {
    const st = u.stats;
    const w = hand === 'main' ? st.mainHand : hand === 'off' ? st.offHand : st.ranged;
    if (!w) return;
    const ranged = hand === 'ranged';
    // (A foe immune to the blow's school takes nothing: said before the table is rolled.)
    if (hostile(u, target) && damageImmune(target, w.school ?? u.creature?.school ?? 'physical')) { this.rec('immune', u.id, target.id, 0, w.school ?? u.creature?.school ?? 'physical'); return; }
    const tb = meleeTable(u, target, { white: !ranged, ranged, offHand: hand === 'off' });
    const out = rollMelee(tb, this.rng.next());
    const school: School = w.school ?? u.creature?.school ?? 'physical';
    this.noteOutcome(u, target, out);
    if (out === 'miss' || out === 'dodge' || out === 'parry') { this.rec(out, u.id, target.id, 0, school); return; }
    let rap = 0;
    if (ranged) for (const a of target.auras) if (a.kind === 'rapTaken') rap += a.amount;
    let d = weaponDamage(u, w, this.rng, { ranged, offHand: hand === 'off', apBonus: ranged ? rap : this.enchantAp(u, extra) });
    if (u.scripts) d *= damageMult(u, target, undefined);
    if (out === 'glance') d *= tb.glanceDamage;
    else if (out === 'crush') d *= K.melee.crushMult;
    else if (out === 'crit') d *= whiteCritMult(u, ranged);
    else if (out === 'block') d = Math.max(0, d - target.stats.blockValue);
    const kind: RecordKind = out === 'hit' ? 'hit' : out;
    const dealtBlow = this.strike(u, target, d, school, 0, kind, true, out === 'crit', false, ranged);
    if (!ranged && u.auras.length) this.sweep(u, target, dealtBlow, 0, out === 'crit');
    const blow = this.lastTaken;
    // A seal or a weapon imbue acts on a landed main-hand blow.
    if (hand === 'main' && target.alive && !this.over) this.weaponProcs(u, target, w.speedMs, extra);
    // A poison acts on a landed blow of its hand.
    if (!ranged && target.alive && !this.over) this.poisonProc(u, target, hand);
    if (!ranged) this.meleeTaken(target, u);
    // The talents' procs: a landed blow (a crit counts as a hit too), and the victim's own (a blow taken).
    if (u.procs || target.procs || u.scripts || target.scripts) {
      const crit = out === 'crit';
      this.blow = blow;
      this.fire(u, target, ranged ? 'rangedHit' : 'meleeHit', undefined, crit, w.speedMs);
      this.fire(target, u, 'hitTaken', undefined, crit);
    }
  }

  /**
   * A landed blow of a hand that carries a poison (Unit.poisons): the poison's chance is rolled on its own stream, and a proc casts the
   * poison's spell on the target as any spell (its resist roll, its damage, its record and its threat).
   */
  private poisonProc(u: Unit, target: Unit, hand: 'main' | 'off'): void {
    const p = u.poisons?.[hand];
    if (!p || !u.alive || !target.alive) return;
    // The talents' chance to apply a poison (Improved Poisons: points of the proc spell's `procChance` op).
    const bonus = u.mods ? modsOf(u, p.proc).procChance : 0;
    if (!this.poisonRng.chance((p.chance + bonus) / 100)) return;
    this.resolve(u, p.proc, target, 1);
  }

  /**
   * The attack power an enchant adds to a melee blow: Rockbiter's to every blow, Windfury's (the imbue's and the totem's) to the
   * extra attacks alone (Classic: the extra attack carries the bonus, the swing that set it off does not).
   */
  private enchantAp(u: Unit, extra: boolean): number {
    const en = u.enchant;
    if (!en) return 0;
    return en.extraAttacks > 0 && !extra ? 0 : en.ap;
  }

  private weaponProcs(u: Unit, target: Unit, speedMs: number, extra: boolean): void {
    for (const a of u.auras) {
      if (a.kind !== 'procDamage' || !a.spell.seal) continue;
      const dmg = (a.amount * (speedMs / 1000) * K.sealK) / 100 * pctMult(u.stats.damageDone, a.school);
      const m = mitigate(dmg, a.school, u, target, this.rng);
      this.strike(u, target, m.amount, a.school, a.spell.id, 'hit', false, false, true);
      if (!target.alive) return;
    }
    // A Firestone held in the off hand: its attack on the blows of the main-hand weapon (Item.heldProc).
    if (u.held && target.alive) {
      this.weaponProc(u, target, u.held, speedMs);
      if (!target.alive) return;
    }
    const en = u.enchant;
    if (!en) return;
    if (en.extraAttacks > 0 && !extra && this.rng.chance(en.chance / 100)) {
      for (let i = 0; i < en.extraAttacks && target.alive; i++) this.whiteSwing(u, target, 'main', true);
    }
    if (en.damagePct > 0 && target.alive && this.rng.chance(en.chance / 100)) {
      const dmg = ((en.damagePct * (speedMs / 1000)) / 100) * K.sealK * pctMult(u.stats.damageDone, en.school);
      const m = mitigate(dmg, en.school, u, target, this.rng);
      this.strike(u, target, m.amount, en.school, en.spell, 'hit', false, false, true);
    }
    // An imbue that casts a spell of its own (Frostbrand Weapon: Frostbrand Attack).
    if (en.proc && target.alive) this.weaponProc(u, target, en.proc, speedMs);
  }

  /**
   * A landed main-hand blow may cast a spell of an imbue or a held stone on its target: `ppm` procs per minute of weapon speed (Unit::GetPPMProcChance, Unit.cpp:7748: speed in ms x ppm / 600
   * percent), `perSec` percent per second of the weapon speed (Unit::GetWeaponProcChance, Unit.cpp:7736: the main hand's 1.8, the enchant's rule when it has no ppm and no amount, Player.cpp:7459),
   * else `chance` percent. Rolled on the procs' stream (a unit with no such proc draws nothing); the spell is cast as a proc's is (no cost, no cooldown, no further proc).
   */
  private weaponProc(u: Unit, target: Unit, p: ImbueProc, speedMs: number): void {
    const pct = p.ppm ? ppmChance(p.ppm, speedMs) : p.perSec ? (p.perSec * speedMs) / 1000 : p.chance ?? 100;
    if (!this.procRng.chance(pct / 100)) return;
    this.cast(u, p.spell, target);
  }

  /** Vampiric Embrace: `by`'s own aura on `to` heals the living members of `by`'s party for its share of the `dealt` shadow damage. */
  private vampiricHeal(by: Unit, to: Unit, dealt: number): void {
    for (const a of to.auras) {
      if (a.kind !== 'vampiric' || a.by !== by.id || a.school !== 'shadow') continue;
      const amt = (dealt * a.amount) / 100;
      for (const u of alliesOf(by, this)) if (u.alive && u.kind !== 'pet' && u.kind !== 'totem' && sameGroup(this, by, u)) this.healUnit(by, u, amt, a.id, a.school);
    }
  }

  /**
   * A blow reaching its victim: the victim's damage-taken change and armor (physical), shields, life, the meters, rage and
   * threat; a fall when it dies. `amount` is the damage before the victim's armor unless `done` says it is mitigated.
   */
  private strike(by: Unit, to: Unit, amount: number, school: School, spellId: number, kind: RecordKind, white: boolean, crit: boolean, done = false, ranged = false): number {
    if (!to.alive) return 0;
    // An immunity of the victim to the blow's school: nothing is dealt, and the log says so (a spell that goes through immunity, `ignoresImmunity`, is dealt).
    if (hostile(by, to) && damageImmune(to, school) && !this.content.spells[spellId]?.ignoresImmunity) {
      this.lastBlow = 0;
      this.lastTaken = 0;
      this.rec('immune', by.id, to.id, spellId, school);
      return 0;
    }
    // (A flat reduction comes off first, then the percents and the armor: CMaNGOS's MeleeDamageBonusTaken. A ranged blow's own cut, Windwall's, comes off with it.)
    const flat = (to.stats.damageTakenFlat[school] ?? 0) + (ranged ? to.stats.rangedTakenFlat : 0);
    let a = done ? amount : Math.max(0, amount + flat) * pctMult(to.stats.damageTaken, school);
    if (kind !== 'periodic' && to.auras.length) this.spendTaken(to, school, !done && flat > 0);
    if (!done && school === 'physical') a *= 1 - armorReduction(to.stats.armor, by.level);
    else if (!done && school !== 'physical' && (by.kind === 'mob' || white)) {
      const m = mitigate(a, school, by, to, this.rng);
      a = m.amount;
    }
    // A damage bonus against a creature type (Beast Slaying): a blow of the unit on a creature whose type bit is in a mask.
    if (by.stats.damageVs && to.creature?.ctype) {
      const bit = 1 << (to.creature.ctype - 1);
      for (const v of by.stats.damageVs) if (v.mask & bit) a *= 1 + v.pct / 100;
    }
    a = Math.max(0, a);
    // The victim's scripts may hand a share of the blow to someone else (Soul Link): what is left is what it takes.
    if (to.scripts) for (const sc of to.scripts) if (sc.script.onTaken) a = Math.max(0, sc.script.onTaken(this, to, by, a, school, spellId, sc.v, sc.v2));
    const ab = absorb(to, a, school);
    if (ab.absorbed > 0) {
      to.meter.absorbed += ab.absorbed;
      this.rec('absorb', by.id, to.id, spellId, school, Math.round(ab.absorbed));
      for (const s of ab.spent) { this.unaura(to, s); this.rec('fade', to.id, to.id, s.id, s.school); }
    }
    const through = ab.through;
    this.lastBlow = through + ab.absorbed;
    const dealt = Math.min(through, to.hp);
    const total = Math.round(through);
    to.hp -= through;
    this.lastTaken = through;
    // A boss of a raid encounter tells its script (the Twins' shared life): its life is already down, it falls just below.
    if (through > 0 && this.encounter?.script.onDamaged && (this.encounter.bosses.includes(to) || this.encounter.script.watches?.(this, to))) this.encounter.script.onDamaged(this, to, by, through, school, spellId);
    // (A totem's damage is its owner's: their meter row and their threat.)
    const cr = this.credit(by);
    cr.meter.dealt += dealt;
    to.meter.taken += dealt;
    let ms = cr.meter.bySpell.get(spellId);
    if (!ms) { ms = { n: 0, amount: 0, crits: 0 }; cr.meter.bySpell.set(spellId, ms); }
    ms.n++;
    ms.amount += dealt;
    if (crit) ms.crits++;
    // A killing blow says what went past the victim's life (the client's overkill): the screen's bars step by the rest.
    const overkill = Math.round(through - dealt);
    this.rec(kind, by.id, to.id, spellId, school, total, overkill > 0 ? overkill : undefined);
    // Rage: the attacker on a white blow, the victim on any blow.
    const gross = through + ab.absorbed;
    if (white && by.power === 'rage') gain(by, 'rage', rageFromDamage(gross, by.level));
    if (to.power === 'rage' && to.alive) gain(to, 'rage', rageTaken(gross, to.level));
    // Threat on the foe.
    if (to.side === 'foe' && by.side === 'party') {
      if (isPlayerFoe(to)) noteDamage(to, cr, dealt);
      const sp = spellId ? this.content.spells[spellId] : undefined;
      addThreat(to, cr, threatOf(by, sp, gross, school));
    }
    // Between two groups of players, the damage a party unit takes is tallied for its attackers' side to aim by, as the other way (rotation.ts versusFoe).
    else if (this.versus && to.side === 'party' && by.side === 'foe') noteDamage(to, cr, dealt);
    // A Vampiric Embrace on the victim: the caster's shadow damage to it heals the caster's party (CMaNGOS: the damage × the aura's points / 100, on every member).
    if (by.alive && through > 0 && school === 'shadow') this.vampiricHeal(by, to, through);
    // A damage shield on the victim hurts a melee attacker.
    if (white && to.alive) for (const sh of to.auras) {
      if (sh.kind === 'damageShield' && by.alive) this.strike(to, by, sh.amount, sh.school, sh.id, 'hit', false, false, true);
    }
    if (to.hp <= 0) this.fall(to, by);
    else {
      if (through > 0) {
        to.struck = true;
        this.breakOnDamage(to);
        // (A unit's own blow, a reflected spell, delays its cast but never shortens its channel.)
        if (kind !== 'periodic' && to.casting && pushable(to) && !to.casting.spell.steady && !(by === to && to.casting.channel)) this.pushback(to);
      }
      if (total >= 1 && to.kind !== 'totem') this.onBlow?.(by, to);
      if (this.stones.length) this.useStones(to, school);
      if (this.potion && to.id === this.potion.unit) this.drinkHealing(to);
      if (to.kind !== 'totem' && to.hp < 0.8 * to.stats.hpMax && (to.side === 'party' || to.kind === 'mate')) this.pokeHealers(alliesOf(to, this));
      // (Every hp a foe loses goes through here: a blow, a spell, a tick of a periodic, a damage shield's return.)
      if (to.creature) this.lowLife(to);
    }
    // A blow that reaches a monster before the opener ends (a hunter's Auto Shot, an instant opener) pulls at once.
    if (to.side === 'foe') this.wakePack();
    return dealt;
  }

  /**
   * A direct blow of `school` landed on `to` (this one has already paid the aura's percent): each damage-taken aura on it that counts its uses
   * (`charges`: Improved Shadow Bolt's Shadow Vulnerability, four blows of the school or its 12 s) is one use shorter, and goes with its last
   * (a `fade` record). A tick of a periodic spends none, as Classic says (« non-periodic damage »). `flatAdded`: the blow took a flat addition (Hemorrhage).
   */
  private spendTaken(to: Unit, school: School, flatAdded: boolean): void {
    let spent = false;
    for (const a of [...to.auras]) {
      // (A flat one, Hemorrhage's, counts the blows it added damage to.)
      if ((a.kind !== 'damageTakenPct' && !(a.kind === 'damageTakenFlat' && flatAdded)) || a.charges === undefined || ((a.misc ?? 127) & (1 << SCHOOLS.indexOf(school))) === 0) continue;
      a.charges--;
      if (a.charges > 0) continue;
      this.unaura(to, a);
      this.rec('fade', a.by, to.id, a.id, a.school);
      spent = true;
    }
    if (spent) refresh(to);
  }

  /**
   * A blow left the potion's unit alive: under CONFIG.potion.below percent of its life, with a potion in the pocket, the
   * cooldown run out and no stun on it, and losing the race, it drinks one (Classic's healing potion: instant, off the
   * global cooldown). The heal rolls in the tier's range from the fight's Rng, once per drink.
   */
  private drinkHealing(u: Unit): void {
    const p = this.potion;
    if (!p || p.count <= 0 || this.now < p.readyAt || u.stunnedUntil > this.now || u.hp >= (p.below / 100) * u.stats.hpMax) return;
    if (!this.losing(u, p)) return;
    this.quaff(u, p);
  }

  /**
   * A blow left a unit that carries a conjured stone alive (sim/stones.ts): a Healthstone is eaten under CONFIG.potion.below percent of its life when it is losing the race (the
   * potion's own rule; its own cooldown category, so a potion and a stone can both go off), a Spellstone is used by a holder under `conditions.shieldBelow` of its life who just took
   * magic damage. Both are single use (the item's spellcharges are -1) and start the item's category cooldown.
   */
  private useStones(u: Unit, school: School): void {
    for (const st of this.stones) {
      if (st.used || st.unit !== u.id || this.now < st.readyAt || u.stunnedUntil > this.now) continue;
      const spell = this.content.spells[st.spell];
      if (!spell) continue;
      if (st.kind === 'heal') {
        const e = spell.effects.find((x) => x.kind === 'heal');
        if (!e || e.kind !== 'heal' || u.hp >= (st.below / 100) * u.stats.hpMax || !this.losing(u, st)) continue;
        st.used = true;
        st.readyAt = this.now + st.cooldownMs;
        this.rec('cast', u.id, u.id, spell.id, spell.school);
        st.onUse(this.healUnit(u, u, (e.min + (e.max > e.min ? this.rng.int(Math.floor(e.max - e.min) + 1) : 0)) * (1 + (st.pct ?? 0) / 100), spell.id, spell.school));
      } else {
        if (school === 'physical' || u.hp >= K.conditions.shieldBelow * u.stats.hpMax) continue;
        st.used = true;
        st.readyAt = this.now + st.cooldownMs;
        this.rec('cast', u.id, u.id, spell.id, spell.school);
        this.cast(u, spell, u);
        st.onUse(0);
      }
    }
  }

  /**
   * One potion down: the amount rolls in the tier's range from the fight's Rng (the same roll for both lines), the count and the
   * cooldown follow (the automatic drink and the hand's). The healing potion heals; the mana one gives mana (an 'energize' record,
   * the potion's id negated). The two pockets share the potion category's cooldown: one drink starts it for both.
   */
  private quaff(u: Unit, p: Pocket): void {
    const amt = p.min + (p.max > p.min ? this.rng.int(Math.floor(p.max - p.min) + 1) : 0);
    p.count--;
    p.readyAt = this.now + p.cooldownMs;
    if (this.potion) this.potion.readyAt = p.readyAt;
    if (this.manaPotion) this.manaPotion.readyAt = p.readyAt;
    if (p.mana) {
      const got = gain(u, 'mana', amt);
      (p as ManaPocket).drunk += got;
      if (got > 0) this.rec('energize', u.id, u.id, -p.id, 'arcane', Math.round(got));
      p.onDrink?.(got, p.count);
      return;
    }
    const real = this.healUnit(u, u, amt, -p.id, 'holy');
    p.onDrink?.(real, p.count);
  }

  /**
   * A cast of the mana potion's unit just paid its mana (the hero's own: startCast): under CONFIG.potion.below percent of its
   * mana, with a potion in the pocket, the cooldown run out and no stun on it, and running dry before the foes fall (`runningDry`:
   * the mirror of `losing`), it drinks one. Where the healing potion would drink too (a hero nearly dying and nearly dry), it goes
   * first, and its cooldown holds the mana potion back.
   */
  private drinkMana(u: Unit): void {
    const p = this.manaPotion;
    if (!p || p.count <= 0 || this.over || !u.alive || this.now < p.readyAt || u.stunnedUntil > this.now || u.manaMax <= 0 || u.mana >= (p.below / 100) * u.manaMax) return;
    if (this.potion) this.drinkHealing(u);
    if (this.now < p.readyAt || !this.runningDry(u, p)) return;
    this.quaff(u, p);
  }

  /**
   * A raid's member (a mate with a mana pool, not the hero: it has its own pocket) under `below` percent of its mana drinks a Major Mana Potion,
   * once its cooldown (the tier's, from the pull) is over: free, a mate carries no bag. Looked at after its casts and on its regeneration tick.
   */
  private drinkMember(u: Unit): void {
    const m = this.memberMana;
    if (!m || u.kind !== 'mate' || u.side !== 'party' || !u.alive || this.over || u.stunnedUntil > this.now || this.now < (m.readyAt.get(u.id) ?? 0)) return;
    const h = m.opt.heal;
    if (h?.units.has(u.id) && u.hp < (h.below / 100) * u.stats.hpMax && this.losing(u, { taken0: m.taken0.get(u.id) ?? 0, dealt0: m.dealt0 })) {
      // A prepared member's Major Healing Potion (CONFIG.potion.healing), first when both would do, on the one potion cooldown: drunk by the hero's rule (under `below` and losing the race).
      m.readyAt.set(u.id, this.now + m.opt.cooldownMs);
      this.healUnit(u, u, h.min + (h.max > h.min ? this.rng.int(Math.floor(h.max - h.min) + 1) : 0), -h.id, 'holy');
      return;
    }
    if (u.manaMax <= 0 || u.mana >= (m.opt.below / 100) * u.manaMax) return;
    m.readyAt.set(u.id, this.now + m.opt.cooldownMs);
    const got = gain(u, 'mana', m.opt.min + (m.opt.max > m.opt.min ? this.rng.int(Math.floor(m.opt.max - m.opt.min) + 1) : 0));
    if (got > 0) this.rec('energize', u.id, u.id, -m.opt.id, 'arcane', Math.round(got));
  }

  /**
   * The player drinks the hero's potion by hand (the `drinkPotion` command), whenever they want: the same drink as the automatic
   * one (count, cooldown, chat line, the engine's heal or mana), without the threshold nor the race. `kind`: the healing potion
   * (default) or the mana one. Refused, with the reason: none in the pocket, the hero down, the cooldown running, a stun on them,
   * or a full life (a full mana, for the mana potion).
   */
  drinkByHand(kind: 'potion' | 'mana' = 'potion'): 'ok' | 'none' | 'dead' | 'cooldown' | 'stunned' | 'full' {
    const p = kind === 'mana' ? this.manaPotion : this.potion;
    if (!p || p.count <= 0) return 'none';
    const u = this.party.find((x) => x.id === p.unit);
    if (!u || !u.alive || this.over) return 'dead';
    if (this.now < p.readyAt) return 'cooldown';
    if (u.stunnedUntil > this.now) return 'stunned';
    if (kind === 'mana' ? u.mana >= u.manaMax : u.hp >= u.stats.hpMax) return 'full';
    this.quaff(u, p);
    return 'ok';
  }

  /**
   * The player casts one of the hero's spells by hand (the `interruptNow` and `emergency` commands, sim/hand.ts): the hero's
   * interrupt (the first rotation entry of that condition), or the emergency line named, through the rotation's own pick with its
   * hand flag (no reaction wait, no life threshold) and `startCast`, every other check kept. A refusal draws no rng and changes
   * nothing; a click on a spell that is not ready is refused, never queued.
   */
  castByHand(what: { kind: 'interrupt' } | { kind: 'emergency'; line: string }): HandResult {
    const u = this.units.get(HAND_UNIT);
    if (!u || !this.acts(u) || this.over) return 'dead';
    if (u.stunnedUntil > this.now) return 'stunned';
    if (u.casting) return 'busy';
    const r = u.rotation.find((x) => (what.kind === 'interrupt' ? x.cond === 'interrupt' : x.line === what.line && EMERGENCY_CONDS.includes(x.cond)));
    if (!r) return 'none';
    const spell = r.spell;
    if (readyAt(u, spell, this.now) > this.now) return 'cooldown';
    if (castBlock(u, spell, this)) return 'blocked';
    const target = pickTarget(u, r, this, true);
    if (!target) return 'noTarget';
    this.startCast(u, spell, target);
    return 'ok';
  }

  /**
   * Whether the unit would fall before the foes, at the fight's pace so far: its life over the damage it has taken a
   * second against the foes' life over what the party has dealt a second. A hero under the threshold who is winning
   * anyway keeps the potion (the player's judgment: drunk at every dip, the 50s' Major Healing Potions ate the gold
   * the repairs needed, and a climb went from 52 to 80 h).
   */
  private losing(u: Unit, p: { taken0: number; dealt0: number }): boolean {
    const s = Math.max(1, this.now) / 1000;
    const inPs = (u.meter.taken - p.taken0) / s;
    const outPs = (this.party.reduce((t, x) => t + x.meter.dealt, 0) - p.dealt0) / s;
    const foes = this.foes.reduce((t, f) => t + (f.alive ? f.hp : 0), 0);
    if (inPs <= 0) return false;
    if (outPs <= 0) return true;
    return foes / outPs > u.hp / inPs;
  }

  /**
   * Whether the unit would run out of mana before the foes fall, at the fight's pace so far: the mana it has spent a second since
   * the pull (net of what came back, regeneration, gifts and the potions drunk) against the foes' life over what the party has dealt a
   * second. The mirror of `losing`: a hero who spends nothing, or who is winning anyway, keeps the potion.
   */
  private runningDry(u: Unit, p: ManaPocket): boolean {
    const s = Math.max(1, this.now) / 1000;
    const spentPs = (p.mana0 + p.drunk - u.mana) / s;
    if (spentPs <= 0) return false;
    const foes = this.foes.reduce((t, f) => t + (f.alive ? f.hp : 0), 0);
    if (foes <= 0) return false;
    const outPs = (this.party.reduce((t, x) => t + x.meter.dealt, 0) - p.dealt0) / s;
    if (outPs <= 0) return true;
    return foes / outPs > u.mana / spentPs;
  }

  private pokeHealers(side: Unit[]): void {
    for (const h of side) if (h.healer && h.alive && !h.casting && h.gcdUntil <= this.now && h.wakeAt > this.now) this.decide(h);
  }

  /** Whether the fight is over: every foe down (won), or nobody of the party standing in it, some of them away (fled) or none (wiped). */
  private judge(): void {
    if (!this.foes.some((f) => f.alive && f.kind !== 'pet')) this.over = 'win';
    else if (!this.party.some((p) => p.alive && p.kind !== 'pet')) this.over = this.party.some((p) => p.left && p.kind !== 'pet') ? 'fled' : 'wipe';
  }

  private fall(u: Unit, by: Unit | null): void {
    if (!u.alive) return;
    // A bait totem (Stoneclaw) whose life is gone: it ends like a totem whose time is up, and is dropped again when the cooldown allows.
    if (u.kind === 'totem') {
      u.hp = 0;
      for (const f of this.foes) f.threat.delete(u.id);
      this.rec('fall', by?.id ?? '', u.id, 0, 'physical');
      this.onTotemEnd(u, u.totemSummon as SpellDef);
      return;
    }
    const stone = u.side === 'party' ? u.auras.find((a) => a.kind === 'soulstone') : undefined;
    u.alive = false;
    u.hp = 0;
    u.runUntil = undefined;
    u.slipped = undefined;
    u.meter.activeMs = this.now;
    this.cancelCast(u);
    u.queuedSwing = null;
    u.auras.length = 0;
    this.formSpells(u, u.form, false);
    u.dirty = true;
    for (const f of this.foes) f.threat.delete(u.id);
    // The points built on a fallen foe are lost with it.
    for (const x of this.units.values()) if (x.comboOn === u.id) { x.combo = 0; x.comboOn = null; }
    this.rec(u.side === 'foe' ? 'kill' : 'fall', by?.id ?? '', u.id, 0, 'physical');
    if (by) { const killer = this.credit(by); if (killer.procs || killer.scripts) this.fire(killer, u, 'kill'); }
    // A channel that holds a kill trigger (Drain Soul: aura 42 with PROC_FLAG_KILL, SpellMgr.h:1658) casts its spell on its caster when the caster kills what it drains; the chance is the effect's own
    // (none in the data) plus the talents' (Improved Drain Soul, the `procChance` op).
    if (by?.casting?.channel) {
      const ch = by.casting.spell;
      for (const e of ch.effects) {
        if (e.kind !== 'aura' || e.aura !== 'procTrigger' || !e.spell || ((e.procFlags ?? 0) & 2) === 0) continue;
        const trig = this.content.spells[e.spell];
        if (trig && this.procRng.chance(((e.chance ?? 0) + modsOf(by, ch).procChance) / 100)) this.cast(by, trig, by);
      }
    }
    if (u.side === 'foe') {
      this.onKill?.(u, by && this.credit(by));
      // A raid encounter's script hears every foe's death before the fight is judged won (a death that summons keeps it going).
      this.encounter?.script.onDeath?.(this, u, by);
    } else this.onFall?.(u, by && this.credit(by));
    // (A side's pets do not hold it up, on either side: an enemy's pet with its owner dead is no fight.)
    this.judge();
    if (this.over) this.settle();
    else if (u.kind !== 'pet' && u.scripts?.some((s) => s.id === 'priest.spiritOfRedemption')) {
      // Spirit of Redemption: he stays down (`alive` false: the wipe, the loot, the rez and every target read him as fallen) but heals for a while; a Soulstone he held waits for the end.
      u.spirit = this.now + K.spiritOfRedemptionMs;
      u.auras.push(this.spiritAura(u));
      this.rec('spirit', u.id, u.id, this.spiritSpell.id, 'holy', K.spiritOfRedemptionMs);
      this.sched(u.spirit, 'spiritEnd', u, { n: u.spirit, ...(stone ? { aura: stone } : {}) });
      u.wakeAt = Infinity;
      this.decide(u);
    } else if (stone) {
      u.rising = true;
      this.rec('stone', u.id, u.id, stone.id, stone.school, K.soulstoneMs);
      this.sched(this.now + K.soulstoneMs, 'stoneRise', u, { aura: stone });
    }
  }

  /* ---------- resolving a spell ---------- */

  /**
   * Whether `t` moves out of a creature's area effect that is about to land on it, and the effect does not touch it (area.ts: who may,
   * the chance). One roll per unit per resolution (`moved`), from the fight's own avoid stream; nothing is drawn when the unit may not
   * or cannot. The pulses of a periodic cast skip a unit that is out of it, and roll again for the others at the tick's base.
   */
  private moves(caster: Unit, spell: SpellDef, e: SpellEffectDef, t: Unit, moved: Map<string, boolean>, via?: Via): boolean {
    const area = avoidShape(caster, e, t);
    // (The holder of a trigger cannot step out of what its own aura sets off at its feet.)
    if (!area || via?.holder === t) return false;
    const done = moved.get(t.id);
    if (done !== undefined) return done;
    if (via?.tick && (t.out?.get(via.tick.key) ?? -1) >= this.now) { moved.set(t.id, true); return true; }
    let out = false;
    if (mayAvoid(this, caster, t)) {
      const p = avoidChance(this, caster, via?.root ?? spell, area, t, !!via?.tick);
      if (p !== null && this.avoidRng.next() < p) {
        out = true;
        this.moveOut(caster, spell, t);
        if (via?.tick) (t.out ??= new Map()).set(via.tick.key, via.tick.until);
      }
    }
    moved.set(t.id, out);
    return out;
  }

  /**
   * A unit moves out of an area: an `avoid` record, its cast in progress lost, and nothing started before `moveMs` is over (its global
   * cooldown is pushed and it looks at its rotation again then). Its white swings are not delayed: the engine plays no movement.
   */
  private moveOut(caster: Unit, spell: SpellDef, t: Unit): void {
    this.rec('avoid', caster.id, t.id, spell.id, spell.school);
    this.cancelCast(t);
    const at = this.now + K.avoid.moveMs;
    t.gcdUntil = Math.max(t.gcdUntil, at);
    this.wake(t, at);
  }

  /**
   * Feign Death (SpellAuras.cpp HandleFeignDeath): a player-controlled caster rolls a resist on application, the highest chance the spell
   * has to miss one of the creatures attacking them (Unit::CalculateSpellMissChance, Unit.cpp: the level gap's miss, 1 % at least; the sim's
   * spell-hit table, `spellHit` of the caster on each attacker, stands in). Resisted, nothing happens (a `resist` record). Not resisted, the casts aimed at the
   * caster are cut (InterruptSpellsCastedOnMe) and every foe loses their threat (threat.ts dropThreat) and looks for another victim. The roll
   * is drawn from its own branched stream, always, as the core's `roll_chance_f` is. The caster stays up and the fight goes on (Classic: they
   * would lie down and stop attacking; a known difference).
   */
  private feignDeath(caster: Unit, spell: SpellDef): void {
    let resist = 0;
    for (const f of this.foes) if (f.alive && f.target === caster.id) resist = Math.max(resist, 1 - spellHit(caster, f, spell));
    if (this.feignRng.next() < resist) {
      this.rec('resist', caster.id, caster.id, spell.id, spell.school);
      return;
    }
    for (const f of this.foes) {
      if (!f.alive) continue;
      if (f.casting && f.casting.target === caster.id) this.cancelCast(f);
      dropThreat(f, caster, this);
    }
    if (caster.runUntil !== undefined) caster.slipped = true;
  }

  private enemiesOf(u: Unit): Unit[] { return u.side === 'party' ? this.foes : this.party; }
  private alliesOf(u: Unit): Unit[] { return u.side === 'party' ? this.party : this.foes; }

  /** The side of the unit that holds the id (an aura's caster: immunity.ts reads whether an immunity is helpful). */
  private readonly sideOf = (id: string): Unit['side'] | undefined => this.units.get(id)?.side;

  /** The hit roll on an enemy for a spell, once per spell resolution. */
  private roll(caster: Unit, t: Unit, spell: SpellDef, rolls: Map<string, Roll>): Roll {
    let r = rolls.get(t.id);
    if (r) return r;
    const school = spell.school;
    // Reflect (Unit::SpellHitResult, Unit.cpp:2940, before the immunity and the hit roll): a harmful spell of magic class at a target that holds a reflect aura of its school
    // is turned back on its caster with the aura's chance (Unit::GetReflectChance, Unit.cpp:3435: the sum of the auras over the school). One that is reflected back again is immune (Spell.cpp:1006).
    if (caster !== t && t.auras.length && reflectable(spell)) {
      const chance = reflectChance(t, school);
      if (chance > 0 && this.procRng.chance(chance / 100)) {
        this.rec('reflect', caster.id, t.id, spell.id, school);
        r = { ok: true, crit: false, reflect: true };
        rolls.set(t.id, r);
        return r;
      }
    }
    // A foe immune to the spell's school: it lands nothing, before any roll (Classic's SPELL_MISS_IMMUNE).
    if (refusesSpell(caster, t, spell, this.sideOf)) {
      this.rec('immune', caster.id, t.id, spell.id, school);
      this.spendWard(caster, t, spell);
      r = { ok: false, crit: false };
      rolls.set(t.id, r);
      return r;
    }
    // Unit::SpellHitResult: a spell of damage class none, or one that avoids no one (NO_AVOIDANCE), is not rolled: it hits, with no random number drawn.
    if (!rollsHit(spell)) {
      r = { ok: true, crit: false };
    } else if (spell.dmgClass === 'melee' || spell.dmgClass === 'ranged') {
      const tb = spellTable(caster, t, spell);
      let out: MeleeOutcome = rollMelee(tb, this.rng.next());
      // Overpower cannot be dodged or parried (Classic's tooltip): the roll is made all the same, and its avoided outcome lands as a plain hit.
      if (spell.reactive === 'dodged' && (out === 'dodge' || out === 'parry')) out = 'hit';
      this.noteOutcome(caster, t, out);
      if (out === 'miss' || out === 'dodge' || out === 'parry') {
        this.rec(out, caster.id, t.id, spell.id, school);
        r = { ok: false, crit: false };
      } else r = { ok: true, crit: out === 'crit' };
    } else {
      if (this.rng.next() < spellHit(caster, t, spell)) r = { ok: true, crit: false };
      else {
        this.rec('resist', caster.id, t.id, spell.id, school);
        if (t.scripts) this.fire(t, caster, 'resist', spell);
        r = { ok: false, crit: false };
      }
    }
    rolls.set(t.id, r);
    return r;
  }

  private pickEnemy(caster: Unit, primary: Unit | null): Unit | null {
    if (primary && primary.side !== caster.side && primary.alive) return primary;
    if (caster.side === 'party') return foeOf(caster, this);
    // (An enemy shaman's totem strikes whom its owner would.)
    if (caster.kind === 'totem') return playerTarget(this.credit(caster), this);
    if (isPlayerFoe(caster)) retarget(caster, this);
    return caster.target ? this.units.get(caster.target) ?? null : null;
  }

  /**
   * The living enemies an area spell of a person reaches when it carries no shape (the data has none such): all of them (the spell's own
   * target cap, the focus first, then the party's usual order). An area that has a shape goes by it (area.ts reach, a creature's as a person's);
   * an area effect of a creature with none is an importer bug.
   */
  private areaOf(caster: Unit, spell?: SpellDef, first?: Unit | null): Unit[] {
    if (caster.kind === 'mob') throw new Error(`The creature ${caster.creature?.id ?? caster.id} casts an area effect with no area (spell ${spell?.id ?? '?'})`);
    const all = this.enemiesOf(caster).filter((x) => x.alive);
    return spell?.maxTargets ? capTargets(all, first ?? null, spell.maxTargets, this.rng) : all;
  }

  /** The last capped area drawn (effectTargets): the draw is shared by the effects of one cast. */
  private capped: { key: string; list: Unit[] } | null = null;

  private effectTargets(caster: Unit, e: SpellEffectDef, primary: Unit | null, spell?: SpellDef, holder?: Unit): Unit[] {
    const tgt = (e as { target?: string }).target;
    // A creature's effect that carries a shape reaches who its area says (area.ts).
    const shape = spell ? areaOf(caster, e) : undefined;
    if (shape && spell) {
      // A trigger fired from its holder: an area around the caster is the holder and its neighbours (an area at a target), the enemies the caster's.
      const from = holder && shape.at === 'caster';
      const area: SpellArea = from ? { ...shape, at: 'target' } : shape;
      const aim = from ? (holder.side !== caster.side ? holder : null) : caster.side === 'party' ? this.pickEnemy(caster, primary) : primary;
      if (!spell.maxTargets) return reach(this, caster, area, spell, aim);
      // (A capped area draws its targets at random, once for the cast: the damage and the aura of one spell on the same area share the draw, as CMaNGOS's one target list does.)
      const key = `${spell.id}|${caster.id}|${this.now}|${area.at}${area.r}${area.angle ?? ''}|${holder?.id ?? ''}`;
      if (this.capped?.key === key) return this.capped.list.filter((u) => u.alive);
      // (A drain or a burn keeps the targets that use its power before the cap draws, as CMaNGOS's target check does for the Drain Manas, Spell.cpp ≈ 8044:
      // twelve mana users, not twelve raiders of whom the warriors and rogues lose nothing.)
      const pow = e.kind === 'powerDrain' || e.kind === 'powerBurn' ? e.power : null;
      const list = pow
        ? capTargets(reach(this, caster, area, { ...spell, maxTargets: undefined }, aim).filter((u) => usesPower(u, pow)), aim, spell.maxTargets, this.rng)
        : reach(this, caster, area, spell, aim, this.rng);
      this.capped = { key, list };
      return list;
    }
    if (e.kind === 'damage') {
      const en = this.pickEnemy(caster, primary);
      if (!en) return [];
      if (e.aoe) return this.areaOf(caster, spell, en);
      if (e.chain && e.chain > 1) {
        const list = this.enemiesOf(caster).filter((x) => x.alive && x !== en);
        return [en, ...list.slice(0, e.chain - 1)];
      }
      return [en];
    }
    if (e.kind === 'weapon' || e.kind === 'taunt' || e.kind === 'interrupt' || e.kind === 'threat') {
      const en = this.pickEnemy(caster, primary);
      return en ? [en] : [];
    }
    if (e.kind === 'weaponEnchant' && !tgt) return [caster];
    if (e.kind === 'heal' || e.kind === 'aura' || e.kind === 'dispel' || e.kind === 'weaponEnchant' || e.kind === 'powerDrain' || e.kind === 'powerBurn') {
      switch (tgt) {
        case 'self': return [holder ?? caster];
        case 'enemy': { const en = this.pickEnemy(caster, primary); return en ? [en] : []; }
        case 'enemies': return this.areaOf(caster, spell, this.pickEnemy(caster, primary));
        case 'party': return this.alliesOf(caster).filter((x) => x.alive && sameGroup(this, caster, x) && (!spell?.scriptTargets || (!!x.creature && spell.scriptTargets.includes(x.creature.id))));
        case 'pet': { const p = this.alliesOf(caster).find((x) => x.alive && x.owner === caster.id); return p ? [p] : []; }
        // The caster's master (a pet's owner: the dump's implicit target 27): nobody for a unit that has none, or whose master is down.
        case 'owner': { const o = caster.owner ? this.units.get(caster.owner) : undefined; return o && o.alive ? [o] : []; }
        default: {
          const ally = primary && primary.side === caster.side ? primary : caster;
          if (e.kind === 'heal' && e.chain && e.chain > 1) {
            const rest = this.alliesOf(caster).filter((x) => x.alive && x !== ally).sort((a, b) => a.hp / a.stats.hpMax - b.hp / b.stats.hpMax);
            return [ally, ...rest.slice(0, e.chain - 1)];
          }
          return [ally];
        }
      }
    }
    return [caster];
  }

  /** A creature of a summon joins the caster's side (an add): at the caster's level, with its casts, one of the foes that count for the win. */
  private summonAdd(caster: Unit, creature: string, level = caster.level): void {
    let k = this.foes.length;
    while (this.units.has(`foe${k}`)) k++;
    const u = creatureUnit(this.content, creatureOf(this.content, creature), level, { id: `foe${k}` });
    if (caster.side === 'party') this.addParty(u);
    else this.addFoe(u);
    this.onAdd?.(u);
  }

  /** The target the triggered spell of a trigger effect lands on. */
  private triggerTarget(caster: Unit, s: SpellDef, primary: Unit | null): Unit | null {
    if (s.effects.some(enemyKinds)) return this.pickEnemy(caster, primary);
    // (A friend's heal goes to the friend the cast was aimed at, Holy Shock's.)
    return primary && primary.side === caster.side && primary.alive ? primary : caster;
  }

  /**
   * Grounding Totem: the first harmful single-target spell an enemy casts at someone who carries the totem's magnet goes to
   * the totem instead (an `absorb` record for the damage it would have done), the magnet is spent and the totem is destroyed
   * (Classic: the totem is gone after redirecting it). Melee and ranged attacks, area spells and the triggered spells are not
   * redirected. The totem is dropped again when the summon's cooldown allows.
   */
  private grounded(caster: Unit, spell: SpellDef, primary: Unit | null, depth: number): boolean {
    if (depth > 0 || !primary || primary.side === caster.side || primary.kind === 'totem') return false;
    if (spell.dmgClass === 'melee' || spell.dmgClass === 'ranged') return false;
    if (!spell.effects.some((e) => (e.kind === 'damage' && !e.aoe) || (e.kind === 'aura' && e.target === 'enemy'))) return false;
    const mag = primary.auras.find((a) => a.kind === 'spellMagnet' && (a.charges ?? 1) > 0);
    const totem = mag ? this.units.get(mag.by) : undefined;
    if (!mag || !totem || !totem.alive || totem.kind !== 'totem') return false;
    const dmg = spell.effects.find((e) => e.kind === 'damage');
    const [lo, hi] = dmg && dmg.kind === 'damage' ? pointsRange(dmg, spell, caster.level) : [0, 0];
    this.rec('absorb', caster.id, totem.id, spell.id, spell.school, Math.round((lo + hi) / 2));
    this.onTotemEnd(totem, totem.totemSummon as SpellDef);
    return true;
  }

  /** Resolves every effect of a spell cast by `caster` (after its cost and cooldowns are paid). */
  private resolve(caster: Unit, spell: SpellDef, primary: Unit | null, depth: number, via?: Via): void {
    if (this.grounded(caster, spell, primary, depth)) return;
    refresh(caster);
    // The spells the core casts on the target with the effects (Spell.cpp:3220, 3248 AddPrecastSpell, 1413 and 4665 CastPreCastSpells, after the hit result has said the spell is not immune): Forbearance
    // with a Blessing of Protection. A target that refuses the spell is spared it; the effects play first here, so the precast's own immunity does not refuse the blessing it comes with.
    const precastOn = spell.precast && (primary && primary.side === caster.side ? primary : caster);
    const precast = precastOn && precastOn.alive && !refusesSpell(caster, precastOn, spell, this.sideOf) ? spell.precast : undefined;
    // The caster's modifiers on this spell (talents, a charged aura: mods.ts), read once for the whole resolution.
    const mods = modsOf(caster, spell);
    // The charged modifiers this cast uses are those on the unit as it begins: one a proc of this very spell grants (Nature's Grace on its crit) is for the next.
    const charged = depth === 0 && caster.mods?.live ? modAurasOn(caster, spell).map((a) => ({ a, until: a.until })) : null;
    if (depth === 0 && !this.inProc && (caster.procs || caster.scripts)) {
      // A stack of a heal-amplifying aura (Healing Way) that a proc of this very cast is about to lay is not for this cast's own heal: the stacks as they stand before the event are kept.
      if (caster.procs?.some((p) => p.on === 'cast' && p.spell.effects.some((x) => x.kind === 'aura' && x.aura === 'healingTakenPct'))) {
        this.stackBase = new Map();
        for (const u of this.units.values()) for (const a of u.auras) if (a.kind === 'healingTakenPct' && a.by === caster.id) this.stackBase.set(a, a.stacks);
      }
      this.fire(caster, primary ?? caster, 'cast', spell);
      for (const s of caster.scripts ?? []) s.script.onCast?.(this, caster, spell, primary, s.v, s.v2);
    }
    const rolls = new Map<string, Roll>();
    // The foes the cast landed on, once each (the scripts' `onLand`, played when the effects are done).
    const landedOn: Unit[] = [];
    // (Who moved out of this cast's areas, once per unit for all the effects: a damage and an aura on the same area roll once.)
    const moved = new Map<string, boolean>();
    // (A finisher reads the points on its target; a self-buff one, Slice and Dice, those on the unit's current foe.)
    const combo = spell.comboReq ? pointsOn(caster, this.pickEnemy(caster, primary)) : 0;
    const L = caster.level;
    const school = spell.school;
    let landedAny = false;
    const threatened: Unit[] = [];
    // (A dispel of this cast took an effect off: what a Devour Magic's companion heal waits for.)
    let dispelled = false;
    let spent = false;
    for (let i = 0; i < spell.effects.length; i++) {
      const e = spell.effects[i];
      switch (e.kind) {
        case 'damage': {
          let ts = this.effectTargets(caster, e, primary, spell, via?.holder);
          // (A chain whose multiplier is above 1 makes at most the hits its primary target's mastery draws, once a cast: the raid spreading out, issue #258.)
          const own = e.chain ? spell.multiplier[i] || K.chain.damage : 0;
          const grow = CONFIG.raid.naxx.chain.spells.includes(spell.id) ? own : Math.min(1, own);
          if (grow > 1 && ts.length > 1) ts = ts.slice(0, chainHits(ts[0].mastery, this.chainRng));
          for (let j = 0; j < ts.length; j++) {
            let t = ts[j];
            if (!t.alive) continue;
            if (this.moves(caster, spell, e, t, moved, via)) continue;
            const r = this.roll(caster, t, spell, rolls);
            if (!r.ok) continue;
            // (Turned back by a reflect: the blow lands on its caster.)
            if (r.reflect) t = caster;
            landedAny = true;
            if (!landedOn.includes(t)) landedOn.push(t);
            // (`lifePct`: a share of the target's current life, at least `floor`, in place of the points: Thundercrash, CMaNGOS « percent from health with min ».)
            // (A script's own amount: `trigger` with points on a direct hit, the Four Horsemen's Mark. They are the blow's final points before the victim's resistance and absorbs: no spell power, no crit.)
            const scripted = this.forced !== undefined && via === undefined;
            let pts = scripted ? (this.forced as number) : via?.points !== undefined ? via.points : e.lifePct ? Math.max(e.floor ?? 0, (t.hp * e.lifePct) / 100) : spellPoints(e, spell, L, this.rng, combo, mods);
            // (The Meteors' damage is divided among everyone they reach: Spell::EffectSchoolDMG, SpellEffects.cpp 249-259 « divide to all targets ».)
            if (DIVIDED.has(spell.id) && ts.length > 1) pts /= ts.length;
            if (e.ragePerPoint && !spent) {
              spent = true;
              if (caster.power === 'rage') { pts += e.ragePerPoint * 10 * caster.pow; caster.pow = 0; }
            }
            let amt = scripted ? pts : spellDamage(caster, t, spell, e, pts, e.school, false);
            if (caster.scripts) amt *= damageMult(caster, t, spell);
            // (Each jump keeps the spell's own DmgMultiplier of the one before, Spell::ExecuteEffects: Chain Lightning's 0.7 and Thaddius's 28167 at 1 stay as they are; one above 1 grows each jump only for the spells of `chain.spells` (Holy Wrath's 2; the others stay clamped at 1 until measured), up to the hits its primary target's mastery allows: chain.ts, CONFIG.raid.naxx.chain, issue #258.)
            if (j > 0 && e.chain) amt *= Math.pow(grow, j);
            if (caster.kind === 'mob') amt *= K.creature.spellK;
            // (Amplify Magic and Dampen Magic: the points of the school, times the spell's coefficient, come before the percents: Unit.cpp:7129 SpellDamageBonusTaken.)
            if (t.stats.spellTakenFlat) amt = Math.max(0, amt + takenFlat(t, caster, spell, e, e.school, false));
            if (e.school !== 'physical') amt *= pctMult(t.stats.damageTaken, e.school);
            const phys = spell.dmgClass === 'melee' || spell.dmgClass === 'ranged';
            const crit = scripted ? false : phys ? r.crit : this.rng.chance(critChance(caster, spell, t) / 100);
            if (crit) amt *= critMult(caster, spell, phys ? 'melee' : 'spell');
            let partial = 0;
            if (e.school !== 'physical') {
              const m = mitigate(amt, e.school, caster, t, this.rng, isBinary(spell));
              amt = m.amount;
              partial = m.partial;
              if (partial > 0) this.rec('resist', caster.id, t.id, spell.id, e.school, undefined, undefined, partial);
            }
            const done = e.school !== 'physical';
            const dealt = this.strike(caster, t, amt, e.school, spell.id, crit ? 'crit' : 'hit', false, crit, done, spell.dmgClass === 'ranged');
            if (e.leech && dealt > 0) this.healUnit(caster, caster, dealt, spell.id, e.school);
            if (j === 0 && spell.dmgClass === 'melee' && !e.aoe && !e.area && caster.auras.length) this.sweep(caster, t, dealt, spell.id, crit);
            if (caster.procs || t.procs || caster.scripts || t.scripts) {
              this.fire(caster, t, phys ? (spell.dmgClass === 'ranged' ? 'rangedHit' : 'meleeHit') : 'spellHit', spell, crit, undefined, dealt);
              this.fire(t, caster, 'hitTaken', spell, crit);
            }
            if (spell.dmgClass === 'melee') this.meleeTaken(t, caster);
          }
          break;
        }
        case 'weapon': {
          const ranged = spell.dmgClass === 'ranged';
          const w = ranged ? caster.stats.ranged : caster.stats.mainHand;
          if (!w) break;
          // (A melee spell of range 0 of a person with no shape hits everyone; with one, or a creature's, it goes by its area: area.ts reach.)
          const aoe = caster.kind !== 'mob' && !e.area && spell.dmgClass === 'melee' && spell.range === 0 && !spell.onNextSwing;
          const ts = aoe ? capTargets(this.enemiesOf(caster).filter((x) => x.alive), this.pickEnemy(caster, primary), spell.maxTargets, this.rng) : this.effectTargets(caster, e, primary, spell, via?.holder);
          if (!aoe && K.cleaveLines.includes(spell.line as never)) {
            // (Cleave's second blow goes to a foe that is no sheep: the swing is aimed.)
            const extra = this.enemiesOf(caster).find((x) => x.alive && x !== ts[0] && !crowdOf(x));
            if (extra) ts.push(extra);
          }
          for (const t of ts) {
            if (!t.alive) continue;
            if (this.moves(caster, spell, e, t, moved, via)) continue;
            const r = this.roll(caster, t, spell, rolls);
            if (!r.ok) continue;
            landedAny = true;
            if (!landedOn.includes(t)) landedOn.push(t);
            let rap = 0;
            if (ranged) for (const a of t.auras) if (a.kind === 'rapTaken') rap += a.amount;
            let d = weaponBlow(caster, spell, e, w, this.rng, { ranged, apBonus: rap + (ranged ? 0 : this.enchantAp(caster, false)), combo });
            if (caster.scripts) d *= damageMult(caster, t, spell);
            if (r.crit) d *= critMult(caster, spell, 'melee');
            const dealtBlow = this.strike(caster, t, d, 'physical', spell.id, r.crit ? 'crit' : 'hit', false, r.crit, false, ranged);
            if (!ranged && !aoe && t === ts[0] && caster.auras.length) this.sweep(caster, t, dealtBlow, spell.id, r.crit);
            const blow = this.lastTaken;
            // (A weapon blow of a spell is a landed blow of the main hand: the poison on it acts.)
            if (!ranged && t.alive && !this.over) this.poisonProc(caster, t, 'main');
            if (caster.procs || t.procs || caster.scripts || t.scripts) {
              this.blow = blow;
              this.fire(caster, t, ranged ? 'rangedHit' : 'meleeHit', spell, r.crit, w.speedMs);
              this.fire(t, caster, 'hitTaken', spell, r.crit);
            }
            if (!ranged) this.meleeTaken(t, caster);
          }
          break;
        }
        case 'heal': {
          const ts = this.effectTargets(caster, e, primary, undefined, via?.holder);
          for (let j = 0; j < ts.length; j++) {
            const t = ts[j];
            if (!t.alive) continue;
            // A heal on a unit that refuses the spell (a creature's Banish on a party member: Unit::IsImmuneToSpell's school list) lands nothing.
            if (refusesSpell(caster, t, spell, this.sideOf)) { this.rec('immune', caster.id, t.id, spell.id, school); continue; }
            let amt: number;
            if (e.full) amt = t.stats.hpMax;
            else {
              let pts = spellPoints(e, spell, L, this.rng, 0, mods);
              if (caster.scripts) pts += healBonus(caster, t, spell);
              amt = healAmount(caster, spell, e, pts, false);
              if (j > 0 && e.chain) amt *= Math.pow(K.chain.heal, j);
            }
            const crit = this.rng.chance(critChance(caster, spell) / 100);
            if (crit) amt *= critMult(caster, spell, 'heal');
            // (Amplify Magic and Dampen Magic: the points of healing taken, times the heal's coefficient: Unit.cpp:7270-7300 SpellHealingBonusTaken.)
            if (t.stats.healTakenFlat && !e.full) amt = Math.max(0, amt + t.stats.healTakenFlat * coefficient(spell, e, false));
            this.healUnit(caster, t, amt, spell.id, school, crit);
            if (crit && (caster.procs || caster.scripts)) this.fire(caster, t, 'healCrit', spell, true);
          }
          break;
        }
        case 'aura': {
          const ts = this.effectTargets(caster, e, primary, spell, via?.holder);
          for (let t of ts) {
            if (!t.alive) continue;
            const hostile = t.side !== caster.side;
            if (hostile) {
              if (this.moves(caster, spell, e, t, moved, via)) continue;
              const r = this.roll(caster, t, spell, rolls);
              if (!r.ok) continue;
              if (r.reflect) t = caster;
              landedAny = true;
              if (!landedOn.includes(t)) landedOn.push(t);
              // A debuff's own flat threat (spell_threat: Sunder Armor 100, Faerie Fire, Demoralizing Shout), added on every cast that lands, a
              // refresh at full stacks too, once a target; a spell with a blow or a threat line of its own has it there (strike, `threat`).
              if (spell.threat && caster.side === 'party' && !threatened.includes(t) && !spell.effects.some((x) => x.kind === 'damage' || x.kind === 'threat' || x.kind === 'taunt')) {
                threatened.push(t);
                addThreat(t, this.credit(caster), threatOf(caster, spell, 0));
              }
            }
            this.addAura(caster, t, spell, i, e, combo);
          }
          break;
        }
        case 'energize': {
          const raw = e.amount + e.perLevel * Math.max(0, scalingLevel(spell, L) - spell.spellLevel);
          // (A talent's flat or percent on every effect: Improved Charge, Improved Bloodrage.)
          const amount = mods === NO_MODS ? raw : modded(raw, mods.ptsPct, mods.ptsFlat);
          const got = gain(caster, e.power, amount);
          if (got > 0) this.rec('energize', caster.id, caster.id, spell.id, school, Math.round(got));
          break;
        }
        case 'powerDrain':
        case 'powerBurn': {
          // CMaNGOS Spell::EffectPowerDrain / EffectPowerBurn (SpellEffects.cpp 1749-1825): only a target whose power type is the effect's loses any, the
          // lesser of the points and what it holds. A drain gives the caster `gain` times it (when the caster uses that power too, and is not the
          // target); a burn deals `gain` times it (after the caster's modifiers of op `multipleValue`) as damage of the spell's school, through
          // CalculateSpellEffectDamage: the damage bonuses done and taken and the crit, as a damage spell's (Mana Burn, Heigan's, Disrupting Shout).
          const ts = this.effectTargets(caster, e, primary, spell, via?.holder);
          for (let t of ts) {
            if (!t.alive) continue;
            if (t.side !== caster.side) {
              if (this.moves(caster, spell, e, t, moved, via)) continue;
              const r = this.roll(caster, t, spell, rolls);
              if (!r.ok) continue;
              if (r.reflect) t = caster;
              landedAny = true;
              if (!landedOn.includes(t)) landedOn.push(t);
            }
            if (!usesPower(t, e.power)) continue;
            const pts = spellPoints(e, spell, L, this.rng, combo, mods);
            const took = takePower(t, e.power, pts);
            if (took <= 0) continue;
            if (e.kind === 'powerDrain') {
              if (t !== caster && usesPower(caster, e.power)) {
                const got = gain(caster, e.power, took * e.gain);
                if (got > 0) this.rec('energize', caster.id, caster.id, spell.id, school, Math.round(got));
              }
              continue;
            }
            const magic = school !== 'physical';
            let amt = took * e.gain * (1 + mods.multiplePct / 100) * pctMult(caster.stats.damageDone, school);
            if (caster.scripts) amt *= damageMult(caster, t, spell);
            if (mods.dmgPct) amt *= 1 + mods.dmgPct / 100;
            if (t.stats.spellTakenFlat) amt = Math.max(0, amt + takenFlat(t, caster, spell, e, school, false));
            amt *= pctMult(t.stats.damageTaken, school);
            const crit = this.rng.chance(critChance(caster, spell, t) / 100);
            if (crit) amt *= critMult(caster, spell, 'spell');
            if (magic) {
              const m = mitigate(amt, school, caster, t, this.rng);
              amt = m.amount;
              if (m.partial > 0) this.rec('resist', caster.id, t.id, spell.id, school, undefined, undefined, m.partial);
            }
            const dealt = this.strike(caster, t, amt, school, spell.id, crit ? 'crit' : 'hit', false, crit, magic);
            if (caster.procs || t.procs || caster.scripts || t.scripts) {
              this.fire(caster, t, 'spellHit', spell, crit, undefined, dealt);
              this.fire(t, caster, 'hitTaken', spell, crit);
            }
          }
          break;
        }
        case 'threatPct': {
          // CMaNGOS Spell::EffectModifyThreatPercent: `unitTarget->getThreatManager().modifyThreatPercent(m_caster, pct)`: the threat between the two, both
          // ways here (the target's table on the caster when a unit of the party casts it on a foe, the caster's own table on its victim when a creature does).
          // On an area spell it is each target the area reaches, the same reach as its damage (Wrath of Ragnaros, boss_ragnaros.cpp 184-187, SpellHitTarget:
          // modifyThreatPercent(target, -100) for every target hit); a spell with no area blow stays on its one victim (Hate to Zero, Net Guard).
          const blow = spell.effects.find((x) => x.kind === 'damage' && (x.aoe || areaOf(caster, x)));
          const hit = blow ? this.effectTargets(caster, blow, primary, spell, via?.holder) : [this.pickEnemy(caster, primary)];
          const k = Math.max(0, 1 + e.pct / 100);
          for (const t of hit) {
            if (!t) continue;
            for (const [foe, id] of [[t, caster.id], [caster, t.id]] as const) {
              const v = foe.side === 'foe' ? foe.threat.get(id) : undefined;
              if (v === undefined) continue;
              foe.threat.set(id, v * k);
              if (foe.alive && !isPlayerFoe(foe)) retarget(foe, this);
            }
          }
          break;
        }
        case 'summon': {
          // A creature's summon (SUMMON_WILD, SUMMON_GUARDIAN: Frost Spectres, Shardlings, Ouro's Mounds): `n` of the creature join the caster's side at its level.
          if (e.what !== 'add') break;
          for (let k = 0; k < (e.n ?? 1); k++) this.summonAdd(caster, e.creature);
          break;
        }
        case 'combo': {
          const t = this.pickEnemy(caster, primary);
          // Classic: the points are on the target they were built on; a blow on another foe starts them over. With no foe to build on, none are gained.
          // (A blow that killed its target gives its point to the dead: they are lost with it, not moved to the next foe.)
          const slain = !!primary && primary.side !== caster.side && !primary.alive;
          if (t && !slain && (landedAny || !spell.effects.some(enemyKinds))) {
            if (caster.comboOn !== t.id) { caster.combo = 0; caster.comboOn = t.id; }
            caster.combo = Math.min(5, caster.combo + e.n);
          }
          break;
        }
        case 'taunt': {
          const t = this.pickEnemy(caster, primary);
          // creature_immunities: a creature immune to ATTACK_ME or MOD_TAUNT (Ossirian) refuses the taunt, before any roll.
          if (t && refusesTaunt(caster, t)) { this.rec('immune', caster.id, t.id, spell.id, school); break; }
          if (t && this.roll(caster, t, spell, rolls).ok) taunt(t, caster, this.now);
          break;
        }
        case 'threat': {
          if (caster.bait) {
            // Stoneclaw's pulse: every foe turns on the totem (its threat becomes the top plus the pulse, as a taunt's).
            for (const f of this.enemiesOf(caster)) if (f.alive) { addThreat(f, caster, e.amount); taunt(f, caster, this.now); }
            break;
          }
          const t = this.pickEnemy(caster, primary);
          // (A modifier over the spell's effects scales the threat it adds: Improved Voidwalker's Torment.)
          if (t) addThreat(t, caster, mods === NO_MODS ? e.amount : modded(e.amount, mods.ptsPct, mods.ptsFlat));
          break;
        }
        case 'dropThreat': {
          if (caster.side === 'party') this.feignDeath(caster, spell);
          break;
        }
        case 'resetCooldowns': {
          // Cold Snap (the frost spells of the caster's family) and Preparation (the family, CMaNGOS's RemoveSomeCooldown): every cooldown of those
          // spells, their own and their category's, is over; the spell itself keeps its own.
          const fam = e.fam ?? spell.family;
          for (const id of [...caster.cds.keys()]) {
            const s = this.content.spells[id];
            if (s && s.id !== spell.id && s.family === fam && (!e.school || s.school === e.school)) caster.cds.delete(id);
          }
          const cats = categorySchools(this.content, fam);
          for (const c of [...caster.catCds.keys()]) {
            if (c === spell.category) continue;
            const schools = cats.get(c);
            if (schools && (!e.school || schools.has(e.school))) caster.catCds.delete(c);
          }
          this.decide(caster);
          break;
        }
        case 'interrupt': {
          const t = this.pickEnemy(caster, primary);
          // (An interrupt's own mechanic refuses it alone: Kick's damage lands on a creature immune to interrupts, IsImmuneToSpellEffect.)
          if (t && t.casting && refusesEffect(caster, t, spell, e)) { this.rec('immune', caster.id, t.id, spell.id, school); break; }
          if (t && t.casting && this.roll(caster, t, spell, rolls).ok) {
            const cut = t.casting.spell;
            this.rec('interrupt', caster.id, t.id, cut.id, school);
            this.cancelCast(t);
            if (!landedOn.includes(t)) landedOn.push(t);
            // Classic: the school of the cut cast is locked for the interrupt's duration (the physical school is not), and a person
            // takes their reaction time more before casting it again (lock.ts).
            if (spell.durationMs > 0 && cut.school !== 'physical') {
              const until = this.now + spell.durationMs + lockTail(t);
              lockSchool(t, cut.school, until);
              this.lockWake(t, until);
              if (t.ranged) this.modeCheck(t);
            }
            // (Improved Counterspell, Improved Kick: their silence is a proc of a landed interrupt.)
            if (caster.procs || caster.scripts) this.fire(caster, t, 'interrupt', spell);
          }
          break;
        }
        case 'shapeshift': {
          this.shift(caster, e.form, passivesFor(this.content, e.form, caster.level, spell));
          for (const s of caster.scripts ?? []) s.script.onShift?.(this, caster, e.form, s.v, s.v2);
          break;
        }
        case 'trigger': {
          if (depth >= 1) break;
          // (Devour Magic: the companion heal only once its dispel took a buff off.)
          if (e.when === 'dispelled' && !dispelled) break;
          // (Holy Shock: the damage for a foe, the heal for a friend, by whom the cast is aimed at.)
          if ((e.when === 'enemy' || e.when === 'ally') && (e.when === 'enemy') !== (!!primary && primary.side !== caster.side)) break;
          const s = this.content.spells[e.spell];
          if (s) this.resolve(caster, s, this.triggerTarget(caster, s, primary), depth + 1, via ?? { root: spell });
          break;
        }
        case 'judgement': {
          // (A seal is the aura of a spell that names its judgement: Seal of the Crusader holds an attack power and a haste aura, no `procDamage`, and goes with both.)
          const seal = caster.auras.find((a) => a.spell.judgementSpell);
          if (!seal || depth >= 1) break;
          const js = this.content.spells[seal.spell.judgementSpell as number];
          for (const a of caster.auras.filter((x) => x.spell === seal.spell)) this.unaura(caster, a);
          this.rec('fade', caster.id, caster.id, seal.spell.id, seal.school);
          if (js) this.resolve(caster, js, this.pickEnemy(caster, primary), depth + 1);
          break;
        }
        case 'lifeTap': {
          const raw = e.amount + e.perLevel * Math.max(0, scalingLevel(spell, L) - spell.spellLevel) + (spell.bonus?.direct ?? 0) * caster.stats.sp;
          const amt = Math.min(raw, Math.max(0, caster.hp - 1));
          caster.hp -= amt;
          // (A modifier over the spell's effects, Improved Life Tap's, changes the mana it gives, not the life it costs.)
          const got = gain(caster, 'mana', mods === NO_MODS ? amt : modded(amt, mods.ptsPct, mods.ptsFlat));
          this.rec('gain', caster.id, caster.id, spell.id, school, Math.round(got));
          break;
        }
        case 'petTap': {
          // Dark Pact: the mana comes out of the caster's pet, whatever it holds up to the spell's number, and goes to the caster.
          const pet = [...this.units.values()].find((u) => u.owner === caster.id && u.kind === 'pet' && u.alive && u.manaMax > 0);
          if (!pet) break;
          const raw = e.amount + e.perLevel * Math.max(0, scalingLevel(spell, L) - spell.spellLevel) + (spell.bonus?.direct ?? 0) * caster.stats.sp;
          const taken = Math.min(mods === NO_MODS ? raw : modded(raw, mods.ptsPct, mods.ptsFlat), pet.mana);
          pet.mana -= taken;
          const got = gain(caster, 'mana', taken);
          this.rec('gain', caster.id, caster.id, spell.id, school, Math.round(got));
          break;
        }
        case 'extraAttacks': {
          const t = this.pickEnemy(caster, primary);
          for (let n = 0; n < e.n && t && t.alive; n++) this.whiteSwing(caster, t, 'main', true);
          break;
        }
        case 'weaponEnchant': {
          // (The talents that name the enchant's companion spell change its numbers: Elemental Weapons on an imbue, Improved Weapon Totems on a totem's, the totem's own mods being its owner's.)
          const num = enchantNumbers(caster, e, (e.ap ?? 0) + (e.apPerLevel ?? 0) * Math.max(0, scalingLevel(spell, L) - spell.spellLevel));
          const en: NonNullable<Unit['enchant']> = { ap: num.ap, extraAttacks: e.proc?.extraAttacks ?? 0, chance: e.proc?.chance ?? 100, damagePct: num.damagePct, school: e.proc?.school ?? 'fire', spell: spell.id };
          // (An imbue that casts a spell of its own on its blows: Frostbrand's, by ppm or by the weapon-speed rule.)
          const procSpell = e.proc?.spell !== undefined ? this.content.spells[e.proc.spell] : undefined;
          if (procSpell) en.proc = { spell: procSpell, ppm: e.proc?.ppm, perSec: e.proc?.perSec, chance: e.proc?.ppm || e.proc?.perSec ? undefined : e.proc?.chance };
          if (!e.target) { caster.enchant = en; break; }
          // A totem's enchant (Windfury, Flametongue): on the melee weapon of every party member, in place of their own imbue while it stands.
          for (const u of this.effectTargets(caster, e, primary, undefined, via?.holder)) {
            if (!u.alive || u.kind === 'pet' || !u.stats.mainHand) continue;
            if (u.enchant && !u.enchant.by) u.imbue = u.enchant;
            u.enchant = { ...en, by: caster.id };
          }
          break;
        }
        case 'dispel': {
          for (const t of this.effectTargets(caster, e, primary, spell, via?.holder)) if (t.alive && this.dispel(caster, t, e) > 0) dispelled = true;
          break;
        }
        case 'selfKill': {
          // The caster dies by its own spell (INSTAKILL on itself: Sacrifice, once its absorb is on its master). No killer is credited: it is nobody's kill.
          this.fall(caster, null);
          break;
        }
        case 'resurrect': {
          if (primary) this.revive(caster, primary, spell, e);
          break;
        }
      }
      if (this.over) return;
    }
    if (precast && precastOn) {
      for (const id of precast) {
        const pre = this.content.spells[id];
        if (pre) this.resolve(caster, pre, precastOn, depth + 1);
      }
    }
    // The scripts' word for each foe the cast landed on, its effects played on all of them.
    if (landedOn.length && !this.inProc && caster.scripts) {
      for (const t of landedOn) for (const s of caster.scripts) s.script.onLand?.(this, caster, spell, t, s.v, s.v2);
      if (this.over) return;
    }
    // Classic (Spell.cpp): a finisher that missed, or was dodged or parried, keeps its points; one that landed (or a self-buff) spends them.
    if (spell.comboReq && (landedAny || !spell.effects.some(enemyKinds))) { caster.combo = 0; caster.comboOn = null; }
    // (Power Word: Shield's Weakened Soul; Sacrifice's absorb, on the master of the demon that dies by it, lays none.)
    if (spell.effects.some((x) => x.kind === 'aura' && x.aura === 'absorb' && x.target !== 'self' && x.target !== 'owner')) {
      const t = primary && primary.side === caster.side ? primary : caster;
      t.locks.set('weakened', this.now + K.conditions.weakenedSoulMs);
    }
    if (depth === 0) this.stackBase = null;
    // The charged modifiers the spell used are spent with it (Presence of Mind, Clearcasting, Inner Focus).
    if (charged) this.spendCharges(caster, charged);
    // The scripts' word after the cast, its combo points spent (Ruthlessness adds one back).
    if (depth === 0 && !this.inProc && caster.scripts && !this.over) {
      const landed = landedAny || !spell.effects.some(enemyKinds);
      for (const s of caster.scripts) s.script.afterCast?.(this, caster, spell, primary, landed, s.v, s.v2);
    }
  }

  /**
   * A cast has used the `spellMod` auras on it (mods.ts `modAurasOn`, read when the resolution began): each with charges loses one, and goes (a `fade` record) when none is left;
   * one with no charges lasts its time. Called when the spell is resolved (an instant cast at once, a timed one at its end: the cost and the cast time were read when it began).
   */
  private spendCharges(caster: Unit, used: ReadonlyArray<{ a: Aura; until: number }>): void {
    for (const { a, until } of used) {
      // (One that was granted again during the cast, Nature's Grace on its own crit, has a new end: it is the next cast's.)
      if (a.charges === undefined || a.until !== until) continue;
      a.charges--;
      if (a.charges > 0) continue;
      this.unaura(caster, a);
      this.rec('fade', a.by, caster.id, a.id, a.school);
    }
    refresh(caster);
  }

  /* ---------- the talents' procs ---------- */

  /**
   * Something happened to `by` (mods.ts `ProcEvent`): its talents' procs are rolled, then its scripts told. A proc fires when its event is `ev` (or
   * `ev`'s critical form, when `crit`), the spell that caused the event is one it listens to (`fam` and `mask`), its internal cooldown is over and
   * a roll on the proc stream (`procRng`, never the fight's own) is under its chance (`ppm` procs per minute: the weapon's speed gives the chance).
   * It casts its spell as `poisonProc` does a poison's (`resolve` at depth 1: no cost, no cooldown, no cast time), on the unit the spell's effects
   * aim at (`to` for a harmful one, `by` otherwise), and what a proc casts does not proc again. Nothing is drawn for a unit with no matching proc.
   */
  fire(by: Unit, to: Unit, ev: ProcEvent, spell?: SpellDef, crit = false, speedMs?: number, dealt?: number): void {
    if (!by.alive || this.over || this.inProc) return;
    // A melee blow spends one charge of the unit's charged melee auras (Enrage's damage, Flurry's haste: Classic's ProcCharges), before the procs of this very blow lay new ones.
    if (ev === 'meleeHit') this.spendBlowCharges(by);
    const procs = by.procs;
    if (procs) {
      const critEv = CRIT_FORM[ev];
      for (const p of procs) {
        if (p.on !== ev && !(crit && p.on === critEv)) continue;
        if (p.fam !== undefined && !(spell && p.mask !== undefined && matches(p.fam, p.mask, spell))) continue;
        if (p.readyAt > this.now) continue;
        if (p.forms && (p.forms & FORM_BITS[by.form]) === 0) continue;
        const pct = p.ppm > 0 ? ppmChance(p.ppm, speedMs ?? (ev === 'rangedHit' || ev === 'rangedCrit' ? by.stats.ranged?.speedMs : by.stats.mainHand?.speedMs) ?? 2000) : p.chance;
        if (!this.procRng.chance(pct / 100)) continue;
        if (p.cdMs > 0) p.readyAt = this.now + p.cdMs;
        // (A spell for an ally lands on the one the event was on when that is one of the unit's side: Ancestral Fortitude on the healed, Healing Way on the Healing Wave's target.)
        const friend = p.spell.effects.some((x) => x.kind === 'aura' && x.target === 'ally') && to.side === by.side && to.alive;
        const target = p.spell.effects.some(enemyKinds) ? (to.side !== by.side && to.alive ? to : this.pickEnemy(by, to)) : friend ? to : by;
        if (target) this.cast(by, p.spell, target);
        if (!by.alive || this.over) return;
      }
    }
    for (const s of by.scripts ?? []) s.script.onEvent?.(this, by, to, ev, spell, crit, s.v, s.v2, dealt);
  }

  /** A charged immunity (Fear Ward) that refused `spell` on `t` is one use shorter, and goes with its last; its priest is woken to lay it again. */
  private spendWard(caster: Unit, t: Unit, spell: SpellDef, e?: Extract<SpellEffectDef, { kind: 'aura' }>): void {
    const a = chargedWard(caster, t, spell, this.sideOf, e);
    if (!a || a.charges === undefined) return;
    if (--a.charges > 0) return;
    this.unaura(t, a);
    this.rec('ward', a.by, t.id, a.id, a.school);
    refresh(t);
  }

  /** A blow `to` blocked: each charged block aura on it (Shield Block, ProcCharges 1: CMaNGOS's block proc) is one use shorter, and goes with its last. */
  private spendBlockCharge(to: Unit): void {
    let spent = false;
    for (const a of [...to.auras]) {
      if (a.kind !== 'block' || a.charges === undefined) continue;
      spent = true;
      if (--a.charges > 0) continue;
      this.unaura(to, a);
      this.rec('fade', a.by, to.id, a.id, a.school);
    }
    if (spent) refresh(to);
  }

  /**
   * A melee blow of `by` landed: each charged aura of a damage or haste kind (`Aura.charges`, from the dump's ProcCharges of a melee proc: Enrage, Flurry) loses
   * a charge and goes with its last (a `fade` record); the units' stats are read again.
   */
  private spendBlowCharges(by: Unit): void {
    let spent = false;
    for (const a of [...by.auras]) {
      if (a.charges === undefined || (a.kind !== 'damageDonePct' && a.kind !== 'haste')) continue;
      spent = true;
      if (--a.charges > 0) continue;
      this.unaura(by, a);
      this.rec('fade', a.by, by.id, a.id, a.school);
    }
    if (spent) refresh(by);
  }

  /**
   * Sweeping Strikes (aura `sweeping`, its charges the blows left): a melee blow that landed also strikes another living foe, which is no sheep, for the
   * damage it dealt (CMaNGOS UnitAuraProcHandler: the triggered 12723 takes the blow's damage). With no other foe the charge is kept.
   */
  private sweep(by: Unit, target: Unit, dealt: number, spellId: number, crit: boolean): void {
    if (dealt <= 0 || !by.alive || this.over) return;
    const a = by.auras.find((x) => x.kind === 'sweeping' && (x.charges ?? 1) > 0);
    if (!a) return;
    const other = this.enemiesOf(by).find((x) => x.alive && x !== target && !crowdOf(x));
    if (!other) return;
    this.strike(by, other, dealt, 'physical', spellId, crit ? 'crit' : 'hit', false, crit, true);
    if (a.charges !== undefined && --a.charges <= 0) {
      this.unaura(by, a);
      this.rec('fade', a.by, by.id, a.id, a.school);
      refresh(by);
    }
  }

  /** `Fight.scriptBlow`: a script's own blow, final in amount (see types.ts). */
  scriptBlow(by: Unit, to: Unit, amount: number, school: School, spellId: number): void {
    if (!by.alive || !to.alive || amount <= 0) return;
    this.strike(by, to, amount, school, spellId, 'hit', false, false, true);
  }

  /** `Fight.splitTo`: a share of a blow another unit took, dealt as it stands (`done`: nothing of the victim's mitigation applies again). */
  splitTo(to: Unit, by: Unit, amount: number, school: School, spellId: number): void {
    this.strike(by, to, amount, school, spellId, 'hit', false, false, true);
  }

  /** `Fight.encounterAt`: an encounter script's timer (boss-scripts/index.ts). */
  encounterAt(at: number, key: number, unit: Unit): void {
    this.sched(Math.max(at, this.now), 'encounter', unit, { n: key });
  }

  /** `Fight.wipeThreat`: every unit's threat on `foe` to 0 (CMaNGOS DoResetThreat), the foe picks its victim again. */
  wipeThreat(foe: Unit): void {
    for (const id of foe.threat.keys()) foe.threat.set(id, 0);
    if (foe.alive && !isPlayerFoe(foe)) retarget(foe, this);
  }

  /** `Fight.scaleThreat`: `unit`'s threat on `foe` changes by `pct` percent (CMaNGOS modifyThreatPercent; -100 clears it), the foe picks its victim again. */
  scaleThreat(foe: Unit, unit: Unit, pct: number): void {
    const t = foe.threat.get(unit.id);
    if (t === undefined) return;
    foe.threat.set(unit.id, Math.max(0, t * (1 + pct / 100)));
    if (foe.alive && !isPlayerFoe(foe)) retarget(foe, this);
  }

  /** `Fight.setLife`: a script's life with no blow; at 0 the unit falls. */
  setLife(u: Unit, hp: number, by: Unit | null): void {
    if (!u.alive || this.over) return;
    u.hp = Math.min(u.stats.hpMax, hp);
    if (u.hp <= 0) this.fall(u, by);
  }

  /**
   * `Fight.dismiss`: the unit leaves the fight with no fall: no record, no kill, no death script (a Deathknight Understudy a priest takes over is
   * replaced by a unit of the raid's side). Its casts, auras and threat go; nobody aims at it again.
   */
  dismiss(u: Unit): void {
    if (!u.alive || this.over) return;
    this.cancelCast(u);
    u.alive = false;
    u.hp = 0;
    u.queuedSwing = null;
    u.auras.length = 0;
    u.dirty = true;
    for (const f of this.foes) f.threat.delete(u.id);
  }

  /**
   * `Fight.retreat`. The casts are the kit's instant spells, under the checks a cast by hand makes (ready, not blocked, paid for): the first
   * root or slow that lands on a foe, then the first threat drop or speed (`breakOff`). A unit stunned as it breaks off casts none. The unit is
   * held for the run; 'leave' is scheduled before the hold so that it comes first at the run's end, before the unit could act again.
   */
  retreat(u: Unit, runMs: number): void {
    if (!u.alive || this.over || u.runUntil !== undefined) return;
    const held = u.stunnedUntil > this.now;
    u.runUntil = this.now + runMs;
    this.sched(u.runUntil, 'leave', u);
    u.queuedSwing = null;
    this.hold(u, u.runUntil);
    u.breakingOff = { tried: new Set(), slowed: false, escaped: false };
    if (!held) this.breakOff(u);
  }

  /**
   * One go at the kit, at the break-off and again each time the global cooldown ends during the run: while nothing has slowed a foe, the next
   * root or slow not cast yet (one that was resisted, or hit nobody, leaves the next its turn), then the escape if it has not been cast.
   */
  private breakOff(u: Unit): void {
    const run = u.breakingOff;
    if (!run || !u.alive || this.over || (u.runUntil ?? 0) <= this.now) return;
    if (u.auras.some((a) => (a.kind === 'stun' || a.kind === 'fear') && a.until > this.now)) return;
    const ready = (spell: SpellDef): boolean => readyAt(u, spell, this.now) <= this.now && canCast(u, spell, this);
    const kit = u.kit ?? [];
    const slows = kit.filter((r) => ['root', 'slow'].includes(retreatKind(r.spell) as string));
    const escapes = kit.filter((r) => ['drop', 'speed'].includes(retreatKind(r.spell) as string));
    const target = this.foes.find((f) => f.alive && f.target === u.id) ?? this.foes.find((f) => f.alive);
    for (const r of slows) {
      if (run.slowed || !target || run.tried.has(r.spell.id) || !ready(r.spell)) continue;
      run.tried.add(r.spell.id);
      this.startCast(u, r.spell, target);
      for (const f of this.foes) {
        if (!f.alive || !f.auras.some((a) => (a.kind === 'root' || a.kind === 'slow') && a.by === u.id && a.spell === r.spell && a.until > this.now)) continue;
        this.rec('retreat', u.id, f.id, r.spell.id, r.spell.school);
        run.slowed = true;
      }
      // (A spell off the global cooldown that did nothing leaves the next one this same go.)
      if (this.over || u.gcdUntil > this.now) break;
    }
    const escape = run.escaped ? undefined : escapes.find((r) => ready(r.spell));
    if (escape && !this.over) {
      run.escaped = true;
      this.startCast(u, escape.spell, u);
    }
    const left = (!run.slowed && slows.some((r) => !run.tried.has(r.spell.id))) || (!run.escaped && escapes.length > 0);
    if (left && !this.over && u.gcdUntil > this.now && u.gcdUntil < (u.runUntil as number)) this.sched(u.gcdUntil, 'breakOff', u);
  }

  /** A unit that ran is out of the fight, alive: as `dismiss`, but it keeps its life; its pets go with it. */
  private leave(u: Unit): void {
    const gone = [u, ...this.party.filter((p) => p.alive && p.owner === u.id && p.kind === 'pet')];
    for (const x of gone) {
      this.cancelCast(x);
      x.alive = false;
      x.left = true;
      x.meter.activeMs = this.now;
      x.queuedSwing = null;
      x.auras.length = 0;
      x.dirty = true;
      for (const f of this.foes) f.threat.delete(x.id);
    }
    this.rec('leave', u.id, u.id, 0, 'physical');
    this.judge();
    if (this.over) { this.settle(); return; }
    for (const f of this.foes) if (f.alive && gone.some((x) => x.id === f.target)) retarget(f, this);
  }

  /** `Fight.hold`: no action until `until` (the stun's clock, no aura); the unit looks at its bar again then. */
  hold(u: Unit, until: number): void {
    if (!u.alive || until <= u.stunnedUntil) return;
    this.cancelCast(u);
    u.stunnedUntil = until;
    this.sched(until, 'stunEnd', u);
  }

  /** `Fight.summon`: a script's adds, the spells' rule (summonAdd). */
  summon(caster: Unit, creature: string, n: number, level?: number): void {
    if (this.over) return;
    for (let k = 0; k < n; k++) this.summonAdd(caster, creature, level);
  }

  /** `Fight.keepAway`: the away state of a boss with `awayMs`, with no end but `bringIn`'s. */
  keepAway(u: Unit): void {
    if (!u.alive || this.over) return;
    u.away = true;
    u.awayUntil = AWAY_FOR_GOOD;
    u.stunnedUntil = Math.max(u.stunnedUntil, AWAY_FOR_GOOD);
  }

  /** `Fight.bringIn`: the away unit stands in the fight (awayEnd), its list's timers drawn anew from now. */
  bringIn(u: Unit): void {
    if (!u.alive || this.over || !u.away) return;
    u.awayUntil = this.now;
    u.stunnedUntil = this.now;
    this.awayEnd(u);
    const casts = u.ai?.casts;
    if (casts) {
      for (const e of casts) e.ready = false;
      for (const t of aiTimers(u, this.rng)) this.sched(this.now + t.in, 'aiReady', u, { n: t.idx });
    }
    this.decide(u);
  }

  /** `Fight.layAuras`: every aura effect of a script's spell, at its own fixed points. */
  layAuras(by: Unit, spell: SpellDef, to: Unit): void {
    if (!to.alive || this.over) return;
    spell.effects.forEach((e, idx) => {
      if (e.kind === 'aura') this.addAura(by, to, spell, idx, { ...e, max: e.min, perLevel: 0, perCombo: 0 }, 0);
    });
  }

  /** `Fight.meleeOff`: a creature's white blows end (onSwing reads it), its casts go on. */
  meleeOff(u: Unit): void {
    if (u.kind === 'mob') u.autoMelee = false;
  }

  /**
   * `Fight.meleeOn`: undoes `meleeOff`, the creature's white-blow chains start again as a first swing's, hand by hand. Nothing when its melee
   * was on. A hand whose swing is still queued (`meleeOff` then `meleeOn` before it fired) just goes on: only a hand whose chain ended
   * starts a new one, so the creature never swings from two chains of a hand.
   */
  meleeOn(u: Unit): void {
    if (u.kind !== 'mob' || u.autoMelee) return;
    u.autoMelee = true;
    const ended = this.chainsEnded.get(u);
    this.chainsEnded.delete(u);
    if (!ended || !u.alive || u.idle || this.over) return;
    // Each hand whose chain ended starts anew; a hand whose swing is still queued just goes on (so a chain never doubles, nor is lost).
    const st = u.stats;
    const first = this.now + this.rng.range(K.firstSwingMs[0], K.firstSwingMs[1]);
    if (ended.has('main') && st.mainHand) { u.swingAt = first; this.sched(u.swingAt, 'swing', u); }
    if (ended.has('off') && st.offHand) {
      u.offSwingAt = first + st.offHand.speedMs / 2;
      this.sched(u.offSwingAt, 'offSwing', u);
    }
  }

  /** `Fight.removeAura`: the auras of a spell off a unit. */
  removeAura(u: Unit, spellId: number): void {
    const gone = u.auras.filter((a) => a.id === spellId);
    if (!gone.length) return;
    for (const a of gone) this.endAura(u, a);
  }

  /** `Fight.layAura`: the spell's first aura effect on `to`, `points` its value, no roll (see types.ts); `addAura` reads a fixed value as the effect's own, so nothing is drawn. */
  layAura(by: Unit, spell: SpellDef, to: Unit, points: number, forMs?: number): void {
    if (!to.alive || this.over) return;
    const idx = spell.effects.findIndex((x) => x.kind === 'aura');
    const e = spell.effects[idx];
    if (!e || e.kind !== 'aura') return;
    this.addAura(by, to, spell, idx, { ...e, min: points, max: points, perLevel: 0, perCombo: 0 }, 0, forMs);
  }

  /**
   * A landed melee blow on `holder`: its armor's melee-taken trigger (Frost Armor's Chilled, `K.meleeTakenTriggers`) casts its spell on the
   * attacker at the effect's chance (plus the talents' `procChance`), rolled on the proc stream.
   */
  private meleeTaken(holder: Unit, attacker: Unit): void {
    if (!holder.alive || !attacker.alive || this.over) return;
    const T = K.meleeTakenTriggers;
    for (const a of holder.auras) {
      if (a.kind !== 'procTrigger' || !(T.lines.includes(a.spell.line ?? '') || T.lines.includes(enOf(a.spell)))) continue;
      const e = a.spell.effects[a.effect] as { spell?: number; chance?: number; procFlags?: number };
      if (!e.spell || ((e.procFlags ?? 0) & T.procMask) === 0) continue;
      const trig = this.content.spells[e.spell];
      if (!trig || !attacker.alive) continue;
      // (A sure proc, the armor's 100 %, draws nothing: the proc stream stays the talents' own.)
      const pct = ((e.chance ?? 0) + modsOf(holder, a.spell).procChance) / 100;
      if (pct >= 1 || this.procRng.chance(pct)) this.trigger(holder, trig, attacker);
    }
  }

  /**
   * `Fight.trigger`: a spell cast as a proc is (see `fire`). `points`: the amount of the spell's damage over time, per tick, in place of the
   * spell's own (no spell power, no damage modifier of the caster's: Ignite is a share of the crit that set it off). On a spell with a direct damage
   * effect, `points` are that blow's final amount instead (no spell power, no crit; the victim's resistance and absorbs still apply: Horsemen's Mark).
   */
  trigger(by: Unit, spell: SpellDef, target: Unit | null, points?: number): void {
    const was = this.forced;
    this.forced = points;
    try {
      this.cast(by, spell, target);
    } finally {
      this.forced = was;
    }
  }

  private cast(by: Unit, spell: SpellDef, target: Unit | null): void {
    this.inProc++;
    try {
      this.resolve(by, spell, target, 1);
    } finally {
      this.inProc--;
    }
  }

  /**
   * A Rebirth lands: `t` stands with the rank's life and mana (a rage unit at no rage), its
   * buffs lost in its death (the others' rotations put them back; its posture is its own, and the standing totems' are on it
   * again). What it was doing died with it: the blows and the regen of its old chains are taken off the clock before new ones
   * start. A shaman's totems that ended while it lay dead are planted again. The foes come back to it by threat alone.
   */
  private revive(by: Unit, t: Unit, spell: SpellDef, e: Extract<SpellEffectDef, { kind: 'resurrect' }>): void {
    if (t.alive || t.left || t.side !== 'party') return;
    this.stand(by, t, spell, e.hp, e.mana);
  }

  /** Whether a unit may act (its own cast, rotation and wake): standing, or a spirit of Redemption still in his window. The rest of the engine reads `alive`, so he stays down for it. */
  acts(u: Unit): boolean {
    return u.alive || (u.spirit ?? 0) > this.now;
  }

  /** The spell the spirit's buff shows: the talent's rank spell is a passive the world's spells lack, so a copy of the world's first spell stands for it (name, icon and length are the talent's). */
  private get spiritSpell(): SpellDef {
    if (this._spiritSpell) return this._spiritSpell;
    const talent = Object.values(this.content.talents).find((t) => enOf(t) === 'Spirit of Redemption');
    const base = Object.values(this.content.spells)[0];
    if (!talent || !base) throw new Error('Spirit of Redemption: the world has no such talent');
    this._spiritSpell = { ...base, id: talent.ranks[0], name: talent.name, line: talent.name, rank: 0, icon: talent.icon, school: 'holy', effects: [], durationMs: K.spiritOfRedemptionMs, cooldownMs: 0, castMs: 0, gcdMs: 0, cost: 0, costPct: 0, triggers: undefined } as SpellDef;
    return this._spiritSpell;
  }
  private _spiritSpell: SpellDef | null = null;

  private spiritAura(u: Unit): Aura {
    const spell = this.spiritSpell;
    return { id: spell.id, kind: 'spirit', key: `${spell.line}|0|spirit`, by: u.id, target: u.id, until: u.spirit ?? 0, amount: 0, school: 'holy', stacks: 1, spell, effect: 0 };
  }

  /** The spirit's time is up: he dies as he fell (the fall's log line again), and a Soulstone he held starts to rise. */
  private onSpiritEnd(u: Unit, until: number, stone?: Aura): void {
    if (u.spirit !== until) return;
    u.spirit = undefined;
    this.cancelCast(u);
    u.queuedSwing = null;
    // Clears every aura, not only the spirit's: nothing can land on a spirit, so none else is there.
    u.auras.length = 0;
    u.dirty = true;
    if (this.over) return;
    this.rec('spiritEnd', u.id, u.id, 0, 'physical');
    if (stone) {
      u.rising = true;
      this.rec('stone', u.id, u.id, stone.id, stone.school, K.soulstoneMs);
      this.sched(this.now + K.soulstoneMs, 'stoneRise', u, { aura: stone });
    }
  }

  /** A Soulstone's holder stands by themselves, with the stone's life and mana (`amount`, `misc`), unless the fight is over. */
  private onStoneRise(t: Unit, stone: Aura): void {
    t.rising = false;
    if (this.over || t.alive) return;
    this.stand(t, t, stone.spell, stone.amount, stone.misc ?? 0);
  }

  /** A fallen unit stands again (see revive), with this life and mana. */
  private stand(by: Unit, t: Unit, spell: SpellDef, hp: number, mana: number): void {
    this.heap.pull((x) => x.unit === t && (x.kind === 'swing' || x.kind === 'offSwing' || x.kind === 'rangedSwing' || x.kind === 'regen' || x.kind === 'wake'));
    t.alive = true;
    if (t.spirit) { t.spirit = undefined; t.auras = t.auras.filter((a) => a.kind !== 'spirit'); }
    if (isHidden(t.form)) applyForm(t, afterHiding(t.form));
    // (Its form's aura was lost with its auras when it fell; the form's passives are its own, applyForm's.)
    this.formSpells(t, t.form, true);
    t.dirty = true;
    refresh(t);
    t.hp = Math.min(hp, t.stats.hpMax);
    if (t.manaMax > 0) t.mana = Math.min(mana, t.manaMax);
    t.pow = t.power === 'energy' ? t.powMax : 0;
    t.combo = 0;
    t.comboOn = null;
    t.stunnedUntil = 0;
    t.gcdUntil = this.now;
    t.wakeAt = Infinity;
    this.rec('rez', by.id, t.id, spell.id, spell.school, Math.round(t.hp));
    this.swingAgain(t);
    this.sched(this.now + K.regenMs, 'regen', t);
    const post = t.posture;
    if (post && !post.effects.some((x) => x.kind === 'shapeshift' || x.kind === 'summon')) this.resolve(t, post, t, 0);
    this.underTotems(t);
    for (const d of t.totemDrops ?? []) if (!this.totems.some((x) => x.owner === t.id && x.totemElement === d.element)) this.drop(t, d);
    this.onRez?.(t, by, spell);
    this.decide(t);
  }

  /**
   * A dispel on `t`: up to `e.n` harmful spells (cast by a unit of the other side) whose dispel type is `e.type` (poison, disease…),
   * or, for a mechanic, whose aura is that of a fear (Tremor Totem's charm and sleep have no aura in the engine: nothing to
   * remove). A spell comes off whole (all its effects), with a `fade` record from the dispeller. A fear that goes releases the stun
   * it holds: the unit acts again at once.
   */
  private dispel(caster: Unit, t: Unit, e: Extract<SpellEffectDef, { kind: 'dispel' }>): number {
    let left = e.n;
    let freed = false;
    let unrooted = false;
    for (const a of [...t.auras]) {
      if (left <= 0) break;
      if (!t.auras.includes(a)) continue;
      const by = this.units.get(a.by);
      // (An enrage is the foe's own, a Frenzy it cast on itself: a Tranquilizing Shot takes it off whoever laid it. Every other type, on a friend, is an enemy's harm:
      // on an enemy, a dispel of magic (Devour Magic) takes off the buffs its own side laid on it, as CMaNGOS's EffectDispel does of a hostile target's positive auras.)
      const hostile = t.side !== caster.side;
      if (!by || (e.type !== 'enrage' && (by.side === t.side) !== hostile)) continue;
      // (A mechanic's dispel: Tremor Totem's fear; Escape Artist's root and snare, the slows being the `slow` aura.)
      if (!(e.type ? a.spell.dispel === e.type : (e.mechanic === 'fear' && a.kind === 'fear') || (e.mechanic === 'root' && a.kind === 'root') || (e.mechanic === 'snare' && a.kind === 'slow'))) continue;
      for (const x of t.auras.filter((y) => y.spell === a.spell && y.by === a.by)) {
        this.unaura(t, x);
        if (x.kind === 'stun' || x.kind === 'fear') freed = true;
        if (x.kind === 'root') unrooted = true;
      }
      this.rec('fade', caster.id, t.id, a.id, a.school);
      left--;
    }
    refresh(t);
    if (unrooted && t.ranged) this.modeCheck(t);
    if (freed) this.releaseStun(t);
    return e.n - left;
  }

  /**
   * A blow got through to `t`: the auras that end on damage (AuraInterruptFlags & 2: Polymorph's stun, Miring Mud's root) come off, with a
   * `fade` record the screen reads (the sheep turns back where it stands), and the unit acts again at once. Another stun (Hammer of
   * Justice) stays, and so does a root without the flag.
   * The dump (spell_template, read for #246): Frost Nova (122) and Entangling Roots (339) have AuraInterruptFlags 0, ProcCharges 0 and no
   * spell_proc_event row, so they hold their full duration (no chance roll); only the flag breaks a root, as Unit::DealDamage does.
   */
  private breakOnDamage(t: Unit): void {
    let freed = false;
    let unrooted = false;
    for (const a of [...t.auras]) {
      if (!a.spell.breaksOnDamage || (a.kind !== 'stun' && a.kind !== 'fear' && a.kind !== 'root')) continue;
      this.unaura(t, a);
      this.rec('fade', a.by, t.id, a.id, a.school);
      if (a.kind === 'root') unrooted = true;
      else freed = true;
    }
    if (!freed && !unrooted) return;
    refresh(t);
    if (unrooted && t.ranged) this.modeCheck(t);
    if (!freed) return;
    this.releaseStun(t);
    if (t.ai?.casts) this.aiAct(t);
  }

  /**
   * A stun or fear came off early: the unit's lock is the latest of those left. Free of it, the white-blow chains that were
   * blocked until the old end (queued exactly at it) start again now, and the unit looks at its rotation.
   */
  private releaseStun(t: Unit): void {
    let until = 0;
    let fearEnd = 0;
    for (const a of t.auras) {
      if (a.kind !== 'stun' && a.kind !== 'fear') continue;
      if (t.kind === 'mob' && a.kind === 'fear') { if (a.until > fearEnd) fearEnd = a.until; } else if (a.until > until) until = a.until;
    }
    // A monster's fear is its run (startFlee): with none left it comes back now; with one left the run keeps that one's end.
    if (t.kind === 'mob' && t.fleeFrom !== undefined && !t.fled && fearEnd <= this.now) this.endFlee(t);
    // (A runner stays held to the end of its run.)
    if (t.side === 'party' && (t.runUntil ?? 0) > this.now) until = Math.max(until, t.runUntil as number);
    if (until > this.now) { t.stunnedUntil = until; return; }
    const old = t.stunnedUntil;
    t.stunnedUntil = 0;
    const waiting = this.heap.pull((x) => x.unit === t && x.at === old && (x.kind === 'swing' || x.kind === 'offSwing' || x.kind === 'rangedSwing'));
    for (const x of waiting) this.sched(this.now, x.kind, t);
    this.decide(t);
  }

  /** Heals `t` by `amt`, records the part that went over, feeds the meters and the healer's threat. Returns what was healed. */
  private healUnit(by: Unit, t: Unit, amt: number, spellId: number, school: School, crit = false): number {
    // A healing-taken aura (Mortal Strike: -50 %) changes every heal the unit receives: heals, hots, potions and leeches alike.
    let cut = 0;
    for (const a of t.auras) {
      if (a.kind !== 'healingTakenPct') continue;
      // One that carries a `mod` counts only for its caster's heals the mod's mask meets (Healing Way: the shaman's own Healing Wave).
      const mod = (a.spell.effects[a.effect] as { mod?: { fam: number; mask: string } } | undefined)?.mod;
      if (mod) {
        const heal = this.content.spells[spellId];
        if (a.by !== by.id || !heal || !matches(mod.fam, BigInt(mod.mask), heal)) continue;
      }
      cut += a.amount * (mod && this.stackBase ? this.stackBase.get(a) ?? 0 : a.stacks);
    }
    if (cut) amt *= Math.max(0, 1 + cut / 100);
    const room = Math.max(0, t.stats.hpMax - t.hp);
    const real = Math.min(room, amt);
    const over = amt - real;
    t.hp += real;
    const cr = this.credit(by);
    cr.meter.healed += real;
    cr.meter.overheal += over;
    let ms = cr.meter.bySpell.get(spellId);
    if (!ms) { ms = { n: 0, amount: 0, crits: 0 }; cr.meter.bySpell.set(spellId, ms); }
    ms.n++;
    ms.amount += real;
    if (crit) ms.crits++;
    this.rec('heal', by.id, t.id, spellId, school, Math.round(real), Math.round(over));
    if (by.side === 'party' && real > 0) {
      const foes = this.foes.filter((f) => f.alive);
      // (A talent's threat modifier on the heal's spell: Healing Grace.)
      const spell = this.content.spells[spellId];
      const k = spell ? 1 + modsOf(cr, spell).threatPct / 100 : 1;
      for (const f of foes) addThreat(f, cr, (real * K.threat.healMult * k) / foes.length);
    }
    return real;
  }

  private addAura(caster: Unit, t: Unit, spell: SpellDef, idx: number, e: Extract<SpellEffectDef, { kind: 'aura' }>, combo: number, forMs?: number): void {
    const now = this.now;
    // An immunity of the holder that covers this aura (a school, a mechanic, an aura kind, a dispel type): the aura is refused.
    if (refusesAura(caster, t, spell, e, this.sideOf)) { this.rec('immune', caster.id, t.id, spell.id, e.school ?? spell.school); this.spendWard(caster, t, spell, e); return; }
    // A harmful aura of a mechanic the holder resists (Hardiness, a racial or a talent: `stats.mechResist`) is rolled on a derived stream and, resisted, is not laid.
    const mechId = e.mech ?? spell.mech;
    const resistPct = mechId !== undefined && hostile(caster, t) ? t.stats.mechResist?.[mechId] : undefined;
    if (resistPct && this.resistRng.chance(resistPct / 100)) { this.rec('resist', caster.id, t.id, spell.id, e.school ?? spell.school); return; }
    const periodic = (e.periodMs ?? 0) > 0 && (e.aura === 'dot' || e.aura === 'hot' || e.aura === 'periodicTrigger' || e.aura === 'manaRegen' || e.aura === 'manaLeech');
    const mods = modsOf(caster, spell);
    let amount = spellPoints(e, spell, caster.level, this.rng, combo, mods);
    if (e.aura === 'dot' && this.forced !== undefined) amount = this.forced;
    else if (e.aura === 'dot') amount = spellDamage(caster, t, spell, e, amount, e.school ?? spell.school, true);
    else if (e.aura === 'hot') amount = healAmount(caster, spell, e, amount, true);
    // (Mana Shield: half of the spell power of its school; any other absorb: the healing power's share of its coefficient. damage.ts absorbBonus.)
    else if (e.aura === 'absorb') amount += absorbBonus(caster, spell, e);
    else if (mods !== NO_MODS && OWN_STAT_AURAS.has(e.aura)) amount = modded(amount, mods.auraValPct, mods.auraValFlat);
    if (caster.kind === 'mob' && e.aura === 'dot') amount *= K.creature.spellK;
    // Berserking: the dump's haste at full life, more as the caster's life falls (CMaNGOS's script; CONFIG.racials.berserking, to check).
    if (spell.racial && spell.line === 'Berserking' && (e.aura === 'haste' || e.aura === 'rangedHaste' || e.aura === 'castSpeed')) {
      const B = CONFIG.racials.berserking;
      const lost = Math.min(1, Math.max(0, (1 - caster.hp / caster.stats.hpMax) / (1 - B.fullBelowHpPct / 100)));
      amount *= 1 + (B.maxPct / B.basePct - 1) * lost;
    }
    let duration = forMs ?? (spell.channelMs && spell.channelMs > 0 && e.aura !== 'manaRegenPct' && e.aura !== 'castRegen' ? spell.channelMs : durationMs(caster, spell, combo));
    // Diminishing returns: a player's crowd control on another player's unit is capped and shortened by its category's earlier landings (one count per cast).
    const cat = forMs === undefined ? drCategoryOf(spell) : null;
    if (cat && isPvp(caster, t)) {
      duration = diminish(t, cat, duration, now, `${spell.id}|${caster.id}`, t.auras.some((x) => x.spell === spell && x.by === caster.id));
      if (duration <= 0) { this.rec('immune', caster.id, t.id, spell.id, e.school ?? spell.school); return; }
    }
    const permanent = (forMs === undefined && !!spell.permanent) || (duration <= 0 && !periodic && !spell.durationPerCombo && e.aura !== 'dot' && e.aura !== 'hot' && e.aura !== 'periodicTrigger');
    const until = permanent ? Infinity : now + duration;
    if (!permanent && duration <= 0) return;
    // (A totem's ranks carry no line: its aura's key is its name, so two shamans' Strength of Earth are one aura and the stronger one applies.)
    const aura: Aura = {
      id: spell.id, kind: e.aura, key: auraKey(caster.kind === 'totem' && !spell.line ? { ...spell, line: spell.name } : spell, idx, e.aura, caster.id), by: caster.id, target: t.id, until,
      amount, school: e.school ?? spell.school, stacks: 1, misc: e.misc, pct: e.pct, spell, effect: idx, charges: e.charges ?? K.immuneCharges[spell.id],
    };
    // An immunity is noticed `reactMs` after it lands (rotation.ts `noticed`).
    if (e.aura.startsWith('immune') || e.aura === 'reflect') aura.since = now;
    // A harmful aura on a unit that holds a racial to be freed from it is noticed the same way (the condition `breakFree`): it wakes then.
    if (aura.since === undefined && hostile(caster, t) && t.rotation.some((r) => r.cond === 'breakFree' && r.spell.racial)) {
      aura.since = now;
      this.wake(t, now + reactMs(t));
    }
    // An enrage on a foe is noticed the same way (the condition `enrage`): whoever has a spell for it wakes at that time.
    if (spell.dispel === 'enrage' && t.side !== 'party') {
      aura.since = now;
      for (const u of this.party) if (u.alive && !u.idle && u.rotation.some((r) => r.cond === 'enrage')) this.wake(u, now + reactMs(u));
    }
    if (periodic) {
      // (A talent's change of the time between ticks: Improved Fire Totems, Fire Nova's pulse.)
      aura.period = Math.max(1, (e.periodMs as number) + mods.periodMs);
      aura.nextTick = now + aura.period;
    }
    // A caster has one Polymorph up at a time (Classic): a new one on another target takes the old one off.
    if (e.aura === 'stun' && spell.morph) {
      for (const u of this.units.values()) {
        if (u === t) continue;
        const old = u.auras.filter((x) => x.kind === 'stun' && x.spell.morph && x.by === caster.id && x.spell.line === spell.line);
        if (!old.length) continue;
        for (const x of old) { this.unaura(u, x); this.rec('fade', caster.id, u.id, x.id, x.school); }
        refresh(u);
        this.releaseStun(u);
      }
    }
    // A caster has one Fear up at a time too: a new single-target one on another unit takes the old one off.
    if (e.aura === 'fear' && e.target === 'enemy') {
      for (const u of this.units.values()) {
        if (u === t) continue;
        const old = u.auras.filter((x) => x.kind === 'fear' && x.by === caster.id && x.spell.line === spell.line && (x.spell.effects[x.effect] as { target?: string } | undefined)?.target === 'enemy');
        if (!old.length) continue;
        for (const x of old) { this.unaura(u, x); this.rec('fade', caster.id, u.id, x.id, x.school); }
        refresh(u);
        this.releaseStun(u);
      }
    }
    // A charged modifier on a unit that had no talents: its spells read their auras from now on.
    if (e.aura === 'spellMod') (t.mods ??= emptyUnitMods()).live = true;
    const { aura: live, created, blocked, removed } = applyAura(t, aura, stackCap(spell, idx), groupRulesOf(this.content));
    // What the new aura took off (another spell of its group, a weaker similar debuff) fades as one that ended.
    let freed = false;
    for (const x of removed) {
      this.rec('fade', x.by, t.id, x.id, x.school);
      const xc = drCategoryOf(x.spell);
      if (xc) noteDrEnd(t, xc, now);
      if (x.kind === 'stun' || x.kind === 'fear') freed = true;
      if (x.kind.startsWith('immune')) this.immuneEnded(t);
    }
    if (freed) this.releaseStun(t);
    if (blocked) { refresh(t); return; }
    if (spell.purgesImmune && e.aura.startsWith('immune')) this.purge(t, live);
    if (created) {
      if (Number.isFinite(until) && !periodic) this.sched(until, 'auraExpire', t, { aura: live });
      if (periodic) this.sched(live.nextTick as number, 'auraTick', t, { aura: live });
    } else if (Number.isFinite(until) && !periodic) this.sched(until, 'auraExpire', t, { aura: live });
    this.rec('gain', caster.id, t.id, spell.id, live.school, Math.round(amount));
    if (e.aura === 'soulstone') {
      if (spell.category) caster.catCds.set(spell.category, now + categoryMsOf(spell));
      this.onStone?.(t, caster, spell);
    }
    if (e.aura === 'fear' && t.kind === 'mob') {
      // Every fear on a monster makes it run (#139): #10's flee, for as long as the aura lasts.
      if (Number.isFinite(until)) this.startFlee(t, until);
      if (t.ranged) this.modeCheck(t);
    } else if (e.aura === 'stun' || e.aura === 'fear' || e.aura === 'silence') {
      if (e.aura !== 'silence') {
        t.stunnedUntil = Math.max(t.stunnedUntil, until);
        this.sched(until, 'stunEnd', t);
      }
      this.cancelCast(t);
      if (e.aura === 'silence' && Number.isFinite(until)) {
        // (Every spell but the physical school's, for as long as it lasts, and a person's reaction time more: lock.ts.)
        const end = until + lockTail(t);
        if ((t.silencedUntil ?? 0) < end) t.silencedUntil = end;
        this.lockWake(t, end);
      }
      if (t.ranged) this.modeCheck(t);
    }
    // A root stops a creature's walk at once: a caster that was closing in stays where it is (range.ts reaching).
    if (e.aura === 'root' && t.ranged) this.modeCheck(t);
    // (A pacified unit looks again for its blows and abilities when it ends: lock.ts.)
    if (e.aura === 'pacify' && Number.isFinite(until)) this.lockWake(t, until);
    if (e.aura === 'threatFlat' && created) for (const f of this.foes) if (f.alive) addThreat(f, caster, amount);
    refresh(t);
  }

  /** An immunity just laid on `t` takes off what it makes `t` immune to (immunity.ts purgedBy): a `fade` record each, and a stun or fear that goes frees the unit. */
  private purge(t: Unit, of: Aura): void {
    const gone = purgedBy(t, of, this.sideOf);
    if (!gone.length) return;
    let freed = false;
    for (const x of gone) {
      this.unaura(t, x);
      this.rec('fade', x.by, t.id, x.id, x.school);
      if (x.kind === 'stun' || x.kind === 'fear') freed = true;
    }
    refresh(t);
    if (freed) this.releaseStun(t);
  }

  private onAuraTick(e: Ev): void {
    const a = e.aura as Aura;
    const t = e.unit;
    if (!t.alive || !t.auras.includes(a) || a.nextTick !== e.at) return;
    const caster = this.units.get(a.by) ?? t;
    const n = a.amount * a.stacks;
    // A person's channel that is running (Blizzard, Volley, Rain of Fire…) stops before a tick that would reach a sheep, as a player's would.
    if (caster.kind !== 'mob' && caster.alive && caster.casting?.channel && caster.casting.spell === a.spell && this.tickHitsSheep(caster, t, a)) {
      this.cancelCast(caster);
      return;
    }
    // A periodic area (a creature's ground fire): the unit rolls again at each tick; when it moves out, the aura on it ends.
    if (a.kind === 'dot' && this.tickMoves(caster, t, a)) return;
    if (a.kind === 'dot') {
      // (Amplify Magic and Dampen Magic change each tick by the points of the school times the tick's coefficient, a stack at a time: Unit.cpp:7129.)
      const flat = t.stats.spellTakenFlat ? takenFlat(t, caster, a.spell, a.spell.effects[a.effect], a.school, true) * a.stacks : 0;
      const dealt = this.strike(caster, t, Math.max(0, n + flat) * pctMult(t.stats.damageTaken, a.school), a.school, a.id, 'periodic', false, false, true);
      if (a.spell.effects[a.effect] && (a.spell.effects[a.effect] as { leech?: boolean }).leech && dealt > 0 && caster.alive) this.healUnit(caster, caster, dealt, a.id, a.school);
      if (caster.procs || caster.scripts) this.fire(caster, t, 'periodic', a.spell);
    } else if (a.kind === 'hot') {
      // (A percent hot, the dump's OBS_MOD_HEALTH: Blood Craze heals a percent of the maximum life a tick.)
      const heal = a.pct ? (t.stats.hpMax * n) / 100 : n + (t.stats.healTakenFlat ? Math.max(-n, t.stats.healTakenFlat * coefficient(a.spell, a.spell.effects[a.effect], true)) : 0);
      this.healUnit(caster, t, heal, a.id, a.school);
      // Health Funnel (SpellAuras.cpp:4599, PERIODIC_HEALTH_FUNNEL): what the pet gains each tick the caster loses, down to a life of one; the channel ends at the floor the rotation starts it over.
      if (a.spell.healthCost && caster !== t && caster.alive) {
        caster.hp = Math.max(1, caster.hp - n);
        if (caster.hp <= K.conditions.lifeTapHpAbove * caster.stats.hpMax && caster.casting?.spell === a.spell) this.cancelCast(caster);
      }
      if (caster.procs || caster.scripts) this.fire(caster, t, 'periodic', a.spell);
    } else if (a.kind === 'periodicTrigger') {
      const eff = a.spell.effects[a.effect] as { spell?: number; ticks?: number[] };
      const s = eff.spell ? this.content.spells[eff.spell] : undefined;
      if (s) {
        // CMaNGOS Aura::TriggerSpell (SpellAuras.cpp 945-960, 1221) casts the triggered spell from the holder (`triggerCaster = triggerTarget`),
        // the original caster kept for who is hostile: a holder that is not the caster is where its `self` effects land and what its area is
        // centred on (Burning Adrenaline shrinks whoever carries it, Living Bomb bursts around its carrier). An aura laid on oneself plays as ever.
        const holder = t !== caster ? t : undefined;
        const target = s.effects.some(enemyKinds)
          ? holder && holder.side !== caster.side ? holder : caster.casting ? this.units.get(caster.casting.target) ?? this.pickEnemy(caster, null) : this.pickEnemy(caster, null)
          : t;
        // A ramp of its own (Inferno's 500 … 5,000): the triggered spell's points at each tick in turn, the last kept.
        const points = eff.ticks?.length ? eff.ticks[Math.min(a.fired ?? 0, eff.ticks.length - 1)] : undefined;
        a.fired = (a.fired ?? 0) + 1;
        if (target && target.alive) this.resolve(caster, s, target, 1, { root: a.spell, tick: { key: `${caster.id}|${a.spell.id}`, until: a.until }, ...(holder ? { holder } : {}), ...(points !== undefined ? { points } : {}) });
      }
    } else if (a.kind === 'manaLeech') {
      // Drain Mana (SpellAuras.cpp:4746, PERIODIC_MANA_LEECH): each tick takes the points from the target's mana (what it has, if it uses mana) and gives the caster
      // that times the effect's multiple value (after its `multipleValue` modifiers) when the caster has mana; the threat is half of what the caster gained.
      const drain = t.power === 'mana' && caster.alive ? Math.min(Math.trunc(t.mana), Math.max(0, Math.trunc(n))) : 0;
      if (drain > 0) {
        t.mana -= drain;
        const eff = a.spell.effects[a.effect] as { manaGain?: number };
        const mult = caster.manaMax > 0 ? (eff.manaGain ?? 1) * (1 + modsOf(caster, a.spell).multiplePct / 100) : 0;
        const got = mult > 0 ? gain(caster, 'mana', Math.trunc(drain * mult)) : 0;
        if (got > 0) {
          this.rec('energize', a.by, caster.id, a.id, a.school, Math.round(got));
          if (t.side === 'foe' && caster.side === 'party') addThreat(t, this.credit(caster), got * 0.5);
        }
        if (caster.procs || caster.scripts) this.fire(caster, t, 'periodic', a.spell, false, undefined, drain);
      }
    } else if (a.kind === 'manaRegen') {
      const type = a.misc === 1 ? 'rage' : a.misc === 3 ? 'energy' : 'mana';
      const got = gain(t, type, a.amount);
      if (got > 0) this.rec('energize', a.by, t.id, a.id, a.school, Math.round(got));
    }
    if (this.over) return;
    const period = a.period as number;
    a.nextTick = e.at + period;
    if (a.nextTick <= a.until) this.sched(a.nextTick, 'auraTick', t, { aura: a });
    else this.endAura(t, a);
  }

  /**
   * Whether this tick of a person's channel would reach a unit under a crowd spell on the other side: a ground dot lands on the unit holding it, a
   * triggered spell's area on whom area.ts `reach` gives from the channel's target.
   */
  private tickHitsSheep(caster: Unit, t: Unit, a: Aura): boolean {
    if (a.kind === 'dot') return t.side !== caster.side && !!crowdOf(t);
    if (a.kind !== 'periodicTrigger') return false;
    const eff = a.spell.effects[a.effect] as { spell?: number };
    const s = eff.spell ? this.content.spells[eff.spell] : undefined;
    if (!s) return false;
    const aim = this.units.get(caster.casting?.target ?? '') ?? null;
    for (const e of s.effects) {
      const shape = areaOf(caster, e);
      if (shape && reach(this, caster, shape, s, aim).some((u) => crowdOf(u))) return true;
    }
    return false;
  }

  /** A tick of a creature's periodic area on a person: they may move out of it (at the tick's base), and the aura on them ends. */
  private tickMoves(caster: Unit, t: Unit, a: Aura): boolean {
    const area = avoidShape(caster, a.spell.effects[a.effect], t);
    if (!area || !mayAvoid(this, caster, t)) return false;
    const p = avoidChance(this, caster, a.spell, area, t, true);
    if (p === null || this.avoidRng.next() >= p) return false;
    this.moveOut(caster, a.spell, t);
    (t.out ??= new Map()).set(`${caster.id}|${a.spell.id}`, a.until);
    this.unaura(t, a);
    refresh(t);
    return true;
  }

  private onAuraExpire(e: Ev): void {
    const a = e.aura as Aura;
    const t = e.unit;
    if (!t.auras.includes(a)) return;
    if (a.until > this.now) return; // refreshed since
    if (a.nextTick !== undefined && a.nextTick <= a.until) return; // a tick is pending: it ends the aura
    this.endAura(t, a);
  }

  /** Takes an aura off a unit (`removeAura`), waking whoever held a spell for it when it was an immunity. */
  private unaura(t: Unit, a: Aura): void {
    removeAura(t, a);
    const cat = drCategoryOf(a.spell);
    if (cat) noteDrEnd(t, cat, this.now);
    if (a.kind.startsWith('immune') || a.kind === 'reflect') this.immuneEnded(t);
  }

  /** An immunity of `holder` is gone (it ended, was dispelled, purged or displaced): the units that held or turned a spell for it look at their bar again at once. */
  private immuneEnded(holder: Unit): void {
    for (const u of this.units.values()) {
      if (!u.immuneHold?.delete(holder.id) || !u.alive || u.idle) continue;
      this.wake(u, this.now);
    }
  }

  private endAura(t: Unit, a: Aura): void {
    this.unaura(t, a);
    refresh(t);
    this.rec('fade', a.by, t.id, a.id, a.school);
    const caster = this.units.get(a.by);
    if (caster && caster !== t) this.decide(caster);
    this.decide(t);
  }
}

/** A fight between two sides: its units already built (stats.ts) and the Rng it draws from. Nothing is played until `advance` or `run`. */
export function newFight(opts: FightOptions): Fight {
  return new FightImpl(opts);
}

export { compact };
