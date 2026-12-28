import { enOf } from '../content/names.ts';
import type { School } from '../assets/types.ts';
import type { SpellDef, SpellEffectDef, SpellTarget } from '../content/types.ts';
import { WAND_CLASSES } from '../sim/combat/stats.ts';
import type { CombatRecord } from '../sim/combat/types.ts';
import type { ActorSpec } from './actor.ts';

/*
 * What a spell looks like when the fight plays it: its family (a missile, a direct strike, a debuff put on the target, a
 * channel's stream, an area, a heal, a buff, a weapon blow…), read from the spell's own data (its damage class, its
 * effects, whether it channels, the client's missile speed), and the school whose six tones draw it. Pure: the
 * choreography (render/combat.ts) asks it once per record, the drawings (render/fx-director.ts) read the answer, in the
 * school's palette, and pop the skill's own client icon at its key moment so every skill is still named by its real
 * picture. Nothing here touches the sim.
 *
 * Decided on 2026-11-01 (the owner: « one effect per skill would be too much of a hassle… Families x schools + icon is
 * better ») after a spike of both styles on the warlock: a drawing per family, no table per skill.
 */

export type FxFamily =
  /** A missile (direct damage, a client speed > 0): Fireball, Frostbolt, Shadow Bolt, Wrath, Lightning Bolt, Death Coil, Firebolt, Arcane Missile. */
  | 'bolt'
  /** The weapon's projectile (dmgClass ranged): Auto Shot (spell 0), Arcane Shot, Serpent Sting, Multi-Shot, Hammer of Wrath (a hammer). */
  | 'shot'
  /** Direct, no travel (speed 0): Mana Burn, Fire Blast, Scorch, Smite, Mind Blast, the shocks, Immolate, Searing Pain, Judgement; a taunt (white). */
  | 'strike'
  /** An instant jagged arc from the caster to the target (by line: Chain Lightning, hopping). */
  | 'lightning'
  /** A column from above (by line: Starfire, Moonfire, Holy Fire). */
  | 'sky'
  /** A DoT or a debuff put on an enemy, no direct damage: Corruption, the Curses, Shadow Word: Pain, Hunter's Mark, a stun. */
  | 'afflict'
  /** A channel that leeches: Drain Life, Drain Soul, Drain Mana (the stream flows from the target to the caster). */
  | 'drain'
  /** A channel on one target: Arcane Missiles (its missiles fly as bolts), Mend Pet. */
  | 'stream'
  /** An area on the ground: Rain of Fire, Blizzard, Volley (channels), Flamestrike, Consecration (at once). */
  | 'rain'
  /** An instant burst around the caster: Arcane Explosion, Frost Nova, Thunder Clap, Demoralizing Shout, Whirlwind. */
  | 'nova'
  /** A direct heal: the beam (a chain hops: Chain Heal; a party heal glows on each: Prayer of Healing). */
  | 'heal'
  /** A HoT or an absorb on an ally: Renew, Rejuvenation, Power Word: Shield (a bubble). */
  | 'ward'
  /** A buff glowing on whoever receives it: Battle Shout, the Blessings, Demon Skin, Life Tap, Evocation (held), an imbue, a totem drop, a conjured stone. */
  | 'buff'
  /** A weapon blow (physical, melee): the plain swing (spell 0) or an ability (heavy; a bleed). */
  | 'slash'
  /** Rides a swing: a seal's, an imbue's or a damage shield's extra damage; no pose, a flash on the target. */
  | 'proc'
  /** Nothing of its own: shapeshifts, summoning a demon, conjuring food and drink. */
  | 'none';

/**
 * The kinds of debuff an `afflict` is drawn as (`plague`: Corruption's and Siphon Life's sickly cloud, by line). `stun` is a hard
 * stun (mech 12 or none), drawn as the client's stun swirl; `control` the other holds on the stun aura (a sleep, a banish, a
 * shackle, a transform) that keep their stars; `incapacitate` Repentance's; `fear` the client's skull and rune circle over a feared
 * head (an aura `fear` on an enemy, a shout's too); `silence` the breath held at a shadow silence's mouth.
 */
export type MarkKind = 'curse' | 'stun' | 'control' | 'incapacitate' | 'dot' | 'plague' | 'fear' | 'silence' | 'sigil' | 'flicker' | 'crack'
  // The hunter's two head states: Concussive Shot's daze (the client's cyan stars) and Scatter Shot's confusion (the glyphs @ # ? !).
  | 'daze' | 'confused'
  // The mage's Polymorph (and every transform): the victim is drawn as the creature, under the client's smoke, no mark over it.
  | 'morph';

/**
 * A drawing the data has no rule for, given by line (FX_BY_LINE) from the client's own model of the spell: the warlock's curses
 * (a skull, a small storm cloud), Amplify Curse's ring, the Coil's skull, Soul Fire's rock, and the three fire and shadow blows
 * with a hit of their own; the paladin's Judgement, Holy Light, Lay on Hands, Divine Favor, Hammer of Justice, Seal of Command's
 * strike, and the look of each blessing's rune (Kings wears Wisdom's); the priest's Smite, Holy Fire, the four direct heals (`lesserheal`,
 * `heal`, `greaterheal`, `flashheal`), Renew, Power Word: Shield (`pwshield`), Fortitude, Divine Spirit, Inner Fire, Power Infusion,
 * Inner Focus, Shadow Word: Pain and Psychic Scream's rings (`scream`); `manaburn` is read off the data (a shadow `powerBurn` of mana).
 */
export type FxLook =
  | 'agony' | 'weakness' | 'exhaustion' | 'elements' | 'amplify' | 'coil' | 'soulfire' | 'searing' | 'conflagrate' | 'shadowburn' | 'immolate'
  // The druid's: Healing Touch's butterflies on a gift that is no heal (Innervate), the Mark of the Wild's paw, Thorns, Tranquility's glints,
  // Nature's Swiftness' and Omen of Clarity's chest burst, Moonfire's flame cone and Starfire's ring, Faerie Fire, Insect Swarm, the feral strokes
  // (claw, shred, ravage, rake, rip, swipe, maul, bite), the stuns (bash, pounce), Growl, the Roar, Tiger's Fury, Enrage and Feral Charge's root.
  | 'wrath' | 'touch' | 'wild' | 'thorns' | 'tranquility' | 'swiftness' | 'moonfire' | 'starfire' | 'faerie' | 'swarm'
  | 'claw' | 'shred' | 'ravage' | 'rake' | 'rip' | 'swipe' | 'maul' | 'bite' | 'bash' | 'pounce' | 'growl' | 'roar' | 'fury' | 'enrage' | 'charge'
  // The paladin's: Judgement's star, Holy Light, Lay on Hands, Divine Favor, Hammer of Justice, Seal of Command's strike, the blessings' runes
  // (Righteous Fury's is `righteous`: the druid's Tiger's Fury holds `fury`).
  | 'judgement' | 'holylight' | 'layonhands' | 'favor' | 'justice' | 'command' | 'might' | 'wisdom' | 'sanctuary' | 'protection' | 'righteous'
  // The hunter's, on its pet (the client's own models): Mend Pet's heal and renewal, Bestial Wrath's roar at both heads (Intimidation is the blessing of Might's rune, `might`).
  | 'mend' | 'bestial'
  // The priest's.
  | 'smite' | 'holyfire' | 'lesserheal' | 'heal' | 'greaterheal' | 'flashheal' | 'renew' | 'pwshield' | 'fortitude' | 'spirit' | 'innerfire'
  | 'infusion' | 'focus' | 'pain' | 'scream' | 'manaburn'
  // The rogue's: each line plays its own models on the caster (the hand, the feet), on the target (the chest, the head) and while its aura lasts.
  | 'sinister' | 'backstab' | 'ghostly' | 'hemorrhage' | 'riposte' | 'eviscerate' | 'rupture' | 'garrote' | 'expose' | 'kidney' | 'cheapshot' | 'gouge' | 'kick' | 'feint'
  | 'slicedice' | 'evasion' | 'adrenaline' | 'flurry' | 'coldblood' | 'poison'
  // The shaman's: Flame Shock's crackling impact, the fire and frost wards' swirl on the caster, Earth Shock, Rockbiter, Windfury, Lightning Shield's orbs, Stormstrike, Chain Heal.
  | 'flameshock' | 'fireward' | 'frostward' | 'earthshock' | 'rockbiter' | 'windfury' | 'lightningshield' | 'stormstrike' | 'chainheal'
  // The hunter's self buffs (the aspects lane): each aspect's animal over the head, Quick Shots' and Rapid Fire's magic hands, Trueshot Aura's ring at the feet,
  // Deterrence's rings (cast, held), Feign Death (the client draws nothing of it).
  | 'hawk' | 'monkey' | 'cheetah' | 'quickshots' | 'rapidfire' | 'trueshot' | 'deterrence' | 'feign'
  // The hunter's shots: the ammo in the client's arcane lights (every arcane shot, and Aimed Shot), Multi-Shot's gold, Tranquilizing Shot's pale blue, Scatter Shot's
  // fireball, and Volley's arrows (a channel).
  | 'arcaneshot' | 'multishot' | 'blindingshot' | 'scatter' | 'volley';

/**
 * What a paladin's or a priest's cast gathers at the hand, the client's own: the holy ribbons by weight (`low`, `med`, `high`; a
 * priest's `high` also gathers at the feet), the magic rings (Divine Favor, Inner Focus, Fade: released as the pose ends), the fire
 * school's flames (Holy Fire).
 */
export type CastHand = 'low' | 'med' | 'high' | 'magic' | 'fire' | 'dark';

/** The paladin's hands: the three weights of the holy precast, and Divine Favor's magic rings. */
export type PaladinHand = Extract<CastHand, 'low' | 'med' | 'high' | 'magic'>;

/** The priest's hands: the holy ribbons in two weights, the fire school's flames (Holy Fire), the magic rings (Inner Focus, Fade). */
export type PriestHand = Extract<CastHand, 'low' | 'high' | 'fire' | 'magic' | 'dark'>;

