import { describe, expect, it } from 'vitest';
import { lineOf } from '../../src/content/index.ts';
import type { TalentDef } from '../../src/content/types.ts';
import { FALLBACK_TEXT, noMechanicLine, NO_MECHANIC_TEXT, SCRIPT_TEXT, scriptsWithoutText, talentText } from '../../src/ui/talent-text.ts';
import { NO_MECHANICS } from '../../src/content/types.ts';
import { PENDING_TALENTS, TALENT_WHAT } from '../../src/ui/talent-text/none.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The talent window's French text (ui/talent-text.ts) on the real world: every talent of the nine classes says something true at every rank, in the
 * window's voice (« tu »), and the sentences read as the game says them (the engine's own test picks the spells a modifier names, each spell's own
 * effects say what a proc or an active talent does). Nothing the generator once left behind (« les effets de », « Amélioration », « Rend invulnérable »,
 * a name in English where the game has its own) comes back, and ~35 sentences are pinned across the nine classes, one for each kind of effect.
 */

const named = (name: string, cls?: string): TalentDef => {
  const hit = Object.values(CONTENT.talents).filter((t) => t.name === name && (!cls || CONTENT.talentTabs.find((x) => x.id === t.tab)?.cls === cls));
  if (hit.length !== 1) throw new Error(`${hit.length} talents named ${name}`);
  return hit[0];
};
const text = (name: string, rank: number, cls?: string): string => talentText(CONTENT, named(name, cls), rank).join(' | ');

/** Every text a talent of the world says, with where it is said: its ranks' sentences and its grey line. */
function everyText(): Array<{ where: string; line: string }> {
  const out: Array<{ where: string; line: string }> = [];
  for (const t of Object.values(CONTENT.talents)) {
    for (let r = 1; r <= t.ranks.length; r++) for (const line of talentText(CONTENT, t, r)) out.push({ where: `${t.name} rank ${r}`, line });
    const none = noMechanicLine(t);
    if (none) out.push({ where: `${t.name} (grey line)`, line: none });
  }
  return out;
}

