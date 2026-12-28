import { lang, percent, pl, tr } from '../i18n/index.ts';
import type { ClassSpellLine, School, ShapeshiftForm, SpellDef, SpellEffectDef } from '../content/types.ts';
import { categoryCooldownMs, ownCooldownMs } from '../sim/combat/spells.ts';
import type { ConditionKind } from '../sim/combat/types.ts';
import type { ModHolder } from '../sim/combat/mods.ts';
import type { PreviewEffect, SpellPreview } from '../sim/combat/preview.ts';
import { CONFIG } from '../sim/config.ts';
import { absorbSentence, absorbWords, auraPhrase, type ModScope, num, POWER_FR, SCHOOL_OF, seconds, span, spellPhrases } from './aura-text.ts';

/** « de mana », « de rage », « d’énergie »: a power after « points ». */
const ofPower = (p: keyof typeof POWER_FR): string => (p === 'energy' ? tr`d’${POWER_FR[p]}` : tr`de ${POWER_FR[p]}`);

export { POWER_FR, seconds };

/*
 * A spell's tooltip in French, built from the class line's name and the spell's numbers: DOM-free (no HTML, no window), so the
 * sim could say the same thing later. The effect line is a summary of what the spell does, not its full tooltip.
 */

const SCHOOL_FR: Readonly<Record<School, string>> = {
  physical: tr('Physique'), holy: tr('Sacré'), fire: tr('Feu'), nature: tr('Nature'), frost: tr('Givre'), shadow: tr('Ombre'), arcane: tr('Arcanes'),
};

/** A `stat` aura's stat by its misc (the dump's order: strength, agility, stamina, intellect, spirit). */
const STAT_FR = [tr('Force'), tr('Agilité'), tr('Endurance'), tr('Intelligence'), tr('Esprit')] as const;

export const FORM_FR: Readonly<Record<ShapeshiftForm, string>> = {
  bear: tr('Forme d’ours'), cat: tr('Forme de félin'), travel: tr('Forme de voyage'), battle: tr('Posture de combat'), defensive: tr('Posture défensive'), berserker: tr('Posture berserker'), stealth: tr('Camouflage'), prowl: tr('Rôder'), moonkin: tr('Forme de sélénien'),
};

/** A spell's numbers at a hero level: the raw range plus the per-level part over its spell level (capped by `maxLevel`). */
function range(s: SpellDef, min: number, max: number, perLevel: number, level?: number): string {
  const over = level === undefined ? 0 : Math.max(0, level - s.spellLevel);
  const extra = perLevel * (s.maxLevel > 0 ? Math.min(over, s.maxLevel) : over);
  const lo = Math.max(0, Math.round(min + extra));
  const hi = Math.max(lo, Math.round(max + extra));
  return lo === hi ? String(lo) : `${lo}-${hi}`;
}

/** The cost line (« 30 mana », « 15 rage », « 40 énergie », « 10 % de la vie »), or '' for a free spell. */
export function costText(s: SpellDef): string {
  if (s.healthCost) return s.costPct > 0 ? tr`${s.costPct} % de la vie` : s.cost > 0 ? tr`${s.cost} vie` : '';
  if (s.cost > 0) return `${s.cost} ${POWER_FR[s.power]}`;
  if (s.costPct > 0) return tr`${s.costPct} % de la ${POWER_FR[s.power]} de base`;
  return '';
}

/** The cooldown, the spell's own or its category's (the longer one), in ms; with the unit asking (the hero's), after its talents' cooldown modifiers. */
export const cooldownOf = (s: SpellDef, unit: ModHolder = {}): number => Math.max(ownCooldownMs(unit, s), categoryCooldownMs(unit, s));

/** The cast time: « Instantané », « 1,5 s », « Canalisé 8 s ». */
export const castText = (s: SpellDef): string => (s.channelMs ? tr`Canalisé ${seconds(s.channelMs)}` : s.castMs > 0 ? seconds(s.castMs) : tr('Instantané'));

