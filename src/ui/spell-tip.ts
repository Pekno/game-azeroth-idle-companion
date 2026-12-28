import { decimal, tr } from '../i18n/index.ts';
import type { ClassSpellLine, SpellDef } from '../content/types.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { conditionOf, EMERGENCY_CONDS, spellPreview, type Unit } from '../sim/combat/index.ts';
import { racialLinesOf } from '../sim/combat/racials.ts';
import { heroUnitOf } from '../sim/combat-party.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { knownSpell } from '../sim/known.ts';
import { mountName } from '../sim/mount.ts';
import { poisonEnchantOf } from '../sim/poisons.ts';
import { postureDef } from '../sim/posture.ts';
import { money } from '../sim/text.ts';
import { ELEMENT_FR, elementOf, totemSpellOf } from '../sim/totems.ts';
import { trainerName } from '../sim/trainer.ts';
import { usesOf, UTILITIES, utilityOf } from '../sim/uses.ts';
import { auraWho, aurasOf, type AuraWho } from './buffs.ts';
import { mountBonus } from './buffs-model.ts';
import { spellName } from './combat-log.ts';
import { $, esc } from './kit.ts';
import { castText, conditionText, describe, POWER_FR, seconds } from './spell-text.ts';
import { hideTip, placeTip } from './tooltip.ts';
import type { App } from './types.ts';
import { lifeSignal } from './life.ts';
import { racialText } from './spellbook-model.ts';

/*
 * A spell's tooltip, on the item tooltip's border (ui/tooltip.ts): the name in white and the rank in grey, the cost and the
 * range, the cast time and the recharge, what it does in gold at the hero's own stats (sim/combat/preview.ts), the crit chance,
 * when the engine plays it (« En combat : … », « Hors combat : … », « Sur la route : … »), its place on the bar, and the next
 * rank waiting at the trainer. Shown on the hover or the focus of any `[data-spell]` element (the bar's slots, the spellbook's
 * and the posture tab's rows); a part with `data-stip` carries a plain text tip of its own.
 */

const GOLD = '#ffd100';
const split = (a: string, b: string): string => `<div style="display:flex;justify-content:space-between"><span>${a}</span><span>${b}</span></div>`;

/** The cost line: « 30 mana », « 15 rage », « 10 vie »; '' for a free spell. */
function costLine(spell: SpellDef, cost: number): string {
  if (cost <= 0) return '';
  return spell.healthCost ? tr`${cost} vie` : `${cost} ${POWER_FR[spell.power]}`;
}

