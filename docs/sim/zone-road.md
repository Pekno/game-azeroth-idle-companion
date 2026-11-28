# The road, the party and the combat log

Part of the simulation's docs (docs/sim.md).

- **The road's estimate** (`road.ts`): `fightDamage(g, at)` = 100 × `estimate.fightCost` of a solo hero (`heroUnitOf` with the racial perks) against `soloPull` copies of `typicalFoe(g)` (`zone.ts`: the zone's commonest ordinary monster at the hero's level, by `encounterWeight`, at the level met nearest theirs) × `farDamageAt(at)`;
  kept per game until the gear, level, spells, bar or zone change (the HUD asks every frame).
  `safeSteps` keeps its rule on it.
  The hero's own pet is counted (a hunter's beast, a warlock's demon: `soloCost` prices `[hero, pet]`, the key carrying the pet's creature, so a hunter from 10 is a shooter behind a tank beast and a lone hunter below it a melee one); a partner is not.
- **The monster's charge** runs from `CONFIG.zone.pace.mobStartX` 396 to `mobStopX` 304 (x on the fight's fixed 384-px stage: `render/stage.ts` `STAGE_W`, the start 12 px past its right edge, 92 px of approach;
  332 and 240 on the old 320-px stage, 212 before that;
  the render reads them, `walk.ts HALT_X`;
  the simulation never knows the view's width): the party's leader waits `PARTY_GAP` 67 px before the stop (≈ 65 px from the front slot), so a fight opens with the walk to the victim or the melee's run-in instead of everyone already in contact.
- **The auras helper** (`sim/auras.ts`, pure): `heroAuras(g)` = the hero unit's `auras` in a zone fight (phase fight / die) or a dungeon fight (`left` = `until − now`, `null` when permanent;
  `debuff` when the caster's side is the foes';
  `by` the caster's name from `g.combat.names`), otherwise the **standing set**: `buildParty(g, null)` and a foe-less `newFight({ …, prebuffOnly: true })` (the constructor skips its first `decide` pass) on a throwaway `Rng(1)`, so the posture, the long buffs of the hero and the partners and the demon's Blood Pact, with `left: null`;
  kept in a `WeakMap` per game (key: level, role, spells, bar, posture, mode, the group, the pets).
  A spell with several effects is one `AuraView`.
  `targetAuras(g)` = the front living monster's auras (`debuff` when the caster is a party unit).
- **The pace** (Poke'Catch's « a few days in the background », measured on the world): the fights, the zone's and the dungeons', are the engine's (how long they last is the party's damage against the creatures' life: `fightLengthK`, `fightDamageK` and `CONFIG.zone.fight` / `.damage` are gone).
  Since v121 nothing multiplies the XP, the coins or the gear (`xp.share`, `coins.share`, `loot.gearShare` and the random dungeon's bonus are gone): the pace comes out of Classic's numbers and is measured, not set.
- **Elites** are met as the target of a quest that asks one (a `kill` line) or as the zone's own elites;
  an elite is its dump's creature (`rank`, life, blows): no `soloDamage` any more (the config entries the quest and outing texts used to read, `objectives.elite`, `fight.eliteMult`, `damage.eliteMult`, `rare.fight` and `rare.damage`, are gone with the texts: they say it in words, `ui/quests.ts`, `ui/outing.ts`; `rare.xp` stays).
  An elite quest's kill rolls the elite's table once, like any monster (no extra roll, no « Butin de l’élite » line in the quest log).
- **The hero's role** (Phase F): a tank-style hero in front pulls `combat.pull.tank` (1) monster to an ordinary fight, `tankWithHealer` (2) with a healer in the group, like a partner tank (`tankLike` in `fightStart`; `zonePull` / `soloPull` in `road.ts`, so `fightDamage` and `safeSteps` count it).
  Who holds the monsters is the engine's threat (a tank role's ×1.3, a foe switching above 110 % for a challenger in melee reach and 130 % for one at range — a healer, a caster, a hunter shooting: `atRange` in `combat/range.ts`, `CONFIG.combat.threat.switchAtRange` —, Taunt's and the druid's Growl's 3 s MOD_TAUNT aura forcing the foe on its caster, a pet's Growl);
  a healer's heals go to whoever is hurt (the hero's rotation's `heal` lines).
- **Deaths in the group** (2026-10-25, the owner: « when you have a tank in your party for the Journey, the player is taking most of the damage, and if he dies then the whole group wipes »; the genre's rules, chosen over invented ones; 2026-10-31: the threat order is the engine's): each unit has its own life;
  a unit down (`onFall`) goes through `fall(g, f, m)`: `hp` 0, `touch('party')`, the chat in red (the hero « Tu es mort. », which `balance.ts` tallies; a partner « X est mort. » / « X est morte. » by `gender`; a pet « Ton familier est mort. » / « Le familier de X est mort. »);
  the hero's fall also pays `deathWear` (10 %) and emits `death` there (so a hero who dies in a fight the group wins pays the same), and nothing else is paid again by the wipe.
  The fight goes on with the others: the monsters turn to whoever has their threat (no stretch of the fight any more: the engine's party simply deals less).
  **`death(g)` is the wipe only**, called by `fall` when no unit of the party but pets is alive: phase `dead`, everyone at 0 (the AFK healer too), « Le groupe a été vaincu. » for a group of more than one (it always follows a « Tu es mort. »), `ghostLine`, the objective's `tries`;
  a solo hero's fall is always the wipe.
  `closeFight` (the end of a fight, won or lost) folds the units' meters into `g.combat.fightMeters` and clears the `Mate.power`.
- **The combat log and the meters** (`sim/combat-log.ts`, `g.combat`): `logOn` is true for a `Game` made with `GameInit.combatLog` (`main.ts`;
  headless, offline and balance games keep none), `log` a ring of the latest `CONFIG.combat.logMax` records (oldest first;
  the record at index `i` is number `seq − log.length + i`: a reader keeps the `seq` it has read to and takes the ones after;
  a record's `t` is its fight's clock), `seq` the count, `fightMeters` the last fight's meters by unit id, `names` unit id → display name (the current or last fight's;
  the hero is « Toi »).
  `pullRecords` copies the engine's new records after every tick.
  No `Change` flag: the UI polls the ring each frame.