/** What an aura leaves on its target, short. */
const AURA_FR: Partial<Record<string, string>> = {
  stun: tr('Étourdit'), fear: tr('Terrorise'), root: tr('Immobilise'), silence: tr('Réduit au silence'), slow: tr('Ralentit'), taunt: tr('Provoque'),
  absorb: tr('Absorbe les dégâts'), damageShield: tr('Renvoie des dégâts'), speed: tr('Accélère le déplacement'),
  // (The talents' spells: short labels, the talent window's own text says the rest.)
  disarm: tr('Désarme'), sweeping: tr('Tes coups en mêlée frappent aussi un autre ennemi'), vampiric: tr('Les dégâts d’Ombre que tu lui infliges soignent ton groupe'),
  healDonePct: tr('Augmente les soins prodigués'), critTaken: tr('Augmente les chances de coup critique des sorts contre la cible'),
  powMaxPct: tr('Augmente la mana maximum'), spellPen: tr('Réduit les résistances de la cible à tes sorts'),
};

export function effectText(s: SpellDef, e: SpellEffectDef, level?: number): string {
  switch (e.kind) {
    case 'damage': {
      const where = e.aoe ? tr(', autour de la cible') : e.chain && e.chain > 1 ? tr`, sur ${e.chain} cibles` : '';
      return tr`Dégâts : ${range(s, e.min, e.max, e.perLevel, level)} (${SCHOOL_FR[e.school]})${where}`;
    }
    case 'weapon': {
      const pct = e.pct ?? 100;
      if (e.flat && pct === 100) return tr`Arme + ${e.flat}`;
      return e.flat ? tr`${pct} % de l’arme + ${Math.round((e.flat * pct) / 100)}` : pct === 100 ? tr('Coup d’arme') : tr`${pct} % de l’arme`;
    }
    case 'heal':
      return e.full ? tr('Soigne toute la vie') : tr`Soins : ${range(s, e.min, e.max, e.perLevel, level)}`;
    case 'aura': {
      const during = s.durationMs > 0 ? tr` pendant ${seconds(s.durationMs)}` : '';
      if (e.aura === 'manaLeech') return tr`Draine ${range(s, e.min, e.max, e.perLevel, level)} mana${e.periodMs ? tr` toutes les ${seconds(e.periodMs)}` : ''}${during}`;
      if (e.aura === 'dot' || (e.aura === 'hot' && !e.pct)) {
        const every = e.periodMs ? tr` toutes les ${seconds(e.periodMs)}` : '';
        return tr`${e.aura === 'dot' ? tr('Sur la durée') : tr('Soins sur la durée')} : ${range(s, e.min, e.max, e.perLevel, level)}${every}${during}`;
      }
      // (What the game plays of the rest: an immunity on a foe and a proc's damage are not.)
      if (e.aura === 'procDamage' || (e.aura.startsWith('immune') && (e.target === 'enemy' || e.target === 'enemies'))) return '';
      if (e.aura === 'absorb') return tr`Absorbe ${absorbWords(e, range(s, e.min, e.max, e.perLevel, level).replace(/^(.*?)-(.*)$/, (_, a: string, b: string) => span(a, b)))}${during}`;
      const phrase = auraPhrase(s, e);
      if (phrase) return phrase.pres;
      if (e.aura === 'soulstone') return tr`Relève son porteur s’il tombe en combat (${e.min} vie, ${e.misc ?? 0} mana)`;
      const label = AURA_FR[e.aura];
      if (label) return `${label}${s.durationMs > 0 ? ` ${seconds(s.durationMs)}` : ''}`;
      // (The totems' auras: a stat for the group, the flat cut of Stoneskin, Mana Spring's mana every 2 s.)
      if (e.aura === 'stat' && (e.misc ?? 0) >= 0 && (e.misc ?? 0) < 5) return `+${range(s, e.min, e.max, e.perLevel, level)} ${STAT_FR[e.misc ?? 0]}${during}`;
      if (e.aura === 'damageTakenFlat' && e.min < 0) return tr`${range(s, -e.max, -e.min, -e.perLevel, level)} dégâts de moins par coup${e.school === 'physical' ? tr(' en mêlée') : ''}${during}`;
      if (e.aura === 'manaRegen' && e.periodMs) return tr`Rend ${range(s, e.min, e.max, e.perLevel, level)} mana toutes les ${seconds(e.periodMs)}${during}`;
      const buff = e.target === 'self' || e.target === 'ally' || e.target === 'party' || e.target === 'pet';
      return `${buff ? tr('Amélioration') : tr('Affaiblissement')}${s.durationMs > 0 ? ` ${seconds(s.durationMs)}` : ''}`;
    }
    case 'energize':
      return tr`Rend ${e.amount} ${POWER_FR[e.power]}`;
    case 'combo':
      return tr`+${e.n} point${pl(e.n)} de combo`;
    case 'taunt':
      return tr('Provoque l’ennemi');
    case 'interrupt':
      return tr('Interrompt l’incantation');
    case 'extraAttacks':
      return tr`${e.n} attaque${pl(e.n)} supplémentaire${pl(e.n)}`;
    case 'shapeshift':
      return FORM_FR[e.form];
    case 'conjure':
      return tr`Invoque ${e.n} ${e.tier.name}`;
    case 'summon':
      return e.what === 'totem' ? tr('Invoque un totem') : e.what === 'pet' ? tr('Invoque un familier') : tr('Invoque un serviteur');
    case 'judgement':
      return tr('Libère le sceau actif');
    case 'lifeTap':
      return tr`Convertit ${e.amount} points de vie en mana`;
    case 'resurrect':
      return tr`Ressuscite un allié en combat (${e.hp} vie, ${e.mana} mana)`;
    case 'weaponEnchant':
      return tr('Enchante l’arme');
    case 'powerBurn':
      return tr`Brûle ${range(s, e.min, e.max, e.perLevel, level)} points ${ofPower(e.power)}`;
    case 'conjureItem':
      return tr('Crée une pierre');
    case 'selfKill':
      return tr('Le démon meurt');
    case 'dispel':
      return e.target === 'enemy' && e.type === 'magic' ? tr('Dissipe un effet magique bénéfique de la cible') : '';
    default:
      return '';
  }
}

