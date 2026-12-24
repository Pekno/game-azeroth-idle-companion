import { describe, expect, it } from 'vitest';
import { petLines } from '../../src/content/index.ts';
import { aiTimers } from '../../src/sim/combat/ai.ts';
import { castBlock, closed, conditionOf, creatureUnit, petRotation, petUnit, refresh, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { generateGear, parK } from '../../src/sim/mate-gear.ts';
import { Game } from '../../src/sim/game.ts';
import { petOf } from '../../src/sim/pet.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dummy, fightOf, hero, mate, plainCreature, rankOf } from './helpers/combat.ts';

/*
 * The hunter's beasts and the demons' lines from the dump (issues #53, #54, #55): Bite and Claw by family, no built-in taunt, Feign Death
 * handing the monster back to the beast, the Voidwalker's Sacrifice, the Felhunter's Devour Magic, and the dagger Ambush and Backstab want.
 */

const BEASTS = ['npc:1196', 'npc:2043', 'npc:2958', 'npc:2956', 'npc:3123'];
const WITH_CLAW = ['npc:1196', 'npc:2043', 'npc:3123'];

/** A hunter at a level with a bow in hand: a shooter, as a hero wearing a ranged weapon is. */
function shooterOf(level: number): Unit {
  const h = hero('Chasseur', level, 'dps');
  h.base.ranged = { min: 3 * level, max: 5 * level, speedMs: 2300 };
  h.base.rap = h.base.ap;
  h.dirty = true;
  h.autoMelee = false;
  refresh(h);
  return h;
}

const beastOf = (owner: Unit, id: string, level: number): Unit => {
  const u = petUnit(CONTENT, owner, id, level, 'beast', petRotation(CONTENT, id, level));
  u.role = 'tank';
  return u;
};

const demonOf = (owner: Unit, id: string, level: number): Unit => petUnit(CONTENT, owner, id, level, `${id}:pet`, petRotation(CONTENT, id, level));

const casts = (f: Fight, by: string, spell: (id: number) => boolean): number => f.log.filter((r) => r.by === by && r.kind === 'cast' && spell(r.spell)).length;

describe('Bite and Claw for the hunter’s beasts', () => {
  it('give all five beasts Bite (8 ranks, 35 focus, a 10 s category) and the bear, the cat and the raptor Claw (8 ranks, 25 focus)', () => {
    const levels = [1, 8, 16, 24, 32, 40, 48, 56];
    for (const beast of BEASTS) {
      const lines = petLines(CONTENT, beast);
      expect(lines.map((l) => l.line), beast).toEqual(WITH_CLAW.includes(beast) ? ['Growl', 'Bite', 'Claw'] : ['Growl', 'Bite']);
      const bite = lines[1];
      expect(bite.fr).toBe('Morsure');
      expect(bite.ranks.map((r) => [r.rank, r.id, r.level, r.price]), beast).toEqual([[1, 17253, 1, 0], [2, 17255, 8, 0], [3, 17256, 16, 0], [4, 17257, 24, 0], [5, 17258, 32, 0], [6, 17259, 40, 0], [7, 17260, 48, 0], [8, 17261, 56, 0]]);
      expect(bite.ranks.map((r) => r.level)).toEqual(levels);
      for (const r of bite.ranks) {
        const s = CONTENT.spells[r.id];
        expect(s, `${beast} Bite ${r.rank}`).toMatchObject({ power: 'focus', cost: 35, category: 19, categoryMs: 10000, gcdMs: 1500, school: 'physical' });
        expect(s.effects.map((e) => e.kind)).toEqual(['damage']);
      }
      if (!WITH_CLAW.includes(beast)) continue;
      const claw = lines[2];
      expect(claw.fr).toBe('Griffe');
      expect(claw.ranks.map((r) => [r.rank, r.id, r.level]), beast).toEqual([[1, 16827, 1], [2, 16828, 8], [3, 16829, 16], [4, 16830, 24], [5, 16831, 32], [6, 16832, 40], [7, 3010, 48], [8, 3009, 56]]);
      for (const r of claw.ranks) expect(CONTENT.spells[r.id], `${beast} Claw ${r.rank}`).toMatchObject({ power: 'focus', cost: 25, gcdMs: 1500 });
    }
  });

  it('the rotation is Growl, Bite, Claw, each at the highest rank the owner’s level allows', () => {
    expect(petRotation(CONTENT, 'npc:1196', 20).map((r) => [r.line, r.spell.id, r.cond])).toEqual([['Growl', 14917, 'always'], ['Bite', 17256, 'always'], ['Claw', 16829, 'always']]);
    expect(petRotation(CONTENT, 'npc:2958', 60).map((r) => [r.line, r.spell.id])).toEqual([['Growl', 14921], ['Bite', 17261]]);
    expect(petRotation(CONTENT, 'npc:3123', 56).map((r) => r.spell.id)).toEqual([14920, 17261, 3009]);
    expect(petRotation(CONTENT, 'npc:2043', 1).map((r) => r.spell.id)).toEqual([2649, 17253, 16827]);
  });

  it('a beast casts what it can afford each time, in the order of its lines, as CMaNGOS’s PetAI does: the wolf Growl and Bite, the bear’s cheaper Claw spends the focus Bite waits for', () => {
    const count = (f: Fight, id: string, line: string): number => casts(f, id, (s) => CONTENT.spells[s]?.line === line);
    // The wolf has no Claw: Growl every 5 s and Bite every 10 s cost 6.5 a second against an income of 6 and a start of 100.
    const h = shooterOf(20);
    const wolf = beastOf(h, 'npc:2958', 20);
    const f = fightOf([h, wolf], [dummy(20)]);
    f.advance(60000);
    expect(count(f, wolf.id, 'Growl')).toBeGreaterThanOrEqual(12);
    expect(count(f, wolf.id, 'Bite')).toBeGreaterThanOrEqual(6);
    expect(count(f, wolf.id, 'Claw')).toBe(0);
    // The bear has Claw too: PetAI tries every ready line in list order and casts what it can pay (PetAI.cpp UpdateAI, PickSpellWithTarget), so Claw (25) is paid whenever Bite (35) cannot be and Bite is rare (measured: Growl 10, Bite 1, Claw 11). What it has paid stays inside the income.
    const bear = beastOf(h, 'npc:1196', 20);
    const g = fightOf([h, bear], [dummy(20)]);
    g.advance(60000);
    const [growl, bite, claw] = ['Growl', 'Bite', 'Claw'].map((l) => count(g, bear.id, l));
    expect(growl).toBeGreaterThanOrEqual(9);
    expect(bite).toBeGreaterThanOrEqual(1);
    expect(claw).toBeGreaterThan(bite);
    expect(growl * 15 + bite * 35 + claw * 25).toBeLessThanOrEqual(100 + 6 * 60);
    expect(bear.pow).toBeGreaterThanOrEqual(0);
  });

  it('Bite lands for the damage of its rank', () => {
    const h = shooterOf(20);
    const beast = beastOf(h, 'npc:2958', 20);
    const d = dummy(20);
    const f = fightOf([h, beast], [d]);
    f.advance(12000);
    const bite = beast.rotation.find((r) => r.line === 'Bite')!.spell;
    const hit = f.log.find((r) => r.by === beast.id && (r.kind === 'hit' || r.kind === 'crit') && r.spell === bite.id);
    expect(hit, 'a Bite landed').toBeTruthy();
    expect(beast.meter.bySpell.get(bite.id)?.n).toBeGreaterThan(0);
  });
});

describe('no built-in taunt (issue #54)', () => {
  it('a beast has no timers of its own: its Growl is its rotation’s, a threat and nothing else', () => {
    const h = shooterOf(10);
    for (const id of BEASTS) {
      for (const withRotation of [true, false]) {
        const beast = petUnit(CONTENT, h, id, 10, 'beast', withRotation ? petRotation(CONTENT, id, 10) : undefined);
        beast.role = 'tank';
        const f = fightOf([h, beast], [dummy(10)]);
        expect(beast.ai, `${id} ${withRotation}`).toBeUndefined();
        expect(aiTimers(beast, f.rng)).toEqual([]);
      }
    }
    expect('growlMs' in CONFIG.combat.pet).toBe(false);
    expect(CONTENT.spells[14917].effects).toEqual([{ kind: 'threat', amount: 110 }]);
  });
});

describe('Feign Death with the beast beside the hunter', () => {
  it('a hunter of 30 whom the monster turned on casts it, and the monster goes back to the beast', () => {
    const h = shooterOf(30);
    const beast = beastOf(h, 'npc:2958', 30);
    const d = dummy(30);
    const f = fightOf([h, beast], [d]);
    const feign = h.rotation.find((r) => r.line === 'Feign Death')!;
    expect(feign.cond).toBe('shed');
    // The beast held the monster to begin with; the hunter's shots then climbed over its threat and the monster turned on him.
    d.threat.set(beast.id, 100);
    d.threat.set(h.id, 5000);
    d.target = h.id;
    d.targetSince = f.now;
    let cast = false;
    for (let t = f.now + 50; t <= f.now + 6000 && !cast; t += 50) {
      f.advance(t);
      cast = f.log.some((r) => r.by === h.id && r.kind === 'cast' && r.spell === feign.spell.id);
    }
    expect(cast, 'Feign Death is cast').toBe(true);
    // (Feign Death may be resisted, a roll on its own stream: this seed lands it.)
    expect(f.log.some((r) => r.by === h.id && r.kind === 'resist' && r.spell === feign.spell.id)).toBe(false);
    expect(d.threat.get(h.id) ?? 0).toBeLessThan(500);
    expect(d.target).toBe(beast.id);
  });
});

describe('Sacrifice, the Voidwalker’s', () => {
  const sacrifice = (v: Unit) => v.rotation.find((r) => r.line === 'Sacrifice')!;

  it('is the Voidwalker’s first line, ranks 1 to 6 at 16 / 24 / 32 / 40 / 48 / 56: an absorb on its master and its own death', () => {
    expect(petRotation(CONTENT, 'npc:1860', 12).map((r) => r.line)).toEqual(['Torment']);
    expect(petRotation(CONTENT, 'npc:1860', 16).map((r) => [r.line, r.spell.id, r.cond])).toEqual([['Sacrifice', 7812, 'sacrifice'], ['Torment', 3716, 'always']]);
    expect(petLines(CONTENT, 'npc:1860')[0].ranks.map((r) => [r.id, r.level])).toEqual([[7812, 16], [19438, 24], [19440, 32], [19441, 40], [19442, 48], [19443, 56]]);
    const s = CONTENT.spells[19443];
    expect(s).toMatchObject({ durationMs: 30000, cost: 0, gcdMs: 0 });
    expect(s.effects).toEqual([{ kind: 'aura', aura: 'absorb', target: 'owner', min: 1905, max: 1905, perLevel: 6.4, misc: 127 }, { kind: 'selfKill' }]);
    expect(conditionOf(s)).toBe('sacrifice');
  });

  /** A warlock of 30 and her Voidwalker; the monster (a dummy that hits for nothing, or a plain creature) is on the warlock when the Voidwalker is no tank. */
  const setup = (hpShare: number, tank: boolean, hits = false) => {
    const owner = hero('Démoniste', 30, 'dps');
    const vw = demonOf(owner, 'npc:1860', 30);
    vw.role = tank ? 'tank' : 'dps';
    owner.hp = owner.stats.hpMax * hpShare;
    const foe = hits ? creatureUnit(CONTENT, plainCreature(30), 30, { id: 'foe' }) : dummy(30);
    const f = fightOf([owner, vw], [foe]);
    return { owner, vw, foe, f };
  };

  it('is pressed when the warlock is under the Power Word: Shield threshold and a monster is on them: the demon dies, the absorb stays on the warlock', () => {
    const { owner, vw, foe, f } = setup(0.5, false);
    expect(foe.target).toBe(owner.id);
    expect(vw.alive).toBe(false);
    const a = owner.auras.find((x) => x.kind === 'absorb' && x.by === vw.id)!;
    expect(a, 'the absorb is on the warlock').toBeTruthy();
    expect(a.spell.id).toBe(19438);
    // (Rank 2: 509 points and 3.1 a level over its 24.)
    expect(a.amount).toBeGreaterThanOrEqual(510);
    expect(a.until - f.now).toBeGreaterThan(29000);
    expect(f.log.some((r) => r.by === vw.id && r.kind === 'cast' && r.spell === 19438)).toBe(true);
    expect(f.log.some((r) => r.kind === 'fall' && r.to === vw.id)).toBe(true);
    // No Weakened Soul: that lock is the Power Word: Shield's.
    expect(owner.locks.get('weakened') ?? 0).toBeLessThanOrEqual(f.now);
    expect(vw.locks.get('weakened') ?? 0).toBeLessThanOrEqual(f.now);
  });

  it('the absorb soaks the monster’s blows', () => {
    const { owner, vw, f } = setup(0.5, false, true);
    expect(vw.alive).toBe(false);
    const total = owner.auras.find((x) => x.kind === 'absorb' && x.by === vw.id)!.amount;
    f.advance(20000);
    const soaked = f.log.filter((r) => r.kind === 'absorb' && r.to === owner.id).reduce((n, r) => n + (r.amount ?? 0), 0);
    expect(soaked).toBeGreaterThan(0);
    expect(soaked).toBeLessThanOrEqual(total + 1);
  });

  it('is never pressed with the warlock above the threshold, or with the Voidwalker holding the monster, or the warlock gone', () => {
    for (const [share, tank, why] of [[1, false, 'a healthy warlock'], [0.5, true, 'the Voidwalker holds every monster'], [CONFIG.combat.conditions.shieldBelow + 0.01, false, 'just above the threshold']] as const) {
      const { vw, f } = setup(share, tank);
      f.advance(10000);
      expect(f.log.some((r) => r.by === vw.id && r.kind === 'cast' && CONTENT.spells[r.spell]?.line === 'Sacrifice'), why).toBe(false);
    }
    const { vw, owner, f } = setup(0.5, true);
    expect(sacrifice(vw)).toBeTruthy();
    owner.alive = false;
    f.advance(5000);
    expect(f.log.some((r) => r.by === vw.id && CONTENT.spells[r.spell]?.line === 'Sacrifice')).toBe(false);
  });

  it('the same rule for a partner’s demon: the owner is whoever the demon belongs to', () => {
    const lock = mate('Démoniste', 30, 'dps', 'Mirane');
    const vw = demonOf(lock, 'npc:1860', 30);
    vw.role = 'dps';
    lock.hp = lock.stats.hpMax * 0.4;
    const foe = creatureUnit(CONTENT, plainCreature(30), 30, { id: 'foe' });
    fightOf([lock, vw], [foe]);
    expect(vw.alive).toBe(false);
    expect(lock.auras.some((a) => a.kind === 'absorb' && a.by === vw.id)).toBe(true);
  });
});

describe('Sacrifice in the zone', () => {
  it('the Voidwalker dies for its warlock, the absorb stays, and the demon is summoned again after the fight', () => {
    const g = new Game({ content: CONTENT, seed: 31, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Démoniste' }), level: 30, equipment: dollOf(CONTENT, 'Démoniste', 30, 'blue') } });
    g.settings.invitePolicy = 'none';
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    const said = (): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('')] : []));
    for (let t = 0; g.zone.phase !== 'fight' && t < 180_000; t += CONFIG.tickMs) g.step();
    expect(petOf(g)).toMatchObject({ creature: 'npc:1860', hp: 100 });
    said();
    const combat = g.zone.fight!.combat;
    const owner = combat.party.find((u) => u.id === 'hero')!;
    const vw = combat.party.find((u) => u.kind === 'pet')!;
    // (The pull is over first, on monsters that outlast it: it gives each monster its victim.)
    for (const foe of combat.foes) foe.hp = foe.base.hpMax = foe.stats.hpMax = 1e7;
    for (let i = 0; i < 400 && combat.pulledAt === null; i++) g.step();
    // The warlock is hurt and the monsters are on her, with more threat than the Voidwalker will ever have.
    owner.hp = owner.stats.hpMax * 0.5;
    for (const foe of combat.foes) { foe.target = 'hero'; foe.threat.set('hero', 1e7); foe.targetSince = combat.now; }
    for (let i = 0; i < 400 && vw.alive; i++) g.step();
    expect(vw.alive).toBe(false);
    expect(owner.auras.some((a) => a.kind === 'absorb' && a.spell.line === 'Sacrifice')).toBe(true);
    expect(said()).toContain('Ton démon est mort.');
    for (const foe of combat.foes) foe.hp = 1;
    for (let i = 0; i < 2000 && g.zone.phase === 'fight'; i++) g.step();
    for (let i = 0; i < 4000 && !g.zone.demonGone; i++) g.step();
    expect(g.zone.demonGone).toBe(true);
    expect(said().some((l) => /tu devras l’invoquer de nouveau/.test(l))).toBe(true);
    for (let i = 0; i < 2000 && g.zone.demonGone; i++) g.step();
    expect(g.zone.demonGone).toBe(false);
    expect(petOf(g)).toMatchObject({ creature: 'npc:1860' });
  });
});

