import { creatureOf } from '../../../content/index.ts';
import type { SpellDef } from '../../../content/types.ts';
import { creatureUnit } from '../stats.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Instructor Razuvious (boss_razuvious.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Naxxramas's mechanics are scripted from CMaNGOS »): his blows
 * are too hard for a raid's tanks (Unbalancing Strike, Disrupting Shout and his melee are the boss list's casts); his four Deathknight Understudies are
 * the tanks. The script holds no action of his own: the Understudy's charmed spell list (1680305, 4772_TDB-0614_vanilla_naxx.sql) is Taunt (29060, every 60 s)
 * and Shield Wall (29061, "Bone Barrier", every 30 s), both from the first second.
 * - The raid's priests take turns Mind Controlling an Understudy (no Mind Control in the engine: as Faerlina's Worshippers, the effect is played, not the
 *   spell). The controlled Understudy is a unit of the raid's side, a tank pet made from the creature (its life, armor and blows: the foe is taken out of
 *   the fight and the pet takes its life), owned by the priest, who channels it and heals nobody meanwhile. It taunts Razuvious and keeps him with its threat
 *   (the raid's tanks stand off him, as Classic's did), and puts up Shield Wall on its list's time.
 * - The control lasts CONTROL_MS (Mind Control's channel, one minute: the dump holds no Mind Control spell); then it is released and goes back to the foes
 *   at the life it has, and the next priest takes the next Understudy that stands (the swap as the control ends, so he is never loose). A controlled
 *   Understudy that falls, or whose priest does, is replaced the same way.
 * - The Understudies are not what the raid kills: Razuvious first. When he falls, those left are dismissed (his death is the win).
 * - Left out: the yells, Hopeless on his death, the leash, and the pet's look (the raid's screen draws the units of the raid's seats, not this one).
 */

const BOSS = 'npc:16061';
const UNDERSTUDY = 'npc:16803';
const TAUNT = 29060;
const SHIELD_WALL = 29061;
const PRIEST = 'Prêtre';
/** Mind Control's channel: up to one minute. */
const CONTROL_MS = 60_000;
/** The charmed spell list's repeats (creature_spell_list 1680305). */
const TAUNT_MS = 60_000;
const SHIELD_MS = 30_000;
/** How often the script looks at the control and at the threat (game ms). */
const WATCH_MS = 500;
/** The controlled Understudy keeps this share over the best threat of the raid: past the switch (CONFIG.combat.threat.switchAt, 110 %). */
const HOLD = 1.15;

const WATCH = 1;

interface State {
  /** The priest that takes the next Understudy (the priests in turn). */
  next: number;
  /** Controlled Understudies made so far (their unit ids). */
  made: number;
  /** The controlled Understudy's unit id, or null. */
  pet: string | null;
  until: number;
  tauntAt: number;
  shieldAt: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Razuvious's script needs the spell ${id}, which the world lacks`);
  return s;
}

const isUnderstudy = (u: Unit): boolean => u.creature?.id === UNDERSTUDY;
const standing = (fight: Fight): Unit[] => fight.foes.filter((u) => u.alive && isUnderstudy(u) && !u.away);

/** A priest takes the next Understudy that stands: the foe leaves, a unit of the raid's side takes its place and its life. */
function control(fight: Fight, boss: Unit): void {
  const s = stateOf(fight);
  const priests = fight.party.filter((u) => u.alive && !u.idle && u.kind !== 'pet' && u.kind !== 'totem' && u.cls === PRIEST);
  const foe = standing(fight)[0];
  if (!priests.length || !foe) return;
  const priest = priests[s.next++ % priests.length];
  const u = creatureUnit(fight.content, creatureOf(fight.content, UNDERSTUDY), foe.level, { id: `understudy${s.made++}`, side: 'party' });
  u.hp = Math.min(u.stats.hpMax, foe.hp);
  u.kind = 'pet';
  u.owner = priest.id;
  u.role = 'tank';
  u.holds = boss.id;
  fight.dismiss(foe);
  fight.addParty(u);
  // The raid's tanks stand off Razuvious: the one that held him takes a spare Understudy, or fights where the raid does.
  const spare = standing(fight);
  for (const t of fight.party) {
    if (t.alive && t.role === 'tank' && t.kind !== 'pet' && t.holds === boss.id) {
      const f = spare.shift();
      t.holds = f?.id ?? null;
      if (f) { f.target = t.id; f.targetSince = fight.now; }
    }
  }
  // The channel: the priest heals nobody for as long as it lasts.
  s.pet = u.id;
  s.until = fight.now + CONTROL_MS;
  s.tauntAt = fight.now;
  s.shieldAt = fight.now;
  fight.hold(priest, s.until);
  keep(fight, boss, u);
}

/** The controlled Understudy plays its list (Taunt and Shield Wall, from the first second, on their repeats) and keeps him: its threat is over the raid's best by the switch. */
function keep(fight: Fight, boss: Unit, pet: Unit): void {
  const s = stateOf(fight);
  if (fight.now >= s.tauntAt) { fight.castNow(pet, spellOf(fight, TAUNT), boss); s.tauntAt = fight.now + TAUNT_MS; }
  if (fight.now >= s.shieldAt) { fight.castNow(pet, spellOf(fight, SHIELD_WALL), pet); s.shieldAt = fight.now + SHIELD_MS; }
  let best = 0;
  for (const u of fight.party) if (u !== pet && u.alive) best = Math.max(best, boss.threat.get(u.id) ?? 0);
  const floor = best * HOLD + 1;
  if ((boss.threat.get(pet.id) ?? 0) < floor) boss.threat.set(pet.id, floor);
}

/** The control ends: the Understudy goes back to the foes at the life it has (a fresh foe, so the raid fights it again until the next priest takes it). */
function release(fight: Fight, boss: Unit, pet: Unit): void {
  const s = stateOf(fight);
  s.pet = null;
  if (pet.alive) {
    const hp = pet.hp;
    fight.dismiss(pet);
    fight.summon(boss, UNDERSTUDY, 1, pet.level);
    const back = fight.foes[fight.foes.length - 1];
    if (back && isUnderstudy(back)) back.hp = Math.min(back.stats.hpMax, hp);
  }
}

export const RAZUVIOUS: Record<string, BossScript> = {
  razuvious: {
    /** Razuvious first, the Understudies after: his death is the win. */
    focusRank: (_fight, u) => (isUnderstudy(u) ? 1 : 0),

    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.next = 0;
      s.made = 0;
      s.pet = null;
      s.until = 0;
      control(fight, boss);
      fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
    },

    onTimer(fight, key, boss) {
      if (key !== WATCH || !boss.alive) return;
      fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
      const s = stateOf(fight);
      let pet = s.pet ? fight.units.get(s.pet) : undefined;
      if (pet) {
        const owner = pet.owner ? fight.units.get(pet.owner) : undefined;
        if (!pet.alive) s.pet = null;
        else if (fight.now >= s.until || !owner?.alive) { release(fight, boss, pet); pet = undefined; }
      }
      if (!s.pet) {
        control(fight, boss);
        pet = s.pet ? fight.units.get(s.pet) : undefined;
      }
      if (pet?.alive) keep(fight, boss, pet);
    },

    /** Razuvious falls: the Understudies left are no part of the win. */
    onDeath(fight, u) {
      if (u.creature?.id !== BOSS) return;
      for (const f of standing(fight)) fight.dismiss(f);
    },
  },
};
