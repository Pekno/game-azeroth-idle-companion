import { describe, expect, it } from 'vitest';
import { lineOf } from '../../src/content/index.ts';
import { Game } from '../../src/sim/game.ts';
import { conditionText, describe as describeSpell, effectSummary } from '../../src/ui/spell-text.ts';
import { auraPhrase, spellPhrases } from '../../src/ui/aura-text.ts';
import type { SpellEffectDef } from '../../src/content/types.ts';
import { totemPages, totemRows } from '../../src/ui/spellbook-model.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

/*
 * What a spell's auras say (ui/aura-text.ts, used by every spell tooltip and by the talent window): a stat aura says what it adds and to whom, an
 * immunity is a mechanic or a school and never « invulnérable » for a fear, a spell modifier says what the next spell does. And the totems tab's row for
 * the reserve totem (Mana Tide Totem), which is planted by the fight and so has no button.
 */

const spell = (cls: string, line: string, rank = 1) => CONTENT.spells[lineOf(CONTENT, cls, line).ranks[rank - 1].id];
const plain = { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] };
const says = (cls: string, line: string): string[] => describeSpell(spell(cls, line), plain);

describe('a spell’s aura lines', () => {
  it('a pushback resist is a chance, in both forms of its phrase (issue #604)', () => {
    const e: Extract<SpellEffectDef, { kind: 'aura' }> = { kind: 'aura', aura: 'pushbackResist', target: 'self', min: 70, max: 70, perLevel: 0 };
    expect(auraPhrase({ ...spell('Mage', 'Fireball'), durationMs: 0, effects: [e] }, e)).toEqual({
      inf: 'donner 70 % de chances que les dégâts subis ne retardent pas l’incantation',
      pres: 'Donne 70 % de chances que les dégâts subis ne retardent pas l’incantation',
    });
  });

  it('a damage bonus and an armor cut say so; a fear immunity is not an invulnerability', () => {
    const lines = says('Guerrier', 'Death Wish');
    expect(lines).toContain('Augmente de 20 % les dégâts physiques que tu infliges pendant 30 s.');
    expect(lines).toContain('Réduit la valeur d’armure de tes objets de 20 % pendant 30 s.');
    expect(lines).toContain('T’immunise contre la peur pendant 30 s.');
    expect(lines.join(' ')).not.toContain('invulnérable');
  });

  it('an immunity to every school is an invulnerability, said once for its two effects', () => {
    const lines = says('Mage', 'Ice Block');
    expect(lines.filter((l) => l.includes('invulnérable'))).toEqual(['Te rend invulnérable pendant 10 s.']);
  });

  it('a spell modifier says what the next spell does, or what every spell does for a while', () => {
    expect(says('Mage', 'Presence of Mind')).toContain('Ton prochain sort est lancé instantanément.');
    expect(says('Mage', 'Arcane Power')).toContain('Pendant 15 s, tes sorts infligent 30 % de dégâts en plus et coûtent 30 % de plus.');
  });

  it('the same buffs on the party and on a pet say their holder', () => {
    expect(says('Chasseur', 'Trueshot Aura')).toContain('Augmente la puissance d’attaque (en mêlée et à distance) du groupe de 50 pendant 30 min.');
    expect(says('Chasseur', 'Bestial Wrath')).toContain('Augmente de 50 % les dégâts que ton familier inflige pendant 18 s.');
  });

  it('the damage and the heals over time, and the blows, with the spell’s own numbers', () => {
    expect(says('Mage', 'Pyroblast')).toContain('Inflige 14 points de dégâts de Feu toutes les 3 s pendant 12 s.');
    expect(says('Guerrier', 'Mortal Strike')).toContain('Inflige les dégâts de l’arme + 85.');
  });

  it('an absorb says its points and the schools it covers, as the client does (issue #160)', () => {
    expect(says('Prêtre', 'Power Word: Shield')).toContain('Absorbe 44 points de dégâts. Dure 30 s.');
    expect(says('Mage', 'Fire Ward')).toContain('Absorbe 165 points de dégâts de Feu. Dure 30 s.');
    expect(says('Mage', 'Frost Ward')).toContain('Absorbe 165 points de dégâts de Givre. Dure 30 s.');
    expect(says('Mage', 'Mana Shield')).toContain('Absorbe 120 points de dégâts physiques, au prix de 2 points de mana par point de dégâts absorbé. Dure 60 s.');
    for (const s of Object.values(CONTENT.spells)) {
      if (!s.effects.some((e) => e.kind === 'aura' && e.aura === 'absorb')) continue;
      expect(describeSpell(s, plain).join(' '), s.name).not.toContain('dégâts subis');
    }
    // The Spellstone's use, under its conjuring: the magic schools.
    const stone = spell('Démoniste', 'Create Spellstone');
    const lines = describeSpell(stone, plain, { item: (id) => CONTENT.items[id], useSpell: (id) => CONTENT.spells[id] });
    expect(lines).toContain('Utilisable : absorbe 400 points de dégâts magiques. Dure 60 s.');
    expect(effectSummary(spell('Prêtre', 'Power Word: Shield'))).toBe('Absorbe 44 points de dégâts pendant 30 s');
  });

  it('the spellbook’s one-line summary says the aura with its value, not a bare « Amélioration »', () => {
    expect(effectSummary(spell('Guerrier', 'Death Wish'))).not.toMatch(/Amélioration|Affaiblissement/);
    expect(effectSummary(spell('Guerrier', 'Concussion Blow'))).toBe('Étourdit la cible pendant 5 s');
    expect(effectSummary(spell('Guerrier', 'Piercing Howl'))).toBe('Ralentit la cible de 50 % pendant 6 s');
  });

  it('the demons’ Sacrifice and Devour Magic say what they do, and when the demon plays them', () => {
    const sacrifice = CONTENT.spells[19438];
    expect(describeSpell(sacrifice, plain)).toEqual(['Absorbe 510 points de dégâts infligés à son maître. Dure 30 s.', 'Le démon meurt en se sacrifiant.']);
    expect(effectSummary(sacrifice)).toBe('Absorbe 510 points de dégâts infligés à son maître pendant 30 s · Le démon meurt');
    const devour = CONTENT.spells[19731];
    expect(describeSpell(devour, plain, { spell: (id) => CONTENT.spells[id] })).toEqual(['Dissipe un effet magique bénéfique de la cible ennemie.', 'Si un effet est dissipé : rend 319 points de vie.']);
    expect(effectSummary(devour)).toBe('Dissipe un effet magique bénéfique de la cible');
    expect(conditionText('sacrifice')).toMatch(/vie de son maître passe sous 80 % et qu’un ennemi le frappe/);
    expect(conditionText('devour')).toMatch(/effet magique bénéfique/);
  });

  it('every spell of every class says nothing broken: no undefined, no NaN, no « de étourdir »', () => {
    for (const s of Object.values(CONTENT.spells)) {
      if (!s.line) continue;
      for (const p of spellPhrases(s)) {
        expect(p.pres + p.inf, s.name).not.toMatch(/undefined|NaN|\[object/);
      }
    }
  });
});

describe('the totems tab’s reserve row', () => {
  const MANA_TIDE = Object.values(CONTENT.talents).find((t) => t.name === 'Mana Tide Totem')!;
  // (The talent alone is no legal build: the point is laid on the hero, which is all the tab reads.)
  const shaman = (talents: Record<number, number>) => {
    const g = new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Chaman' }), level: 50, role: 'heal' } });
    g.player.talents = talents;
    return g;
  };

  it('shows Mana Tide Totem under the water element for a shaman who holds the talent, with no button and no pick', () => {
    const g = shaman({ [MANA_TIDE.id]: 1 });
    const rows = totemRows(g);
    const reserve = rows.filter((r) => r.kind === 'reserve');
    expect(reserve.map((r) => [r.element, r.line, r.name])).toEqual([['water', 'Mana Tide Totem', 'Totem de Marée de mana']]);
    expect(reserve[0].rank).toBe('Posé tout seul sous 20 % de mana');
    expect(reserve[0].chosen).toBe(false);
    // It is no pick: not among the water lines the tab lets the player choose, and the page still ends on « Aucun ».
    expect(rows.filter((r) => r.element === 'water' && r.kind === 'line').map((r) => r.line)).not.toContain('Mana Tide Totem');
    const water = totemPages(g).find((p) => p[0].element === 'water')!;
    expect(water.at(-1)!.kind).toBe('none');
    expect(water.at(-2)!.kind).toBe('reserve');
  });

  it('shows nothing for a shaman who does not hold it, and the other elements have no such row', () => {
    const g = shaman({});
    expect(totemRows(g).some((r) => r.kind === 'reserve')).toBe(false);
    expect(totemRows(shaman({ [MANA_TIDE.id]: 1 })).filter((r) => r.kind === 'reserve' && r.element !== 'water')).toEqual([]);
  });

  it('Fear Ward protects against the next fear, an uncharged fear immunity against the fear', () => {
    const text = (id: number) => spellPhrases(CONTENT.spells[id]).map((p) => JSON.stringify(p)).join(' ');
    expect(text(6346)).toContain('la prochaine peur');
    expect(text(12328)).toContain('contre la peur');
    expect(text(12328)).not.toContain('prochaine');
  });
});

describe('the Drain Life condition text', () => {
  it('says alone (a demon aside) at once, and the threshold in a group', () => {
    expect(conditionText('drain')).toMatch(/seul \(ton démon mis à part\), dès qu’il est prêt ; en groupe, quand ta vie passe sous 50 %/);
  });
});

describe('the damage shock’s condition text', () => {
  it('says the interrupt first, then the damage', () => {
    expect(conditionText('interrupt', true)).toBe('En combat : sur un ennemi qui incante ; sinon dès qu’il est prêt, pour ses dégâts');
    expect(conditionText('interrupt')).not.toMatch(/pour ses dégâts/);
  });
});

describe('the pull line’s condition text', () => {
  it('says the pull, on a foe no blow has reached', () => {
    expect(conditionText('always', false, true)).toBe('En combat : pour engager, sur un ennemi qu’aucun coup n’a encore touché');
    expect(conditionText('always')).toBe('En combat : dès qu’il est prêt, dans l’ordre de la barre');
  });
});
