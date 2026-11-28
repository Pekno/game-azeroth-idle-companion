import type { Content } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { fnv1a } from './rng.ts';
import { curve } from './scale.ts';

/*
 * The world's other guilds. Some of the players the hero meets already belong to one: « <Les Veilleurs> » over their head and on
 * their Inspect window, and no invitation can take them from it. Which guild is a function of the person's name, like their face
 * and their gear (hero.ts mateLook, mate-gear.ts generateGear): no draw of a stream and nothing in the save.
 */

const unit = (s: string): number => fnv1a(s) / 2 ** 32;

/**
 * The guild of someone of a faction (an id of the base's), or undefined: they are in one at CONFIG.guild.rivals.share of `level`.
 * The draw squared makes the top of the list the guilds met most, as a server has its few big ones.
 */
export function rivalGuild(content: Content, name: string, side: string, level: number): string | undefined {
  if (unit(`${name}:guilded`) >= curve(CONFIG.guild.rivals.share, level)) return undefined;
  const pool = content.rivalGuilds[side];
  if (!pool) throw new Error(`The faction ${side} has no guilds in the base`);
  return pool[Math.floor(unit(`${name}:guild`) ** 2 * pool.length)];
}
