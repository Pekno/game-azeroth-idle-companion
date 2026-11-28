import { CONFIG } from '../../sim/config.ts';
import { isObj, isStr, isNum, isStrList } from './context.ts';
import type { Validator } from './context.ts';

/** At least this many names: an idle game left running at ×8 meets ≈ 10,000 people a day, and a name is a person's id. */
const MIN_PLAYER_NAMES = 5_000_000;

/**
 * The syllables of the players' names (sim/names.ts). A name must glue one way only, or two people would share an id: a middle
 * is exactly a consonant and a vowel, no start is another start and a middle (« Kalo », « Ka » + « lo »), no end a middle and
 * another end; with those, two different pieces can't read as the same word. Every name fits the hero's own limit.
 */
/** Each faction's guilds: a list of names a guild could be given, none twice in the world, none the hero's own by default. */
function rivalGuilds(raw: unknown, factions: unknown, own: unknown, err: (path: string, msg: string) => void): void {
  if (!isObj(raw)) return err('rivalGuilds', 'expected an object');
  const seen = new Set<string>();
  for (const f of Array.isArray(factions) ? factions : []) {
    const id = String((f as { id?: unknown }).id);
    const list = raw[id];
    if (!Array.isArray(list) || !list.length) {
      err(`rivalGuilds.${id}`, 'expected a list of guild names');
      continue;
    }
    for (const name of list) {
      if (!isStr(name) || name.length > CONFIG.guild.nameMax) err(`rivalGuilds.${id}`, `"${String(name)}" is not a guild's name (${CONFIG.guild.nameMax} letters at most)`);
      else if (seen.has(name)) err(`rivalGuilds.${id}`, `"${name}" is there twice`);
      else if (name === own) err(`rivalGuilds.${id}`, `"${name}" is the hero's guild's default name`);
      seen.add(String(name));
    }
  }
}

function playerNames(raw: unknown, err: (path: string, msg: string) => void): void {
  const parts = raw as { start?: unknown; middle?: unknown; end?: unknown } | null | undefined;
  const strs = (k: 'start' | 'middle' | 'end'): string[] => {
    const v = parts?.[k];
    if (!Array.isArray(v) || !v.length || !v.every((x) => typeof x === 'string' && /^\p{L}+$/u.test(x))) {
      err(`playerNames.${k}`, 'expected a list of syllables');
      return [];
    }
    const low = v.map((x: string) => x.toLowerCase());
    if (new Set(low).size !== low.length) err(`playerNames.${k}`, 'duplicate syllables');
    return low;
  };
  const start = strs('start');
  const middle = strs('middle');
  const end = strs('end');
  for (const m of middle) if (!/^[bcdfghjklmnpqrstvwxz][aeiouy]$/.test(m)) err('playerNames.middle', `"${m}" is not a consonant and a vowel`);
  const mids = new Set(middle);
  for (const s of start) if (start.some((b) => b.length === s.length - 2 && s.startsWith(b) && mids.has(s.slice(-2)))) err('playerNames.start', `"${s}" reads as a start and a middle`);
  for (const e of end) if (end.some((b) => b.length === e.length - 2 && e.endsWith(b) && mids.has(e.slice(0, 2)))) err('playerNames.end', `"${e}" reads as a middle and an end`);
  if (start.length && middle.length && end.length) {
    const longest = (l: string[]) => Math.max(...l.map((x) => x.length));
    if (longest(start) + 2 * longest(middle) + longest(end) > CONFIG.heroName.max) err('playerNames', `a name can pass ${CONFIG.heroName.max} letters`);
    if (start.length * middle.length * end.length * (1 + middle.length) < MIN_PLAYER_NAMES) err('playerNames', `expected at least ${MIN_PLAYER_NAMES} names`);
  }
}
const TRAITS = [
  'leeroy', 'afk', 'ninja', 'quitter', 'gear', 'pro', 'generous', 'steady', 'carry',
  'noob', 'tryhard', 'slacker', 'ragequit', 'tunnel', 'careful', 'boosted', 'reroll', 'caller', 'mentor',
  'toxic', 'loyal', 'hopper', 'casual', 'nolife', 'laggy', 'greedy',
];
const BARK_LISTS = ['guildChat', 'wipe', 'thanks', 'needUnusable', 'needNotUpgrade', 'ninjaReactions', 'gsRefusal', 'loyaltyWarn', 'offSpec', 'offSpecWipe', 'tryhardLeaves', 'ragequitLeaves', 'toxicWipe'];
/** The tags whose discovery line barks.tagFound holds (the 17 of the hash), each with a `{who}`. */
const TAG_LINES = ['noob', 'tryhard', 'slacker', 'ragequit', 'tunnel', 'careful', 'boosted', 'reroll', 'caller', 'mentor', 'toxic', 'loyal', 'hopper', 'casual', 'nolife', 'laggy', 'greedy'];
const BARK_LINES = [
  'needTooMany', 'ninjaBrag', 'zoneNinjaComplaint', 'leeroyZone', 'leeroyPull', 'leeroyWin', 'afk',
  'gearShame', 'partnerLeaves', 'quitterLeaves', 'kickGood', 'guildNeeded', 'recruitDecline',
];

