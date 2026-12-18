/**
 * Every balance number of the game, in one place (the Poke'Catch `CONFIG` idea).
 * Times are game milliseconds; chances are 0..1; XP is the genre's points; gold is copper.
 * The reasons for the numbers are in docs/design/balance.md and the topic pages of docs/.
 */

import { artisans } from './config/artisans.ts';
import { bag } from './config/bag.ts';
import { bags } from './config/bags.ts';
import { bg } from './config/bg.ts';
import { buffs } from './config/buffs.ts';
import { calendar } from './config/calendar.ts';
import { combat } from './config/combat.ts';
import { crafting } from './config/crafting.ts';
import { crit } from './config/crit.ts';
import { dummy } from './config/dummy.ts';
import { dungeon } from './config/dungeon.ts';
import { emergency } from './config/emergency.ts';
import { explore } from './config/explore.ts';
import { gear } from './config/gear.ts';
import { guild } from './config/guild.ts';
import { heroName } from './config/heroName.ts';
import { honor } from './config/honor.ts';
import { levels } from './config/levels.ts';
import { loot } from './config/loot.ts';
import { mastery } from './config/mastery.ts';
import { mount } from './config/mount.ts';
import { offSpec } from './config/offSpec.ts';
import { offline } from './config/offline.ts';
import { pet } from './config/pet.ts';
import { player } from './config/player.ts';
import { potion } from './config/potion.ts';
import { professions } from './config/professions.ts';
import { pvp } from './config/pvp.ts';
import { queue } from './config/queue.ts';
import { racials } from './config/racials.ts';
import { raid } from './config/raid.ts';
import { rare } from './config/rare.ts';
import { rep } from './config/rep.ts';
import { repair } from './config/repair.ts';
import { reputation } from './config/reputation.ts';
import { respec } from './config/respec.ts';
import { rivals } from './config/rivals.ts';
import { roster } from './config/roster.ts';
import { scale } from './config/scale.ts';
import { supplies } from './config/supplies.ts';
import { tags } from './config/tags.ts';
import { tickMs } from './config/tickMs.ts';
import { towns } from './config/towns.ts';
import { traits } from './config/traits.ts';
import { wear } from './config/wear.ts';
import { weights } from './config/weights.ts';
import { wishlist } from './config/wishlist.ts';
import { zone } from './config/zone.ts';

export const CONFIG = {
  artisans,
  bag,
  bags,
  bg,
  buffs,
  calendar,
  combat,
  crafting,
  crit,
  dummy,
  dungeon,
  emergency,
  explore,
  gear,
  guild,
  heroName,
  honor,
  levels,
  loot,
  mastery,
  mount,
  offSpec,
  offline,
  pet,
  player,
  potion,
  professions,
  pvp,
  queue,
  racials,
  raid,
  rare,
  rep,
  repair,
  reputation,
  respec,
  rivals,
  roster,
  scale,
  supplies,
  tags,
  tickMs,
  towns,
  traits,
  wear,
  weights,
  wishlist,
  zone,
} as const;

export type { TagRule } from './config/tags.ts';
export type Config = typeof CONFIG;