/** One line on what the spell does: its first two effects worth saying, « Dégâts : 14-22 (Feu) · Sur la durée : 4 toutes les 3 s pendant 15 s ». */
export function effectSummary(s: SpellDef, level?: number): string {
  const parts: string[] = [];
  // The blows and the heals first, what they leave on the target after.
  const weight = (e: SpellEffectDef): number => (e.kind === 'damage' || e.kind === 'weapon' || e.kind === 'heal' ? 0 : e.kind === 'aura' && (e.aura === 'dot' || e.aura === 'hot') ? 1 : 2);
  for (const e of [...s.effects].sort((a, b) => weight(a) - weight(b))) {
    const t = effectText(s, e, level);
    if (t && !parts.includes(t)) parts.push(t);
    if (parts.length === 2) break;
  }
  return parts.join(' · ');
}

/** A slot's tooltip, line by line: the spell's name, rank, cost, cast time, cooldown and effect; « Niveau N » when not learned yet. */
export function spellLines(line: ClassSpellLine, s: SpellDef, opts: { level?: number; learned?: boolean; learnLevel?: number } = {}): string[] {
  const out = [line.fr];
  if (opts.learned === false) out.push(tr`Niveau ${opts.learnLevel ?? line.ranks[0].level}`);
  else if (line.ranks.length > 1) out.push(tr`Rang ${s.rank}`);
  const cost = costText(s);
  const meta = [cost, castText(s), cooldownOf(s) > 0 ? tr`Recharge : ${seconds(cooldownOf(s))}` : ''].filter(Boolean);
  out.push(meta.join(' · '));
  const eff = effectSummary(s, opts.level);
  if (eff) out.push(eff);
  return out;
}

/* ---------- the tooltip's sentences (ui/spell-tip.ts) ---------- */

