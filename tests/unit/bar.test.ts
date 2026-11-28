import { describe, expect, it } from 'vitest';
import { barSlots, fightSpells, rotationOf, ROTATION_SLOTS } from '../../src/sim/bar.ts';
import { castText, costText, effectSummary, seconds, spellLines } from '../../src/ui/spell-text.ts';
import { classRoles } from '../../src/sim/hero.ts';
import { CONTENT } from './helpers/content.ts';

describe('the action bar’s slots', () => {
  it('every class and role has a rotation of lines of its own spells, 10 slots at most', () => {
    for (const cls of Object.keys(CONTENT.classes)) {
      for (const role of classRoles(CONTENT, cls)) {
        const slots = barSlots(CONTENT, cls, role, 60);
        expect(slots.length, `${cls} ${role}`).toBe(rotationOf(CONTENT, cls, role).length);
        expect(slots.length, `${cls} ${role}`).toBeLessThanOrEqual(ROTATION_SLOTS);
        for (const s of slots) {
          expect(s.spell.icon, `${cls} ${s.line.line}`).toBeTruthy();
          expect(s.line.fr, `${cls} ${s.line.line}`).toBeTruthy();
        }
      }
    }
  });

  it('plays the highest rank the level has learned, and greys a line not learned yet with its first rank', () => {
    const lv1 = barSlots(CONTENT, 'Mage', 'dps', 1);
    const lv60 = barSlots(CONTENT, 'Mage', 'dps', 60);
    expect(lv1.some((s) => s.learned)).toBe(true);
    expect(lv1.some((s) => !s.learned)).toBe(true);
    for (const s of lv1.filter((x) => !x.learned)) {
      expect(s.spell.id).toBe(s.line.ranks[0].id);
      expect(s.learnLevel).toBe(s.line.ranks[0].level);
      expect(s.learnLevel).toBeGreaterThan(1);
    }
    for (const s of lv60) expect(s.learned).toBe(true);
    // A line gets better with the levels: never a lower rank later.
    lv1.forEach((s, i) => expect(lv60[i].spell.rank).toBeGreaterThanOrEqual(s.spell.rank));
    expect(lv60.some((s, i) => s.spell.rank > lv1[i].spell.rank)).toBe(true);
    for (const s of lv60) expect(s.spell.id).toBe(s.line.ranks[s.line.ranks.length - 1].id);
  });

  it('reads the choreography off the spells: heals, strikes, and the school of the bolt', () => {
    const mage = fightSpells(CONTENT, 'Mage', 'dps', 60);
    const schools = new Set(mage.map((s) => s?.school).filter(Boolean));
    expect(schools.has('fire') && schools.has('frost')).toBe(true);
    const priest = fightSpells(CONTENT, 'Prêtre', 'heal', 60);
    expect(priest.some((s) => s?.heal)).toBe(true);
    expect(priest.some((s) => s?.hit)).toBe(true);
    for (const s of priest) if (s?.heal) expect(s.hit).toBe(false);
    // A warrior's blows are the weapon's: no school of their own.
    expect(fightSpells(CONTENT, 'Guerrier', 'dps', 60).filter((s) => s?.hit).every((s) => s!.school === null)).toBe(true);
    // Nothing is pressed before it is learned.
    expect(fightSpells(CONTENT, 'Mage', 'dps', 1).some((s) => s === null)).toBe(true);
  });
});

describe('spells in French', () => {
  const slot = (cls: string, role: 'tank' | 'heal' | 'dps', line: string) => barSlots(CONTENT, cls, role, 60).find((s) => s.line.line === line)!;

  it('writes seconds the French way', () => {
    expect([1500, 3000, 12_000, 300_000].map(seconds)).toEqual(['1,5 s', '3 s', '12 s', '5 min']);
  });

  it('says the cost, the cast time and the cooldown', () => {
    const fb = slot('Mage', 'dps', 'Frostbolt');
    expect(castText(fb.spell)).toMatch(/^\d(,\d)? s$/);
    expect(costText(fb.spell)).toMatch(/ mana$/);
    const hs = slot('Guerrier', 'dps', 'Heroic Strike');
    expect(costText(hs.spell)).toBe('15 rage');
    expect(castText(hs.spell)).toBe('Instantané');
    const lines = spellLines(hs.line, hs.spell, { level: 60 });
    expect(lines[0]).toBe('Frappe héroïque');
    expect(lines[1]).toBe('Rang 8');
    expect(lines.join('\n')).toMatch(/Arme \+ \d+/);
    expect(spellLines(slot('Voleur', 'dps', 'Evasion').line, slot('Voleur', 'dps', 'Evasion').spell).join('\n')).toMatch(/Recharge : /);
  });

  it('tells a spell not learned yet by its level, and sums up damage, heals and effects over time', () => {
    const unlearned = barSlots(CONTENT, 'Mage', 'dps', 1).find((s) => !s.learned)!;
    expect(spellLines(unlearned.line, unlearned.spell, { learned: false, learnLevel: unlearned.learnLevel })[1]).toBe(`Niveau ${unlearned.learnLevel}`);
    expect(effectSummary(slot('Mage', 'dps', 'Frostbolt').spell, 60)).toMatch(/^Dégâts : \d+-\d+ \(Givre\)/);
    expect(effectSummary(slot('Prêtre', 'heal', 'Flash Heal').spell, 60)).toMatch(/^Soins : \d+-\d+/);
    expect(effectSummary(slot('Prêtre', 'heal', 'Renew').spell, 60)).toMatch(/^Soins sur la durée : \d+(-\d+)? toutes les 3 s pendant 15 s/);
    // Every spell of every default rotation says something and nothing leaks a missing value.
    for (const cls of Object.keys(CONTENT.classes)) {
      for (const role of classRoles(CONTENT, cls)) {
        for (const s of barSlots(CONTENT, cls, role, 60)) {
          const text = spellLines(s.line, s.spell, { level: 60 }).join('\n');
          expect(text, `${cls} ${s.line.line}`).not.toMatch(/undefined|NaN|null/);
        }
      }
    }
  });
});
