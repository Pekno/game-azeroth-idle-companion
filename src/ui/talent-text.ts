import { enOf } from '../content/names.ts';
import { lang, percent, pl, tr } from '../i18n/index.ts';
import { matches } from '../sim/combat/mods.ts';
import { FORM_BITS } from '../sim/combat/spells.ts';
import type { ClassSpellLine, Content, NoMechanic, ProcEvent, School, SpellDef, SpellModOp, TalentDef, TalentFx } from '../content/types.ts';
import { and, de, type ModScope, num, or, type Phrase, POWER_FR, SCHOOL_OF, schoolWords, spellPhrases, STAT_OWN } from './aura-text.ts';
import { spellName } from './combat-log.ts';
import { castText, costText, cooldownOf, describe, seconds } from './spell-text.ts';
import { PENDING_TALENTS, TALENT_NOUN, TALENT_SCOPE, TALENT_WHAT, TALENT_WHY } from './talent-text/none.ts';
import { TEXT as DRUID } from './talent-text/druid.ts';
import { TEXT as HUNTER } from './talent-text/hunter.ts';
import { TEXT as MAGE } from './talent-text/mage.ts';
import { TEXT as PALADIN } from './talent-text/paladin.ts';
import { TEXT as PRIEST } from './talent-text/priest.ts';
import { TEXT as ROGUE } from './talent-text/rogue.ts';
import { TEXT as SHAMAN } from './talent-text/shaman.ts';
import { TEXT as WARLOCK } from './talent-text/warlock.ts';
import { TEXT as WARRIOR } from './talent-text/warrior.ts';

/*
 * A talent's description in French, rank by rank, generated from its effects (`TalentDef.fx`): the game's text says what the sim applies,
 * since the world carries no description of the client's, so it cannot disagree with the game. DOM-free. One string per sentence; the window's
 * tooltip (ui/talents.ts) shows them in gold, then the grey line of what the game does not play. The voice is the window's: « tu », « tes ».
 * What a talent's spell or proc does is said by the spell's own effects (ui/aura-text.ts); the hand-written scripts have their sentences in
 * `ui/talent-text/<class>.ts`, and the talents with no effect at all a sentence of what they do in Classic in `ui/talent-text/none.ts`.
 */

/** Why a talent, or part of it, has no mechanic in the game, in the sentence that finishes « Sans effet dans ce jeu : … ». */
export const NO_MECHANIC_TEXT: Readonly<Record<NoMechanic, string>> = {
  pushback: tr('les sorts ne sont jamais retardés par les coups reçus'),
  radius: tr('les zones d’effet n’ont pas de rayon'),
  moveSpeed: tr('il n’y a pas de vitesse de déplacement en combat'),
  range: tr('la portée ne compte pas'),
  dispelResist: tr('les effets ne sont jamais dissipés en combat'),
  // (Aura 117 is played now, as `mechResist`; the code stays for a hand-tabled effect the game still has no mechanic for.)
  mechanicResist: tr('cette résistance à un contrôle n’est pas jouée en combat'),
  stealth: tr('le camouflage ne se joue pas en combat'),
  noSpell: tr('le sort qu’il modifie n’est pas dans le jeu'),
  other: tr('pas encore dans le jeu'),
};

/** The French sentence of a hand-written talent script (`TalentFx` `k: 'script'`), by its id, from the value of the rank held (`v`) and its second value (`v2`): one file a class, `ui/talent-text/<class>.ts`. */
export const SCRIPT_TEXT: Record<string, (v: number, v2: number) => string> = { ...DRUID, ...HUNTER, ...MAGE, ...PALADIN, ...PRIEST, ...ROGUE, ...SHAMAN, ...WARLOCK, ...WARRIOR };

/** What a talent with nothing to say reads (no talent of the world does: the test keeps it so). */
export const FALLBACK_TEXT = tr('Effet de talent.');

/* ---------- scope: the weapons and the forms an effect needs ---------- */

const WEAPON_FR: Readonly<Record<string, string>> = {
  twoHand: tr('une arme à deux mains'), oneHand: tr('une arme à une main'), sword: tr('une épée'), axe: tr('une hache'), mace: tr('une masse'), polearm: tr('une arme d’hast'), staff: tr('un bâton'), fist: tr('une arme de pugilat'), dagger: tr('une dague'),
  wand: tr('une baguette'), bow: tr('un arc'), gun: tr('une arme à feu'), crossbow: tr('une arbalète'), shield: tr('un bouclier'), thrown: tr('une arme de jet'),
};
const MELEE_KINDS = ['axe', 'dagger', 'fist', 'mace', 'polearm', 'staff', 'sword'];
const ONE_HANDED = ['axe', 'dagger', 'fist', 'mace', 'sword'];
const TWO_HANDED = ['axe', 'mace', 'polearm', 'staff', 'sword'];

/** « avec une hache », « en mêlée » (every melee weapon: `skipMelee` leaves that one out where the sentence already says it). */
function weaponPhrase(kinds: readonly string[] | undefined, skipMelee = false): string {
  if (!kinds?.length) return '';
  const set = [...new Set(kinds)].sort();
  // (Every melee weapon, with or without the fist weapons: the paladin's Precision leaves them out.)
  if (MELEE_KINDS.filter((k) => set.includes(k)).length >= 6 && set.every((k) => MELEE_KINDS.includes(k))) return skipMelee ? '' : tr('en mêlée');
  const same = (kinds2: readonly string[]): boolean => kinds2.length === set.length && kinds2.every((k) => set.includes(k));
  if (same(ONE_HANDED)) return tr('avec une arme à une main');
  if (same(TWO_HANDED)) return tr('avec une arme à deux mains');
  const names = set.map((k) => WEAPON_FR[k] ?? k);
  return names.length <= 5 ? tr`avec ${or(names)}` : tr`avec une arme parmi : ${set.map((k) => (WEAPON_FR[k] ?? k).replace(/^(une|un) /, '')).join(', ')}`;
}