const pts = (min: number, max: number): string => (min === max ? String(min) : span(min, max));

/** The sentence of an effect that has points, from its preview: « Inflige 14 à 22 points de dégâts de Feu. », « 4 points de dégâts de Feu toutes les 3 s pendant 15 s. ». */
function pointsSentence(s: SpellDef, e: SpellEffectDef, p: PreviewEffect): string {
  const school = p.school && p.school !== 'physical' ? (lang() === 'fr' ? ` de ${SCHOOL_FR[p.school]}` : ` ${SCHOOL_FR[p.school]}`) : '';
  if (p.periodic) {
    const every = p.periodMs ? tr` toutes les ${seconds(p.periodMs)}` : '';
    const during = s.durationMs > 0 || s.channelMs ? tr` pendant ${seconds((s.channelMs ?? s.durationMs) as number)}` : '';
    return p.kind === 'heal' ? tr`Rend ${pts(p.min, p.max)} point${pl(p.max)} de vie${every}${during}.` : tr`${pts(p.min, p.max)} points de dégâts${school}${every}${during}.`;
  }
  if (p.kind === 'heal') return p.full ? tr('Rend toute la vie de la cible.') : tr`Rend ${pts(p.min, p.max)} points de vie.`;
  if (p.kind === 'absorb' && e.kind === 'aura') return `${absorbSentence(s, e, pts(p.min, p.max))}.`;
  const where = e.kind === 'damage' ? (e.aoe ? tr(' aux ennemis proches') : e.chain && e.chain > 1 ? tr` sur ${e.chain} cibles` : '') : '';
  if (p.kind === 'weapon') return tr`Un coup d’arme : inflige ${pts(p.min, p.max)} points de dégâts physiques${where}.`;
  return tr`Inflige ${pts(p.min, p.max)} points de dégâts${school}${where}.`;
}

/** A damage effect's raw bounds at its own level. */
const bounds = (_s: SpellDef, e: Extract<SpellEffectDef, { kind: 'damage' }>): [number, number] => {
  const lo = Math.max(0, Math.round(e.min));
  return [lo, Math.max(lo, Math.round(e.max))];
};