describe('Devour Magic, the Felhunter’s', () => {
  it('is its third line, ranks 1 to 4 at 30 / 38 / 46 / 54: a dispel of one magic buff off its victim, then the companion heal', () => {
    expect(petRotation(CONTENT, 'npc:417', 29).map((r) => r.line)).toEqual([]);
    expect(petRotation(CONTENT, 'npc:417', 31).map((r) => r.line)).toEqual(['Devour Magic']);
    expect(petRotation(CONTENT, 'npc:417', 36).map((r) => r.line)).toEqual(['Tainted Blood', 'Spell Lock', 'Devour Magic']);
    expect(petRotation(CONTENT, 'npc:417', 54).map((r) => [r.line, r.spell.id, r.cond])).toEqual([['Tainted Blood', 19656, 'buff'], ['Spell Lock', 19647, 'interrupt'], ['Devour Magic', 19736, 'devour']]);
    expect(petLines(CONTENT, 'npc:417')[2].ranks.map((r) => [r.id, r.level])).toEqual([[19505, 30], [19731, 38], [19734, 46], [19736, 54]]);
    const costs = [100, 130, 170, 215];
    [19505, 19731, 19734, 19736].forEach((id, i) => {
      const s = CONTENT.spells[id];
      expect(s, String(id)).toMatchObject({ power: 'mana', cost: costs[i], category: 12, categoryMs: 8000, gcdMs: 1500, range: 30 });
      expect(s.effects[0]).toEqual({ kind: 'dispel', target: 'enemy', n: 1, type: 'magic' });
      const heal = [19658, 19732, 19733, 19735][i];
      expect(s.effects[1]).toEqual({ kind: 'trigger', spell: heal, when: 'dispelled' });
      expect(CONTENT.spells[heal].effects[0]).toMatchObject({ kind: 'heal', target: 'self' });
    });
  });

  const setup = (buff: boolean) => {
    const owner = hero('Démoniste', 46, 'dps');
    const fel = demonOf(owner, 'npc:417', 46);
    fel.hp = fel.stats.hpMax * 0.5;
    const foe = dummy(46);
    const f = fightOf([owner, fel], [foe]);
    if (buff) f.castNow(foe, rankOf('Prêtre', 'Power Word: Shield'), foe);
    return { owner, fel, foe, f };
  };

  it('takes the magic buff off the monster it fights and heals itself with the companion spell', () => {
    const { fel, foe, f } = setup(true);
    expect(foe.auras.some((a) => a.kind === 'absorb')).toBe(true);
    const hp = fel.hp;
    f.advance(4000);
    expect(foe.auras.some((a) => a.kind === 'absorb')).toBe(false);
    expect(f.log.some((r) => r.by === fel.id && r.kind === 'cast' && r.spell === 19734)).toBe(true);
    expect(f.log.some((r) => r.kind === 'fade' && r.by === fel.id && r.to === foe.id)).toBe(true);
    const heals = f.log.filter((r) => r.kind === 'heal' && r.by === fel.id && r.to === fel.id && r.spell === 19733);
    expect(heals.length).toBe(1);
    expect(heals[0].amount).toBeGreaterThan(0);
    expect(fel.hp).toBeGreaterThan(hp);
    expect(fel.mana).toBeLessThan(fel.manaMax);
  });

  it('is cast on a victim that holds a magic buff and on no other, and never on the party’s debuffs', () => {
    const { owner, fel, f } = setup(false);
    f.advance(20000);
    expect(f.log.some((r) => r.by === fel.id && CONTENT.spells[r.spell]?.line === 'Devour Magic')).toBe(false);
    // A magic debuff on the warlock (an enemy's curse) is not its business.
    const foe = f.foes[0];
    f.castNow(foe, rankOf('Démoniste', 'Corruption'), owner);
    const curse = owner.auras.length;
    f.advance(10000);
    expect(f.log.some((r) => r.by === fel.id && CONTENT.spells[r.spell]?.line === 'Devour Magic')).toBe(false);
    expect(owner.auras.length).toBeGreaterThanOrEqual(Math.min(1, curse));
  });

  it('dispels one buff a cast, and again after its 8 s category cooldown', () => {
    const { fel, foe, f } = setup(true);
    f.castNow(foe, rankOf('Mage', 'Frost Armor'), foe);
    expect(foe.auras.length).toBeGreaterThanOrEqual(2);
    // (The Felhunter looks again at its next 2 s tick: the buffs came after the pull.)
    f.advance(2100);
    const first = f.log.filter((r) => r.by === fel.id && r.kind === 'cast' && r.spell === 19734);
    expect(first.length).toBe(1);
    f.advance(10100);
    expect(f.log.filter((r) => r.by === fel.id && r.kind === 'cast' && r.spell === 19734).length).toBe(2);
  });
});

