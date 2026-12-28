import { lang, pl, tr } from '../i18n/index.ts';
import type { Content, School, SpellDef } from '../content/types.ts';
import { MECHANIC_WORDS } from './aura-text.ts';
import type { CombatRecord } from '../sim/combat/types.ts';

/*
 * The combat log in words (the chat's « Combat » tab): each record of the fight engine as a line of French in WoW's
 * wording, « tu » for the hero. DOM-free: it returns the text, its tone and the word to gild. The names are the fight's
 * (`game.combat.names`, the hero is « Toi »); the spells are the line's French name for a class spell, the dump's English
 * name for a creature's. A negative spell id is a potion, healing or mana (`-118`: item:118, sim/combat/types.ts PotionOptions): its
 * name is the world's potion or mana tier's.
 */

/** A potion's name from its negative spell id: the world's healing, else mana tier of that item. */
const potionName = (content: Content, spell: number): string =>
  [...content.supplies.potion, ...content.supplies.mana].find((t) => t.item === `item:${-spell}`)?.name ?? tr('une potion');

/** Who the line is about: the hero's own, a teammate's, a blow the party takes, a heal, a death, an aura. */
export type CombatTone = 'hero' | 'mate' | 'taken' | 'heal' | 'kill' | 'aura';

export interface CombatLine {
  text: string;
  tone: CombatTone;
  /** A part of the text drawn in gold (the « critique » of a critical hit). */
  gold?: string;
}

/** What the formatter needs of the game: the content, and the fight's names by unit id. */
export interface LogContext {
  content: Content;
  names: ReadonlyMap<string, string>;
}

const HERO = 'hero';

export const SCHOOL_NAME: Readonly<Record<School, string>> = {
  physical: tr('Physique'), holy: tr('Sacré'), fire: tr('Feu'), nature: tr('Nature'), frost: tr('Givre'), shadow: tr('Ombre'), arcane: tr('Arcanes'),
};

const POWER_NAME = { mana: tr('mana'), rage: tr('rage'), energy: tr('énergie'), focus: tr('focalisation') } as const;

/** The French names of the classes' lines, by the line's English name (a partner's spells are another class's). */
const FR = new WeakMap<Content, Map<string, string>>();
function frNames(content: Content): Map<string, string> {
  let m = FR.get(content);
  if (!m) {
    m = new Map();
    for (const cs of Object.values(content.classSpells)) for (const l of cs.lines) if (!m.has(l.line)) m.set(l.line, l.fr);
    for (const ps of Object.values(content.petSpells)) for (const l of ps.lines) if (!m.has(l.line)) m.set(l.line, l.fr);
    const hp = content.hunterPets;
    if (hp) for (const l of [...hp.general, ...Object.values(hp.families).flatMap((f) => f.lines)]) if (!m.has(l.line)) m.set(l.line, l.fr);
    // The gathering spells' line is the profession's English name; the cast bar reads the base's cast name (« Cueillette d’herbes »).
    for (const pr of content.professions) if (!m.has(pr.name)) m.set(pr.name, content.professionNames[pr.id].cast);
    FR.set(content, m);
  }
  return m;
}

/** The French name of the totem line whose creature casts a spell (Strength of Earth → « Totem de Force de la Terre »), by the spell's id. */
const TOTEM_FR = new WeakMap<Content, Map<number, string>>();
function totemNames(content: Content): Map<number, string> {
  let m = TOTEM_FR.get(content);
  if (!m) {
    m = new Map();
    for (const cs of Object.values(content.classSpells)) {
      for (const l of cs.lines) {
        for (const r of l.ranks) {
          for (const e of content.spells[r.id]?.effects ?? []) if (e.kind === 'summon' && e.what === 'totem' && e.totemSpell != null) m.set(e.totemSpell, l.fr);
        }
      }
    }
    TOTEM_FR.set(content, m);
  }
  return m;
}

/** A spell's name as the log writes it: a class line's French name, a totem's spell as its totem's, else the spell's own. */
export function spellName(content: Content, spell: SpellDef | undefined): string {
  if (!spell) return '';
  return (spell.line && frNames(content).get(spell.line)) || totemNames(content).get(spell.id) || spell.name;
}