/** The tooltip of a line at the rank the hero plays it (`spell`), for their unit (built once per render by the caller). */
export function spellTipHTML(g: Game, unit: Unit, line: ClassSpellLine, spell: SpellDef, o: { learned: boolean; priority: number | null }): string {
  const p = g.player;
  const prev = spellPreview(unit, spell);
  const trainer = trainerName(p.cls);
  // The rank shown (an unlearned one: the level it is taught at and its price are its own, not the line's first rank's).
  const shown = line.ranks.find((r) => r.id === spell.id) ?? line.ranks[0];
  let h = split(`<span style="color:#fff;font-weight:700;font-size:14px">${esc(line.fr || line.line)}</span>`, line.ranks.length > 1 ? `<span style="color:#a8b0c8">${tr`Rang ${spell.rank}`}</span>` : '');
  if (!o.learned) h += `<div style="color:#ff7a6e">${tr`Niveau ${shown.level} requis`}</div>`;
  h += split(esc(costLine(spell, prev.cost)), spell.range > 0 ? tr`Portée : ${spell.range} m` : spell.dmgClass === 'melee' ? tr('Mêlée') : '');
  const cast = spell.channelMs ? castText(spell) : prev.castMs > 0 ? seconds(prev.castMs) : tr('Instantané');
  h += split(esc(cast), prev.cooldownMs > 0 ? tr`Recharge : ${seconds(prev.cooldownMs)}` : '');
  for (const t of describe(spell, prev, { item: (id) => g.content.items[id], useSpell: (id) => g.content.spells[id] })) h += `<div style="color:${GOLD}">${esc(t)}</div>`;
  // A totem: what its creature does (its aura on the group, Searing's Attack), at the hero's stats (a totem carries its owner's).
  const uses = usesOf(g.content, p.cls, line.line);
  const totem = uses.has('totem') ? totemSpellOf(g.content, spell) : null;
  if (totem) for (const t of describe(totem, spellPreview(unit, totem))) h += `<div style="color:${GOLD}">${esc(t)}</div>`;
  // A poison: what its proc does, at the hero's stats (the poison itself has no damage).
  const poison = uses.has('poison') ? poisonEnchantOf(g.content, spell) : null;
  if (poison) {
    h += `<div style="color:${GOLD}">${esc(tr`À chaque coup de l’arme (${poison.chance} % de chances) :`)}</div>`;
    for (const t of describe(poison.proc, spellPreview(unit, poison.proc))) h += `<div style="color:${GOLD}">${esc(t)}</div>`;
  }
  // (An absorb never crits.)
  if (prev.effects.some((x) => x.kind !== 'absorb') && prev.crit > 0) h += `<div>${tr`Critique : ${Math.round(prev.crit)} %`}</div>`;
  // When the game plays it.
  if (uses.has('rotation')) {
    const c = conditionText(conditionOf(spell), CONFIG.combat.damageShocks[`${p.cls}:${p.role}`]?.includes(spell.line) ?? false, CONFIG.combat.pullLines[`${p.cls}:${p.role}`]?.includes(spell.line) ?? false);
    if (c) h += `<div>${esc(c)}</div>`;
    const cond = conditionOf(spell);
    if (EMERGENCY_CONDS.includes(cond)) {
      const glowPct = Math.round(CONFIG.emergency.glowBelow * 100);
      const when = cond === 'manaGift' ? tr`brille quand un soigneur passe sous ${Math.round(CONFIG.emergency.manaGlowBelow * 100)} % de mana`
        : cond === 'protect' ? tr`brille quand un allié passe sous ${glowPct} % de vie` : tr`brille sous ${glowPct} % de vie`;
      h += `<div style="color:#a8b0c8">${esc(tr`Urgence : un clic la lance tout de suite (${when})`)}</div>`;
    }
  }
  const utility = utilityOf(spell);
  if (uses.has('utility') && utility) h += `<div>${esc(tr`Hors combat : ${UTILITIES[utility].text}`)}</div>`;
  if (uses.has('posture')) {
    const def = postureDef(g.content, p.cls);
    h += `<div>${esc(tr`${def?.label ?? tr('Posture')} : lancée une fois quand tu la choisis, gardée entre les combats`)}</div>`;
  }
  if (uses.has('poison')) h += `<div>${esc(tr`Poison : appliqué à une arme par une incantation de ${seconds(spell.castMs)}, gardé jusqu’au changement (onglet Poisons)`)}</div>`;
  const element = uses.has('totem') ? elementOf(g.content, p.cls, line.line) : null;
  if (element) h += `<div>${esc(tr`Totem de ${ELEMENT_FR[element]} : posé au début de chaque combat, son coût payé à chaque fois (onglet Totems)`)}</div>`;
  const road = CONFIG.mount.roadSpells[line.line];
  if (uses.has('road') && road) h += `<div>${esc(tr`Sur la route : automatique, déplacement ×${String(road).replace('.', decimal())}`)}</div>`;
  if (o.priority !== null) h += `<div style="color:#a8b0c8">${tr`Rotation : priorité ${o.priority}`}</div>`;
  else if (o.learned && uses.has('rotation')) h += `<div style="color:#a8b0c8">${tr`Glisse-le sur la barre pour l’ajouter à la rotation.`}</div>`;
  if (o.learned && uses.has('posture')) h += `<div style="color:#a8b0c8">${tr`Clique pour l’adopter (une incantation peut attendre la fin du combat).`}</div>`;
  const at = line.ranks.findIndex((r) => r.id === spell.id);
  const next = line.ranks[at + 1];
  if (!o.learned) h += `<div style="color:${GOLD}">${tr`Chez le ${esc(trainer)} : ${esc(money(shown.price))}`}</div>`;
  else if (next) h += `<div style="color:#a8b0c8">${tr`Rang ${next.rank} au niveau ${next.level} chez le ${esc(trainer)} (${esc(money(next.price))})`}</div>`;
  return h;
}

/** The tooltip of the line named on a `[data-spell]` element (its learned rank, else its first), or null when the class lacks it. */
function tipOf(g: Game, name: string, rankId?: string): string | null {
  const own = g.content.classSpells[g.player.cls]?.lines.find((l) => l.line === name);
  const racial = !own && racialLinesOf(g.content, g.player.race, g.player.cls).find((l) => l.line === name);
  const line = own ?? racial;
  if (!line) return null;
  if (racial) {
    // A racial active: known from the start, its French line under the English name.
    const i = barViewOf(g).cells.findIndex((c) => c.line.line === name);
    const text = racialText(g.content, g.player.race, name);
    const [head, ...rest] = spellTipHTML(g, heroUnitOf(g), racial, g.content.spells[racial.ranks[0].id], { learned: true, priority: i >= 0 ? i + 1 : null }).split('</div>');
    return `${head}</div>${text ? `<div style="color:#a8b0c8">${esc(text)}</div>` : ''}${rest.join('</div>')}`;
  }
  // A `data-rank` names one rank of the line (the level-up's new spells): that rank, learned or not, not the hero's highest.
  const asked = rankId ? line.ranks.find((r) => r.id === Number(rankId)) : undefined;
  if (asked) {
    const i = barViewOf(g).cells.findIndex((c) => c.line.line === name);
    return spellTipHTML(g, heroUnitOf(g), line, g.content.spells[asked.id], { learned: g.player.spells.includes(asked.id), priority: i >= 0 ? i + 1 : null });
  }
  const known = knownSpell(g, name);
  const spell = known ?? g.content.spells[line.ranks[0].id];
  const i = barViewOf(g).cells.findIndex((c) => c.line.line === name);
  return spellTipHTML(g, heroUnitOf(g), line, spell, { learned: !!known, priority: i >= 0 ? i + 1 : null });
}

