import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { withFormPassives } from './helpers/forms.ts';
import { dummy, fightOf, hero as unitOf, inPosture, mate, rankOf } from './helpers/combat.ts';
import { applyForm, passivesFor, canCast, conditionOf, focusFoe } from '../../src/sim/combat/index.ts';
import { conditionText } from '../../src/ui/spell-text.ts';
import { threatMultOf } from '../../src/sim/combat/threat.ts';
import type { Form, Unit } from '../../src/sim/combat/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { buildParty, enemyUnits, heroUnitOf } from '../../src/sim/combat-party.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { creatureOf, petOf, petsOf, revivePet } from '../../src/sim/pet.ts';
import { castCostPct } from '../../src/sim/uses.ts';
import { formAllowsSpell, isHidden } from '../../src/sim/combat/spells.ts';
import { heroForm, memberHidden } from '../../src/sim/trainer.ts';
import { barViewOf } from '../../src/sim/bar-cells.ts';
import type { SpellDef } from '../../src/content/types.ts';
import type { PvpEnemy } from '../../src/sim/pvp.ts';
import { NO_POSTURE, activePosture, applyPosture, approachK, demonOf, formOfSpell, postureLines, postureOptions, postureSpell, resolvePosture, stealthSlow, wantedPosture } from '../../src/sim/posture.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { classRoles } from '../../src/sim/hero.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';

/*
 * The class's posture (sim/posture.ts): the defaults per class, role and level, the pick as a journaled command, the real
 * cast out of a fight (the cast phase, the mana, the drink first), the druid's form after a drink, the rogue's stealth, the
 * warrior's stances, the warlock's demon as a pet, the respec, the none.
 */

const MIN = 60_000;

/** A hero of the class at the level, in a doll of blues, whose road is fights only (the engine's fights are the monsters' own). */
/** The class's default spec before the damage default (#26): heal, else tank, else dps. */
const oldRole = (cls: ClassId): Role => { const r = classRoles(CONTENT, cls); return r.includes('heal') ? 'heal' : r.includes('tank') ? 'tank' : 'dps'; };

function fighter(cls: ClassId, level: number, over: object = {}, seed = 31, race = 'humain'): Game {
  const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls, role: oldRole(cls) }), level, equipment: dollOf(CONTENT, cls, level, 'blue', oldRole(cls)), ...over } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

const said = (g: Game): string[] =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('')] : []));

const learnedAt = (cls: ClassId, line: string): number => CONTENT.classSpells[cls].lines.find((l) => l.line === line)!.ranks[0].level;

describe('the defaults', () => {
  it('every class but the priest has a posture, with a default for each of its roles in the lines', () => {
    for (const [cls, def] of Object.entries(CONTENT.classes)) {
      const p = def.hero?.posture;
      if (cls === 'Prêtre') {
        expect(p).toBeUndefined();
        expect(postureLines(CONTENT, cls)).toEqual([]);
        continue;
      }
      expect(p, cls).toBeTruthy();
      for (const list of Object.values(p!.defaults)) for (const line of list) expect(p!.lines).toContain(line);
    }
  });

  it('are the role’s first line with a learned rank: the warrior’s stance, the druid’s form, the warlock’s demon…', () => {
    const at = (cls: ClassId, role: 'tank' | 'heal' | 'dps', level: number) => resolvePosture(CONTENT, cls, role, null, level);
    expect(at('Guerrier', 'tank', 1)).toBe('Battle Stance');
    expect(at('Guerrier', 'tank', 10)).toBe('Battle Stance');
    expect(resolvePosture(CONTENT, 'Guerrier', 'tank', null, 10, true)).toBe('Defensive Stance');
    expect(resolvePosture(CONTENT, 'Guerrier', 'tank', null, 1, true)).toBe('Battle Stance');
    // A DPS warrior: Battle Stance alone at every level, Berserker Stance from 30 in a group (#55 point 1; Battle until then).
    expect(at('Guerrier', 'dps', 29)).toBe('Battle Stance');
    expect(at('Guerrier', 'dps', 30)).toBe('Battle Stance');
    expect(at('Guerrier', 'dps', 60)).toBe('Battle Stance');
    expect(resolvePosture(CONTENT, 'Guerrier', 'dps', null, 29, true)).toBe('Battle Stance');
    expect(resolvePosture(CONTENT, 'Guerrier', 'dps', null, 30, true)).toBe('Berserker Stance');
    expect(at('Druide', 'tank', 9)).toBeNull();
    expect(at('Druide', 'tank', 10)).toBe('Bear Form');
    expect(at('Druide', 'dps', 19)).toBeNull();
    // Prowl waits for Ravage (level 32): the plain cat until then, and until Ravage is learned.
    expect(at('Druide', 'dps', 20)).toBe('Cat Form');
    expect(at('Druide', 'dps', 31)).toBe('Cat Form');
    expect(at('Druide', 'dps', 32)).toBe('Prowl');
    const rank = (line: string) => CONTENT.classSpells.Druide.lines.find((l) => l.line === line)!.ranks[0].id;
    expect(resolvePosture(CONTENT, 'Druide', 'dps', [rank('Cat Form'), rank('Prowl')], 40)).toBe('Cat Form');
    expect(resolvePosture(CONTENT, 'Druide', 'dps', [rank('Cat Form'), rank('Prowl'), rank('Ravage')], 40)).toBe('Prowl');
    expect(at('Druide', 'heal', 60)).toBeNull();
    expect(at('Démoniste', 'dps', 9)).toBe('Summon Imp');
    expect(at('Démoniste', 'dps', 10)).toBe('Summon Voidwalker');
    expect(at('Voleur', 'dps', 1)).toBe('Stealth');
    expect(at('Mage', 'dps', 1)).toBe('Frost Armor');
    expect(at('Paladin', 'heal', 1)).toBe('Devotion Aura');
    expect(at('Paladin', 'dps', learnedAt('Paladin', 'Retribution Aura') - 1)).toBeNull();
    expect(at('Paladin', 'dps', learnedAt('Paladin', 'Retribution Aura'))).toBe('Retribution Aura');
    expect(at('Chasseur', 'dps', learnedAt('Chasseur', 'Aspect of the Hawk'))).toBe('Aspect of the Hawk');
    expect(at('Chaman', 'dps', 1)).toBe('Rockbiter Weapon');
    expect(at('Chaman', 'heal', 60)).toBeNull();
    expect(at('Prêtre', 'heal', 60)).toBeNull();
  });

  it('are in effect at the start, free: a level-30 warrior tank begins in Battle Stance (alone), a druid below the first rank in none', () => {
    const g = fighter('Guerrier', 30);
    expect(g.player.posture).toBeNull();
    expect(wantedPosture(g)).toBe('Battle Stance');
    expect(activePosture(g)).toBe('Battle Stance');
    expect(g.zone.cast).toBeNull();
    const druid = fighter('Druide', 5, {}, 3, 'tauren');
    expect(activePosture(druid)).toBeNull();
  });

  it('read the spells: the form of a stance and a form, the demon of a summon, the slow of stealth', () => {
    const g = fighter('Voleur', 60);
    expect(formOfSpell(postureSpell(g, 'Stealth'))).toBe('stealth');
    expect(stealthSlow(postureSpell(g, 'Stealth'))).toBeLessThan(0);
    const lock = fighter('Démoniste', 30);
    expect(demonOf(postureSpell(lock, 'Summon Felhunter'))).toBe('npc:417');
    expect(demonOf(postureSpell(lock, 'Summon Succubus'))).toBe('npc:1863');
    expect(formOfSpell(postureSpell(lock, 'Summon Imp'))).toBeNull();
    const druid = fighter('Druide', 40, {}, 3, 'tauren');
    expect(formOfSpell(postureSpell(druid, 'Bear Form'))).toBe('bear');
    expect(formOfSpell(postureSpell(druid, 'Cat Form'))).toBe('cat');
  });
});

