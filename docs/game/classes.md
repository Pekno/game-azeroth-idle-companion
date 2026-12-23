# Classes and their mechanics

Part of the features' docs (docs/game.md).

- **The nine classes, their specs and armor** (`base.json` `classes.X.hero`; Classic's pairs with the Shaman added to the Horde; the spec is the hero's one active role, picked at creation and changed at the class trainer):

  | Class | Specs (role) | Default spec (solo style: the damage role) | Armor | Dual wield |
  |---|---|---|---|---|
  | Guerrier | Protection (tank), Fureur (DPS) | DPS | Mailles, Plaques from 40 | from 20 |
  | Paladin | Protection (tank), Sacré (heal), Vindicte (DPS) | DPS | Mailles, Plaques from 40 | no |
  | Chasseur | Précision (DPS) | DPS | Cuir, Mailles from 40 | from 20 |
  | Voleur | Combat (DPS) | DPS | Cuir | from 10 |
  | Prêtre | Sacré (heal), Ombre (DPS) | DPS | Tissu | no |
  | Chaman | Restauration (heal), Amélioration (DPS, melee) | DPS | Cuir, Mailles from 40 | no (as in Classic, it came with the next expansion; the shaman carries a shield) |
  | Mage | Givre (DPS) | DPS | Tissu | no |
  | Démoniste | Affliction (DPS) | DPS | Tissu | no |
  | Druide | Combat farouche (tank and DPS), Restauration (heal) | DPS | Cuir | no |

  A class wears its armor type and every lighter one.
  Dual wield (a one-hand weapon in the off hand) is learned at Classic's level, `classes.X.dualWield`: the warrior and the hunter at 20, the rogue at 10.
  Before it the off hand takes no weapon, swings none and shows none; strangers' and members' generated gear follows.
  The class a stranger is drawn from, by role, is the base's `roleClasses` list, kept to the classes of the hero's side (never a paladin in a Horde group, nor a shaman in an Alliance one).
  The classes' colours are WoW's (names, medallions, silhouettes), in `docs/design/decisions/ui-and-windows.md`.
