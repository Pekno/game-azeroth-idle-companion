import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { fightSpec, formOf } from '../../src/render/actor.ts';
import { Choreo, LAG_MS, type Act, type FightIn, type Fighter } from '../../src/render/combat.ts';
import type { CombatRecord } from '../../src/sim/combat/types.ts';
import { sceneDisplays } from '../../src/render/sheet.ts';
import { HOME, partyOrder, slotsOf } from '../../src/render/slots.ts';
import { Game } from '../../src/sim/game.ts';
import { petOf } from '../../src/sim/pet.ts';

import type { ClassId } from '../../src/sim/types.ts';

/*
 * The hunter's pet on the render side: the beast it is drawn as, the hunter's dead zone (they shoot only when the monsters
 * are not on them), the fight's choreography with a pet in it, and the sheet it needs loaded.
 */

function hunter(level = 10, cls: ClassId = 'Chasseur', race = 'nain'): Game {
  const g = new Game({ content: CONTENT, seed: 7, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), level } });
  g.settings.invitePolicy = 'none';
  return g;
}

describe("the warlock's demon, drawn like a pet", () => {
  it('is the creature of the posture, a world creature, loaded with the scene', () => {
    const g = hunter(30, 'Démoniste', 'humain');
    const demon = petOf(g)!;
    expect(demon).toMatchObject({ creature: 'npc:1860', cls: 'Démoniste' });
    const display = CONTENT.creatures['npc:1860'].display;
    expect(formOf(g, demon)).toEqual({ display });
    expect(sceneDisplays(g)).toContain(display);
    // A warlock below the first demon of his role's default... has the Imp (level 1), and none of the other classes has a demon.
    expect(petOf(hunter(5, 'Démoniste', 'humain'))).toMatchObject({ creature: 'npc:416' });
    expect(petOf(hunter(30, 'Mage', 'humain'))).toBeNull();
  });
});

describe("the hunter's pet, drawn", () => {
  it('is its race’s beast, a world creature', () => {
    const g = hunter(10, 'Chasseur', 'troll');
    const pet = petOf(g)!;
    expect(formOf(g, pet)).toEqual({ display: 1959 });
    expect(formOf(hunter(10), petOf(hunter(10))!)).toEqual({ display: 8840 });
  });

  it('is loaded with the scene, and only for a hunter of level 10', () => {
    expect(sceneDisplays(hunter(10, 'Chasseur', 'troll'))).toContain(1959);
    // What the pet adds over the same race's other classes and younger hunters is its display alone.
    for (const r of CONTENT.races.filter((x) => x.pet)) {
      const pet = r.pet!.display;
      const had = new Set([...sceneDisplays(hunter(9, 'Chasseur', r.id)), ...sceneDisplays(hunter(10, 'Guerrier', r.id))]);
      const now = sceneDisplays(hunter(10, 'Chasseur', r.id));
      expect(now, r.id).toContain(pet);
      expect(now.filter((d) => !had.has(d)).every((d) => d === pet), r.id).toBe(true);
    }
  });

  it('fights in melee, and the hunter shoots unless the monsters are on them', () => {
    const g = hunter(10);
    const me = g.group[0];
    const pet = petOf(g)!;
    expect(fightSpec(g, pet, false).look.attack).toBe('melee');
    // The monsters not on the hunter: they shoot; the monsters closed on them (the sim's dead zone): the melee weapon.
    expect(fightSpec(g, me, false).look.attack).toBe('shoot');
    expect(fightSpec(g, me, true).look.attack).toBe('melee');
    // Only the hunter's rule: another class keeps its look.
    const w = hunter(20, 'Mage');
    expect(fightSpec(w, w.group[0], true).look.attack).toBe('cast');
  });
});