/** What the spell does, one WoW-style French sentence per effect worth saying (the numbers are the hero's own: `spellPreview`). */
export function describe(s: SpellDef, preview: SpellPreview, scope: ModScope = {}): string[] {
  const out: string[] = [];
  const byIndex = new Map(preview.effects.map((p) => [p.index, p] as const));
  s.effects.forEach((e, i) => {
    const p = byIndex.get(i);
    if (p) {
      if (p.kind === 'heal' && !p.full && p.max <= 1) return;
      out.push(pointsSentence(s, e, p));
      return;
    }
    let t = '';
    switch (e.kind) {
      case 'conjure': t = tr`Invoque ${e.n} ${e.tier.name}.`; break;
      case 'powerBurn': t = tr`Brûle ${pts(Math.round(e.min), Math.round(e.max))} points ${ofPower(e.power)} de la cible et lui inflige ${num(e.gain)} point de dégâts ${SCHOOL_OF[s.school]} pour chaque point ${ofPower(e.power)} brûlé.`; break;
      case 'conjureItem': {
        const it = scope.item?.(e.item);
        t = it ? tr`Crée ${it.name}.` : tr('Crée une pierre.');
        // What using the stone does (a Healthstone's heal, a Spellstone's own spell): its sentences under « Utilisable : ».
        const use = it?.cast ? scope.useSpell?.(it.cast.spell) : undefined;
        if (use) {
          out.push(t);
          t = '';
          for (const line of describe(use, { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] }, { ...scope, useSpell: undefined })) out.push(tr`Utilisable : ${line.charAt(0).toLowerCase()}${line.slice(1)}`);
        }
        break;
      }
      case 'lifeTap': t = tr`Convertit ${e.amount} points de vie en mana.`; break;
      case 'resurrect': t = tr`Ramène un allié mort à la vie en plein combat, avec ${e.hp} points de vie et ${e.mana} points de mana.`; break;
      case 'shapeshift': t = tr`${FORM_FR[e.form]} : ${e.form === 'stealth' || e.form === 'prowl' ? tr('te fond dans l’ombre ; le combat commence par une attaque de l’ombre.') : e.form === 'travel' ? tr('accélère la route.') : tr('tu gardes cette forme jusqu’à ce que tu en changes.')}`; break;
      case 'summon': {
        t = e.what === 'pet' ? tr('Invoque un démon qui combat à tes côtés.') : e.what === 'totem' ? tr`Invoque un totem${s.durationMs > 0 ? tr` pendant ${seconds(s.durationMs)}` : ''}.` : tr('Invoque un serviteur.');
        const own = e.what === 'totem' && e.totemSpell ? scope.spell?.(e.totemSpell) : undefined;
        if (own) {
          out.push(t);
          t = '';
          for (const line of describe(own, { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] }, { ...scope, spell: undefined })) out.push(tr`Le totem : ${line.charAt(0).toLowerCase()}${line.slice(1)}`);
        }
        break;
      }
      case 'energize': t = tr`Rend ${e.amount} ${POWER_FR[e.power]}.`; break;
      case 'dispel': t = e.target === 'enemy' && e.type === 'magic' ? tr('Dissipe un effet magique bénéfique de la cible ennemie.') : ''; break;
      // (Said last, after what the demon gives: below.)
      case 'selfKill': break;
      case 'dropThreat': t = tr('Les ennemis oublient la menace que tu as sur eux et cherchent une autre cible ; ceux qui t’attaquent peuvent résister.'); break;
      case 'petTap': t = tr`Prend ${e.amount} points de mana à ton démon.`; break;
      case 'resetCooldowns': t = e.school ? tr`Termine le temps de recharge de tes sorts ${SCHOOL_OF[e.school]}.` : tr('Termine le temps de recharge de tes autres techniques.'); break;
      case 'damage': {
        // (No hero's numbers: the spell's own, at its level, or its share of the attack power.)
        const school = e.school === 'physical' ? '' : ` ${SCHOOL_OF[e.school]}`;
        t = e.min === 0 && e.max === 0 && e.apCoef ? tr`Inflige des dégâts${school} égaux à ${Math.round(e.apCoef * 100)} % de ta puissance d’attaque.` : tr`Inflige ${pts(...bounds(s, e))} points de dégâts${school}${e.aoe ? tr(' aux ennemis proches') : e.chain && e.chain > 1 ? tr` sur ${e.chain} cibles` : ''}.`;
        break;
      }
      case 'trigger': {
        const sub = scope.spell?.(e.spell);
        if (!sub) break;
        const lead = e.when === 'enemy' ? tr('Sur un ennemi : ') : e.when === 'ally' ? tr('Sur un allié : ') : e.when === 'dispelled' ? tr('Si un effet est dissipé : ') : '';
        describe(sub, { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] }, { ...scope, spell: undefined }).forEach((line, k) => {
          const text = k === 0 ? `${lead}${lead ? line.charAt(0).toLowerCase() + line.slice(1) : line}` : line;
          if (!out.includes(text)) out.push(text);
        });
        break;
      }
      // (A heal of one point is a placeholder the talent's script fills in: Swiftmend.)
      case 'heal': t = e.full ? tr('Rend toute la vie de la cible.') : e.max <= 1 ? '' : tr`Rend ${pts(Math.max(0, Math.round(e.min)), Math.max(0, Math.round(e.max)))} points de vie.`; break;
      case 'weaponEnchant': {
        const pr = e.proc;
        if (!pr || (!pr.ppm && !pr.perSec)) { t = tr('Enchante l’arme.'); break; }
        const rate = pr.ppm ? tr`en moyenne ${num(pr.ppm)} fois par minute` : tr`${num(pr.perSec ?? 0)} % de chances par seconde de vitesse de l’arme`;
        out.push(tr`Enchante ton arme : ses coups déclenchent l’effet ${rate}.`);
        const sub = pr.spell ? scope.spell?.(pr.spell) : undefined;
        if (sub) for (const line of describe(sub, { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] }, { ...scope, spell: undefined })) out.push(line);
        break;
      }
      case 'combo': t = tr`Te donne ${e.n} point${pl(e.n)} de combo.`; break;
      case 'weapon': t = tr`Inflige ${e.pct && e.pct !== 100 ? tr`${e.pct} % des dégâts de l’arme` : tr('les dégâts de l’arme')}${e.flat ? ` + ${e.flat}` : ''}.`; break;
      case 'aura': {
        // Drain Mana: a channel that drains the target's mana and gives the caster the share the dump says (`manaGain`, 1 = all of it).
        if (e.aura === 'manaLeech') {
          const lo = Math.max(0, Math.round(e.min));
          const hi = Math.max(lo, Math.round(e.max));
          const every = e.periodMs ? tr` toutes les ${seconds(e.periodMs)}` : '';
          const during = s.channelMs ? tr` pendant ${seconds(s.channelMs)}` : s.durationMs > 0 ? tr` pendant ${seconds(s.durationMs)}` : '';
          const gain = e.manaGain ?? 1;
          t = tr`Draine ${pts(lo, hi)} points de mana de la cible${every}${during}${gain > 0 ? gain >= 1 ? tr(' et te les rend') : tr` et t’en rend ${Math.round(gain * 100)} %` : ''}.`;
          break;
        }
        if (e.aura === 'manaRegenPct' && e.target !== 'self') {
          const during = s.durationMs > 0 ? tr` pendant ${seconds(s.durationMs)}` : '';
          // (Innervate's is on an ally, and goes on while they cast: the engine's factor is the aura's percent over a hundred.)
          t = tr`La cible régénère sa mana ${Math.round(e.min / 100)} fois plus vite${during}, même en incantant.`;
          break;
        }
        // (The phrased auras are said below, merged: an immunity of two schools once.)
        if ((e.aura === 'dot' || e.aura === 'hot') && !e.pct) {
          const school = e.aura === 'dot' && e.school && e.school !== 'physical' ? ` ${SCHOOL_OF[e.school]}` : '';
          const lo = Math.max(0, Math.round(e.min));
          const hi = Math.max(lo, Math.round(e.max));
          const every = e.periodMs ? tr` toutes les ${seconds(e.periodMs)}` : '';
          const during = s.durationMs > 0 ? tr` pendant ${seconds(s.durationMs)}` : '';
          t = `${e.aura === 'dot' ? tr`Inflige ${pts(lo, hi)} points de dégâts${school}` : tr`Rend ${pts(lo, hi)} points de vie`}${every}${during}.`;
          break;
        }
        if (e.aura === 'castRegen' || auraPhrase(s, e) || (e.aura.startsWith('immune') && e.target !== 'enemy' && e.target !== 'enemies')) break;
        const line = effectText(s, e);
        if (line) t = `${line}.`;
        break;
      }
      default: {
        const line = effectText(s, e);
        if (line) t = `${line}.`;
      }
    }
    if (t && !out.includes(t)) out.push(t);
  });
  // (An absorb the preview has points for was said above with the hero's numbers: its phrase, at the spell's own, is not said again.)
  const said = preview.effects.some((p) => p.kind === 'absorb') ? { ...s, effects: s.effects.filter((_, i) => byIndex.get(i)?.kind !== 'absorb') } : s;
  for (const p of spellPhrases(said, scope, true)) if (!out.includes(`${p.pres}.`)) out.push(`${p.pres}.`);
  // (Sacrifice: what the demon gives first, then what it costs it.)
  if (s.effects.some((e) => e.kind === 'selfKill')) out.push(tr('Le démon meurt en se sacrifiant.'));
  if (s.reactive) out.push(s.reactive === 'dodged' ? tr`Utilisable ${seconds(C.reactiveMs)} après que la cible a esquivé une de tes attaques.` : tr`Utilisable ${seconds(C.reactiveMs)} après que tu as bloqué, esquivé ou paré une attaque.`);
  return out;
}

