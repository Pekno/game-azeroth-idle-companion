import { createHash } from 'node:crypto';
import { dollOf } from './gear.ts';
import { crushRun } from './fight.ts';
import { CONTENT, dj } from './content.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { fingerprint } from '../../../src/sim/headless.ts';
import { meMate, newMember } from '../../../src/sim/members.ts';
import { defaultSave } from '../../../src/sim/player.ts';
import { createRun, type Run } from '../../../src/sim/run.ts';
import type { Role, Trait } from '../../../src/sim/types.ts';

/** The tags that existed before the hash tags and the tags' rules: a run stripped of any other draws as it did then. */
export const OLD_TAGS: readonly Trait[] = ['leeroy', 'afk', 'ninja', 'quitter', 'gear', 'pro', 'generous', 'steady', 'carry'];

/**
 * A Deadmines run of a level-18 paladin and four strangers (a tank, a healer, two DPS) with the old tags only, played to its summary:
 * the first two fights crushed (two wipes, the rests between them), the rest won in a blow, the rolls passed. The recording of the
 * fixture `run-before-tag-rules.json`, made before the tags acted in runs: `quitter` forces the tank's tag.
 */
export function strippedRun(seed: number, quitter = false): { g: Game; r: Run; print: string } {
  const save = { ...defaultSave(CONTENT), settings: { ...defaultSave(CONTENT).settings, autoTravel: false }, level: 18, zone: 'zone:40', cls: 'Paladin', role: 'dps' as Role, equipment: dollOf(CONTENT, 'Paladin', 18, 'green', 'dps') };
  const g = new Game({ content: CONTENT, seed, save });
  const roles: Role[] = ['tank', 'heal', 'dps', 'dps'];
  const mates = [meMate(g, 'dps'), ...roles.map((role) => newMember(g, g.rng.queue, role))];
  for (const m of mates) {
    m.traits = m.traits.filter((t) => OLD_TAGS.includes(t));
    if (quitter && m.role === 'tank') m.traits.push('quitter');
    m.level = 18;
  }
  g.run = createRun(g, dj('dungeon:36'), 777 + seed, mates, false);
  g.mode = 'dungeon';
  const r = g.run;
  let last: object | null = null;
  let n = 0;
  for (let t = 0; t < 90 * 60_000 && !r.summary; t += CONFIG.tickMs) {
    g.step();
    if (r.mode === 'fight' && r.fight !== last) {
      last = r.fight;
      if (n++ < 2) crushRun(g);
      else for (const id of r.fight!.foeIds) r.fight!.combat.units.get(id)!.hp = 1;
    }
    for (const roll of g.rolls) if (!roll.choices.Toi) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
    if (r.kickOffer) g.dispatch({ type: 'voteKick' });
  }
  // The fixture predates the guild's contacts (phase 7: the strangers who stay strangers are kept): the fingerprint is read without them.
  const fp = JSON.parse(fingerprint(g)) as { mastery: unknown[] };
  fp.mastery[2] = [];
  const print = createHash('sha1').update(JSON.stringify(fp)).digest('hex');
  return { g, r, print };
}