/** The paladin's three permanent party auras, each with its own runes on the ground. */
export type PaladinAura = 'devotion' | 'retribution' | 'sanctity';

/**
 * What a shaman's totem does on screen (the client plays each totem's own spells, not its summon): the aura it puts on the party
 * (`gold` the buffs and Healing Stream, `blue` Mana Spring, `tide` Mana Tide), a burn pulsed on each foe around it (`magma`), the
 * ring of Fire Nova's blast (`nova`), the slow on a foe's feet (`bind`).
 */
export type TotemLook = 'gold' | 'blue' | 'tide' | 'magma' | 'nova' | 'bind';

/** The client's impact of a weapon ability on the body it strikes (a `slash`): Decisive Strike's ring, the blood burst, Maim, Sunder, Disarm, the shield blows', Slam's, Cleave's. */
export type WarBlow = 'decisive' | 'blood' | 'thirst' | 'maim' | 'sunder' | 'disarm' | 'bash' | 'slam' | 'cleave' | 'counter';

/**
 * Hunter (stings): the sting a ranged poison puts on its target, each the client's own model: Serpent Sting (a damage over time) flies the poison missile
 * and lands Bestow Disease's burst, its olive cloud held while the poison lasts; Scorpid Sting (a weakening) flies the scorpid missile and gathers violet at
 * the feet; Wyvern Sting (a sleep) flies the scorpid missile too, the sleeping Zs held over the head.
 */
export type StingKind = 'serpent' | 'scorpid' | 'wyvern';

/** The warrior's stances (the shapeshift's `form`), each drawn as its icon over the head when taken. */
export type Stance = 'battle' | 'defensive' | 'berserker';

/** What a self buff looks like in the client: Shield Wall's four crests, Shield Block's golden shell, Last Stand's rings and flush, Sweeping Strikes' hands and crown, the rages' roar and red hands. */
export type SelfLook = 'wall' | 'block' | 'laststand' | 'sweeping' | 'bloodrage' | 'deathwish';

/** The hunter's aspects, each with its animal's head over the caster (Hunter, aspects lane). */
export type Aspect = 'hawk' | 'monkey' | 'cheetah';

/** The aspect a posture line is (the hunter's `Aspect of …` lines), or null: the hero's own pick on the road pops its animal over them as a warrior's stance pops its icon. */
export function aspectOfLine(line: string | null): Aspect | null {
  const look = line ? FX_BY_LINE[line]?.look : undefined;
  return look === 'hawk' || look === 'monkey' || look === 'cheetah' ? look : null;
}

export type BoltShape = 'orb' | 'shard' | 'wisp' | 'spark' | 'mote' | 'zap' | 'missile' | 'arrow' | 'bullet' | 'hammer';

export interface SpellFx {
  family: FxFamily;
  /** The assets' school (it has `storm`): the spell's, unless a line says otherwise. */
  school: School;
  /** How long the missile flies, the last part of the lag (render/combat.ts LAG_MS): 250 for a bolt, 150 for a shot or a fast missile. */
  flightMs: number;
  shape?: BoltShape;
  /** A slash or a shot of an ability, not the plain swing or shot. */
  heavy?: boolean;
  /** A physical damage over time on an enemy: red drops. */
  bleed?: boolean;
  /** The n-th blow at the same time hops from the previous target (Chain Lightning, Chain Heal). */
  chain?: boolean;
  /** A party heal (glows, no beam), an area's rain or nova. */
  aoe?: boolean;
  /** A ward that absorbs (Power Word: Shield): a bubble, where a heal over time glows. */
  absorb?: boolean;
  /**
   * What the client draws for a caster's own absorb, where it is not the generic bubble: Ice Barrier's dome of ice (`ice`) and Mana Shield's
   * blue-violet bubble (`mana`), held while the absorb lasts; a school's Ward (`ward`: Fire, Frost and Shadow Ward), once, on the cast.
   */
  shell?: 'ice' | 'mana' | 'ward';
  /** A blow that heals its caster by what it deals (Death Coil): motes fly back to the hand when it lands. */
  leech?: boolean;
  /**
   * What a debuff put on an enemy is (an `afflict`; a bleed has its own flag): a curse, a stun, a damage over time, a mark (Hunter's Mark's sigil, Faerie Fire's flicker, an armor or attack debuff's cracks),
   * a transform (`morph`: the spell turns its victim into a creature, Polymorph's sheep, Hex's frog: the scene draws that creature, a puff of smoke hides each change, no mark over it).
   */
  mark?: MarkKind;
  /** An interrupt of the arcane school (Counterspell, the monsters' own): the client's green rune rings round the caster it cuts, where Kick, Pummel and Earth Shock snap a star. */
  counter?: boolean;
  /** A taunt: a shout at the monster, a strike with nothing to hit. */
  taunt?: boolean;
  /** A burst round the caster that is only auras (a shout, a scream, a roar): the school's light rises off them. */
  shout?: boolean;
  /** The Whirlwind: the fighter spins. */
  whirl?: boolean;
  /** A weapon ability's impact on its target (the client's own model of it: render/fx-director.ts `blowHit`); the plain swing and the other abilities have the steel one. */
  blow?: WarBlow;
  /** Hunter (stings): a ranged poison that puts an aura on its target (`stingOf`): its missile, its landing and what it holds. */
  sting?: StingKind;
  /** Execute's caster burns red in both hands as the blow falls. */
  hands?: boolean;
  /** A stance taken (the shapeshift's form): its icon pops over the head and holds three seconds. */
  stance?: Stance;
  /** A self buff the client draws its own way (see `SelfLook`); a held one (Last Stand, the rages) lasts as long as its aura. */
  self?: SelfLook;
  /** A party shout that gives attack power (Battle Shout): three red waves roll out from the caster's feet, nothing on the allies. */
  rally?: boolean;
  /** What a shout leaves on each enemy it weakens, popped over the head: the blue squiggle of an attack power debuff, the violet three of a slow. */
  shoutMark?: 'demo' | 'howl';
  /** A physical burst round the caster that slows the enemies around (Thunder Clap, Piercing Howl): the slowed ground lasts under each as long as the slow does. */
  slows?: boolean;
  /** A physical blow round the caster with a slow riding it (Thunder Clap): the client's shockwave and the sparks on each body. */
  thunder?: boolean;
  /** A run at the target (Charge): the red trail follows the hero's own run, the dust rises at both ends. */
  charge?: boolean;
  /** A held self channel wound in the client's water cyclone (Evocation), where the others glow. */
  cyclone?: boolean;
  /**
   * A burst sprayed in front of the caster, from the hand toward the foes (Cone of Cold, a dragon's breath): the damage's area is a
   * frontal cone (`area.at` cone, its angle in front, under 180°) of a school of magic; a physical one (Wing Buffet) stays a shock.
   */
  cone?: boolean;
  /** A ground area of damage over time with no blow (Consecration): a glow on the ground, where Flamestrike drops a column. */
  ground?: 'glow';
  /**
   * An instant burst of fire round its caster, ten yards or wider (Blast Wave, the Fire Novas, Flamebreak, Explosion, Armageddon): the
   * client's fire nova (firenova_area), a disc of white fire and a ring of streaks racing out over the floor with a wall of red smoke,
   * and an ember burst on each body it strikes. A smaller one (a damage shield, Magma Totem's pulse, Immolation) stays the nova's ring.
   */
  blast?: boolean;
  /** A buff that raises a friend's Intellect, of a school of magic (Arcane Intellect): the client's arcane eye over their head, where the others glow up the body. */
  intellect?: boolean;
  /** A frost aura that raises a friend's armor (Frost Armor, Ice Armor, the monsters' Frost Armor): the client's frosted shield over their head. */
  frostArmor?: boolean;
  /** An arcane aura that raises a friend's resistances (Mage Armor, the monsters' Resist Arcane): the client's violet rune shield over their head. */
  mageArmor?: boolean;
  /**
   * The client's own look of one of the mage's utility lines, each read off what its effects do (`utilityOf`): a conjuring (Conjure Food and
   * Water: the teal knot at the hand, no glow on a receiver), `amplify` / `dampen` (an aura that raises / lowers the damage and the healing
   * taken: red rune rings / a violet haze on the receiver), `power` (a self aura that adds a percent to the spells' damage: Arcane Power's
   * blue zaps), `combustion` (a fire spell's self aura on the crit chance: the flame ribbons), `coldSnap` (a reset of a school's cooldowns,
   * frost's: the ice ribbons), `presence` (by line: Presence of Mind's ring on the floor).
   */
  utility?: 'conjure' | 'amplify' | 'dampen' | 'power' | 'combustion' | 'coldSnap' | 'presence';
  /**
   * A frost spell that stuns its own caster and makes them immune to a school (Ice Block): the caster is encased in the client's boulder of ice
   * for as long as the aura lasts, and it bursts when it ends. A lasting state of the body (render/combat.ts `noteAura`).
   */
  iceBlock?: boolean;
  /**
   * A frost spell that roots its enemies (Frost Nova, Chains of Ice, Frostbite, the monsters' Frost Nova and Ice Blast): each body it roots
   * stands in a crown of ice for as long as the root lasts. A lasting state of the body, whatever the spell's family (a nova, a debuff).
   */
  frozen?: boolean;
  /**
   * A root that is not frost's (Entangling Roots and Entangle `roots`, a web or a net `web`, a shadow root's shackle `school`): the body wears
   * a lasting mark of that kind from the aura's gain to its fade, whatever the spell's family (#246).
   */
  root?: 'roots' | 'web' | 'school';
  /** What a channel on one target gives: missiles (Arcane Missiles: each flies as a bolt, no beam), a gift to an ally (Mend Pet), else a flay of the enemy (Mind Flay). */
  stream?: 'missiles' | 'give' | 'flay';
  /** The named drawing a line gives its spell (FX_BY_LINE): which of the client's own models it plays. */
  look?: FxLook;
  /** A drain, or a channel that gives life, in the ramp of what it takes (Drain Life and Health Funnel green, Drain Soul violet, Drain Mana blue). */
  funnel?: 'life' | 'soul' | 'mana';
  /** A fire blow that sets its target aflame on top of what it deals (a damage over time with the blow: Immolate, Flame Shock): the body burns for as long as the aura lasts. */
  burn?: boolean;
  /** A buff that is a tap: life into mana (Life Tap), the pet's mana into the caster's (Dark Pact, played on both). */
  tap?: 'life' | 'pact';
  /** A shadow school armor on its caster (Demon Skin, Demon Armor): a demon's plate over the head. */
  skin?: boolean;
  /** A direct heal that leaves a heal over time on its target too (Regrowth): the HoT's leaves are held on the body. */
  hot?: boolean;
  /** A buff or a blow whose aura is drawn held on its body from its gain to its fade (Thorns' ring, Tiger's Fury, Enrage), as a debuff's mark is; a stun is held by its mark (Bash, Pounce: render/combat.ts). */
  hold?: boolean;
  /** A seal on its paladin (a self buff with a melee `seal` or a `judgementSpell`): the client's rising crown of runes. */
  seal?: boolean;
  /** A permanent party aura of holy magic (Devotion, Retribution, Sanctity): the runes on the ground at each member's feet, and held under the one who bears it. */
  aura?: PaladinAura;
  /** A shield raised in the off hand (the holy school's Holy Shield: it needs one): the client's burst at the shield's hand. */
  bulwark?: boolean;
  /** A holy burst of damage round the caster (Holy Nova): the client's dome of light, and a flash on each body it strikes. */
  dome?: boolean;
  /** A heal that lands on the whole party (a `heal` effect aimed at the `party`: Prayer of Healing): a sunburst round its caster, a shower over each member's head. */
  mass?: boolean;
  /** The debuff that turns the enemy's life to the caster's (a `vampiric` aura: Vampiric Embrace): a violet sunburst on the chest. */
  embrace?: boolean;
  /** A self buff the body itself shows: Fade's half-transparent body (a negative `threatFlat` on self), Shadowform's violet one (a permanent form that shuts a school). */
  veil?: 'fade' | 'shadow';
  /** A paladin's blessing (Might, Wisdom, Kings, Sanctuary, Protection, Righteous Fury): its emblem, drawn by `blessing-logo`, pops over the receiver's head. */
  emblem?: BlessingEmblem;
  /** What a paladin's or a priest's cast gathers at the hand (set only when the caster is one: a monster's or another class's keeps its school's). */
  hand?: CastHand;
  /** A shaman's totem being planted (the summon spell): the cast pose and the icon, no light at the hand (the client plays the caster's animation alone: the totem is the look). */
  drop?: boolean;
  /** A cast the client gives no precast at the hand (the hunter's self buffs: what it draws is the release, the head, the feet): the cast pose and the icon, no gathering. */
  bare?: boolean;
  /** What a record by a totem looks like on screen (`totemFx`, set by the choreography for the totems' own records): an aura on the party, a pulse, a ring, a slow. */
  totem?: TotemLook;
  /** A channel (the spell's own channelMs): no precast gathers at the hand, as in Classic, where a channel has no cast time (Arcane Missiles, Drain Life, Blizzard, Evocation…). */
  channel?: boolean;
  /** A fire missile cast over five seconds or more (Pyroblast): the client's big molten ball (pyroblast), where the others fly the Fireball's (fireball). */
  bigBolt?: boolean;
  /**
   * A direct fire blow with no damage over time on its target, by its cast: one cast over time scorches the body (Scorch, Searing Pain,
   * the monsters' own), an instant one sets it alight a moment (Fire Blast, a monster's Flames or Scald): the client's two fire hits.
   */
  fireBlow?: 'scorch' | 'blast';
  /** The skill's client icon name (SpellDef.icon), popped at its key moment. */
  icon?: string;
}

