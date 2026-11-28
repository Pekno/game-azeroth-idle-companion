import '../styles/workshop-fx.css';
import { spellIcon } from '../assets/index.ts';
import { heroSheetKey, registeredMonsterSheets } from '../assets/sheets.ts';
import type { Content, SpellDef } from '../content/types.ts';
import { actFrame, beastPetSpec, casterPetSpec, drawActor, heroSpec, starterEquipment, type ActorSpec } from '../render/actor.ts';
import { Choreo, type FightFrame, type FightIn, type Fighter } from '../render/combat.ts';
import { DING_MS, dingWhite } from '../render/ding-fx.ts';
import { FxDirector } from '../render/fx-director.ts';
import { Juice } from '../render/juice.ts';
import { drawFoe, foeBox, foeDress, foeHeight, foeIdleFrame, foePose, type FoeSpec } from '../render/monsters.ts';
import { GZ } from '../render/scene.ts';
import { H, W } from '../render/stage.ts';
import { HOME, FEET as SLOT_FEET, petHand, petSpot } from '../render/slots.ts';
import { holdsAura, spellFx, type SpellFx } from '../render/spell-fx.ts';
import { drawPlanted } from '../render/totem-fx.ts';
import type { Planted } from '../render/totem-field.ts';
import { FORM_POSE, foeShadow, petFrame, shadow } from '../render/zone-scene.ts';
import type { CombatRecord } from '../sim/combat/types.ts';
import { FORM_BITS } from '../sim/combat/spells.ts';
import { canPlay, racesFor, raceById } from '../sim/hero.ts';
import type { Mate } from '../sim/types.ts';
import { classLabel, groundColors, raceLabel } from './labels.ts';
import { dev, hashOf, type Panel, type Ws } from './shell.ts';
import { fxPetOf } from './spellfx-pet.ts';

/*
 * The spell effects: the picked class's spells, played by the game's renderer (the Characters tab's « fx » panel).
 * One Choreo plays scripted records (a tank ally receives the heals and the buffs; the class's pet, a hunter's beast or the warlock's Imp, stands
 * beside the caster and casts its own lines), one canvas draws them. A spell list on the left; the stage, its transport and the reference line (the line to
 * paste to point at an effect) on the right.
 */

let content!: Content;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The vendored pixelfx effects by display name (their `meta.name`, all the director reports), as their file under
 * src/render/pixelfx/fx (`classic/cast-hand`): the name a tweak request points at.
 */
