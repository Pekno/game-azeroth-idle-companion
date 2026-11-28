import { describe, expect, it } from 'vitest';
import { lineOf } from '../../src/content/index.ts';
import { fightSpec, formOf, isMoonkin } from '../../src/render/actor.ts';
import { spellFx } from '../../src/render/spell-fx.ts';
import { describe as describeSpell, itemHeldProcLines, itemUseLines } from '../../src/ui/spell-text.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { tipHTML } from '../../src/ui/tooltip.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * The new class spells in French (ui/spell-text.ts, aura-text.ts), the families they draw (render/spell-fx.ts) and the Moonkin drawn from its race's
 * display and fighting as a caster (render/actor.ts).
 */

const spell = (cls: string, line: string, rank = 1) => CONTENT.spells[lineOf(CONTENT, cls, line).ranks[rank - 1].id];
const plain = { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] };
const scope = { item: (id: string) => CONTENT.items[id], useSpell: (id: number) => CONTENT.spells[id] };
const says = (cls: string, line: string): string[] => describeSpell(spell(cls, line), plain, scope);

describe('the new spells in French', () => {
  it('Drain Mana and Mana Burn say what they take and what it does', () => {
    expect(says('Prêtre', 'Mana Burn')[0]).toMatch(/^Brûle \d+ à \d+ points de mana de la cible et lui inflige 0,5 point de dégâts d’Ombre pour chaque point de mana brûlé\.$/);
    expect(says('Démoniste', 'Drain Mana').join(' ')).toMatch(/^Draine \d+ points de mana de la cible toutes les 1 s pendant 5 s et te les rend\.$/);
  });

  it('a pacify, a flat healing change and a reflect say so', () => {
    expect(says('Paladin', 'Blessing of Protection')).toContain('La cible ne peut ni attaquer ni utiliser de techniques physiques pendant 6 s.');
    expect(says('Mage', 'Amplify Magic').join(' ')).toContain('Augmente de 30 points les soins que la cible reçoit pendant 10 min.');
    expect(says('Mage', 'Dampen Magic').join(' ')).toContain('Réduit de 20 points les soins que la cible reçoit');
  });

  it('a conjured stone names the item and what using it does', () => {
    const lines = says('Démoniste', 'Create Healthstone');
    expect(lines[0]).toBe('Crée Minor Healthstone.');
    expect(lines[1]).toMatch(/^Utilisable : rend \d+/);
  });

  it('the item lines: « Utiliser : » for a cast, « Équipé : » for a held proc', () => {
    const stone = CONTENT.items['item:5509'];
    expect(itemUseLines(CONTENT.spells[stone.cast!.spell], scope)[0]).toMatch(/^Utiliser : Rend \d+/);
    const fire = CONTENT.items['item:1254'];
    const lines = itemHeldProcLines(fire.heldProc!, CONTENT.spells[fire.heldProc!.spell]);
    expect(lines[0]).toBe('Équipé : les coups de ton arme en main droite ont 1,8 % de chances par seconde de vitesse de l’arme de déclencher : inflige 25 à 35 points de dégâts de Feu.');
  });
});

describe('the new spells draw something', () => {
  const fxOf = (cls: string, line: string) => spellFx(spell(cls, line), { kind: 'cast' }, { look: { attack: 'cast' } as never, id: cls }, (id) => CONTENT.spells[id]);
  it('by what their effects do', () => {
    expect(fxOf('Prêtre', 'Mana Burn').family).toBe('strike');
    expect(fxOf('Démoniste', 'Drain Mana').family).toBe('drain');
    expect(fxOf('Démoniste', 'Drain Soul').family).toBe('drain');
    expect(fxOf('Mage', 'Mana Shield').family).toBe('ward');
    expect(fxOf('Mage', 'Fire Ward').family).toBe('ward');
    expect(fxOf('Druide', 'Tranquility').family).toBe('buff');
    expect(fxOf('Démoniste', 'Create Healthstone').family).toBe('none');
  });
});

describe('the Moonkin', () => {
  it('is drawn as its race’s Moonkin display and stays with the casters', () => {
    const g = new Game({ seed: 5, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Lune', race: 'elfe-de-la-nuit', cls: 'Druide' }), level: 50 } });
    // (The form is a talent's line: its rank is learned by spending the talent; here it is simply known.)
    g.player.spells.push(lineOf(CONTENT, 'Druide', 'Moonkin Form').ranks[0].id);
    g.zone.posture = 'Moonkin Form';
    const me = g.group.find((m) => m.me)!;
    const display = CONTENT.races.find((r) => r.id === 'elfe-de-la-nuit')!.forms!.moonkin;
    expect(display).toBeTruthy();
    expect(formOf(g, me)).toEqual({ display });
    expect(isMoonkin(g, me)).toBe(true);
    expect(fightSpec(g, me, false).look.attack).toBe('cast');
    g.player.level = 60;
    g.zone.posture = 'Bear Form';
    expect(isMoonkin(g, me)).toBe(false);
    expect(fightSpec(g, me, false).look.attack).toBe('melee');
  });
});

describe('the conjured stones\' tooltips', () => {
  it('a Healthstone and a Spellstone say their use, a Firestone its proc on the main hand\'s blows', () => {
    const g = new Game({ seed: 1, content: CONTENT });
    const tip = (id: string) => tipHTML(g, { ...CONTENT.items[id] } as Item);
    expect(tip('item:5512')).toMatch(/Utiliser : /);
    expect(tip('item:5522')).toMatch(/Utiliser : /);
    expect(tip('item:1254')).toMatch(/Équipé : les coups de ton arme en main droite ont 1,8 % de chances/);
    expect(tip('item:5512')).not.toMatch(/porter/);
    expect(tip('item:5522')).not.toMatch(/Utiliser : Spellstone/);
  });
});