export type FxCaster = Pick<ActorSpec, 'look' | 'weapon'> & { id?: string };

/* ---------- the by-line exceptions the data can't say ---------- */

/** Merged over the rules' answer: the shaman's lightning flashes blue and white, three spells fall from the sky, a whirlwind is a ring. */
export const FX_BY_LINE: Readonly<Record<string, Partial<SpellFx>>> = {
  'Lightning Bolt': { school: 'storm', shape: 'zap' },
  'Chain Lightning': { family: 'lightning', school: 'storm', chain: true },
  // The orbs of lightning held on the body while the aura lasts (the monsters' Lightning Shield, by name, the same), and Stormstrike's lightning on the target.
  'Lightning Shield': { school: 'storm', look: 'lightningshield' },
  Stormstrike: { look: 'stormstrike' },
  // Chain Heal, whose data says nature, is the client's holy: its high holy precast on the hands and a gold star flash on each body it reaches.
  'Chain Heal': { school: 'holy', look: 'chainheal' },
  // The paladin's judgement, whichever seal released it: the client's low holy star on the target's chest and a smaller one on the
  // paladin's (render/fx-director.ts); the judgement's own debuff holds no loop. Smite, Exorcism and the monsters' holy strikes keep the light alone.
  Judgement: { look: 'judgement' },
  'Judgement of Righteousness': { look: 'judgement' },
  'Judgement of the Crusader': { look: 'judgement' },
  'Judgement of Command': { look: 'judgement' },
  Starfire: { family: 'sky', look: 'starfire' },
  Moonfire: { family: 'sky', look: 'moonfire' },
  Wrath: { look: 'wrath' },
  'Holy Fire': { family: 'sky', look: 'holyfire' },
  // The warlock's Drain Soul flows from the target to the caster as Drain Life does, in the client's violet; Tranquility is a held nature glow round the druid, not a rain.
  'Drain Soul': { family: 'drain', funnel: 'soul' },
  Tranquility: { family: 'buff', look: 'tranquility' },
  // The druid's, each from the client's own model of the spell (render/fx-director.ts). Moonfire and Starfire are the Balance's own cone and
  // ring instead of the column, Wrath its lightning ball (not every nature missile: a spit or a poison bolt keeps the school's orb); the buffs
  // and debuffs, the strokes and the roars are by line, since no rule of the data says them (a heal and a heal over time of the nature school
  // and the nature hands are rules: render/fx-director.ts). A monster that bears the same name (a bear's Maul, a cat's Rake, a pet's Claw
  // and Growl) is drawn the same, but for Enrage: a boss's frenzy is another spell and keeps the school's glow (ONLY_CLASS).
  'Mark of the Wild': { look: 'wild' },
  "Nature's Grasp": { look: 'wild' },
  Thorns: { look: 'thorns', hold: true },
  Innervate: { look: 'touch' },
  'Omen of Clarity': { look: 'swiftness' },
  "Nature's Swiftness": { school: 'nature', look: 'swiftness' },
  'Faerie Fire': { look: 'faerie' },
  'Faerie Fire (Feral)': { look: 'faerie' },
  'Insect Swarm': { look: 'swarm' },
  Claw: { look: 'claw' },
  Shred: { look: 'shred' },
  Ravage: { look: 'ravage' },
  Rake: { look: 'rake' },
  Rip: { look: 'rip' },
  Swipe: { look: 'swipe' },
  Maul: { look: 'maul' },
  'Ferocious Bite': { look: 'bite' },
  Bash: { look: 'bash' },
  Pounce: { look: 'pounce' },
  Growl: { look: 'growl' },
  'Demoralizing Roar': { look: 'roar' },
  "Tiger's Fury": { look: 'fury', hold: true },
  Enrage: { look: 'enrage', hold: true },
  'Feral Charge': { look: 'charge' },
  // Hunter (pet): the beast's Bite (the pet's own line: no monster of the world bears the name) is the client's decisivestrike_impact_chest on the
  // chest and no smear before it, the Decisive Strike's ring the warrior's blows land; its Claw and Growl are the druid's lines above, one model each.
  Bite: { look: 'bite', blow: 'decisive' },
  // Hunter (pet): its spells on the pet. Mend Pet has no beam in the client: the Heal's gold on the pet as the channel opens and Renew's shimmer held on it while the
  // channel lasts (`hold`), the nature precast at the hands as the spell says. Bestial Wrath is the beast rage roaring at the hunter's head and the pet's, the magic
  // release at the hands. Intimidation is the medium holy hands and the blessing of Might's rune at the pet's feet (its stun, the triggered spell's, is the swirl every stun holds).
  'Mend Pet': { look: 'mend', hold: true },
  'Bestial Wrath': { look: 'bestial' },
  Intimidation: { look: 'might', hand: 'med' },
  // The mage's Evocation: the client wraps the caster in a spinning water cyclone (cyclonewater_state), not the channels' glow.
  Evocation: { cyclone: true },
  // Presence of Mind: the client's pale ring of light pulsing on the floor under the caster. Nature's Swiftness has the same data (its cast
  // time cut to nothing, one charge) and another drawing, so the rule is the line.
  'Presence of Mind': { utility: 'presence', school: 'arcane' },
  Whirlwind: { family: 'nova', aoe: true, whirl: true },
  // The shaman's fire and frost (the client's own models): Flame Shock crackles on its target (the monsters' Flame Shock, by name, the same); Elemental
  // Mastery, whose data says nature, gathers fire at the hands (the fire precast) and swirls the fireward on the caster, as do Flametongue Weapon (fire
  // already) and, in frost, Frostbrand Weapon.
  'Flame Shock': { look: 'flameshock' },
  'Elemental Mastery': { school: 'fire', look: 'fireward' },
  'Flametongue Weapon': { look: 'fireward' },
  'Frostbrand Weapon': { look: 'frostward' },
  // The shaman's nature (the client's own models): Earth Shock's jolt on its target (the monsters' Earth Shock, by name, the same) and, as Nature's Swiftness
  // does (its data says physical: the client's nature precast and Earth Shock's jolt on the caster), a nature hand; the two imbues on the receiver of the weapon.
  'Earth Shock': { look: 'earthshock' },
  'Rockbiter Weapon': { look: 'rockbiter' },
  'Windfury Weapon': { look: 'windfury' },
  // The warrior's, from the client's own model of each spell (docs/ui/fx-and-scenes.md says who each line catches). The blows whose data
  // says nothing of their look: Decisive Strike's ring (four lines), the blood burst, Slam's blue pop, the shield blows' gold one, Cleave's
  // crescent; the rages' and Death Wish's hands, Execute's red hands. (The stuns of Charge and Concussion Blow hold the swirl every stun holds.)
  'Heroic Strike': { blow: 'decisive' },
  // Hunter (stings): Raptor Strike lands the client's decisivestrike_impact_chest, as the warrior's Heroic Strike does.
  'Raptor Strike': { blow: 'decisive' },
  'Mortal Strike': { blow: 'decisive' },
  Overpower: { blow: 'decisive' },
  Revenge: { blow: 'decisive' },
  Rend: { blow: 'blood' },
  Bloodthirst: { blow: 'thirst' },
  Execute: { blow: 'blood', hands: true },
  Cleave: { blow: 'cleave' },
  Slam: { blow: 'slam' },
  'Shield Bash': { blow: 'bash' },
  'Shield Slam': { blow: 'bash' },
  'Concussion Blow': { blow: 'slam' },
  Charge: { charge: true },
  Bloodrage: { self: 'bloodrage' },
  'Berserker Rage': { self: 'bloodrage' },
  'Death Wish': { self: 'deathwish' },
  // Pyroblast: the rule gives the big ball to a fire missile cast over five seconds; the monsters' instant Pyroblast (cast 0) has it too.
  Pyroblast: { bigBolt: true },
  // The missile Arcane Missiles looses each second (7268 and its ranks: `line` is empty, the name says it); a tick of the
  // channel, so no precast gathers at the hand for it either.
  'Arcane Missile': { shape: 'missile', flightMs: 150, channel: true },
  // The warlock's, each from the client's own model of the spell (render/fx-director.ts): the curses' skulls and cloud (the lasting
  // curse stays the generic one), Amplify Curse's ring, Corruption's and Siphon Life's plague (the client gives them the same pair of
  // models), the Coil's skull (Shadow Bolt's is the rule of a shadow bolt), Soul Fire's rock, three blows with a hit of their own, Immolate's burst.
  // (The spells of monsters that bear the same names, Curse of Agony, Corruption, Immolate, Death Coil, are drawn the same.)
  'Curse of Agony': { look: 'agony' },
  'Curse of Weakness': { look: 'weakness' },
  'Curse of Exhaustion': { look: 'exhaustion' },
  'Curse of the Elements': { look: 'elements' },
  'Amplify Curse': { look: 'amplify' },
  Corruption: { mark: 'plague' },
  'Siphon Life': { mark: 'plague' },
  'Death Coil': { look: 'coil' },
  'Soul Fire': { look: 'soulfire' },
  'Searing Pain': { look: 'searing' },
  Conflagrate: { look: 'conflagrate' },
  Shadowburn: { look: 'shadowburn' },
  Immolate: { look: 'immolate' },
  // The paladin's, each from the client's own model (render/fx-director.ts): Holy Light's shower and Lay on Hands' orbs land on the healed,
  // Divine Favor focuses (its own hand, release and impact), Hammer of Justice's hit before the stun swirl, Seal of Command's strike (the
  // melee proc, the spell of the same name as the seal), each blessing's rune pillar in its colours (Kings the Wisdom's, Righteous Fury its own;
  // Protection and the monsters' Seal of Protection hold the bubble too), the three auras' runes. (The monsters' spells of these names are drawn the same.)
  'Holy Light': { look: 'holylight' },
  'Lay on Hands': { look: 'layonhands' },
  'Divine Favor': { look: 'favor' },
  'Hammer of Justice': { look: 'justice' },
  'Seal of Command': { look: 'command' },
  'Blessing of Might': { look: 'might' },
  'Blessing of Wisdom': { look: 'wisdom' },
  'Blessing of Kings': { look: 'wisdom' },
  'Blessing of Sanctuary': { look: 'sanctuary' },
  'Blessing of Protection': { look: 'protection' },
  'Seal of Protection': { look: 'protection' },
  'Righteous Fury': { look: 'righteous' },
  'Devotion Aura': { aura: 'devotion' },
  'Retribution Aura': { aura: 'retribution' },
  'Sanctity Aura': { aura: 'sanctity' },
  // The priest's, each from the client's own model (render/fx-director.ts); nothing in the data tells these from the other holy and shadow
  // spells of the same shape. Smite and the monsters' Smite and Holy Smite (not Exorcism or Holy Shock: the client draws them otherwise),
  // the four direct heals (one effect, a tier each; the monsters' Heal and Flash Heal wear them too), Renew (its monsters' too),
  // Power Word: Shield (the monsters' too, not the potions' hour-long Protection absorbs), the buffs of one model, Mind Blast (Shadowburn's
  // model, the monsters' too), Shadow Word: Pain, Psychic Scream's rings, Inner Focus and Power Infusion.
  Smite: { look: 'smite' },
  'Holy Smite': { look: 'smite' },
  'Lesser Heal': { look: 'lesserheal' },
  Heal: { look: 'heal' },
  'Greater Heal': { look: 'greaterheal' },
  'Flash Heal': { look: 'flashheal' },
  Renew: { look: 'renew' },
  'Power Word: Shield': { look: 'pwshield' },
  'Power Word: Fortitude': { look: 'fortitude' },
  'Prayer of Fortitude': { look: 'fortitude' },
  'Divine Spirit': { look: 'spirit' },
  'Prayer of Spirit': { look: 'spirit' },
  'Inner Fire': { look: 'innerfire' },
  'Power Infusion': { look: 'infusion' },
  'Inner Focus': { look: 'focus' },
  'Mind Blast': { look: 'shadowburn' },
  'Shadow Word: Pain': { look: 'pain' },
  'Psychic Scream': { look: 'scream' },
  // The rogue's, each from the client's own model of the spell (render/fx-director.ts): the blows' hits on the chest, the abilities that put
  // an aura on the target (no damage, so no blow record: they land with the aura's gain), the buffs on the caster, the poisons' cast.
  // The spells of monsters that bear the same names (Backstab, Gouge, Kick, Sinister Strike, Riposte, Feint, Evasion…) are drawn the same.
  'Sinister Strike': { look: 'sinister' },
  Backstab: { look: 'backstab' },
  Ambush: { look: 'backstab' },
  'Ghostly Strike': { look: 'ghostly' },
  Hemorrhage: { look: 'hemorrhage' },
  Riposte: { look: 'riposte' },
  Eviscerate: { look: 'eviscerate' },
  // The bleeds have no lasting wound in the client: the explosion lands with the aura, the generic bleed's drops hold while it lasts.
  Rupture: { look: 'rupture', hold: true },
  Garrote: { look: 'garrote', hold: true },
  'Expose Armor': { look: 'expose' },
  // The stuns hold the swirl every stun holds (render/combat.ts: the `:stun` mark of a blow that stuns); Gouge's incapacitate the client's befuddle.
  'Kidney Shot': { look: 'kidney' },
  'Cheap Shot': { look: 'cheapshot' },
  Gouge: { look: 'gouge', hold: true },
  Kick: { look: 'kick' },
  Feint: { look: 'feint' },
  // Slice and Dice's yellow rings turn round the rogue for as long as the buff lasts (`hold`); Evasion's body is half transparent for as long as it lasts (the veil Fade uses).
  'Slice and Dice': { look: 'slicedice', hold: true },
  Evasion: { look: 'evasion', veil: 'fade' },
  'Adrenaline Rush': { look: 'adrenaline', hold: true },
  'Blade Flurry': { look: 'flurry' },
  'Cold Blood': { look: 'coldblood', hold: true },
  'Instant Poison': { look: 'poison' },
  'Deadly Poison': { look: 'poison' },
  // The hunter's self buffs, each from the client's own model of the spell (render/fx-director.ts; the aspects lane). The client gathers nothing at the hand for
  // them (`bare`): the aspects play the animal's head over the caster and the nature release at both hands (an aspect has no state model: nothing is held while
  // it lasts), Quick Shots (the Hawk's proc, found by its name: it has no line) and Rapid Fire the magic release at both hands, Trueshot Aura Presence of Mind's ring
  // at the caster's feet, Deterrence its rings (the cast's, then the held ones), Feign Death nothing but the cast pose (the client's is a body effect). The monsters
  // that cast a spell of these names (a Deterrence, a Feign Death) are drawn the same.
  'Aspect of the Hawk': { look: 'hawk', bare: true },
  'Aspect of the Monkey': { look: 'monkey', bare: true },
  'Aspect of the Cheetah': { look: 'cheetah', bare: true },
  'Quick Shots': { look: 'quickshots' },
  'Rapid Fire': { look: 'rapidfire', bare: true },
  'Trueshot Aura': { look: 'trueshot', bare: true },
  Deterrence: { look: 'deterrence', bare: true, hold: true },
  'Feign Death': { look: 'feign', bare: true },
  // Hunter (shots): the client's missiles and impacts of the shots whose data says nothing of them: Aimed Shot flies the arcane shot's lights (its school
  // is physical), Multi-Shot its gold (the monsters' arcane ones by name, the same), Tranquilizing Shot the pale blue, Scatter Shot a fireball and a fire blast,
  // with the confusion held on its victim; Volley's arrows fall over the channel's area. (Every arcane-school shot is the arcane lights by rule: `classify`.)
  'Aimed Shot': { look: 'arcaneshot' },
  'Multi-Shot': { look: 'multishot' },
  'Tranquilizing Shot': { look: 'blindingshot' },
  'Scatter Shot': { look: 'scatter', hold: true, mark: 'confused' },
  Volley: { look: 'volley' },
};