const FORM_WORDS: ReadonlyArray<readonly [bits: number, text: string]> = [
  [FORM_BITS.cat, tr('en forme de félin')], [FORM_BITS.bear, tr('en forme d’ours')], [FORM_BITS.travel, tr('en forme de voyage')], [FORM_BITS.battle, tr('en posture de combat')],
  [FORM_BITS.defensive, tr('en posture défensive')], [FORM_BITS.berserker, tr('en posture berserker')], [FORM_BITS.stealth, tr('en camouflage')],
];

/** « en posture défensive » for a form bitmask (`TalentFxScope.forms`). */
function formPhrase(forms: number | undefined): string {
  if (!forms) return '';
  return or(FORM_WORDS.filter(([bits]) => bits > 0 && (forms & bits) === bits).map(([, t]) => t));
}

/** The scope's words after a sentence's body: the forms, then the weapons. */
const scopeTail = (fx: TalentFx, skipMelee = false, skipWeapons = false): string => [formPhrase(fx.forms), skipWeapons ? '' : weaponPhrase(fx.weapon, skipMelee)].filter(Boolean).join(' ');

/** What a sentence about the owner says of the hunter's pet instead: « Ton familier : … » with his own pronouns and possessives. */
function petize(s: string): string {
  if (lang() !== 'fr') return petizeEn(s);
  const out = s
    .replace(/\bque tu (infliges|subis|génères)\b/g, (_, v: string) => `qu’il ${v.slice(0, -1)}`)
    .replace(/\bte soigner\b/g, 'se soigner')
    .replace(/\bt’(\w)/g, 'lui $1')
    .replace(/\bte (?=\w)/g, 'lui ')
    .replace(/\b[Tt]es\b/g, (m) => (m === 'Tes' ? 'Ses' : 'ses'))
    .replace(/\bton\b/g, 'son')
    .replace(/\bta\b/g, 'sa')
    .replace(/\btu\b/g, 'il');
  return tr`Ton familier : ${out.charAt(0).toLowerCase()}${out.slice(1)}`;
}

/** The same in English: « you deal » reads « it deals », « your » « its ». */
function petizeEn(s: string): string {
  const out = s
    .replace(/\b([Yy])ou (deal|take|generate|do)\b/g, (_, y: string, v: string) => `${y === 'Y' ? 'It' : 'it'} ${v}${v === 'do' ? 'es' : 's'}`)
    .replace(/\bYour\b/g, 'Its')
    .replace(/\byour\b/g, 'its')
    .replace(/\byou\b/g, 'it');
  return tr`Ton familier : ${out.charAt(0).toLowerCase()}${out.slice(1)}`;
}

/** A sentence ended with its scope and its full stop; for the hunter's pet (`to: 'pet'`) it reads « Ton familier : … ». */
function sentence(fx: TalentFx, body: string, skipMelee = false, skipWeapons = false): string {
  const tail = scopeTail(fx, skipMelee, skipWeapons);
  const s = `${body}${tail ? ` ${tail}` : ''}.`;
  return fx.to === 'pet' ? petize(s) : s;
}

/* ---------- the stats ---------- */

/** A power's maximum by the dump's power type (0 mana, 1 rage, 2 focus, 3 energy). */
const POWER_MAX = [tr('ton mana maximal'), tr('ta rage maximale'), tr('ta focalisation maximale'), tr('ton énergie maximale')] as const;

/** A weapon skill's name by its client SkillLine id. */
const SKILL_FR: Readonly<Record<number, string>> = {
  43: tr('les épées'), 44: tr('les haches'), 45: tr('les arcs'), 46: tr('les armes à feu'), 54: tr('les masses'), 55: tr('les épées à deux mains'), 95: tr('la défense'), 136: tr('les bâtons'),
  160: tr('les masses à deux mains'), 162: tr('les mains nues'), 172: tr('les haches à deux mains'), 173: tr('les dagues'), 176: tr('les armes de jet'), 226: tr('les arbalètes'), 228: tr('les baguettes'), 229: tr('les armes d’hast'),
};

/** What a mechanic resistance (aura 117's misc, the dump's Mechanics ids) resists, in a sentence's words. */
const MECHANIC_FR: Readonly<Record<number, string>> = {
  1: tr('aux charmes'), 5: tr('aux peurs'), 7: tr('aux immobilisations'), 10: tr('au sommeil'), 11: tr('aux ralentissements'), 12: tr('aux étourdissements'), 13: tr('aux métamorphoses'), 14: tr('aux saignements'),
};
/** The creature types a damage bonus names (aura 59's misc: the mask of CreatureDef.ctype - 1). */
const CTYPE_FR: Readonly<Record<number, string>> = { 1: tr('aux bêtes'), 2: tr('aux dragons'), 4: tr('aux démons'), 8: tr('aux élémentaires'), 16: tr('aux géants'), 32: tr('aux morts-vivants'), 64: tr('aux humanoïdes') };