describe("the pets' places and looks", () => {
  it('has the Imp cast fire and the demons and beasts stay melee', () => {
    const g = hunter(5, 'Démoniste', 'humain');
    const imp = petOf(g)!;
    expect(fightSpec(g, imp, false).look).toMatchObject({ attack: 'cast', school: 'fire' });
    const v = hunter(30, 'Démoniste', 'humain');
    expect(fightSpec(v, petOf(v)!, false).look.attack).toBe('melee');
  });

  it('stands a beast in front of its hunter, the Imp behind its warlock, and nobody shifted back', () => {
    const h = hunter(10);
    const order = partyOrder(h);
    const slot = slotsOf(h, order);
    const own = order.findIndex((m) => m.me);
    const beast = order.findIndex((m) => m.pet);
    expect(slot(own)[0]).toBe(HOME[0]);
    expect(slot(beast)[0]).toBeGreaterThan(slot(own)[0]);
    const w = hunter(5, 'Démoniste', 'humain');
    const wo = partyOrder(w);
    const ws = slotsOf(w, wo);
    expect(ws(wo.findIndex((m) => m.pet))[0]).toBeLessThan(ws(wo.findIndex((m) => m.me))[0]);
    expect(ws(wo.findIndex((m) => m.me))[0]).toBe(HOME[0]);
  });
});

const stable = {};

/** The records a fight of 6 s with the pet in front pushes: it bites, the monster hits it, the hunter shoots from behind. */
function pack() {
  const g = hunter(10);
  const me = g.group[0];
  const pet = petOf(g)!;
  const party = (close: boolean): Fighter[] => [
    { mate: pet, spec: fightSpec(g, pet, false), home: 193, feet: 150, spells: [] },
    { mate: me, spec: fightSpec(g, me, close), home: 167, feet: 146, spells: [] },
  ];
  const life: Record<string, { hp: number; max: number }> = { 'pet:Toi': { hp: 100, max: 100 }, hero: { hp: 200, max: 200 }, foe0: { hp: 500, max: 500 } };
  const records: CombatRecord[] = [];
  let cursor = 0;
  const push = (r: Partial<CombatRecord> & Pick<CombatRecord, 't' | 'kind' | 'by' | 'to'>) => records.push({ spell: 0, school: 'physical', ...r });
  const base = (t: number, close: boolean): FightIn => {
    const fresh = records.slice(cursor);
    cursor = records.length;
    return {
      id: stable, t, after: 0, party: party(close), foes: [[216, 150]], records: fresh, seq: cursor,
      units: new Map([['pet:Toi', pet], ['hero', me]]), foeUnits: new Map([['foe0', 0]]), hp: (u) => life[u] ?? null,
      spell: () => undefined, slotOf: () => null, leeroy: null, afk: null, big: false,
    };
  };
  // The pet bites every 1.4 s, the monster hits it every 2 s, the hunter shoots every 1.6 s.
  for (let t = 300; t < 6000; t += 1400) push({ t, kind: 'hit', by: 'pet:Toi', to: 'foe0', amount: 18 });
  for (let t = 500; t < 6000; t += 2000) push({ t, kind: 'hit', by: 'foe0', to: 'pet:Toi', amount: 12 });
  for (let t = 400; t < 6000; t += 1600) push({ t, kind: 'hit', by: 'hero', to: 'foe0', amount: 25, spell: 0 });
  records.sort((x, y) => x.t - y.t);
  return { g, me, pet, base, push, life, records };
}

