import { tr } from '../i18n/index.ts';
import { CONFIG, type TagRule } from './config.ts';
import { fnv1a } from './rng.ts';
import type { Game } from './game.ts';
import type { Content } from '../content/types.ts';
import type { GuildMember, Mate, Trait } from './types.ts';

/*
 * Mastery: how well a person plays, 0..100, a skill value of their own (the hero's is saved; a stranger's or a
 * member's comes from their name, like their face and their gear: hero.ts mateLook, mate-gear.ts generateGear). It is a function of
 * the name and the tags alone: no draw of a stream, nothing to save for a stranger.
 */

const unit = (s: string): number => fnv1a(s) / 2 ** 32;

/**
 * The mastery a name is born with, before the tags: the sum of three uniforms hashed from it (a bell, Irwin-Hall) set to the mean
 * and standard deviation of CONFIG.mastery.base, rounded and clamped to its [min, max].
 */
export function baseMastery(name: string): number {
  return bell(name, 'mastery');
}

/** The bell of a name on a salt word: three uniforms hashed from `a:<word>:`, `b:<word>:`, `c:<word>:` + the name, clamped to CONFIG.mastery.base. */
function bell(name: string, word: string): number {
  const B = CONFIG.mastery.base;
  const sum = unit(`a:${word}:${name}`) + unit(`b:${word}:${name}`) + unit(`c:${word}:${name}`);
  // Three uniforms: mean 1.5, variance 3/12 = 1/4, so a standard deviation of 1/2.
  const z = (sum - 1.5) / 0.5;
  return Math.min(B.max, Math.max(B.min, Math.round(B.mean + B.sd * z)));
}

/**
 * The JcJ Maîtrise a name is born with: the same bell as `baseMastery` on its own salts (`a:pvp:`, `b:pvp:`, `c:pvp:`), so drawn
 * independently of the JcE one, and no tag moves it. No stream, nothing to save for a stranger.
 */
export const pvpMasteryOf = (name: string): number => bell(name, 'pvp');

/** A person's mastery: the name's base plus each tag's `mastery` offset (CONFIG.tags.rules), kept to 1..99. */
export function masteryOf(name: string, traits: readonly Trait[]): number {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  let m = baseMastery(name);
  for (const t of traits) m += rules[t].mastery ?? 0;
  return Math.min(99, Math.max(1, m));
}

/*
 * The tags of the hash. The old ones are rolled on a stream as they always were (members.ts newMember); the new ones, the lines of
 * CONFIG.tags.lines, come from the name alone, like the rival guilds (rivals.ts): no draw, nothing saved, the same person every
 * time. The salt is a PREFIX: FNV-1a barely mixes the last byte, so a suffix would make two lines' draws near twins.
 */

/**
 * The new tags a name carries, given the tags (`have`) already rolled for that person. The lines in CONFIG.tags.lines' order; a
 * line the person already has a tag of is skipped; in a line one hashed uniform is compared with the running total of the `share`
 * of its tags that have one: the first whose total passes it is given, none when it is past the line's sum. Stops at
 * CONFIG.tags.max tags in all (the old ones counted). A carry has none.
 */
export function hashTags(name: string, have: readonly Trait[]): Trait[] {
  const T = CONFIG.tags;
  const rules: Readonly<Record<Trait, TagRule>> = T.rules;
  const out: Trait[] = [];
  if (have.includes('carry')) return out;
  for (const [line, tags] of Object.entries(T.lines)) {
    if (have.length + out.length >= T.max) break;
    if (tags.some((t) => have.includes(t))) continue;
    const u = unit(`tag:${line}:${name}`);
    let total = 0;
    for (const t of tags) {
      const share = rules[t].share;
      if (share === undefined) continue;
      total += share;
      if (u < total) {
        out.push(t);
        break;
      }
    }
  }
  return out;
}

/** The sum of a lever over a person's tags (the percents a tag adds to how they play: CONFIG.tags.rules[t].play). */
export const tagSum = (traits: readonly Trait[], lever: 'play'): number => {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  let s = 0;
  for (const t of traits) s += rules[t][lever] ?? 0;
  return s;
};

/** The product of a multiplier lever over a person's tags (1 for none): the gear, the finds, the growth. */
export const tagProduct = (traits: readonly Trait[], lever: 'gear' | 'find' | 'growth'): number => {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  let p = 1;
  for (const t of traits) p *= rules[t][lever] ?? 1;
  return p;
};