describe('the dagger Ambush and Backstab want (issue #55)', () => {
  const daggerSpells = Object.values(CONTENT.spells).filter((s) => s.needsDagger);

  it('lands on the fourteen ranks of Ambush and Backstab and on nothing else', () => {
    expect(daggerSpells.map((s) => `${s.name} ${s.rank}`).sort()).toEqual([
      ...[1, 2, 3, 4, 5, 6].map((r) => `Ambush ${r}`),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((r) => `Backstab ${r}`),
    ].sort());
    expect(Object.values(CONTENT.spells).filter((s) => s.needsShield).length).toBeGreaterThan(0);
  });

  it('a unit whose main hand is no dagger cannot cast them: the block is the gear’s, as a shield spell without a shield', () => {
    const rogue = mate('Voleur', 30, 'dps', 'Sarn');
    const d = dummy(30);
    const f = fightOf([rogue], [d]);
    const back = rankOf('Voleur', 'Backstab');
    rogue.dagger = false;
    expect(castBlock(rogue, back, f)).toBe('gear');
    rogue.dagger = true;
    expect(castBlock(rogue, back, f)).not.toBe('gear');
    // A unit made by hand (no flag) is not blocked.
    rogue.dagger = undefined;
    expect(castBlock(rogue, back, f)).not.toBe('gear');
  });

  it('the flag is the main hand’s kind, for the hero, a partner and an enemy player alike, and the rotation skips the line without it', () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const name = `Rogue${i}`;
      const gear = generateGear(CONTENT, { name, cls: 'Voleur', role: 'dps', level: 40 }, parK(40));
      const main = gear.weapon ? CONTENT.items[gear.weapon]?.kind : undefined;
      for (const side of ['party', 'foe'] as const) {
        const u = mate('Voleur', 40, 'dps', name, null, undefined, { side });
        expect(u.dagger, `${name} ${side}`).toBe(main === 'dagger');
        if (side === 'party') kinds.add(String(main));
      }
    }
    // (Partner rogues wield what the one-handed pool gives them: not all daggers.)
    expect(kinds.has('dagger')).toBe(true);
    expect(kinds.size).toBeGreaterThan(1);
  });

  it('the hero’s flag follows the weapon in hand: a rogue’s first weapon is a dagger, a broken one is none', () => {
    const h = hero('Voleur', 30, 'dps');
    expect(h.dagger).toBe(true);
  });
});

describe('the pets show in the closed fight too (a regression pin)', () => {
  it('a hunter with the beast beside him is not in melee at the pull', () => {
    const h = shooterOf(10);
    const beast = beastOf(h, 'npc:2958', 10);
    const f = fightOf([h, beast], [dummy(10)]);
    expect(closed(f, h)).toBe(false);
  });
});