/** One `stat` effect at a rank's value. */
function statText(fx: Extract<TalentFx, { k: 'stat' }>, v: number): string {
  const words = schoolWords(fx.misc);
  const abs = num(Math.abs(v));
  const pct = `${abs}${percent()}`;
  const dir = v < 0 ? tr('Réduit') : tr('Augmente');
  const more = (what: string): string => tr`${dir} ${what} de ${pct}`;
  const points = (what: string): string => tr`${dir} ${what} de ${abs}`;
  switch (fx.aura) {
    case 'crit': return sentence(fx, more(tr('tes chances de coup critique')));
    case 'hit': return sentence(fx, more(tr('tes chances de toucher')));
    case 'spellHit': return sentence(fx, more(tr('tes chances de toucher avec les sorts')));
    case 'spellCrit': return sentence(fx, more(tr`tes chances de coup critique avec les sorts${words ? ` ${words}` : ''}`));
    case 'parry': return sentence(fx, more(tr('tes chances de parer')));
    case 'dodge': return sentence(fx, more(tr('tes chances d’esquiver')));
    case 'block': return sentence(fx, more(tr('tes chances de bloquer')));
    case 'damageDonePct': return sentence(fx, more(words ? tr`les dégâts ${words} que tu infliges` : tr('tous les dégâts que tu infliges')));
    case 'damageTakenPct': return sentence(fx, words ? tr`${dir} les dégâts ${words} que tu subis de ${pct}` : tr`${dir} tous les dégâts que tu subis de ${pct}`);
    case 'healingTakenPct': return sentence(fx, more(tr('les soins que tu reçois')));
    case 'threatPct': return sentence(fx, tr`${dir} la menace que tu génères${words ? tr` avec les dégâts ${words}` : ''} de ${pct}`);
    case 'armorPct': case 'armorBasePct': return sentence(fx, more(tr('la valeur d’armure de tes objets')));
    case 'armor': return sentence(fx, points(tr('ton armure')));
    case 'hpPct': return sentence(fx, more(tr('ta vie maximale')));
    case 'hp': return sentence(fx, points(tr('ta vie maximale')));
    case 'statPct': return sentence(fx, more(STAT_OWN[fx.misc ?? 0] ?? tr('tes caractéristiques')));
    case 'stat': return sentence(fx, points(fx.misc !== undefined ? STAT_OWN[fx.misc] ?? tr('tes caractéristiques') : tr('tes caractéristiques')));
    case 'resist': return sentence(fx, points(words === 'magiques' ? tr('toutes tes résistances magiques') : words ? tr`ta résistance ${words}` : tr('toutes tes résistances')));
    case 'resistPct': return sentence(fx, more(tr('tes résistances')));
    case 'spellPen': return sentence(fx, tr`Tes sorts ${words ? `${words} ` : ''}ignorent ${abs} points de résistance de la cible`);
    case 'castRegen': return sentence(fx, tr`Permet à ${pct} de ta régénération de mana de se poursuivre pendant l’incantation`);
    case 'manaRegen': return sentence(fx, tr`Te rend ${abs} point${pl(Math.abs(v))} de mana à intervalles réguliers`);
    case 'manaRegenPct': return sentence(fx, more(tr('ta régénération de mana')));
    case 'hpRegen': return sentence(fx, tr`Te rend ${abs} point${pl(Math.abs(v))} de vie à intervalles réguliers`);
    case 'powMax': return sentence(fx, points(POWER_MAX[fx.misc ?? 3] ?? tr('ta ressource maximale')));
    case 'powMaxPct': return sentence(fx, more(POWER_MAX[fx.misc ?? 0] ?? tr('ta ressource maximale')));
    // (The skill names the weapon: no « avec une masse » again.)
    case 'skill': return sentence(fx, points(tr`ta compétence avec ${SKILL_FR[fx.misc ?? -1] ?? tr('les armes')}`), false, true);
    case 'haste': return sentence(fx, more(tr('ta vitesse d’attaque')));
    case 'rangedHaste': return sentence(fx, more(tr('ta vitesse d’attaque à distance')));
    case 'castSpeed': return sentence(fx, more(tr('ta vitesse d’incantation')));
    case 'ap': case 'meleePower': return sentence(fx, points(tr('ta puissance d’attaque')));
    case 'rap': return sentence(fx, points(tr('ta puissance d’attaque à distance')));
    case 'spellPower': return sentence(fx, points(tr`ta puissance des sorts${words ? ` ${words}` : ''}`));
    case 'healing': return sentence(fx, points(tr('ta puissance de soins')));
    case 'speed': return sentence(fx, more(tr('ta vitesse de déplacement')));
    case 'powerCostPct': return sentence(fx, more(tr('le coût de tes sorts')));
    case 'mechResist': return sentence(fx, tr`Tes chances de résister ${MECHANIC_FR[fx.misc ?? 0] ?? tr('à certains contrôles')} augmentent de ${pct}`);
    case 'pushbackResist': return sentence(fx, tr`Te donne ${pct} de chances que les dégâts subis ne retardent pas ton incantation`);
    case 'damageVsType': return sentence(fx, more(tr`les dégâts que tu infliges ${CTYPE_FR[fx.misc ?? 0] ?? tr('à certaines créatures')}`));
    default: return sentence(fx, tr`${dir} ${fx.aura} de ${abs}`);
  }
}

/* ---------- the spell modifiers ---------- */

const SPELLS = new WeakMap<Content, Map<string, ClassSpellLine[]>>();
const EXTRA = new WeakMap<Content, Map<string, SpellDef[]>>();

/**
 * Whether a spell lays a weapon enchant whose companion spell the modifier names (`weaponEnchant.reach`), the spell itself or through its totem and the totem's
 * pulses: Elemental Weapons names Rockbiter's and Windfury's, Improved Weapon Totems the Windfury and Flametongue Totems'.
 */