/** What a person's mastery and tags change in how they play, in percent (CONFIG.mastery.play; 0 at 50 without a `play` tag). */
export interface PlayPercents {
  /** Added to the damage done and the healing done. */
  damage: number;
  heal: number;
  /** A tank's: taken (subtracted from the damage taken) and the threat made. */
  taken: number;
  threat: number;
}

export function playPercents(mastery: number, traits: readonly Trait[]): PlayPercents {
  const P = CONFIG.mastery.play;
  const d = mastery - 50;
  const play = tagSum(traits, 'play');
  return { damage: d * P.damage + play, heal: d * P.heal + play, taken: d * P.tankTaken, threat: d * P.tankThreat };
}

/**
 * A person's mastery wherever the game needs it: the hero's own (saved), a member's saved record (it grows), else what
 * the mate carries, else what their name and their tags give. Every reader goes through here.
 */
export function mateMastery(g: Game, m: Pick<Mate, 'name' | 'traits' | 'mastery' | 'me' | 'guild' | 'comp'>): number {
  if (m.me) return g.player.mastery;
  if (m.guild || m.comp) {
    const saved = g.member(m.name);
    if (saved?.mastery !== undefined) return saved.mastery;
  }
  return m.mastery ?? masteryOf(m.name, m.traits);
}

/**
 * A person's JcJ Maîtrise, the twin of `mateMastery`: the hero's own (saved), a member's or companion's saved one, else what their name
 * gives. A stranger never carries one (`m.mastery` is the JcE value): it is always the name's.
 */
export function matePvpMastery(g: Game, m: Pick<Mate, 'name' | 'me' | 'guild' | 'comp'>): number {
  if (m.me) return g.player.pvpMastery;
  if (m.guild || m.comp) return g.member(m.name)?.pvpMastery ?? pvpMasteryOf(m.name);
  return pvpMasteryOf(m.name);
}

/** The two Maîtrises: JcE (PvE, today's) and JcJ (PvP). */
export type MasteryKind = 'pve' | 'pvp';

/**
 * What a person is, by which of their two Maîtrises is higher: `hybrid` when both reach the band « bon » (masteryBand ≥ 3), else
 * `pvp` when the JcJ one is higher, else `pve` (a tie reads JcE).
 */
export function masteryMind(pve: number, pvp: number): 'pve' | 'pvp' | 'hybrid' {
  if (masteryBand(pve) >= 3 && masteryBand(pvp) >= 3) return 'hybrid';
  return pvp > pve ? 'pvp' : 'pve';
}

/* ---------- what the hero knows of a mastery: bands, the evaluation's stages, the claim ---------- */

/** The band of a mastery, 0..4 (débutant, moyen, correct, bon, excellent): the number of CONFIG.mastery.bands it reaches. */
export function masteryBand(value: number): number {
  let b = 0;
  for (const t of CONFIG.mastery.bands) if (value >= t) b++;
  return b;
}

/** How much of a person's mastery the hero knows (guild.ts audit): nothing, the word, a range, the number. */
export type InsightStage = 'unknown' | 'word' | 'range' | 'known';

/** The stage an `insight` (0..100) reaches: under audit.word nothing, under audit.range the word, under 100 a range, 100 the number. */
export function insightStage(insight: number): InsightStage {
  const A = CONFIG.guild.audit;
  if (insight >= 100) return 'known';
  if (insight >= A.range) return 'range';
  if (insight >= A.word) return 'word';
  return 'unknown';
}

/** Whether the hero knows this member's mastery exactly (their evaluation reached 100). */
export const masteryKnown = (m: { insight?: number; insightPvp?: number }, kind: MasteryKind = 'pve'): boolean => (kind === 'pvp' ? m.insightPvp ?? 0 : m.insight ?? 0) >= 100;

/**
 * The range the hero is told at the `range` stage: audit.rangeWidth points wide, always holding the value, its offset hashed from the
 * name so the value is usually not the centre (it sits 1..width-1 points from the bottom); moved, not shrunk, to stay in 0..100.
 */
export function masteryRange(name: string, value: number, kind: MasteryKind = 'pve'): [number, number] {
  const W = CONFIG.guild.audit.rangeWidth;
  const off = 1 + Math.floor(unit(`${kind === 'pvp' ? 'pvprange' : 'range'}:${name}`) * (W - 1));
  const lo = Math.min(100 - W, Math.max(0, Math.floor(value - off)));
  return [lo, lo + W];
}