/** The tooltip of an aura of the buff frame: its name, rank, what it does, the time left and, for a debuff, who cast it. */
function auraTip(g: Game, who: AuraWho, id: number): string | null {
  const a = aurasOf(g, who).find((x) => x.spell.id === id);
  if (!a) return null;
  const s = a.spell;
  const lines = [...Object.values(g.content.classSpells).flatMap((c) => c.lines), ...Object.values(g.content.petSpells).flatMap((p) => p.lines),
    ...(g.content.hunterPets ? [...g.content.hunterPets.general, ...Object.values(g.content.hunterPets.families).flatMap((f) => f.lines)] : [])];
  const ranked = s.rank > 0 && (lines.find((l) => l.line === s.line)?.ranks.length ?? 0) > 1;
  let h = split(`<span style="color:#fff;font-weight:700;font-size:14px">${esc(spellName(g.content, s))}</span>`, ranked ? `<span style="color:#a8b0c8">${tr`Rang ${s.rank}`}</span>` : '');
  for (const t of describe(s, spellPreview(heroUnitOf(g), s))) h += `<div style="color:${GOLD}">${esc(t)}</div>`;
  h += `<div>${a.left === null ? tr('Permanent') : tr`Reste ${seconds(a.left)}`}</div>`;
  if (a.debuff) h += `<div style="color:#a8b0c8">${tr`Lancé par ${esc(a.by)}`}</div>`;
  return h;
}

/** The mount buff's tooltip: its name, its speed on the road, and that the fights keep their pace (the hero rides only between fights). */
function mountTip(g: Game): string | null {
  const t = g.player.mount;
  if (!t) return null;
  return (
    `<div style="color:#fff;font-weight:700;font-size:14px">${esc(mountName(g, t === 2 ? 2 : 1))}</div>` +
    `<div style="color:#2fe04a">${tr`${mountBonus(CONFIG.mount.speed[t - 1] ?? 1)} de vitesse sur la route : entre deux étapes et au retour de l’auberge.`}</div>` +
    `<div style="color:var(--muted)">${tr`Les combats gardent leur rythme.`}</div>`
  );
}

/**
 * The hover and focus tooltips of every `[data-spell]` element of the screen, and the text tips of `[data-stip]` ones
 * (delegated: the bar and the book draw their parts again, the listeners stay). Called once at boot.
 */
export function initSpellTips(app: App): void {
  const root = $('screen');
  const signal = lifeSignal();
  let shown: Element | null = null;
  const show = (el: Element): void => {
    if (el === shown) return;
    const html = el instanceof HTMLElement ? (el.dataset.spell ? tipOf(app.game, el.dataset.spell, el.dataset.rank) : el.dataset.aura ? auraTip(app.game, auraWho(el.dataset.who), Number(el.dataset.aura)) : el.dataset.mount ? mountTip(app.game) : el.dataset.stip ? `<div>${esc(el.dataset.stip)}</div>` : null) : null;
    if (!html) return;
    shown = el;
    placeTip(html, el);
  };
  const hide = (): void => {
    if (!shown) return;
    shown = null;
    hideTip();
  };
  const of = (t: EventTarget | null): Element | null => (t instanceof Element ? t.closest('[data-spell],[data-stip],[data-aura],[data-mount]') : null);
  root.addEventListener('pointerover', (e) => {
    const el = of(e.target);
    if (el) show(el);
    else hide();
  }, { signal });
  root.addEventListener('pointerout', (e) => {
    const el = of(e.target);
    if (el && !el.contains(e.relatedTarget as Node | null)) hide();
  }, { signal });
  root.addEventListener('focusin', (e) => {
    const el = of(e.target);
    if (el) show(el);
  }, { signal });
  root.addEventListener('focusout', hide, { signal });
  // A row redrawn under the pointer (the book follows the sim) leaves its tip stale: it goes with the pointer's next move.
  root.addEventListener('click', hide, { signal });
}