function enchantMatches(content: Content, s: SpellDef, fam: number, bits: bigint, depth = 0): boolean {
  if (depth > 3) return false;
  return s.effects.some((e) => {
    if (e.kind === 'weaponEnchant') return !!e.reach && e.reach.fam === fam && (BigInt(e.reach.mask) & bits) !== 0n;
    const via = e.kind === 'summon' ? e.totemSpell : e.kind === 'aura' && e.aura === 'periodicTrigger' ? e.spell : undefined;
    const next = via != null ? content.spells[via] : undefined;
    return !!next && enchantMatches(content, next, fam, bits, depth + 1);
  });
}

/** The class lines a modifier (family, flag mask) matches in the talent's class, in the class's order: the engine's own test on every rank of a line (and on its enchant's companion spell). */
function linesOf(content: Content, def: TalentDef, fam: number, mask: string): ClassSpellLine[] {
  const cls = content.talentTabs.find((t) => t.id === def.tab)?.cls;
  if (!cls) return [];
  let cache = SPELLS.get(content);
  if (!cache) SPELLS.set(content, (cache = new Map()));
  const key = `${cls}|${fam}|${mask}`;
  let hit = cache.get(key);
  if (!hit) {
    const bits = BigInt(mask);
    hit = (content.classSpells[cls]?.lines ?? []).filter((l) => l.ranks.some((r) => content.spells[r.id] && (matches(fam, bits, content.spells[r.id]) || enchantMatches(content, content.spells[r.id], fam, bits))));
    cache.set(key, hit);
  }
  return hit;
}

/** The spells of the family a modifier matches that are no class line (the totems' own spells, the pets' spells, the judgements), one per name. */
function extraOf(content: Content, def: TalentDef, fam: number, mask: string): SpellDef[] {
  const cls = content.talentTabs.find((t) => t.id === def.tab)?.cls ?? '';
  let cache = EXTRA.get(content);
  if (!cache) EXTRA.set(content, (cache = new Map()));
  const key = `${cls}|${fam}|${mask}`;
  let hit = cache.get(key);
  if (!hit) {
    const bits = BigInt(mask);
    const own = new Set((content.classSpells[cls]?.lines ?? []).map((l) => l.line));
    const byName = new Map<string, SpellDef>();
    for (const s of Object.values(content.spells)) {
      if (s.family !== fam || own.has(s.line || enOf(s)) || !matches(fam, bits, s)) continue;
      // (Only the spells the game names: a pet's or a totem's own, not the creatures' copies.)
      const name = spellName(content, s);
      if (!name || (!s.line && name === s.name) || byName.has(name)) continue;
      byName.set(name, s);
    }
    hit = [...byName.values()];
    cache.set(key, hit);
  }
  return hit;
}

const firstSpell = (content: Content, l: ClassSpellLine): SpellDef | undefined => content.spells[l.ranks[0].id];

/** The school a line's spell hits with (its first effect that has one), if any. */
function lineSchool(content: Content, l: ClassSpellLine): School | null {
  const s = firstSpell(content, l);
  for (const e of s?.effects ?? []) if ('school' in e && e.school) return e.school as School;
  return null;
}

/** « d’étourdir », « de ralentir »: the preposition before an infinitive. */
const deInf = (inf: string): string => (lang() !== 'fr' ? `to ${inf}` : /^[aeiouyéèêàâîôûh]/.test(inf) ? `d’${inf}` : `de ${inf}`);

/** The spells a modifier matches: the class lines, then the others (a totem's, a pet's) when the lines are none. */
interface Matched {
  /** The names the sentence says: up to four, then « N autres sorts », or « les sorts de Feu » when the modifier covers a whole school of the class. */
  parts: string[];
  more: number;
  /** Every spell matched (the first rank of a line, one per extra name), to read their effects. */
  spells: SpellDef[];
  count: number;
  /** « A, B et C » (`and`) or « A, B ou C » (`or`), then « et N autres sorts ». */
  say: (joiner?: 'and' | 'or') => string;
}

function matched(content: Content, def: TalentDef, fam: number, mask: string, wholeSchool = true, op?: SpellModOp): Matched {
  // (A cast time modifier is said of the spells that have a cast time: Improved Slam's mask also meets Concussion Blow, an instant.)
  const lines = linesOf(content, def, fam, mask).filter((l) => op !== 'castTime' || (firstSpell(content, l)?.castMs ?? 0) > 0);
  // (The other spells of the family are named only where no class line is: the totems' own spells, the pets'.)
  const extra = lines.length ? [] : extraOf(content, def, fam, mask).filter((s) => op !== 'castTime' || s.castMs > 0);
  const spells = [...lines.map((l) => firstSpell(content, l)).filter((s): s is SpellDef => !!s), ...extra];
  const names = [...lines.map((l) => l.fr), ...extra.map((s) => spellName(content, s))];
  const make = (parts: string[], more: number): Matched => ({
    parts, more, spells, count: names.length,
    say: (joiner = 'and') => (more ? tr`${parts.join(', ')} ${joiner === 'or' ? tr('ou') : tr('et')} ${more} autre${pl(more)} sort${pl(more)}` : joiner === 'or' ? or(parts) : and(parts)),
  });
  if (!names.length) return { ...make([tr('certains de tes sorts')], 0), count: 0 };
  // (A modifier over a dozen totems says « tes totems ».)
  if (lines.length >= 5 && lines.every((l) => firstSpell(content, l)?.effects.some((e) => e.kind === 'summon' && e.what === 'totem'))) return make([tr('tes totems')], 0);
  if (wholeSchool && lines.length >= 5 && !extra.length) {
    const schools = new Set(lines.map((l) => lineSchool(content, l)));
    const only = schools.size === 1 ? [...schools][0] : null;
    if (only && only !== 'physical') {
      const cls = content.talentTabs.find((t) => t.id === def.tab)?.cls;
      const all = (content.classSpells[cls ?? '']?.lines ?? []).filter((l) => lineSchool(content, l) === only).length;
      if (lines.length >= all) return make([tr`les sorts ${SCHOOL_OF[only]}`], 0);
    }
  }
  return names.length <= 4 ? make(names, 0) : make(names.slice(0, 4), names.length - 4);
}