const C = CONFIG.combat.conditions;
const pct = (x: number): string => `${Math.round(x * 100)}${percent()}`;

/** When the fight plays a spell by its built-in condition (rotation.ts `conditionOf`), as the tooltip's « En combat : … » reads; null when it is never played that way. */
export function conditionText(cond: ConditionKind, damageShock = false, pull = false): string | null {
  if (damageShock && cond === 'interrupt') return tr('En combat : sur un ennemi qui incante ; sinon dès qu’il est prêt, pour ses dégâts');
  if (pull && cond === 'always') return tr('En combat : pour engager, sur un ennemi qu’aucun coup n’a encore touché');
  switch (cond) {
    case 'reactive': return tr('En combat : dès que la fenêtre s’ouvre, sur l’ennemi concerné (après le temps de réaction du personnage)');
    case 'enrage': return tr('En combat : dès qu’un ennemi est enragé, après le temps de réaction du personnage');
    case 'manaGift': return tr`En combat : quand la mana d’un allié passe sous ${pct(C.evocationBelow)}, le soigneur d’abord, toi compris`;
    case 'fear': return tr('En combat : sur le plus fort des ennemis qui n’est pas la cible du groupe, dès qu’ils sont au moins deux et qu’aucun tank n’est dans le groupe ; une seule Peur à la fois');
    case 'cc': return tr('En combat : sur le plus fort des ennemis qui ne sont pas la cible du groupe, dès qu’ils sont au moins deux et qu’aucun coup ne l’a touché ; un seul à la fois');
    case 'behind': return tr('En combat : dans le dos de la cible, quand elle en combat un autre');
    case 'sacrifice': return tr`En combat : quand la vie de son maître passe sous ${pct(C.shieldBelow)} et qu’un ennemi le frappe ; le démon meurt, le bouclier reste`;
    case 'devour': return tr('En combat : quand l’ennemi qu’il combat porte un effet magique bénéfique ; il en retire un, puis se soigne');
    case 'always': return tr('En combat : dès qu’il est prêt, dans l’ordre de la barre');
    case 'refresh': return tr('En combat : quand la cible n’a plus l’effet');
    case 'buff': return tr('En combat : avant le combat, puis quand l’effet s’éteint');
    case 'heal': return tr`En combat : quand un allié passe sous ${pct(C.healBelow)} de vie, le tank sous ${pct(C.tankHealBelow)}`;
    case 'execute': return tr`En combat : quand la cible passe sous ${pct(C.executeBelow)} de vie`;
    case 'finisher': return tr`En combat : avec ${C.finisherAt} points de combo (${C.bossFinisherAt} contre un boss) ; un effet dans la durée, tant que la cible a plus de ${pct(C.finishBelow)} de vie`;
    case 'powerRich': return tr('En combat : quand tu peux payer deux fois son coût');
    case 'taunt': return tr('En combat : quand l’ennemi n’attaque pas un tank en vie');
    case 'aoe': return tr`En combat : à partir de ${C.aoeAt} ennemis`;
    case 'strike': return tr('En combat : dès qu’il est prêt, sur un ou plusieurs ennemis');
    case 'chain': return tr`En combat : à partir de ${C.chainAt} ennemis`;
    case 'defensive': return tr`En combat : quand ta vie passe sous ${pct(C.defensiveBelow)}`;
    case 'drain': return tr`En combat : seul (ton démon mis à part), dès qu’il est prêt ; en groupe, quand ta vie passe sous ${pct(C.drainBelow)}, pour te soigner`;
    case 'shield': return tr`En combat : quand un allié passe sous ${pct(C.shieldBelow)} de vie, sans bouclier`;
    case 'lifeTap': return tr`En combat : quand ta mana passe sous ${pct(C.lifeTapBelow)} et ta vie reste au-dessus de ${pct(C.lifeTapHpAbove)}`;
    case 'evocation': return tr`En combat : quand ta mana passe sous ${pct(C.evocationBelow)}`;
    case 'interrupt': return tr('En combat : quand un ennemi incante');
    case 'shed': return tr`En combat : quand tu approches de la menace de sa cible (${pct(C.shedAt)}) ou qu’un ennemi te frappe, si un autre peut le prendre`;
    case 'energize': return tr`En combat : quand ta ressource passe sous ${pct(C.energizeBelow)}`;
    case 'rez': return tr('En combat, quand aucun monstre ne te cible : sur le tank tombé, sinon un soigneur, sinon le DPS qui a fait le plus de dégâts');
    case 'stone': return tr('Avant le combat, dès qu’elle est rechargée : sur le tank, sinon un soigneur, sinon un DPS ; son porteur se relève seul s’il tombe');
    case 'reset': return tr('En combat : quand un sort qu’il recharge est en temps de recharge');
    case 'charged': return tr('En combat : juste avant un sort qu’il renforce ; un soigneur le garde pour un allié en danger');
    case 'petTap': return tr`En combat : quand ta mana passe sous ${pct(C.lifeTapBelow)}, si ton démon a de la mana`;
    case 'manaFoe': return tr`En combat : sur un ennemi qui a de la mana ; un drain seulement quand la tienne passe sous ${pct(C.lifeTapBelow)}`;
    case 'ward': return tr('En combat : quand un ennemi inflige des dégâts de l’école de la protection, si elle n’est pas déjà en place');
    case 'magicBuff': return tr('Avant le combat, puis quand l’effet s’éteint : Dampen Magic si un ennemi inflige des dégâts magiques, Amplify Magic sinon et avec un soigneur dans le groupe');
    case 'protect': return tr`En combat : sur un allié qui n’est pas le tank, qu’un ennemi frappe, quand sa vie passe sous ${pct(C.defensiveBelow)} ; pas tant que Forbearance le tient`;
    case 'breakFree': return tr('En combat : même étourdi, quand une peur ou un assommement te tient ; elle t’en libère');
    case 'form': return null;
    default: return null;
  }
}

