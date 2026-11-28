import type { Fight, Unit } from '../types.ts';
import { sameGroup } from '../group.ts';
import { foeOf } from '../rotation.ts';
import { taunt } from '../threat.ts';
import type { BossScript } from './index.ts';

/*
 * The Four Horsemen (boss_four_horsemen.cpp): the Marks and the 20-minute list. The Horsemen's other casts (Meteor, Void Zone, Righteous Fire,
 * Holy Wrath, Shield Wall, Berserk) are in the world's boss lists; their Marks are not (the four Marks, 28832-28835, are dummy auras the world
 * does not keep), and the Marks' damage is the encounter's aura script (HorsemenMark, boss_four_horsemen.cpp 379-406), played here.
 *
 * Each Horseman marks every 12 s from 20 s (creature_spell_list 1606201 / 1606301 / 1606401 / 1606501, 4772_TDB-0614_vanilla_naxx.sql: initial
 * 20000, repeat 12000), its own Mark: a stack per Horseman on each unit it reaches, 75 s long and refreshed by each new one (the aura's own
 * duration), at most 99 (the aura's stack cap). A new stack from the second hurts: 250, 1000, 3000, then 1000 × the stack, shadow
 * (boss_four_horsemen.cpp 391-402), cast by the Horseman as the spell 28836 « Mark » (CastCustomSpell, 405): a hit that goes through the victim's
 * resistance and absorbs, `Fight.trigger`'s points.
 *
 * At 20 minutes (AddCombatAction(..._ENRAGE, 20min), 127, 196, 263, 330; the enrage lists 1606202-1606502 mark every 1 s with no initial wait) each
 * Horseman marks every second instead. CMaNGOS's Zeliek is wired to the wrong timer (ZELIEK_SPECIAL, 366); all four follow the 20 minutes, as Classic.
 * (A raid fight is cut at CONFIG.raid.maxFightMs, also 20 minutes: the list is played if the cut ever moves.)
 *
 * The rotation (issue #194, the owner, 2026-11-25: « Classic's 8-tank rotation »): the raid seats 8 tanks for this encounter (CONFIG.raid.encounters `tanks`, the two
 * missing ones taken from the damage seats: raid.ts encounterTanks), each Horseman held by one of them and the others spare, waiting their turn
 * (Unit.rests: they strike nobody, are in nobody's engagement and draw no Mark). A tank that reaches `HAND_AT` stacks of its Horseman's Mark (or whose group's healers do) hands it to the
 * spare with the fewest stacks of that Mark, its group's healers' counted (the one that has waited longest on a tie) by taunt (threat.ts: the top threat + 1), and goes to wait; the Mark's own 75 s
 * is what the waiting tank is waiting for, and the Horsemen's Marks are four, so a tank back from a corner finds the next Mark at none. A held Horseman whose
 * tank has fallen is taken over at once, the same way. The script looks after every Mark and every second (the watch).
 *
 * Who a Mark reaches (the owner, 2026-11-16): the units engaged with that Horseman, the tank who holds it (Unit.holds), the party units
 * that fight it (rotation.ts foeOf) and the healers of the group of five of the tank who holds it. A dead Horseman marks nobody; its Spirit is left out.
 * A unit that falls loses its stacks (its auras go with it): a fallen unit's stacks are dropped within a second (a watch of the script's own, since
 * a party unit's fall is not a hook), before any rez can stand it again.
 */

/** The Horsemen's Marks by creature: Thane Korth'azz 28832, Lady Blaumeux 28833, Highlord Mograine 28834, Sir Zeliek 28835. */
export const HORSEMEN_MARKS: Readonly<Record<string, number>> = {
  'npc:16064': 28832,
  'npc:16065': 28833,
  'npc:16062': 28834,
  'npc:16063': 28835,
};