describe('every talent of the world', () => {
  const all = Object.values(CONTENT.talents);

  it('says something at every rank, without throwing, and never an undefined, a raw number or the placeholder', () => {
    expect(all.length).toBeGreaterThanOrEqual(400);
    for (const t of all) {
      for (let r = 1; r <= t.ranks.length; r++) {
        const lines = talentText(CONTENT, t, r);
        expect(lines.length, `${t.name} rank ${r}`).toBeGreaterThan(0);
        for (const l of lines) {
          expect(l.trim().length, `${t.name} rank ${r}`).toBeGreaterThan(0);
          expect(l, `${t.name} rank ${r}`).not.toMatch(/undefined|NaN|\[object|Infinity/);
          expect(l, `${t.name} rank ${r}`).not.toBe(FALLBACK_TEXT);
        }
      }
    }
  });

  it('has a sentence for every reason a talent is not played, and a grey line for the talents that are not', () => {
    for (const n of NO_MECHANICS) expect(NO_MECHANIC_TEXT[n].length, n).toBeGreaterThan(5);
    for (const t of all) {
      const line = noMechanicLine(t);
      expect(line === null, t.name).toBe(!t.none?.length);
      if (line) expect(line.startsWith('Sans effet dans ce jeu : ') || line === 'Pas encore dans le jeu.', t.name).toBe(true);
    }
  });

  it('reads the next rank differently where the values grow', () => {
    const t = named('Cruelty', 'Guerrier');
    expect(talentText(CONTENT, t, 1)).not.toEqual(talentText(CONTENT, t, 5));
  });

  it('has a sentence for every script id', () => {
    expect(scriptsWithoutText(CONTENT)).toEqual([]);
    for (const id of Object.keys(SCRIPT_TEXT)) expect(SCRIPT_TEXT[id](1, 1).length, id).toBeGreaterThan(3);
  });

  it('tells a talent with no effect what it does in Classic: none reads « Effet de talent. » any more', () => {
    const bare = all.filter((t) => !t.fx.length && !t.line);
    expect(bare.length).toBeLessThanOrEqual(70);
    for (const t of bare) {
      expect(TALENT_WHAT[t.name], t.name).toBeTruthy();
      expect(talentText(CONTENT, t, 1), t.name).toEqual([TALENT_WHAT[t.name]]);
      expect(noMechanicLine(t), t.name).not.toBeNull();
    }
    // (And no sentence of the table is for a talent that has an effect or is not in the world.)
    for (const name of Object.keys(TALENT_WHAT)) expect(all.some((t) => t.name === name && !t.fx.length && !t.line), name).toBe(true);
  });

  it('speaks to the player as « tu »: no « vous », « votre » or « vos » in any talent text', () => {
    for (const { where, line } of everyText()) expect(line, where).not.toMatch(/\b(vous|votre|vos|Vous|Votre|Vos)\b/);
  });

  it('leaves none of what the generator once wrote: a stand-in aura label, a bad elision, the dump’s name of a proc’s spell, English where the game has French', () => {
    for (const { where, line } of everyText()) {
      expect(line, where).not.toMatch(/Amélioration|Affaiblissement|Renforce tes prochains sorts|Rend invulnérable \d|Enseigne [^:]+\.$/);
      expect(line, where).not.toMatch(/ de (étourdir|augmenter|immobiliser|infliger|immuniser|absorber|accorder)/);
      expect(line, where).not.toMatch(/ sec\b|  | ,/);
      // A proc names what it does, not the dump's name of the spell it casts.
      expect(line, where).not.toMatch(/déclenche[rz]? (Deep Wound|Mace Stun|Sword Spec|Unbridled|Clearcasting|Fire Vulnerability|Shadow Vulnerability|Frenzy Effect|Blood Craze)/);
      expect(line, where).not.toMatch(/Instant Poison|Deadly Poison|Judgement of|Fire Nova\b|Shield Charge|Shadow Burst|Devour Magic/);
    }
    // « les effets de » stays where the spells matched have no number to name (a stun, a slow): the talents with a number say damage, heals, rage…
    const effects = everyText().filter(({ line }) => /(Augmente|augmente|Réduit|réduit) les effets /.test(line)).map((x) => x.where.replace(/ rank \d+$/, ''));
    // (Six since Sacrifice, an absorb, joined Improved Voidwalker's spells, 2026-11-16: « Tourment, Sacrifice et Souffrance » have no one number to name.)
    expect(new Set(effects).size).toBeLessThanOrEqual(6);
  });

  it('writes the numbers the French way: a comma for the decimals, a space before the percent', () => {
    for (const { where, line } of everyText()) {
      expect(line, where).not.toMatch(/\d\.\d/);
      expect(line, where).not.toMatch(/\d%/);
    }
  });

  it('says the pending talents are not in the game yet (none are left: Moonkin Form is a line of the druid)', () => {
    expect([...PENDING_TALENTS].sort()).toEqual([]);
    for (const name of PENDING_TALENTS) {
      const t = named(name);
      expect(noMechanicLine(t)).toBe('Pas encore dans le jeu.');
      expect(talentText(CONTENT, t, 1)).toEqual([TALENT_WHAT[name]]);
    }
  });
});

describe('the sentences: stats', () => {
  it('a passive stat: Cruelty, the crit chance with the melee weapons', () => {
    expect(text('Cruelty', 3, 'Guerrier')).toBe('Augmente tes chances de coup critique de 3 % en mêlée.');
  });

  it('a stat scoped to a weapon, a form and a school', () => {
    expect(text('Wand Specialization', 2, 'Mage')).toBe('Augmente de 25 % les dégâts de ta baguette.');
    expect(text('Axe Specialization', 1, 'Guerrier')).toBe('Augmente tes chances de coup critique de 1 % avec une hache.');
    expect(text('Two-Handed Weapon Specialization', 5, 'Guerrier')).toBe('Augmente les dégâts physiques que tu infliges de 5 % avec une arme à deux mains.');
    expect(text('Defiance', 2, 'Guerrier')).toContain('en posture défensive');
    expect(text('Holy Power', 3, 'Paladin')).toBe('Augmente tes chances de coup critique avec les sorts du Sacré de 3 %.');
    expect(text('Precision', 3, 'Paladin')).toBe('Augmente tes chances de toucher de 3 % en mêlée.');
    expect(text('Elemental Warding', 3, 'Chaman')).toBe('Réduit les dégâts de Feu, de Nature et de Givre que tu subis de 10 %.');
  });

  it('a skill names its weapon once: Mace Specialization of the rogue', () => {
    expect(text('Mace Specialization', 5, 'Voleur')).toBe('Tes coups en mêlée avec une masse ont 6 % de chances d’étourdir la cible pendant 3 s. | Augmente ta compétence avec les masses de 5.');
  });

  it('the hunter’s pet says « Ton familier : … » with its own pronouns', () => {
    expect(text('Unleashed Fury', 5)).toBe('Ton familier : augmente tous les dégâts qu’il inflige de 20 %.');
    expect(text('Thick Hide', 3, 'Chasseur')).toBe('Ton familier : augmente la valeur d’armure de ses objets de 30 %.');
    expect(text('Frenzy', 1)).toBe('Ton familier : ses coups critiques en mêlée ont 20 % de chances d’augmenter sa vitesse d’attaque de 30 % pendant 8 s.');
    expect(text('Frenzy', 5)).toBe('Ton familier : chacun de ses coups critiques en mêlée augmente sa vitesse d’attaque de 30 % pendant 8 s.');
  });

  it('the mana that goes on while casting, and the resistance a spell ignores', () => {
    expect(text('Meditation', 3)).toBe('Permet à 15 % de ta régénération de mana de se poursuivre pendant l’incantation.');
    expect(text('Arcane Subtlety', 2)).toBe('Réduit la menace que tu génères avec les dégâts des Arcanes de 40 %. | Tes sorts magiques ignorent 10 points de résistance de la cible.');
  });
});

describe('the sentences: modifiers say what they change', () => {
  it('cost, cast time, cooldown, in the caster’s own power and in seconds', () => {
    expect(text('Improved Heroic Strike', 2)).toBe('Réduit le coût en rage de Frappe héroïque de 2.');
    expect(text('Improved Fireball', 3)).toBe('Réduit le temps d’incantation de Boule de feu de 0,3 s.');
    expect(text('Improved Fire Blast', 2)).toBe('Réduit le temps de recharge de Trait de feu de 1 s.');
    expect(text('Dirty Deeds', 2)).toBe('Réduit le coût en énergie de Garrot et Coup bas de 20.');
    expect(text('Improved Shield Wall', 2)).toBe('Augmente la durée de Mur protecteur de 5 s.');
  });

  it('« all effects » says what the spells give: the rage, the damage, the heals, the absorb, the bonuses', () => {
    expect(text('Improved Charge', 2)).toBe('Augmente la rage rendue par Charge de 6.');
    expect(text('Improved Rend', 3)).toBe('Augmente les dégâts périodiques de Pourfendre de 35 %.');
    expect(text('Improved Cleave', 3)).toBe('Augmente les dégâts d’Enchaînement de 120 %.');
    expect(text('Improved Renew', 3, 'Prêtre')).toBe('Augmente les soins périodiques de Rénovation de 15 %.');
    expect(text('Improved Power Word: Shield', 3)).toBe('Augmente l’absorption de Mot de pouvoir : Bouclier de 15 %.');
    expect(text('Improved Battle Shout', 5)).toBe('Augmente les bonus de Cri de guerre de 25 %.');
    expect(text('Improved Expose Armor', 2)).toBe('Augmente les malus d’Exposer l’armure de 50 %.');
    expect(text('Improved Vampiric Embrace', 2)).toBe('Augmente la part des dégâts convertie en soins par Étreinte vampirique de 10 %.');
    expect(text('Improved Kidney Shot', 3)).toBe('Augmente les dégâts subis par la cible sous l’effet d’Aiguillon perfide de 9 %.');
    expect(text('Improved Aspect of the Monkey', 5)).toBe('Augmente les bonus d’Aspect du singe de 5 %.');
    expect(text('Improved Hunter\'s Mark', 5)).toBe('Augmente le bonus de puissance d’attaque à distance de Marque du chasseur de 15 %.');
    expect(text('Improved Thorns', 3)).toBe('Augmente les dégâts renvoyés par Épines de 75 %.');
  });

  it('a modifier over a whole school names the school, one over many lines lists four and counts the rest, the totems say « tes totems »', () => {
    expect(text('Fire Power', 5)).toContain('Augmente les dégâts des sorts de Feu de 10 %.');
    expect(text('Seal Fate', 1)).toContain('et 3 autres sorts');
    expect(text('Totemic Focus', 5)).toBe('Réduit le coût en mana de tes totems de 25 %.');
    expect(text('Call of Flame', 3)).toBe('Augmente les dégâts de tes totems de Feu de 15 %.');
    // (Vile Poisons also reads Deadly Poison's damage over time now: a second sentence.)
    expect(text('Vile Poisons', 5)).toBe('Augmente les dégâts de tes poisons de 20 %. | Augmente les dégâts périodiques de tes poisons de 20 %.');
  });

  it('a pet’s spells are named by the pet’s own names', () => {
    expect(text('Improved Imp', 3)).toBe('Ton familier : augmente les effets de Bouclier de feu, Trait de feu et Pacte de sang de 30 %.');
    expect(text('Improved Lash of Pain', 2)).toBe('Ton familier : réduit le temps de recharge de Fouet de douleur de 6 s.');
  });

  it('a talent with both a real effect and a part the game does not play says both', () => {
    expect(text('Booming Voice', 5)).toBe('Augmente la durée de Cri de guerre et Cri démoralisant de 50 %.');
    expect(noMechanicLine(named('Booming Voice'))).toBe('Sans effet dans ce jeu : les zones d’effet n’ont pas de rayon.');
    expect(text('Permafrost', 3)).toContain('Augmente la durée d’Éclair de givre et Cône de froid de 3 s.');
    expect(noMechanicLine(named('Permafrost'))).toBe('Sans effet dans ce jeu : il n’y a pas de vitesse de déplacement en combat.');
  });
});

describe('the sentences: procs say their trigger, their chance, and what the spell they cast does', () => {
  it('a chance of an effect on a target: stun, silence, root, slow, with its duration and its value', () => {
    expect(text('Sword Specialization', 2, 'Guerrier')).toBe('Tes coups en mêlée avec une épée ont 2 % de chances de te donner 1 attaque supplémentaire.');
    expect(text('Mace Specialization', 1, 'Guerrier')).toBe('Tes coups en mêlée avec une masse ont une chance d’étourdir la cible pendant 3 s, en moyenne 0,33 fois par minute (au plus une fois toutes les 3 s).');
    expect(text('Improved Counterspell', 1)).toBe('Quand tu interromps un lancement avec Contresort, tu as 50 % de chances de réduire au silence la cible pendant 4 s.');
    expect(text('Frostbite', 3)).toBe('Quand Éclair de givre ou Cône de froid touche, tu as 15 % de chances d’immobiliser la cible pendant 5 s.');
    expect(text('Improved Blizzard', 1)).toBe('À chaque pulsation de Blizzard, cela ralentit la cible de 30 % pendant 1,5 s.');
  });

  it('a debuff on the target says its school, its value and how often it piles up', () => {
    expect(text('Improved Scorch', 1)).toContain('Quand Brûlure touche, tu as 33 % de chances d’augmenter de 3 % les dégâts de Feu que la cible subit, jusqu’à 5 fois pendant 30 s.');
    expect(text('Shadow Weaving', 5)).toContain('cela augmente de 3 % les dégâts d’Ombre que la cible subit, jusqu’à 5 fois pendant 15 s.');
    expect(text('Vindication', 3)).toBe('Tes coups en mêlée ont une chance de réduire la Force et l’Agilité de la cible de 15 % pendant 10 s, en moyenne 3 fois par minute.');
  });

  it('a buff on the hero says what grows, by how much and for how long', () => {
    expect(text('Enrage', 5)).toBe('Quand tu subis un coup critique, cela augmente de 25 % les dégâts physiques que tu infliges, pour 12 coups au plus pendant 12 s.');
    expect(text('Flurry', 5, 'Guerrier')).toBe('Chacun de tes coups critiques en mêlée augmente ta vitesse d’attaque de 30 %, pour 3 attaques au plus pendant 15 s.');
    expect(text('Redoubt', 5)).toBe('Quand tu subis un coup critique en maniant un bouclier, cela augmente tes chances de bloquer de 30 % pendant 10 s.');
    expect(text('Spirit Tap', 1)).toBe('Quand tu tues un ennemi, tu as 20 % de chances d’augmenter ton Esprit de 100 % et de conserver 50 % de ta régénération de mana en incantant pendant 15 s.');
  });

  it('a spell modifier the proc grants says what the next spell does', () => {
    expect(text('Arcane Concentration', 5)).toBe('Tes sorts ont 10 % de chances de faire que ton prochain sort ne coûte rien, dans les 15 s.');
    expect(text('Nightfall', 2)).toBe('À chaque pulsation de Corruption et Drain de vie, tu as 4 % de chances de faire que ton prochain sort soit lancé instantanément, dans les 10 s.');
    expect(text('Remorseless Attacks', 2)).toBe('Quand tu tues un ennemi, pendant 20 s, ton prochain sort a 40 % de chances de coup critique en plus.');
    expect(text('Nature\'s Grace', 1)).toContain('Après chacun de tes sorts critiques, pendant 15 s, ton prochain sort est lancé 0,5 s plus vite.');
  });

  it('what a proc gives: rage, combo points, health over time, armor to a healed ally', () => {
    expect(text('Improved Enrage', 2)).toBe('Quand tu lances Enrager, cela te rend 10 rage.');
    expect(text('Seal Fate', 5)).toContain('cela t’accorde 1 point de combo.');
    expect(text('Blood Craze', 3)).toBe('Quand tu subis un coup critique, cela te soigne de 1 % de ta vie maximale toutes les 2 s pendant 6 s.');
    expect(text('Ancestral Healing', 3)).toContain('cela augmente l’armure de la cible de 25 % pendant 15 s.');
    expect(text('Healing Way', 3)).toBe('Quand tu lances Vague de soins, cela augmente de 6 % les soins de Vague de soins reçus par la cible, jusqu’à 3 fois pendant 15 s.');
  });

  it('a talent with a script says the script’s sentence and no raw proc line', () => {
    expect(text('Deep Wounds', 3)).toBe('Tes coups critiques causent un saignement qui inflige 60 % des dégâts moyens de ton arme en 12 s.');
  });
});

describe('the sentences: active talents', () => {
  it('teach their spell with its cost, cast time and cooldown, then what it does', () => {
    const lines = talentText(CONTENT, named('Mortal Strike', 'Guerrier'), 1);
    expect(lines[0]).toBe('Enseigne Frappe mortelle :');
    expect(lines[1]).toBe('30 rage · Instantané · Recharge : 6 s');
    expect(lines).toContain('Réduit de 50 % les soins que la cible reçoit pendant 10 s.');
    expect(text('Pyroblast', 1)).toContain('125 mana · 6 s');
  });

  it('Death Wish is a damage bonus and an armor cut, and the fear immunity it holds, not an invulnerability', () => {
    const lines = talentText(CONTENT, named('Death Wish'), 1);
    expect(lines).toContain('T’immunise contre la peur pendant 30 s.');
    expect(lines).toContain('Augmente de 20 % les dégâts physiques que tu infliges pendant 30 s.');
    expect(lines).toContain('Réduit la valeur d’armure de tes objets de 20 % pendant 30 s.');
    expect(lines.join(' ')).not.toMatch(/invulnérable|Amélioration/);
  });

  it('buffs say what they buff: avoidance, damage, heals, attack power, the groups’ and the pets’', () => {
    expect(text('Deterrence', 1)).toContain('Augmente tes chances de parer et d’esquiver de 25 % pendant 10 s.');
    expect(text('Holy Shield', 1)).toContain('Augmente tes chances de bloquer de 30 % pendant 10 s.');
    expect(text('Power Infusion', 1)).toContain('Augmente de 20 % les soins que la cible prodigue et les dégâts magiques que la cible inflige pendant 15 s.');
    expect(text('Trueshot Aura', 1)).toContain('Augmente la puissance d’attaque (en mêlée et à distance) du groupe de 50 pendant 30 min.');
    expect(text('Sanctity Aura', 1)).toContain('Augmente de 10 % les dégâts du Sacré que le groupe inflige.');
    expect(text('Adrenaline Rush', 1)).toContain('Augmente ta régénération d’énergie de 100 % pendant 15 s.');
    expect(text('Bestial Wrath', 1)).toContain('Augmente de 50 % les dégâts que ton familier inflige pendant 18 s.');
    expect(text('Blessing of Kings', 1)).toContain('Augmente toutes les caractéristiques de la cible de 10 % pendant 5 min.');
  });

  it('a spell modifier says its next spell: Presence of Mind, Inner Focus, Elemental Mastery, Arcane Power', () => {
    expect(text('Presence of Mind', 1)).toContain('Ton prochain sort est lancé instantanément.');
    expect(text('Inner Focus', 1)).toContain('Ton prochain sort ne coûte rien et a 25 % de chances de coup critique en plus.');
    expect(text('Elemental Mastery', 1)).toContain('Ton prochain sort inflige un coup critique à coup sûr et ne coûte rien.');
    expect(text('Arcane Power', 1)).toContain('Pendant 15 s, tes sorts infligent 30 % de dégâts en plus et coûtent 30 % de plus.');
  });

  it('crowd control and debuffs name their target and their value: stun, silence, slow, armor, a damage taken', () => {
    expect(text('Concussion Blow', 1)).toContain('Étourdit la cible pendant 5 s.');
    expect(text('Silence', 1, 'Prêtre')).toContain('Réduit au silence la cible pendant 5 s.');
    expect(text('Piercing Howl', 1)).toContain('Ralentit la cible de 50 % pendant 6 s.');
    expect(text('Faerie Fire (Feral)', 1)).toContain('Réduit l’armure de la cible de 175 pendant 40 s.');
    expect(text('Stormstrike', 1)).toContain('Augmente de 20 % les dégâts de Nature que la cible subit, pour 2 coups au plus pendant 12 s.');
    expect(text('Feral Charge', 1)).toContain('Interrompt l’incantation. | Immobilise la cible pendant 4 s.');
  });

  it('a spell that casts spells says what they do: Holy Shock on a foe and on an ally, Mana Tide’s totem', () => {
    expect(text('Holy Shock', 1)).toContain('Sur un ennemi : inflige 204 à 220 points de dégâts du Sacré. | Sur un allié : rend 204 à 220 points de vie.');
    expect(text('Mana Tide Totem', 1)).toContain('Invoque un totem pendant 12 s. | Le totem : rend 170 mana toutes les 3 s.');
  });

  it('a blow says its damage, a weapon blow its share of the weapon', () => {
    expect(text('Mortal Strike', 1)).toContain('Inflige les dégâts de l’arme + 85.');
    expect(text('Bloodthirst', 1)).toContain('Inflige des dégâts égaux à 45 % de ta puissance d’attaque.');
    expect(text('Scatter Shot', 1)).toContain('Inflige 50 % des dégâts de l’arme.');
  });
});

describe('the sentences of the pushback resist (issue #604: a chance to ignore the hit, not a shorter delay)', () => {
  const made = (fx: TalentDef['fx']): string[] => talentText(CONTENT, { id: 9300, tab: 9004, tier: 0, col: 3, name: 'Test Focus', icon: 'ability_rogue_ambush', ranks: [99_300], fx }, 1);

  it('a talent’s stat', () => {
    expect(made([{ k: 'stat', aura: 'pushbackResist', v: [70] }])).toEqual(['Te donne 70 % de chances que les dégâts subis ne retardent pas ton incantation.']);
  });

  it('a talent’s modifier names its spells', () => {
    const fireball = CONTENT.spells[lineOf(CONTENT, 'Mage', 'Fireball').ranks[0].id];
    const [line] = made([{ k: 'mod', op: 'pushbackResist', fam: fireball.family!, mask: fireball.familyFlags!, v: [35] }]);
    expect(line).toMatch(/^Te donne 35 % de chances que les dégâts subis ne retardent pas l’incantation d.+\.$/);
    expect(line).toContain('Boule de feu');
  });
});

describe('the sentences: what the game does not play', () => {
  it('a talent with no effect says what it does, then why the game has no mechanic for it', () => {
    expect(text('Improved Sap', 3)).toBe('Ton Assommer a une chance de ne pas te sortir du camouflage.');
    expect(noMechanicLine(named('Improved Sap'))).toBe('Sans effet dans ce jeu : le sort qu’il modifie n’est pas dans le jeu.');
    // (Improved Arcane Missiles has its effect since the world's re-import after #579: its sentence is its modifier's.)
    expect(text('Improved Arcane Missiles', 5)).toBe('Te donne 100 % de chances que les dégâts subis ne retardent pas l’incantation de Projectiles des arcanes.');
    expect(noMechanicLine(named('Improved Arcane Missiles'))).toBeNull();
    expect(noMechanicLine(named('Pathfinding'))).toBe('Sans effet dans ce jeu : il n’y a pas de vitesse de déplacement en combat.');
  });

  it('Moonkin Form is a line of the game now: no grey line, its own spell says what it does', () => {
    expect(noMechanicLine(named('Moonkin Form'))).toBeNull();
    expect(text('Moonkin Form', 1)).toContain('Forme de sélénien');
  });

  it('Tactical Mastery and Spirit of Redemption play a script now: no grey line, their own sentences', () => {
    expect(noMechanicLine(named('Tactical Mastery'))).toBeNull();
    expect(noMechanicLine(named('Spirit of Redemption'))).toBeNull();
    expect(text('Tactical Mastery', 5)).toContain('Tu conserves jusqu’à 25 points de rage');
    expect(text('Spirit of Redemption', 1)).toContain('tu deviens un esprit pendant 15 s');
  });

  it('the reasons of the talents coded « other » are their own', () => {
    expect(noMechanicLine(named('Lightwell'))).toContain('le combat n’a pas d’objet');
  });
});
