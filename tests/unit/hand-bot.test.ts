import { describe, expect, it } from 'vitest';
import { handBot } from '../../tools/balance/hand-bot.ts';
import { rankOf } from './helpers/combat.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';

/* The balance bot that clicks at once (tools/balance/hand-bot.ts, issue #483). */

function rogue(seed = 5): Game {
  const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), level: 30, equipment: dollOf(CONTENT, 'Voleur', 30, 'blue') } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}

describe('handBot', () => {
  it('sends nothing out of a fight', () => {
    const g = rogue();
    const t = handBot(g);
    expect(t).toEqual({ inFight: false, glow: false, interrupts: 0, emergencies: 0 });
    expect(g.journal).toHaveLength(0);
  });

  it('journals an interruptNow on a cast it can cut, and an emergency under the glow', () => {
    const g = rogue();
    for (let t = 0; g.zone.phase !== 'fight' && t < 180_000; t += CONFIG.tickMs) g.step();
    const f = g.zone.fight!.combat;
    const u = f.units.get('hero')!;
    const foe = [...f.units.values()].find((x) => x.side === 'foe')!;
    u.target = foe.id;
    foe.casting = { spell: rankOf('Mage', 'Frostbolt'), target: u.id, until: f.now + 3000, start: f.now, full: 3000 };
    u.cds.set(u.rotation.find((x) => x.cond === 'interrupt')!.spell.id, 0);
    u.gcdUntil = 0;
    const t = handBot(g);
    expect(t.inFight).toBe(true);
    expect(t.interrupts).toBe(1);
    expect(g.journal.filter((j) => j.cmd.type === 'interruptNow')).toHaveLength(1);
    u.hp = u.stats.hpMax * 0.2;
    const t2 = handBot(g);
    expect(t2.glow).toBe(true);
    expect(g.journal.some((j) => j.cmd.type === 'emergency')).toBe(true);
  });
});