describe('a fight with the pet in it', () => {
  it('runs the pet in to bite and takes the monsters’ blows on it, the hunter shooting from behind', () => {
    const { me, pet, base } = pack();
    const c = new Choreo();
    const acts: Act[] = [];
    let shots = 0;
    const taken: string[] = [];
    const bites: string[] = [];
    for (let t = 0; t <= 6000; t += 16) {
      const fr = c.step(base(t, false));
      const a = fr.acts.get(pet);
      if (a) acts.push(a);
      if (fr.bolts.some((b) => b.x0 > 0)) shots++;
      for (const i of fr.impacts) {
        if (i.kind === 'taken') taken.push(i.to!.name);
        if (i.kind === 'hit' && i.by === pet) bites.push(i.by.name);
      }
    }
    // It ran in toward the monster (past its slot), and the hunter stayed in theirs.
    expect(Math.max(...acts.map((a) => a.x))).toBeGreaterThan(193);
    expect(c.shownHp(pet)).not.toBeNull();
    expect(shots).toBeGreaterThan(0);
    expect(new Set(taken)).toEqual(new Set([pet.name]));
    expect(bites.length).toBeGreaterThan(0);
    expect(c.step(base(6000, false)).acts.get(me)!.x).toBe(167);
  });

  it('draws no spell for the pet: its bites carry no action bar slot, and press none', () => {
    const { pet, base } = pack();
    const c = new Choreo();
    for (let t = 0; t <= 6000; t += 16) {
      const fr = c.step(base(t, false));
      for (const i of fr.impacts) if (i.by === pet) expect(i.slot).toBeNull();
      expect(fr.presses).toEqual([]);
    }
  });

  it('shoots an arrow for the hunter’s ranged blows and lays the pet down when its fall lands', () => {
    const { me, pet, base, push, life } = pack();
    const c = new Choreo();
    const kinds = new Set<string>();
    let lying = -1;
    for (let t = 0; t <= 6000; t += 16) {
      if (t === 3008) {
        life['pet:Toi'].hp = 0;
        push({ t, kind: 'fall', by: 'foe0', to: 'pet:Toi' });
      }
      const fr = c.step(base(t, false));
      for (const b of fr.bolts) kinds.add(b.fx.shape ?? "");
      if (lying < 0 && fr.acts.get(pet)?.pose === 'lying') lying = t;
    }
    expect([...kinds].every((k) => k === 'arrow' || k === 'bullet')).toBe(true);
    expect(kinds.size).toBe(1);
    // It lies down when the fall lands (the lag after the record), not before.
    expect(lying).toBeGreaterThanOrEqual(3008 + LAG_MS - 16);
    expect(lying).toBeLessThan(3008 + LAG_MS + 40);
    expect(c.shownHp(pet)).toBe(0);
    expect(me.name).toBeTruthy();
  });

  it('has the hunter close in when the monsters turn on them: a run from where they stand, not a jump', () => {
    const { me, base, life, push } = pack();
    const c = new Choreo();
    // The pet holds them for 2 s, then falls; the hunter is the target and fights in melee from then on.
    let last = 167;
    let jump = 0;
    let end = 167;
    for (let t = 0; t <= 6000; t += 16) {
      const down = t >= 2000;
      if (t === 2000) {
        life['pet:Toi'].hp = 0;
        push({ t, kind: 'fall', by: 'foe0', to: 'pet:Toi' });
      }
      const fr = c.step(base(t, down));
      const a = fr.acts.get(me)!;
      if (down) jump = Math.max(jump, Math.abs(a.x - last));
      last = a.x;
      end = a.x;
    }
    expect(end).toBeGreaterThan(167);
    // Never more than a few px a frame (350 ms to cover ≈ 20 px at 16 ms a frame).
    expect(jump).toBeLessThan(5);
  });
});

/** A hand-made fight of `party` against monsters standing at `spots` (x), each hitting `victim`. */
function walkIn(party: Fighter[], units: Array<[string, Fighter['mate']]>, spots: number[], victim: string, records: CombatRecord[] = []) {
  const id = {};
  return (t: number): FightIn => ({
    id, t, after: 0, party, foes: spots.map((x, i): [number, number] => [x, 150 + i]), records: records.filter((r) => r.t <= t && r.t > t - 16), seq: 0,
    units: new Map(units), foeUnits: new Map(spots.map((_, i) => [`foe${i}`, i] as const)),
    hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
    reach: 15, victim: () => victim, closeMs: 2000,
  });
}

