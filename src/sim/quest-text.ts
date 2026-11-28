import type { Game } from './game.ts';

/*
 * Classic's quest texts (QuestDef.text, the dump's Details, Objectives and OfferRewardText) as the hero reads them: the
 * client's placeholders filled in for this hero. Pure: the frames and the quest log call it.
 */

/**
 * `$N` / `$n` the hero's name, `$C` / `$c` their class and `$R` / `$r` their race as they read for their gender,
 * `$G<m>:<f>;` / `$g…;` the word for their gender, `$B` / `$b` a line break. Any other `$x` stays as it is.
 */
export function questText(g: Game, raw: string): string {
  const f = g.hero.gender === 'f';
  return raw.replace(/\$[Gg]([^:;]*):([^;]*);|\$([NnCcRrBb])/g, (all: string, m?: string, w?: string, k?: string) => {
    if (m !== undefined && w !== undefined) return f ? w : m;
    switch (k?.toLowerCase()) {
      case 'n': return g.player.name;
      case 'c': return g.hero.clsName;
      case 'r': return g.hero.raceName;
      case 'b': return '\n';
      default: return all;
    }
  });
}