/** The noun of what a flat or percent « all effects » modifier changes in the matched spells: their damage, their heals, the rage they give, their bonuses… and how it attaches to their names. */
function effectsNoun(content: Content, spells: readonly SpellDef[]): { say: (names: string) => string; pct: boolean } {
  const kinds = new Set<string>();
  // (A flat value on an aura that is a percent is a number of points of it.)
  let flatPct = true;
  let numeric = 0;
  // (A spell that casts another, or plants a totem, is read through what it casts: a Lightning Shield's strike, a Healing Stream's heal.)
  const seen = new Set<SpellDef>();
  const read = (list: readonly SpellDef[]): void => {
    for (const s of list) {
      if (seen.has(s)) continue;
      seen.add(s);
      for (const e of s.effects) {
        const via = e.kind === 'summon' ? e.totemSpell : e.kind === 'trigger' ? e.spell : e.kind === 'aura' && (e.aura === 'procTrigger' || e.aura === 'periodicTrigger') ? e.spell : undefined;
        if (via !== undefined && content.spells[via]) read([content.spells[via]]);
        if (e.kind === 'summon' && e.absorb) kinds.add('absorb');
      }
    }
  };
  read(spells);
  for (const s of seen) {
    for (const e of s.effects) {
      switch (e.kind) {
        case 'lifeTap': kinds.add('energize:mana'); break;
        case 'threat': kinds.add('threat'); break;
        case 'damage': case 'weapon': kinds.add('damage'); break;
        case 'heal': kinds.add('heal'); break;
        case 'energize': kinds.add(`energize:${e.power}`); break;
        case 'aura':
          if (e.aura === 'dot') kinds.add('dot');
          else if (e.aura === 'hot') kinds.add('hot');
          else if (e.aura === 'manaRegen') kinds.add('manaTick');
          else if (e.aura === 'absorb') kinds.add('absorb');
          else if (e.aura === 'vampiric') { kinds.add('vampiric'); numeric++; flatPct = flatPct && !!e.pct; }
          else if (e.aura === 'damageTakenPct') { kinds.add('taken'); numeric++; flatPct = flatPct && !!e.pct; }
          else if (e.aura === 'rapTaken') kinds.add('rap');
          else if (e.aura === 'damageShield') kinds.add('shield');
          else if (['stun', 'silence', 'root', 'fear', 'disarm', 'taunt', 'immuneSchool', 'immuneDamage', 'immuneMechanic', 'immuneState', 'immuneDispel', 'immuneEffect', 'sweeping', 'procTrigger', 'periodicTrigger', 'spellMod', 'procDamage'].includes(e.aura)) break;
          else { kinds.add(e.target === 'enemy' || e.target === 'enemies' ? 'debuff' : 'buff'); numeric++; flatPct = flatPct && !!e.pct; }
          break;
        default: break;
      }
    }
  }
  const has = (k: string): boolean => kinds.has(k);
  const damageKinds = ['damage', 'dot'].filter(has);
  const healKinds = ['heal', 'hot'].filter(has);
  const pct = numeric > 0 && flatPct;
  const one = (say: (n: string) => string, percent = false): { say: (names: string) => string; pct: boolean } => ({ say, pct: percent || pct });
  if (kinds.size === 1 && has('dot')) return one((n) => tr`les dégâts périodiques ${de(n)}`);
  if (kinds.size === 1 && has('hot')) return one((n) => tr`les soins périodiques ${de(n)}`);
  if (kinds.size && damageKinds.length === kinds.size) return one((n) => tr`les dégâts ${de(n)}`);
  if (kinds.size && healKinds.length === kinds.size) return one((n) => tr`les soins ${de(n)}`);
  const power = [...kinds].filter((k) => k.startsWith('energize:'));
  if (kinds.size === 1 && power.length === 1) {
    const w = POWER_FR[power[0].slice(9) as keyof typeof POWER_FR];
    return one((n) => tr`${w === 'énergie' ? tr('l’énergie') : w === 'mana' ? tr('la mana') : tr`la ${w}`} rendue par ${n}`);
  }
  if (kinds.size === 1 && has('absorb')) return one((n) => tr`l’absorption ${de(n)}`);
  if (kinds.size === 1 && has('threat')) return one((n) => tr`la réduction de menace ${de(n)}`);
  if (kinds.size && [...kinds].every((k) => ['hot', 'heal', 'manaTick'].includes(k)) && has('manaTick')) return one((n) => tr`les soins et la mana rendus par ${n}`);
  if (kinds.size === 1 && has('vampiric')) return one((n) => tr`la part des dégâts convertie en soins par ${n}`, true);
  if (kinds.size === 1 && has('taken')) return one((n) => tr`les dégâts subis par la cible sous l’effet ${de(n)}`, true);
  if (kinds.size === 1 && has('rap')) return one((n) => tr`le bonus de puissance d’attaque à distance ${de(n)}`);
  if (kinds.size === 1 && has('shield')) return one((n) => tr`les dégâts renvoyés par ${n}`);
  if (kinds.size === 1 && has('buff')) return one((n) => tr`les bonus ${de(n)}`);
  if (kinds.size === 1 && has('debuff')) return one((n) => tr`les malus ${de(n)}`);
  return one((n) => tr`les effets ${de(n)}`);
}