/** The Mark's damage spell (CastCustomSpell 28836 « Mark »: shadow damage, its points are the script's). */
export const MARK_DAMAGE_SPELL = 28836;
/** First Mark, then the repeat (creature_spell_list 1606201…: initial 20000, repeat 12000). */
export const MARK_FIRST_MS = 20_000;
export const MARK_EVERY_MS = 12_000;
/** The 20-minute list's start (AddCombatAction(…_ENRAGE, 20min)) and its repeat (1606202…: initial 0, repeat 1000). */
export const ENRAGE_AT_MS = 1_200_000;
export const ENRAGE_EVERY_MS = 1_000;
/** How long a stack lasts, refreshed by each new one, and how many there can be. */
export const MARK_LASTS_MS = 75_000;
export const MARK_MAX_STACKS = 99;
/** The stacks of its Horseman's Mark at which a tank hands the Horseman over (the Mark that hurts 1,000 is the third; the fourth is 3,000). */
export const HAND_AT = 3;

/** The damage of a new stack (HorsemenMark::OnApply, boss_four_horsemen.cpp 391-402): none for the first, 250, 1000, 3000, then 1000 × stacks. */
export function markDamage(stacks: number): number {
  if (stacks <= 1) return 0;
  if (stacks === 2) return 250;
  if (stacks === 3) return 1000;
  if (stacks === 4) return 3000;
  return 1000 * stacks;
}

/*
 * A timer's key: the Mark's spell id (28832-28835) for the 12 s list, plus `GEN` per list the Horseman has switched to (a timer of a list that was left
 * is ignored); the enrage timer's is `ENRAGE_KEY` plus the Mark's spell id (between the two).
 */
const GEN = 100_000;
const ENRAGE_KEY = 50_000;
/** The watch for fallen units (`forgetFallen`): its timer's key and its period. */
const WATCH_KEY = 1;
export const WATCH_MS = 1_000;

interface Stack {
  /** The unit that carries it. */
  unit: string;
  n: number;
  until: number;
}

interface HorsemenState {
  /** `<Mark spell id>:<unit id>` → the stack. */
  stacks: Map<string, Stack>;
  /** The list each Horseman (unit id) plays: 0 the Marks every 12 s, 1 the 20-minute list. */
  list: Map<string, number>;
  /** When each spare tank (unit id) began to wait: the one that has waited longest takes the next hand-over. */
  since: Map<string, number>;
  /** The hand-overs made: [time, from the tank, to the tank, the Horseman] (a test's, a probe's). */
  handovers: Array<[number, string, string, string]>;
  /** A test's: the corners never change (no hand-over, every damage dealer on the party's focus), to read one Mark's stacks past the third. */
  fixed?: boolean;
}

const stateOf = (fight: Fight): HorsemenState => fight.encounter!.state as unknown as HorsemenState;

/** The stacks `unit` carries now, by Mark spell id (a test's, or a window's). */
export function marksOn(fight: Fight, unit: Unit): Record<number, number> {
  const out: Record<number, number> = {};
  const st = fight.encounter?.state as unknown as HorsemenState | undefined;
  if (!st?.stacks) return out;
  for (const [key, s] of st.stacks) if (s.unit === unit.id && s.until > fight.now) out[Number(key.split(':')[0])] = s.n;
  return out;
}

/**
 * Whom the Mark of `horseman` reaches: the units engaged with it (the file's comment). A healer is reached as one of the group of five of the tank
 * who holds the Horseman, not as someone who fights it (a healer's `foeOf` is the focus, whom it does not fight).
 */
export function engaged(fight: Fight, horseman: Unit): Unit[] {
  const tanks = fight.party.filter((u) => u.holds === horseman.id);
  return fight.party.filter((u) => {
    if (!u.alive || u.kind === 'totem' || u.rests) return false;
    if (u.holds === horseman.id) return true;
    if (u.role === 'heal') return tanks.some((t) => sameGroup(fight, t, u));
    return foeOf(u, fight) === horseman;
  });
}

/**
 * A unit that fell lost its Marks with its auras (the fight clears them at its death), a stack past its 75 s is gone. The script is not told of a
 * party unit's fall, so a watch looks for them every `WATCH_MS` (a battle rez takes longer than that to stand the unit again) and each Mark looks too.
 */