/**
 * The band a person claims for themselves (CONFIG.mastery.claim): the true band moved by the sum of the offsets of the tags they have
 * (all of their traits: they know themselves, whatever the hero has seen) when any has one, else honest with probability `honest` by a
 * hashed uniform, otherwise one band up or down (half each). Clamped to the bands. Pure: the same claim every time.
 */
export function claimBand(name: string, traits: readonly Trait[], value: number): number {
  const C = CONFIG.mastery.claim;
  const top = CONFIG.mastery.bands.length;
  const band = masteryBand(value);
  let shift = 0;
  let tagged = false;
  for (const t of traits) {
    const d = C.tags[t];
    if (d === undefined) continue;
    tagged = true;
    shift += d;
  }
  if (!tagged) {
    const u = unit(`claim:${name}`);
    if (u >= C.honest) shift = unit(`claimdir:${name}`) < 0.5 ? -1 : 1;
  }
  return Math.min(top, Math.max(0, band + shift));
}

/** The phrase a person says of themselves: one of the claimed band's (base.json claims), picked by the name's hash. */
export function claimPhrase(content: Pick<Content, 'claims'>, name: string, traits: readonly Trait[], value: number): string {
  const list = content.claims[claimBand(name, traits, value)];
  return list[fnv1a(`phrase:${name}`) % list.length];
}

/**
 * The hero learns `pts` points of a member's mastery of a `kind`: JcE (the default) while they are under evaluation (`audit`), JcJ
 * while they are under evaluation or their JcE is already known (the slot is not needed once it is: the road's PvP fights are rare).
 * Capped at 100, where the JcE evaluation ends by itself (the slot frees) and the guild's chat says the number; the JcJ one never
 * touches `audit`. Not rounded (a tick of the road is ≈ 5e-4 of a point; the save rounds); the UI is told only when the whole number moves.
 */
export function gainInsight(g: Game, m: GuildMember, pts: number, kind: MasteryKind = 'pve'): void {
  if (!(pts > 0)) return;
  if (kind === 'pvp') {
    if (!m.audit && !masteryKnown(m)) return;
    const before = m.insightPvp ?? 0;
    const after = Math.min(100, before + pts);
    m.insightPvp = after;
    if (after >= 100 && before < 100) {
      g.say(tr`[Guilde] Tu connais maintenant la maîtrise JcJ de ${m.name} : ${Math.floor(m.pvpMastery ?? pvpMasteryOf(m.name))}.`, 'guild', 'guild');
      g.touch('guild', 'save', 'party');
    } else if (Math.floor(after) !== Math.floor(before)) g.touch('guild', 'save');
    return;
  }
  if (!m.audit) return;
  const before = m.insight ?? 0;
  const after = Math.min(100, before + pts);
  m.insight = after;
  if (after >= 100) {
    delete m.audit;
    g.say(tr`[Guilde] Tu connais maintenant la maîtrise JcE de ${m.name} : ${Math.floor(m.mastery ?? masteryOf(m.name, m.traits))}.`, 'guild', 'guild');
    g.touch('guild', 'save', 'party');
  } else if (Math.floor(after) !== Math.floor(before)) g.touch('guild', 'save');
}

/* ---------- learning from bosses ---------- */

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** What a boss fight teaches: the points of one person at `mastery`, before their tags (CONFIG.mastery.growth, × (100 − mastery) / 50). */
export function bossGain(mastery: number, kind: 'dungeon' | 'raid', opts: { first?: boolean; wipe?: boolean } = {}): number {
  const G = CONFIG.mastery.growth;
  const base = kind === 'raid' ? G.raidBoss : G.dungeonBoss;
  return (base * (opts.first ? G.firstKill : 1) * (opts.wipe ? G.wipe : 1) * (100 - mastery)) / 50;
}

/**
 * A BOSS fight of a dungeon or a raid is over (a win, or a wipe at the share CONFIG.mastery.growth.wipe): the hero, and the members
 * in the fight, gain `bossGain` points of mastery, × the tags' `growth` lever of each (a tryhard learns faster, a
 * slacker slower), × a mentor's `groupGrowth` when someone ELSE in the fight is one. `first`: the hero's first kill of this boss.
 * Strangers do not learn (they are not saved). The hero is capped at 100, the others at 99; a gain that moves the hero's whole
 * number says so in the chat. `seats`: everyone in the fight (the run's mates, a raid's other seats), `raidMembers`: a raid's guild members.
 */
