import { CONFIG } from '../../sim/config.ts';
import type { Content } from '../../content/types.ts';
import type { Item, MemberSave } from '../../sim/types.ts';
import type { LootEntrySave, SaveV4 } from '../schema.ts';
import { bagsV4 } from './bag.ts';
import { memberV3, tierFor } from './guild.ts';
import { lootLogV4 } from './loot.ts';
import { entries } from './quests.ts';
import { type Obj, isObj, list, nonNull, num } from './shared.ts';

/* What several features need, computed once. */



export interface Ctx {
  /** The raw save (an object, else empty). */
  o: Obj;
  d: SaveV4;
  content?: Content;
  level: number;
  /** The raw guild. */
  g: Obj;
  /** The guild's members, one per name. */
  unique: MemberSave[];
  founded: boolean;
  tier: number;
  places: number;
  lootLog: LootEntrySave[];
  bags: Array<Item | null>;
  questsDone: number[];
  done: Set<number>;
}

export function prelude(raw: unknown, d: SaveV4, content?: Content): Ctx {
  const o: Obj = isObj(raw) ? raw : {};
  const level = Math.round(num(o.level, d.level, 1, 999));
  const g: Obj = isObj(o.guild) ? o.guild : {};
  const members = list(g.members).map((m) => memberV3(m, level)).filter(nonNull);
  const unique = members.filter((m, i) => members.findIndex((x) => x.name === m.name) === i);
  // The members before the charter are the recruits of the guild-to-be: `founded` is the saved flag alone (the prototype's
  // saves, whose guilds predate the charter, get it in migrateV2 / migrateV3; a legacy `friends` list is dropped).
  const founded = g.founded === true;
  const tier = Math.max(tierFor(unique.length), Math.round(num(g.tier, 0, 0, CONFIG.guild.tiers.length - 1)));
  const places = Math.round(num(g.places, 1, 1, 1 + CONFIG.guild.places.length));
  const lootLog = lootLogV4(o.lootLog, content);
  const bags = bagsV4(o.bags);
  const questsDone = entries(o.questsDone, true);
  const done = new Set(questsDone);
  return { o, d, content, level, g, unique, founded, tier, places, lootLog, bags, questsDone, done };
}
