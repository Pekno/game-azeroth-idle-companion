import type { Game } from '../game.ts';
import { heroSeated } from './honor.ts';
import type { BgFight, BgPlayer, BgScene } from './types.ts';

/*
 * What the screen reads of the hero in a match: pure reads, nothing written to the game's group or zone.
 */

/** The hero's player, the fight he is seated in (null while he is not) and its scene; null out of a match. */
export function bgHero(g: Game): { me: BgPlayer; fight: BgFight | null; scene: BgScene | null } | null {
  const match = g.match;
  if (!match || g.mode !== 'bg') return null;
  const me = match.players.find((p) => p.me);
  if (!me) return null;
  const fight = match.fights.find((bf) => heroSeated(bf)) ?? null;
  return { me, fight, scene: fight?.scene ?? null };
}

/** The hero's life and mana in percent, and whether he is dead: the seated unit's through its Mate, else his player's. */
export function bgHeroLife(g: Game): { hp: number; mana: number; dead: boolean } | null {
  const h = bgHero(g);
  if (!h) return null;
  const m = h.scene ? [...h.scene.units.values()].find((x) => x.me) : undefined;
  const hp = m ? m.hp : h.me.hp;
  return { hp, mana: m ? m.mana : h.me.mana, dead: h.me.state === 'dead' || hp <= 0 };
}