/** « Ta Boule de feu » / « Ton Éclair de givre »: the possessive that fits the spell's name (feminine unless it opens with a masculine noun). */
const MASC = /^(?:[ÉE]clair|Coup|Choc|Cri|Trait|Tir|Sceau|Jugement|Mot|Bouclier|Fouet|Souffle|Totem|Poison|Rayon|D[ée]luge|Cône|Feu|Orage|Tonnerre|Mur|Sort|Bond|Éveil|Eveil|Marteau|Éclat|Instinct|Pistage|Aspect|Châtiment|Soin|Renvoi|Contre-sort|Gnome|Piqûre|Pied|Mordant)\b/i;
const mine = (name: string): string => lang() !== 'fr' ? tr`Ton ${name}` : `${/^Soins\b/i.test(name) ? tr('Tes') : /^[AEIOUYÉÈÊÀÂÎÔÛH]/i.test(name) || MASC.test(name) ? tr('Ton') : tr('Ta')} ${name}`;

/** « 1 point », « 4 points ». */
const points = (n: number): string => tr`${n} point${pl(n)}`;

const dmgWord = (r: CombatRecord): string => (r.school === 'physical' ? '' : ` (${SCHOOL_NAME[r.school]})`);

/** The suffix a special blow adds: glancing, crushing, blocked. */
const SPECIAL: Partial<Record<CombatRecord['kind'], string>> = { glance: tr(' (coup glissant)'), crush: tr(' (coup écrasant)'), block: tr(' (bloqué)') };

