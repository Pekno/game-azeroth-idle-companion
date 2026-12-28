import { tr } from '../i18n/index.ts';
import type { Content, NodeDef, ProfessionDef, ProfessionId } from '../content/types.ts';
import { PROFESSIONS } from '../content/types.ts';
import { checkAch } from './achievements.ts';
import { forgetCraftData } from './crafting.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { fnv1a, Rng } from './rng.ts';
import { racialSkill } from './racial-world.ts';
import { money } from './text.ts';
import type { Mate } from './types.ts';

/*
 * The gathering professions (Mining, Herbalism, Skinning; the owner, 2026-11-02): up to CONFIG.professions.max per hero, learned
 * and ranked up at the Town's profession trainer for gold, the skill rising by use on the road (zone.ts: a node step, a
 * corpse skinned). The rules are the genre's (CMaNGOS's UpdateGatherSkill, SkinningLevel); the numbers are in
 * CONFIG.professions. A partner of the group may gather when the hero can't (their professions come from their name's
 * hash: nothing is drawn, nothing is saved).
 */

const P = CONFIG.professions;

/** The profession's def in the world (always there: the validation asks for the three). */
export function professionOf(content: Content, id: ProfessionId): ProfessionDef {
  return content.professions.find((p) => p.id === id)!;
}

/** The main professions the hero holds, the gatherers and the crafts together (Smelting is Mining's and takes none): at most CONFIG.professions.max. */
export const professionSlots = (p: { professions: object; crafts: object }): number => Object.keys(p.professions).length + Object.keys(p.crafts).length;

/** The rank (0..3) a cap or a skill falls in: the first whose cap holds it (the last above them all). */
export function rankIndex(value: number): number {
  const k = P.ranks.findIndex((r) => value <= r.max);
  return k < 0 ? P.ranks.length - 1 : k;
}

/** « Apprenti », « Compagnon », « Expert », « Artisan » (the base's names). */
export const rankName = (content: Content, i: number): string => content.professionRanks[i] ?? P.ranks[i].name;

/** « Minage », « Herboristerie », « Dépeçage ». */
export const profName = (content: Content, id: ProfessionId): string => content.professionNames[id].name;

/** The gathering spell of a rank (a spell of the world), and its cast time in ms (the client's). */
export const castSpell = (content: Content, id: ProfessionId, rank: number): number => professionOf(content, id).castSpells[rank];
export const castMs = (content: Content, id: ProfessionId, rank: number): number => professionOf(content, id).castMs[rank];

/** The skill Skinning asks for a monster of this level (CMaNGOS: 0 below 10, 10 a level to 20, then 5 a level). */
export const skinReq = (level: number): number => (level < 10 ? 0 : level < 20 ? (level - 10) * 10 : level * 5);

/* ---------- the partners ---------- */

/** A name's professions: 0, 1 or 2 distinct ones (4 in 10, 4 in 10, 2 in 10), from its hash alone. */
export function mateProfessions(name: string): ProfessionId[] {
  const r = new Rng(fnv1a(`prof:${name}`));
  const x = r.next();
  const n = x < 0.4 ? 0 : x < 0.8 ? 1 : 2;
  return r.shuffle([...PROFESSIONS]).slice(0, n);
}

/**
 * A partner's skill: 0 when it isn't theirs, else their level times CONFIG.professions.mate.perLevel, capped by the rank
 * their level allows (the highest whose rankLevels is reached, the first below them all). A stranger of the zone is at the
 * hero's level (`m.level` unset).
 */
export function mateSkill(m: Mate, prof: ProfessionId, heroLevel: number): number {
  if (m.me || !mateProfessions(m.name).includes(prof)) return 0;
  return levelSkill(m.level ?? heroLevel);
}

/** The skill cap the rank their level allows holds (the highest rank whose rankLevels is reached, the first below them all). */
export function levelCap(level: number): number {
  let k = 0;
  P.mate.rankLevels.forEach((l, i) => {
    if (l <= level) k = i;
  });
  return P.ranks[k].max;
}

/** The skill a person of this level has: their level times CONFIG.professions.mate.perLevel, under the rank cap their level allows. */
export const levelSkill = (level: number): number => Math.min(Math.floor(level * P.mate.perLevel), levelCap(level));

/* ---------- the hero ---------- */

/** The hero's skill in a profession: 0 when they don't have it. */
export const heroSkill = (g: Game, prof: ProfessionId): number => g.player.professions[prof]?.skill ?? 0;

/** Who gathers what asks `req`: the hero when they have the profession at that skill, else the first partner who can, else nobody. */
export function gathererFor(g: Game, prof: ProfessionId, req: number): Mate | null {
  const mine = g.player.professions[prof];
  const me = g.group.find((m) => m.me);
  if (mine && mine.skill + racialSkill(g, prof) >= req && me) return me;
  return g.group.find((m) => !m.me && mateSkill(m, prof, g.player.level) >= Math.max(1, req)) ?? null;
}

/** The current zone's nodes of a profession the hero can gather now, and how many of them stand there (their weights: the dump's spawn points, pools and respawn). Empty without the profession. */
export function gatherNodes(g: Game, prof: ProfessionId): { pool: NodeDef[]; standing: number } {
  const mine = g.player.professions[prof];
  const pool = mine ? g.zoneDef().nodes.filter((n) => n.prof === prof && mine.skill + racialSkill(g, prof) >= n.skill) : [];
  return { pool, standing: pool.reduce((s, n) => s + n.weight, 0) };
}

