import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, trainedSave } from './helpers/content.ts';
import { fell } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fightSpec, formOf } from '../../src/render/actor.ts';
import { sceneDisplays } from '../../src/render/sheet.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { creatureOf, ofOwner, petName, petOf, petsOf } from '../../src/sim/pet.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { newMember } from '../../src/sim/members.ts';
import type { Mate } from '../../src/sim/types.ts';

/*
 * The pets' names (« Familier de X », Classic's « X's pet ») and the partner hunters' pets: the same rules as the hero's.
 */

const MIN = 60_000;
const P = CONFIG.pet;

/** The content where no creature flees at 15 % life (EventAI action 25): a test that fells a pet and waits for the foe's blow needs the foe to stay in the fight. */
const NO_FLEE = (() => {
  const c = cloneContent();
  for (const d of Object.values(c.creatures)) delete d.flee;
  return c;
})();

/** A dwarf hunter hero at their first fight, in a doll of blues (the engine's fights are the monsters' own). */
function fighter(level = 12, seed = 31, content = CONTENT): Game {
  const g = new Game({ content, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Chasseur' }), level, equipment: dollOf(CONTENT, 'Chasseur', level, 'blue') } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  return g;
}

function runUntil(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

const said = (g: Game): string[] =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('')] : []));

/** A stranger of the zone group, as the road brings one. */
const partner = (g: Game, name: string, over: Partial<Mate> = {}): Mate => {
  const m: Mate = { ...newMember(g, g.rng.zone, 'dps', true), name, cls: 'Chasseur', race: 'nain', gender: 'f', temp: true, questsLeft: 9, traits: [], ...over };
  g.group.push(m);
  return m;
};

describe('the pets’ names', () => {
  it('reads « Familier de X », with the elision before a vowel', () => {
    expect(petName('Testeur')).toBe('Familier de Testeur');
    expect(petName('Aline')).toBe('Familier d’Aline');
    expect(petName('Éloïse')).toBe('Familier d’Éloïse');
    expect(petName('yvon')).toBe('Familier d’yvon');
    expect(petName('Hugo')).toBe('Familier de Hugo');
    expect(ofOwner('Ulrich')).toBe('d’Ulrich');
    expect(ofOwner('Bob')).toBe('de Bob');
  });

  it('is the player’s name for the hero’s pet, not « Toi »', () => {
    const g = fighter();
    expect(g.group[0].name).toBe('Toi');
    expect(petOf(g)!.name).toBe('Familier de Testeur');
    expect(petOf(g)!.owner).toBe('Toi');
  });
});