describe('the automatic posture, alone and in a group', () => {
  const friend = (): Mate => ({ name: 'Ami', cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', traits: [], known: [], hp: 100, mana: 100, level: 30 });
  const stance = (g: Game, role?: 'tank' | 'dps'): unknown => (role ? heroUnitOf(g, undefined, role, true) : heroUnitOf(g)).posture;

  it('a tank warrior is in Battle Stance alone, Defensive with a partner in the zone, Battle again once alone', () => {
    const g = fighter('Guerrier', 30);
    expect(g.hero.role).toBe('tank');
    expect(activePosture(g)).toBe('Battle Stance');
    g.group.push(friend());
    until(g, () => activePosture(g) === 'Defensive Stance');
    expect(wantedPosture(g)).toBe('Defensive Stance');
    g.group.splice(1, 1);
    until(g, () => activePosture(g) === 'Battle Stance');
  });

  it('in a dungeon or a raid seat a tank warrior is Defensive, a dps warrior Battle then Berserker from 30, grouped or not', () => {
    const g = fighter('Guerrier', 30);
    expect(stance(g, 'tank')).toBe(postureSpell(g, 'Defensive Stance'));
    expect(buildParty(g, null, { mates: [g.group[0]], run: true }).hero.posture).toBe(postureSpell(g, 'Defensive Stance'));
    expect(stance(g, 'dps')).toBe(postureSpell(g, 'Berserker Stance'));
    expect(resolvePosture(CONTENT, 'Guerrier', 'dps', null, 29, true)).toBe('Battle Stance');
    expect(resolvePosture(CONTENT, 'Guerrier', 'dps', null, 29)).toBe('Battle Stance');
    expect(resolvePosture(CONTENT, 'Guerrier', 'dps', null, 30, true)).toBe('Berserker Stance');
    g.mode = 'dungeon';
    expect(wantedPosture(g)).toBe('Defensive Stance');
  });

  it('a pinned posture stays pinned alone, with a partner and in a run', () => {
    const g = fighter('Guerrier', 35);
    g.dispatch({ type: 'setPosture', line: 'Berserker Stance' });
    until(g, () => activePosture(g) === 'Berserker Stance');
    expect(stance(g)).toBe(postureSpell(g, 'Berserker Stance'));
    g.group.push(friend());
    expect(wantedPosture(g)).toBe('Berserker Stance');
    expect(buildParty(g, null, { mates: [g.group[0], g.group[1]] }).hero.posture).toBe(postureSpell(g, 'Berserker Stance'));
    expect(buildParty(g, null, { mates: [g.group[0]], run: true }).hero.posture).toBe(postureSpell(g, 'Berserker Stance'));
    g.mode = 'dungeon';
    expect(wantedPosture(g)).toBe('Berserker Stance');
  });
});

describe('the pick', () => {
  it('is a journaled command that replays: a pinned line, then the automatic pick again', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 35, equipment: dollOf(CONTENT, 'Guerrier', 35, 'blue') };
    const g = new Game({ content: CONTENT, seed: 4, save });
    g.advance(2000);
    expect(g.dispatch({ type: 'setPosture', line: 'Battle Stance' })).toBe(true);
    expect(g.player.posture).toBe('Battle Stance');
    // (The cast starts at the next walk: a fight may come first.)
    for (let t = 0; t < 4 * MIN; t += 1000) g.advance(1000);
    expect(activePosture(g)).toBe('Battle Stance');
    g.dispatch({ type: 'setPosture', line: null });
    for (let t = 0; t < 4 * MIN; t += 1000) g.advance(1000);
    expect(g.player.posture).toBeNull();
    expect(activePosture(g)).toBe('Battle Stance');
    expect(g.journal.map((j) => j.cmd.type)).toEqual(['setPosture', 'setPosture']);
    const again = replay({ seed: 4, content: CONTENT, save }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(activePosture(again)).toBe('Battle Stance');
  });

  it('a stance is instant: no cast phase, the passives from the next tick', () => {
    const g = fighter('Guerrier', 35);
    until(g, () => g.zone.phase === 'wait');
    g.dispatch({ type: 'setPosture', line: 'Defensive Stance' });
    expect(g.zone.cast).toMatchObject({ ms: 0, why: 'pick' });
    g.step();
    expect(g.zone.phase).not.toBe('cast');
    expect(g.zone.cast).toBeNull();
    expect(activePosture(g)).toBe('Defensive Stance');
    expect(said(g).some((l) => /^Tu passes en posture/.test(l))).toBe(true);
  });

  it('refuses a line the class lacks or the hero has not learned, and none for a class that requires a posture', () => {
    const g = fighter('Guerrier', 12);
    g.takeEvents();
    expect(g.dispatch({ type: 'setPosture', line: 'Berserker Stance' })).toBe(false);
    expect(g.dispatch({ type: 'setPosture', line: 'Bear Form' })).toBe(false);
    expect(g.dispatch({ type: 'setPosture', line: NO_POSTURE })).toBe(false);
    expect(g.player.posture).toBeNull();
    expect(g.zone.cast).toBeNull();
    const priest = fighter('Prêtre', 12);
    expect(priest.dispatch({ type: 'setPosture', line: 'Frost Armor' })).toBe(false);
    expect(postureOptions(priest)).toEqual([]);
  });

  it('is « none » for a druid: a caster; the options list « Par défaut », the learned lines and « Aucune » unless the class requires one', () => {
    const g = fighter('Druide', 24, { role: 'dps' }, 3, 'tauren');
    expect(activePosture(g)).toBe('Cat Form');
    const options = postureOptions(g);
    expect(options.map((o) => o.value)).toEqual([null, 'Bear Form', 'Cat Form', 'Prowl', NO_POSTURE]);
    expect(options.map((o) => o.kind)).toEqual(['auto', 'line', 'line', 'line', 'none']);
    expect(options[0].label).toBe('Par défaut');
    expect(options[4].label).toBe('Aucune');
    expect(g.dispatch({ type: 'setPosture', line: NO_POSTURE })).toBe(true);
    // A drop to none applies at once: the druid is a caster again.
    expect(activePosture(g)).toBeNull();
    expect(g.zone.cast).toBeNull();
    expect(wantedPosture(g)).toBeNull();
    expect(postureOptions(fighter('Guerrier', 12)).some((o) => o.kind === 'none')).toBe(false);
  });

  it('opens with the training: Bear Form learned at the trainer is cast at the next walk, as the automatic pick', () => {
    const g = fighter('Druide', 12, { role: 'tank', spells: [...CONTENT.classSpells.Druide.start] }, 3, 'tauren');
    expect(wantedPosture(g)).toBeNull();
    g.player.gold = 1_000_000;
    g.zone.shop = { t: 0 } as never;
    const bear = CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Bear Form')!.ranks[0];
    expect(g.dispatch({ type: 'train', spell: bear.id })).toBe(true);
    expect(wantedPosture(g)).toBe('Bear Form');
    expect(g.zone.cast).toMatchObject({ line: 'Bear Form', why: 'pick' });
    g.zone.shop = null;
    until(g, () => activePosture(g) === 'Bear Form');
  });

  it('goes back to automatic with a respec', () => {
    const g = fighter('Druide', 24, { role: 'dps' }, 3, 'tauren');
    g.dispatch({ type: 'setPosture', line: 'Bear Form' });
    until(g, () => activePosture(g) === 'Bear Form');
    expect(g.player.posture).toBe('Bear Form');
    g.player.gold = 1_000_000;
    g.zone.shop = { t: 0 } as never;
    expect(g.dispatch({ type: 'setRole', role: 'heal' })).toBe(true);
    expect(g.player.posture).toBeNull();
    // A healing druid is a caster: no form by default, and it applies at once.
    expect(wantedPosture(g)).toBeNull();
    expect(activePosture(g)).toBeNull();
  });
});

describe('the cast', () => {
  it('a level-30 warlock who picks the Felhunter on the road stops, casts ten seconds on the cast bar, pays its mana, and the demon is anew at full life', () => {
    const g = fighter('Démoniste', 30);
    expect(activePosture(g)).toBe('Summon Voidwalker');
    expect(petOf(g)).toMatchObject({ creature: 'npc:1860', hp: 100 });
    petOf(g)!.hp = 61;
    const spell = postureSpell(g, 'Summon Felhunter')!;
    const pct = castCostPct(g, spell);
    expect(pct).toBeGreaterThan(10);
    const before = g.group[0].mana;
    g.dispatch({ type: 'setPosture', line: 'Summon Felhunter' });
    expect(g.zone.cast).toMatchObject({ line: 'Summon Felhunter', spell: spell.id, ms: 10_000, why: 'pick' });
    g.step();
    expect(g.zone.phase).toBe('cast');
    expect(g.takeEvents().some((e) => e.type === 'cast' && e.spell === spell.id && e.ms === 10_000)).toBe(true);
    // The walk is stopped: 9.8 s later it still casts, then it is done.
    for (let t = 0; t < 9800; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('cast');
    expect(activePosture(g)).toBe('Summon Voidwalker');
    for (let t = 0; t < 400; t += CONFIG.tickMs) g.step();
    expect(g.zone.cast).toBeNull();
    expect(g.zone.phase).not.toBe('cast');
    expect(activePosture(g)).toBe('Summon Felhunter');
    expect(g.takeEvents().some((e) => e.type === 'posture' && e.line === 'Summon Felhunter')).toBe(true);
    expect(petOf(g)).toMatchObject({ creature: 'npc:417', hp: 100, name: 'Chasseur corrompu de Testeur' });
    expect(creatureOf(g, petOf(g)!)).toMatchObject({ name: 'Chasseur corrompu', family: 'Démon' });
    expect(g.group[0].mana).toBeLessThan(before - pct + 5);
  });

  it('picked in a fight, waits for its end; picked in a dungeon, for the run; a second pick replaces the first', () => {
    const g = fighter('Démoniste', 30);
    until(g, () => g.zone.phase === 'fight');
    g.dispatch({ type: 'setPosture', line: 'Summon Succubus' });
    expect(said(g).some((l) => /après ce combat/.test(l))).toBe(true);
    expect(g.zone.phase).toBe('fight');
    g.dispatch({ type: 'setPosture', line: 'Summon Felhunter' });
    expect(g.zone.cast).toMatchObject({ line: 'Summon Felhunter' });
    until(g, () => g.zone.phase === 'cast');
    until(g, () => g.zone.cast === null && g.zone.phase !== 'cast');
    expect(activePosture(g)).toBe('Summon Felhunter');
    // In a dungeon (the sim's zone is not played): the cast waits for the zone.
    g.mode = 'dungeon';
    g.dispatch({ type: 'setPosture', line: 'Summon Succubus' });
    expect(said(g).some((l) => /après le donjon/.test(l))).toBe(true);
    for (let i = 0; i < 50; i++) g.step();
    expect(g.zone.cast).toMatchObject({ line: 'Summon Succubus' });
    expect(activePosture(g)).toBe('Summon Felhunter');
    g.mode = 'zone';
    until(g, () => activePosture(g) === 'Summon Succubus');
    expect(petOf(g)).toMatchObject({ creature: 'npc:1863', name: 'Succube de Testeur' });
  });

  it('is cancelled by picking back the line in effect before it starts', () => {
    const g = fighter('Démoniste', 30);
    until(g, () => g.zone.phase === 'fight');
    g.dispatch({ type: 'setPosture', line: 'Summon Succubus' });
    expect(g.zone.cast).not.toBeNull();
    g.dispatch({ type: 'setPosture', line: 'Summon Voidwalker' });
    expect(g.zone.cast).toBeNull();
    expect(activePosture(g)).toBe('Summon Voidwalker');
  });

  it('drinks first when the mana is short for it (« Tu bois avant de lancer… »), then casts', () => {
    const g = fighter('Mage', 40);
    g.player.supplies.drink = 3;
    g.group[0].mana = 4;
    g.takeEvents();
    g.dispatch({ type: 'setPosture', line: 'Mage Armor' });
    g.step();
    expect(g.zone.phase).toBe('rest');
    expect(said(g).some((l) => /^Tu bois avant de lancer/.test(l))).toBe(true);
    expect(g.player.supplies.drink).toBeLessThan(3);
    until(g, () => activePosture(g) === 'Mage Armor');
    expect(g.group[0].mana).toBeGreaterThan(10);
  });
});

describe('the druid', () => {
  it.each([[24, 'Cat Form'], [40, 'Prowl']] as const)('leaves his form to drink and takes it again after the rest, paid in mana (level %i: %s)', (level, line) => {
    const g = fighter('Druide', level, { role: 'dps' }, 7, 'tauren');
    expect(activePosture(g)).toBe(line);
    g.player.supplies.drink = 5;
    // (A fight won with the mana gone: the rest drinks.)
    until(g, () => g.zone.phase === 'die');
    g.group[0].mana = 3;
    g.takeEvents();
    until(g, () => g.zone.phase === 'rest');
    expect(g.player.supplies.drink).toBeLessThan(5);
    expect(activePosture(g)).toBeNull();
    expect(g.zone.cast).toMatchObject({ line, why: 'reshift' });
    until(g, () => activePosture(g) === line);
    expect(g.zone.cast).toBeNull();
  });
});

describe('a feral druid’s Prowl', () => {
  const feral = (level = 40, seed = 7, over: object = {}): Game => fighter('Druide', level, { role: 'dps', ...over }, seed, 'tauren');
  const spellOf = (line: string): SpellDef => {
    const l = CONTENT.classSpells.Druide.lines.find((x) => x.line === line)!;
    return CONTENT.spells[l.ranks[0].id];
  };
  /** The hero alone against a dummy, the fight run for that long. */
  const fought = (g: Game, ms: number) => {
    const u = heroUnitOf(g);
    const f = fightOf([u], [dummy(g.player.level)], g.player.level);
    f.advance(ms);
    return { u, casts: f.log.filter((r) => r.kind === 'cast' && r.by === u.id).map((r) => CONTENT.spells[r.spell].line), log: f.log };
  };

  it('is what a trained feral DPS starts their fights in, and walks up slower for it, like a rogue', () => {
    const g = feral();
    expect(activePosture(g)).toBe('Prowl');
    expect(heroUnitOf(g).form).toBe('prowl');
    expect(approachK(g)).toBeLessThan(1);
    expect(approachK(g)).toBeCloseTo(1 + stealthSlow(postureSpell(g, 'Prowl')) / 100, 9);
  });

  it('a prowler is a cat: energy, the cat’s weapon and its claws, and no caster spell', () => {
    const u = heroUnitOf(feral());
    const cat = heroUnitOf(feral());
    applyForm(cat, 'cat', passivesFor(CONTENT, 'cat', cat.level));
    expect(u.power).toBe('energy');
    expect(u.stats.mainHand?.speedMs).toBe(cat.stats.mainHand?.speedMs);
    expect(u.stats.ap).toBe(cat.stats.ap);
    expect(formAllowsSpell('prowl', spellOf('Claw'))).toBe(true);
    expect(formAllowsSpell('prowl', spellOf('Wrath'))).toBe(false);
    expect(formAllowsSpell('prowl', spellOf('Maul'))).toBe(false);
  });

  it('Ravage and Pounce are cast from Prowl alone, never from the plain cat', () => {
    for (const line of ['Ravage', 'Pounce']) {
      expect(formAllowsSpell('prowl', spellOf(line)), line).toBe(true);
      expect(formAllowsSpell('cat', spellOf(line)), line).toBe(false);
      expect(formAllowsSpell('none', spellOf(line)), line).toBe(false);
    }
  });

  it('opens with Ravage before any white blow, is then a plain cat, and never Ravages again', () => {
    const { u, casts, log } = fought(feral(), 15_000);
    expect(casts[0]).toBe('Ravage');
    expect(casts.slice(1)).not.toContain('Ravage');
    expect(casts.slice(1)).toContain('Claw');
    expect(u.form).toBe('cat');
    const first = log.findIndex((r) => r.by === u.id && r.kind === 'cast');
    expect(log.slice(0, first).filter((r) => r.by === u.id && r.spell === 0)).toEqual([]);
  });

  it('Ravage is one blow, Classic’s (weapon + flat) × 350 %, as Ambush and Backstab are', () => {
    for (const [cls, line, pct] of [['Druide', 'Ravage', 350], ['Voleur', 'Ambush', 250], ['Voleur', 'Backstab', 150]] as const) {
      const l = CONTENT.classSpells[cls].lines.find((x) => x.line === line)!;
      for (const r of l.ranks) {
        const blows = CONTENT.spells[r.id].effects.filter((e) => e.kind === 'weapon');
        expect(blows, line).toHaveLength(1);
        expect(blows[0]).toMatchObject({ pct, flat: expect.any(Number) });
      }
    }
    const { log, casts } = fought(feral(), 15_000);
    expect(casts[0]).toBe('Ravage');
    const ravage = (r: { spell: number; kind: string }) => r.spell && CONTENT.spells[r.spell].line === 'Ravage' && (r.kind === 'hit' || r.kind === 'crit');
    expect(log.filter(ravage).length).toBeLessThanOrEqual(1);
  });

  it('hits much harder with Ravage than with Claw: the reason to prowl', () => {
    const mean = (line: string): number => {
      const hits: number[] = [];
      for (let seed = 1; seed <= 12; seed++) {
        const { log } = fought(feral(40, seed), 15_000);
        for (const r of log) if (r.kind === 'hit' && r.by === 'hero' && r.spell && CONTENT.spells[r.spell].line === line) hits.push(r.amount ?? 0);
      }
      return hits.reduce((a, b) => a + b, 0) / Math.max(1, hits.length);
    };
    expect(mean('Ravage')).toBeGreaterThan(1.5 * mean('Claw'));
  });

  it('before Ravage (level 32) it is a choice, not the automatic pick, and opens with what it has', () => {
    expect(activePosture(feral(24))).toBe('Cat Form');
    const g = feral(24, 7, { posture: 'Prowl' });
    expect(activePosture(g)).toBe('Prowl');
    expect(fought(g, 5_000).casts[0]).toBe('Rake');
  });

  it('looks hidden: the hero by their posture; a partner by their role’s automatic one', () => {
    const g = feral();
    const me = g.group[0];
    expect(memberHidden(g, me)).toBe(true);
    applyPosture(g, 'Cat Form');
    expect(memberHidden(g, me)).toBe(false);
    const who = (cls: ClassId, role: Role, level: number) => ({ cls, role, level });
    expect(memberHidden(g, who('Voleur', 'dps', 40))).toBe(true);
    expect(memberHidden(g, who('Druide', 'dps', 40))).toBe(true);
    expect(memberHidden(g, who('Druide', 'dps', 24))).toBe(false);
    expect(memberHidden(g, who('Druide', 'tank', 40))).toBe(false);
    expect(memberHidden(g, who('Mage', 'dps', 40))).toBe(false);
    expect(memberHidden(g, { ...who('Voleur', 'dps', 40), pet: true })).toBe(false);
  });

  it('a fight that began hidden stays so for the screen, whose choreography says when the hero is seen; hidden again after it', () => {
    const g = feral();
    expect(memberHidden(g, g.group[0])).toBe(true);
    until(g, () => g.zone.phase === 'fight' && !isHidden(heroForm(g)));
    expect(memberHidden(g, g.group[0])).toBe(true);
    until(g, () => g.zone.phase !== 'fight' && g.zone.phase !== 'die');
    expect(memberHidden(g, g.group[0])).toBe(true);
    // A plain cat's fight never began hidden.
    const cat = feral(40, 7, { posture: 'Cat Form' });
    until(cat, () => cat.zone.phase === 'fight');
    expect(memberHidden(cat, cat.group[0])).toBe(false);
  });

  it('a foe does not see the prowler', () => {
    const u = heroUnitOf(feral());
    // (It waits, casting nothing: still hidden, it is not whom the foe goes for.)
    u.rotation = [];
    u.stealthRotation = [];
    const tank = heroUnitOf(fighter('Guerrier', 40));
    tank.id = 'tank';
    const foe = dummy(40, { dmg: [10, 10] });
    const f = fightOf([u, tank], [foe], 1);
    f.advance(3_000);
    expect(u.form).toBe('prowl');
    expect(foe.target).toBe('tank');
  });

  it('pays for the cat it is: the mana of Cat Form, not Prowl’s nothing', () => {
    const g = feral();
    expect(castCostPct(g, postureSpell(g, 'Prowl')!)).toBe(castCostPct(g, postureSpell(g, 'Cat Form')!));
    expect(castCostPct(g, postureSpell(g, 'Prowl')!)).toBeGreaterThan(0);
  });

  it('has a bar of its own: the openers by default, what is arranged in it kept apart from the cat’s', () => {
    const g = feral();
    expect(heroForm(g)).toBe('prowl');
    expect(barViewOf(g).cells.map((c) => c.line.line)).toEqual(expect.arrayContaining(['Ravage', 'Pounce', 'Claw']));
    expect(g.dispatch({ type: 'placeSpell', line: 'Pounce', slot: 0 })).toBe(true);
    expect(g.player.formBars.prowl![0]).toBe('Pounce');
    expect(g.player.formBars.cat).toBeUndefined();
    expect(fought(g, 5_000).casts[0]).toBe('Pounce');
    applyPosture(g, 'Cat Form');
    expect(barViewOf(g).cells.map((c) => c.line.line)).not.toContain('Ravage');
  });

});

describe('Shred', () => {
  const cat = (seed = 7): Game => fighter('Druide', 40, { role: 'dps', posture: 'Cat Form' }, seed, 'tauren');
  const linesOf = (f: ReturnType<typeof fightOf>, id: string): string[] => f.log.filter((r) => r.kind === 'cast' && r.by === id).map((r) => CONTENT.spells[r.spell].line);

  it('is a line of the druid, taught at 22, for 60 energy, in a cat alone, and on the cat’s and Prowl’s bars above Claw', () => {
    const line = CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Shred')!;
    expect(line.fr).toBe('Lambeau');
    expect(line.ranks[0].level).toBe(22);
    const s = CONTENT.spells[line.ranks[0].id];
    expect(s.cost).toBe(60);
    expect(formAllowsSpell('cat', s)).toBe(true);
    expect(formAllowsSpell('bear', s)).toBe(false);
    for (const form of ['cat', 'prowl'] as const) {
      const bar = CONTENT.classes.Druide.hero!.formRotations![form]!;
      expect(bar.indexOf('Shred'), form).toBeLessThan(bar.indexOf('Claw'));
      expect(bar.indexOf('Shred'), form).toBeGreaterThanOrEqual(0);
    }
  });

  it('alone, the foe faces them: Claw, never Shred', () => {
    const u = heroUnitOf(cat());
    const f = fightOf([u], [dummy(40, { dmg: [1, 1] })], 40);
    f.advance(30_000);
    expect(linesOf(f, u.id)).toContain('Claw');
    expect(linesOf(f, u.id)).not.toContain('Shred');
  });

  it('behind a tank who holds the foe: Shred, and the energy waits for it instead of going to Claw', () => {
    const u = heroUnitOf(cat());
    const tank = heroUnitOf(fighter('Guerrier', 40));
    tank.id = 'tank';
    tank.rotation = [];
    const foe = dummy(40, { dmg: [1, 1] });
    const f = fightOf([tank, u], [foe], 40);
    // (A tank holding the monster for good: this one has no rotation to earn it with.)
    foe.threat.set('tank', 1e12);
    f.advance(30_000);
    expect(foe.target).toBe('tank');
    // (Its fill of them, not one: Tiger's Fury took the energy it waited for at 60, when it had to leave none for it. Two or more in 30 s: a Rip the foe dodges keeps its points, as in Classic, and is cast again with the energy that would have gone to Shred.)
    expect(linesOf(f, u.id).filter((l) => l === 'Shred').length).toBeGreaterThanOrEqual(2);
    expect(linesOf(f, u.id)).not.toContain('Claw');
  });

  it('deals more behind a tank than the same cat with Claw alone', () => {
    const dealt = (shred: boolean): number => {
      let sum = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const u = heroUnitOf(cat(seed));
        if (!shred) u.rotation = u.rotation.filter((r) => r.line !== 'Shred');
        const tank = heroUnitOf(fighter('Guerrier', 40));
        tank.id = 'tank';
        tank.rotation = [];
        const foe = dummy(40, { dmg: [1, 1] });
        const f = fightOf([tank, u], [foe], 40);
        foe.threat.set('tank', 1e12);
        f.advance(30_000);
        sum += f.log.filter((r) => (r.kind === 'hit' || r.kind === 'periodic') && r.by === u.id).reduce((a, r) => a + (r.amount ?? 0), 0);
      }
      return sum;
    };
    expect(dealt(true)).toBeGreaterThan(dealt(false));
  });

  it('Tiger’s Fury leaves it what it waits for', () => {
    const fury = (party: Unit[], u: Unit, foe: Unit): string[] => {
      const f = fightOf(party, [foe], 40);
      if (party.length > 1) foe.threat.set('tank', 1e12);
      f.advance(30_000);
      return linesOf(f, u.id);
    };
    const u = heroUnitOf(cat());
    const tank = heroUnitOf(fighter('Guerrier', 40));
    tank.id = 'tank';
    tank.rotation = [];
    const behind = fury([tank, u], u, dummy(40, { dmg: [1, 1] }));
    expect(behind.filter((l) => l === 'Shred').length).toBeGreaterThan(behind.filter((l) => l === "Tiger's Fury").length);
  });

  it('a monster turned on them sends them back to Claw', () => {
    const u = heroUnitOf(cat());
    const tank = heroUnitOf(fighter('Guerrier', 40));
    tank.id = 'tank';
    tank.rotation = [];
    const foe = dummy(40, { dmg: [1, 1] });
    const f = fightOf([tank, u], [foe], 40);
    foe.threat.set('tank', 1e12);
    f.advance(10_000);
    expect(linesOf(f, u.id)).not.toContain('Claw');
    foe.target = u.id;
    foe.threat.set(u.id, 1e15);
    const before = linesOf(f, u.id).length;
    // (`advance` takes a fight time: 45 s, not 15: the druid waits for the tank before its first blow, so its energy is spent later.)
    f.advance(45_000);
    expect(linesOf(f, u.id).slice(before)).toContain('Claw');
  });

  it('a partner feral druid has it too, with no caster line on their cat’s bar; before Cat Form, the caster’s', () => {
    const g = fighter('Guerrier', 40);
    const m = { name: 'Griffe', cls: 'Druide', race: 'tauren', gender: 'f', role: 'dps', traits: [], known: [], hp: 100, mana: 100, level: 40 } as unknown as Mate;
    const low = { ...m, name: 'Pousse', level: 12 } as Mate;
    g.group.push(m, low);
    const { party, units } = buildParty(g, null);
    const lines = (x: Mate) => party.find((u) => units.get(u.id) === x)!.rotation.map((r) => r.line);
    expect(lines(m)).toContain('Shred');
    expect(lines(m)).not.toContain('Wrath');
    expect(lines(low)).toContain('Wrath');
    expect(lines(low)).not.toContain('Shred');
  });

  it('its tooltip says the rule', () => {
    expect(conditionOf(CONTENT.spells[CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Shred')!.ranks[0].id])).toBe('behind');
    expect(conditionText('behind')).toMatch(/dos de la cible/);
  });
});

describe('an enemy player who hides', () => {
  const enemy = (name: string, cls: ClassId, race: string, level = 40) => ({ name, cls, race, role: 'dps', level }) as PvpEnemy;
  const castsBy = (f: ReturnType<typeof fightOf>, id: string): string[] => f.log.filter((r) => r.kind === 'cast' && r.by === id).map((r) => CONTENT.spells[r.spell].line);
  /** A built fight of this party against these enemy players. */
  const pvp = (party: Game, enemies: PvpEnemy[]) => {
    const foes = enemyUnits(party, enemies);
    const hero = heroUnitOf(party);
    const f = fightOf([hero], foes, 40);
    return { f, hero, foes };
  };

  it('a rogue starts in Stealth, a feral druid in Prowl with its openers, under Ravage’s level a plain cat', () => {
    const g = fighter('Guerrier', 40);
    const [rogue, druid, young] = enemyUnits(g, [enemy('Dague', 'Voleur', 'humain'), enemy('Griffe', 'Druide', 'tauren'), enemy('Pousse', 'Druide', 'tauren', 24)]);
    expect(rogue.form).toBe('stealth');
    expect(druid.form).toBe('prowl');
    expect(druid.stealthRotation!.map((r) => r.spell.line)).toEqual(expect.arrayContaining(['Ravage', 'Pounce']));
    expect(young.form).toBe('cat');
    expect(young.stealthRotation).toBeUndefined();
  });

  it('opens on the hero with their opener, no white blow before it, and is struck back from then on', () => {
    for (const [e, opener, after] of [[enemy('Dague', 'Voleur', 'humain'), 'Garrote', 'none'], [enemy('Griffe', 'Druide', 'tauren'), 'Ravage', 'cat']] as const) {
      const { f, hero, foes } = pvp(fighter('Guerrier', 40), [e]);
      f.advance(5_000);
      expect(castsBy(f, foes[0].id)[0], e.name).toBe(opener);
      const opened = f.log.findIndex((r) => r.kind === 'cast' && r.by === foes[0].id);
      expect(f.log.slice(0, opened).filter((r) => r.by === foes[0].id && r.kind !== 'gain'), e.name).toEqual([]);
      expect(foes[0].form, e.name).toBe(after);
      expect(f.log.some((r) => r.by === hero.id && r.to === foes[0].id && r.kind !== 'gain'), e.name).toBe(true);
    }
  });

  it('is no target for the party until they strike', () => {
    const g = fighter('Guerrier', 40);
    const [u] = enemyUnits(g, [enemy('Dague', 'Voleur', 'humain')]);
    u.rotation = [];
    u.stealthRotation = [];
    u.target = null;
    const hero = heroUnitOf(g);
    const f = fightOf([hero], [u], 40);
    // (With a hero in sight and nothing to cast, they wait hidden: the hero has nobody to hit.)
    f.advance(5_000);
    expect(u.form).toBe('stealth');
    expect(focusFoe(f)).toBeNull();
    expect(f.log.filter((r) => r.by === hero.id && r.to === u.id)).toEqual([]);
  });

  it('two hidden sides do not wait on each other for good: the enemy steps out, the hero opens on them', () => {
    const { f, hero, foes } = pvp(fighter('Voleur', 40, { role: 'dps' }), [enemy('Dague', 'Voleur', 'humain')]);
    expect(isHidden(hero.form)).toBe(true);
    f.advance(4_000);
    expect(isHidden(foes[0].form)).toBe(false);
    expect(isHidden(hero.form)).toBe(false);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === hero.id)).toBe(true);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === foes[0].id)).toBe(true);
  });
});