function forgetFallen(fight: Fight, st: HorsemenState): void {
  for (const [key, s] of st.stacks) if (s.until <= fight.now || !fight.units.get(s.unit)?.alive) st.stacks.delete(key);
}

const tanksOf = (fight: Fight): Unit[] => fight.party.filter((u) => u.role === 'tank' && u.kind !== 'pet' && u.alive && !u.idle);

/** A tank waits (Unit.rests), holding nothing. */
function rest(fight: Fight, st: HorsemenState, u: Unit): void {
  u.rests = true;
  u.holds = null;
  st.since.set(u.id, fight.now);
}

/** The tank at `at` stacks or more of that Mark (a tank that rests has had its stacks forgotten by `forgetFallen` once the 75 s are over). */
const stacksOf = (st: HorsemenState, mark: number, u: Unit, now: number): number => {
  const s = st.stacks.get(`${mark}:${u.id}`);
  return s && s.until > now ? s.n : 0;
};

/**
 * What holding that Horseman would cost a tank in stacks: its own of the Mark, or its group's healers' if more (a healer is marked as one of the group of the tank who
 * holds the Horseman, so the group goes round the corners with its tank).
 */
function load(fight: Fight, st: HorsemenState, mark: number, tank: Unit): number {
  let n = stacksOf(st, mark, tank, fight.now);
  for (const h of fight.party) if (h.role === 'heal' && h.alive && h.kind !== 'pet' && sameGroup(fight, tank, h)) n = Math.max(n, stacksOf(st, mark, h, fight.now));
  return n;
}

/**
 * The rotation (the file's comment): every living Horseman held by a tank, each tank that has `HAND_AT` stacks of its Horseman's Mark (or has fallen) replaced by the
 * spare with the fewest stacks of that Mark. A tank that holds a Horseman that is dead goes to wait too; with no spare, nothing changes.
 */
function rotate(fight: Fight, st: HorsemenState): void {
  if (st.fixed) return;
  const now = fight.now;
  // (A tank who fell leaves what it held; one the battle rez stands again waits its turn like the others. One whose Horseman is dead goes to wait.)
  for (const t of fight.party) {
    if (t.role !== 'tank' || t.kind === 'pet' || t.idle || t.rests || !t.holds) continue;
    if (!t.alive || !fight.units.get(t.holds)?.alive) rest(fight, st, t);
  }
  for (const h of fight.encounter!.bosses) {
    const mark = HORSEMEN_MARKS[h.creature?.id ?? ''];
    if (mark === undefined || !h.alive) continue;
    const holder = fight.party.find((u) => u.holds === h.id && u.alive && !u.rests);
    if (holder && load(fight, st, mark, holder) < HAND_AT) continue;
    const spare = tanksOf(fight)
      .filter((u) => u.rests && !u.holds)
      .map((u) => ({ u, n: load(fight, st, mark, u), since: st.since.get(u.id) ?? 0 }))
      .sort((a, b) => a.n - b.n || a.since - b.since)[0];
    // (A spare who carries as many as the holder would only trade the stacks: it waits.)
    if (!spare || (holder && spare.n >= HAND_AT)) continue;
    const next = spare.u;
    next.rests = false;
    next.holds = h.id;
    taunt(h, next, now);
    if (holder) {
      st.handovers.push([now, holder.id, next.id, h.id]);
      rest(fight, st, holder);
    } else st.handovers.push([now, '', next.id, h.id]);
  }
}

