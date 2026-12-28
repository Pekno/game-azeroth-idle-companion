import { tr } from '../i18n/index.ts';
import type { Fight } from './combat/index.ts';
import { heroUnitOf } from './combat-party.ts';
import type { Game } from './game.ts';
import { carriedTier, potionDrunk } from './road.ts';
import type { PotionKind } from './types.ts';

/** The fight the hero is in now, if one is on: the dungeon's or raid's, else the zone's (over: the fight is done, the group is out of it). */
export function fightNow(g: Game): Fight | null {
  const f = g.run?.fight?.combat ?? g.zone.fight?.combat ?? null;
  return f && !f.over ? f : null;
}

/** Whether the hero is in a fight now (fightNow): armor changes wait for its end (issue #67, player.ts). */
export const inFight = (g: Game): boolean => fightNow(g) !== null;

/** The reason a potion is not drunk, in one French line. */
function refusal(g: Game, why: 'none' | 'dead' | 'cooldown' | 'stunned' | 'full', kind: PotionKind): string {
  switch (why) {
    case 'none': return kind === 'mana' ? tr('Tu n’as plus de potion de mana.') : tr('Tu n’as plus de potion de soins.');
    case 'dead': return tr('Tu ne peux pas boire de potion : tu es mort.');
    case 'cooldown': return tr`Ta potion n’est pas prête : encore ${Math.ceil(g.player.potionCd / 1000)} s.`;
    case 'stunned': return tr('Tu ne peux pas boire de potion : tu es étourdi.');
    case 'full': return kind === 'mana' ? tr('Ton mana est déjà plein.') : tr('Tu es déjà en pleine forme.');
  }
}

/**
 * The `drinkPotion` command: the player drinks a potion by hand, whenever they want (the owner, 2026-11-13): the healing one
 * (`kind` omitted or `potion`) or the mana one (`mana`, issue #27). In a fight it is the automatic drink's own path
 * (sim/combat/fight.ts: the same roll, count, cooldown and chat line), without its threshold; out of one it heals the hero's
 * life, or gives back their mana, the same way and starts the same shared cooldown (the two potions share it, as the client's
 * potion category does), as the client allows it. Refused with a red line while the cooldown runs, with none left, at full
 * life (or mana), stunned or dead. The automatic drinks under CONFIG.potion.below stay; the headless runs never send this, so
 * the balance is the same.
 */
export function drinkPotion(g: Game, kind: PotionKind = 'potion'): void {
  const p = g.player;
  const me = g.group[0];
  if (p.supplies[kind] <= 0) return void g.say(refusal(g, 'none', kind), 'red');
  if (me.hp <= 0 || g.zone.phase === 'dead' || g.zone.phase === 'mourn') return void g.say(refusal(g, 'dead', kind), 'red');
  if (p.potionCd > 0) return void g.say(refusal(g, 'cooldown', kind), 'red');
  const fight = fightNow(g);
  if (fight) {
    const r = fight.drinkByHand(kind);
    if (r !== 'ok') g.say(refusal(g, r, kind), 'red');
    return;
  }
  const tier = carriedTier(g, kind);
  if (!tier.item || !tier.heal || !tier.healMax || !tier.cooldownMs) return void g.say(refusal(g, 'none', kind), 'red');
  const unit = heroUnitOf(g);
  // (A refused drink draws nothing.)
  const roll = (): number => tier.heal! + (tier.healMax! > tier.heal! ? g.rng.rez.int(Math.floor(tier.healMax! - tier.heal!) + 1) : 0);
  if (kind === 'mana') {
    // (me.mana is a percent of the pool, as me.hp is of the life.)
    const manaMax = unit.manaMax;
    if (manaMax <= 0 || me.mana >= 99.5) return void g.say(refusal(g, 'full', kind), 'red');
    const amt = roll();
    const real = Math.min(amt, ((100 - me.mana) / 100) * manaMax);
    me.mana = Math.min(100, me.mana + (real / manaMax) * 100);
    return potionDrunk(g, kind, tier, real, p.supplies.mana - 1);
  }
  if (me.hp >= 99.5) return void g.say(refusal(g, 'full', kind), 'red');
  const hpMax = Math.max(1, unit.stats.hpMax);
  const amt = roll();
  const real = Math.min(amt, ((100 - me.hp) / 100) * hpMax);
  me.hp = Math.min(100, me.hp + (real / hpMax) * 100);
  potionDrunk(g, kind, tier, real, p.supplies.potion - 1);
}