export const identity: Validator = (ctx) => {
  const { err, p } = ctx;
  for (const k of ['guildDefaultName', 'leeroyName']) {
    if (!isStr(p[k])) err(k, 'expected a non-empty string');
  }

  rivalGuilds(p.rivalGuilds, p.factions, p.guildDefaultName, err);

  if (!isObj(p.glue) || !isStr(p.glue.account)) err('glue.account', 'expected a non-empty string');
};

export const names: Validator = (ctx) => {
  const { err, p } = ctx;
  playerNames(p.playerNames, err);
};

export const tags: Validator = (ctx) => {
  const { err, p } = ctx;
  if (!isObj(p.traits)) err('traits', 'expected an object');
  else for (const t of TRAITS) if (!isStr(p.traits[t])) err(`traits.${t}`, 'missing label');

  if (!isObj(p.tagLines)) err('tagLines', 'expected an object');
  else {
    for (const t of TRAITS) if (!isStr(p.tagLines[t])) err(`tagLines.${t}`, 'missing line');
    for (const k of Object.keys(p.tagLines)) if (!(TRAITS as readonly string[]).includes(k)) err(`tagLines.${k}`, 'line for an unknown tag');
  }
};

export const barks: Validator = (ctx) => {
  const { err, p } = ctx;
  if (!isObj(p.barks)) err('barks', 'expected an object');
  else {
    for (const k of BARK_LISTS) if (!isStrList(p.barks[k])) err(`barks.${k}`, 'expected a non-empty list');
    for (const k of BARK_LINES) if (!isStr(p.barks[k])) err(`barks.${k}`, 'expected a string');
    const found = p.barks.tagFound;
    if (!isObj(found)) err('barks.tagFound', 'expected a map from tag to line');
    else for (const t of TAG_LINES) if (!isStr(found[t]) || !found[t].includes('{who}')) err(`barks.tagFound.${t}`, 'expected a line with {who}');
  }
};

export const claims: Validator = (ctx) => {
  const { err, p } = ctx;
  // The claims: one list of phrases per band of mastery (CONFIG.mastery.bands, five), each with at least one phrase.
  if (!Array.isArray(p.claims) || p.claims.length !== CONFIG.mastery.bands.length + 1) err('claims', `expected ${CONFIG.mastery.bands.length + 1} lists, one per band of mastery`);
  else p.claims.forEach((l, i) => { if (!isStrList(l) || l.some((x) => !x.trim())) err(`claims[${i}]`, 'expected a non-empty list of non-empty phrases'); });
};

export const drawn: Validator = (ctx) => {
  const { err, p } = ctx;
  // The game objects the game draws, by role.
  if (!isObj(p.objectDisplays) || !isNum(p.objectDisplays.chest) || !Number.isInteger(p.objectDisplays.chest) || p.objectDisplays.chest <= 0) err('objectDisplays', 'expected { chest } GameObjectDisplayInfo ids (positive integers)');
  // The Town's training dummy: a name and the creature display it wears.
  if (!isObj(p.dummy) || typeof p.dummy.name !== 'string' || !p.dummy.name || !isNum(p.dummy.display) || !Number.isInteger(p.dummy.display) || p.dummy.display <= 0 || !isNum(p.dummy.ctype) || !Number.isInteger(p.dummy.ctype) || p.dummy.ctype < 0) err('dummy', 'expected { name, display, ctype } (a CreatureDisplayInfo id, a positive integer; a CreatureType)');
};
