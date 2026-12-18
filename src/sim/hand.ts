import { EMERGENCY_CONDS } from './combat/index.ts';
import { readyAt } from './combat/spells.ts';
import type { HandResult } from './combat/index.ts';
import { HERO_ID } from './combat-party.ts';
import type { Game } from './game.ts';
import { fightNow } from './potion.ts';

/* The player's hands in a fight (issue #483): the hero's interrupt and an emergency cooldown cast now, ahead of the automatic rule. */

/** What the hero's refused click says, in one French red line (spell names stay English, as the game's do). */
function refusal(why: Exclude<HandResult, 'ok'>, name: string, leftMs: number): string | null {
  switch (why) {
    case 'dead': return 'Tu ne peux pas : tu es mort.';
    case 'stunned': return 'Tu ne peux pas : tu es étourdi.';
    case 'busy': return 'Tu incantes déjà.';
    case 'none': return null;
    case 'cooldown': return `${name} n’est pas prêt : encore ${Math.max(1, Math.ceil(leftMs / 1000))} s.`;
    case 'blocked': return `Tu ne peux pas lancer ${name} maintenant.`;
    case 'noTarget': return null;
  }
}

/** The hero's spell the click names, for its refusal's line: the first interrupt of the bar, or the emergency line. */
function entryOf(g: Game, what: { kind: 'interrupt' } | { kind: 'emergency'; line: string }) {
  const u = fightNow(g)?.units.get(HERO_ID);
  const r = u?.rotation.find((x) => (what.kind === 'interrupt' ? x.cond === 'interrupt' : x.line === what.line && EMERGENCY_CONDS.includes(x.cond)));
  return { u, r };
}

function byHand(g: Game, what: { kind: 'interrupt' } | { kind: 'emergency'; line: string }): void {
  const fight = fightNow(g);
  if (!fight) return;
  const r = fight.castByHand(what);
  if (r === 'ok') return;
  // (An interrupt with no cast to cut says nothing: the cast ended in the same tick. An emergency with nobody to protect says so.)
  if (r === 'noTarget') return void (what.kind === 'emergency' ? g.say('Personne à protéger.', 'red') : undefined);
  const { u, r: e } = entryOf(g, what);
  const left = u && e ? readyAt(u, e.spell, fight.now) - fight.now : 0;
  const line = refusal(r, e?.spell.name ?? '', left);
  if (line) g.say(line, 'red');
}

/** The `interruptNow` command: the hero's interrupt on the foe that is casting, now, when it is ready. */
export function interruptNow(g: Game): void {
  byHand(g, { kind: 'interrupt' });
}

/** The `emergency` command: the hero's emergency line (`line`, of the rotation's defensive, protect or mana-gift entries) now. */
export function emergency(g: Game, line: string): void {
  byHand(g, { kind: 'emergency', line });
}