/** One record as a line, or null for what the log doesn't say (a cast starting). */
export function formatRecord(ctx: LogContext, r: CombatRecord): CombatLine | null {
  const name = (id: string): string => ctx.names.get(id) ?? '?';
  const you = (id: string): boolean => id === HERO;
  const spell = r.spell > 0 ? ctx.content.spells[r.spell] : undefined;
  const by = r.by;
  // A totem's blow is the totem's own (« Totem incendiaire de X touche … »): its Attack is not named beside it.
  const sp = by.startsWith('totem:') && r.kind !== 'gain' && r.kind !== 'fade' && r.kind !== 'energize' ? '' : spellName(ctx.content, spell);
  const to = r.to;
  const amount = r.amount ?? 0;
  const byYou = you(by);
  const toYou = you(to);
  /** The actor's tone for a blow it deals: the hero's own, a teammate's (the party's side), a monster's against the party (taken). */
  const dealt: CombatTone = byYou ? 'hero' : toYou || partySide(ctx, to) ? 'taken' : 'mate';

  switch (r.kind) {
    case 'hit':
    case 'glance':
    case 'crush':
    case 'block':
    case 'crit': {
      const crit = r.kind === 'crit';
      const school = dmgWord(r);
      const end = `${school}${SPECIAL[r.kind] ?? ''}`;
      // The attacker's side: « Ta Boule de feu », « Tu », « Bouclidur », « Frostbolt de Defias Rogue Wizard ».
      const sub = sp ? (byYou ? mine(sp) : tr`${sp} de ${name(by)}`) : byYou ? tr('Tu') : name(by);
      if (crit) {
        const victim = toYou ? tr('te') : tr`à ${name(to)}`;
        if (sp) return { text: tr`${sub} inflige un coup critique ${victim} : ${amount}${school}.`, tone: dealt, gold: tr('critique') };
        return { text: tr`${byYou ? tr('Tu infliges') : `${name(by)} ${toYou ? tr('t’inflige') : tr('inflige')}`} un coup critique${toYou ? '' : tr` à ${name(to)}`} : ${amount}${school}.`, tone: dealt, gold: tr('critique') };
      }
      if (sp) return { text: tr`${sub} ${toYou ? tr('te touche') : tr`touche ${name(to)}`} : ${amount}${end}.`, tone: dealt };
      if (byYou) return { text: tr`Tu touches ${name(to)} : ${amount}${end}.`, tone: dealt };
      return { text: tr`${name(by)} ${toYou ? tr('te touche') : tr`touche ${name(to)}`} : ${amount}${end}.`, tone: dealt };
    }
    case 'miss': {
      if (sp) return { text: byYou ? tr`${mine(sp)} rate ${name(to)}.` : tr`${sp} de ${name(by)} ${toYou ? tr('te rate') : tr`rate ${name(to)}`}.`, tone: dealt };
      return { text: byYou ? tr`Tu manques ${name(to)}.` : `${name(by)} ${toYou ? tr('te manque') : tr`manque ${name(to)}`}.`, tone: dealt };
    }
    case 'dodge':
      return { text: toYou ? tr`Tu esquives ${name(by)}.` : byYou ? tr`${name(to)} esquive ton attaque.` : tr`${name(to)} esquive ${name(by)}.`, tone: dealt };
    case 'parry':
      return { text: toYou ? tr`Tu pares ${name(by)}.` : byYou ? tr`${name(to)} pare ton attaque.` : tr`${name(to)} pare ${name(by)}.`, tone: dealt };
    case 'resist': {
      const what = sp ? (byYou ? mine(sp) : tr`${sp} de ${name(by)}`) : tr('l’attaque');
      const part = r.partial ? tr`${Math.round(r.partial * 100)} % de ` : '';
      return { text: toYou ? tr`Tu résistes à ${part}${what}.` : tr`${name(to)} résiste à ${part}${what}.`, tone: dealt };
    }
    // (An immunity of the victim nullified the blow, the spell or the aura: « Tu es insensible à Frostbolt de X », « X est insensible à ta Boule de feu ».)
    case 'immune': {
      const what = sp ? (byYou ? mine(sp) : tr`${sp} de ${name(by)}`) : tr('l’attaque');
      return { text: toYou ? tr`Tu es insensible à ${what}.` : tr`${name(to)} est insensible à ${what}.`, tone: dealt };
    }
    // (A ward turned the spell back on its caster.)
    case 'reflect': {
      const what = sp ? (byYou ? mine(sp) : tr`${sp} de ${name(by)}`) : tr('le sort');
      return { text: toYou ? tr`Tu renvoies ${what}.` : tr`${name(to)} renvoie ${what}.`, tone: dealt };
    }
    case 'absorb':
      return { text: tr`${toYou ? tr('Tu absorbes') : tr`${name(to)} absorbe`} ${points(amount)} de dégâts.`, tone: 'aura' };
    case 'periodic': {
      const src = byYou ? mine(sp || tr('Dégâts')) : sp ? tr`${sp} de ${name(by)}` : name(by);
      return { text: tr`${src} ${toYou ? tr('t’inflige') : tr('inflige')} ${points(amount)} de dégâts${toYou ? '' : tr` à ${name(to)}`}${dmgWord(r)}.`, tone: dealt };
    }
    case 'heal': {
      const over = r.over ? tr` (+${r.over} en trop)` : '';
      // A healing potion drunk (a negative spell id): « Tu bois Minor Healing Potion : 83. »
      if (r.spell < 0) return { text: tr`${byYou ? tr('Tu bois') : tr`${name(by)} boit`} ${potionName(ctx.content, r.spell)} : ${amount}${over}.`, tone: 'heal' };
      const verb = /^Soins\b/i.test(sp) ? tr('soignent') : tr('soigne');
      if (byYou) return { text: sp ? tr`${mine(sp)} ${toYou ? tr`te ${verb}` : `${verb} ${name(to)}`} : ${amount}${over}.` : tr`Tu ${toYou ? tr('te soignes') : tr`soignes ${name(to)}`} : ${amount}${over}.`, tone: 'heal' };
      return { text: tr`${name(by)} ${toYou ? tr('te soigne') : by === to ? tr('se soigne') : tr`soigne ${name(to)}`} : ${amount}${over}.`, tone: 'heal' };
    }
    case 'kill':
      return { text: `${name(to)} meurt.`, tone: 'kill' };
    case 'fall':
      return { text: toYou ? tr('Tu meurs.') : `${name(to)} meurt.`, tone: 'kill' };
    // A priest with Spirit of Redemption: his fall is said, then his becoming a spirit, then his end (the fall's own line again).
    case 'spirit': {
      // The record carries the talent's rank id, a passive the world's spells lack: the name comes from the talent.
      const talent = Object.values(ctx.content.talents).find((t) => t.ranks.includes(r.spell));
      const tname = sp || talent?.name || '';
      return { text: tr`${toYou ? tr('Tu deviens') : tr`${name(to)} devient`} un esprit${tname ? ` (${tname})` : ''}.`, tone: 'heal' };
    }
    case 'spiritEnd':
      return { text: toYou ? tr('Tu meurs.') : `${name(to)} meurt.`, tone: 'kill' };
    // (The holder's fall is said, and so is their standing.)
    case 'stone':
      return null;
    case 'rez':
      if (by === to) return { text: `${toYou ? tr('Tu te relèves') : tr`${name(to)} se relève`}${sp ? ` (${sp})` : ''}.`, tone: 'heal' };
      return { text: `${byYou ? tr`Tu ressuscites ${name(to)}` : toYou ? tr`${name(by)} te ressuscite` : tr`${name(by)} ressuscite ${name(to)}`}${sp ? ` (${sp})` : ''}.`, tone: 'heal' };
    case 'gain':
      return sp ? { text: `${toYou ? tr('Tu gagnes') : tr`${name(to)} gagne`} ${sp}.`, tone: 'aura' } : null;
    case 'ward': {
      // A charged immunity spent (Fear Ward): « Fear Ward absorbe la peur sur Tank. »
      const w = spell?.effects.find((x) => x.kind === 'aura' && x.aura === 'immuneMechanic');
      const what = (w && w.kind === 'aura' ? MECHANIC_WORDS[w.misc ?? 0] : undefined) ?? tr('l’effet');
      return sp ? { text: tr`${sp} absorbe ${what}${toYou ? '' : tr` sur ${name(to)}`}.`, tone: 'aura' } : null;
    }
    case 'fade':
      return sp ? { text: toYou ? tr`${sp} s’estompe.` : tr`${sp} sur ${name(to)} s’estompe.`, tone: 'aura' } : null;
    case 'energize': {
      // A mana potion drunk (a negative spell id, as the healing potion's): « Tu bois Lesser Mana Potion : 312 de mana. »
      if (r.spell < 0) return { text: tr`${byYou ? tr('Tu bois') : tr`${name(by)} boit`} ${potionName(ctx.content, r.spell)} : ${points(amount)} de mana.`, tone: 'aura' };
      const e = spell?.effects.find((x) => x.kind === 'energize');
      const power = POWER_NAME[(e && e.kind === 'energize' ? e.power : spell?.power) ?? 'mana'];
      return { text: tr`${toYou ? tr('Tu récupères') : tr`${name(to)} récupère`} ${points(amount)} de ${power}${sp ? ` (${sp})` : ''}.`, tone: 'aura' };
    }
    case 'interrupt':
      return { text: `${byYou ? tr('Tu interromps') : tr`${name(by)} interrompt`} ${name(to)}${sp ? ` (${sp})` : ''}.`, tone: byYou ? 'hero' : 'mate' };
    // (Said by a creature's area the unit moved out of: « Thalorik s'écarte de Whirlwind (Bloodlord Mandokir). ».)
    case 'avoid': {
      const what = sp ? `${sp} (${name(by)})` : name(by);
      return { text: toYou ? tr`Tu t’écartes de ${what}.` : tr`${name(to)} s’écarte de ${what}.`, tone: toYou ? 'taken' : 'mate' };
    }
    // (A creature at its flee threshold: « Gnoll tente de fuir ! ».)
    case 'flee':
      return { text: tr`${name(by)} tente de fuir !`, tone: 'aura' };
    case 'reinforce':
    case 'retreat':
    case 'leave':
      return null; // the zone's and the run's chat line says it
    case 'cast':
      return null;
  }
}

/** Whether a unit id is on the party's side (a teammate, a pet: a hunter's beast or a warlock's demon; a shaman's totem), as the names' prefixes say it. */
const partySide = (_ctx: LogContext, id: string): boolean => id === HERO || id.startsWith('m:') || id.startsWith('pet:') || id.startsWith('totem:');