/* ---------- what an item's spells say (ui/tooltip.ts calls these) ---------- */

const NO_PREVIEW: SpellPreview = { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] };

/**
 * The « Utiliser : » lines of an item that casts a spell (`Item.cast`: a Healthstone, a Spellstone): the spell's sentences, the first one after the label,
 * « Utiliser : Rend 100 points de vie. », the others as they come.
 */
export function itemUseLines(spell: SpellDef, scope: ModScope = {}): string[] {
  const lines = describe(spell, NO_PREVIEW, scope);
  return lines.length ? [tr`Utiliser : ${lines[0]}`, ...lines.slice(1)] : [];
}

/**
 * The « Équipé : » lines of an item whose held stone procs on the main hand's blows (`Item.heldProc`: a Firestone): how often, then what the proc spell does.
 * The rate is a flat chance, procs per minute, or a percent per second of the weapon's speed (the core's weapon proc chance).
 */
export function itemHeldProcLines(held: { chance?: number; ppm?: number; perSec?: number }, proc: SpellDef | undefined, scope: ModScope = {}): string[] {
  const rate = held.ppm
    ? tr`déclenchent en moyenne ${num(held.ppm)} fois par minute`
    : held.perSec
      ? tr`ont ${num(held.perSec)} % de chances par seconde de vitesse de l’arme de déclencher`
      : held.chance
        ? tr`ont ${num(held.chance)} % de chances de déclencher`
        : '';
  if (!rate) return [];
  const lines = proc ? describe(proc, NO_PREVIEW, { ...scope, spell: undefined }) : [];
  // « Équipé : les coups de ton arme en main droite ont 1,8 % de chances par seconde de vitesse de l’arme de déclencher : inflige 25 à 35 points de dégâts de Feu. »
  return lines.length ? [tr`Équipé : les coups de ton arme en main droite ${rate} : ${lines[0].charAt(0).toLowerCase()}${lines[0].slice(1)}`, ...lines.slice(1)] : [];
}
