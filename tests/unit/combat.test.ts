import { describe, expect, it } from 'vitest';
import type { ClassLook } from '../../src/assets/types.ts';
import type { ActorSpec } from '../../src/render/actor.ts';
import { Choreo, flightMsOf, LAG_MS, SWAY_PX, swayOf, type FightFrame, type FightIn, type Fighter, type Impact } from '../../src/render/combat.ts';
import type { CombatRecord } from '../../src/sim/combat/types.ts';
import type { Mate } from '../../src/sim/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { W } from '../../src/render/stage.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The fight choreography is a player of the engine's records (render/combat.ts): a scripted list of records produces the
 * expected pictures: the blow lands LAG_MS after its record (its wind-up first), a kill falls the monster it killed, a heal
 * flies as a beam and pops its green number, what hit nothing says a word, and the bars follow the engine's life one blow at
 * a time.
 */

const look = (attack: ClassLook['attack'], school: ClassLook['school']): ClassLook => ({ armor: 'cloth', head: 'none', trim: '#888888', attack, school });
const mate = (name: string, role: Mate['role'], over: Partial<Mate> = {}): Mate =>
  ({ name, cls: name, race: 'humain', gender: 'm', role, traits: [], known: [], hp: 100, mana: 100, ...over }) as Mate;
const spec = (id: string, l: ClassLook): ActorSpec => ({ id, race: 'humain', gender: 'm', col: '#888888', look: l });

/** The spells of the real world the scripts use: a mage's Fireball (a timed cast), a priest's Lesser Heal, a warrior's Heroic Strike. */
const FIREBALL = 133;
const LESSER_HEAL = 2050;
const HEROIC = 78;
const SHADOW_BOLT = 686;
const DRAIN_LIFE = 689;
const CORRUPTION = 172;
const SEARING_PAIN = 5676;
const DEATH_COIL = 6789;
const FLAMESTRIKE = 2120;
const CONSECRATION = 26573;
const ARCANE_SHOT = 3044;
const SEAL_PROC = 20154;

/** The mage's casting hand (x) in the trio, where a missile leaves from. */
const HAND_X = 177;
/** How long the trio's mage's missile of `spell` flies to a monster standing at x (ms): its distance at the spell's speed. */
const flight = (spell: number, x: number): number => flightMsOf(x - HAND_X, CONTENT.spells[spell].speed!);

/** A unit's life, as the engine would hold it: the script moves it when it pushes a record. */
type Life = Record<string, { hp: number; max: number }>;

/** A tank, the hero (a mage) and a healer against a pack of two, with a harness that plays records and steps the frames. */
function trio() {
  const tank = mate('Bouclidur', 'tank');
  const hero = mate('Toi', 'dps', { me: true });
  const healer = mate('Lumière', 'heal');
  const party: Fighter[] = [
    { mate: tank, spec: spec('Guerrier', look('melee', 'physical')), home: 190, feet: 144, spells: [] },
    { mate: hero, spec: spec('Mage', look('cast', 'frost')), home: 168, feet: 140, spells: [] },
    { mate: healer, spec: spec('Prêtre', look('cast', 'holy')), home: 146, feet: 146, spells: [] },
  ];
  const foes: Array<[number, number]> = [[216, 144], [236, 139]];
  const life: Life = { 'm:Bouclidur': { hp: 300, max: 300 }, hero: { hp: 200, max: 200 }, 'm:Lumière': { hp: 180, max: 180 }, foe0: { hp: 100, max: 100 }, foe1: { hp: 100, max: 100 } };
  const id = {};
  const records: CombatRecord[] = [];
  let cursor = 0;
  const rec = (r: Partial<CombatRecord> & Pick<CombatRecord, 't' | 'kind' | 'by' | 'to'>): CombatRecord => {
    const full: CombatRecord = { spell: 0, school: 'physical', ...r };
    records.push(full);
    return full;
  };
  const base = (t: number, over: Partial<FightIn> = {}): FightIn => {
    const fresh = records.slice(cursor);
    cursor = records.length;
    return {
      id,
      t,
      after: 0,
      party,
      foes,
      records: fresh,
      seq: cursor,
      units: new Map([['m:Bouclidur', tank], ['hero', hero], ['m:Lumière', healer]]),
      foeUnits: new Map([['foe0', 0], ['foe1', 1]]),
      hp: (u) => life[u] ?? null,
      spell: (n) => CONTENT.spells[n],
      slotOf: (n) => (n === FIREBALL ? 0 : n === HEROIC ? 3 : null),
      leeroy: null,
      afk: null,
      big: false,
      ...over,
    };
  };
  return { tank, hero, healer, party, foes, life, rec, base, choreo: new Choreo(), records };
}

/** The frames of a stretch of fight time, every 16 ms (60 a second), with what landed on each. */
function play(h: ReturnType<typeof trio>, from: number, to: number, over: Partial<FightIn> = {}): Array<{ t: number; frame: FightFrame }> {
  const out: Array<{ t: number; frame: FightFrame }> = [];
  for (let t = from; t <= to; t += 16) out.push({ t, frame: h.choreo.step(h.base(t, over)) });
  return out;
}

const impacts = (fr: ReadonlyArray<{ frame: FightFrame }>): Impact[] => fr.flatMap((f) => f.frame.impacts);

