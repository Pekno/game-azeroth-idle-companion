import { percent, tr } from '../i18n/index.ts';
import { highestRankOf } from '../sim/combat/spells.ts';
import { familyOf } from '../sim/hunter-pet.ts';
import { foePortrait } from '../render/monsters.ts';
import { esc } from './kit.ts';
import type { Game } from '../sim/game.ts';

/*
 * A hunter pet's detail pane (the « Familier » window's right side, and the Écuries tab's rows of the stable): the beast's picture, its family's French
 * name, its level, what its family changes in its life, its armor and its damage (« Vie +x % · Armure +y % · Dégâts +z % », written out), and its
 * abilities with the rank its level gives. Every fact is on the page; `actions` is the buttons and the reason a disabled one gives, put under it.
 */

/** A pet as a pane shows it. */
export interface PetEntry {
  creature: string;
  level: number;
  /** What this pet is to the player (« Actif », « Emplacement 1 »), shown over its name. */
  tag?: string;
}

/** « +10 % » or « −2 % » (the minus sign is the typographic one). */
export const pctText = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n)}${percent()}`;

/** The ability lines of a family at a level: the general ones, then its own, each at the rank the level gives (none for a rank not yet learned). */
export function petLines(g: Game, creature: string, level: number): Array<{ fr: string; rank: number; ranked: boolean }> {
  const hp = g.content.hunterPets;
  const fam = familyOf(g.content, creature);
  if (!hp || !fam) return [];
  const out: Array<{ fr: string; rank: number; ranked: boolean }> = [];
  for (const line of [...hp.general, ...fam.lines]) {
    const spell = highestRankOf(g.content, line, null, level);
    if (spell) out.push({ fr: line.fr, rank: spell.rank, ranked: line.ranks.length > 1 });
  }
  return out;
}

/** The pane's HTML for a pet, `actions` (buttons and reasons, already HTML) under its abilities. */
export function petPaneHTML(g: Game, entry: PetEntry, actions = ''): string {
  const c = g.content.creatures[entry.creature];
  const fam = familyOf(g.content, entry.creature);
  if (!c || !fam) return '<div class="ppnone">' + tr('Aucun familier.') + '</div>';
  const face = foePortrait({ display: c.display });
  const lines = petLines(g, entry.creature, entry.level)
    .map((l) => `<div class="ppl"><span class="ppn">${esc(l.fr)}</span>${l.ranked ? `<b>${tr`rang ${l.rank}`}</b>` : ''}</div>`)
    .join('');
  return (
    `<div class="ppt">${entry.tag ? `<div class="ppg">${esc(entry.tag)}</div>` : ''}` +
    `<div class="pph">${face ? `<img class="px ppf" src="${face}" width="48" height="48" alt="">` : '<span class="ppf"></span>'}` +
    `<div class="ppc"><div class="ppname" data-stip="${esc(c.name)}">${esc(c.name)}</div><div class="ppfam">${tr`${esc(fam.fr)} · niveau ${entry.level}`}</div></div></div>` +
    `<div class="ppm">${tr`Vie ${pctText(fam.hpPct)} · Armure ${pctText(fam.armorPct)} · Dégâts ${pctText(fam.dmgPct)}`}</div></div>` +
    `<div class="ppab"><div class="ppsub">${tr`Techniques`}</div>${lines}${actions}</div>`
  );
}
