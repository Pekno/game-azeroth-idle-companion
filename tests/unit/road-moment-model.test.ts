import { describe, expect, it } from 'vitest';
import { roadMomentView } from '../../src/ui/road-moment-model.ts';
import type { RoadMoment, RoadOption } from '../../src/sim/zone/types.ts';

const opt = (pick: RoadOption['pick'], label: string, addMs: number, risk: 0 | 1 | 2 | 3, reward = ''): RoadOption => ({ pick, label, addMs, risk, xp: 0, reward });
const rare: RoadMoment = {
  id: 1, kind: 'rare', step: 2, name: 'Mother Fang', defaultPick: 'skip', t: 2000, dur: 8000,
  options: [opt('skip', 'Continuer', 0, 0), opt('go', 'Y aller', 45_000, 2, 'rare, 1210 XP')],
};
const camp: RoadMoment = {
  id: 2, kind: 'camp', step: 3, name: 'Joueurs ennemis', defaultPick: 'around', t: 0, dur: 10_000,
  options: [opt('around', 'Contourner', 40_000, 0), opt('fight', 'Combattre', 20_000, 3, 'honneur, 3 ennemis'), opt('wait', 'Attendre', 30_000, 1)],
};

describe('road moment view', () => {
  it('is null with no moment', () => expect(roadMomentView(null)).toBeNull());
  it('reads a rare with two options, the default last', () => {
    const v = roadMomentView(rare, 60)!;
    expect(v.title).toBe('Sur la route');
    expect(v.line).toBe('Mother Fang est à 60 m de ta route.');
    expect(v.options.map((o) => o.label)).toEqual(['Y aller', 'Continuer']);
    expect(v.options[0]).toMatchObject({ time: '+45 s', pips: '▮▮▯', risk: 'moyen', reward: 'rare, 1210 XP', isDefault: false });
    expect(v.options[1]).toMatchObject({ time: '0 s', pips: '▯▯▯', risk: 'aucun', isDefault: true });
  });
  it('reads a camp with three options and the countdown', () => {
    const v = roadMomentView(camp)!;
    expect(v.line).toBe('Des joueurs ennemis campent sur ta route.');
    expect(v.options).toHaveLength(3);
    expect(v.options[2].label).toBe('Contourner');
    expect(v.options[0].risk).toBe('élevé');
    expect(v.countdown).toBe('Contourner dans 10 s');
    expect(v.pct).toBe(100);
  });
  it('says who bars the way: an elite alone, or a pack by its names', () => {
    const pack = (name: string): RoadMoment => ({ id: 3, kind: 'pack', step: 1, name, defaultPick: 'around', t: 0, dur: 10_000, options: [opt('around', 'Contourner', 2000, 0), opt('fight', 'Combattre', 48_000, 3)] });
    expect(roadMomentView(pack('Hogger'))!.line).toBe('Hogger barre le chemin.');
    expect(roadMomentView(pack('Kobold Miner, Narg the Taskmaster'))!.line).toBe('Kobold Miner, Narg the Taskmaster barrent le chemin.');
    expect(roadMomentView(pack('2 × Bloodsail Raider'))!.line).toBe('2 × Bloodsail Raider barrent le chemin.');
  });
  it('counts down', () => {
    const v = roadMomentView(rare)!;
    expect(v.countdown).toBe('Continuer dans 6 s');
    expect(v.pct).toBe(75);
  });
  it('reads the wave 2 moments, the default last', () => {
    const help: RoadMoment = { id: 4, kind: 'help', step: 1, name: 'Defias Thug', defaultPick: 'on', t: 0, dur: 10_000, options: [opt('on', 'Continuer', 0, 0), opt('help', 'Aider', 0, 2, 'monstre, 90 XP')] };
    const v = roadMomentView(help)!;
    expect(v.line).toBe('Un aventurier se bat contre Defias Thug.');
    expect(v.options.map((o) => o.label)).toEqual(['Aider', 'Continuer']);
    expect(v.options[0].pips).toBe('▮▮▯');
    const giver: RoadMoment = { id: 5, kind: 'giver', step: 1, name: 'Marshal McBride', defaultPick: 'on', t: 0, dur: 8000, options: [opt('on', 'Continuer', 0, 0), opt('take', 'Prendre la quête', 9000, 0, '250 XP, « Kobold Camp »')] };
    const g = roadMomentView(giver)!;
    expect(g.line).toBe('Marshal McBride a une quête pour toi.');
    expect(g.options[1]).toMatchObject({ label: 'Continuer', isDefault: true });
    const hurt: RoadMoment = { id: 6, kind: 'hurt', step: 1, name: 'blessé', defaultPick: 'rest', t: 0, dur: 8000, options: [opt('push', 'Continuer', 0, 2, 'évite ~30 s de repos'), opt('rest', 'Se reposer', 30_000, 0)] };
    const h = roadMomentView(hurt, null, { hp: 41.6, mana: 80 })!;
    expect(h.line).toBe('Tu arrives blessé (42 % de vie).');
    expect(h.options.map((o) => o.label)).toEqual(['Continuer', 'Se reposer']);
    expect(h.options[1].isDefault).toBe(true);
    expect(roadMomentView({ ...hurt, name: 'à court de mana' }, null, { hp: 90, mana: 20 })!.line).toBe('Tu arrives à court de mana (20 %).');
  });
});