describe('a partner who hides', () => {
  const member = (name: string, cls: ClassId, race: string, role: Role, level: number, over: Partial<Mate> = {}): Mate =>
    ({ name, cls, race, gender: 'f', role, traits: [], known: [], hp: 100, mana: 100, level, ...over }) as Mate;
  /** A warrior with these partners, the party built for a fight, against a dummy that hits. */
  const withMates = (mates: Mate[], afk: Mate | null = null) => {
    const g = fighter('Guerrier', 40);
    g.group.push(...mates);
    const { party, units } = buildParty(g, afk);
    const unit = (m: Mate) => party.find((u) => units.get(u.id) === m)!;
    return { g, party, unit };
  };
  const castsOf = (f: ReturnType<typeof fightOf>, id: string): string[] => f.log.filter((r) => r.kind === 'cast' && r.by === id).map((r) => CONTENT.spells[r.spell].line);

  it('a rogue starts their fight in Stealth, with their role’s rotation holding the openers', () => {
    const m = member('Dague', 'Voleur', 'humain', 'dps', 40);
    const u = withMates([m]).unit(m);
    expect(u.form).toBe('stealth');
    expect(formOfSpell(u.posture)).toBe('stealth');
    expect(u.stealthRotation ?? null).toBeNull();
    expect(u.rotation.map((r) => r.spell.line)).toContain('Garrote');
  });

  it('a feral druid prowls once they would have Ravage, with Prowl’s openers; before, they are a plain cat', () => {
    const m = member('Griffe', 'Druide', 'tauren', 'dps', 40);
    const u = withMates([m]).unit(m);
    expect(u.form).toBe('prowl');
    expect(u.stealthRotation!.map((r) => r.spell.line)).toEqual(expect.arrayContaining(['Ravage', 'Pounce']));
    const young = member('Griffe', 'Druide', 'tauren', 'dps', 24);
    const v = withMates([young]).unit(young);
    expect(v.form).toBe('cat');
    expect(v.stealthRotation).toBeUndefined();
  });

  it('nobody else does: a tank or healer druid, a mage', () => {
    const tank = member('Ours', 'Druide', 'tauren', 'tank', 40);
    const heal = member('Sève', 'Druide', 'tauren', 'heal', 40);
    const mage = member('Glace', 'Mage', 'humain', 'dps', 40);
    const { unit } = withMates([tank, heal, mage]);
    expect(unit(tank).form).toBe('bear');
    expect(unit(heal).form).toBe('none');
    expect(isHidden(unit(mage).form)).toBe(false);
  });

  it('opens with their opener, before any white blow, then comes out of hiding: the druid a cat, the rogue on foot', () => {
    for (const [m, opener, after] of [
      [member('Griffe', 'Druide', 'tauren', 'dps', 40), 'Ravage', 'cat'],
      [member('Dague', 'Voleur', 'humain', 'dps', 40), 'Garrote', 'none'],
    ] as const) {
      const { unit } = withMates([m]);
      const u = unit(m);
      const f = fightOf([u], [dummy(40)], 40);
      f.advance(5_000);
      expect(castsOf(f, u.id)[0], m.name).toBe(opener);
      const opened = f.log.findIndex((r) => r.kind === 'cast' && r.by === u.id);
      expect(f.log.slice(0, opened).filter((r) => r.by === u.id && r.kind !== 'gain'), m.name).toEqual([]);
      expect(u.form, m.name).toBe(after);
    }
  });

  it('is not a foe’s target until they strike', () => {
    const m = member('Dague', 'Voleur', 'humain', 'dps', 40);
    const { unit } = withMates([m]);
    const u = unit(m);
    u.rotation = [];
    const tank = heroUnitOf(fighter('Guerrier', 40));
    tank.id = 'tank';
    const foe = dummy(40, { dmg: [10, 10] });
    const f = fightOf([u, tank], [foe], 1);
    f.advance(3_000);
    expect(u.form).toBe('stealth');
    expect(foe.target).toBe('tank');
  });

  it('away from the keyboard, never hides: a foe could never see them, and a fight with them alone left would never end', () => {
    for (const [m, form] of [[member('Dague', 'Voleur', 'humain', 'dps', 40), 'none'], [member('Griffe', 'Druide', 'tauren', 'dps', 40), 'cat']] as const) {
      const { unit, g } = withMates([m], m);
      const u = unit(m);
      expect(u.idle).toBe(true);
      expect(u.form).toBe(form);
      expect(u.posture ?? null).toBeNull();
      const foe = dummy(40, { dmg: [10, 10] });
      const f = fightOf([u], [foe], 1);
      f.advance(3_000);
      expect(foe.target).toBe(u.id);
      expect(g.group.includes(m)).toBe(true);
    }
  });

  it('looks hidden in the fight by their unit, not by their role: one away is seen', () => {
    const m = member('Dague', 'Voleur', 'humain', 'dps', 40);
    const g = fighter('Guerrier', 40);
    g.group.push(m);
    until(g, () => g.zone.phase === 'fight');
    expect(memberHidden(g, m)).toBe(true);
    const z = g.zone.fight!;
    for (const [id, x] of z.units) if (x === m) z.combat.units.get(id)!.posture = undefined;
    expect(memberHidden(g, m)).toBe(false);
  });
});