/** The by-line entries that are only the class's own spell, not a creature's of the same name (a boss's Enrage is a frenzy, not the druid's Enrage). */
const ONLY_CLASS: ReadonlySet<string> = new Set(['Enrage', 'Intimidation']);

/** The looks that are a blessing's rune pillar (the receiver's feet), and what weighs a blessing's hand: the medium holy precast, as a seal's. */
/** The pictures `blessing-logo` draws: a blessing look's name, and Kings (which wears Wisdom's look) its own. */
export type BlessingEmblem = 'might' | 'wisdom' | 'kings' | 'sanctuary' | 'protection' | 'righteous';

export const BLESSING_LOOKS: ReadonlySet<FxLook> = new Set<FxLook>(['might', 'wisdom', 'sanctuary', 'protection', 'righteous']);

/* ---------- the rules ---------- */

const BLOWS = new Set<CombatRecord['kind']>(['hit', 'crit', 'glance', 'crush', 'block']);

/** A missile's shape by school. */
const BOLT_SHAPE: Readonly<Record<School, BoltShape>> = { physical: 'orb', holy: 'mote', frost: 'shard', fire: 'orb', shadow: 'wisp', nature: 'orb', arcane: 'spark', storm: 'zap' };

const onEnemy = (t: SpellTarget): boolean => t === 'enemy' || t === 'enemies';