describe('the choreography plays the engine’s records', () => {
  it('replays the same pictures for the same records', () => {
    const run = () => {
      const h = trio();
      h.rec({ t: 300, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 31 });
      h.rec({ t: 900, kind: 'crit', by: 'hero', to: 'foe0', amount: 120, spell: FIREBALL, school: 'fire' });
      h.rec({ t: 1100, kind: 'hit', by: 'foe0', to: 'm:Bouclidur', amount: 22 });
      return impacts(play(h, 0, 3000)).map((b) => [b.kind, b.amount, b.crit, b.kill, b.x, b.y, b.school, b.by?.name, b.to?.name, b.word]);
    };
    expect(run()).toEqual(run());
    expect(run()).toHaveLength(3);
  });

  it('a blow lands LAG_MS after its record, the wind-up first, then the strike', () => {
    const h = trio();
    h.rec({ t: 1000, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 41 });
    const fr = play(h, 0, 1600);
    const at = (t: number) => fr.find((f) => f.t >= t)!.frame;
    // Nothing before the lag is up; the number pops once, at the foe, as the record said.
    expect(impacts(fr.filter((f) => f.t < 1000 + LAG_MS))).toHaveLength(0);
    const landed = impacts(fr);
    expect(landed).toHaveLength(1);
    expect(landed[0]).toMatchObject({ kind: 'hit', amount: 41, crit: false, kill: false, x: 216, power: 0 });
    expect(landed[0].by).toBe(h.tank);
    // The tank winds up first and strikes as the blow lands.
    expect(at(1100).acts.get(h.tank)!.pose).toBe('windup');
    expect(at(1000 + LAG_MS + 20).acts.get(h.tank)!.pose).toBe('strike');
    expect(at(1600).acts.get(h.tank)!.pose).not.toBe('strike');
    // The monster flashes when it is struck.
    expect(at(1000 + LAG_MS + 20).foes[0].hit).toBe(true);
  });

  it('a crit pops big, and a kill falls the monster it killed on that very blow', () => {
    const h = trio();
    h.life.foe1.hp = 0;
    h.rec({ t: 500, kind: 'crit', by: 'hero', to: 'foe1', amount: 140, spell: FIREBALL, school: 'fire' });
    h.rec({ t: 500, kind: 'kill', by: 'hero', to: 'foe1', school: 'physical' });
    const fr = play(h, 0, 1500);
    const blows = impacts(fr);
    expect(blows).toHaveLength(1);
    expect(blows[0]).toMatchObject({ kind: 'hit', amount: 140, crit: true, kill: true, power: 2, school: 'fire' });
    expect(blows[0].x).toBe(236);
    // It stood until the missile landed (its flight to the far monster, longer than the lag), then fell; the other one stands and is the front.
    const land = 500 + flight(FIREBALL, 236);
    expect(land).toBeGreaterThan(500 + LAG_MS);
    const before = fr.find((f) => f.t >= land - 20)!.frame;
    expect(before.foes[1].alive).toBe(true);
    const after = fr.find((f) => f.t >= land + 100)!.frame;
    expect(after.foes[1].alive).toBe(false);
    expect(after.foes[1].since).toBeGreaterThanOrEqual(0);
    expect(after.foes[0].alive).toBe(true);
    expect(h.choreo.front).toEqual({ i: 0, hp: 1, morph: null, unseen: false });
  });

  it('a boss’s fall lands hardest', () => {
    const h = trio();
    h.rec({ t: 200, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 9 });
    h.rec({ t: 200, kind: 'kill', by: 'm:Bouclidur', to: 'foe0' });
    expect(impacts(play(h, 0, 800, { big: true }))[0]).toMatchObject({ kill: true, power: 3 });
  });

  it('a heal flies as a beam from the healer to its target and pops its green number', () => {
    const h = trio();
    h.rec({ t: 400, kind: 'heal', by: 'm:Lumière', to: 'm:Bouclidur', amount: 80, over: 20, spell: LESSER_HEAL, school: 'holy' });
    const fr = play(h, 0, 1200);
    const beams = fr.filter((f) => f.frame.links.length);
    expect(beams.length).toBeGreaterThan(5);
    const b = beams[Math.floor(beams.length / 2)].frame.links[0];
    expect(b.flow).toBe(1);
    expect(b.x1).toBe(201);
    expect(b.x0).toBeLessThan(b.x1);
    expect(beams.every((f) => f.t >= 400 && f.t <= 400 + LAG_MS)).toBe(true);
    const heals = impacts(fr);
    expect(heals).toHaveLength(1);
    expect(heals[0]).toMatchObject({ kind: 'heal', amount: 80, school: 'holy' });
    expect(heals[0].to).toBe(h.tank);
    // The healer casts while it flies.
    expect(fr.find((f) => f.t >= 500)!.frame.acts.get(h.healer)!.pose).toBe('heal');
  });

  it('a self-heal has no beam, and an overheal alone pops nothing', () => {
    const h = trio();
    h.rec({ t: 100, kind: 'heal', by: 'm:Lumière', to: 'm:Lumière', amount: 30, over: 0, spell: LESSER_HEAL, school: 'holy' });
    h.rec({ t: 600, kind: 'heal', by: 'm:Lumière', to: 'm:Bouclidur', amount: 0, over: 50, spell: LESSER_HEAL, school: 'holy' });
    const fr = play(h, 0, 1400);
    expect(fr.some((f) => f.t < 400 && f.frame.links.length)).toBe(false);
    const heals = impacts(fr);
    expect(heals).toHaveLength(1);
    expect(heals[0].to).toBe(h.healer);
  });

  it('what hit nothing says a grey word where it would have landed', () => {
    const h = trio();
    h.rec({ t: 100, kind: 'miss', by: 'm:Bouclidur', to: 'foe0' });
    h.rec({ t: 300, kind: 'dodge', by: 'm:Bouclidur', to: 'foe1' });
    h.rec({ t: 500, kind: 'parry', by: 'foe0', to: 'm:Bouclidur' });
    h.rec({ t: 700, kind: 'resist', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' });
    h.rec({ t: 900, kind: 'absorb', by: 'foe0', to: 'm:Bouclidur', amount: 12 });
    h.rec({ t: 1100, kind: 'block', by: 'foe1', to: 'm:Bouclidur', amount: 0 });
    const words = impacts(play(h, 0, 2000));
    // The resisted Fireball's word lands with its missile, after its flight (later than the absorb's lag).
    expect(700 + flight(FIREBALL, 216)).toBeGreaterThan(900 + LAG_MS);
    expect(words.map((b) => [b.kind, b.word, b.amount])).toEqual([
      ['word', 'Raté', 0], ['word', 'Esquive', 0], ['word', 'Parade', 0], ['word', 'Absorbé', 0], ['word', 'Résiste', 0], ['word', 'Bloqué', 0],
    ]);
    // On a monster at its place, on a teammate at their chest.
    expect(words[0].x).toBe(216);
    expect(words[1].x).toBe(236);
    expect(words[2].to).toBe(h.tank);
    expect(words[2].x).toBe(201);
  });

  it('a blow taken pops red on the one struck, who flinches; a monster swings for it', () => {
    const h = trio();
    h.rec({ t: 800, kind: 'hit', by: 'foe0', to: 'm:Bouclidur', amount: 70 });
    const fr = play(h, 0, 1400);
    const taken = impacts(fr);
    expect(taken).toHaveLength(1);
    expect(taken[0]).toMatchObject({ kind: 'taken', amount: 70, to: h.tank, power: 1 });
    // The monster is mid-swing while the blow is on its way, not before.
    expect(fr.find((f) => f.t >= 900)!.frame.foes[0].attacking).toBe(true);
    expect(fr.find((f) => f.t >= 700)!.frame.foes[0].attacking).toBe(false);
    expect(fr.find((f) => f.t >= 800 + LAG_MS + 30)!.frame.acts.get(h.tank)!.pose).toBe('hit');
  });

  it('a tick of a damage over time is a small number: no kill, no swing', () => {
    const h = trio();
    h.rec({ t: 200, kind: 'periodic', by: 'hero', to: 'foe0', amount: 6, school: 'fire', spell: FIREBALL });
    const [tick] = impacts(play(h, 0, 800));
    expect(tick).toMatchObject({ kind: 'hit', amount: 6, tick: true });
  });

  it('a timed cast is drawn from its start to its end, then its bolt flies', () => {
    const h = trio();
    h.rec({ t: 200, kind: 'cast', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' });
    h.rec({ t: 1700, kind: 'hit', by: 'hero', to: 'foe0', amount: 90, spell: FIREBALL, school: 'fire' });
    const fly = flight(FIREBALL, 216);
    const fr = play(h, 0, 1700 + fly + 500);
    const pose = (t: number) => fr.find((f) => f.t >= t)!.frame.acts.get(h.hero)!;
    expect(pose(100).pose).toBe('ready');
    expect(pose(900)).toMatchObject({ pose: 'cast', school: 'fire' });
    expect(pose(1650).pose).toBe('cast');
    // The bolt leaves as the record comes and flies its distance at Fireball's speed, from the hero toward the monster.
    const bolts = fr.filter((f) => f.frame.bolts.length);
    expect(bolts.length).toBeGreaterThan(5);
    expect(bolts.every((f) => f.t >= 1700 && f.t <= 1700 + fly)).toBe(true);
    expect(bolts.at(-1)!.t).toBeGreaterThan(1700 + fly - 40);
    expect(bolts[0].frame.bolts[0]).toMatchObject({ fx: { family: 'bolt', school: 'fire', shape: 'orb' }, x1: 212 });
    expect(impacts(fr)).toHaveLength(1);
    expect(pose(1700 + fly + 400).pose).toBe('ready');
  });

  it('a missile flies over the lag after its record, from the hero toward the monster', () => {
    const h = trio();
    const ms = CONTENT.spells[SHADOW_BOLT].castMs;
    h.party[1].spec = spec('Démoniste', look('cast', 'shadow'));
    h.rec({ t: 200, kind: 'cast', by: 'hero', to: 'foe0', spell: SHADOW_BOLT, school: 'shadow' });
    h.rec({ t: 200 + ms, kind: 'hit', by: 'hero', to: 'foe0', amount: 90, spell: SHADOW_BOLT, school: 'shadow' });
    const fly = flight(SHADOW_BOLT, 216);
    const fr = play(h, 0, 200 + ms + fly + 400);
    const bolts = fr.filter((f) => f.frame.bolts.length);
    expect(bolts.length).toBeGreaterThan(5);
    expect(bolts.every((f) => f.t >= 200 + ms && f.t <= 200 + ms + fly)).toBe(true);
    expect(bolts[0].frame.bolts[0]).toMatchObject({ fx: { family: 'bolt', shape: 'wisp', school: 'shadow' }, x1: 212 });
    expect(impacts(fr)).toHaveLength(1);
  });

  it('a channel links the target to the caster for its whole length, and its leech heals pop numbers without a beam or a pose', () => {
    const h = trio();
    h.party[1].spec = spec('Démoniste', look('cast', 'shadow'));
    const ch = CONTENT.spells[DRAIN_LIFE].channelMs!;
    expect(ch).toBeGreaterThan(0);
    h.rec({ t: 1000, kind: 'cast', by: 'hero', to: 'foe0', spell: DRAIN_LIFE, school: 'shadow' });
    let ticks = 0;
    for (let at = 2000; at <= 1000 + ch; at += 1000) {
      h.rec({ t: at, kind: 'periodic', by: 'hero', to: 'foe0', amount: 12, spell: DRAIN_LIFE, school: 'shadow' });
      h.rec({ t: at, kind: 'heal', by: 'hero', to: 'hero', amount: 8, spell: DRAIN_LIFE, school: 'shadow' });
      ticks++;
    }
    const fr = play(h, 0, 1000 + ch + 1200);
    const linked = fr.filter((f) => f.frame.links.length);
    expect(linked.every((f) => f.t >= 1000 && f.t <= 1000 + ch)).toBe(true);
    expect(linked[0].t).toBeLessThan(1100);
    expect(linked.at(-1)!.t).toBeGreaterThan(1000 + ch - 100);
    expect(linked.every((f) => f.frame.links.length === 1 && f.frame.links[0].flow === -1)).toBe(true);
    // From the hand to the monster's chest.
    expect(linked[3].frame.links[0]).toMatchObject({ x0: 177, y0: 128, x1: 216, y1: 131 });
    // The warlock stays in the cast pose through the ticks.
    const cast = fr.filter((f) => f.t >= 1100 && f.t < 1000 + ch).map((f) => f.frame.acts.get(h.hero)!.pose);
    expect(cast.every((p) => p === 'cast')).toBe(true);
    const heals = impacts(fr).filter((b) => b.kind === 'heal');
    expect(heals).toHaveLength(ticks);
    expect(heals[0]).toMatchObject({ amount: 8, to: h.hero });
  });

  it('a debuff lands once when its cast ends, and a gain with no cast draws nothing', () => {
    const h = trio();
    h.party[1].spec = spec('Démoniste', look('cast', 'shadow'));
    const ms = CONTENT.spells[CORRUPTION].castMs;
    h.rec({ t: 500, kind: 'cast', by: 'hero', to: 'foe0', spell: CORRUPTION, school: 'shadow' });
    h.rec({ t: 500 + ms, kind: 'gain', by: 'hero', to: 'foe0', spell: CORRUPTION, school: 'shadow' });
    h.rec({ t: 9000, kind: 'gain', by: 'hero', to: 'foe1', spell: CORRUPTION, school: 'shadow' });
    const fr = play(h, 0, 9800);
    const landing = fr.filter((f) => f.frame.flashes.some((s) => s.kind === 'landing'));
    expect(landing.length).toBeGreaterThan(2);
    expect(landing.every((f) => f.t >= 500 + ms + LAG_MS && f.t < 500 + ms + LAG_MS + 520)).toBe(true);
    expect(landing[0].frame.flashes.find((s) => s.kind === 'landing')).toMatchObject({ x: 216, fx: { family: 'afflict' } });
    // The cast's own flash leaves the hand as it ends; a gain pops no number.
    expect(fr.some((f) => f.frame.flashes.some((s) => s.kind === 'release'))).toBe(true);
    expect(impacts(fr)).toHaveLength(0);
    expect(fr.filter((f) => f.t >= 9000).some((f) => f.frame.flashes.some((s) => s.kind === 'landing'))).toBe(false);
  });

  it('Searing Pain flies nothing: a flash at the hand, then one on the monster', () => {
    const h = trio();
    h.party[1].spec = spec('Démoniste', look('cast', 'shadow'));
    h.rec({ t: 500, kind: 'hit', by: 'hero', to: 'foe0', amount: 40, spell: SEARING_PAIN, school: 'fire' });
    const fr = play(h, 0, 1200);
    expect(fr.some((f) => f.frame.bolts.length)).toBe(false);
    const first = (kind: string) => fr.find((f) => f.frame.flashes.some((s) => s.kind === kind))!.t;
    expect(first('release')).toBeLessThan(first('impact'));
    expect(first('release')).toBeGreaterThanOrEqual(500);
    expect(first('impact')).toBeGreaterThanOrEqual(500 + LAG_MS);
  });

  it('Death Coil flies a bolt and its motes fly back to the caster', () => {
    const h = trio();
    h.party[1].spec = spec('Démoniste', look('cast', 'shadow'));
    h.rec({ t: 500, kind: 'hit', by: 'hero', to: 'foe0', amount: 60, spell: DEATH_COIL, school: 'shadow' });
    const fr = play(h, 0, 1200);
    expect(fr.some((f) => f.frame.bolts.length)).toBe(true);
    const back = fr.filter((f) => f.frame.flashes.some((s) => s.kind === 'return'));
    expect(back.length).toBeGreaterThan(5);
    expect(back[0].t).toBeGreaterThanOrEqual(500 + LAG_MS);
    expect(back[0].frame.flashes.find((s) => s.kind === 'return')).toMatchObject({ x: 216, y: 131, x1: 177, y1: 128 });
  });

  it('Flamestrike, a cast with aoe damage and a dot, draws one rain over the pack', () => {
    const h = trio();
    const t = 900;
    h.rec({ t: 200, kind: 'cast', by: 'hero', to: 'foe0', spell: FLAMESTRIKE, school: 'fire' });
    h.rec({ t, kind: 'hit', by: 'hero', to: 'foe0', amount: 50, spell: FLAMESTRIKE, school: 'fire' });
    h.rec({ t, kind: 'hit', by: 'hero', to: 'foe1', amount: 50, spell: FLAMESTRIKE, school: 'fire' });
    const fr = play(h, 0, t + LAG_MS + 1000);
    const rain = fr.filter((f) => f.frame.areas.some((a) => a.fx.family === 'rain'));
    expect(rain.length).toBeGreaterThan(5);
    expect(rain.every((f) => f.t >= t + LAG_MS - 60 - 16 && f.t < t + LAG_MS + 700)).toBe(true);
    expect(rain[0].t).toBeLessThanOrEqual(t + LAG_MS - 60 + 16);
    const a = rain[Math.floor(rain.length / 2)].frame.areas.find((x) => x.fx.family === 'rain')!;
    expect(Math.abs(a.x - 226)).toBeLessThanOrEqual(20);
    expect(a.w).toBeGreaterThanOrEqual(28);
    // The two blows of one cast are one area.
    expect(rain.every((f) => f.frame.areas.filter((x) => x.fx.family === 'rain').length === 1)).toBe(true);
  });

  it('Consecration, an instant cast that only puts a dot on the pack, draws a rain and no impact', () => {
    const h = trio();
    h.rec({ t: 400, kind: 'cast', by: 'hero', to: 'foe0', spell: CONSECRATION, school: 'holy' });
    const fr = play(h, 0, 2000);
    const rain = fr.filter((f) => f.frame.areas.some((a) => a.fx.family === 'rain'));
    expect(rain.length).toBeGreaterThan(5);
    expect(rain.every((f) => f.t >= 400 + LAG_MS - 60 - 16 && f.t < 400 + LAG_MS + 900)).toBe(true);
    expect(impacts(fr)).toHaveLength(0);
    // It is the caster's own ground, wide: centred on the paladin (not over the pack), 120 px across (the owner, 2026-11-25).
    const a = rain[0].frame.areas.find((x) => x.fx.family === 'rain')!;
    expect(a.w).toBe(120);
    expect(a.x).toBeLessThan(200);
  });

  it('an interrupt turns a white star over the one it stopped', () => {
    const h = trio();
    h.rec({ t: 300, kind: 'interrupt', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' });
    const fr = play(h, 0, 900);
    const stars = fr.filter((f) => f.frame.flashes.some((s) => s.kind === 'star'));
    expect(stars.length).toBeGreaterThan(2);
    expect(stars[0].t).toBeGreaterThanOrEqual(300 + LAG_MS);
    expect(stars[0].frame.flashes.find((s) => s.kind === 'star')).toMatchObject({ x: 216, y: 122 });
    expect(impacts(fr)).toHaveLength(0);
  });

  it('a seal’s proc changes no pose and flies nothing: a flash on the target', () => {
    const h = trio();
    h.rec({ t: 800, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 14, spell: SEAL_PROC, school: 'holy' });
    const fr = play(h, 0, 1400);
    expect(fr.filter((f) => f.t >= 600).every((f) => ['ready', 'hit'].includes(f.frame.acts.get(h.tank)!.pose))).toBe(true);
    expect(fr.some((f) => f.frame.bolts.length)).toBe(false);
    expect(fr.some((f) => f.frame.flashes.some((s) => s.kind === 'impact'))).toBe(true);
    expect(impacts(fr)).toHaveLength(1);
  });

  it('the plain swing of a melee is a physical slash', () => {
    const h = trio();
    h.rec({ t: 800, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 14 });
    const fr = play(h, 0, 1400);
    const act = fr.find((f) => f.t >= 900)!.frame.acts.get(h.tank)!;
    expect(act.pose).toBe('windup');
    expect(act.school).toBe('physical');
    expect(act.fx).toMatchObject({ family: 'slash', school: 'physical' });
  });

  it('a hunter’s shot holds its draw until the arrow leaves, then flies it over the end of the lag', () => {
    const h = trio();
    h.party[0].spec = spec('Chasseur', look('shoot', 'physical'));
    h.rec({ t: 1000, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 30, spell: ARCANE_SHOT, school: 'arcane' });
    const fr = play(h, 0, 1600);
    const at = (t: number) => fr.find((f) => f.t >= t)!.frame.acts.get(h.tank)!;
    expect(at(1050)).toMatchObject({ pose: 'shoot', frame: 0 });
    expect(at(1180)).toMatchObject({ pose: 'shoot', frame: 1 });
    const bolts = fr.filter((f) => f.frame.bolts.length);
    expect(bolts[0].t).toBeGreaterThanOrEqual(1000 + LAG_MS - 150);
    expect(bolts[0].t).toBeLessThan(1000 + LAG_MS - 150 + 32);
    expect(bolts[0].frame.bolts[0].fx).toMatchObject({ family: 'shot', shape: 'arrow' });
    expect(impacts(fr)).toHaveLength(1);
  });

  it('a mage’s wand shot points from where he stands (the cast pose, no lunge) and flies a small bolt of the wand’s school', () => {
    const h = trio();
    h.rec({ t: 1000, kind: 'hit', by: 'hero', to: 'foe0', amount: 30, school: 'fire' });
    const fr = play(h, 0, 1600);
    const poses = new Set(fr.map((f) => f.frame.acts.get(h.hero)?.pose));
    expect(poses.has('cast')).toBe(true);
    expect(poses.has('windup')).toBe(false);
    expect(poses.has('strike')).toBe(false);
    // (He never leaves his place: the shot is a pose and a flight, not a run to the monster.)
    expect(new Set(fr.map((f) => f.frame.acts.get(h.hero)?.x)).size).toBe(1);
    const bolts = fr.filter((f) => f.frame.bolts.length);
    expect(bolts[0].t).toBeGreaterThanOrEqual(1000 + LAG_MS - 150);
    expect(bolts[0].t).toBeLessThan(1000 + LAG_MS - 150 + 32);
    expect(bolts[0].frame.bolts[0].fx).toMatchObject({ family: 'bolt', school: 'fire', shape: 'orb', flightMs: 150 });
    expect(impacts(fr)).toHaveLength(1);
  });

  it('the hero’s casts and blows press their bar slots, nobody else’s', () => {
    const h = trio();
    h.rec({ t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' });
    h.rec({ t: 300, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 9, spell: HEROIC });
    h.rec({ t: 500, kind: 'hit', by: 'hero', to: 'foe0', amount: 9, spell: HEROIC });
    h.rec({ t: 700, kind: 'hit', by: 'hero', to: 'foe0', amount: 9 });
    const presses = play(h, 0, 1200).flatMap((f) => f.frame.presses);
    expect(presses).toEqual([0, 3]);
  });

  it('a fallen member lies down when their fall lands, and their bar was the engine’s until then', () => {
    const h = trio();
    h.life['m:Bouclidur'].hp = 0;
    h.rec({ t: 600, kind: 'crit', by: 'foe0', to: 'm:Bouclidur', amount: 55 });
    h.rec({ t: 600, kind: 'fall', by: 'foe0', to: 'm:Bouclidur' });
    // The blow is still on its way: the bar shows the life the engine had before it, and they stand.
    const before = play(h, 0, 700).at(-1)!.frame;
    expect(h.choreo.shownHp(h.tank)).toBeCloseTo((100 * 55) / 300, 5);
    expect(before.acts.get(h.tank)!.pose).not.toBe('lying');
    const fall = play(h, 716, 1200);
    const after = fall.at(-1)!.frame;
    expect(h.choreo.shownHp(h.tank)).toBe(0);
    expect(after.acts.get(h.tank)).toMatchObject({ pose: 'lying', frame: 0, x: 190 });
    // Their fall's clock starts as it lands (the scene plays the Death row from it): a frame's time on from the first lying frame.
    const first = fall.find((f) => f.frame.acts.get(h.tank)!.pose === 'lying')!;
    expect(first.frame.acts.get(h.tank)!.since).toBeLessThan(16);
    expect(after.acts.get(h.tank)!.since).toBe(first.frame.acts.get(h.tank)!.since! + fall.at(-1)!.t - first.t);
    // A fallen member never strikes again.
    h.rec({ t: 1300, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 20 });
    expect(play(h, 1200, 1800).every((f) => f.frame.acts.get(h.tank)!.pose === 'lying')).toBe(true);
  });

  it('a battle rez lights the body over its cast, then the fallen stands', () => {
    const h = trio();
    const REBIRTH = 20484;
    h.life['m:Bouclidur'].hp = 0;
    h.rec({ t: 200, kind: 'fall', by: 'foe0', to: 'm:Bouclidur' });
    h.rec({ t: 600, kind: 'cast', by: 'm:Lumière', to: 'm:Bouclidur', spell: REBIRTH, school: 'nature' });
    const lying = play(h, 0, 1000).at(-1)!.frame;
    expect(lying.acts.get(h.tank)!.pose).toBe('lying');
    expect(lying.rezzing).toEqual([h.tank]);
    // The healer's pose over the cast, not a blow's.
    expect(lying.acts.get(h.healer)!.pose).toBe('heal');
    h.life['m:Bouclidur'].hp = 150;
    h.rec({ t: 2600, kind: 'rez', by: 'm:Lumière', to: 'm:Bouclidur', spell: REBIRTH, school: 'nature', amount: 150 });
    const after = play(h, 1016, 3000).at(-1)!.frame;
    expect(after.rezzing).toEqual([]);
    expect(after.acts.get(h.tank)!.pose).not.toBe('lying');
    expect(h.choreo.shownHp(h.tank)).toBe(50);
  });

  it('the bars step with the blows and stay within one blow of the engine’s life', () => {
    const h = trio();
    const blows = [[400, 40], [1300, 25], [2600, 60]] as const;
    let hp = 300;
    const shown: number[] = [];
    for (let t = 0; t <= 4000; t += 16) {
      for (const [at, dmg] of blows) {
        if (t === Math.round(at / 16) * 16) {
          hp -= dmg;
          h.life['m:Bouclidur'].hp = hp;
          h.rec({ t, kind: 'hit', by: 'foe0', to: 'm:Bouclidur', amount: dmg });
        }
      }
      h.choreo.step(h.base(t));
      const s = (h.choreo.shownHp(h.tank)! * 300) / 100;
      shown.push(s);
      // Never above the engine's life by more than the blows still on their way, and never under it.
      expect(s).toBeGreaterThanOrEqual(hp - 1e-6);
      expect(s - hp).toBeLessThanOrEqual(60 + 1e-6);
    }
    // It changed three times (as the blows landed), not every frame.
    expect(shown.filter((v, i) => i > 0 && v !== shown[i - 1]).length).toBeLessThanOrEqual(6);
    expect(shown.at(-1)).toBeCloseTo(175, 5);
    // The monsters' bar is the same: the life they have plus what is on its way.
    h.life.foe0.hp = 40;
    h.rec({ t: 4100, kind: 'hit', by: 'hero', to: 'foe0', amount: 60, spell: FIREBALL, school: 'fire' });
    expect(h.choreo.step(h.base(4100)).foes[0].hp).toBeCloseTo(1, 5);
    expect(h.choreo.step(h.base(4100 + LAG_MS + 16)).foes[0].hp).toBeCloseTo(1, 5);
    expect(h.choreo.step(h.base(4100 + flight(FIREBALL, 216) + 16)).foes[0].hp).toBeCloseTo(0.4, 5);
    // Between fights, the bars are the sim's again.
    h.choreo.idle();
    expect(h.choreo.shownHp(h.tank)).toBeNull();
    expect(h.choreo.front).toBeNull();
  });

  it('a heal raises the bar when it lands, not before', () => {
    const h = trio();
    h.life['m:Bouclidur'].hp = 150;
    h.choreo.step(h.base(0));
    expect(h.choreo.shownHp(h.tank)).toBeCloseTo(50, 5);
    h.life['m:Bouclidur'].hp = 230;
    h.rec({ t: 100, kind: 'heal', by: 'm:Lumière', to: 'm:Bouclidur', amount: 80, spell: LESSER_HEAL, school: 'holy' });
    h.choreo.step(h.base(116));
    expect(h.choreo.shownHp(h.tank)).toBeCloseTo(50, 5);
    h.choreo.step(h.base(100 + LAG_MS + 16));
    expect(h.choreo.shownHp(h.tank)).toBeCloseTo((100 * 230) / 300, 5);
  });

  it('a long jump (a hidden tab) skips the pictures but not who fell', () => {
    const h = trio();
    h.rec({ t: 200, kind: 'hit', by: 'hero', to: 'foe0', amount: 100, spell: FIREBALL, school: 'fire' });
    h.rec({ t: 200, kind: 'kill', by: 'hero', to: 'foe0' });
    h.choreo.step(h.base(0));
    const fr = h.choreo.step(h.base(6000));
    expect(fr.impacts).toHaveLength(0);
    expect(fr.foes[0].alive).toBe(false);
    expect(fr.foes[1].alive).toBe(true);
  });

  it('the won fight takes its last monsters down even with no log to say it', () => {
    const h = trio();
    h.choreo.step(h.base(0));
    const fr = h.choreo.step(h.base(3000, { after: 0.7 }));
    expect(fr.foes.every((f) => !f.alive)).toBe(true);
    // The melee walks back from the monsters.
    expect(fr.acts.get(h.tank)!.pose).toBe('ready');
  });

  it('the killing blow of a won fight lands after the win: its number pops, the bar drops from where it was, then the melee walk back', () => {
    const h = trio();
    h.life.foe0.hp = 30;
    h.life.foe1.hp = 0;
    play(h, 0, 480);
    const contact = h.choreo.step(h.base(496)).acts.get(h.tank)!.x;
    // A one-shot: the engine is at 0 and the blow says what went past its life.
    h.life.foe0.hp = 0;
    h.rec({ t: 500, kind: 'crit', by: 'hero', to: 'foe0', amount: 140, over: 110, spell: FIREBALL, school: 'fire' });
    h.rec({ t: 500, kind: 'kill', by: 'hero', to: 'foe0' });
    // The fight's clock runs on past the win (the zone's die phase, 400 ms, `after` counting it), and past that while the
    // missile is still in the air (zone-scene.ts drainTail): Fireball's flight to the monster is longer than the die phase.
    const fly = flight(FIREBALL, 216);
    expect(fly).toBeGreaterThan(400);
    const fr: Array<{ t: number; frame: FightFrame }> = [];
    for (let t = 512; t <= 500 + fly + 400; t += 16) {
      fr.push({ t, frame: h.choreo.step(h.base(t, { after: Math.min(1, (t - 500) / 400) })) });
      // The choreography says when it is still waiting for something in the air, and when all has landed.
      if (t === 512) expect(h.choreo.busy()).toBe(true);
    }
    expect(h.choreo.busy()).toBe(false);
    const blows = impacts(fr);
    expect(blows).toHaveLength(1);
    expect(blows[0]).toMatchObject({ amount: 140, crit: true, kill: true });
    const before = fr.filter((f) => f.t < 500 + fly);
    // Until it lands, the monster stands with the life it had (not the overkill on top), and the melee holds its place.
    for (const f of before) {
      expect(f.frame.foes[0].alive).toBe(true);
      expect(f.frame.foes[0].hp).toBeCloseTo(0.3, 5);
      expect(f.frame.acts.get(h.tank)!.x).toBe(contact);
    }
    const last = fr.at(-1)!.frame;
    expect(last.foes[0].alive).toBe(false);
    expect(last.acts.get(h.tank)!.x).toBe(190);
  });

  it('a melee closes in on the monsters and the mage stays home; a leeroy runs ahead; an AFK member stands grey', () => {
    const h = trio();
    const fr = play(h, 0, 800, { leeroy: { who: h.hero, x: 226, until: 600 }, afk: h.healer });
    const last = fr.at(-1)!.frame;
    expect(last.acts.get(h.tank)!.x).toBeGreaterThan(190);
    expect(last.acts.get(h.tank)!.x).toBeLessThan(216);
    expect(fr[2].frame.acts.get(h.hero)!.x).toBeGreaterThan(168);
    expect(last.acts.get(h.healer)).toMatchObject({ pose: 'idle', tint: 'grey', x: 146 });
  });

  it('follows one fight, then another', () => {
    const h = trio();
    expect(h.choreo.follows(h.base(0).id)).toBe(false);
    h.choreo.step(h.base(0));
    expect(h.choreo.follows(h.base(0).id)).toBe(true);
    expect(h.choreo.seq).toBe(0);
    h.rec({ t: 10, kind: 'miss', by: 'foe0', to: 'hero' });
    h.choreo.step(h.base(16));
    expect(h.choreo.seq).toBe(1);
  });
});

describe('a member who falls in a fight', () => {
  it('lies where they stood: the body follows no monster and does not go back to its slot', () => {
    const h = trio();
    h.rec({ t: 100, kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 5 });
    const before = play(h, 0, 1500);
    const stood = before[before.length - 1].frame.acts.get(h.tank)!.x;
    expect(stood).not.toBe(h.party[0].home);
    h.life['m:Bouclidur'].hp = 0;
    h.rec({ t: 1516, kind: 'fall', by: 'foe0', to: 'm:Bouclidur' });
    // The monsters walk off to the other victims: the body stays.
    h.foes[0][0] += 60;
    const after = play(h, 1516, 3000);
    for (const f of after) expect(f.frame.acts.get(h.tank)!.x).toBe(stood);
    expect(after[after.length - 1].frame.acts.get(h.tank)!.pose).toBe('lying');
  });
});

describe('the monsters on their own: casting, shooting, standing back, fleeing', () => {
  type Mode = 'ranged' | 'melee' | 'flee';
  const modes = (m: (t: number) => Mode) => (t: number): Partial<FightIn> => ({ mode: (id) => (id === 'foe0' ? m(t) : 'melee'), victim: (id) => (id.startsWith('foe') ? 'hero' : 'foe0') });
  /** Steps a script frame by frame, handing each frame's own options. */
  const run = (h: ReturnType<typeof trio>, from: number, to: number, over: (t: number) => Partial<FightIn>, each?: (t: number, fr: FightFrame) => void) => {
    let fr!: FightFrame;
    for (let t = from; t <= to; t += 16) {
      fr = h.choreo.step(h.base(t, over(t)));
      each?.(t, fr);
    }
    return fr;
  };

  it('holds the cast row from a timed cast’s record to its landing, and an interrupt clears it', () => {
    const h = trio();
    const over = modes(() => 'ranged');
    run(h, 0, 900, over);
    h.rec({ t: 1000, kind: 'cast', by: 'foe0', to: 'hero', spell: FIREBALL, school: 'fire' });
    const seen: number[] = [];
    run(h, 912, 3000, over, (t, fr) => {
      const c = fr.foes[0].casting;
      if (t < 1000) expect(c).toBe(-1);
      else if (t < 1000 + 1500) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(fr.foes[0].shooting).toBe(-1);
        seen.push(c);
      } else expect(c).toBe(-1);
    });
    // It runs from 0 to 1 over the cast.
    expect(seen[0]).toBeLessThan(0.05);
    expect(seen.at(-1)!).toBeGreaterThan(0.95);

    const k = trio();
    run(k, 0, 900, over);
    k.rec({ t: 1000, kind: 'cast', by: 'foe0', to: 'hero', spell: FIREBALL, school: 'fire' });
    let held = false;
    run(k, 912, 2400, over, (t, fr) => {
      if (t === 1008) k.rec({ t: 1008 + 480, kind: 'interrupt', by: 'hero', to: 'foe0', spell: 0, school: 'physical' });
      if (t > 1100 && t < 1480) held ||= fr.foes[0].casting >= 0;
      if (t > 1500) expect(fr.foes[0].casting).toBe(-1);
    });
    expect(held).toBe(true);
  });

  it('flicks the shoot row for an instant shot and the cast row for another instant spell', () => {
    const h = trio();
    const over = modes(() => 'ranged');
    run(h, 0, 900, over);
    h.rec({ t: 1000, kind: 'cast', by: 'foe0', to: 'hero', spell: ARCANE_SHOT, school: 'arcane' });
    h.rec({ t: 1000, kind: 'hit', by: 'foe0', to: 'hero', spell: ARCANE_SHOT, school: 'arcane', amount: 12 });
    let shot = 0;
    run(h, 912, 1600, over, (t, fr) => {
      if (fr.foes[0].shooting >= 0) shot += 16;
      expect(fr.foes[0].casting).toBe(-1);
      if (t > 1300) expect(fr.foes[0].shooting).toBe(-1);
    });
    expect(shot).toBeGreaterThan(200);
    expect(shot).toBeLessThan(300);

    const k = trio();
    run(k, 0, 900, over);
    k.rec({ t: 1000, kind: 'cast', by: 'foe0', to: 'hero', spell: SEAL_PROC, school: 'holy' });
    let cast = false;
    run(k, 912, 1200, over, (_t, fr) => (cast ||= fr.foes[0].casting >= 0));
    expect(cast).toBe(true);
  });

  it('stands back at range and walks in over closeMs when it switches to melee against a caster', () => {
    const h = trio();
    const over = modes((t) => (t < 3000 ? 'ranged' : 'melee'));
    let steps = 0;
    run(h, 0, 2900, over, (t, fr) => {
      if (t >= 800) {
        // 24 px behind its spot (216), no more, and still.
        expect(fr.foes[0].x).toBeCloseTo(240, 5);
        expect(fr.foes[0].walking).toBe(false);
      }
      // The second monster is in melee against the mage: it walks to her (183) alone.
      if (t === 1900) expect(fr.foes[1].x).toBeCloseTo(183 + 20, 5);
      steps++;
    });
    expect(steps).toBeGreaterThan(100);
    let prev = 240;
    let seenWalking = false;
    const fr = run(h, 3008, 5200, over, (t, f) => {
      expect(f.foes[0].x).toBeLessThanOrEqual(prev + 1e-9);
      prev = f.foes[0].x;
      if (t > 3100 && t < 4900) {
        seenWalking ||= f.foes[0].walking;
        expect(f.foes[0].right).toBe(false);
      }
    });
    expect(seenWalking).toBe(true);
    expect(fr.foes[0].x).toBeCloseTo(168 + 15, 5);
    expect(fr.foes[0].walking).toBe(false);
  });

  it('runs off the right edge in escapeMs when it flees, stays away, and walks back to its place when the flee ends', () => {
    const h = trio();
    // Against the tank, a melee victim: it holds at its spot until it flees (2 s to 6 s).
    const over = (t: number): Partial<FightIn> => ({ mode: (id) => (id === 'foe0' && t >= 2000 && t < 6000 ? 'flee' : 'melee'), victim: (id) => (id.startsWith('foe') ? 'm:Bouclidur' : 'foe0') });
    h.rec({ t: 1990, kind: 'flee', by: 'foe0', to: 'foe0' });
    let far = 216;
    let tankFar = 0;
    let fleeing = -1;
    run(h, 0, 5990, over, (t, fr) => {
      if (t < 2000) {
        expect(fr.foes[0].x).toBeCloseTo(216, 5);
        expect(fr.foes[0].fleeing).toBe(-1);
      } else {
        expect(fr.foes[0].fleeing).toBeGreaterThanOrEqual(0);
        expect(fr.foes[0].alive).toBe(true);
        far = Math.max(far, fr.foes[0].x);
        // It is past the canvas's right edge once the escape window (counted from the record's 1990 ms) has run, and stays there.
        if (t >= 1990 + CONFIG.combat.creature.escapeMs + 20) expect(fr.foes[0].x).toBeGreaterThan(W);
      }
      tankFar = Math.max(tankFar, fr.acts.get(h.tank)!.x);
      fleeing = fr.foes[0].fleeing;
    });
    expect(far).toBeGreaterThan(W);
    expect(fleeing).toBeGreaterThan(0);
    // The melee ran after it: the tank went well past where he stood to the monster in place (216 - 15).
    expect(tankFar).toBeGreaterThan(216 - 15 + 20);
    // The flee over, it walks back to its place over closeMs, the tank with it.
    let back = false;
    const fr = run(h, 6008, 9000, over, (t, f) => {
      expect(f.foes[0].fleeing).toBe(-1);
      if (t > 6100 && t < 7800) back ||= f.foes[0].walking && !f.foes[0].right;
    });
    expect(back).toBe(true);
    expect(fr.foes[0].x).toBeCloseTo(216, 4);
    expect(fr.foes[0].walking).toBe(false);
    expect(fr.acts.get(h.tank)!.x).toBeLessThan(216 - 15 + 3);
  });

  it('has each melee member run to the monster they fight, not the front one', () => {
    const h = trio();
    const over: Partial<FightIn> = { victim: (id) => (id === 'm:Bouclidur' ? 'foe1' : 'm:Bouclidur'), reach: 15 };
    const fr = run(h, 0, 1500, () => over);
    // The tank fights the second monster (236): he stands at its edge, 15 px from it, not at the first (216).
    expect(fr.acts.get(h.tank)!.x).toBeCloseTo(236 - 15, 5);
    expect(fr.acts.get(h.tank)!.left).toBeFalsy();
    // Its first one down: he goes back to the front one's.
    const g = trio();
    run(g, 0, 1500, () => ({ victim: () => 'foe0' }));
    expect(g.choreo.step(g.base(1520, { victim: () => 'foe0' })).acts.get(g.tank)!.x).toBeCloseTo(216 - 15, 5);
  });

  it('has a monster hitting a totem walk to it, and hold when its victim is a melee member', () => {
    const post = 'totem:hero:earth';
    const totems = new Map<string, readonly [number, number]>([[post, [150, 144]]]);
    const h = trio();
    const fr = run(h, 0, 2500, () => ({ victim: (id) => (id.startsWith('foe') ? post : 'foe0'), totems, reach: 15 }));
    expect(fr.foes[0].x).toBeCloseTo(150 + 15, 0);
    // The second foe has no melee victim to run to: it holds at its own slot, 236 less the 51 px (216 - 165) the formation gives back.
    expect(fr.foes[1].x).toBeCloseTo(236 - (216 - 165), 0);
    // The same monster against the tank, a melee member: it holds at its spot.
    const g = trio();
    const held = run(g, 0, 2500, () => ({ victim: (id) => (id.startsWith('foe') ? 'm:Bouclidur' : 'foe0'), totems, reach: 15 }));
    expect(held.foes[0].x).toBeCloseTo(216, 4);
    // A totem with no spot (a scene that draws none): it holds too.
    const k = trio();
    const none = run(k, 0, 2500, () => ({ victim: (id) => (id.startsWith('foe') ? post : 'foe0'), reach: 15 }));
    expect(none.foes[0].x).toBeCloseTo(216, 4);
  });
});

describe('a retreat: the hero runs off left, the monster after him follows or walks back', () => {
  const RUN = 6000;
  /** The mage is after from the start (the first monster walks to her, 183), and runs from 3 s. */
  const script = (keeps: boolean) => (t: number): Partial<FightIn> => ({
    victim: (id) => (id === 'foe0' ? 'hero' : id === 'foe1' ? 'm:Bouclidur' : 'foe0'),
    retreating: (id) => (id === 'hero' && t >= 3000 ? Math.min(1, (t - 3000) / RUN) : -1),
    chases: () => keeps,
    reach: 15,
  });
  const run = (keeps: boolean) => {
    const h = trio();
    const frames: Array<{ t: number; fr: FightFrame }> = [];
    for (let t = 0; t <= 3000 + RUN + 16; t += 16) frames.push({ t, fr: h.choreo.step(h.base(t, script(keeps)(t))) });
    return { h, at: (t: number) => frames.find((f) => f.t >= t)!.fr };
  };

  it('runs on the walk row, facing left, past the edge by the run’s end', () => {
    const { h, at } = run(true);
    const mid = at(6000).acts.get(h.hero)!;
    expect(mid).toMatchObject({ pose: 'walk', left: true });
    expect(mid.x).toBeGreaterThan(0);
    expect(mid.x).toBeLessThan(168);
    expect(at(3000 + RUN).acts.get(h.hero)!.x).toBeLessThan(0);
  });

  it('has a monster that keeps up follow at the runner’s pace', () => {
    const { h, at } = run(true);
    const fr = at(6000);
    expect(fr.foes[0].x).toBeCloseTo(fr.acts.get(h.hero)!.x + 15, 0);
    expect(fr.foes[0]).toMatchObject({ walking: true, right: false });
  });

  it('has one that is slowed, rooted or has lost him stand, then walk back to its spot over the second half', () => {
    const { at } = run(false);
    expect(at(2900).foes[0].x).toBeCloseTo(183, 0);
    expect(at(3000 + RUN / 2 - 100).foes[0].x).toBeCloseTo(183, 0);
    const back = at(3000 + RUN * 0.75).foes[0];
    expect(back.x).toBeGreaterThan(190);
    expect(back.x).toBeLessThan(210);
    expect(back).toMatchObject({ walking: true, right: true });
    expect(at(3000 + RUN).foes[0].x).toBeCloseTo(216, 0);
  });
});

/* ---------- a Polymorph: the sheep ---------- */

describe('a Polymorph is drawn as the sheep, a lag after its record, and it wanders side to side', () => {
  const POLYMORPH = 118;
  const SHEEP = CONTENT.creatures['npc:16372'].display;
  const morph = (): Partial<FightIn> => ({ morph: { display: (s) => CONTENT.creatures[s.morph!].display, height: () => 20 } });
  const gain = (h: ReturnType<typeof trio>, t: number, by: string, to: string) => h.rec({ t, kind: 'gain', by, to, spell: POLYMORPH, school: 'arcane' });
  const fade = (h: ReturnType<typeof trio>, t: number, by: string, to: string) => h.rec({ t, kind: 'fade', by, to, spell: POLYMORPH, school: 'arcane' });

  it('the sheep appears when the cast lands on screen (a lag after the record), not before', () => {
    const h = trio();
    gain(h, 1000, 'hero', 'foe1');
    const fr = play(h, 0, 2000, morph());
    expect(fr.find((f) => f.t < 1000 + LAG_MS - 20 && f.frame.foes[1].morph !== null)).toBeUndefined();
    const after = fr.find((f) => f.t >= 1000 + LAG_MS + 40)!.frame;
    expect(after.foes[1].morph).toBe(SHEEP);
    expect(after.foes[0].morph).toBeNull();
    // It neither lunges, swings nor casts, and walks.
    expect(after.foes[1]).toMatchObject({ attacking: false, dx: 0, casting: -1, shooting: -1, fleeing: -1, walking: true, alive: true });
  });

  it('goes back and forth about its spot within SWAY_PX, faces the way it walks, and its legs follow', () => {
    const h = trio();
    gain(h, 1000, 'hero', 'foe1');
    const fr = play(h, 0, 12_000, morph()).map((f) => f.frame.foes[1]).filter((f) => f.morph !== null);
    const xs = fr.map((f) => f.x);
    expect(Math.max(...xs) - 236).toBeGreaterThan(SWAY_PX * 0.8);
    expect(236 - Math.min(...xs)).toBeGreaterThan(SWAY_PX * 0.8);
    for (const f of fr) {
      expect(Math.abs(f.sway)).toBeLessThanOrEqual(SWAY_PX + 1e-9);
      expect(f.x).toBeCloseTo(236 + f.sway, 6);
    }
    expect(fr.some((f) => f.right)).toBe(true);
    expect(fr.some((f) => !f.right)).toBe(true);
    // The legs' ground only grows.
    for (let i = 1; i < fr.length; i++) expect(fr[i].trod).toBeGreaterThanOrEqual(fr[i - 1].trod);
    expect(fr[fr.length - 1].trod).toBeGreaterThan(SWAY_PX * 2);
    // Moving: two moments, two places.
    expect(fr[100].x).not.toBeCloseTo(fr[300].x, 1);
  });

  it('turns back into the monster where it stands on a fade (a break or the end), the front being the other one meanwhile', () => {
    const h = trio();
    gain(h, 1000, 'hero', 'foe0');
    fade(h, 5000, 'hero', 'foe0');
    const fr = play(h, 0, 3000, morph());
    expect(fr[fr.length - 1].frame.foes[0].morph).toBe(SHEEP);
    // The party's target is the foe that is not a sheep.
    expect(h.choreo.front!.i).toBe(1);
    fr.push(...play(h, 3016, 6000, morph()));
    expect(fr.find((f) => f.t >= 5000 + LAG_MS - 20 && f.t < 5000 + LAG_MS + 20) !== undefined).toBe(true);
    const back = fr.find((f) => f.t >= 5000 + LAG_MS + 40)!.frame;
    expect(back.foes[0].morph).toBeNull();
    expect(back.foes[0].sway).toBe(0);
    // It returns to its own look near where it wandered (its spot ± the wander).
    expect(Math.abs(back.foes[0].x - 216)).toBeLessThanOrEqual(SWAY_PX + 6);
    // A puff marks the change: the landing flash of the spell on the monster.
    const lands = fr.flatMap((f) => f.frame.flashes).filter((f) => f.kind === 'landing');
    expect(lands.length).toBeGreaterThanOrEqual(1);
  });

  it('the front is the sheep’s only when nothing else stands', () => {
    const h = trio();
    gain(h, 100, 'hero', 'foe0');
    h.life.foe1.hp = 0;
    h.rec({ t: 200, kind: 'kill', by: 'hero', to: 'foe1' });
    play(h, 0, 1500, morph());
    expect(h.choreo.front).toMatchObject({ i: 0, morph: SHEEP });
  });

  it('a monster’s Polymorph on a member draws them as the sheep, their bars as they are', () => {
    const h = trio();
    gain(h, 1000, 'foe0', 'hero');
    const fr = play(h, 0, 3000, morph());
    expect(fr.find((f) => f.t < 1000 + LAG_MS - 20 && f.frame.acts.get(h.hero)!.morph !== undefined)).toBeUndefined();
    const act = fr[fr.length - 1].frame.acts.get(h.hero)!;
    expect(act.morph).toBe(SHEEP);
    expect(act.pose).toBe('walk');
    expect(Math.abs(act.x - 168)).toBeLessThanOrEqual(SWAY_PX + 1e-9);
    expect(h.choreo.shownHp(h.hero)).toBe(100);
    fade(h, 4000, 'foe0', 'hero');
    const later = play(h, 3016, 5000, morph());
    expect(later[later.length - 1].frame.acts.get(h.hero)!.morph).toBeUndefined();
  });

  it('a sheep has the monsters’ own place: with no morph look given nothing changes', () => {
    const h = trio();
    gain(h, 1000, 'hero', 'foe1');
    const fr = play(h, 0, 2000);
    expect(fr.every((f) => f.frame.foes.every((x) => x.morph === null))).toBe(true);
  });

  it('swayOf: bounded, calm, alternating between neighbours, and the same every time', () => {
    for (let slot = 0; slot < 6; slot++) {
      let top = 0;
      let step = 0;
      let prev = swayOf(slot, 0);
      expect(prev).toBeCloseTo(0, 9);
      for (let ms = 16; ms < 30_000; ms += 16) {
        const s = swayOf(slot, ms);
        expect(Math.abs(s)).toBeLessThanOrEqual(SWAY_PX + 1e-9);
        top = Math.max(top, Math.abs(s));
        step = Math.max(step, Math.abs(s - prev) / 16);
        prev = s;
      }
      expect(top).toBeGreaterThan(SWAY_PX - 0.5);
      // At most about 20 px a second: a stroll.
      expect(step * 1000).toBeLessThan(20);
    }
    expect(Math.sign(swayOf(0, 500))).toBe(-Math.sign(swayOf(1, 500)));
    expect(swayOf(2, 1234)).toBe(swayOf(2, 1234));
  });
});

describe('the lasting marks on a body (issue #87)', () => {
  const auras = (fr: ReadonlyArray<{ t: number; frame: FightFrame }>, t: number) => fr.find((f) => f.t >= t)!.frame.auras ?? [];

  it('a damage over time marks its victim from its gain’s landing to its fade, one id throughout', () => {
    const h = trio();
    h.rec({ t: 500, kind: 'gain', by: 'hero', to: 'foe0', spell: CORRUPTION, school: 'shadow' });
    h.rec({ t: 9500, kind: 'fade', by: 'hero', to: 'foe0', spell: CORRUPTION, school: 'shadow' });
    const fr = play(h, 0, 12000);
    expect(auras(fr, 500)).toHaveLength(0);
    const early = auras(fr, 500 + LAG_MS + 100);
    const late = auras(fr, 9000);
    expect(early).toHaveLength(1);
    expect(early[0]).toMatchObject({ x: 216, feet: 144 });
    expect(early[0].fx).toMatchObject({ family: 'afflict', mark: 'plague' });
    expect(late.map((a) => a.id)).toEqual(early.map((a) => a.id));
    expect(auras(fr, 9500 + LAG_MS + 100)).toHaveLength(0);
  });

  it('a heal over time marks the ally it lands on; a monster that falls loses its marks', () => {
    const h = trio();
    h.rec({ t: 400, kind: 'gain', by: 'm:Lumière', to: 'm:Bouclidur', spell: 139, school: 'holy' });
    h.rec({ t: 400, kind: 'gain', by: 'hero', to: 'foe1', spell: CORRUPTION, school: 'shadow' });
    h.rec({ t: 3000, kind: 'kill', by: 'hero', to: 'foe1', spell: SHADOW_BOLT, school: 'shadow' });
    const fr = play(h, 0, 6000);
    const mid = auras(fr, 2000);
    expect(mid.map((a) => a.fx.family).sort()).toEqual(['afflict', 'ward']);
    expect(auras(fr, 5500).map((a) => a.fx.family)).toEqual(['ward']);
  });

  it('a buff or an absorb keeps its one-shot alone', () => {
    const h = trio();
    h.rec({ t: 400, kind: 'gain', by: 'm:Lumière', to: 'm:Lumière', spell: 1243, school: 'holy' });
    // (Fire Ward: an absorb of another school than Power Word: Shield's, whose bubble is held, below.)
    h.rec({ t: 400, kind: 'gain', by: 'm:Lumière', to: 'm:Bouclidur', spell: 543, school: 'fire' });
    expect(auras(play(h, 0, 2000), 1500)).toHaveLength(0);
  });

  it('what the client holds on a body is held to its fade: Power Word: Shield’s bubble; Fortitude holds nothing', () => {
    const h = trio();
    h.rec({ t: 400, kind: 'gain', by: 'm:Lumière', to: 'm:Bouclidur', spell: 17, school: 'holy' });
    h.rec({ t: 400, kind: 'gain', by: 'm:Lumière', to: 'm:Lumière', spell: 1243, school: 'holy' });
    h.rec({ t: 3000, kind: 'fade', by: 'm:Lumière', to: 'm:Bouclidur', spell: 17, school: 'holy' });
    const fr = play(h, 0, 4000);
    expect(auras(fr, 1500).map((a) => a.fx.look)).toEqual(['pwshield']);
    expect(auras(fr, 3500)).toHaveLength(0);
  });
});

describe('the flee window and the reinforcements', () => {
  it('weights sum to 100 and the escape comes before the return', () => {
    const c = CONFIG.combat.creature;
    expect(c.reinforce.reduce((a, b) => a + b, 0)).toBe(100);
    expect(c.escapeMs).toBeLessThan(c.fleeMs);
  });
});

describe('a cast a hit delays (pushback)', () => {
  it('the caster holds the cast pose to the new end', () => {
    const ms = CONTENT.spells[FIREBALL].castMs;
    const poseAfter = (over: Partial<FightIn>) => {
      const h = trio();
      h.rec({ t: 1000, kind: 'cast', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' });
      return play(h, 1000, 1000 + ms + 400, over).at(-1)!.frame.acts.get(h.hero)!.pose;
    };
    expect(poseAfter({})).not.toBe('cast');
    const pushed = { spell: { id: FIREBALL }, start: 1000, until: 1000 + ms + 500, full: ms };
    expect(poseAfter({ casting: (id) => (id === 'hero' ? pushed : null) })).toBe('cast');
  });
});

describe('the pull from range on screen (#576)', () => {
  it('an idle monster stands, and the melee hold, until the pull and the opener’s blow; then they close in', () => {
    const h = trio();
    let idle = true;
    const over: Partial<FightIn> = { idles: () => idle, victim: () => (idle ? null : 'hero'), closeMs: 2000 };
    const spot = h.foes[0][0];
    const home = h.party.find((p) => p.mate === h.tank)!.home;
    const at = (from: number, to: number) => play(h, from, to, over).at(-1)!.frame;
    const still = at(0, 1488);
    expect(still.foes[0].x).toBe(spot);
    expect(still.foes[0].walking).toBe(false);
    expect(still.acts.get(h.tank)!.x).toBe(home);
    // The pull: the engine wakes it as the opener lands, the picture of the blow comes LAG_MS later.
    idle = false;
    h.rec({ t: 1504, kind: 'hit', by: 'hero', to: 'foe0', amount: 40, spell: FIREBALL, school: 'fire' });
    const flying = at(1504, 1504 + LAG_MS - 32);
    expect(flying.foes[0].x).toBe(spot);
    expect(flying.acts.get(h.tank)!.x).toBe(home);
    const walking = at(2400, 3000);
    expect(walking.foes[0].x).toBeLessThan(spot);
    expect(walking.foes[0].walking).toBe(true);
    expect(walking.acts.get(h.tank)!.x).toBeGreaterThan(home);
    // It arrives its walk after the pull (LAG_MS later on screen, as its blows), not at once.
    const there = at(3008, 1504 + 2000 + LAG_MS + 32);
    expect(there.foes[0].walking).toBe(false);
    expect(there.foes[0].x).toBeLessThan(walking.foes[0].x);
  });

  it('a monster takes its own walk (`walkMs`) to a victim at range, not `closeMs`', () => {
    const h = trio();
    const over: Partial<FightIn> = { victim: () => 'hero', closeMs: 2000, walkMs: (id) => (id === 'foe0' ? 5000 : undefined) };
    const walking = (to: number, from: number) => play(h, from, to, over).at(-1)!.frame.foes.map((f) => f.walking);
    expect(walking(1500, 0)).toEqual([true, true]);
    expect(walking(4500, 1516)).toEqual([true, false]);
    expect(walking(5200, 4516)).toEqual([false, false]);
  });
});