describe('a partner hunter’s pet', () => {
  it('is made at the level, after the hero’s, and leaves with its owner', () => {
    const g = fighter();
    const ann = partner(g, 'Aline');
    const pets = petsOf(g);
    expect(pets.map((p) => p.name)).toEqual(['Familier de Testeur', 'Familier d’Aline']);
    expect(pets[1]).toMatchObject({ owner: 'Aline', pet: true, race: 'nain' });
    expect(g.group).not.toContain(pets[1]);
    expect(petsOf(g)[1]).toBe(pets[1]);
    // Under the taming level (a stranger's own level): none.
    ann.level = P.level - 1;
    expect(petsOf(g)).toHaveLength(1);
    ann.level = undefined;
    expect(petsOf(g)).toHaveLength(2);
    g.group.splice(g.group.indexOf(ann), 1);
    expect(petsOf(g).map((p) => p.name)).toEqual(['Familier de Testeur']);
    expect(g.pets.size).toBe(1);
    // Another class has none.
    partner(g, 'Brice', { cls: 'Guerrier' });
    expect(petsOf(g)).toHaveLength(1);
  });

  it('is a unit of the fight like the hero’s, behind a partner tank; each fall has its line', () => {
    // The tank in front: the monsters' threat on him (a tank role's), before the pets and the hunters. A seed plays until the
    // tank holds the pull and both pets have fallen, the fight still on (it can end, or hold on someone else, before: another seed).
    const play = (seed: number) => {
      const g = fighter(12, seed, NO_FLEE);
      g.group.push({ ...newMember(g, g.rng.zone, 'tank', true), name: 'Gard', temp: true, questsLeft: 9, traits: [] });
      partner(g, 'Aline');
      runUntil(g, () => g.zone.phase === 'fight');
      const f = g.zone.fight!;
      const on = (done: () => boolean): boolean => {
        runUntil(g, () => done() || g.zone.fight !== f || f.combat.over !== null);
        return done() && g.zone.fight === f && f.combat.over === null;
      };
      const [mine, hers] = petsOf(g);
      if (!on(() => f.target?.name === 'Gard')) return null;
      g.takeEvents();
      fell(g, mine);
      if (!on(() => mine.hp === 0)) return null;
      fell(g, hers);
      if (!on(() => hers.hp === 0)) return null;
      return { g, f, mine, hers, lines: said(g) };
    };
    let run: ReturnType<typeof play> = null;
    for (let seed = 35; seed < 400 && !run; seed++) run = play(seed);
    expect(run).not.toBeNull();
    const { f, mine, hers, lines } = run!;
    expect(f.units.get('pet:Toi')).toBe(mine);
    expect(f.units.get('pet:Aline')).toBe(hers);
    expect(f.combat.units.get('pet:Aline')).toMatchObject({ kind: 'pet', owner: 'm:Aline' });
    expect(lines).toEqual(expect.arrayContaining(['Ton familier est mort.', 'Le familier d’Aline est mort.']));
    expect(f.target?.pet).not.toBe(true);
  });

  it('is revived after the fight without a word, and rests at its owner’s rate', () => {
    const g = fighter();
    partner(g, 'Aline');
    runUntil(g, () => g.zone.phase === 'fight');
    const hers = petsOf(g)[1];
    fell(g, hers);
    runUntil(g, () => hers.hp === 0);
    g.takeEvents();
    runUntil(g, () => hers.hp > 0);
    expect(hers.hp).toBeGreaterThanOrEqual(P.reviveHp);
    expect(said(g).filter((l) => l.includes('ranime'))).toEqual([]);
    runUntil(g, () => hers.hp >= 99.5 && g.zone.phase !== 'rest', 6 * MIN);
    expect(hers.hp).toBeGreaterThanOrEqual(99.5);
  });

  it('is down with the group in a wipe and back with the ghost run', () => {
    const g = fighter();
    partner(g, 'Aline');
    runUntil(g, () => g.zone.phase === 'fight');
    // Both hunters fall (the pets go with the wipe): the last fall is the group's.
    for (const m of g.group) fell(g, m);
    runUntil(g, () => g.zone.phase === 'dead');
    expect(petsOf(g).map((p) => p.hp)).toEqual([0, 0]);
    runUntil(g, () => g.zone.phase !== 'dead');
    expect(petsOf(g).map((p) => p.hp)).toEqual([CONFIG.zone.death.rezAt, CONFIG.zone.death.rezAt]);
  });

  it('is a dungeon stranger’s too, at their own level, while the hero’s pet stays the same', () => {
    const g = fighter();
    const mine = petOf(g)!;
    const mk = (name: string, level: number): Mate => ({ ...newMember(g, g.rng.zone, 'dps', true), name, cls: 'Chasseur', race: 'nain', level });
    (g as { run: unknown }).run = { mates: [mk('Bob', 8), mk('Aline', 14), g.group[0]] };
    expect(petsOf(g).map((p) => p.name)).toEqual(['Familier de Testeur', 'Familier d’Aline']);
    expect(petOf(g)).toBe(mine);
  });

  it('is kept in the outing’s save with its owner, by name; a stranger’s is not', () => {
    const g = fighter();
    g.group.push({ ...newMember(g, g.rng.zone, 'dps', true), name: 'Aline', cls: 'Chasseur', race: 'nain', gender: 'f', guild: true });
    partner(g, 'Brice');
    petsOf(g)[1].hp = 37;
    const out = outingSave(g);
    expect(out.life.map((l) => l.name)).toEqual(['Toi', 'Familier de Testeur', 'Aline', 'Familier d’Aline']);
    const save = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, out))), defaultSave(CONTENT), CONTENT);
    expect(save.outing!.life).toHaveLength(4);
    expect(save.outing!.life[3].hp).toBeCloseTo(37, 1);
  });

  it('keeps up to ten life entries in the save (the hero, four members and their pets)', () => {
    const life = Array.from({ length: 12 }, (_, i) => ({ name: `n${i}`, hp: 50, mana: 50 }));
    const g = fighter();
    const out = { ...outingSave(g), life };
    const save = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, out))), defaultSave(CONTENT), CONTENT);
    expect(save.outing!.life).toHaveLength(10);
  });
});

describe('the partner pets in the scene', () => {
  it('loads every pet’s display, draws a partner hunter in melee when targeted', () => {
    const g = fighter();
    const ann = partner(g, 'Aline', { race: 'troll' });
    const [mine, hers] = petsOf(g);
    const shown = sceneDisplays(g);
    expect(shown).toContain(creatureOf(g, mine)!.display);
    expect(shown).toContain(creatureOf(g, hers)!.display);
    expect(formOf(g, hers)).toEqual({ display: creatureOf(g, hers)!.display });
    expect(fightSpec(g, ann, true).look.attack).toBe('melee');
  });
});