function modText(content: Content, def: TalentDef, fx: Extract<TalentFx, { k: 'mod' }>, v: number): string {
  const m = matched(content, def, fx.fam, fx.mask, true, fx.op);
  const L = TALENT_SCOPE[enOf(def)]?.[fx.op] ?? m.say();
  const spells = m.spells;
  const heals = spells.length > 0 && spells.every((s) => s.effects.some((e) => e.kind === 'heal' || (e.kind === 'aura' && e.aura === 'hot')) && !s.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon' || (e.kind === 'aura' && e.aura === 'dot')));
  const abs = Math.abs(v);
  const up = v >= 0;
  const dir = up ? tr('Augmente') : tr('Réduit');
  const op: SpellModOp = fx.op;
  const pct = !!fx.pct;
  const powers = new Set(spells.map((s) => s.power));
  const power = powers.size === 1 ? POWER_FR[[...powers][0] as keyof typeof POWER_FR] : tr('ressource');
  switch (op) {
    case 'castTime':
      return sentence(fx, tr`${dir} le temps d’incantation ${de(L)} de ${pct ? `${num(abs)}${percent()}` : seconds(abs)}`);
    case 'cooldown':
      return sentence(fx, tr`${dir} le temps de recharge ${de(L)} de ${pct ? `${num(abs)}${percent()}` : seconds(abs)}`);
    case 'critChance': return sentence(fx, tr`${dir} les chances de coup critique ${de(L)} de ${num(abs)} %`);
    case 'damage': return sentence(fx, tr`${dir} ${heals ? tr('les soins') : tr('les dégâts')} ${de(L)} de ${num(abs)}${pct ? percent() : ''}`);
    case 'dot': return sentence(fx, tr`${dir} ${heals ? tr('les soins') : tr('les dégâts')} périodiques ${de(L)} de ${num(abs)} %`);
    case 'duration': return sentence(fx, tr`${dir} la durée ${de(L)} de ${pct ? `${num(abs)}${percent()}` : seconds(abs)}`);
    case 'cost': return sentence(fx, tr`${dir === tr('Augmente') ? tr('Augmente') : tr('Réduit')} le coût en ${power} ${de(L)} de ${num(abs)}${pct ? percent() : ''}`);
    case 'allEffects': {
      const noun = effectsNoun(content, spells);
      const forced = TALENT_NOUN[enOf(def)];
      return sentence(fx, tr`${dir} ${forced ?? noun.say(L)} de ${num(abs)}${pct || noun.pct || forced ? percent() : ''}`);
    }
    case 'critDamage': return sentence(fx, tr`${dir} le bonus de dégâts des coups critiques ${de(L)} de ${num(abs)} %`);
    case 'hit': return sentence(fx, tr`${dir} les chances de toucher ${de(L)} de ${num(abs)} %`);
    case 'procChance': return sentence(fx, tr`${dir} les chances de déclenchement ${de(L)} de ${num(abs)} %`);
    case 'threat': return sentence(fx, tr`${dir} la menace générée par ${L} de ${num(abs)} %`);
    case 'auraValue': return sentence(fx, tr`${dir} la valeur de l’effet ${de(L)} de ${num(abs)}${pct ? percent() : ''}`);
    case 'coef': return sentence(fx, tr`${dir} la part de ta puissance que ${L} ajoute de ${num(abs)} %`);
    case 'multipleValue': return sentence(fx, tr`${dir} le mana perdu par point de dégâts absorbé ${de(L)} de ${num(abs)} %`);
    case 'pushbackResist': return sentence(fx, tr`Te donne ${num(abs)} % de chances que les dégâts subis ne retardent pas l’incantation ${de(L)}`);
  }
}

/* ---------- the procs ---------- */

/** The beginning of a proc's sentence with no spell named, by event: its subject (« Tes coups critiques en mêlée »), or a « Quand … » clause. */
const PROC_SUBJECT: Partial<Record<ProcEvent, string>> = {
  meleeHit: tr('Tes coups en mêlée'), meleeCrit: tr('Tes coups critiques en mêlée'), rangedHit: tr('Tes tirs'), rangedCrit: tr('Tes tirs critiques'),
  spellHit: tr('Tes sorts'), spellCrit: tr('Tes sorts critiques'), healCrit: tr('Tes soins critiques'),
};
const PROC_WHEN: Partial<Record<ProcEvent, string>> = {
  hitTaken: tr('Quand tu subis un coup'), critTaken: tr('Quand tu subis un coup critique'), dodge: tr('Quand tu esquives'), parry: tr('Quand tu pares'), block: tr('Quand tu bloques une attaque'),
  kill: tr('Quand tu tues un ennemi'), periodic: tr('À chaque pulsation d’un de tes effets'), cast: tr('Quand tu lances un sort'), resist: tr('Quand tu résistes à un sort'),
};

/** The opening of a proc's sentence when it names the spells: « Quand Brûlure touche », « Quand tu infliges un coup critique en mêlée avec Attaque sournoise ». */
function procWhenLines(on: ProcEvent, m: Matched): string {
  const names = m.say();
  // (« Quand l’un de tes sorts de Feu touche », « Quand Éclair de givre ou Cône de froid touche ».)
  const one = (clause: string): string => (m.parts.length === 1 && m.parts[0].startsWith(tr('les sorts ')) ? tr`Quand l’un de tes sorts ${m.parts[0].slice(10)} ${clause}` : tr`Quand ${m.say('or')} ${clause}`);
  switch (on) {
    case 'spellHit': return one(tr('touche'));
    case 'spellCrit': return one(tr('inflige un coup critique'));
    case 'healCrit': return one(tr('est un soin critique'));
    case 'cast': return tr`Quand tu lances ${names}`;
    case 'interrupt': return tr`Quand tu interromps un lancement avec ${names}`;
    case 'periodic': return tr`À chaque pulsation de ${names}`;
    case 'meleeHit': return tr`Quand tu touches en mêlée avec ${names}`;
    case 'meleeCrit': return tr`Quand tu infliges un coup critique en mêlée avec ${names}`;
    case 'rangedHit': return tr`Quand tu touches à distance avec ${names}`;
    case 'rangedCrit': return tr`Quand tu infliges un coup critique à distance avec ${names}`;
    default: return tr`${PROC_WHEN[on] ?? tr('Parfois')} avec ${names}`;
  }
}

/** What the spell a proc casts does, as phrases (« étourdir la cible pendant 3 s »), from its own effects. */
function outcome(content: Content, def: TalentDef, spell: SpellDef | undefined): Phrase[] {
  if (!spell) return [];
  const scope: ModScope = { names: (fam, mask) => matched(content, def, fam, mask, false).say() };
  const out = spellPhrases(spell, scope);
  for (const e of spell.effects) {
    if (e.kind === 'damage') out.push({ inf: tr`infliger des dégâts ${e.school === 'physical' ? tr('physiques') : SCHOOL_OF[e.school]}`, pres: tr`Inflige des dégâts ${e.school === 'physical' ? tr('physiques') : SCHOOL_OF[e.school]}` });
    if (e.kind === 'aura' && e.aura === 'dot') {
      const d = tr`${e.school && e.school !== 'physical' ? `${SCHOOL_OF[e.school]} ` : ''}périodiques${spell.durationMs > 0 ? tr` pendant ${seconds(spell.durationMs)}` : ''}`;
      out.push({ inf: tr`infliger des dégâts ${d}`, pres: tr`Inflige des dégâts ${d}` });
    }
  }
  return out;
}

/** « d’étourdir la cible et de la ralentir »: the infinitives of a proc joined, the duration the phrases share said once, at the end. */
function joinInf(phrases: readonly Phrase[]): string {
  const infs = phrases.map((p) => p.inf);
  const tail = (x: string): string => / (?:pendant|for) (\d+(?:[.,]\d+)? (?:s|min))$/.exec(x)?.[0] ?? '';
  const t = infs.length > 1 ? tail(infs[0]) : '';
  const cut = t && infs.every((x) => tail(x) === t) ? infs.map((x, i) => (i < infs.length - 1 ? x.slice(0, -t.length) : x)) : infs;
  return and([cut[0], ...cut.slice(1).map(deInf)]);
}

const lower = (x: string): string => x.charAt(0).toLowerCase() + x.slice(1);

/** What a sure proc says: « cela te rend 5 rage », or the clause itself (« ton prochain sort ne coûte rien »). */
function joinPres(phrases: readonly Phrase[]): { text: string; full: boolean } {
  if (phrases.length === 1 && phrases[0].full) return { text: lower(phrases[0].pres), full: true };
  const list = phrases.map((p) => (p.full ? lower(p.pres) : lower(p.pres)));
  return { text: and(list), full: false };
}

function procText(content: Content, def: TalentDef, fx: Extract<TalentFx, { k: 'proc' }>, i: number): string[] {
  const spell = content.spells[fx.spell[i]];
  const m = fx.fam !== undefined && fx.mask !== undefined ? matched(content, def, fx.fam, fx.mask) : null;
  const lines = m && m.count ? m : null;
  const chance = fx.chance?.[i] ?? 0;
  const ppm = fx.ppm?.[i] ?? 0;
  const acts = outcome(content, def, spell);
  const action = acts.length ? joinInf(acts) : tr`déclencher ${spell ? spellName(content, spell) : tr('un effet')}`;
  const melee = fx.on === 'meleeHit' || fx.on === 'meleeCrit';
  let head: string;
  let tu: boolean;
  const subject = PROC_SUBJECT[fx.on];
  if (lines) {
    head = procWhenLines(fx.on, lines);
    tu = true;
  } else if (subject) {
    head = subject;
    tu = false;
  } else {
    head = PROC_WHEN[fx.on] ?? tr('Parfois');
    tu = true;
  }
  const weapon = fx.weapon?.length ? (tu && !lines ? weaponPhrase(fx.weapon).replace(/^avec/, tr('en maniant')) : weaponPhrase(fx.weapon, melee)) : '';
  head = `${head}${weapon ? ` ${weapon}` : ''}`;
  const cd = fx.cdMs ? tr` (au plus une fois toutes les ${seconds(fx.cdMs)})` : '';
  let out: string;
  if (ppm > 0) out = tr`${head}${tu ? tr(', tu as') : tr(' ont')} une chance ${deInf(action)}, en moyenne ${num(ppm)} fois par minute${cd}.`;
  else if (chance >= 100 && acts.length) {
    // A sure proc says what happens: « Chacun de tes coups critiques te rend 5 rage », « Quand tu subis un coup critique, cela étourdit la cible ».
    const j = joinPres(acts);
    out = tu ? `${head}, ${j.full ? '' : tr('cela ')}${j.text}${cd}.` : j.full ? tr`Après chacun de ${lower(head)}, ${j.text}${cd}.` : tr`Chacun de ${lower(head)} ${j.text}${cd}.`;
  } else out = tr`${head}${tu ? tr(', tu as') : tr(' ont')} ${num(Math.min(chance, 100))} % de chances ${deInf(action)}${cd}.`;
  if (fx.to === 'pet') out = petize(out);
  return [out];
}

/* ---------- the whole text ---------- */

/** What a spell the talent triggers or teaches says it does: the window gives the hero's own numbers, the default has none. */
export type SpellDetail = (spell: SpellDef, scope?: ModScope) => string[];
const plain: SpellDetail = (s, scope) => describe(s, { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] }, scope);

