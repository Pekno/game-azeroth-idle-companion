import { tr } from '../i18n/index.ts';
import { lineOf } from '../content/index.ts';
import type { SpellDef } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { knownSet, knownSpell } from '../sim/known.ts';
import { activePosture, NO_POSTURE, postureDef, postureIsAuto, postureOptions, resolvePosture } from '../sim/posture.ts';
import { ROLE_LABEL } from '../sim/text.ts';

/*
 * The hero's posture as plain data (no DOM), for the two places that pick it: the spellbook's posture tab (ui/spellbook.ts) and the
 * stance bar over the action bar (ui/stancebar.ts). Both send the same `setPosture` command and say the same words.
 */

/** When a posture cast waits, said as the chat does (sim/posture.ts): after the fight, after the run, on setting off. */
export function waitingWhy(g: Game): string {
  if (g.mode === 'dungeon') return tr('après le donjon');
  const phase = g.zone.phase;
  if (phase === 'wait' || phase === 'cast') return tr('tout de suite');
  return phase === 'fight' || phase === 'die' || phase === 'loot' ? tr('après ce combat') : tr('en repartant');
}

/** The automatic pick of the hero's spec: its line, French name (« aucune » when nothing is learned), spell, and the tooltip of « Par défaut ». */
export function autoPick(g: Game): { line: string | null; name: string; spell: SpellDef | null; tip: string } {
  const line = resolvePosture(g.content, g.player.cls, g.hero.role, knownSet(g.player), g.player.level);
  const name = line ? lineOf(g.content, g.player.cls, line).fr : tr('aucune');
  return { line, name, spell: line ? knownSpell(g, line) : null, tip: tr`Le choix de ta spécialité (${ROLE_LABEL[g.hero.role]}) parmi ce que tu as appris : ${name}. Il suit l’entraînement.` };
}

/** The tooltip of « Aucune ». */
export const NONE_TIP = tr('Aucune posture : le héros combat sans.');

/** Whether the class's posture has a button bar on the screen (base.json `hero.posture.bar`). */
export const hasStanceBar = (g: Game): boolean => postureDef(g.content, g.player.cls)?.bar === true;

/** One button of the stance bar. */
export interface StanceButton {
  /** What `setPosture` takes, as the button sends it: the line, '' for « Par défaut », NO_POSTURE for « Aucune ». */
  val: string;
  kind: 'line' | 'auto' | 'none';
  /** The French name. */
  label: string;
  /** The line, for the spell tooltip (absent on « Par défaut » and « Aucune »). */
  line?: string;
  spell?: SpellDef;
  /** The posture is in effect (a line), or is the hero's pick (« Par défaut », « Aucune »). */
  on: boolean;
  /** Its cast is queued, waiting for the fight, the run or the setting off to end. */
  pending: boolean;
  /** Its cast is running now (the cast bar shows). */
  casting: boolean;
  /** The plain-text tooltip of a button that is not a spell, or of a waiting one (empty: the spell's own). */
  stip: string;
}

/**
 * The buttons of the hero's stance bar, left to right: « Par défaut », the lines they have learned, « Aucune » when the class
 * allows it (postureOptions); empty for a class without a bar. A line not learned has no button.
 */
export function stanceButtons(g: Game): StanceButton[] {
  if (!hasStanceBar(g)) return [];
  const p = g.player;
  const z = g.zone;
  const inEffect = activePosture(g);
  const auto = postureIsAuto(g);
  return postureOptions(g).map((o): StanceButton => {
    if (o.kind === 'auto') {
      const a = autoPick(g);
      return { val: '', kind: 'auto', label: tr('Par défaut'), on: auto, pending: false, casting: false, stip: tr`Par défaut : ${a.name}. ${a.tip}` };
    }
    if (o.kind === 'none') return { val: NO_POSTURE, kind: 'none', label: o.label, on: p.posture === NO_POSTURE, pending: false, casting: false, stip: NONE_TIP };
    const line = o.value!;
    const queued = !!z.cast && z.cast.line === line && inEffect !== line;
    const casting = queued && z.phase === 'cast';
    const pending = queued && !casting;
    return {
      val: line, kind: 'line', label: o.label, line, spell: o.spell,
      on: inEffect === line, pending, casting,
      stip: pending ? tr`${o.label} : en attente : ${waitingWhy(g)}.` : '',
    };
  });
}