const STANCES: ReadonlySet<string> = new Set(['battle', 'defensive', 'berserker']);

/** An aura of `aura` kind on the enemies (`pred`: a test of its value). */
const enemyAuraOf = (E: readonly SpellEffectDef[], aura: string, pred: (min: number) => boolean = () => true): boolean => E.some((e) => e.kind === 'aura' && onEnemy(e.target) && e.aura === aura && pred(e.min));

/** A slow on the enemies: a slowed movement (Hamstring) or a haste taken off (Thunder Clap's attack speed). */
const slowsEnemies = (E: readonly SpellEffectDef[]): boolean => enemyAuraOf(E, 'slow', (m) => m < 0) || enemyAuraOf(E, 'haste', (m) => m < 0);

/**
 * The client's impact of a weapon ability, read off its effects: Disarm's red pop (a disarm aura), Sunder Armor's violet gathering (an armor
 * debuff that deals nothing; its cracks stay on the body), Maim (a blow with a slow riding it: Hamstring, Wing Clip). The others are by line.
 */
function blowOf(E: readonly SpellEffectDef[]): Partial<SpellFx> {
  if (enemyAuraOf(E, 'disarm')) return { blow: 'disarm' };
  const deals = E.some((e) => e.kind === 'damage' || e.kind === 'weapon');
  if (!deals && enemyAuraOf(E, 'armor', (m) => m < 0)) return { blow: 'sunder', mark: 'crack' };
  if (E.some((e) => e.kind === 'damage') && enemyAuraOf(E, 'slow', (m) => m < 0)) return { blow: 'maim' };
  // Hunter (stings): a blow that roots what it strikes (Counterattack) is the client's slowing strike, the slowed ground held under its victim as long as the root lasts.
  if (E.some((e) => e.kind === 'damage') && enemyAuraOf(E, 'root')) return { blow: 'counter', slows: true };
  return {};
}

/**
 * Hunter (stings): what a ranged ability that poisons its target is. The client gives each sting its own missile: a damage over time is Serpent Sting's,
 * a sleep (an aura of mechanic 10) Wyvern Sting's, any other weakening Scorpid Sting's. The rule is the data's (a ranged spell of the poison dispel with an
 * aura on an enemy): it catches the hunter's three stings and three monsters' shots (Parasite, Poisoned Shot, Slowing Poison).
 */
function stingOf(spell: SpellDef, E: readonly SpellEffectDef[]): Partial<SpellFx> {
  if (spell.dispel !== 'poison' || !E.some((e) => e.kind === 'aura' && onEnemy(e.target))) return {};
  if (E.some((e) => e.kind === 'aura' && onEnemy(e.target) && e.aura === 'dot')) return { sting: 'serpent' };
  if (E.some((e) => e.kind === 'aura' && onEnemy(e.target) && e.aura === 'stun') && spell.mech === 10) return { sting: 'wyvern' };
  return { sting: 'scorpid' };
}

/** The self buffs the client draws its own way, by what their aura is (the rages' and Death Wish's are by line). */
function selfLookOf(E: readonly SpellEffectDef[], school: School): SelfLook | undefined {
  const own = (aura: string, pred: (min: number) => boolean): boolean => E.some((e) => e.kind === 'aura' && e.target === 'self' && e.aura === aura && pred(e.min));
  if (E.some((e) => e.kind === 'aura' && e.aura === 'sweeping')) return 'sweeping';
  if (own('hpPct', (m) => m > 0)) return 'laststand';
  if (school === 'physical' && own('block', () => true)) return 'block';
  if (school === 'physical' && own('damageTakenPct', (m) => m <= -50)) return 'wall';
  return undefined;
}

/** Does a drawing of this fx last on its body from the aura's gain to its fade (render/combat.ts noteAura holds it)? */
export function holdsAura(fx: SpellFx): boolean {
  // (Hunter (stings): Serpent Sting's cloud and Wyvern Sting's Zs last as long as their auras; Scorpid Sting's gathering is a one-shot.)
  return !!fx.slows || fx.sting === 'serpent' || fx.sting === 'wyvern' || (fx.family === 'slash' && fx.mark === 'crack') || fx.self === 'laststand' || fx.self === 'bloodrage' || fx.self === 'deathwish';
}

/**
 * How long Hammer of Wrath's thrown hammer flies at least (ms): the spell's own speed would cross the 52 px between the party and the pack in
 * 160 ms, a blink; 450 ms shows its tumble and its blue lightning (the owner, 2026-11-25). The landing waits for it, as any missile's.
 */
export const HAMMER_FLIGHT_MS = 450;

/** A fire missile cast over this long (ms) is the client's big molten ball: Pyroblast (6 s) and Soul Fire (6 s; the warlock's own line draws it), no other missile. */
const BIG_BOLT_CAST_MS = 5000;

/**
 * A burst of the arcane school round the caster (no shout, no cone, no spin): the client's Arcane Explosion, a violet dome on the
 * floor (arcane-explosion) and a rune circle on each body it strikes (arcane-hit). The mage's ranks and the monsters' own.
 */
export const arcaneBurst = (fx: SpellFx): boolean => fx.family === 'nova' && fx.school === 'arcane' && !fx.shout && !fx.cone && !fx.whirl;

/** A fire burst round the caster of the client's fire nova (the `blast` flag): its ring (blast-wave) and the embers on each body it strikes (blast-hit). */
export const blastWave = (fx: SpellFx): boolean => fx.family === 'nova' && !!fx.blast && !fx.shout && !fx.cone && !fx.whirl;

/**
 * A frost area channel (Blizzard's ranks, the monsters' own): the client's falling ice over the pack (blizzard) and, on each of its
 * damage ticks (`periodic` records), the ice dropping on the body it strikes (blizzard-hit). Nothing gathers at the caster's hands: a
 * channel has no precast (the owner, 2026-11-24), though the client's carries a glow there.
 */
export const iceStorm = (fx: SpellFx): boolean => fx.school === 'frost' && fx.channel === true && fx.family === 'rain';

/** An instant fire burst is the client's fire nova from this radius (yd) up: a smaller one is a shield's or a pulse's. */
const BLAST_MIN_R = 10;

/** An absorb the client keeps on the body while it holds (Ice Barrier's dome, Mana Shield's bubble): a loop from the aura's gain to its fade, not a landing. */
export const heldShell = (fx: SpellFx): boolean => fx.family === 'ward' && (fx.shell === 'ice' || fx.shell === 'mana');

/** An absorb's `misc` that takes every school (the schools' bit mask: physical 1, holy 2, fire 4, nature 8, frost 16, shadow 32, arcane 64). */
const ALL_SCHOOLS = 127;

/**
 * Which of the client's own absorbs a spell's is, from the data: a mana-paid one (the aura's `manaPerPoint`: Mana Shield) is the
 * blue-violet bubble; a frost one that takes every school (Ice Barrier) the dome of ice; one that takes a single school of magic, on the
 * caster's own cast (it has a global cooldown: a potion's or a stone's has none) is that school's Ward. Anything else (Power Word:
 * Shield, Bone Armor, the Spellstones, the Protection potions) stays the generic bubble.
 */
function shellOf(spell: SpellDef, E: readonly SpellEffectDef[]): SpellFx['shell'] {
  const ab = E.find((e) => e.kind === 'aura' && e.aura === 'absorb' && e.target === 'self');
  if (!ab || ab.kind !== 'aura') return undefined;
  const mask = ab.misc ?? ALL_SCHOOLS;
  if (ab.manaPerPoint !== undefined) return 'mana';
  if (spell.school === 'frost' && mask === ALL_SCHOOLS) return 'ice';
  // A power of two above physical's bit: one school of magic.
  if (spell.gcdMs > 0 && mask > 1 && (mask & (mask - 1)) === 0) return 'ward';
  return undefined;
}

/** A `stat` aura's `misc` for Intellect (the client's stat index: strength 0, agility 1, stamina 2, intellect 3, spirit 4). */
const STAT_INTELLECT = 3;

/**
 * Which of the mage's utility buffs a spell is, from what its effects do (each has its own client visual): an aura on a friend that
 * moves both the damage and the healing taken (misc: every school of magic), up for Amplify Magic, down for Dampen Magic; a self aura
 * that adds a percent to the damage of a family of spells (Arcane Power); a fire spell's self aura on the crit chance (Combustion's own
 * trigger); a reset of a school's cooldowns (Cold Snap's frost, drawn in frost whatever the dump's school of the spell). Presence of Mind
 * has no rule of its own (Nature's Swiftness shares its data, the client draws it differently): it is by line (`FX_BY_LINE`).
 */