export function learnFromBoss(g: Game, seats: readonly Mate[], kind: 'dungeon' | 'raid', opts: { first?: boolean; wipe?: boolean } = {}, raidMembers: readonly string[] = []): void {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  const present = seats.filter((m) => !m.gone && !m.pet);
  for (const m of present) {
    // A mentor teaches the others in the fight, not themselves; two mentors do not stack.
    let teach = 1;
    for (const o of present) if (o !== m && o.traits.includes('mentor')) teach = Math.max(teach, rules.mentor.groupGrowth ?? 1);
    if (m.me) {
      const p = g.player;
      const before = p.mastery;
      const after = Math.min(100, round2(before + bossGain(before, kind, opts) * teach));
      if (after === before) continue;
      p.mastery = after;
      if (Math.floor(after) !== Math.floor(before)) g.say(tr`Ta maîtrise JcE passe à ${Math.floor(after)}.`, 'gold');
      g.touch('save');
      continue;
    }
    if (!(m.guild || m.comp || raidMembers.includes(m.name))) continue;
    const saved = g.member(m.name);
    if (!saved) continue;
    // A boss fought with the hero, killed or not (the profile's count).
    saved.bosses = (saved.bosses ?? 0) + 1;
    // The evaluation goes on whatever their mastery does (a capped one still teaches the hero how they play).
    gainInsight(g, saved, (kind === 'raid' ? CONFIG.guild.audit.raidBoss : CONFIG.guild.audit.dungeonBoss) * (opts.wipe ? CONFIG.guild.audit.wipe : 1));
    const before = saved.mastery ?? masteryOf(saved.name, saved.traits);
    const after = Math.min(99, round2(before + bossGain(before, kind, opts) * tagProduct(saved.traits, 'growth') * teach));
    if (after === before) continue;
    saved.mastery = after;
    m.mastery = after;
    g.touch('save', 'guild');
  }
}

/* ---------- learning from the road's PvP fights ---------- */

/**
 * A road PvP fight is over (a win, the flight included, or a loss at the share CONFIG.mastery.growth.wipe): the hero and the members in
 * the group gain JcJ Maîtrise, `growth.pvpFight × (100 − JcJ) / 50`, × the tags' `growth` and a mentor's `groupGrowth`, as `learnFromBoss`
 * does; a saved member's JcJ evaluation moves by `audit.pvpFight`. Strangers learn nothing; `bosses` is not touched; no stream is drawn.
 * The caller says whether any enemy was worth honor (a fight of gray enemies teaches nothing).
 */
export function learnFromPvp(g: Game, seats: readonly Mate[], opts: { wipe?: boolean } = {}): void {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  const G = CONFIG.mastery.growth;
  const A = CONFIG.guild.audit;
  const share = opts.wipe ? G.wipe : 1;
  const present = seats.filter((m) => !m.gone && !m.pet);
  for (const m of present) {
    let teach = 1;
    for (const o of present) if (o !== m && o.traits.includes('mentor')) teach = Math.max(teach, rules.mentor.groupGrowth ?? 1);
    const gain = (v: number): number => (G.pvpFight * share * (100 - v)) / 50;
    if (m.me) {
      const p = g.player;
      const before = p.pvpMastery;
      const after = Math.min(100, before + gain(before) * teach);
      if (after === before) continue;
      p.pvpMastery = after;
      if (Math.floor(after) !== Math.floor(before)) g.say(tr`Ta maîtrise JcJ passe à ${Math.floor(after)}.`, 'gold');
      g.touch('save');
      continue;
    }
    if (!(m.guild || m.comp)) continue;
    const saved = g.member(m.name);
    if (!saved) continue;
    gainInsight(g, saved, A.pvpFight * (opts.wipe ? A.wipe : 1), 'pvp');
    const before = saved.pvpMastery ?? pvpMasteryOf(saved.name);
    const after = Math.min(99, before + gain(before) * tagProduct(saved.traits, 'growth') * teach);
    if (after === before) continue;
    saved.pvpMastery = after;
    g.touch('save', 'guild');
  }
}
