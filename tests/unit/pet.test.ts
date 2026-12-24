import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, trainedSave } from './helpers/content.ts';
import { fell } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { validateContent } from '../../src/content/index.ts';
import { petDisplays } from '../../src/content/displays.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave, gainXP } from '../../src/sim/player.ts';
import { creatureOf, petOf } from '../../src/sim/pet.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { newMember } from '../../src/sim/members.ts';
import { lifeOf } from '../../src/sim/mate-gear.ts';
import { heroLife } from '../../src/sim/scale.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { xpToLevel } from '../../src/sim/scale.ts';

/*
 * The hunter's pet: tamed at level 10, outside the group, a real tank that takes the blows the hunter would, revived
 * after the fight, fed at the hero's meal.
 */

const MIN = 60_000;
const P = CONFIG.pet;

/** A hero of that class and level (a dwarf: the Alliance's hunters), at their first fight, in a doll of blues (the engine's fights are the monsters' own). */
function fighter(cls: ClassId = 'Chasseur', level = 10, race = 'nain', seed = 31): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), level, outingGoal: { kind: 'hunt' as const }, equipment: dollOf(CONTENT, cls, level, 'blue') } });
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

describe("the hunter's pet", () => {
  it('is tamed at level 10, for a hunter only, outside the group, with its race’s beast', () => {
    expect(petOf(fighter('Chasseur', 9))).toBeNull();
    const g = fighter('Chasseur', P.level);
    const pet = petOf(g)!;
    expect(pet).toMatchObject({ name: 'Familier de Testeur', owner: 'Toi', pet: true, hp: 100, cls: 'Chasseur' });
    expect(creatureOf(g, pet)!.name).toBe('Ice Claw Bear');
    expect(g.group).not.toContain(pet);
    expect(petOf(g)).toBe(pet);
    expect(petOf(fighter('Guerrier', 20))).toBeNull();
    const troll = fighter('Chasseur', 20, 'troll');
    expect(creatureOf(troll, petOf(troll)!)!.name).toBe('Bloodtalon Scythemaw');
    // Its life is the hero's, as the numbers go.
    expect(lifeOf(CONTENT, g.player, pet)).toBe(Math.round(heroLife(CONTENT, g.player) * P.life));
  });

  it('is tamed on reaching level 10, with a line', () => {
    const g = fighter('Chasseur', 9);
    g.takeEvents();
    gainXP(g, xpToLevel(9) * 1.1);
    expect(g.player.level).toBe(10);
    expect(said(g)).toContain('Tu apprivoises Ice Claw Bear : il se bat désormais à tes côtés. Ouvre « Familier » (clic sur son cadre) pour en apprivoiser un autre.');
    expect(petOf(g)).not.toBeNull();
  });

  it('is a unit of the fight that holds the monster (its Growl): the blows land on it, the hero keeps most of their life; it falls, the hero is next', () => {
    const g = fighter();
    runUntil(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    const pet = petOf(g)!;
    const me = g.group[0];
    // The Mates stand for the engine's units: the pet's is the hunter's beast, at the hunter's level.
    expect(f.units.get('pet:Toi')).toBe(pet);
    const unit = f.combat.units.get('pet:Toi')!;
    expect(unit).toMatchObject({ kind: 'pet', owner: 'hero', level: g.player.level });
    expect(unit.creature!.name).toBe('Ice Claw Bear');
    // Its Growl turns the monster on it, and the pet takes more of the blows than the hunter does.
    runUntil(g, () => f.target === pet);
    runUntil(g, () => unit.meter.taken > 0 || f.combat.over !== null);
    expect(unit.meter.taken).toBeGreaterThan(0);
    expect(pet.hp).toBeLessThan(100);
    // It falls mid-fight: the hero is next, the fight goes on (the monster made tougher: the fight is short in a doll of blues).
    for (const id of f.foeIds) {
      const foe = f.combat.units.get(id)!;
      foe.base.hpMax = foe.stats.hpMax = 5000;
      foe.hp = 5000;
    }
    g.takeEvents();
    fell(g, pet);
    runUntil(g, () => pet.hp === 0);
    expect(said(g)).toContain('Ton familier est mort.');
    expect(f.combat.over).toBeNull();
    runUntil(g, () => f.target === me || f.combat.over !== null);
    if (f.combat.over === null) expect(f.target).toBe(me);
    // (The monster is let fall now: it was made tougher to outlast the pet.)
    for (const id of f.foeIds) f.combat.units.get(id)!.hp = 1;
    // Won with the pet down: Revive Pet, before the rest decision.
    runUntil(g, () => g.zone.phase === 'loot' || g.zone.phase === 'rest' || g.zone.phase === 'wait');
    runUntil(g, () => pet.hp > 0);
    expect(pet.hp).toBeGreaterThanOrEqual(P.reviveHp);
    // (It may have mended a little on the walk meanwhile: regen.ts.)
    expect(pet.hp).toBeLessThan(P.reviveHp + 40);
    expect(said(g)).toContain('Tu ranimes ton familier.');
  });

  it('is behind a partner tank: the tank holds the monsters (the threat of a tank role), the pet takes them when it falls', () => {
    const g = fighter();
    const tank = { ...newMember(g, g.rng.zone, 'tank', true), temp: true, questsLeft: 9, traits: [] };
    g.group.push(tank);
    runUntil(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    expect(f.units.get(`m:${tank.name}`)).toBe(tank);
    runUntil(g, () => f.target === tank);
    fell(g, tank);
    runUntil(g, () => tank.hp === 0);
    runUntil(g, () => f.target !== tank || f.combat.over !== null);
    // The fight goes on without them; the hunter is not the one in front while the pet stands (its Growl).
    if (f.combat.over === null) {
      runUntil(g, () => f.target?.pet === true || f.combat.over !== null);
      if (f.combat.over === null) expect(f.target).toBe(petOf(g));
    }
  });

  it('rests with the hero: the meal is judged on the lower life and waits for the pet', () => {
    const g = fighter();
    const pet = petOf(g)!;
    const food0 = g.player.supplies.food;
    // (The pet is hurt as the first fight ends, before the meal is decided: the walk to the camp would mend it, and since the pull from
    // range, #576, the fights leave it too little hurt to call for a meal.)
    runUntil(g, () => g.zone.phase === 'die', 10 * MIN);
    pet.hp = 20;
    runUntil(g, () => g.zone.phase === 'rest');
    expect(g.player.supplies.food).toBeLessThan(food0);
    const hp0 = pet.hp;
    runUntil(g, () => g.zone.phase !== 'rest');
    expect(hp0).toBeLessThan(100);
    expect(pet.hp).toBeGreaterThanOrEqual(99.5);
    expect(g.group[0].hp).toBeGreaterThanOrEqual(99.5);
  });

  it('is down in a wipe and back with the ghost run', () => {
    const g = fighter();
    runUntil(g, () => g.zone.phase === 'fight');
    const pet = petOf(g)!;
    // The hunter falls with the pet by them (or after it): nobody on their feet but a pet is a wipe.
    fell(g, g.group[0]);
    runUntil(g, () => g.zone.phase === 'dead');
    expect(pet.hp).toBe(0);
    runUntil(g, () => g.zone.phase !== 'dead');
    expect(pet.hp).toBe(CONFIG.zone.death.rezAt);
  });

  it('is kept in the outing’s save, by its name, and read back', () => {
    const g = fighter();
    petOf(g)!.hp = 42;
    const save = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
    expect(save.outing!.life.map((l) => l.name)).toContain('Familier de Testeur');
    expect(petOf(new Game({ content: CONTENT, seed: 5, save }))!.hp).toBeCloseTo(42, 1);
  });
});

describe("the races' pets in the content", () => {
  it('every race that plays the Chasseur has one, its sheet in the creature displays', () => {
    const races = CONTENT.races.filter((r) => (r.classes ?? []).includes('Chasseur'));
    expect(races.map((r) => r.id).sort()).toEqual(['elfe-de-la-nuit', 'nain', 'orc', 'tauren', 'troll']);
    for (const r of races) expect(r.pet?.name && r.pet.family && r.pet.display, r.id).toBeTruthy();
    expect(petDisplays(CONTENT)).toEqual([1100, 1220, 1959, 8840, 14318]);
  });

  it('refuses a hunter race without a pet, or with a bad one', () => {
    const a = cloneContent() as unknown as { races: Array<Record<string, unknown>> };
    delete a.races.find((r) => r.id === 'orc')!.pet;
    expect(validateContent(a).join(' ')).toMatch(/pet: a race that can play the Chasseur/);
    const b = cloneContent() as unknown as { races: Array<Record<string, unknown>> };
    b.races.find((r) => r.id === 'orc')!.pet = { name: 'Loup', family: 'Loup', display: 0 };
    expect(validateContent(b).join(' ')).toMatch(/\.pet/);
  });
});