describe('the pack walks to its victim', () => {
  it('eases onto a caster over closeMs, the second monster keeping its offset, the melee following', () => {
    const g = hunter(20, 'Mage');
    const me = g.group[0];
    const c = new Choreo();
    const party: Fighter[] = [{ mate: me, spec: fightSpec(g, me, false), home: 193, feet: 150, spells: [] }];
    const at = walkIn(party, [['hero', me]], [244, 266], 'hero');
    let prev = 244;
    let trod = 0;
    for (let t = 0; t <= 1900; t += 100) {
      const fr = c.step(at(t));
      expect(fr.foes[0].x).toBeLessThanOrEqual(prev);
      prev = fr.foes[0].x;
      expect(fr.foes[1].x - fr.foes[0].x).toBeCloseTo(22, 5);
      expect(fr.foes[0].walking).toBe(true);
      trod = fr.foes[0].trod;
    }
    expect(trod).toBeGreaterThan(30);
    const done = c.step(at(2100));
    expect(done.foes[0].x).toBeCloseTo(208, 5);
    expect(done.foes[0].walking).toBe(false);
    expect(c.foeX(0)).toBeCloseTo(208, 5);
    expect(c.step(at(4000)).foes[0].x).toBeCloseTo(208, 5);
    expect(c.step(at(4000)).acts.get(me)!.x).toBe(193);
  });

  it('has each monster act on its own: a melee one walks to the healer, a ranged one holds its spot and stands back', () => {
    const g = hunter(20, 'Mage');
    const me = g.group[0];
    const c = new Choreo();
    const party: Fighter[] = [{ mate: me, spec: fightSpec(g, me, false), home: 193, feet: 150, spells: [] }];
    const at = (t: number): FightIn => ({ ...walkIn(party, [['hero', me]], [244, 266], 'hero')(t), mode: (id) => (id === 'foe1' ? 'ranged' : 'melee') });
    let fr = c.step(at(0));
    for (let t = 0; t <= 1900; t += 100) {
      fr = c.step(at(t));
      // The first one walks to her; the second stands back from t = 0 and, 600 ms in, has stepped to its stand: 24 px behind its spot.
      expect(fr.foes[0].walking).toBe(true);
      if (t >= 700) {
        expect(fr.foes[1].x).toBeCloseTo(290, 5);
        expect(fr.foes[1].walking).toBe(false);
      }
    }
    fr = c.step(at(2100));
    expect(fr.foes[0].x).toBeCloseTo(208, 5);
    expect(fr.foes[1].x).toBeCloseTo(290, 5);
    expect(fr.foes[1].right).toBe(false);
    expect(c.foeX(1)).toBeCloseTo(290, 5);
  });

  it('turns around to walk back to a victim further right, then faces the party again', () => {
    const g = hunter(20, 'Mage');
    const me = g.group[0];
    const far = { ...me, name: 'Loin' };
    const party: Fighter[] = [
      { mate: far, spec: fightSpec(g, far, false), home: 150, feet: 150, spells: [] },
      { mate: me, spec: fightSpec(g, me, false), home: 193, feet: 146, spells: [] },
    ];
    const c = new Choreo();
    const first = walkIn(party, [['far', far], ['hero', me]], [244], 'far');
    let fr = c.step(first(0));
    expect(fr.foes[0].right).toBe(false);
    for (let t = 0; t <= 2500; t += 100) fr = c.step(first(t));
    expect(fr.foes[0].x).toBeCloseTo(165, 5);
    // The victim changes to the hero, nearer the pack's spot: it walks right, its back to the party.
    const second = (t: number): FightIn => ({ ...first(t), victim: () => 'hero' });
    fr = c.step(second(2600));
    fr = c.step(second(3000));
    expect(fr.foes[0].walking).toBe(true);
    expect(fr.foes[0].right).toBe(true);
    for (let t = 3000; t <= 5000; t += 100) fr = c.step(second(t));
    expect(fr.foes[0].x).toBeCloseTo(208, 5);
    expect(fr.foes[0].right).toBe(false);
  });

  it('has a boss that went past the tank to a caster face whoever it fights, and the tank turn round to it', () => {
    const g = hunter(20, 'Guerrier');
    const tank = g.group[0];
    const mage = { ...tank, name: 'Mage' };
    const party: Fighter[] = [
      { mate: tank, spec: fightSpec(g, tank, false), home: 194, feet: 140, spells: [] },
      { mate: mage, spec: fightSpec(hunter(20, 'Mage'), mage, false), home: 142, feet: 143, spells: [] },
    ];
    expect(party[0].spec.look.attack).toBe('melee');
    const records: CombatRecord[] = [
      { t: 3000, kind: 'hit', by: 'tank', to: 'foe0', amount: 20, school: 'physical' } as CombatRecord,
      { t: 5000, kind: 'hit', by: 'foe0', to: 'tank', amount: 20, school: 'physical' } as CombatRecord,
    ];
    const base = walkIn(party, [['tank', tank], ['mage', mage]], [238], 'tank', records);
    // The boss is on the tank, then turns on the mage (1 s), then back on the tank (4 s).
    const at = (t: number): FightIn => ({ ...base(t), reach: 34, victim: (id) => (id !== 'foe0' ? 'foe0' : t >= 1000 && t < 4000 ? 'mage' : 'tank') });
    const c = new Choreo();
    let fr = c.step(at(0));
    let last = 194;
    let jump = 0;
    const swings: boolean[] = [];
    let lunge = 0;
    let strike = 0;
    for (let t = 0; t <= 6000; t += 16) {
      fr = c.step(at(t));
      const a = fr.acts.get(tank)!;
      if (t > 400) jump = Math.max(jump, Math.abs(a.x - last));
      last = a.x;
      for (const s of fr.flashes) if (s.kind === 'swing' && !s.foe) swings.push(!!s.left);
      if (fr.foes[0].attacking) lunge = fr.foes[0].dx;
      if (a.pose === 'strike') strike = a.x - 204;
      if (t === 992) {
        // On the tank: the boss faces the party, the tank in front of it faces it.
        expect(fr.foes[0].x).toBe(238);
        expect(fr.foes[0].right).toBe(false);
        expect(a.x).toBe(204);
        expect(a.left).toBeFalsy();
      }
      if (t === 3504) {
        // On the mage: the boss went past the tank, who holds his place at its back and turns round to it.
        expect(fr.foes[0].x).toBeCloseTo(176, 5);
        expect(fr.foes[0].right).toBe(false);
        expect(a.x).toBe(204);
        expect(a.left).toBe(true);
      }
    }
    // Back on the tank: the boss holds where it is and turns round to him, its lunge toward him.
    expect(fr.foes[0].x).toBeCloseTo(176, 5);
    expect(fr.foes[0].walking).toBe(false);
    expect(fr.foes[0].right).toBe(true);
    expect(lunge).toBeGreaterThan(0);
    expect(fr.acts.get(tank)!.x).toBe(204);
    expect(fr.acts.get(tank)!.left).toBe(true);
    // The tank's blow at its back goes leftward, his step into it too; he never jumps.
    expect(swings.length).toBeGreaterThan(0);
    expect(swings.every((l) => l)).toBe(true);
    expect(strike).toBeLessThan(0);
    expect(jump).toBeLessThan(5);
  });

  it('keeps the monster at its spot when the pet holds it, and the pet runs to the monster', () => {
    const { pet, me } = pack();
    const g = hunter(10);
    const party: Fighter[] = [
      { mate: pet, spec: fightSpec(g, pet, false), home: 215, feet: 150, spells: [] },
      { mate: me, spec: fightSpec(g, me, false), home: 193, feet: 146, spells: [] },
    ];
    const at = walkIn(party, [['pet:Toi', pet], ['hero', me]], [244], 'pet:Toi');
    const c = new Choreo();
    let fr = c.step(at(0));
    for (let t = 0; t <= 3000; t += 50) fr = c.step(at(t));
    expect(fr.foes[0].x).toBe(244);
    expect(fr.foes[0].walking).toBe(false);
    expect(fr.acts.get(pet)!.x).toBeCloseTo(229, 5);
    expect(fr.acts.get(me)!.x).toBe(193);
  });

  it('has the Imp cast from where it stands, its bolt leaving its head', () => {
    const g = hunter(5, 'Démoniste', 'humain');
    const imp = petOf(g)!;
    const me = g.group[0];
    const party: Fighter[] = [
      { mate: me, spec: fightSpec(g, me, false), home: 193, feet: 150, spells: [] },
      { mate: imp, spec: fightSpec(g, imp, false), home: 171, feet: 155, spells: [], hand: [9, -14] },
    ];
    const records: CombatRecord[] = [];
    for (let t = 200; t < 4000; t += 2000) records.push({ t, kind: 'hit', by: 'pet:Toi', to: 'foe0', amount: 20, spell: 3110, school: 'fire' } as CombatRecord);
    const at = walkIn(party, [['hero', me], ['pet:Toi', imp]], [244], 'hero', records);
    const c = new Choreo();
    let bolt = false;
    for (let t = 0; t <= 3000; t += 16) {
      const fr = c.step(at(t));
      expect(fr.acts.get(imp)!.x).toBe(171);
      for (const b of fr.bolts) {
        bolt = true;
        expect(b.x0).toBeGreaterThan(171);
        expect(b.y0).toBe(155 - 14);
      }
    }
    expect(bolt).toBe(true);
  });
});
