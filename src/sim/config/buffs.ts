/**
 * The timed buffs (sim/buffs.ts): the elixirs, flasks, potions and Argent Dawn's food whose use lays an aura (World.buffs, the item's
 * use spell and the aura it lays, with its own duration) on the hero for game time; carried into every fight (combat/fight.ts prebuff).
 * `groups`: CMaNGOS's spell_group rows that make buffs exclusive (classic-db Updates/4769_core_sync.sql; the importer keeps no spell group,
 * so the aura ids are here): « Well Fed » (3) and « Flask Elixir » (4), the rule UNIQUE: a new one of a group takes the old one off. The
 * potion spell family (13: every elixir, flask and potion) stacks with anything of another spell (SpellStacker::IsStackableAuraEffect:
 * « Special case for potions »), so two elixirs of the same stat both stay; the same spell refreshes. Any other buff (Gift of Arthas…)
 * keeps one per aura kind and misc value, the strongest. `foodTickMs`: a food aura's tick when the dump gives none (the importer's own
 * 5 s: the points a Sunfruit restores are its aura's amount × its seconds / 5). Auto-use at the start of a dungeon or raid (the character
 * sheet's « Boire les élixirs en donjon ») takes a consumable of at least `autoMinMs` (the potions of seconds are fight tricks) whose aura
 * is only `autoKinds`, whose stat suits the class and role as a piece of gear does (items.ts roleFit's thresholds), and the resistances
 * and absorbs (`raidKinds`) in a raid only.
 */
export const buffs = {
  groups: { wellFed: [18125, 18141], flask: [17626, 17627, 17628, 17629] } as Readonly<Record<'wellFed' | 'flask', readonly number[]>>,
  family: 13,
  foodTickMs: 5000,
  autoMinMs: 600_000,
  autoKinds: ['stat', 'statPct', 'hp', 'powMax', 'spellPower', 'healing', 'armor', 'crit', 'spellCrit', 'ap', 'resist', 'absorb'] as readonly string[],
  raidKinds: ['resist', 'absorb'] as readonly string[],
  /** The room the keep rule leaves a carried buff consumable: at most this many stacks of them are kept from the nightly sale. */
  keepStacks: 4,
} as const;