describe('the rogue', () => {
  it('walks up to the monster slower in stealth (rank 2: 40 % off), and opens with a cast before any white blow', () => {
    const g = fighter('Voleur', 20, {}, 12);
    const k = approachK(g);
    expect(k).toBeCloseTo(1 + stealthSlow(postureSpell(g, 'Stealth')) / 100, 9);
    expect(k).toBeLessThan(1);
    const mage = fighter('Mage', 20, {}, 12);
    expect(approachK(mage)).toBe(1);
    const come = (h: Game): number => {
      until(h, () => h.zone.phase === 'come');
      const x0 = h.zone.mobX;
      for (let i = 0; i < 50; i++) h.step();
      return x0 - h.zone.mobX;
    };
    expect(come(g)).toBeCloseTo(come(mage) * k, 6);
    until(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    for (let i = 0; i < 300 && g.zone.phase === 'fight'; i++) g.step();
    const mine = f.combat.log.filter((r) => r.by === 'hero');
    expect(mine.length).toBeGreaterThan(0);
    expect(mine[0].kind).toBe('cast');
    expect(mine[0].spell).toBe(rankOf('Voleur', 'Garrote', 1).id);
  });

  it('is stealthed at the pull, and leaves it with its first spell: the swings start then, and the monsters look again', () => {
    const rogue = inPosture(unitOf('Voleur', 20, 'dps', ['Sinister Strike']), 'Voleur', 'dps', 20, true);
    expect(rogue.form).toBe('stealth');
    const foe = dummy(20, { id: 'foe0' });
    const f = fightOf([rogue, mate('Guerrier', 20, 'tank', 'Gard')], [foe], 2, true);
    // The foe goes for the warrior: a stealthed unit is not a target.
    expect(foe.target).toBe('Gard');
    f.advance(4000);
    expect(rogue.form).toBe('none');
    const firstCast = f.log.findIndex((r) => r.kind === 'cast' && r.by === rogue.id);
    const firstWhite = f.log.findIndex((r) => (r.kind === 'hit' || r.kind === 'crit') && r.by === rogue.id && r.spell === 0);
    expect(firstCast).toBeGreaterThanOrEqual(0);
    if (firstWhite >= 0) expect(firstWhite).toBeGreaterThan(firstCast);
  });

  it('opens with Ambush only from stealth, and once: the form is gone after it', () => {
    const rogue = inPosture(unitOf('Voleur', 30, 'dps', ['Ambush', 'Sinister Strike']), 'Voleur', 'dps', 30, true);
    const ambush = rankOf('Voleur', 'Ambush', 2);
    const plain = unitOf('Voleur', 30, 'dps', ['Ambush'], 'plain');
    const f = fightOf([rogue, plain], [dummy(30)], 1, true);
    expect(canCast(plain, ambush, f)).toBe(false);
    f.advance(6000);
    expect(f.log.filter((r) => r.kind === 'cast' && r.by === rogue.id && r.spell === ambush.id)).toHaveLength(1);
    expect(f.log.some((r) => r.by === plain.id && r.spell === ambush.id)).toBe(false);
  });
});

describe('the warrior’s stances', () => {
  const inStance = (form: Form) => {
    const u = unitOf('Guerrier', 40, 'dps', []);
    applyForm(u, form);
    u.pow = 100; // (after the change of stance: Tactical Mastery's rule empties the rage at it)
    return { u, f: fightOf([u], [dummy(40)], 1, true) };
  };

  it('Charge and Thunder Clap in Battle Stance only, Taunt and Shield Block in Defensive, Whirlwind in Berserker, Execute in two', () => {
    const charge = rankOf('Guerrier', 'Charge', 1);
    const clap = rankOf('Guerrier', 'Thunder Clap', 1);
    const taunt = rankOf('Guerrier', 'Taunt', 1);
    const block = rankOf('Guerrier', 'Shield Block', 1);
    const whirl = rankOf('Guerrier', 'Whirlwind', 1);
    const execute = rankOf('Guerrier', 'Execute', 1);
    const heroic = rankOf('Guerrier', 'Heroic Strike', 1);
    const b = inStance('battle');
    expect(canCast(b.u, charge, b.f)).toBe(true);
    expect(canCast(b.u, clap, b.f)).toBe(true);
    expect(canCast(b.u, taunt, b.f)).toBe(false);
    expect(canCast(b.u, whirl, b.f)).toBe(false);
    expect(canCast(b.u, execute, b.f)).toBe(true);
    const d = inStance('defensive');
    expect(canCast(d.u, charge, d.f)).toBe(false);
    expect(canCast(d.u, clap, d.f)).toBe(false);
    expect(canCast(d.u, taunt, d.f)).toBe(true);
    expect(canCast(d.u, block, d.f)).toBe(true);
    expect(canCast(d.u, execute, d.f)).toBe(false);
    const z = inStance('berserker');
    expect(canCast(z.u, whirl, z.f)).toBe(true);
    expect(canCast(z.u, charge, z.f)).toBe(false);
    expect(canCast(z.u, taunt, z.f)).toBe(false);
    expect(canCast(z.u, execute, z.f)).toBe(true);
    // A stance-less spell is cast in all three.
    for (const s of [b, d, z]) expect(canCast(s.u, heroic, s.f)).toBe(true);
  });

  it('give their passives: Defensive −10 % done and taken, Berserker +3 % crit and +10 % taken; leaving one takes them off', () => {
    // (The passive spells the shapeshift spells name, on a copy of the world: helpers/forms.ts; the stats' auras, not the base.)
    const content = withFormPassives();
    const u = unitOf('Guerrier', 40, 'dps', []);
    applyForm(u, 'battle', passivesFor(content, 'battle', 40));
    const crit0 = u.stats.crit;
    const taken0 = u.stats.damageTaken.all ?? 0;
    const done0 = u.stats.damageDone.all ?? 0;
    applyForm(u, 'defensive', passivesFor(content, 'defensive', 40));
    expect(u.stats.damageDone.all ?? 0).toBeCloseTo(done0 - 10, 9);
    expect(u.stats.damageTaken.all ?? 0).toBeCloseTo(taken0 - 10, 9);
    applyForm(u, 'berserker', passivesFor(content, 'berserker', 40));
    expect(u.stats.damageDone.all ?? 0).toBeCloseTo(done0, 9);
    expect(u.stats.damageTaken.all ?? 0).toBeCloseTo(taken0 + 10, 9);
    expect(u.stats.crit).toBeCloseTo(crit0 + 3, 9);
    applyForm(u, 'battle');
    expect(u.stats.crit).toBeCloseTo(crit0, 9);
    expect(u.stats.damageTaken.all ?? 0).toBeCloseTo(taken0, 9);
  });

  it('threat: ×1.3 in Defensive Stance and bear form for the warrior and the druid (their passives’ auras), the role’s ×1.3 for the others, 1 elsewhere', () => {
    const content = withFormPassives();
    const tank = unitOf('Guerrier', 40, 'tank', undefined, 'hero', { content });
    const dps = unitOf('Guerrier', 40, 'dps', undefined, 'hero', { content });
    const bear = unitOf('Druide', 40, 'tank', undefined, 'hero', { content });
    const cat = unitOf('Druide', 40, 'dps', undefined, 'hero', { content });
    const pal = unitOf('Paladin', 40, 'tank');
    expect(tank.form).toBe('defensive');
    expect(threatMultOf(tank)).toBeCloseTo(1.3, 9);
    expect(dps.form).toBe('berserker');
    expect(threatMultOf(dps)).toBe(1);
    expect(bear.form).toBe('bear');
    expect(threatMultOf(bear)).toBeCloseTo(1.3, 9);
    expect(threatMultOf(cat)).toBe(1);
    expect(threatMultOf(pal)).toBeCloseTo(CONFIG.combat.threat.tankMult, 9);
  });
});

describe('the buffs', () => {
  it('an aura, an aspect, an armor and an imbue of the posture are on at the pull, and not on the bar', () => {
    for (const [cls, level, role, line] of [['Paladin', 20, 'dps', 'Retribution Aura'], ['Chasseur', 20, 'dps', 'Aspect of the Hawk'], ['Mage', 20, 'dps', 'Frost Armor'], ['Chaman', 20, 'dps', 'Rockbiter Weapon']] as const) {
      const u = unitOf(cls, level, role);
      expect(u.posture?.line, cls).toBe(line);
      expect(u.rotation.map((r) => r.line), cls).not.toContain(line);
      expect(u.auras.length, cls).toBe(0);
      fightOf([u], [dummy(level)], 1, false);
      if (cls === 'Chaman') expect(u.enchant, cls).toBeTruthy();
      else expect(u.auras.some((a) => a.spell.line === line), cls).toBe(true);
    }
  });

  it('a unit with a form or a demon as its posture casts nothing at the pull', () => {
    const bear = unitOf('Druide', 20, 'tank');
    expect(bear.form).toBe('bear');
    expect(bear.power).toBe('rage');
    const f = fightOf([bear], [dummy(20)], 1, true);
    expect(f.log.some((r) => r.kind === 'cast' && r.by === bear.id && CONTENT.spells[r.spell]?.line === 'Bear Form')).toBe(false);
    const cat = unitOf('Druide', 24, 'dps');
    expect(cat.form).toBe('cat');
    expect(cat.power).toBe('energy');
    expect(cat.stats.mainHand!.speedMs).toBe(1000);
  });
});

describe('the demon', () => {
  it('is a pet of the hero: a Mate, a Voidwalker that growls and tanks, an Imp that does not', () => {
    const g = fighter('Démoniste', 12);
    until(g, () => g.zone.phase === 'fight');
    const walker = g.zone.fight!.combat.units.get('pet:Toi')!;
    expect(walker).toMatchObject({ kind: 'pet', role: 'tank', owner: 'hero' });
    // (Torment's threat holds the monsters; the demon has its rotation, not the creature AI's timers.)
    expect(walker.ai).toBeUndefined();
    expect(walker.rotation.map((r) => r.line)).toContain('Torment');
    const imp = fighter('Démoniste', 12, { posture: 'Summon Imp' });
    until(imp, () => imp.zone.phase === 'fight');
    const u = imp.zone.fight!.combat.units.get('pet:Toi')!;
    expect(imp.zone.fight!.units.get('pet:Toi')).toMatchObject({ creature: 'npc:416', name: 'Diablotin de Testeur', role: 'dps' });
    expect(u.role).toBe('dps');
    expect(u.ai).toBeUndefined();
    expect(u.rotation.map((r) => r.line)).toEqual(['Blood Pact', 'Firebolt']);
    expect(u.autoMelee).toBe(false);
  });

  it('a partner warlock has his role’s default demon at his level', () => {
    const g = fighter('Mage', 20);
    g.group.push({ name: 'Maléfice', cls: 'Démoniste', race: 'humain', gender: 'm', role: 'dps', traits: [], known: [], hp: 100, mana: 100, temp: true, level: 20, questsLeft: 9 });
    const pets = petsOf(g);
    expect(pets.map((p) => p.name)).toEqual(['Marcheur du Vide de Maléfice']);
    expect(pets[0]).toMatchObject({ owner: 'Maléfice', creature: 'npc:1860', role: 'tank', pet: true });
    g.group[1].level = 9;
    expect(petsOf(g)[0]).toMatchObject({ creature: 'npc:416', name: 'Diablotin de Maléfice', role: 'dps' });
  });

  it('is summoned again, with a real cast, when it falls in a zone fight; revived at the plain rate in a dungeon', () => {
    const g = fighter('Démoniste', 30);
    until(g, () => g.zone.phase === 'die');
    petOf(g)!.hp = 0;
    until(g, () => g.zone.cast?.why === 'resummon');
    expect(g.zone.demonGone).toBe(true);
    expect(petOf(g)).toBeNull();
    expect(g.zone.cast).toMatchObject({ line: 'Summon Voidwalker', ms: 10_000 });
    until(g, () => g.zone.phase === 'cast');
    expect(petOf(g)).toBeNull();
    until(g, () => g.zone.cast === null && g.zone.phase !== 'cast');
    expect(g.zone.demonGone).toBe(false);
    expect(petOf(g)).toMatchObject({ creature: 'npc:1860', hp: 100 });
    // In a dungeon the run's own revive stands it up at CONFIG.pet.reviveHp, with no cast.
    petOf(g)!.hp = 0;
    g.mode = 'dungeon';
    revivePet(g);
    expect(petOf(g)!.hp).toBe(CONFIG.pet.reviveHp);
    expect(g.zone.cast).toBeNull();
  });

  it('comes back with the night, no cast: the demon that waited stands at full life at dawn', () => {
    const g = fighter('Démoniste', 30);
    until(g, () => g.zone.phase === 'die');
    petOf(g)!.hp = 0;
    until(g, () => g.zone.cast?.why === 'resummon');
    g.dispatch({ type: 'hearth' });
    until(g, () => g.zone.phase === 'inn');
    until(g, () => !g.zone.demonGone);
    expect(g.zone.cast).toBeNull();
    expect(petOf(g)).toMatchObject({ creature: 'npc:1860', hp: 100 });
  });
});

describe('the save', () => {
  it('keeps the posture and the cooldowns; a bad value is automatic and none', () => {
    const g = fighter('Mage', 40);
    const evo = rankOf('Mage', 'Evocation', 1).id;
    g.player.posture = 'Mage Armor';
    g.player.spellCds = { [evo]: 123_456 };
    const s = toSave(g.player);
    expect(s).toMatchObject({ posture: 'Mage Armor', spellCds: { [evo]: 123_456 } });
    const back = new Game({ content: CONTENT, seed: 1, save: sanitizeV4(JSON.parse(JSON.stringify(s)), s, CONTENT) });
    expect(back.player).toMatchObject({ posture: 'Mage Armor', spellCds: { [evo]: 123_456 } });
    expect(activePosture(back)).toBe('Mage Armor');
    const bad = sanitizeV4({ ...s, posture: 'x'.repeat(70), spellCds: { a: 5, 0: 5, [evo]: -4 } }, s, CONTENT);
    expect(bad.posture).toBeNull();
    expect(bad.spellCds).toEqual({});
    // A posture of another class is automatic; none is refused by a class that requires a posture, kept by one that doesn't.
    expect(new Game({ content: CONTENT, seed: 1, save: { ...s, posture: 'Bear Form' } }).player.posture).toBeNull();
    expect(new Game({ content: CONTENT, seed: 1, save: { ...toSave(fighter('Guerrier', 10).player), posture: NO_POSTURE } }).player.posture).toBeNull();
    expect(new Game({ content: CONTENT, seed: 1, save: { ...toSave(fighter('Druide', 12, {}, 3, 'tauren').player), posture: NO_POSTURE } }).player.posture).toBe(NO_POSTURE);
  });
});
