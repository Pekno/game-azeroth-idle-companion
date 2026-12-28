import { decimal, lang, percent, pl, tr } from '../i18n/index.ts';
import type { School, SpellDef, SpellEffectDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import type { Item } from '../sim/types.ts';

/*
 * What a spell's auras and side effects say in French: one phrase per effect, in two shapes of the same clause, the infinitive (« étourdir la cible
 * pendant 3 s », for a proc's « … ont 5 % de chances d’étourdir la cible ») and the present (« Étourdit la cible pendant 3 s », for a spell's tooltip).
 * Shared by the spell tooltips (ui/spell-text.ts) and the talent window (ui/talent-text.ts). DOM-free; says what the sim plays and nothing it does not
 * (the engine plays no immunity, no movement: ui/talent-text.ts says so where a talent needs it).
 */

/** Seconds as the French write them: « 3 s », « 1,5 s », « 5 min ». */
export function seconds(ms: number): string {
  if (ms >= 120_000 && ms % 60_000 === 0) return tr`${ms / 60_000} min`;
  const s = Math.round(ms / 100) / 10;
  return `${String(s).replace('.', decimal())} s`;
}

export const POWER_FR = { mana: tr('mana'), rage: tr('rage'), energy: tr('énergie'), focus: tr('focalisation') } as const;

/** « 3 », « 0,5 »: the French write a decimal comma. */
/** « 12 à 14 », « 12 to 14 ». */
export const span = (lo: number | string, hi: number | string): string => (lang() === 'fr' ? `${lo} à ${hi}` : `${lo} to ${hi}`);

export const num = (n: number): string => String(Math.round(n * 100) / 100).replace('.', decimal());

/** « A », « A et B », « A, B et C ». */
export function and(list: readonly string[]): string {
  if (list.length < 2) return list[0] ?? '';
  return tr`${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`;
}
export function or(list: readonly string[]): string {
  if (list.length < 2) return list[0] ?? '';
  return tr`${list.slice(0, -1).join(', ')} ou ${list[list.length - 1]}`;
}

const SCHOOL_BITS: ReadonlyArray<readonly [bit: number, name: string, of: string]> = [
  [1, tr('physique'), tr('physiques')], [2, tr('Sacré'), tr('du Sacré')], [4, tr('Feu'), tr('de Feu')], [8, tr('Nature'), tr('de Nature')], [16, tr('Givre'), tr('de Givre')], [32, tr('Ombre'), tr('d’Ombre')], [64, tr('Arcanes'), tr('des Arcanes')],
];

/** « physiques », « de Feu », « magiques » for a school mask (an aura's miscvalue); '' for all of them. */
export function schoolWords(mask: number | undefined): string {
  if (mask === undefined || (mask & 127) === 127) return '';
  if ((mask & 126) === 126) return tr('magiques');
  const hit = SCHOOL_BITS.filter(([b]) => (mask & b) !== 0);
  if (hit.length === 1) return hit[0][2];
  return and(hit.map(([, , of]) => of));
}

/** « de Feu », « physiques »: the words after « les dégâts » for a school of the data. */
export const SCHOOL_OF: Readonly<Record<School, string>> = { physical: tr('physiques'), holy: tr('du Sacré'), fire: tr('de Feu'), nature: tr('de Nature'), frost: tr('de Givre'), shadow: tr('d’Ombre'), arcane: tr('des Arcanes') };

/** « de Frappe héroïque », « d’Éclair », « des sorts de Feu »: the preposition before a name. */
export function de(list: string): string {
  if (lang() !== 'fr') return `of ${list}`;
  if (list.startsWith('les ')) return `des ${list.slice(4)}`;
  if (list.startsWith('le ')) return `du ${list.slice(3)}`;
  return /^[AEIOUYÉÈÊÀÂÎÔÛH]/.test(list) ? `d’${list}` : `de ${list}`;
}

/** The stats by the dump's order (strength, agility, stamina, intellect, spirit): the name, and with the owner's possessive. */
export const STAT_NAME = [tr('la Force'), tr('l’Agilité'), tr('l’Endurance'), tr('l’Intelligence'), tr('l’Esprit')] as const;
export const STAT_OWN = [tr('ta Force'), tr('ton Agilité'), tr('ton Endurance'), tr('ton Intelligence'), tr('ton Esprit')] as const;

/** The stat an aura names (the dump's miscvalue: absent is 0, strength; -1 is every stat), as « la Force », or null for all of them. */
const statIndex = (misc: number | undefined): number | null => (misc === undefined ? 0 : misc >= 0 && misc < 5 ? misc : null);

/** The stats of some auras for a holder: « ta Force », « la Force et l’Agilité de la cible », « toutes les caractéristiques de la cible ». */
function statsOf(miscs: ReadonlyArray<number | undefined>, you: boolean, whose: string): string {
  const idx = miscs.map(statIndex);
  if (idx.includes(null)) return you ? tr('toutes tes caractéristiques') : tr`toutes les caractéristiques ${whose}`;
  if (you) return and(idx.map((i) => STAT_OWN[i as number]));
  return `${and(idx.map((i) => STAT_NAME[i as number]))} ${whose}`;
}

/** One clause in its two shapes: the infinitive, and the present tense of a sentence that opens on it. */
export interface Phrase {
  inf: string;
  pres: string;
  /** `pres` is a whole clause with its own subject (« Ton prochain sort ne coûte rien »), not a verb for « cela ». */
  full?: true;
}

/** What names the spells a modifier of the family `fam` and flags `mask` changes (« Vague de soins »), or '' when it cannot say. */
export interface ModScope {
  names?: (fam: number, mask: string) => string;
  /** A spell of the world by id, for the spells a spell casts (Holy Shock's two). */
  spell?: (id: number) => SpellDef | undefined;
  /** A world item by id (« item:5509 »), for the stone a conjuring makes. */
  item?: (id: string) => Item | undefined;
  /** The spell an item casts when used (`Item.cast.spell`): what a conjured stone does. */
  useSpell?: (id: number) => SpellDef | undefined;
}

const VERBS = {
  augmenter: [tr('augmenter'), tr('Augmente')], reduire: [tr('réduire'), tr('Réduit')], etourdir: [tr('étourdir'), tr('Étourdit')], silence: [tr('réduire au silence'), tr('Réduit au silence')],
  ralentir: [tr('ralentir'), tr('Ralentit')], immobiliser: [tr('immobiliser'), tr('Immobilise')], terrifier: [tr('terrifier'), tr('Terrifie')], desarmer: [tr('désarmer'), tr('Désarme')],
  provoquer: [tr('provoquer'), tr('Provoque')], rendre: [tr('te rendre'), tr('Te rend')], accorder: [tr('t’accorder'), tr('T’accorde')], donner: [tr('te donner'), tr('Te donne')],
  immuniser: [tr('immuniser'), tr('Immunise')], soigner: [tr('te soigner de'), tr('Te soigne de')], infliger: [tr('infliger'), tr('Inflige')],
} as const;
type Verb = keyof typeof VERBS;

const vb = (v: Verb, rest: string): Phrase => ({ inf: `${VERBS[v][0]} ${rest}`, pres: `${VERBS[v][1]} ${rest}` });
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** « pendant 12 s » for an aura that lasts, '' for one that does not (or has no end). */
const during = (s: SpellDef): string => (s.durationMs > 0 && !s.permanent ? tr` pendant ${seconds(s.durationMs)}` : '');

/**
 * What an absorb aura soaks, after « Absorbe »: « 48 points de dégâts », « 165 points de dégâts de Feu », « 120 points de dégâts physiques, au prix de
 * 2 points de mana par point de dégâts absorbé » (Mana Shield). `points`: the amount as written (« 48 », « 1350 à 2250 »).
 */
export function absorbWords(e: Extract<SpellEffectDef, { kind: 'aura' }>, points: string): string {
  const sw = schoolWords(e.misc);
  const mpp = e.manaPerPoint;
  const mana = mpp !== undefined && mpp > 0 ? tr`, au prix de ${num(mpp)} point${pl(mpp)} de mana par point de dégâts absorbé` : '';
  // (Sacrifice's shield is on the demon's master: target 'owner'.)
  return tr`${points} points de dégâts${sw ? ` ${sw}` : ''}${e.target === 'owner' ? tr(' infligés à son maître') : ''}${mana}`;
}

/** The client's absorb sentence, without its final stop: « Absorbe 48 points de dégâts. Dure 30 s ». */
export function absorbSentence(s: SpellDef, e: Extract<SpellEffectDef, { kind: 'aura' }>, points: string): string {
  return tr`Absorbe ${absorbWords(e, points)}${s.durationMs > 0 && !s.permanent ? tr`. Dure ${seconds(s.durationMs)}` : ''}`;
}

/** « , jusqu’à 5 fois » for a stacking aura, « , pour 12 coups au plus » for charges. */
function counts(e: Extract<SpellEffectDef, { kind: 'aura' }>, what: string): string {
  if (e.stacks && e.stacks > 1) return tr`, jusqu’à ${e.stacks} fois`;
  if (e.charges && e.charges > 1) return tr`, pour ${e.charges} ${what} au plus`;
  return '';
}

type AuraEffect = Extract<SpellEffectDef, { kind: 'aura' }>;
const foe = (e: AuraEffect): boolean => e.target === 'enemy' || e.target === 'enemies';

/** Who an aura is on, for the sentence's words: « tu », « le groupe », « ton familier », « la cible ». */
function holder(e: AuraEffect): { you: boolean; who: string; whose: string } {
  if (e.target === 'self') return { you: true, who: tr('tu'), whose: tr('de ton personnage') };
  if (e.target === 'party') return { you: false, who: tr('le groupe'), whose: tr('du groupe') };
  if (e.target === 'pet') return { you: false, who: tr('ton familier'), whose: tr('de ton familier') };
  // (A demon's spell on its master: Sacrifice's absorb.)
  if (e.target === 'owner') return { you: false, who: tr('son maître'), whose: tr('de son maître') };
  return { you: false, who: tr('la cible'), whose: tr('de la cible') };
}

/** The power a regeneration aura is on, by its misc (the dump's power type). */
const REGEN_OF: Readonly<Record<number, string>> = { 0: tr('mana'), 1: tr('rage'), 3: tr('énergie') };

/** What a mechanic immunity (the dump's SpellMechanic id) and a state immunity (its aura id) name, for « contre … »: only the ones the game's spells hold. */
export const MECHANIC_WORDS: Readonly<Record<number, string>> = {
  1: tr('le charme'), 5: tr('la peur'), 7: tr('l’immobilisation'), 9: tr('le silence'), 10: tr('le sommeil'), 11: tr('le ralentissement'), 12: tr('l’étourdissement'),
  13: tr('le gel'), 17: tr('la métamorphose'), 18: tr('le bannissement'), 21: tr('les montures'),
};
const STATE_WORDS: Readonly<Record<number, string>> = {
  5: tr('la confusion'), 7: tr('la peur'), 12: tr('l’étourdissement'), 25: tr('le silence'), 26: tr('l’immobilisation'), 27: tr('le silence'), 33: tr('le ralentissement'), 60: tr('le silence'), 67: tr('le désarmement'),
};

const isImmune = (e: AuraEffect): boolean => e.aura.startsWith('immune');

/**
 * What the immunities of one spell on one holder say, « invulnérable », « contre la peur », « contre les dégâts de Feu » (the schools of several
 * effects merged: Divine Shield's two masks), or null for the kinds the fight reads nothing from (a dispel type, an effect).
 */
function immuneWords(effects: readonly AuraEffect[], next = false): string | null {
  const schools = effects.filter((e) => e.aura === 'immuneSchool' || e.aura === 'immuneDamage').reduce((m, e) => m | (e.misc ?? 0), 0) & 127;
  if (schools === 127) return tr('invulnérable');
  const parts: string[] = [];
  if (schools) parts.push(tr`contre les dégâts ${schoolWords(schools)}`);
  const control = [
    ...effects.filter((e) => e.aura === 'immuneMechanic').map((e) => (next && e.misc === 5 ? tr('la prochaine peur') : MECHANIC_WORDS[e.misc ?? 0] ?? tr('certains effets de contrôle'))),
    ...effects.filter((e) => e.aura === 'immuneState').map((e) => STATE_WORDS[e.misc ?? 0] ?? tr('certains effets de contrôle')),
  ].filter((w, i, all) => all.indexOf(w) === i);
  if (control.length) parts.push(tr`contre ${and(control)}`);
  return parts.length ? parts.join(tr(' et ')) : null;
}

/** « te rendre invulnérable », « immuniser ton familier contre la peur ». */
function immunePhrase(h: { you: boolean; who: string }, words: string, d: string): Phrase {
  if (words === tr('invulnérable')) return h.you ? { inf: tr`te rendre invulnérable${d}`, pres: tr`Te rend invulnérable${d}` } : { inf: tr`rendre ${h.who} invulnérable${d}`, pres: tr`Rend ${h.who} invulnérable${d}` };
  return h.you ? { inf: tr`t’immuniser ${words}${d}`, pres: tr`T’immunise ${words}${d}` } : { inf: tr`immuniser ${h.who} ${words}${d}`, pres: tr`Immunise ${h.who} ${words}${d}` };
}

/** The parts of a spell modifier aura, in the verbs of a subject of one spell or of several (`many`); `subj` the subjunctive of a « faire que ». */
function modParts(e: AuraEffect, many: boolean, subj: boolean): string[] {
  const m = e.mod;
  if (!m) return [];
  const v = e.min;
  const abs = num(Math.abs(v));
  const costs = many ? tr('coûtent') : tr('coûte');
  switch (m.op) {
    case 'cost':
      if (m.pct) return v <= -100 ? [tr`ne ${costs} rien`] : [`${costs} ${abs}${percent()} ${v < 0 ? tr('de moins') : tr('de plus')}`];
      return [`${costs} ${abs} ${v < 0 ? tr('de moins') : tr('de plus')}`];
    case 'castTime':
      if (m.pct && v <= -100) return [tr`${subj ? (many ? tr('soient') : tr('soit')) : many ? tr('sont') : tr('est')} lancé${many ? 's' : ''} instantanément`];
      return [tr`${subj ? (many ? tr('soient') : tr('soit')) : many ? tr('sont') : tr('est')} lancé${many ? 's' : ''} ${m.pct ? `${abs}${percent()}` : seconds(Math.abs(v))} ${v < 0 ? tr('plus vite') : tr('plus lentement')}`];
    case 'critChance':
      return v >= 100 ? [tr`${many ? tr('infligent') : tr('inflige')} un coup critique à coup sûr`] : [tr`${subj ? (many ? tr('aient') : tr('ait')) : many ? tr('ont') : tr('a')} ${abs} % de chances de coup critique en plus`];
    case 'damage': return [tr`${many ? tr('infligent') : tr('inflige')} ${abs} % de dégâts ${v < 0 ? tr('de moins') : tr('en plus')}`];
    case 'dot': return [tr`${many ? tr('infligent') : tr('inflige')} ${abs} % de dégâts périodiques ${v < 0 ? tr('de moins') : tr('en plus')}`];
    case 'allEffects': return [tr`${many ? tr('voient') : tr('voit')} ${many ? tr('leurs') : tr('ses')} effets ${v < 0 ? tr('réduits') : tr('augmentés')} de ${abs}${m.pct ? percent() : ''}`];
    default: return [];
  }
}

/** « Pendant 15 s, ton prochain sort ne coûte rien » for the spell modifiers of a spell (the effects that are one), as the two shapes. */
function modClause(s: SpellDef, effects: readonly AuraEffect[]): Phrase | null {
  const mods = effects.filter((e) => e.aura === 'spellMod' && e.mod);
  if (!mods.length) return null;
  const charges = mods[0].charges ?? 0;
  const many = charges !== 1;
  const subject = charges === 1 ? tr('ton prochain sort') : charges > 1 ? tr`tes ${charges} prochains sorts` : tr('tes sorts');
  const build = (subj: boolean): string[] => {
    const parts: string[] = [];
    // A damage part of the same value as the periodic part says it once.
    const dmg = mods.find((e) => e.mod?.op === 'damage');
    for (const e of mods) {
      if (e.mod?.op === 'dot' && dmg && dmg.min === e.min) continue;
      for (const p of modParts(e, many, subj)) if (!parts.includes(p)) parts.push(p);
    }
    return parts;
  };
  const ind = build(false);
  const sub = build(true);
  if (!ind.length) return null;
  const lead = s.durationMs > 0 && !s.permanent ? tr`Pendant ${seconds(s.durationMs)}, ` : '';
  const present = `${lead}${lead ? subject : cap(subject)} ${and(ind)}`;
  const limit = s.durationMs > 0 && !s.permanent && charges > 0 ? tr`, dans les ${seconds(s.durationMs)}` : '';
  return { inf: tr`faire que ${subject} ${and(sub)}${limit}`, pres: present, full: true };
}

/**
 * The phrase of one aura effect, or null when the caller's own wording says it (the damage and heals over time, the stat auras with
 * their range) or it is a kind this module does not know (an absorb says the spell's own points; a tooltip with the hero's numbers says theirs). An aura the game does not play says nothing here.
 */
export function auraPhrase(s: SpellDef, e: AuraEffect, scope: ModScope = {}): Phrase | null {
  const h = holder(e);
  const d = during(s);
  const abs = (n: number): string => num(Math.abs(n));
  const v = e.min;
  const sw = schoolWords(e.misc);
  const more = (x: number): Verb => (x < 0 ? 'reduire' : 'augmenter');
  switch (e.aura) {
    case 'stun': return h.you ? { inf: tr`t’étourdir${d}`, pres: tr`T’étourdit${d}` } : vb('etourdir', tr`la cible${d}`);
    // (The spell's own points at its level: a tooltip with the hero's numbers says theirs, spell-text.ts pointsSentence.)
    case 'absorb': {
      const lo = Math.max(0, Math.round(e.min));
      const hi = Math.max(lo, Math.round(e.max));
      const pts = lo === hi ? String(lo) : span(lo, hi);
      return { inf: tr`absorber ${absorbWords(e, pts)}${d}`, pres: absorbSentence(s, e, pts) };
    }
    case 'silence': return vb('silence', tr`la cible${d}`);
    case 'root': return vb('immobiliser', tr`la cible${d}`);
    case 'fear': return vb('terrifier', tr`la cible${d}`);
    case 'disarm': return vb('desarmer', tr`la cible${d}`);
    case 'taunt': return vb('provoquer', tr`la cible${d}`);
    case 'slow': return e.pct && v < 0 ? vb('ralentir', tr`la cible de ${abs(v)} %${d}`) : vb('ralentir', tr`la cible${d}`);
    case 'immuneSchool': case 'immuneDamage': case 'immuneMechanic': case 'immuneState': {
      // An immunity on a foe is one the data keeps on the target (Banish's, Nullify's): said with its spell, not as a gift.
      if (foe(e)) return null;
      const w = immuneWords([e]);
      return w ? immunePhrase(h, w, d) : null;
    }
    case 'damageTakenPct': {
      const w = sw ? ` ${sw}` : '';
      return vb(more(v), tr`de ${abs(v)} % les dégâts${w} que ${h.who} ${h.you ? tr('subis') : tr('subit')}${counts(e, tr('coups'))}${d}`);
    }
    case 'critTaken': return vb('augmenter', tr`de ${abs(v)} % les chances de coup critique de tes sorts ${sw || ''}${sw ? ' ' : ''}contre la cible${counts(e, tr('coups'))}${d}`);
    case 'damageDonePct': {
      const w = sw ? ` ${sw}` : '';
      return vb(more(v), tr`de ${abs(v)} % les dégâts${w} que ${h.who} ${h.you ? tr('infliges') : tr('inflige')}${counts(e, tr('coups'))}${d}`);
    }
    case 'healDonePct': return vb(more(v), tr`de ${abs(v)} % les soins que ${h.who} ${h.you ? tr('prodigues') : tr('prodigue')}${d}`);
    case 'haste': return vb(more(v), tr`${h.you ? tr('ta') : tr('la')} vitesse d’attaque ${h.you ? '' : `${h.whose} `}de ${abs(v)} %${counts(e, tr('attaques'))}${d}`);
    case 'rangedHaste': return vb(more(v), tr`${h.you ? tr('ta') : tr('la')} vitesse d’attaque à distance ${h.you ? '' : `${h.whose} `}de ${abs(v)} %${d}`);
    case 'castSpeed': return vb(more(v), tr`${h.you ? tr('ta') : tr('la')} vitesse d’incantation ${h.you ? '' : `${h.whose} `}de ${abs(v)} %${d}`);
    case 'block': return vb(more(v), tr`${h.you ? tr('tes chances') : tr`les chances ${h.whose}`} de bloquer de ${abs(v)} %${d}`);
    case 'dodge': return vb(more(v), tr`${h.you ? tr('tes chances') : tr`les chances ${h.whose}`} d’esquiver de ${abs(v)} %${d}`);
    case 'parry': return vb(more(v), tr`${h.you ? tr('tes chances') : tr`les chances ${h.whose}`} de parer de ${abs(v)} %${d}`);
    case 'crit': return vb(more(v), tr`${h.you ? tr('tes chances') : tr`les chances ${h.whose}`} de coup critique de ${abs(v)} %${counts(e, tr('coups'))}${d}`);
    case 'spellCrit': return vb(more(v), tr`${h.you ? tr('tes chances') : tr`les chances ${h.whose}`} de coup critique avec les sorts de ${abs(v)} %${d}`);
    case 'hit': return vb(more(v), tr`${h.you ? tr('tes chances') : tr`les chances ${h.whose}`} de toucher de ${abs(v)} %${d}`);
    case 'armorPct': case 'armorBasePct': return foe(e) ? vb('reduire', tr`l’armure de la cible de ${abs(v)} %${d}`) : vb(more(v), tr`${h.you ? tr('la valeur d’armure de tes objets') : tr`l’armure ${h.whose}`} de ${abs(v)} %${d}`);
    case 'armor': return foe(e) ? vb(more(v), tr`l’armure de la cible de ${abs(v)}${d}`) : vb(more(v), tr`${h.you ? tr('ton armure') : tr`l’armure ${h.whose}`} de ${abs(v)}${d}`);
    case 'statPct': return vb(more(v), tr`${statsOf([e.misc], h.you, h.whose)} de ${abs(v)} %${d}`);
    case 'hpPct': return vb(more(v), tr`${h.you ? tr('ta vie maximale') : tr`la vie maximale ${h.whose}`} de ${abs(v)} %${d}`);
    // A school's reflect chance (Fire Ward, Frost Ward): 0 until a talent adds to it, said once it is above 0.
    case 'reflect': {
      if (v <= 0) return null;
      const spells = sw ? tr`les sorts ${sw}` : tr('les sorts');
      return { inf: tr`avoir ${abs(v)} % de chances de renvoyer ${spells} lancés contre ${h.you ? tr('toi') : h.who}${d}`, pres: tr`Donne ${abs(v)} % de chances de renvoyer ${spells} lancés contre ${h.you ? tr('toi') : h.who}${d}` };
    }
    // Amplify Magic and Dampen Magic: points of every heal received (the dump's MOD_HEALING).
    case 'healingTakenFlat': return vb(more(v), tr`de ${abs(v)} points les soins que ${h.who} ${h.you ? tr('reçois') : tr('reçoit')}${d}`);
    // Blessing of Protection, Seal of Protection, Pacify: no swing and no physical ability, the spells go on.
    case 'pacify': return h.you
      ? { inf: tr`ne pouvoir ni attaquer ni utiliser de techniques physiques${d}`, pres: tr`Tu ne peux ni attaquer ni utiliser de techniques physiques${d}`, full: true }
      : { inf: tr`empêcher ${h.who} d’attaquer et d’utiliser des techniques physiques${d}`, pres: tr`${cap(h.who)} ne peut ni attaquer ni utiliser de techniques physiques${d}`, full: true };
    case 'healingTakenPct': {
      const names = e.mod ? scope.names?.(e.mod.fam, e.mod.mask) : '';
      if (names) return vb(more(v), tr`de ${abs(v)} % les soins de ${names} reçus par la cible${counts(e, tr('coups'))}${d}`);
      return vb(more(v), tr`de ${abs(v)} % les soins que ${h.who} ${h.you ? tr('reçois') : tr('reçoit')}${counts(e, tr('coups'))}${d}`);
    }
    case 'manaRegenPct': return e.target === 'self' ? vb('augmenter', tr`${h.you ? tr('ta') : tr('la')} régénération d’${REGEN_OF[e.misc ?? 0] ?? tr('ressource')} de ${abs(v)} %${d}`) : null;
    case 'castRegen': return { inf: tr`conserver ${abs(v)} % de ta régénération de mana en incantant${d}`, pres: tr`Te fait conserver ${abs(v)} % de ta régénération de mana en incantant${d}` };
    case 'vampiric': return { inf: tr`soigner ton groupe de ${abs(v)} % des dégâts d’Ombre que tu infliges à la cible${d}`, pres: tr`Soigne ton groupe de ${abs(v)} % des dégâts d’Ombre que tu infliges à la cible${d}` };
    case 'ap': case 'meleePower': return vb(more(v), tr`${h.you ? tr('ta puissance d’attaque') : tr`la puissance d’attaque ${h.whose}`} de ${abs(v)}${d}`);
    case 'rap': return vb(more(v), tr`${h.you ? tr('ta puissance d’attaque à distance') : tr`la puissance d’attaque à distance ${h.whose}`} de ${abs(v)}${d}`);
    case 'damageTakenFlat': return v > 0 ? vb('augmenter', tr`de ${abs(v)} les dégâts ${sw || tr('physiques')} que ${h.who} ${h.you ? tr('subis') : tr('subit')}${d}`) : null;
    case 'spellMod': return modClause(s, [e]);
    case 'pushbackResist': return { inf: tr`donner ${abs(v)} % de chances que les dégâts subis ne retardent pas l’incantation${d}`, pres: tr`Donne ${abs(v)} % de chances que les dégâts subis ne retardent pas l’incantation${d}` };
    case 'sweeping': return { inf: tr`faire que tes ${e.charges ?? 5} prochains coups en mêlée frappent aussi un autre ennemi${d}`, pres: tr`Tes ${e.charges ?? 5} prochains coups en mêlée frappent aussi un autre ennemi${d}`, full: true };
    case 'procTrigger': {
      const flags = e.procFlags ?? 0;
      const one = e.charges === 1;
      if (e.target === 'pet') return { inf: tr`faire que ${one ? tr('le prochain coup') : tr('les coups')} en mêlée de ton familier déclenche${one ? '' : 'nt'} un effet supplémentaire${d}`, pres: tr`${one ? tr('Le prochain coup') : tr('Les coups')} en mêlée de ton familier déclenche${one ? '' : 'nt'} un effet supplémentaire${d}`, full: true };
      if (flags & 4) return { inf: tr`déclencher un effet supplémentaire à chacun de tes coups en mêlée${d}`, pres: tr`Tes coups en mêlée déclenchent un effet supplémentaire${d}`, full: true };
      if (flags & 40) return { inf: tr`faire que les attaques que tu subis déclenchent un effet${d}`, pres: tr`Les attaques que tu subis déclenchent un effet${d}`, full: true };
      return null;
    }
    case 'hot':
      return e.pct ? { inf: tr`te soigner de ${abs(v)} % de ta vie maximale${e.periodMs ? tr` toutes les ${seconds(e.periodMs)}` : ''}${d}`, pres: tr`Te soigne de ${abs(v)} % de ta vie maximale${e.periodMs ? tr` toutes les ${seconds(e.periodMs)}` : ''}${d}` } : null;
    default: return null;
  }
}

/** A power's words after « te rendre »: « 5 rage », « 10 énergie ». */
const powerAmount = (n: number, p: keyof typeof POWER_FR): string => `${num(n)} ${POWER_FR[p]}`;

/**
 * Everything a spell does that a talent's proc or a talent's spell has to say, as phrases: the auras (merged where the dump splits one effect in
 * two: a stat for two stats, an immunity for two schools, Trueshot's two attack powers, Divine Shield's two masks), the power it gives back, the
 * combo points, the extra attacks. Damage and heals over time are the caller's (they carry a range at the hero's level).
 */
export function spellPhrases(s: SpellDef, scope: ModScope = {}, auraOnly = false): Phrase[] {
  const out: Phrase[] = [];
  const auras = s.effects.filter((e): e is AuraEffect => e.kind === 'aura');
  const done = new Set<AuraEffect>();
  const mods = modClause(s, auras);
  if (mods) {
    for (const e of auras) if (e.aura === 'spellMod') done.add(e);
    out.push(mods);
  }
  // One immunity says its schools once.
  const immune = auras.filter((e) => isImmune(e) && !foe(e));
  if (immune.length) {
    const w = immuneWords(immune, CONFIG.combat.immuneCharges[s.id] === 1);
    for (const e of immune) done.add(e);
    if (w) out.push(immunePhrase(holder(immune[0]), w, during(s)));
  }
  // Equal effects on the same holder that differ only in what they name: said once.
  const MERGE: ReadonlySet<string> = new Set(['block', 'dodge', 'parry', 'statPct', 'damageDonePct', 'ap', 'rap', 'meleePower']);
  for (const e of auras) {
    if (done.has(e)) continue;
    // (A heal bonus of the same value as a damage bonus is said with it.)
    if (e.aura === 'healDonePct' && auras.some((x) => x.aura === 'damageDonePct' && x.target === e.target && x.min === e.min)) continue;
    if (MERGE.has(e.aura)) {
      const AVOID: ReadonlySet<string> = new Set(['block', 'dodge', 'parry']);
      const twins = auras.filter((x) => !done.has(x) && x.target === e.target && x.min === e.min && (x.aura === e.aura || (AVOID.has(e.aura) && AVOID.has(x.aura)) || (e.aura === 'ap' && x.aura === 'rap') || (e.aura === 'rap' && x.aura === 'ap')));
      for (const t of twins) done.add(t);
      const h = holder(e);
      const d = during(s);
      if (e.aura === 'block' || e.aura === 'dodge' || e.aura === 'parry') {
        const names = twins.map((t) => ({ block: tr('de bloquer'), dodge: tr('d’esquiver'), parry: tr('de parer') }[t.aura as 'block' | 'dodge' | 'parry']));
        out.push(vb(e.min < 0 ? 'reduire' : 'augmenter', tr`${h.you ? tr('tes chances') : tr`les chances ${h.whose}`} ${names.length === 2 ? tr`${names[0]} et ${names[1]}` : names[0]} de ${num(Math.abs(e.min))} %${d}`));
        continue;
      }
      if (e.aura === 'statPct' && twins.length > 1) {
        out.push(vb(e.min < 0 ? 'reduire' : 'augmenter', tr`${statsOf(twins.map((t) => t.misc), h.you, h.whose)} de ${num(Math.abs(e.min))} %${d}`));
        continue;
      }
      if (e.aura === 'damageDonePct' && twins.length > 1) {
        const mask = twins.reduce((a, t) => a | (t.misc ?? 127), 0);
        const sw = schoolWords(mask);
        const heal = auras.find((x) => x.aura === 'healDonePct' && x.target === e.target && x.min === e.min && !done.has(x));
        if (heal) done.add(heal);
        out.push(vb(e.min < 0 ? 'reduire' : 'augmenter', tr`de ${num(Math.abs(e.min))} % les dégâts${sw ? ` ${sw}` : ''} que ${h.who} ${h.you ? tr('infliges') : tr('inflige')}${heal ? tr` et les soins que ${h.who} ${h.you ? tr('prodigues') : tr('prodigue')}` : ''}${d}`));
        continue;
      }
      if (e.aura === 'damageDonePct') {
        const heal = auras.find((x) => x.aura === 'healDonePct' && x.target === e.target && x.min === e.min && !done.has(x));
        if (heal) {
          done.add(heal);
          const sw = schoolWords(e.misc);
          out.push(vb('augmenter', tr`de ${num(Math.abs(e.min))} % les soins que ${h.who} ${h.you ? tr('prodigues') : tr('prodigue')} et les dégâts${sw ? ` ${sw}` : ''} que ${h.who} ${h.you ? tr('infliges') : tr('inflige')}${during(s)}`));
          continue;
        }
      }
      if ((e.aura === 'ap' || e.aura === 'rap' || e.aura === 'meleePower') && twins.length > 1) {
        out.push(vb(e.min < 0 ? 'reduire' : 'augmenter', tr`la puissance d’attaque (en mêlée et à distance) ${h.whose} de ${num(Math.abs(e.min))}${d}`));
        continue;
      }
    }
    done.add(e);
    const p = auraPhrase(s, e, scope);
    if (p && !out.some((o) => o.pres === p.pres)) out.push(p);
  }
  for (const e of auraOnly ? [] : s.effects) {
    if (e.kind === 'energize') out.push(vb('rendre', powerAmount(e.amount, e.power)));
    else if (e.kind === 'combo') out.push(vb('accorder', tr`${e.n} point${pl(e.n)} de combo`));
    else if (e.kind === 'extraAttacks') out.push(vb('donner', tr`${e.n} attaque${pl(e.n)} supplémentaire${pl(e.n)}`));
  }
  return out;
}
