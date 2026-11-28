import type { CreatureDef } from '../../../src/content/types.ts';
import { creatureUnit, newFight, type Unit } from '../../../src/sim/combat/index.ts';
import { fnv1a, Rng } from '../../../src/sim/rng.ts';
import { CONTENT } from './content.ts';
import { creatureNamed, hero, mate } from './combat.ts';

/*
 * A few real fights of the world (a zone pull, a Deadmines pull, two raid bosses), played to the end of their time: combat-baseline.test.ts
 * plays each twice and wants the same records (their hash, their count, the Rng's last state). (They were recorded against the
 * world before its creatures cast and its areas had a shape; the regeneration of phase 6 changed those fights, so the test now
 * holds the determinism, not a fixture.)
 */

export interface Baseline {
  name: string;
  seed: number;
  records: number;
  hash: number;
  rngState: number;
  over: string | null;
  now: number;
}

interface Setup {
  name: string;
  seed: number;
  ms: number;
  build(): { party: Unit[]; foes: Unit[] };
}

const creature = (name: string): CreatureDef => creatureNamed(name);
const foe = (name: string, level: number, id: string): Unit => creatureUnit(CONTENT, creature(name), level, { id });
const group = (level: number, n: number): Unit[] => {
  const kinds: Array<[string, 'tank' | 'heal' | 'dps']> = [['Guerrier', 'tank'], ['Prêtre', 'heal'], ['Mage', 'dps'], ['Voleur', 'dps'], ['Chasseur', 'dps'], ['Démoniste', 'dps'], ['Paladin', 'heal'], ['Chaman', 'heal']];
  return Array.from({ length: n }, (_, i) => mate(kinds[i % kinds.length][0], level, kinds[i % kinds.length][1], `p${i}`));
};

export const SETUPS: Setup[] = [
  { name: 'zone: a Guerrier and a Mage against two Defias Pillagers', seed: 11, ms: 120_000, build: () => ({ party: [hero('Guerrier', 14), mate('Mage', 14, 'dps', 'Zed')], foes: [foe('Defias Pillager', 14, 'f0'), foe('Defias Pillager', 14, 'f1')] }) },
  { name: 'Deadmines: five against Rhahk\'Zor and Cookie', seed: 12, ms: 180_000, build: () => ({ party: group(20, 5), foes: [foe('Rhahk\'Zor', 19, 'f0'), foe('Cookie', 20, 'f1')] }) },
  { name: 'Molten Core: twelve against Baron Geddon', seed: 13, ms: 120_000, build: () => ({ party: group(60, 12), foes: [foe('Baron Geddon', 63, 'f0')] }) },
  { name: 'Zul\'Gurub: ten against Bloodlord Mandokir', seed: 14, ms: 120_000, build: () => ({ party: group(60, 10), foes: [foe('Bloodlord Mandokir', 63, 'f0')] }) },
];

export function playBaseline(): Baseline[] {
  return SETUPS.map((s) => {
    const { party, foes } = s.build();
    const f = newFight({ content: CONTENT, rng: new Rng(s.seed), party, foes, log: true, logMax: 5_000_000 });
    f.run(s.ms);
    return { name: s.name, seed: s.seed, records: f.log.length, hash: fnv1a(JSON.stringify(f.log)), rngState: f.rng.state, over: f.over, now: f.now };
  });
}