- Each class but the priest has one **posture**, a passive choice from its list, cast once when picked and kept between fights: the warrior's stance (Battle, Defensive, Berserker: the stances gate Charge, Taunt, Whirlwind… and give their passives), the druid's form (bear, cat, or Prowl: a cat no monster sees, drawn see-through as a rogue in Stealth is, partners and enemy players included, with a slower approach, then an opener, Ravage or Pounce, and the feral DPS's own choice once Ravage is learned;
  Travel Form speeds the road from 30), the rogue's Stealth (a slower approach to each monster, then an opener: Garrote, Cheap Shot or Ambush, before the first blow), the warlock's demon (Imp, Voidwalker, Succubus, Felhunter: a pet beside the hero, summoned again by a ten-second cast when it falls in the zone), the paladin's aura, the hunter's aspect (the Cheetah speeds the road), the mage's armor, the shaman's weapon imbue.
  The hero picks it in the spellbook (`setPosture`) or leaves it on « Par défaut » (the spec's own choice among the lines learned, the warrior's Battle Stance alone and Defensive Stance in a group, a dungeon or a raid, following the training, the role and the talents);
  picking is a real cast on the cast bar when the group next walks (after the fight, after the dungeon), paying its mana, with a drink first if the mana is short;
  a druid who drinks leaves his form and takes it again, paid, after the rest, a partner druid too.
  A partner who joins the group takes theirs the same way, a real cast the group waits for (its time, their own mana, the global cooldown), and fights out of it until then, a warlock's first demon a real ten-second summon; in a dungeon the cast plays as they arrive.
  The road shifts are casts too: at each walk a druid casts Travel Form and a hunter the Aspect of the Cheetah (its mana, its 1.5 s), and casts their fight posture again on arrival, paid; the shift is skipped when the mana would not cover both, when a mount is as fast, or when it would not pay: it must save more walk than its global cooldowns take (the owner, 2026-11-16), so on a 40-yard step a druid in a form or a hunter with an aspect walks on foot, and only a druid with no form shifts.
  A reload keeps the posture in effect and re-casts the one wanted, quietly.
  Whoever hides slows the group's approach, a partner or an enemy player as much as the hero.
  The postures are not on the action bar, which holds the rotation's lines only; the warrior, the druid, the paladin and the rogue also have Classic's stance bar over its left end, one button a posture, which sends the same `setPosture`.
  **The automatic pick** (« Par défaut »: `base.json` `hero.posture.defaults` by the spec's role, the first line learned wins):
  the warrior's Battle Stance alone and Defensive Stance as a tank in a group (`grouped`; a DPS warrior is in Battle Stance alone and in Berserker Stance, then Battle, in a group, from 30; the warrior is the one class that cannot go without a stance, `required`),
  the paladin's Retribution Aura as a tank or a DPS and Devotion Aura as a healer, the hunter's Aspect of the Hawk, the rogue's Stealth, the mage's Frost Armor,
  the shaman's Rockbiter Weapon as a DPS (none as a healer), the warlock's Voidwalker (the Imp until it is learned), the druid's Bear Form as a tank, Prowl then Cat Form as a DPS (a healer keeps none).
- A rogue's and a cat's **combo points** are on their target, as in Classic: building on another monster starts them over, a finisher reads only its target's, a finisher that misses keeps them and the target's death loses them.
  They show as five gems round the target frame's portrait, the hero's own only.
- The action bar reads as the client's: a spell that can't be used for now dims (blue when short of power, grey for a finisher with no points or a reactive skill with no opening, red out of range) without its cell moving.
  A druid's power bar follows their form between fights too.
- Class skills with their own conditions: **Overpower** (5 s after the target dodged, Battle Stance) and **Revenge** (5 s after a block, dodge or parry, Defensive Stance), **Innervate** (to the ally lowest on mana, a healer first), **Feign Death** (drops the hunter's threat when someone else can take the monster; the hunter goes on shooting).
- A rogue's **poisons** are chosen like a shaman's imbue, in the spellbook's « Poisons » tab: one pick per weapon, a real 3 s cast, kept until changed (`setPoison`).
  Instant Poison from level 20, no reagent; the trainer adds Crippling (slows), Mind-numbing (lengthens the target's casts) and Wound Poison (cuts the heals it receives, up to 5 stacks). The automatic pick stays Instant and Deadly Poison.
- **Polymorph** really turns a monster into a sheep: 2 or more foes alive, on a beast or a humanoid not immune to it, one per mage.
  Against an enemy player (and from an enemy mage on your party) it works too: 15 s at most, then less each time on the same player (half, a quarter, then immune; back to full after 15 s without one).
  A sheep already up is no longer broken by a channel (it is stopped) or a fire totem's pulse.
  The sheep can't act, wanders side to side, and goes back to itself at the first damage or when it runs out; the party leaves it alone and holds its area spells.
- The shaman also sets up his **totems** before each fight, one per element, among the 22 of Classic: earth (Earthbind, Stoneclaw, Strength of Earth, Stoneskin, Tremor), fire (Searing, Fire Nova, Magma, Flametongue, Frost Resistance), water (Healing Stream, Mana Spring, Poison and Disease Cleansing, Fire Resistance) and air (Grounding, Nature Resistance, Windfury, Windwall, Grace of Air, Tranquil Air, Sentry).
  At the pull they drop from a little higher and plant into the ground around him, drawn with the client's totems, each with a faint aura, a rune and a flame of its colour; they stay where they were planted when the group walks on and vanish when the next ones go down.
  Their mana is paid at every pull, and they are put down again when they run out in a long fight (after their cooldown: Fire Nova every 15 s).
  Each does what it does in Classic: auras for the group (strength, agility, a flat cut of each melee or ranged blow, the resistances, less threat), life and mana every 2 s, fire on the monsters (Searing every 2.2 s, Magma's area every 2 s, Fire Nova's blast), the party's weapons enchanted (Windfury, Flametongue), fear, poison and disease cleansed, the next spell grounded.
  The monsters ignore them, but for Stoneclaw, which draws them onto itself and shields the shaman.
  The hero picks one per element in the spellbook's « Totems » tab (`setTotem`), or « Par défaut » (his spec's choice among the totems he knows), or « Aucun ».
  A shaman partner sets up his role's own.
  The totems are not on the action bar either.
- Some spells have a moment of their own out of fights, played as real casts when the hero rests after a fight (the zone only): the mage conjures food and water up to the night's restock count (3 s a cast, mana paid, the units eaten for free: nothing is bought for a conjured kind, the innkeeper's tab says « invoquée »), the warlock taps his life for mana (Life Tap, down to half his life;
  a warlock who knows it drinks nothing, he taps then eats), the mage's Evocation replaces a drink when it is ready (a cooldown out of fights, saved).