/** The effects' values at a rank (1-based). */
const at = (a: readonly number[], rank: number): number => a[Math.min(Math.max(rank, 1), a.length) - 1] ?? 0;

/** The weapons a `wear` talent lets its owner wield, in the plural (« des haches et des masses à deux mains »). */
const WEAR_KINDS: Readonly<Record<string, string>> = {
  sword: tr('épées'), axe: tr('haches'), mace: tr('masses'), dagger: tr('dagues'), fist: tr('armes de pugilat'), polearm: tr('armes d’hast'), staff: tr('bâtons'), bow: tr('arcs'), gun: tr('armes à feu'), crossbow: tr('arbalètes'), thrown: tr('armes de jet'), wand: tr('baguettes'),
};
const WEAR_HANDS: Readonly<Record<string, string>> = { one: tr(' à une main'), two: tr(' à deux mains'), main: tr(' en main droite'), off: tr(' en main gauche') };

/** The class's spell line a talent teaches, if any. */
function lineOf(content: Content, talent: TalentDef): ClassSpellLine | undefined {
  if (!talent.line) return undefined;
  const cls = content.talentTabs.find((t) => t.id === talent.tab)?.cls;
  return content.classSpells[cls ?? '']?.lines.find((l) => l.line === talent.line);
}

/** « 30 rage · Instantané · Recharge : 10 s » for the spell a talent teaches. */
function metaLine(s: SpellDef): string {
  const cd = cooldownOf(s);
  return [costText(s), castText(s), cd > 0 ? tr`Recharge : ${seconds(cd)}` : ''].filter(Boolean).join(' · ');
}