function utilityOf(E: readonly SpellEffectDef[], school: School): Partial<SpellFx> | undefined {
  const aura = (kind: string): Extract<SpellEffectDef, { kind: 'aura' }> | undefined => E.find((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura' && e.aura === kind);
  const taken = aura('damageTakenFlat');
  if (taken && !onEnemy(taken.target) && aura('healingTakenFlat')) return { utility: taken.min > 0 ? 'amplify' : 'dampen' };
  const mods = E.filter((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura' && e.aura === 'spellMod' && e.target === 'self');
  if (mods.some((e) => e.mod?.op === 'damage' && e.mod.pct && e.min > 0)) return { utility: 'power' };
  if (school === 'fire' && mods.some((e) => e.mod?.op === 'critChance')) return { utility: 'combustion' };
  const reset = E.find((e) => e.kind === 'resetCooldowns');
  if (reset?.kind === 'resetCooldowns' && reset.school === 'frost') return { utility: 'coldSnap', school: 'frost' };
  return undefined;
}

/** Who an effect lands on. */
function targetOf(e: SpellEffectDef): SpellTarget {
  switch (e.kind) {
    case 'aura':
    case 'heal':
      return e.target;
    case 'damage':
      return e.aoe ? 'enemies' : 'enemy';
    case 'weapon':
    case 'taunt':
    case 'threat':
    case 'interrupt':
    case 'judgement':
      return 'enemy';
    default:
      return 'self';
  }
}

/** An effect on a whole side: every enemy around, or the party. */
const isArea = (e: SpellEffectDef): boolean => (e.kind === 'damage' && !!e.aoe) || ((e.kind === 'aura' || e.kind === 'heal') && (e.target === 'enemies' || e.target === 'party'));

/**
 * What a record of `spell` (undefined: the auto-attack, spell 0) by `caster` looks like. `lookup` resolves a `trigger`
 * effect's spell (Charge → its stun, Bloodrage → its regeneration), one level deep.
 */
export function spellFx(spell: SpellDef | undefined, rec: Pick<CombatRecord, 'kind'> & { school?: School }, caster: FxCaster | undefined, lookup?: (id: number) => SpellDef | undefined): SpellFx {
  const base = classify(spell, rec, caster, lookup);
  if (!spell) return base;
  Object.assign(base, frostStateOf(spell), rootStateOf(spell));
  const over = !spell.line && ONLY_CLASS.has(enOf(spell)) ? undefined : FX_BY_LINE[spell.line || enOf(spell)];
  const fx: SpellFx = over ? { ...base, ...over } : base;
  // A permanent party aura of holy magic is the paladin's: Devotion's runes unless its line says another (the monsters' of the kind wear them too).
  if (fx.family === 'buff' && fx.aura === undefined && spell.school === 'holy' && spell.permanent && spell.effects.length > 0 && spell.effects.every((e) => e.kind === 'aura' && e.target === 'party')) fx.aura = 'devotion';
  else if (fx.family !== 'buff') delete fx.aura;
  if (spell.icon) fx.icon = spell.icon;
  // The holy hand is the paladin's and the priest's own: the monsters and the other classes keep the generic sparkle (render/fx-director.ts precastFx).
  if (caster?.id === 'Paladin' && fx.school === 'holy') fx.hand = handOf(fx);
  // A paladin's blessing also shows its emblem (pixel art, not the icon) over the receiver's head, as a warrior's stance does (the hunter's Intimidation, a monster's blessing keep the rune alone).
  if (caster?.id === 'Paladin' && fx.school === 'holy' && fx.family === 'buff' && fx.look && BLESSING_LOOKS.has(fx.look)) fx.emblem = spell.line === 'Blessing of Kings' ? 'kings' : fx.look as BlessingEmblem;
  if (caster?.id === 'Prêtre') {
    const hand = priestHandOf(fx);
    if (hand) fx.hand = hand;
  }
  return fx;
}

/**
 * The frost states a spell puts on a body, read from its auras: a school-of-frost spell that stuns its caster and makes them immune
 * (Ice Block alone: the others that stun their own caster, a Phase Shift or a Violent Shield, are not frost) is `iceBlock`; one that
 * roots its enemies (the mage's Frost Nova and Frostbite, Chains of Ice, the monsters' Frost Nova and Ice Blast) is `frozen`.
 */
export function frostStateOf(spell: SpellDef): Pick<SpellFx, 'iceBlock' | 'frozen'> {
  if (spell.school !== 'frost') return {};
  const self = (aura: string): boolean => spell.effects.some((e) => e.kind === 'aura' && e.aura === aura && !onEnemy(e.target));
  if (self('stun') && self('immuneSchool')) return { iceBlock: true };
  if (spell.effects.some((e) => e.kind === 'aura' && e.aura === 'root' && onEnemy(e.target))) return { frozen: true };
  return {};
}

/**
 * The lasting mark of a root that is not frost's (frost's is `frozen`): a spell with a `root` aura on its enemies is `roots` in the nature school
 * (Entangling Roots, Entangle), `web` in the physical (a web, a net, a hamstring's grasp) and `school` in any other (a shadow root's shackle).
 * A spell that only triggers a root (Nature's Grasp) is marked by the triggered spell's own record.
 */
export function rootStateOf(spell: SpellDef): Pick<SpellFx, 'root'> {
  // (Feral Charge's own line holds the `charge` look's roots; the effect it triggers adds none.)
  if (spell.school === 'frost' || enOf(spell) === 'Feral Charge Effect') return {};
  if (!spell.effects.some((e) => e.kind === 'aura' && e.aura === 'root' && onEnemy(e.target))) return {};
  return { root: spell.school === 'nature' ? 'roots' : spell.school === 'physical' ? 'web' : 'school' };
}

/** A root's mark the body keeps while its aura holds: a loop from the aura's gain to its fade, whatever the spell's family. */
export const rootState = (fx: SpellFx): boolean => !!fx.root;

/** A frost state the body keeps while its aura holds (Ice Block's boulder, the ice of a root): a loop from the aura's gain to its fade, whatever the spell's family. */
export const frostState = (fx: SpellFx): boolean => !!(fx.iceBlock || fx.frozen);

/** A utility buff the client keeps on the caster while it lasts (Arcane Power's blue glow, Presence of Mind's pulsing ring): a loop from the aura's gain to its fade. */
export const heldBuff = (fx: SpellFx): boolean => fx.family === 'buff' && (fx.utility === 'power' || fx.utility === 'presence');

/**
 * What a paladin's holy cast gathers at the hand: Divine Favor the magic rings, Consecration (a ground area) the high holy precast,
 * the blessings, the seals and Righteous Fury the medium one, any other the low (the ribbons alone).
 */
function handOf(fx: SpellFx): PaladinHand {
  if (fx.look === 'favor') return 'magic';
  if (fx.ground === 'glow') return 'high';
  return fx.seal || (fx.look !== undefined && BLESSING_LOOKS.has(fx.look)) ? 'med' : 'low';
}

/**
 * What a priest's spell gathers at the hand, from the client's own cues: the magic rings for Inner Focus and Fade, Holy Fire the fire
 * school's flames, the holy ribbons for every other holy spell (the high weight, which also gathers at the feet, for Holy Nova and
 * Power Infusion); the shadow school's own hand (shadow-hand) stays the school's.
 */
function priestHandOf(fx: SpellFx): PriestHand | undefined {
  if (fx.veil === 'fade' || fx.look === 'focus') return 'magic';
  if (fx.look === 'holyfire') return 'fire';
  // The priest's shadow magic is dark blue at the hand (the warlock's keeps the client's fel green).
  if (fx.school === 'shadow') return 'dark';
  if (fx.school !== 'holy') return undefined;
  return fx.dome || fx.look === 'infusion' ? 'high' : 'low';
}

/** An aura on the enemy that holds it still (the sim's stun, the one aura of a stun, a sleep, a transform, a shackle, a banish). */
const stunAura = (E: readonly SpellEffectDef[]): boolean => E.some((e) => e.kind === 'aura' && onEnemy(e.target) && e.aura === 'stun');

/**
 * Does the spell hold its enemies with a hard stun, whatever else it does (a blow with a stun: Cheap Shot, Bash; or a stun alone:
 * Hammer of Justice)? The client puts the same swirl over every stunned head: the director holds it from the aura's gain to its fade.
 */
export const stuns = (spell: SpellDef): boolean => stunAura(spell.effects) && markOf(spell, spell.effects) === 'stun';

/**
 * Does the spell hold a loop on its receiver from its gain to its fade (render/fx-director.ts `lastingLoop`)? A debuff on an enemy (a
 * judgement's holds nothing), a fear (a shout's too), a heal over time and a direct heal that leaves one (Regrowth), Power Word: Shield's
 * bubble (an absorb that is not a potion's), Blessing of Protection's, the shaman's Lightning Shield's orbs, a fire strike's burning body, a buff or a blow drawn held (Thorns,
 * Tiger's Fury, Enrage), Power Infusion's glow, Inner Focus's hands, Shadowform's flames; the mage's held shells (Ice Barrier, Mana Shield), frost states (Ice Block, a root's ice) and held buffs (Arcane Power, Presence of Mind). A transform holds no mark. (A paladin's own aura holds its runes under its
 * bearer alone: render/combat.ts, which knows who bears it.)
 */
export const holds = (fx: SpellFx): boolean =>
  (fx.family === 'afflict' && fx.look !== 'judgement' && fx.mark !== 'morph') || (fx.family === 'ward' && (!fx.absorb || fx.look === 'pwshield')) || !!fx.burn || !!fx.hold || !!fx.hot ||
  heldShell(fx) || frostState(fx) || rootState(fx) || heldBuff(fx) ||
  fx.look === 'protection' || fx.mark === 'fear' || fx.look === 'infusion' || fx.look === 'focus' || fx.veil === 'shadow' || fx.look === 'lightningshield';

/**
 * Does the spell put a fear on its enemies (an aura `fear`)? The client's skull over a feared head is the fear of the shadow school and of
 * the weapons' shouts and roars; Turn Undead, the data's one fear of the nature school, is another drawing.
 */
const fears = (spell: SpellDef, E: readonly SpellEffectDef[]): boolean =>
  (spell.school === 'shadow' || spell.school === 'physical') && E.some((e) => e.kind === 'aura' && onEnemy(e.target) && e.aura === 'fear');

/**
 * What a debuff on an enemy that deals nothing at once is drawn as: a stun, a fear, a silence of the shadow school, a curse (by its name),
 * a damage over time, the hunter's sigil (the attack power a ranged attacker gains on the mark), a physical weakening's cracks (Sunder
 * Armor, Demoralizing), any other magic's flicker (Faerie Fire, a slow, any other silence).
 */
function markOf(spell: SpellDef, E: readonly SpellEffectDef[]): MarkKind {
  const auras = E.filter((e) => e.kind === 'aura' && onEnemy(e.target)).map((e) => (e.kind === 'aura' ? e.aura : ''));
  // The one aura of a stun carries several holds: Repentance's incapacitate, a hard stun (mech 12, or none: a root or a web the sim holds as one),
  // and the others (a sleep 10, a transform 17, a banish, a shackle) that keep the stars they always had.
  if (auras.includes('stun')) return spell.mech === 14 && spell.school === 'holy' ? 'incapacitate' : spell.mech === undefined || spell.mech === 12 ? 'stun' : 'control';
  if (fears(spell, E)) return 'fear';
  // A silence of the shadow school (the priest's, the Felhunter's Spell Lock): the breath held at the mouth. The weapons' (Kick, Shield Bash)
  // and the other schools' (a monster's nature Silence, Counterspell) keep their cracks and flicker.
  if (auras.includes('silence') && spell.school === 'shadow') return 'silence';
  if (/^Curse of /.test(spell.line || enOf(spell))) return 'curse';
  if (auras.includes('dot')) return 'dot';
  if (auras.includes('rapTaken')) return 'sigil';
  return spell.school === 'physical' ? 'crack' : 'flicker';
}

/** The totem looks the data can't say: Mana Tide's mana is a whirl closing in (the client's own model), where Mana Spring's is a fountain of blue stars. */
const TOTEM_BY_LINE: Readonly<Record<string, TotemLook>> = { 'Mana Tide': 'tide' };

/** The auras a totem puts on the party that glow gold (lesserheal_base in the client): the buffs and Healing Stream. */
const GOLD_AURAS = new Set(['hot', 'stat', 'resist', 'damageTakenFlat', 'rangedTakenFlat', 'threatPct']);

/**
 * What a record of `spell` by a shaman's totem looks like (the choreography asks for the totems' own records only: what a totem
 * does is its own spells, not its summon, and the client gives most of them a visual of their own), read from the spell's data:
 *   - an aura on the party that buffs or mends (a heal over time, a stat, a resistance, a damage or threat reduction): `gold`
 *     (the client's lesserheal_base); a mana regeneration: `blue` (manainfuse_base), `tide` for Mana Tide (by line);
 *   - a damage area round the totem: a ring (`nova`) from 10 yd, else a burn pulsed on each foe it reaches (`magma`);
 *   - a slow put on the enemies round it: `bind` (slow_impact_base).
 * Nothing for the rest (a dispel, a weapon enchant, a magnet, a threat pulse, Searing's Attack, which flies as a missile): the client
 * plays no visual for the cleansings, Tremor, Windfury, Flametongue and Grounding.
 */
export function totemFx(spell: SpellDef | undefined): TotemLook | undefined {
  if (!spell) return undefined;
  const byLine = TOTEM_BY_LINE[spell.line || enOf(spell)];
  if (byLine) return byLine;
  for (const e of spell.effects) {
    if (e.kind === 'damage' && e.aoe && e.area?.at === 'caster') return (e.area.r ?? 0) >= 10 ? 'nova' : 'magma';
    if (e.kind === 'aura' && e.aura === 'slow' && onEnemy(e.target)) return 'bind';
    if (e.kind === 'aura' && !onEnemy(e.target)) {
      if (GOLD_AURAS.has(e.aura)) return 'gold';
      if (e.aura === 'manaRegen') return 'blue';
    }
  }
  return undefined;
}

function classify(spell: SpellDef | undefined, rec: Pick<CombatRecord, 'kind'> & { school?: School }, caster: FxCaster | undefined, lookup?: (id: number) => SpellDef | undefined): SpellFx {
  // 1. The auto-attack: the weapon's own blow, in the physical tones (a class's school is its spells'). A heal with no spell is
  // a healing potion drunk (a negative spell id in the record): a glow on the drinker, no beam.
  if (!spell) {
    if (rec.kind === 'heal') return { family: 'heal', school: 'holy', flightMs: 0, aoe: true };
    if ((caster?.look.attack ?? 'melee') === 'shoot') return { family: 'shot', school: 'physical', flightMs: 150, shape: caster?.weapon === 'gun' ? 'bullet' : 'arrow' };
    // A wand class's plain blow is its wand's Shoot (sim: it never swings its weapon, stats.ts noMelee): a small bolt of the wand's school.
    // (The hybrids that cast, a druid or a shaman who heals, still swing: the slash.)
    if (caster?.id && WAND_CLASSES.has(caster.id)) { const s = rec.school ?? 'physical'; return { family: 'bolt', school: s, flightMs: 150, shape: BOLT_SHAPE[s] }; }
    return { family: 'slash', school: 'physical', flightMs: 0 };
  }
  const school = spell.school as School;
  const fx = (family: FxFamily, extra: Partial<SpellFx> = {}): SpellFx => ({ family, school, flightMs: 250, ...extra });
  const E = spell.effects;
  // 2. Drawn elsewhere, or not at all: a form, a demon, a conjuring (a warrior's stance is an icon over the head). A conjuring of food or drink (the mage's) is a cast with a hand of
  // its own: the client's teal knot through the cast and a flash at its end, then the item's icon (the warlock's stones keep theirs).
  if (E.some((e) => e.kind === 'conjure')) return fx('buff', { utility: 'conjure', flightMs: 0 });
  if (E.some((e) => e.kind === 'shapeshift' || e.kind === 'conjure' || e.kind === 'conjureItem' || (e.kind === 'summon' && e.what !== 'totem'))) {
    const form = E.find((e) => e.kind === 'shapeshift');
    return fx('none', form && form.kind === 'shapeshift' && STANCES.has(form.form) ? { stance: form.form as Stance } : {});
  }
  // A battle rez: the healer's pose over the cast; the light is on the body (combat.ts `rezzing`, fx-director.ts rez).
  if (E.some((e) => e.kind === 'resurrect')) return fx('heal', { flightMs: 0 });
  const heals = E.some((e) => e.kind === 'heal' || (e.kind === 'aura' && e.aura === 'hot'));
  // 3. A heal record of a spell that doesn't heal: a leech's number alone (Drain Life, Death Coil).
  if (rec.kind === 'heal' && !heals) return fx('none');
  const damages = E.some((e) => e.kind === 'damage' || e.kind === 'weapon' || e.kind === 'powerBurn');
  // 4. A blow the spell itself doesn't deal: a seal's, an imbue's or a damage shield's proc riding a swing.
  if (BLOWS.has(rec.kind) && (!damages || spell.seal || E.some((e) => e.kind === 'weaponEnchant' || (e.kind === 'aura' && (e.aura === 'procDamage' || e.aura === 'damageShield'))))) return fx('proc');
  // 5. A channel: a drain, a rain, a held buff, or a stream to one target.
  if ((spell.channelMs ?? 0) > 0) {
    const chan = (family: FxFamily, extra: Partial<SpellFx> = {}): SpellFx => fx(family, { channel: true, ...extra });
    // (A drain's stream is the client's funnel in the colour of what it takes: life green, mana blue; Drain Soul's violet is by line.)
    if (E.some((e) => ('leech' in e && e.leech) || (e.kind === 'aura' && e.aura === 'manaLeech'))) return chan('drain', { funnel: E.some((e) => e.kind === 'aura' && e.aura === 'manaLeech') ? 'mana' : 'life' });
    // A volley of arrows (the ranged class) rains arrows, any other channel its school's.
    if (E.some(isArea)) return chan('rain', { aoe: true, ...(spell.dmgClass === 'ranged' ? { heavy: true } : {}) });
    if (E.every((e) => targetOf(e) === 'self' && !(e.kind === 'aura' && e.aura === 'periodicTrigger'))) return chan('buff');
    const missiles = E.some((e) => e.kind === 'aura' && e.aura === 'periodicTrigger');
    const gives = E.some((e) => e.kind === 'heal' || (e.kind === 'aura' && e.aura === 'hot'));
    // A gift that costs its giver life (Health Funnel: the warlock's own, a negative regeneration on self) is the same funnel, flowing the other way.
    const costsLife = E.some((e) => e.kind === 'aura' && e.aura === 'hpRegen' && e.target === 'self' && e.min < 0);
    return chan('stream', { stream: missiles ? 'missiles' : gives ? 'give' : 'flay', ...(gives && costsLife ? { funnel: 'life' as const } : {}) });
  }
  // 6. A shot: the weapon's projectile, an ability's trailing its school (a holy one is a hammer).
  if (spell.dmgClass === 'ranged') {
    // Hunter (shots): a shot of the arcane school flies the client's arcane lights (Arcane Shot and Concussive Shot; the monsters' arcane shots of the same names), and
    // one that slows its target (Concussive Shot) holds the client's daze over its head for as long as the slow lasts.
    const arcane = school === 'arcane';
    const daze = arcane && E.some((e) => e.kind === 'aura' && e.aura === 'slow' && onEnemy(e.target));
    return fx('shot', {
      flightMs: school === 'holy' ? HAMMER_FLIGHT_MS : 150,
      heavy: true,
      shape: school === 'holy' ? 'hammer' : caster?.weapon === 'gun' ? 'bullet' : 'arrow',
      ...(arcane ? { look: 'arcaneshot' as const } : {}),
      ...(daze ? { hold: true, mark: 'daze' as const } : {}),
      // Hunter (stings): a ranged poison put on an enemy is a sting (its missile, landing and held look).
      ...stingOf(spell, E),
    });
  }
  // A debuff put on an enemy (a taunt is one in the data, but it is a shout at the monster, not a mark on it).
  const enemyAura = E.some((e) => e.kind === 'aura' && onEnemy(e.target) && e.aura !== 'taunt');
  const bleed = E.some((e) => e.kind === 'aura' && e.aura === 'dot' && onEnemy(e.target) && (e.school ?? school) === 'physical') || undefined;
  // A stun whose spell names the creature its victim becomes (the dump's TRANSFORM next to the stun: Polymorph, the Hexes, the area one
  // as well): a transform of each victim, not a stun and not a shout; the scene draws the creature (render/combat.ts), smoke hides each change.
  if (spell.morph && E.some((e) => e.kind === 'aura' && e.aura === 'stun' && onEnemy(e.target))) return fx('afflict', { mark: 'morph' });
  // 7. A weapon ability (a stance or Shield Wall has the melee class too, and nothing to swing).
  if (spell.dmgClass === 'melee' && (damages || enemyAura || E.some((e) => e.kind === 'interrupt' || e.kind === 'threat'))) return fx('slash', { flightMs: 0, heavy: true, bleed, ...blowOf(E) });
  // 8. A heal: the beam, hopping for a chain, a glow on each for the party.
  const heal = E.find((e) => e.kind === 'heal');
  // (A heal aimed at the party is Prayer of Healing's: a sunburst round its caster and a shower on each member. A potion's heal has no spell.)
  if (heal) return fx('heal', { chain: (heal.chain ?? 0) > 1 || undefined, aoe: heal.target === 'party' || undefined, mass: heal.target === 'party' || undefined, hot: E.some((e) => e.kind === 'aura' && e.aura === 'hot' && !onEnemy(e.target)) || undefined });
  // 9. An area: over time on the ground (rain), or a burst around the caster (nova).
  const dmg = E.find((e) => e.kind === 'damage');
  const dotAround = E.some((e) => e.kind === 'aura' && e.aura === 'dot' && e.target === 'enemies');
  if (dmg?.aoe) {
    if (dotAround) return fx('rain', { aoe: true });
    const angle = dmg.area?.at === 'cone' ? (dmg.area.angle ?? 1) : 0;
    const cone = angle > 0 && angle < 180 && (dmg.school ?? school) !== 'physical' ? true : undefined;
    // An instant fire burst round its caster, 10 yards or wider: the client's fire nova.
    const blast = !cone && (dmg.school ?? school) === 'fire' && dmg.area?.at === 'caster' && (dmg.area.r ?? 0) >= BLAST_MIN_R && !spell.castMs && !spell.range ? true : undefined;
    // A holy burst of damage round the caster that is no cone is a dome of light (Holy Nova); a physical burst round the caster with a slow
    // riding it (Thunder Clap) the client's shockwave, the slowed ground under each enemy.
    const thunder = !cone && (dmg.school ?? school) === 'physical' && dmg.area?.at === 'caster' && slowsEnemies(E) ? true : undefined;
    return fx('nova', { aoe: true, cone, blast, dome: school === 'holy' && !cone ? true : undefined, ...(thunder ? { thunder, slows: true } : {}) });
  }
  if (!dmg && dotAround) return fx('rain', { aoe: true, ground: 'glow' });
  // 10. Direct damage: a missile when the client gives it a speed, else a strike on the target.
  if (dmg) {
    const leech = dmg.leech || undefined;
    const speed = spell.speed ?? 0;
    if (speed > 0) return fx('bolt', { shape: BOLT_SHAPE[school], flightMs: speed >= 35 ? 150 : 250, leech, ...(school === 'fire' && spell.castMs >= BIG_BOLT_CAST_MS ? { bigBolt: true } : {}) });
    // A fire blow with no flight that comes with a damage over time on its target sets it aflame (Immolate, Flame Shock); one that sets
    // nothing alight over time is the client's scorch when it is cast, its fire hit when it is instant.
    const burn = school === 'fire' && E.some((e) => e.kind === 'aura' && e.aura === 'dot' && onEnemy(e.target)) ? true : undefined;
    return fx('strike', { leech, burn, ...(school === 'fire' && !burn ? { fireBlow: spell.castMs > 0 ? ('scorch' as const) : ('blast' as const) } : {}) });
  }
  // A power burn (Mana Burn): the burn lands on the target at the cast, no missile.
  // (The shadow school's burn of mana is the client's violet column of flame on the chest.)
  if (E.some((e) => e.kind === 'powerBurn')) return fx('strike', { look: school === 'shadow' && E.some((e) => e.kind === 'powerBurn' && e.power === 'mana') ? 'manaburn' : undefined });
  if (E.some((e) => e.kind === 'judgement')) return fx('strike');
  if (E.some((e) => e.kind === 'weapon')) return fx('slash', { flightMs: 0, heavy: true, bleed, ...blowOf(E) });
  // 11. Only auras on the enemies: a shout over all of them, a debuff put on one; a taunt is a white flash on its target.
  if (E.some((e) => e.kind === 'aura' && e.target === 'enemies')) {
    // (A shout that frightens its enemies holds the fear's skull on each, as a fear cast on one does: Psychic Scream, Intimidating Shout, the roars.)
    // A physical shout that weakens: blue crescents, a mark over each enemy (attack power taken off: a squiggle, a slow: the violet three).
    const slowed = school === 'physical' && enemyAuraOf(E, 'slow', (m) => m < 0);
    const shoutMark = school !== 'physical' ? undefined : slowed ? 'howl' : enemyAuraOf(E, 'ap', (m) => m < 0) ? 'demo' : undefined;
    return fx('nova', { aoe: true, shout: true, mark: fears(spell, E) ? 'fear' : undefined, ...(shoutMark ? { shoutMark } : {}), ...(slowed ? { slows: true } : {}) });
  }
  // (A debuff that turns its victim's blows to the caster's life: Vampiric Embrace's sunburst on the chest.)
  if (enemyAura) return fx('afflict', { bleed, mark: bleed ? undefined : markOf(spell, E), embrace: E.some((e) => e.kind === 'aura' && e.aura === 'vampiric') || undefined });
  if (E.some((e) => e.kind === 'interrupt')) return fx('strike', school === 'arcane' ? { counter: true } : {});
  if (E.some((e) => e.kind === 'taunt' || e.kind === 'threat')) return spell.range > 0 ? fx('strike', { school: 'physical', taunt: true }) : fx('nova', { school: 'physical', aoe: true, shout: true });
  // 12. A trigger alone casts another spell (Charge its stun, Bloodrage its regeneration): that spell's look.
  const trigger = E.find((e) => e.kind === 'trigger');
  if (trigger && !E.some((e) => e.kind === 'aura') && lookup) {
    const t = lookup(trigger.spell);
    if (t && t !== spell) return classify(t, rec, caster);
  }
  // A totem planted: the shaman's cast pose and the icon (the client's summon has the caster's animation alone, the totem is its look).
  if (E.some((e) => e.kind === 'summon' && e.what === 'totem')) return fx('buff', { drop: true });
  // A heal over time or a shield on a friend wards them; any other aura on a friend, a power gain, Life Tap, a weapon imbue
  // or a totem dropped (or the threat dropped: Feign Death, the caster's own glow) is a buff glowing on whoever receives it.
  if (E.some((e) => e.kind === 'aura' && !onEnemy(e.target) && (e.aura === 'hot' || e.aura === 'absorb'))) return fx('ward', { absorb: E.some((e) => e.kind === 'aura' && e.aura === 'absorb') || undefined, shell: shellOf(spell, E) });
  // An aura raising a friend's Intellect, of a school of magic (Arcane Intellect; an elixir is physical, on the drinker): the client's arcane eye.
  const intellect = school !== 'physical' && E.some((e) => e.kind === 'aura' && e.aura === 'stat' && e.misc === STAT_INTELLECT && !onEnemy(e.target) && e.target !== 'self');
  // A frost aura raising a friend's armor (Frost and Ice Armor, the monsters' Frost Armor; Inner Fire, Demon Skin are other schools): the client's frosted shield.
  const frostArmor = school === 'frost' && E.some((e) => e.kind === 'aura' && e.aura === 'armor' && !onEnemy(e.target));
  // An arcane aura raising a friend's resistances (Mage Armor's ranks, the monsters' Resist Arcane): the client's violet rune shield.
  const mageArmor = school === 'arcane' && E.some((e) => e.kind === 'aura' && e.aura === 'resist' && !onEnemy(e.target));
  if (E.some((e) => (e.kind === 'aura' && !onEnemy(e.target)) || e.kind === 'energize' || e.kind === 'lifeTap' || e.kind === 'petTap' || e.kind === 'dropThreat' || e.kind === 'resetCooldowns' || (e.kind === 'combo' && !E.some((x) => x.kind === 'damage' || x.kind === 'weapon')) || e.kind === 'weaponEnchant' || (e.kind === 'summon' && e.what === 'totem'))) {
    // A tap (life into mana, the pet's mana into the caster's), a shadow armor on its caster: the client's drawings of them.
    const tap = E.some((e) => e.kind === 'lifeTap') ? 'life' : E.some((e) => e.kind === 'petTap') ? 'pact' : undefined;
    const skin = school === 'shadow' && E.some((e) => e.kind === 'aura' && e.aura === 'armor' && !onEnemy(e.target));
    // A seal on its caster (the melee seals and the Crusader's, which has only its judgement); a shield raised in the holy school.
    const seal = !!spell.seal || !!spell.judgementSpell;
    const bulwark = school === 'holy' && !!spell.needsShield;
    // A body that shows its buff: Fade (threat dropped on itself) half transparent, a form that shuts a school (Shadowform) violet.
    const veil = E.some((e) => e.kind === 'aura' && e.aura === 'threatFlat' && e.target === 'self' && e.min < 0) ? 'fade' : spell.permanent && spell.blocksSchool ? 'shadow' : undefined;
    // A physical shout that gives the party attack power (Battle Shout) is the wave round its caster; a few self buffs the client draws its own way.
    const rally = school === 'physical' && spell.range === 0 && E.every((e) => e.kind === 'aura' && e.target === 'party') && E.some((e) => e.kind === 'aura' && e.aura === 'ap');
    const self = selfLookOf(E, school);
    const mage = intellect ? { intellect } : frostArmor ? { frostArmor } : mageArmor ? { mageArmor } : utilityOf(E, school) ?? {};
    return fx('buff', { ...mage, ...(tap ? { tap } : {}), ...(skin ? { skin: true } : {}), ...(seal ? { seal: true } : {}), ...(bulwark ? { bulwark: true } : {}), ...(veil ? { veil } : {}), ...(rally ? { rally } : {}), ...(self ? { self } : {}) });
  }
  return fx('none');
}