/** One Mark of `horseman`: a new stack on each unit it reaches, and the stack's damage as the Horseman's 28836 hit. */
function mark(fight: Fight, horseman: Unit, markId: number): void {
  const st = stateOf(fight);
  const now = fight.now;
  const spell = fight.content.spells[MARK_DAMAGE_SPELL];
  if (!spell) throw new Error(`The Horsemen's Mark (spell ${MARK_DAMAGE_SPELL}) is not in the world`);
  forgetFallen(fight, st);
  for (const u of engaged(fight, horseman)) {
    if (fight.over) return;
    if (!u.alive) continue;
    const key = `${markId}:${u.id}`;
    const was = st.stacks.get(key);
    const n = was ? Math.min(MARK_MAX_STACKS, was.n + 1) : 1;
    st.stacks.set(key, { unit: u.id, n, until: now + MARK_LASTS_MS });
    const dmg = markDamage(n);
    if (dmg > 0) fight.trigger(horseman, spell, u, dmg);
  }
  rotate(fight, st);
}

export const HORSEMEN: Record<string, BossScript> = {
  horsemen: {
    /**
     * The damage dealers' side of the rotation: a unit that strikes goes to the next corner (the next Horseman, the party's focus first) once it carries `HAND_AT` stacks of
     * the Mark of the one it strikes, so none of them reaches the 3,000 and 5,000 stacks; with every living Horseman at `HAND_AT` or more, the one it has fewest of.
     */
    aim(fight, unit, focus) {
      if (unit.role !== 'dps' || !focus || !fight.encounter) return focus;
      const st = stateOf(fight);
      if (!st.stacks || st.fixed) return focus;
      const living = [focus, ...fight.encounter.bosses.filter((b) => b.alive && b !== focus)];
      let best: Unit | null = null;
      let fewest = Infinity;
      for (const h of living) {
        const n = stacksOf(st, HORSEMEN_MARKS[h.creature?.id ?? ''] ?? 0, unit, fight.now);
        if (n < HAND_AT) return h;
        if (n < fewest) { fewest = n; best = h; }
      }
      return best;
    },
    onPull(fight) {
      Object.assign(fight.encounter!.state, { stacks: new Map(), list: new Map(), since: new Map(), handovers: [] } satisfies HorsemenState);
      const st = stateOf(fight);
      for (const b of fight.encounter!.bosses) {
        const id = HORSEMEN_MARKS[b.creature?.id ?? ''];
        if (id === undefined) continue;
        st.list.set(b.id, 0);
        fight.encounterAt(MARK_FIRST_MS, id, b);
        fight.encounterAt(ENRAGE_AT_MS, ENRAGE_KEY + id, b);
      }
      // The tanks that hold no Horseman (the raid seats eight for four) wait their turn; the others hold theirs (Fight.shareTanks gave them one each).
      const ids = new Set(fight.encounter!.bosses.map((b) => b.id));
      for (const t of tanksOf(fight)) if (!(t.holds && ids.has(t.holds))) rest(fight, st, t);
      // (The watch is the first Horseman's timer; it is not a Mark, so a dead first Horseman does not stop it: `onTimer` answers it first.)
      if (fight.encounter!.bosses.length) fight.encounterAt(WATCH_MS, WATCH_KEY, fight.encounter!.bosses[0]);
    },
    onTimer(fight, key, horseman) {
      const st = stateOf(fight);
      if (key === WATCH_KEY) {
        forgetFallen(fight, st);
        rotate(fight, st);
        fight.encounterAt(fight.now + WATCH_MS, WATCH_KEY, horseman);
        return;
      }
      // A dead Horseman marks nobody, and its timers stop.
      if (!horseman.alive) return;
      if (key >= ENRAGE_KEY && key < GEN) {
        // The 20-minute list: the Mark at once (initial 0), then every second; the 12 s timer still set is left behind.
        const list = (st.list.get(horseman.id) ?? 0) + 1;
        st.list.set(horseman.id, list);
        const id = key - ENRAGE_KEY;
        mark(fight, horseman, id);
        fight.encounterAt(fight.now + ENRAGE_EVERY_MS, list * GEN + id, horseman);
        return;
      }
      const list = Math.floor(key / GEN);
      if (list !== (st.list.get(horseman.id) ?? 0)) return;
      mark(fight, horseman, key % GEN);
      fight.encounterAt(fight.now + (list > 0 ? ENRAGE_EVERY_MS : MARK_EVERY_MS), key, horseman);
    },
  },
};