/**
 * A talent's description at a rank (1-based), one string per sentence: its stats, its modifiers, its procs, its scripts, and for an
 * active talent « Enseigne <the spell> : » then its cost, cast time and cooldown, then what the spell does. A talent with no effect says
 * what it does in Classic (the grey line, `noMechanicLine`, says why the game does not play it).
 */
export function talentText(content: Content, talent: TalentDef, rank: number, detail: SpellDetail = plain): string[] {
  const r = Math.min(Math.max(rank, 1), talent.ranks.length);
  const out: string[] = [];
  const i = r - 1;
  const scripted = talent.fx.some((f) => f.k === 'script');
  for (const fx of talent.fx) {
    switch (fx.k) {
      case 'stat': out.push(statText(fx, at(fx.v, r))); break;
      case 'mod': out.push(modText(content, talent, fx, at(fx.v, r))); break;
      // (A proc that has a script says its story in the script's sentence: Deep Wounds.)
      case 'proc': if (!scripted) out.push(...procText(content, talent, fx, i)); break;
      case 'wear': out.push(tr`Permet de manier des ${fx.kinds.map((k) => WEAR_KINDS[k] ?? k).join(tr(' et des '))}${WEAR_HANDS[fx.hand] ?? ''}.`); break;
      case 'script': {
        const text = SCRIPT_TEXT[fx.id];
        out.push(text ? text(at(fx.v, r), fx.v2 ? at(fx.v2, r) : 0) : FALLBACK_TEXT);
        break;
      }
    }
  }
  const line = lineOf(content, talent);
  if (line) {
    out.push(tr`Enseigne ${line.fr} :`);
    const spell = content.spells[line.ranks[0].id];
    if (spell) {
      const meta = metaLine(spell);
      if (meta) out.push(meta);
      const scope: ModScope = { names: (fam, mask) => matched(content, talent, fam, mask, false).say(), spell: scripted ? undefined : (id) => content.spells[id] };
      out.push(...detail(spell, scope));
    }
  }
  if (!out.length) {
    const what = TALENT_WHAT[enOf(talent)];
    if (what) out.push(what);
  }
  return out.length ? out : [FALLBACK_TEXT];
}

/** The grey line for a talent the game does not play, or not entirely: « Sans effet dans ce jeu : … » (its reasons joined), « Pas encore dans le jeu. », or null. */
export function noMechanicLine(talent: TalentDef): string | null {
  if (!talent.none?.length) return null;
  if (PENDING_TALENTS.has(enOf(talent))) return tr('Pas encore dans le jeu.');
  const reasons = [...new Set(talent.none.map((n) => (n === 'other' ? TALENT_WHY[enOf(talent)] ?? NO_MECHANIC_TEXT.other : NO_MECHANIC_TEXT[n])))];
  return tr`Sans effet dans ce jeu : ${reasons.join(tr(' ; '))}.`;
}

/** The script ids a world's talents use that `SCRIPT_TEXT` has no sentence for (the test keeps this count from growing). */
export function scriptsWithoutText(content: Content): string[] {
  const ids = new Set<string>();
  for (const t of Object.values(content.talents)) for (const fx of t.fx) if (fx.k === 'script' && !SCRIPT_TEXT[fx.id]) ids.add(fx.id);
  return [...ids].sort();
}