/** The hero has the profession, but not at the skill `req` asks. */
export function heroShort(g: Game, prof: ProfessionId, req: number): boolean {
  const mine = g.player.professions[prof];
  return !!mine && mine.skill + racialSkill(g, prof) < req;
}

/** The rank (0..3) a gatherer casts at: the hero's by their cap, a partner's by their skill. */
export function gathererRank(g: Game, who: Mate, prof: ProfessionId): number {
  return who.me ? rankIndex(g.player.professions[prof]?.max ?? 0) : rankIndex(mateSkill(who, prof, g.player.level));
}

/**
 * The chance, in thousandths, that a use gives a skill point (CMaNGOS SkillGainChance): 100 % while the skill is under the
 * node's + bands[0], 75 % under + bands[1], 25 % under + bands[2], none above; Mining and Skinning shift it right once
 * every `steps` points of skill (the shift is on the thousandths, as the server's).
 */
export function skillUpChance(prof: ProfessionId, skill: number, req: number): number {
  const S = P.skillUp;
  const d = skill - req;
  const base = d < S.bands[0] ? S.orange : d < S.bands[1] ? S.yellow : d < S.bands[2] ? S.green : 0;
  const step = S.steps[prof];
  return step > 0 ? (base * 10) >> Math.floor(skill / step) : base * 10;
}

/**
 * A use gathered what asks `req`: maybe a point of skill (never past the rank's cap). One draw on `rng.gather`, only when
 * the chance is not nil. True when the skill rose (« Ta compétence en Minage augmente (12). »).
 */
export function gatherSkillUp(g: Game, prof: ProfessionId, req: number): boolean {
  const mine = g.player.professions[prof];
  if (!mine || mine.skill >= mine.max) return false;
  const chance = skillUpChance(prof, mine.skill, req);
  if (chance <= 0 || g.rng.gather.int(1000) >= chance) return false;
  mine.skill++;
  g.say(tr`Ta compétence en ${profName(g.content, prof)} augmente (${mine.skill}).`, 'dim');
  checkAch(g, 'profession');
  g.touch('hud', 'save');
  return true;
}

/* ---------- the trainer ---------- */

/** Why a profession's trainer can't be reached now (null: the hero is at the Town in the zone). */
export function townBlock(g: Game): string | null {
  if (g.mode !== 'zone' || g.queue) return tr('Tu ne peux pas apprendre un métier en groupe.');
  if (!g.zone.shop) return tr('L’entraîneur des métiers est en ville : passe la nuit à l’auberge.');
  return null;
}

/** The rank the next lesson of a profession is (0 to learn it), or null at Artisan. */
export function nextRank(g: Game, prof: ProfessionId): number | null {
  const mine = g.player.professions[prof];
  if (!mine) return 0;
  const k = rankIndex(mine.max) + 1;
  return k < P.ranks.length ? k : null;
}

/** Why the hero can't learn (or rank up) a profession now (null: they can). */
export const learnBlock = (g: Game, prof: ProfessionId): string | null => townBlock(g) ?? learnNeed(g, prof);

/** What the next lesson of a profession still asks, the Town aside (null: nothing): the slot, the rank, the skill, the level, the gold. */
export function learnNeed(g: Game, prof: ProfessionId): string | null {
  const p = g.player;
  const have = p.professions[prof];
  if (!have && professionSlots(p) >= P.max) return tr('Tu connais déjà deux métiers.');
  const k = nextRank(g, prof);
  if (k === null) return tr('Tu es déjà Artisan.');
  const rank = professionOf(g.content, prof).ranks[k];
  const name = profName(g.content, prof);
  if ((have?.skill ?? 0) < rank.reqSkill) return tr`Il te faut ${rank.reqSkill} en ${name} pour le rang suivant.`;
  if (p.level < rank.level) return tr`Dès le niveau ${rank.level}.`;
  if (p.gold < rank.cost) return tr`Il te faut ${money(rank.cost)}.`;
  return null;
}

/** « Apprendre » or « Rang suivant » at the profession trainer (the `learnProfession` command): pays the rank's flat price. */
export function learn(g: Game, prof: ProfessionId): boolean {
  const why = learnBlock(g, prof);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const k = nextRank(g, prof)!;
  p.gold -= professionOf(g.content, prof).ranks[k].cost;
  const have = p.professions[prof];
  if (have) have.max = P.ranks[k].max;
  else p.professions[prof] = { skill: 1, max: P.ranks[k].max };
  const name = profName(g.content, prof);
  g.say(k === 0 ? tr`Tu apprends ${name} (${rankName(g.content, k)}).` : tr`Te voilà ${rankName(g.content, k)} en ${name}.`, 'gold');
  g.touch('save', 'hud', 'inventory', 'shop');
  return true;
}

/** « Oublier » (the `unlearnProfession` command): free, and the skill is lost. */
export function unlearn(g: Game, prof: ProfessionId): boolean {
  const why = townBlock(g);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  if (!g.player.professions[prof]) return false;
  delete g.player.professions[prof];
  // Smelting is Mining's: its recipes go with it.
  if (prof === 'mining') forgetCraftData(g, 'smelting');
  g.say(tr`Tu oublies ${profName(g.content, prof)}.`, 'gold');
  g.touch('save', 'hud', 'shop');
  return true;
}