const FX_FILES = new Map<string, string>();
for (const [path, mod] of Object.entries(import.meta.glob<{ meta?: { name?: string } }>('../render/pixelfx/fx/**/*.js', { eager: true }))) {
  const name = mod.meta?.name;
  const id = path.replace(/^.*\/fx\//, '').replace(/\.js$/, '');
  if (name) FX_FILES.set(name, FX_FILES.has(name) ? `${FX_FILES.get(name)} | ${id}` : id);
}
const fxFile = (name: string): string => FX_FILES.get(name) ?? name;

/** The pet's unit id: the sim's own for the hero's pet (`pet:<owner>`, combat-party.ts mateId), the hero's Mate being « Toi ». */
const OWNER = 'Toi';
const PET_UNIT = `pet:${OWNER}`;
/** The pet's lines are in the hash and the rows' keys as `pet:<Line>`: no hero's line is named so. */
const PET_KEY = 'pet:';
/** The tank ally who receives the heals and the buffs. */
const TANK_UNIT = 'm:Bouclidur';

interface FxScript {
  label: string;
  /** Records in time order (ms from the script's start). */
  recs: CombatRecord[];
  /** When the last of them is over (ms). */
  end: number;
  /** The level-up or the hearthstone, played on the caster by the director alone (no records). */
  special?: 'ding' | 'hearth';
  /** A shaman's totem standing in front of the caster for the script (its creature's display and its summon's line). */
  totem?: { display: number; line: string; element?: string };
}

/** The totem a totem line's script plants, and where it stands in front of the caster (px from his home, from his feet). */
const TOTEM_UNIT = 'totem:hero:fx';
const TOTEM_DX = 20;
const TOTEM_DY = 5;

/** The hearthstone's script: the cast, then the jump and its flash (ms). */
const HEARTH_CAST_MS = 2000;
const HEARTH_END_MS = 2600;

/** How long the workshop holds an absorb's shell (Ice Barrier, Mana Shield) before the absorb is spent and it fades (ms). */
const SHELL_HOLD_MS = 4500;

/** How long the workshop holds a frost state (Ice Block's boulder, the ice of a root) before it ends (ms). */
const FROST_HOLD_MS = 4500;

/** Every script starts here, so the first frames show the stance. */
const T0 = 400;

/** The arcane missile Arcane Missiles looses each second. */
const ARCANE_MISSILE = 7268;

const PLAY_ALL = 'Play all in a loop';

/** The race of a class's caster: the page's, or the first that can play the class. */
function fxRace(ws: Ws, cls: string): string {
  return canPlay(content, ws.state.race, cls) ? ws.state.race : racesFor(content, cls)[0].id;
}

const lookupSpell = (id: number) => content.spells[id];

/**
 * A totem line's records, as the engine writes them (fight.ts drop and the totem's own ticks): the shaman's cast, then the totem's own
 * spell on whom it reaches: Searing's Attack twice, an aura on the party and its heal or mana ticks, the triggered pulse (Magma's and
 * Fire Nova's blows, Earthbind's slow) on the monster. A totem whose spells the client plays no visual for (a cleansing, Windfury…)
 * stands there with its pulse alone.
 */
function totemScript(label: string, spellId: number): FxScript | null {
  const spell = content.spells[spellId];
  const summon = spell.effects.find((e) => e.kind === 'summon' && e.what === 'totem');
  if (!summon || summon.kind !== 'summon') return null;
  const recs: CombatRecord[] = [];
  const rec = (t: number, kind: CombatRecord['kind'], from: string, to: string, id: number, amount?: number): void => {
    const s = content.spells[id];
    recs.push({ t, kind, by: from, to, spell: id, school: s?.school ?? spell.school, ...(amount === undefined ? {} : { amount }) } as CombatRecord);
  };
  rec(T0, 'cast', 'hero', 'hero', spellId);
  const ts = summon.totemSpell !== undefined ? content.spells[summon.totemSpell] : undefined;
  const at = T0 + 300;
  let end = T0 + 3600;
  for (const e of ts?.effects ?? []) {
    if (e.kind === 'damage') {
      // Searing's Attack, every 2.2 s: the cast and the blow.
      for (const t of [at + 400, at + 2600]) {
        rec(t, 'cast', TOTEM_UNIT, 'foe0', ts!.id);
        rec(t, 'hit', TOTEM_UNIT, 'foe0', ts!.id, 12);
      }
    } else if (e.kind === 'aura' && e.target === 'party') {
      for (const to of ['hero', TANK_UNIT]) rec(at, 'gain', TOTEM_UNIT, to, ts!.id);
      for (let t = at + 2000; t <= at + 3600; t += 2000) {
        if (e.aura === 'hot') for (const to of ['hero', TANK_UNIT]) rec(t, 'heal', TOTEM_UNIT, to, ts!.id, 6);
        else if (e.aura === 'manaRegen') rec(t, 'energize', TOTEM_UNIT, 'hero', ts!.id, 8);
      }
    } else if (e.kind === 'aura' && e.aura === 'periodicTrigger' && e.spell !== undefined) {
      const trig = content.spells[e.spell];
      const period = e.periodMs ?? 3000;
      for (const t of [at + period, at + period * 2]) {
        for (const te of trig?.effects ?? []) {
          if (te.kind === 'damage') rec(t, 'hit', TOTEM_UNIT, 'foe0', trig.id, 30);
          else if (te.kind === 'aura' && te.target === 'enemies') rec(t, 'gain', TOTEM_UNIT, 'foe0', trig.id);
        }
      }
      end = Math.max(end, at + period * 2 + 1800);
    }
  }
  recs.sort((a, b) => a.t - b.t);
  const el = ts && /Fire|Magma|Searing|Flametongue/.test(label) ? 'fire' : undefined;
  const display = summon.creature ? content.creatures[summon.creature]?.display : undefined;
  return { label, recs, end, totem: display === undefined ? undefined : { display, line: label, element: el } };
}

/** The records the engine would write for a spell, scripted by its family; null for a spell that draws nothing of its own. */
function scriptOf(label: string, spellId: number, caster: ActorSpec, byPet = false): FxScript | null {
  const spell = content.spells[spellId];
  const by = byPet ? PET_UNIT : 'hero';
  const totem = byPet ? null : totemScript(label, spellId);
  if (totem) return totem;
  const fx = spellFx(spell, { kind: 'cast' }, caster, lookupSpell);
  // A spell on the pet (Mend Pet, Bestial Wrath, Intimidation: the effects' target `pet`) lands on the pet, as the sim targets it; the others on the tank ally.
  const onPet = !byPet && spell.effects.some((e) => (e.kind === 'aura' || e.kind === 'heal') && e.target === 'pet');
  const friend = onPet ? PET_UNIT : TANK_UNIT;
  const recs: CombatRecord[] = [];
  const rec = (t: number, kind: CombatRecord['kind'], from: string, to: string, amount?: number, id = spellId, school: string = spell.school): void => {
    recs.push({ t, kind, by: from, to, spell: id, school, ...(amount === undefined ? {} : { amount }) } as CombatRecord);
  };
  const E = spell.effects;
  const dot = E.find((e) => e.kind === 'aura' && e.aura === 'dot' && e.periodMs);
  const period = (dot && dot.kind === 'aura' && dot.periodMs) || 3000;
  const deals = E.some((e) => e.kind === 'damage' || e.kind === 'weapon');
  const hit = T0 + spell.castMs;
  let end = T0;
  /** The dot's gain, ticks and fade on the monster from `from`. */
  const dotFrom = (from: number): void => {
    rec(from, 'gain', by, 'foe0');
    // (A transform's sheep stays three seconds here, long enough to see it walk, then it breaks.)
    const len = Math.min(spell.durationMs || 8000, spell.morph ? 3200 : 8000);
    for (let t = period; t <= len; t += period) rec(from + t, 'periodic', by, 'foe0', 8);
    end = from + len;
    rec(end, 'fade', by, 'foe0');
  };
  switch (fx.family) {
    case 'bolt':
    case 'strike':
    case 'lightning':
    case 'sky':
    case 'shot': {
      // Judgement deals nothing itself: the engine casts the active seal's judgement spell (Seal of Righteousness's here).
      const seal = E.some((e) => e.kind === 'judgement') ? content.classSpells.Paladin.lines.find((l) => l.line === 'Seal of Righteousness')?.ranks.map((r) => content.spells[r.id]).find((s) => s.judgementSpell) : undefined;
      rec(T0, 'cast', by, 'foe0');
      if (seal?.judgementSpell) rec(hit, 'hit', by, 'foe0', 40, seal.judgementSpell, content.spells[seal.judgementSpell].school);
      // An interrupt cuts a cast: its record names the spell cut (here its own), the school the interrupt's.
      else if (fx.counter) rec(hit, 'interrupt', by, 'foe0', undefined, spellId);
      // (A taunt is a cast and no blow.)
      // (Hunter (stings): a sting deals nothing at once, the engine writes its cast and then the gain of its aura: a poison's ticks, a sleep's or a weakening's fade.)
      // (A shot that deals nothing, Tranquilizing Shot or Concussive Shot, is a cast and no blow, as the engine writes it; its missile flies from the cast.)
      else if (!fx.taunt && !fx.sting && !(fx.family === 'shot' && !deals)) rec(hit, 'hit', by, 'foe0', 40);
      end = hit;
      if (dot) dotFrom(hit);
      // The aura a sting puts on, the daze and the confusion a shot holds on the monster: the aura's gain with the shot, its fade 4 s later.
      else if (fx.sting || (fx.family === 'shot' && fx.hold)) {
        rec(hit, 'gain', by, 'foe0');
        end = hit + 4000;
        rec(end, 'fade', by, 'foe0');
      }
      if (fx.leech) rec(hit, 'heal', 'hero', 'hero', 20);
      break;
    }
    case 'slash': {
      // An instant weapon ability: the melee caster runs to contact by itself. The engine writes its cast, then its blow if it deals,
      // then the gain of the aura it puts on the target (one that deals nothing, the rogue's Kidney Shot, lands with that gain). One that
      // deals nothing and has the client's own impact (Sunder Armor, Disarm, Rend, Concussion Blow) is a cast and the aura it puts on the monster.
      rec(T0, 'cast', by, 'foe0');
      if (!deals && fx.blow) {
        rec(T0, 'gain', by, 'foe0');
        end = T0 + (spell.durationMs ? Math.min(spell.durationMs, 6000) : 2000);
        rec(end, 'fade', by, 'foe0');
        break;
      }
      if (deals) rec(T0, 'hit', by, 'foe0', 40);
      end = T0;
      const onFoe = E.some((e) => e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies'));
      if (dot) dotFrom(T0);
      // A blow whose aura is held on the monster (Bash's and Pounce's stun): its gain and fade.
      else if (fx.hold) {
        rec(T0, 'gain', by, 'foe0');
        end = T0 + 3000;
        rec(end, 'fade', by, 'foe0');
      }
      else if (onFoe) {
        rec(T0, 'gain', by, 'foe0');
        end = T0 + Math.min(spell.durationMs || 4000, 4000);
        rec(end, 'fade', by, 'foe0');
      }
      break;
    }
    case 'afflict':
      // (A Charge is cast as the fight opens, while the melee is still on its run to the monster.)
      rec(fx.charge ? 20 : T0, 'cast', by, 'foe0');
      dotFrom(fx.charge ? 20 + spell.castMs : hit);
      break;
    case 'drain': {
      const len = spell.channelMs || 5000;
      rec(T0, 'cast', by, 'foe0');
      rec(T0, 'gain', by, 'foe0');
      for (let t = 1000; t <= len; t += 1000) {
        rec(T0 + t, 'periodic', by, 'foe0', 10);
        rec(T0 + t, 'heal', by, 'hero', 10);
      }
      end = T0 + len;
      rec(end, 'fade', by, 'foe0');
      break;
    }
    case 'stream': {
      const len = spell.channelMs || 5000;
      const heals = E.some((e) => e.kind === 'aura' && e.aura === 'hot');
      const missiles = E.some((e) => e.kind === 'aura' && e.aura === 'periodicTrigger');
      const to = heals ? friend : 'foe0';
      rec(T0, 'cast', by, to);
      rec(T0, 'gain', by, to);
      for (let t = 1000; t <= len; t += 1000) {
        if (missiles) rec(T0 + t, 'hit', by, 'foe0', 20, ARCANE_MISSILE, 'arcane');
        else if (heals) rec(T0 + t, 'heal', by, friend, 20);
      }
      end = T0 + len;
      rec(end, 'fade', by, to);
      break;
    }
    case 'rain':
      if (spell.channelMs) {
        const len = spell.channelMs;
        rec(T0, 'cast', by, 'foe0');
        rec(T0, 'gain', by, 'foe0');
        for (let t = period; t <= len; t += period) rec(T0 + t, 'periodic', by, 'foe0', 12);
        end = T0 + len;
        rec(end, 'fade', by, 'foe0');
      } else {
        // Flamestrike: a blow, then a dot; Consecration: a dot alone.
        rec(T0, 'cast', by, 'foe0');
        if (deals) rec(hit, 'hit', by, 'foe0', 50);
        end = hit;
        if (dot) dotFrom(hit);
      }
      break;
    case 'nova':
      rec(T0, 'cast', by, 'foe0');
      // A shout puts auras on the pack and deals nothing: its cast draws the ring (and the Roar's mark on each monster it weakens), and each
      // enemy a warrior's shout weakens or slows gets its gain (a mark over its head, the slowed ground under it).
      if (deals) rec(hit, 'hit', by, 'foe0', 40);
      else if (fx.look === 'roar') rec(hit + 20, 'gain', by, 'foe0');
      end = hit + (fx.look === 'roar' ? 1500 : 0);
      // A shout that frightens (Psychic Scream): the fear takes hold of the pack, and lifts.
      if (fx.mark === 'fear') {
        rec(hit, 'gain', by, 'foe0');
        end = hit + 3500;
        rec(end, 'fade', by, 'foe0');
      }
      else if ((fx.shoutMark || fx.slows) && fx.look !== 'roar') {
        rec(T0, 'gain', by, 'foe0');
        end = T0 + 4000;
        rec(end, 'fade', by, 'foe0');
      }
      // A frost root (Frost Nova) holds its ice at the foe's feet for a few seconds here, then it breaks (the fade).
      if (fx.frozen) {
        rec(hit, 'gain', by, 'foe0');
        end = hit + FROST_HOLD_MS;
        rec(end, 'fade', by, 'foe0');
      }
      if (deals) end = Math.max(end, hit);
      break;
    case 'heal':
      rec(T0, 'cast', by, friend);
      rec(hit, 'heal', by, friend, 60);
      if (fx.aoe) rec(hit, 'heal', by, 'hero', 60);
      end = hit;
      break;
    case 'ward': {
      // An absorb the caster puts on themselves (Ice Barrier, Mana Shield, the Wards) lands on the hero; Renew and Power Word: Shield on the tank (or the pet).
      const onSelf = E.some((e) => e.kind === 'aura' && e.target === 'self');
      const to = onSelf ? 'hero' : friend;
      rec(T0, 'cast', by, to);
      rec(hit, 'gain', by, to);
      end = hit + 1500;
      // The client's shell stays while the absorb holds: it holds for a few seconds here, then the absorb is spent and it goes (the fade).
      if (fx.shell === 'ice' || fx.shell === 'mana') {
        end = hit + SHELL_HOLD_MS;
        rec(end, 'fade', by, to);
      }
      break;
    }
    case 'buff': {
      const onAlly = E.some((e) => e.kind === 'aura' && (e.target === 'ally' || e.target === 'party'));
      const to = onPet ? PET_UNIT : onAlly ? TANK_UNIT : 'hero';
      rec(T0, 'cast', by, to);
      rec(hit, 'gain', by, to);
      end = hit + 1500;
      // A charge the pet's next blow spends (Intimidation: a proc on the pet that casts its stun): the blow lands, and the spell it triggers holds the monster.
      const charge = onPet ? E.find((e) => e.kind === 'aura' && e.aura === 'procTrigger' && e.spell !== undefined) : undefined;
      const triggered = charge && charge.kind === 'aura' && charge.spell !== undefined ? content.spells[charge.spell] : undefined;
      if (triggered) {
        const blow = hit + 700;
        rec(blow, 'hit', PET_UNIT, 'foe0', 20, 0, 'physical');
        if (triggered.effects.some((e) => e.kind === 'aura' && e.target === 'enemy')) {
          rec(blow, 'gain', PET_UNIT, 'foe0', undefined, triggered.id, triggered.school);
          end = blow + Math.min(triggered.durationMs || 3000, 4000);
          rec(end, 'fade', PET_UNIT, 'foe0', undefined, triggered.id, triggered.school);
        } else end = blow;
      }
      // A buff whose aura is held on its body (Thorns, Tiger's Fury, Enrage): its fade, a few seconds on.
      if (fx.hold) {
        end = hit + 4000;
        rec(end, 'fade', by, to);
      }
      // A held channel that heals the party (Tranquility): a pulse on the tank and the caster every two seconds.
      if (spell.channelMs && E.some((e) => e.kind === 'aura' && e.aura === 'hot')) {
        for (let t = 2000; t <= spell.channelMs; t += 2000) {
          rec(T0 + t, 'heal', by, TANK_UNIT, 30);
          rec(T0 + t, 'heal', by, 'hero', 30);
        }
        end = T0 + spell.channelMs;
      }
      // Fade's half-transparent body lasts a while, then lifts; Inner Focus's charge is spent by the next spell.
      if (fx.veil === 'fade' || fx.look === 'focus') {
        rec(hit + 4000, 'fade', by, to);
        end = hit + 4600;
      }
      // A held look (Last Stand's flush, the rages' hands) lasts as long as its aura: a few seconds, then it fades.
      if (holdsAura(fx)) {
        end = hit + 4000;
        rec(end, 'fade', by, to);
      }
      // Ice Block's boulder stays while the aura holds: a few seconds here, then it runs out and bursts (the fade).
      if (fx.iceBlock) {
        end = hit + FROST_HOLD_MS;
        rec(end, 'fade', by, to);
      }
      break;
    }
    case 'none':
      // A stance: the cast alone (its icon holds three seconds).
      if (!fx.stance) return null;
      rec(T0, 'cast', by, 'hero');
      end = T0 + 3000;
      break;
    default:
      return null;
  }
  recs.sort((a, b) => a.t - b.t);
  return { label, recs, end };
}

/** Three auto-attacks, two seconds apart (the hero's, or the pet's blows). */
function autoScript(by = 'hero'): FxScript {
  const recs: CombatRecord[] = [0, 1, 2].map((i) => ({ t: T0 + i * 2000, kind: 'hit', by, to: 'foe0', spell: 0, school: 'physical', amount: 6 }));
  return { label: 'Auto-attack', recs, end: T0 + 4000 };
}

/** A minimal Mate for the panel's scripted fight. */
function mateOf(ws: Ws, name: string, cls: string, race: string, over: Partial<Mate> = {}): Mate {
  return { name, cls, race, gender: ws.state.gender, role: 'dps', traits: [], known: [], hp: 1000, mana: 1000, ...over } as Mate;
}

/** The hero spec of a class in a race: the starter outfit of its sheet. */
const specOf = (ws: Ws, cls: string, race: string): ActorSpec => heroSpec(content, { cls, race, gender: ws.state.gender, equipment: starterEquipment(content, cls, race) });


/* ---------- the zone's interface ---------- */

type RowKind = 'spell' | 'dead' | 'extra' | 'all';

interface Row {
  /** What the list shows. */
  label: string;
  /** What names it in the hash (the label; `pet:<Line>` for the pet's lines, which no hero's line is). */
  key: string;
  /** The pet's own lines are listed under their own heading. */
  pet?: boolean;
  kind: RowKind;
  script: FxScript | null;
  /** The spell id of rank 1 (none for the auto-attack, the level-up, the hearthstone). */
  spellId?: number;
  icon?: SpellDef;
  family: string;
  school: string;
  /** The `SpellFx` options that are set, as "key" or "key=value". */
  opts: string[];
}

/** The `SpellFx` fields that are not options: they have their own place in the reference. */
const NOT_OPTS = new Set(['family', 'school', 'flightMs', 'icon']);

const optsOf = (fx: SpellFx): string[] =>
  Object.entries(fx)
    .filter(([k, v]) => !NOT_OPTS.has(k) && v !== undefined && v !== false && v !== null)
    .map(([k, v]) => (v === true ? k : `${k}=${String(v)}`));

/** The baked creature displays by the names of the creatures wearing them (zones' monsters, dungeons' and raids' bosses and packs). */
let namesMemo: Map<number, string[]> | null = null;
function mobNames(): Map<number, string[]> {
  if (namesMemo) return namesMemo;
  const baked = new Set(registeredMonsterSheets());
  const sets = new Map<number, Set<string>>();
  const add = (d: number, n: string): void => {
    if (!baked.has(d)) return;
    let s = sets.get(d);
    if (!s) sets.set(d, (s = new Set()));
    s.add(n);
  };
  for (const z of content.zones) for (const m of z.mobs) add(m.display, m.name);
  for (const inst of [...content.dungeons, ...content.raids]) {
    for (const b of inst.bosses) add(b.look.display, b.name);
    for (const p of inst.packs) add(p.look.display, p.name);
  }
  namesMemo = new Map([...sets].map(([d, s]) => [d, [...s]]));
  return namesMemo;
}

/** The default target: the first monster of the first zone that has a baked sheet. */
function defaultTarget(): number | null {
  const baked = new Set(registeredMonsterSheets());
  for (const z of content.zones) for (const m of z.mobs) if (baked.has(m.display)) return m.display;
  return registeredMonsterSheets()[0] ?? null;
}

const nameOfDisplay = (d: number): string => mobNames().get(d)?.[0] ?? `display ${d}`;

/** The baked creatures matching a name or a display id. */
function findTargets(q: string): number[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const out: Array<[number, number]> = [];
  for (const [d, names] of mobNames()) {
    let rank = 9;
    if (String(d) === s) rank = 0;
    else if (/^\d+$/.test(s) && String(d).startsWith(s)) rank = 1;
    else if (names.some((n) => n.toLowerCase().startsWith(s))) rank = 2;
    else if (names.some((n) => n.toLowerCase().includes(s))) rank = 3;
    if (rank < 9) out.push([rank, d]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 12).map(([, d]) => d);
}

const SPEEDS = [0.1, 0.25, 0.5, 1] as const;
/** Where the monster stands by default (canvas px), and how near the caster and the canvas's edge the distance slider lets it go. */
const FOE_X = 216;
const DIST_MIN = 40;
const DIST_EDGE = 24;
const FRAME_MS = 16;
/** The script keeps running a little after its last record, so the fades are seen. */
const TAIL_MS = 1500;
/** And on until a beat after the last one-shot it started has ended (a long buff's fade: Frost Armor's runs to 3.3 s). */
const FADE_PAD_MS = 300;

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Fall through: the page may not be allowed the clipboard.
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

export function createSpellFxPanel(): Panel {
  let ws: Ws;
  let root: HTMLElement;
  /** What the player was built for; another pick builds it again. */
  let builtFor = '';
  /** The spell the hash asks for (its row label), applied once built. */
  let wanted: string | undefined;
  /** The monster picked by the hash or the picker; null: the default one. */
  let picked: number | null = null;
  /** The monster's distance from the caster (px), by the hash or the slider; null: where it stands by default. */
  let distance: number | null = null;
  /** Draws a frame of the built player. */
  let tick: ((now: number) => void) | null = null;
  /** Selects a row by label on the built player. */
  let selectLabel: ((label: string | undefined) => void) | null = null;
  /** The target the player was built with. */
  let builtTarget: number | null = null;

  /** The picked class's spells against a monster, drawn by the game's own renderer. */
  function build(): void {
    const cls = ws.state.cls;
    const race = fxRace(ws, cls);
    const gender = ws.state.gender;
    builtFor = `${race}|${cls}|${gender}`;
    builtTarget = picked ?? defaultTarget();
    const casterSpec = specOf(ws, cls, race);
    // The pet the game gives the class and race: a hunter's beast, a warlock's demon (null for any other class).
    const pet = fxPetOf(content, cls, race);
    const tankRace = fxRace(ws, 'Guerrier');
    const tankSpec: ActorSpec = (() => {
      const s = specOf(ws, 'Guerrier', tankRace);
      return { ...s, id: 'Bouclidur', look: { ...s.look, attack: 'cast' } };
    })();
    const heroKey = heroSheetKey(race, cls, gender);

    // The rows: the live spells, the dead ones, then the extras and Play all.
    const info = (spell: SpellDef | undefined, kind: 'cast' | 'hit' = 'cast'): SpellFx => spellFx(spell, { kind }, casterSpec, lookupSpell);
    const live: Row[] = [];
    const dead: Row[] = [];
    for (const l of content.classSpells[cls].lines) {
      const id = l.ranks[0].id;
      const spell = content.spells[id];
      const fx = info(spell);
      // (A stance is a family of nothing with its icon over the head: scriptOf plays the cast alone.)
      const script = fx.family === 'none' && !fx.stance ? null : scriptOf(l.line, id, casterSpec);
      const row: Row = { label: l.line, key: l.line, kind: script ? 'spell' : 'dead', script, spellId: id, icon: spell, family: fx.family, school: fx.school, opts: optsOf(fx) };
      (script ? live : dead).push(row);
    }
    // The pet as the game's fight scene has it: a caster (the Imp) casts its school standing behind its owner, a beast swings in melee and runs to the monster.
    const petSpec: ActorSpec | null = pet ? (pet.caster ? casterPetSpec(content, pet.creature, casterSpec) : beastPetSpec(casterSpec)) : null;
    // Its own lines, a group of their own: played by the pet's unit, named `pet:<Line>` in the hash.
    const petRows: Row[] = [];
    if (pet && petSpec) {
      const liveP: Row[] = [];
      const deadP: Row[] = [];
      for (const l of pet.lines) {
        const id = l.ranks[0].id;
        const spell = content.spells[id];
        const fx = spellFx(spell, { kind: 'cast' }, petSpec, lookupSpell);
        const script = fx.family === 'none' && !fx.stance ? null : scriptOf(l.line, id, petSpec, true);
        (script ? liveP : deadP).push({ label: l.line, key: PET_KEY + l.line, pet: true, kind: script ? 'spell' : 'dead', script, spellId: id, icon: spell, family: fx.family, school: fx.school, opts: optsOf(fx) });
      }
      petRows.push(...liveP, ...deadP);
      // A beast's blows (the swing of the sim's pet unit: record spell 0), whatever the client draws for them.
      if (!pet.caster) {
        const swing = spellFx(undefined, { kind: 'hit' }, petSpec, lookupSpell);
        petRows.push({ label: 'Auto-attack', key: PET_KEY + 'Auto-attack', pet: true, kind: 'extra', script: autoScript(PET_UNIT), family: swing.family, school: swing.school, opts: optsOf(swing) });
      }
    }
    const extras: Row[] = [];
    const auto = info(undefined, 'hit');
    extras.push({ label: 'Auto-attack', key: 'Auto-attack', kind: 'extra', script: autoScript(), family: auto.family, school: auto.school, opts: optsOf(auto) });
    extras.push({ label: 'Level up', key: 'Level up', kind: 'extra', script: { label: 'Level up', recs: [], end: DING_MS, special: 'ding' }, family: 'special', school: '', opts: [] });
    extras.push({ label: 'Hearthstone', key: 'Hearthstone', kind: 'extra', script: { label: 'Hearthstone', recs: [], end: HEARTH_END_MS, special: 'hearth' }, family: 'special', school: '', opts: [] });
    const rows: Row[] = [...live, ...dead, ...petRows, ...extras, { label: PLAY_ALL, key: PLAY_ALL, kind: 'all', script: null, family: '', school: '', opts: [] }];
    const playable = rows.filter((r) => r.script);
    const ALL = rows.length - 1;

    const me = mateOf(ws, 'Toi', cls, race, { me: true });
    const tank = mateOf(ws, 'Bouclidur', 'Guerrier', tankRace, { role: 'tank' });
    // The pet's Mate as the sim's petsOf makes it: a hunter's beast has no `creature` (it is its race's), a warlock's demon has.
    const petMate = pet ? mateOf(ws, pet.name, cls, race, { pet: true, owner: OWNER, ...(pet.demon ? { creature: pet.creature } : {}) }) : null;
    const petForm: FoeSpec | null = pet ? { display: pet.display } : null;
    let foeForm: FoeSpec | null = null;
    const setTarget = (d: number | null): void => {
      foeForm = d === null ? null : { display: d };
    };
    const targetNow = (): number | null => picked ?? defaultTarget();
    setTarget(targetNow());
    const caster: Fighter = { mate: me, spec: casterSpec, home: HOME[1], feet: SLOT_FEET[1], spells: [] };
    // The pet stands where the fight scene puts it (render/slots.ts petSpot: a beast in front of its owner, a caster behind), on the line of the pets.
    const petF: Fighter | null = pet && petMate && petSpec ? { mate: petMate, spec: petSpec, home: petSpot(caster.home, pet.caster)[0], feet: petSpot(caster.home, pet.caster)[1], spells: [] } : null;
    // The ally stands two slots behind the caster (the fourth slot: render/slots.ts slotAt), out of the missiles' path and clear of the pet.
    const tankF: Fighter = { mate: tank, spec: tankSpec, home: HOME[2] - 26, feet: GZ + 18, spells: [] };
    // (The pet comes before its owner, as the scene's partyOrder has it.)
    const party = petF ? [tankF, petF, caster] : [tankF, caster];
    const units = new Map<string, Mate>([['hero', me], [TANK_UNIT, tank]]);
    if (petMate) units.set(PET_UNIT, petMate);
    const foeUnits = new Map([['foe0', 0]]);
    // The monster's place: the default, or the slider's distance from the caster, kept between the caster and the canvas's edge.
    const distMax = Math.max(DIST_MIN, W - DIST_EDGE - caster.home);
    const distNow = (): number => Math.round(Math.min(distMax, Math.max(DIST_MIN, distance ?? FOE_X - caster.home)));
    const foes: Array<[number, number]> = [[caster.home + distNow(), GZ + 20]];

    const firstPet = rows.findIndex((r) => r.pet);
    const rowHtml = rows.map((r, i) => {
      let icon = '<span class="fxico"></span>';
      if (r.icon) {
        try {
          icon = `<img class="fxico" src="${spellIcon(r.icon)}" alt="">`;
        } catch {
          // A spell without an icon keeps the blank square.
        }
      }
      const id = r.spellId !== undefined ? `<span class="fxid">#${r.spellId}</span>` : '<span class="fxid"></span>';
      const chips = r.kind === 'dead' ? '<span class="fxnone">no effect of its own</span>' : r.kind === 'all' ? '' : `<span class="chip">${esc(r.family)}</span>${r.school ? `<span class="chip school-${esc(r.school)}">${esc(r.school)}</span>` : ''}`;
      const head = i === firstPet && pet ? `<div class="fxgroup">Pet · ${esc(pet.name)}</div>` : '';
      if (r.kind === 'all') return `<button class="fxrow all" data-i="${i}"><span class="fxico loop">&#8635;</span><span class="fxname">${esc(r.label)}</span></button>`;
      return `${head}<button class="fxrow${r.kind === 'dead' ? ' dead' : ''}" data-i="${i}" data-key="${esc(r.key)}"${r.kind === 'dead' ? ' disabled' : ''}>${icon}<span class="fxname">${esc(r.label)}</span>${id}${chips}</button>`;
    }).join('');

    root.innerHTML = `<div class="fxz">
      <div class="fxlist">${rowHtml}</div>
      <div class="fxmain">
        <div class="fxcap">${esc(classLabel(cls))} spell effects</div>
        <canvas class="fxcv" width="${W * 2}" height="${H * 2}"></canvas>
        <div class="fxbar">
          <button class="t-play">Pause</button><button class="t-restart">Restart</button><button class="t-step" title="One 16 ms frame forward">Step</button>
          <span class="t-speeds">${SPEEDS.map((s) => `<button data-speed="${s}">${s}×</button>`).join('')}</span>
          <input class="t-scrub" type="range" min="0" max="1000" step="1" value="0">
          <span class="t-time">0 ms</span>
        </div>
        <div class="fxref">
          <div class="fxrefhead"><b>Reference</b><button class="t-copy">Copy reference</button></div>
          <div class="fxrefline"></div>
          <div class="fxrefchips"></div>
          <div class="fxrefopts"></div>
        </div>
        <div class="fxtarget">
          <label>Target monster <input class="t-q" type="text" placeholder="name or display id" autocomplete="off"></label>
          <span class="t-cur"></span>
          <div class="t-results"></div>
        </div>
        <div class="fxdist">
          <label>Target distance <input class="t-dist" type="range" min="${DIST_MIN}" max="${distMax}" step="1" value="${distNow()}"></label>
          <span class="t-distv"></span>
          <button class="t-distreset">Default</button>
        </div>
        ${race !== ws.state.race ? `<div class="fxnote">${esc(raceLabel(ws.state.race))} cannot be a ${esc(classLabel(cls))}: ${esc(raceLabel(race))} instead.</div>` : ''}
      </div>
    </div>`;

    const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
    const cv = q<HTMLCanvasElement>('.fxcv');
    const rowBtns = [...root.querySelectorAll<HTMLButtonElement>('.fxrow')];
    const playBtn = q<HTMLButtonElement>('.t-play');
    const scrub = q<HTMLInputElement>('.t-scrub');
    const timeEl = q('.t-time');
    const vg = cv.getContext('2d')!;
    const off = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const g = off.getContext('2d', { willReadFrequently: true })!;
    const choreo = new Choreo();
    let juice = new Juice();
    const fx = new FxDirector();

    /** The script clock (ms), the transport and what the director started. */
    let t = 0;
    let playing = true;
    let speed = 1;
    let stepReq = false;
    let last = 0;
    let delivered = 0;
    let run: object = {};
    /** The level-up or hearthstone script: the caster's body is hidden a moment into the flash. */
    let hearthGone = false;
    let current = 0;
    let loopStep = 0;
    const spawns = new Map<string, { t: number; n: number }>();
    let spawnsDirty = true;

    const playingRow = (): Row => (current === ALL ? playable[loopStep] : rows[current]);
    const playingScript = (): FxScript => playingRow().script!;
    // A druid casts a form's spell in the form (the owner, 2026-11-25): the bear's Maul and Growl as the bear, the cat's Claw and Rake as the cat, drawn as the game draws
    // a druid in it (a beast of the race's `forms`, in melee: render/actor.ts formOf). A spell of no form (Wrath, a heal, a shapeshift) keeps the druid's own shape.
    const raceForms = cls === 'Druide' ? raceById(content, race)?.forms : undefined;
    const meleeSpec: ActorSpec = { ...casterSpec, look: { ...casterSpec.look, attack: 'melee' } };
    // A ranged shot or missile (Hammer of Wrath, 30 yd) is cast from the caster's own place, at the distance slider's gap: a melee class would otherwise run to contact
    // first and the flight would be a few px (the owner, 2026-11-25: "still cast up close in the workshop, so I can't see it"). The body is still drawn as itself.
    const castFromHome: ActorSpec = { ...casterSpec, look: { ...casterSpec.look, attack: 'cast' } };
    const standsOff = (): boolean => {
      const row = playingRow();
      const spell = !row.pet && row.spellId !== undefined ? content.spells[row.spellId] : undefined;
      return casterSpec.look.attack === 'melee' && !!spell && spell.range >= 15 && (row.family === 'shot' || row.family === 'bolt');
    };
    const casterForm = (): FoeSpec | null => {
      const row = playingRow();
      const spell = !row.pet && row.spellId !== undefined ? content.spells[row.spellId] : undefined;
      if (!raceForms || !spell || spell.effects.some((e) => e.kind === 'shapeshift')) return null;
      const bear = (spell.stances & FORM_BITS.bear) !== 0, cat = (spell.stances & FORM_BITS.cat) !== 0;
      return bear ? { display: raceForms.bear } : cat ? { display: raceForms.cat } : null;
    };
    /** When the last one-shot the row started ends (ms): kept across replays of the row, so a seek can reach its fade. */
    let fxEnd = 0;
    const scrubMax = (): number => Math.max(playingScript().end + TAIL_MS, fxEnd > 0 ? fxEnd + FADE_PAD_MS : 0);

    fx.onSpawn = (name, _x, _y, ms) => {
      const at = Math.round(t);
      const s = spawns.get(name);
      if (s) s.n++;
      else spawns.set(name, { t: at, n: 1 });
      spawnsDirty = true;
      if (at + ms > fxEnd) {
        fxEnd = at + ms;
        scrub.max = String(scrubMax());
      }
    };

    /** The hash of the row playing (its own label even inside Play all, so the line can be pasted). */
    const hashNow = (rowKey = rows[current].key): string => {
      const tg = targetNow();
      const custom = picked !== null && picked !== defaultTarget();
      const query: Record<string, string> = {};
      if (custom && tg !== null) query.target = String(tg);
      if (distance !== null) query.dist = String(distNow());
      return hashOf('characters', [heroKey, 'fx', rowKey], Object.keys(query).length ? query : undefined);
    };
    const refLine = (): string => {
      const r = playingRow();
      const pf = [...spawns].map(([n, s]) => `${fxFile(n)} @${s.t}${s.n > 1 ? ` ×${s.n}` : ''}`);
      return [classLabel(cls), r.key, r.spellId !== undefined ? `spell ${r.spellId}` : '', r.family, r.school, `pixelfx: ${pf.length ? pf.join(', ') : '(none yet)'}`, `#${hashNow(r.key)}`].filter((p) => p !== '').join(' · ');
    };
    const refresh = (): void => {
      const r = playingRow();
      const pf = [...spawns];
      q('.fxrefline').textContent = refLine();
      q('.fxrefchips').innerHTML = `<span class="chip cls">${esc(classLabel(cls))}</span><span class="chip">${esc(r.key)}</span>${r.spellId !== undefined ? `<span class="chip">spell ${r.spellId}</span>` : ''}<span class="chip">${esc(r.family)}</span>${r.school ? `<span class="chip">${esc(r.school)}</span>` : ''}` +
        (pf.length ? pf.map(([n, s]) => `<span class="chip fxn" title="${esc(n)}">${esc(fxFile(n))} <i>@${s.t}${s.n > 1 ? ` ×${s.n}` : ''}</i></span>`).join('') : '<span class="fxnone">no pixelfx effect started yet</span>');
      q('.fxrefopts').textContent = r.opts.length ? `SpellFx options: ${r.opts.join(', ')}` : 'SpellFx options: none set';
      spawnsDirty = false;
    };

    const restart = (): void => {
      t = 0;
      delivered = 0;
      run = {};
      fx.clear();
      juice = new Juice();
      hearthGone = false;
      spawns.clear();
      spawnsDirty = true;
    };

    /** Plays the fight up to `at`: delivers the records due, steps the choreography, ages the juice and the director by `dt`. */
    const stepAt = (at: number, dt: number): FightFrame => {
      t = at;
      const script = playingScript();
      caster.spec = casterForm() ? meleeSpec : standsOff() ? castFromHome : casterSpec;
      const fresh: CombatRecord[] = [];
      while (delivered < script.recs.length && script.recs[delivered].t <= at) fresh.push(script.recs[delivered++]);
      if (petF && pet) petF.hand = petHand(content, pet.creature);
      const fi: FightIn = {
        id: run, t: at, after: 0, party, foes, records: fresh, seq: delivered, units, foeUnits,
        hp: () => ({ hp: 1000, max: 1000 }), spell: (id) => content.spells[id], slotOf: () => null, leeroy: null, afk: null, big: false,
        // A totem line's script: its totem stands in front of the caster (its records are drawn from there).
        totems: script.totem ? new Map([[TOTEM_UNIT, [caster.home + TOTEM_DX, caster.feet + TOTEM_DY] as const]]) : undefined,
        // A transform (Polymorph) turns the monster into the creature it names, as the zone's own scene gives it (render/zone-scene.ts morphLook).
        morph: { display: (s) => content.creatures[s.morph ?? ''].display, height: (d) => foeHeight({ display: d }) },
      };
      const f = choreo.step(fi);
      juice.add(f.impacts);
      juice.update(dt);
      // The level-up and the hearthstone play on the caster; the spells' effects start from the frame.
      const x = f.acts.get(me)?.x ?? caster.home;
      if (script.special === 'ding') fx.levelUp(Math.max(0, DING_MS - at), x, caster.feet);
      else if (script.special === 'hearth') {
        if (at < HEARTH_CAST_MS) fx.hearthCast('Toi', x, caster.feet);
        else hearthGone = fx.hearthOut('Toi', x, caster.feet);
      }
      fx.step(f, party, dt, 1);
      return f;
    };

    /** Replays the script from 0 to `ms` in 16 ms steps, so every record lands when it would have; the clock stops there. */
    const seek = (ms: number): void => {
      restart();
      stepAt(0, 0);
      let s = 0;
      while (s < ms) {
        const d = Math.min(FRAME_MS, ms - s);
        s += d;
        stepAt(s, d);
      }
    };

    const syncUi = (): void => {
      playBtn.textContent = playing ? 'Pause' : 'Play';
      for (const b of root.querySelectorAll<HTMLButtonElement>('[data-speed]')) b.classList.toggle('on', Number(b.dataset.speed) === speed);
      scrub.max = String(scrubMax());
    };

    const select = (i: number, replaceHash = true): void => {
      current = i;
      loopStep = 0;
      fxEnd = 0;
      rowBtns.forEach((b, k) => b.classList.toggle('on', k === i));
      // (A row far down the list, the pet's, comes into view.)
      rowBtns[i]?.scrollIntoView({ block: 'nearest' });
      restart();
      playing = true;
      syncUi();
      if (replaceHash) ws.replace(hashNow(rows[i].key));
      refresh();
    };

    const pause = (): void => {
      playing = false;
      syncUi();
    };

    rowBtns.forEach((b, k) => {
      if (rows[k].kind !== 'dead') b.onclick = () => select(k);
    });
    selectLabel = (label) => {
      const i = label === undefined ? -1 : rows.findIndex((r) => r.key === label && r.kind !== 'dead');
      if (i >= 0 && i === current && builtOnce) return;
      select(i >= 0 ? i : Math.max(0, rows.findIndex((r) => r.kind !== 'dead')), i >= 0 ? false : true);
    };
    let builtOnce = false;

    playBtn.onclick = () => {
      playing = !playing;
      syncUi();
    };
    q('.t-restart').onclick = () => {
      restart();
      playing = true;
      syncUi();
    };
    q('.t-step').onclick = () => {
      playing = false;
      stepReq = true;
      syncUi();
    };
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      b.onclick = () => {
        speed = Number(b.dataset.speed);
        syncUi();
      };
    }
    scrub.oninput = () => {
      pause();
      seek(Number(scrub.value));
    };
    const copyBtn = q<HTMLButtonElement>('.t-copy');
    copyBtn.onclick = () => {
      void copyText(refLine()).then(() => {
        copyBtn.textContent = 'Copied';
        setTimeout(() => (copyBtn.textContent = 'Copy reference'), 1200);
      });
    };

    // The target picker.
    const qIn = q<HTMLInputElement>('.t-q');
    const results = q('.t-results');
    const curEl = q('.t-cur');
    const showTarget = (): void => {
      const d = targetNow();
      curEl.textContent = d === null ? 'no baked creature' : `${nameOfDisplay(d)} · display ${d}`;
    };
    qIn.oninput = () => {
      results.replaceChildren(
        ...findTargets(qIn.value).map((d) => {
          const b = document.createElement('button');
          b.textContent = `${nameOfDisplay(d)} · ${d}`;
          b.onclick = () => {
            picked = d;
            builtTarget = d;
            setTarget(d);
            showTarget();
            ws.replace(hashNow(rows[current].key));
            refresh();
          };
          return b;
        }),
      );
    };
    showTarget();

    // The distance slider: moves the monster and replays up to the same moment, so a missile's flight can be seen longer or shorter.
    const distIn = q<HTMLInputElement>('.t-dist');
    const distVal = q('.t-distv');
    const showDist = (): void => {
      distIn.value = String(distNow());
      distVal.textContent = `${distNow()} px${distance === null ? ' (default)' : ''}`;
    };
    const moveFoe = (): void => {
      foes[0][0] = caster.home + distNow();
      showDist();
      ws.replace(hashNow(rows[current].key));
      seek(t);
    };
    distIn.oninput = () => {
      distance = Number(distIn.value);
      moveFoe();
    };
    q<HTMLButtonElement>('.t-distreset').onclick = () => {
      distance = null;
      moveFoe();
    };
    showDist();

    dev.fx = {
      play: (label) => {
        const i = rows.findIndex((r) => r.key === label && r.kind !== 'dead');
        if (i >= 0) select(i);
      },
      seek: (ms) => {
        if (ms === null) {
          restart();
          playing = true;
          syncUi();
          return;
        }
        pause();
        seek(ms);
      },
    };

    tick = (now) => {
      if (!root.isConnected || q('.fxcv') !== cv) return;
      const real = last ? Math.min(100, now - last) : 0;
      last = now;
      let dt = 0;
      if (playing) dt = real * speed;
      else if (stepReq) dt = FRAME_MS;
      stepReq = false;
      if (playing && t > scrubMax()) {
        if (current === ALL) {
          loopStep = (loopStep + 1) % playable.length;
          fxEnd = 0;
        }
        restart();
        syncUi();
        refresh();
        dt = 0;
      }
      const f = stepAt(t + dt, dt);
      const [sky, ground] = groundColors(ws.state.ground);
      const mAct = f.acts.get(me);
      const tAct = f.acts.get(tank);
      const pAct = petMate ? f.acts.get(petMate) : undefined;
      const mx = mAct?.x ?? caster.home;
      const script = playingScript();
      const white = (script.special === 'ding' && dingWhite(DING_MS - t)) || (script.special === 'hearth' && t >= HEARTH_CAST_MS - 150 && !hearthGone);
      const tx = tAct?.x ?? tankF.home;
      g.save();
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      g.fillStyle = ground;
      g.fillRect(0, GZ + 6, W, H);
      const [dx, dy] = juice.offset();
      g.translate(dx, dy);
      shadow(g, tx, tankF.feet, 12);
      shadow(g, mx, caster.feet, 12);
      const px = pAct?.x ?? petF?.home ?? 0;
      if (petF && petForm && foeBox(petForm)) shadow(g, px, petF.feet, foeShadow(petForm));
      // Turned into a sheep (a Polymorph), the monster is drawn as the creature the spell names, wandering on its walk row (render/monsters.ts foeDress).
      const fa = f.foes[0];
      const look = foeForm ? foeDress(foeForm, fa) : null;
      const morphed = !!look && look !== foeForm;
      const foeX = morphed && fa ? fa.x : foes[0][0];
      if (look) shadow(g, foeX, foes[0][1], foeShadow(look));
      fx.draw(g, 'back');
      // Back to front by feet: the two heroes, the pet (on the line of the pets, in front of them), the monster.
      const bodies: Array<{ feet: number; draw: () => void }> = [tankF, caster].map((p) => ({
        feet: p.feet,
        draw: () => {
          if (p === caster && hearthGone) return;
          const form = p === caster ? casterForm() : null;
          if (form && foeBox(form)) {
            const fAct = mAct;
            drawFoe(g, form, (fAct && FORM_POSE[fAct.pose]) ?? 'idle', petFrame(form, fAct, now), mx, p.feet, { tint: fAct?.tint ?? 'none', right: fAct ? !fAct.left : true });
            return;
          }
          const [s, a, x] = p === caster ? [casterSpec, mAct, mx] as const : [tankSpec, tAct, tx] as const;
          // A buff the body shows (Fade, Shadowform): drawn as the game's scenes draw it (render/combat.ts Veil).
          const veil = f.veils?.get(p.mate);
          if (veil) g.globalAlpha = veil.alpha;
          drawActor(g, s, a?.pose ?? 'ready', a ? actFrame(s, a) : 0, x, p.feet, { tint: p === caster && white ? 'white' : veil?.shadow && (a?.tint ?? 'none') === 'none' ? 'shadow' : a?.tint });
          g.globalAlpha = 1;
        },
      }));
      // The pet is drawn as the scene draws it (zone-scene.ts): a creature of the world on its row of the pose, running with the choreography's x, facing the monster.
      if (petF && petForm && foeBox(petForm)) {
        bodies.push({ feet: petF.feet, draw: () => drawFoe(g, petForm, (pAct && FORM_POSE[pAct.pose]) ?? 'idle', petFrame(petForm, pAct, now), px, petF.feet, { tint: pAct?.tint ?? 'none', right: pAct ? !pAct.left : true }) });
      }
      // Turned into a sheep, the monster walks its row as the creature the spell names (render/monsters.ts foeDress).
      if (foeForm && look) {
        const [form, dress] = [foeForm, look];
        bodies.push({
          feet: foes[0][1],
          draw: () => {
            const [pose, frame] = morphed ? foePose(dress, fa, now, 0) : (['idle', foeIdleFrame(form, now)] as const);
            drawFoe(g, dress, pose, frame, foeX, foes[0][1], { tint: fa?.hit ? 'white' : 'none', ...(morphed && fa ? { right: fa.right } : {}) });
          },
        });
      }
      for (const b of bodies.sort((u, v) => u.feet - v.feet)) b.draw();
      // A totem line's totem: planted when the shaman casts (its drop and dust), lit by what it does.
      if (script.totem) {
        const planted = { id: TOTEM_UNIT, unit: {}, fight: {}, display: script.totem.display, element: script.totem.element, line: script.totem.line, x: caster.home + TOTEM_DX, feet: caster.feet + TOTEM_DY, at: 0, born: T0 + 110, gone: null, k: 1 } as unknown as Planted;
        drawPlanted(g, planted, planted.x, 1, now, t, choreo.totemPulse(TOTEM_UNIT));
      }
      fx.draw(g, 'front');
      g.restore();
      vg.imageSmoothingEnabled = false;
      vg.clearRect(0, 0, W * 2, H * 2);
      vg.drawImage(off, 0, 0, W * 2, H * 2);
      vg.font = "16px 'Skurri', sans-serif";
      vg.textAlign = 'center';
      vg.lineWidth = 3;
      vg.strokeStyle = '#000';
      for (const n of juice.numbers()) {
        vg.globalAlpha = n.alpha;
        vg.strokeText(n.text, n.x * 2, n.y * 2);
        vg.fillStyle = n.col;
        vg.fillText(n.text, n.x * 2, n.y * 2);
      }
      vg.globalAlpha = 1;
      timeEl.textContent = `${Math.round(t)} / ${scrubMax()} ms`;
      if (document.activeElement !== scrub) scrub.value = String(Math.round(t));
      if (spawnsDirty) refresh();
    };

    selectLabel(wanted);
    builtOnce = true;
  }

  const sig = (): string => `${fxRace(ws, ws.state.cls)}|${ws.state.cls}|${ws.state.gender}`;

  return {
    mount(r, w) {
      root = r;
      ws = w;
      content = w.content;
    },
    show(path, query) {
      wanted = path[0];
      const tq = Number(query.get('target'));
      if (query.get('target') !== null && Number.isFinite(tq) && mobNames().has(tq)) picked = tq;
      const dq = Number(query.get('dist'));
      if (query.get('dist') !== null && Number.isFinite(dq) && dq > 0 && dq !== distance) {
        distance = dq;
        builtTarget = null;
      }
      if (builtFor !== sig() || builtTarget !== (picked ?? defaultTarget()) || !tick) build();
      else selectLabel?.(wanted);
    },
    hide() {
      // Nothing global runs: the shell stops calling `frame`.
    },
    frame(now) {
      tick?.(now);
    },
    changed(what) {
      if (what === 'hero') {
        // Keep the spell when the new class has it.
        wanted = root.querySelector<HTMLElement>('.fxrow.on')?.dataset.key || undefined;
        build();
      }
    },
  };
}
