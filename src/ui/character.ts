import { decimal, percent, tr } from '../i18n/index.ts';
import { art, crest, im, itemIcon, itemIconSide, slotIcon, spellIcon, type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import type { Rect } from '../assets/types.ts';
import { classColor } from '../content/index.ts';
import { STAT_KEYS, type ZoneDef } from '../content/types.ts';
import { actorSprite, heroSpec, outfitOf } from '../render/actor.ts';
import { FORM_POWER, POWER_MAX } from '../render/power.ts';
import type { Game } from '../sim/game.ts';
import { classAndRace, factionOf } from '../sim/hero.ts';
import { recommendedGs, underRecommended } from '../sim/levels.ts';
import { heroSheet, intellectMana, powerOf, STAT_NAME, staminaLife } from '../sim/scale.ts';
import { thousands } from '../sim/text.ts';
import { heroUnitOf } from '../sim/combat-party.ts';
import { heroShown } from '../sim/mate-gear.ts';
import { classTabs, spentIn } from '../sim/talents.ts';
import { specName } from '../sim/trainer.ts';
import type { SlotKey } from '../sim/types.ts';
import { DOLL_SLOTS } from '../sim/types.ts';
import { heroRank, titled } from '../sim/honor.ts';
import { heroSide } from '../sim/loot-conditions.ts';
import { frameClose, frameTitle, ringImg } from './frame.ts';
import { CONFIG } from '../sim/config.ts';
import { repRank } from '../sim/rep.ts';
import { masteryMind } from '../sim/mastery.ts';
import { artImg, at, cap, cbx, esc, FACTION_COLOR, factionCrest, FRAME_K, frameImg, gsColor, MASTERY_PVP_TIP, MASTERY_TIP, mindLine, modelSprite, POWER_HOW, POWER_NAME, QC, rankPerks, repBar, RL, SLOT_LABEL, standingText, tier, wearCls } from './kit.ts';
import { mountName } from '../sim/mount.ts';
import { exaltedWith, factionById, factionPoints, knownFactions, ofName, reputationRank, tabardName } from '../sim/reputation.ts';
import { collectionOf, collectionZones, type Collection } from '../sim/rares.ts';
import type { App } from './types.ts';
import { gameSet, gameWish, setOf } from '../sim/sets.ts';
import type { Item } from '../sim/types.ts';
import { racialRows } from './racial-rows.ts';
import { setBlock } from './wishlist.ts';
import { honorPanel, panelRect } from './honor.ts';

/*
 * The character window (C), on the client's paper doll frame: the hero's face in the ring, the name in the title bar
 * and the level line under it, 9 slots down the left side and 8 down the right (the shirt and the tabard wells included), the weapons' 3 below, the hero's sprite in the model's place and the numbers under it; beside the frame, in
 * the dialog's border, the combat numbers, the Dungeon Set (from 60) and the consumables. The buttons are the three tabs the frame's picture draws
 * at its bottom: « Personnage » (the paper doll), « Honneur » (ui/honor.ts) and « Réputation » (the factions, the mount and the rares' collection).
 */

const SOLO_LINE: Record<string, string> = { heal: tr('tu te soignes entre deux coups'), tank: tr('tu encaisses mieux les coups'), dps: tr('tu abats les monstres plus vite') };

/** The hero's side's crest and name (the tabard worn has its own well on the paper doll). */
export function crestOf(g: Game): string {
  const f = factionOf(g.content, g.hero.race);
  return f ? `<span class="crests"><span class="crest" title="${esc(f.name)}"><img src="${crest(f.id)}" alt=""><span>${esc(f.name)}</span></span></span>` : '';
}

/** « Exalté auprès de la Garde de l’Aube »: a title line per faction the hero is Exalté with. */
const titleLines = (g: Game): string =>
  exaltedWith(g).map((f) => `<div class="xtitle" style="color:${FACTION_COLOR.exalte}">${esc(tr`${reputationRank(factionPoints(g, f.id)).name} auprès ${ofName(f.name)}`)}</div>`).join('');

/**
 * The hero's reputations with the zones' factions (« Réputations »): each faction met, its rank, its points toward the
 * next and the bar; its tabard to wear or put away when bought; and the mount (« Monture : … »); `tail` under it.
 */
function factionsBlock(g: Game, tail = ''): string {
  const p = g.player;
  const rows = knownFactions(g)
    .map((f) => {
      const pts = factionPoints(g, f.id);
      const worn = p.tabard === f.id;
      const tab = !p.tabards.includes(f.id) ? '' : worn ? `<button class="btn" data-act="wearTabard" data-faction="" title="${esc(tr`Ranger le ${tabardName(f)}`)}">${tr`Ranger`}</button>` : `<button class="btn" data-act="wearTabard" data-faction="${esc(f.id)}" title="${esc(tr`Porter le ${tabardName(f)}`)}">${tr`Porter`}</button>`;
      return (
        `<div class="crep"><span class="cri">${factionCrest(f.id, 18)}</span><span class="crm"><span class="crn">${esc(cap(f.name))}${worn ? ' <i>' + tr('(tabard porté)') + '</i>' : ''}</span>` +
        `<span class="crs" style="color:${FACTION_COLOR[reputationRank(pts).id]}">${esc(standingText(pts))}</span>${repBar(pts)}</span>${tab}</div>`
      );
    })
    .join('');
  const M = CONFIG.mount;
  const mount = p.mount
    ? `${tr`Monture :`} <b>${esc(mountName(g, p.mount))}</b> ${tr`(+${Math.round((M.speed[p.mount - 1] - 1) * 100)} % sur la route)`}`
    : tr`Monture : aucune (aux écuries de la ville, dès le niveau ${M.level[0]})`;
  return (
    `<div class="creps"><div class="csh" title="${esc(tr('Les quêtes et les monstres d’une zone font ta réputation auprès de sa faction ; son émissaire, en ville, vend selon ton rang.'))}">${tr`Réputations`}</div>` +
    (rows || `<div class="csf">${tr`Aucune faction encore : les quêtes et les monstres de ta zone font ta réputation auprès de la sienne.`}</div>`) +
    `<div class="cmount">${im('mount', 11)} ${mount}</div>${tail}</div>`
  );
}

/** The zones where the hero killed a rare, with their collection: the hero's zone first, then the closest to complete, the complete ones last. */
function collectionRows(g: Game): Array<{ z: ZoneDef; c: Collection }> {
  const here = g.player.zone;
  return collectionZones(g)
    .map((z) => ({ z, c: collectionOf(g, z) }))
    .sort((a, b) => (b.z.id === here ? 1 : 0) - (a.z.id === here ? 1 : 0) || Number(a.c.done) - Number(b.c.done) || a.c.total - a.c.got - (b.c.total - b.c.got));
}

/**
 * The rares' collection is one line at the reputations' foot (« Collection : <zone> 2/6 · zones complètes 2/38 »), each zone's
 * count in its tooltip.
 */
function collectionLine(g: Game): string {
  const rows = collectionRows(g);
  const all = g.content.zones.filter((z) => collectionOf(g, z).total > 0).length;
  if (!all) return '';
  const done = rows.filter((x) => x.c.done).length;
  const first = rows[0];
  const head = first ? `<b class="${first.c.done ? 'done' : ''}">${esc(first.z.name)} ${first.c.got}/${first.c.total}</b> · ` : '';
  const tip = rows.length ? rows.map(({ z, c }) => tr`${z.name} : ${c.got}/${c.total}${c.done ? tr(' (complète)') : ''}`).join('\n') : tr('Aucun rare abattu encore : les étapes lointaines d’une sortie en cachent un de temps en temps.');
  return `<div class="ccol1" title="${esc(tr`Chaque zone a ses rares : abats-les tous pour compléter sa collection.\n${tip}`)}">${tr`Collection : ${head}zones complètes ${done}/${all}`}</div>`;
}

const SCORE_HINT = tr('Plus ton score est haut, plus les combats sont courts et moins tu prends de dégâts, en zone comme en donjon.');

const comma = (n: number) => n.toFixed(2).replace('.', decimal());

/**
 * The gear score against what the hero's level asks for (what a hero wears by then), gold once reached; red far under it
 * only where gear weighs, past level 20 (levels.ts underRecommended).
 */
function masteryCell(label: string, value: number, tip: string, mind: string): string {
  return `<div class="cs" data-ctip="${esc(tr`${tip} Toi : ${mind}.`)}"><span>${label}</span><b>${Math.round(value)}</b></div>`;
}

function scoreRow(g: Game): string {
  const gs = g.gearScore();
  const L = g.player.level;
  const rec = recommendedGs(L);
  const mind = mindLine(masteryMind(g.player.mastery, g.player.pvpMastery));
  const tip = tr`Score d’équipement. Conseillé à ton niveau : ${rec} (ce qu’un héros porte d’ordinaire à ce niveau). ${SCORE_HINT}`;
  return `<div class="cs" data-ctip="${esc(tip)}"><span>${tr`Score`}</span><b style="color:${gsColor(gs, rec, underRecommended(gs, L))}">${gs}</b></div>${masteryCell(tr('Maîtrise JcE'), g.player.mastery, MASTERY_TIP, mind)}${masteryCell(tr('Maîtrise JcJ'), g.player.pvpMastery, MASTERY_PVP_TIP, mind)}`;
}

/**
 * The genre's stats panel: the five stats (white, green when the gear raises them; the split in the
 * tooltip) beside life, mana, armor and the main hand's damage, then reputation, gear score and roles.
 */
function statsBlock(g: Game): string {
  const p = g.player;
  const s = heroSheet(g.content, p);
  // What the talents add to the sheet (Toughness' armor, Heart of the Wild's Intellect, a tree's life): the hero's unit out of any form.
  const u = heroShown(g.content, p).stats;
  const bare = heroShown(g.content, p, false).stats;
  const more = (now: number, without: number, tip: string): string => (Math.round(now) !== Math.round(without) ? tr`${tip}${tip.endsWith('.') || !tip ? '' : '.'} Dont ${thousands(Math.round(now) - Math.round(without))} de tes talents`.trim() : tip);
  const t = tier(p.rep);
  const row = (name: string, v: string, tip = '', cls = '') => `<div class="cs"${tip ? ` data-ctip="${esc(tip)}"` : ''}><span>${name}</span><b${cls ? ` class="${cls}"` : ''}>${v}</b></div>`;
  const stats = STAT_KEYS.map((k) => {
    const gear = s.gear[k];
    return row(STAT_NAME[k], thousands(Math.round(u[k])), more(u[k], bare[k], gear ? tr`${s.stats[k] - gear} + ${gear} de ton équipement` : tr`${STAT_NAME[k]} de base`), gear > 0 || Math.round(u[k]) > Math.round(bare[k]) ? 'up' : '');
  });
  const d = s.dmg;
  const right = [
    row(tr('Vie'), thousands(u.hpMax), more(u.hpMax, bare.hpMax, tr`Dont ${thousands(staminaLife(s.stats.sta))} de ton Endurance`)),
    powerRow(g, row),
    row(tr('Armure'), thousands(Math.round(u.armor)), more(u.armor, bare.armor, tr('Ton équipement, plus 2 par point d’Agilité'))),
    row(tr('Dégâts'), d ? `${d.min} - ${d.max}` : '—', d ? tr`Main droite : vitesse ${comma(d.speed)}, ${comma((d.min + d.max) / 2 / d.speed)} dégâts par seconde` : tr('Aucune arme')),
    scoreRow(g),
  ];
  const rep = row(tr('Réputation'), `<span style="color:${t[2]}">${t[1]}</span>`, tr`${Math.round(p.rep)} sur 100. ${rankPerks(repRank(p.rep)).join('. ')}. Elle revient doucement vers ${CONFIG.rep.restAt} avec le temps.`);
  return `<div class="cstat2"><div>${stats.join('')}${rep}</div><div>${right.join('')}</div></div>`;
}

/**
 * The role line at the foot of the model's area: the role with the spec the trees give, and the points in each tree (« DPS (Givre) · Talents 31 / 20 / 0 »);
 * the solo line and the window (N) in its tooltip. No « Talents » before a world with trees.
 */
function roleLine(g: Game): string {
  const role = g.hero.role;
  const tabs = classTabs(g.content, g.player.cls);
  const split = tabs.map((t) => spentIn(g.content, g.player.talents, t.id));
  const tip = [tr`En solo, ${SOLO_LINE[role]}. Change de rôle chez l’entraîneur de ta classe, en ville, sans rien payer.`];
  if (tabs.length) tip.push(tr`${tabs.map((t, i) => `${t.name} ${split[i]}`).join(', ')}. Les arbres de talents s’ouvrent avec la touche N.`);
  // The inspect window's form (« Tank · Protection 5 / 0 / 11 », ui/inspect-build.ts buildLine): short enough for the longest spec names.
  const text = `${RL[role].n} · ${specName(g, role)}${tabs.length ? ` ${split.join(' / ')}` : ''}`;
  return `<div class="csrole" data-ctip="${esc(tip.join('\n'))}">${im(RL[role].ic, 11)} ${esc(text)}</div>`;
}

/**
 * The fight's numbers of the hero, as the engine has them (the hero's unit, built once per render): attack power, crit,
 * hit, spell power (healing power for a healer) and defense, each with what it does in its tooltip. They sit in the
 * side panel: the sheet's own stats have no room left for five more rows.
 */
function combatBlock(g: Game): string {
  // (The stats, not the base: a talent's passives are in them, Cruelty's crit as the fight rolls it.)
  const st = heroUnitOf(g).stats;
  const pc = (v: number) => `${comma(Math.round(v * 100) / 100)}${percent()}`;
  const row = (name: string, v: string, tip: string) => `<div class="cs" title="${esc(tip)}"><span>${name}</span><b>${v}</b></div>`;
  const heals = g.hero.role === 'heal';
  const rows = [
    row(tr('Puissance d’attaque'), thousands(Math.round(st.ap)), tr`Puissance d’attaque ${Math.round(st.ap)} : +${comma(st.ap / 14)} dégâts par seconde en mêlée. À distance : ${Math.round(st.rap)}.`),
    row(tr('Critique'), pc(st.crit), tr`Chance de coup critique en mêlée : ${pc(st.crit)}. Aux sorts : ${pc(st.spellCrit)}.`),
    row(tr('Toucher'), pc(st.hit), tr`Chance de toucher de ton équipement : ${pc(st.hit)} en mêlée, ${pc(st.spellHit)} aux sorts. Contre un monstre de ton niveau, 9 % des coups manquent sans elle.`),
    heals
      ? row(tr('Soins'), thousands(Math.round(st.healing)), tr`Tes soins rendent ${Math.round(st.healing)} points de vie de plus (en proportion de la durée du sort).`)
      : row(tr('Puissance des sorts'), thousands(Math.round(st.sp)), tr`Tes sorts font ${Math.round(st.sp)} points de dégâts de plus (en proportion de la durée du sort).`),
    row(tr('Défense'), String(Math.round(st.defense)), tr`Compétence de défense ${Math.round(st.defense)} : chaque point en plus réduit de 0,04 % les chances d’être touché et d’être touché durement.`),
  ];
  return `<div class="ccomb"><div class="csh" title="${esc(tr('Ce que le combat compte de toi : le moteur de combat lit ces nombres.'))}">${tr`Combat`}</div>${rows.join('')}</div>`;
}

/**
 * The power line: mana in points (a druid's tooltip says what their forms fight with), or the class's rage or energy
 * at its most, with how it comes and goes.
 */
function powerRow(g: Game, row: (name: string, v: string, tip?: string) => string): string {
  const p = g.player;
  const kind = powerOf(g.content, p.cls);
  const s = heroSheet(g.content, p);
  if (kind !== 'mana' || s.mana === null) return kind === 'mana' ? row(tr('Mana'), '—') : row(POWER_NAME[kind], String(POWER_MAX), POWER_HOW[kind]);
  const forms = Object.entries(outfitOf(p.cls).forms ?? {}).map(([, shape]) => FORM_POWER[shape]);
  const tip = [tr`Dont ${thousands(intellectMana(s.stats.int))} de ton Intelligence.`];
  if (forms.includes('rage')) tip.push(tr('En forme d’ours, tu te bats à la rage.'));
  if (forms.includes('energy')) tip.push(tr('En forme de félin, à l’énergie.'));
  const mana = heroShown(g.content, p).manaMax;
  const without = heroShown(g.content, p, false).manaMax;
  if (mana !== without) tip.push(tr`Dont ${thousands(mana - without)} de tes talents.`);
  return row(tr('Mana'), thousands(mana), tip.join(' '));
}

/** The auto-equip option; `short`, its label fits the paper doll’s model (the sentence in its tooltip). */
const autoEquip = (g: Game, short = false) =>
  `<div class="dr" data-act="autoEq"${short ? tr(' title="Équiper automatiquement les améliorations"') : ''}>${cbx(g.player.autoEquip)}<span>${short ? tr('Équiper les améliorations') : tr('Équiper automatiquement les améliorations')}</span></div>`;

/**
 * « Consommables » beside the sheet (sim/buffs.ts): « Boire les élixirs en donjon », the elixirs, flasks and food carried used as a dungeon or a raid starts
 * and kept from the nightly sale, and what is on the hero now.
 */
function buffsBlock(g: Game): string {
  const p = g.player;
  const on = p.buffs
    .map((b) => g.content.spells[b.spell])
    .filter((s) => !!s)
    .map((s) => esc(s.name))
    .join(', ');
  const tip = tr('Au début d’un donjon ou d’un raid, tu bois les élixirs, les flacons et les fruits bénis que tu portes et qui conviennent à ta classe et à ton rôle (les résistances, au raid seulement), s’ils ne sont pas déjà actifs. Ils restent dans ton sac au lieu d’être vendus la nuit.');
  return (
    `<div class="ccons"><div class="csh" title="${esc(tr('Les élixirs, les flacons et les fruits bénis : un effet de durée, sur toi seul, dans tous les combats.'))}">${tr`Consommables`}</div>` +
    `<div class="dr" data-act="autoBuffs" title="${esc(tip)}">${cbx(p.autoBuffs)}<span>${tr`Boire les élixirs en donjon`}</span></div>` +
    `<div class="csf">${on ? tr`Actifs : ${on}.` : tr('Aucun effet actif.')}</div></div>`
  );
}

/** A worn piece of the hero's Dungeon Set: a small mark on its slot (its tooltip says « Tenue de donjon (3/8) »). */
const setCls = (g: Game, it: Item): string => {
  const s = setOf(g.content, it);
  if (s && s.id === gameSet(g)?.id && gameWish(g).kept.some((x) => x.item === it.id)) return ' set';
  return it.id && gameWish(g).extras.some((x) => x.item === it.id) ? ' set wx' : '';
};

/* ---------- the frame's own bottom tabs ---------- */

/** The three tabs charFrame's picture draws at its bottom, in frame units: the first is drawn a unit higher, open onto the body. */
const PAINTED_TABS: readonly Rect[] = [[6, 434 / 3, 36, 9], [43, 437 / 3, 36, 8], [239 / 3, 437 / 3, 36, 8]];

/** A button over each painted tab, from the left; `attr` names the data attribute its click is read by (the inspect window's « Profil » is the third, shown for someone with a profile). */
export function paintedTabs(attr: 'ctab' | 'itab', tabs: ReadonlyArray<readonly [id: string, label: string]>, on: string): string {
  const [first, , last] = PAINTED_TABS;
  const box: Rect = [first![0], first![1], last![0] + last![2] - first![0], first![3]];
  const buttons = tabs.map(([id, label], i) => {
    const [x, y, w, h] = PAINTED_TABS[i]!;
    return `<button class="ptab${id === on ? ' on' : ''}" data-${attr}="${id}" role="tab" aria-selected="${id === on}" style="${at([x - box[0], y - box[1], w, h])}">${label}</button>`;
  });
  return `<div class="ptabs" role="tablist" style="${at(box)}">${buttons.join('')}</div>`;
}

const charTabs = (app: App): string => paintedTabs('ctab', [['doll', tr('Personnage')], ['honor', tr('Honneur')], ['reputation', tr('Réputation')]], app.ui.charTab);

/** « Réputation »: the factions' block over the paper doll's area, as the honor panel; its rows scroll when they run past it. */
const reputationPanel = (g: Game, f: Art): string => `<div class="crepp qscroll" style="${at(panelRect(f))}">${factionsBlock(g, collectionLine(g))}</div>`;

/* ---------- the game's paper doll ---------- */

/**
 * A slot on its well: the item at a whole multiple of its pixels (a green or better outlined in its color), else the game's
 * empty slot. `eq`: what is worn (the hero's, or the inspected person's); `mark`: the Dungeon Set's mark on a piece (the hero's only).
 */
export function dollSlot(g: Game, k: SlotKey, r: Rect, glow: string, eq: Partial<Record<SlotKey, Item>> = g.player.equipment, mark: (it: Item) => string = (it) => setCls(g, it)): string {
  const it = eq[k];
  if (!it) return `<span class="dslot empty" data-slot="${k}" style="${at(r)}" title="${tr`${SLOT_LABEL[k]} : vide`}"><img class="dsil" src="${slotIcon(k)}" alt="">${glow}</span>`;
  const n = itemIconSide(it);
  const side = n * Math.max(1, Math.floor((r[2] * FRAME_K) / n));
  const q = it.quality !== 'white' && it.quality !== 'gray' ? `;--q:${QC[it.quality]}` : '';
  return `<span class="dslot${q ? ' q' : ''}${wearCls(it)}${mark(it)}" data-slot="${k}" style="${at(r)}${q}"><img class="dic" src="${itemIcon(it)}" alt="${esc(it.name)}" data-tip="1" style="width:${side}px;height:${side}px">${glow}</span>`;
}

/**
 * The tabard's well when no tabard item is worn but a reputation tabard is (`p.tabard`, sim/reputation.ts wearTabard): its faction's crest,
 * named in the tooltip; not an item, so nothing to drag out (« Ranger » beside the reputations puts it away).
 */
function repTabardSlot(g: Game, factionId: string, r: Rect, glow: string): string {
  const f = factionById(g, factionId);
  const side = Math.max(1, Math.floor(r[2] * FRAME_K) - 4);
  const name = f ? tabardName(f) : tr('Tabard');
  return `<span class="dslot reptab" data-slot="tabard" style="${at(r)}" title="${esc(tr`${name} (porté ; « Ranger » dans les réputations)`)}">${factionCrest(factionId, side)}${glow}</span>`;
}

/** The racials' row (a 16 px icon over a one-line label), the role line, the checkbox and the gaps between them under the hero, in screen pixels. */
const MODEL_TEXT = 81;

/** The race's racials, one cell each (the icon over its short label, the full text in the tooltip); nothing while the world has none. */
function racialsBlock(g: Game): string {
  const rows = racialRows(g.content, g.hero.race.id);
  if (!rows.length) return '';
  return `<div class="cracials">${rows.map((r) => `<span class="cracial1" data-ctip="${esc(tr`${r.name} : ${r.text}`)}"><img class="px" src="${spellIcon(r)}" width="16" height="16" alt=""><span>${esc(r.short)}</span></span>`).join('')}</div>`;
}

export function charFramed(app: App, f: Art): string {
  const g = app.game;
  const p = g.player;
  const A = f.areas;
  const col = classColor(g.content, p.cls);
  const glow = artImg(art('slotHighlight'), 'bhl');
  const head =
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, esc(titled(heroSide(g), heroRank(p), p.name))) +
    frameClose('wChar', A.close) +
    `<div class="clevel" style="${at(A.level)}"><span>${tr`${classAndRace(`<span style="color:${col}">${esc(g.hero.clsName)}</span>`, esc(g.hero.raceName))} de niveau ${p.level}`}</span></div>`;
  // The combat numbers, the Dungeon Set (from 60, `showsSet`) and the consumables beside the sheet, in the dialog's border: the frame has no room for them.
  const side = `<div class="csidep" style="left:${f.width * FRAME_K + 8}px">${combatBlock(g)}${setBlock(g)}${buffsBlock(g)}</div>`;
  // « Honneur » and « Réputation »: their panel in place of the slots, the model and the stats; the rest of the window stays as it is.
  if (app.ui.charTab !== 'doll') return head + (app.ui.charTab === 'honor' ? honorPanel(app, f) : reputationPanel(g, f)) + side + charTabs(app);
  const slots = DOLL_SLOTS.map((k) => (k === 'tabard' && !p.equipment.tabard && p.tabard ? repTabardSlot(g, p.tabard, A[k], glow) : dollSlot(g, k, A[k], glow))).join('');
  // The hero as the scenes draw them, zoomed, where the game shows its model, over the racial's lines and the checkbox.
  const hero = actorSprite(heroSpec(g.content, p), 'idle', 0, { front: true }).c;
  const sprite = modelSprite(hero, A.model, MODEL_TEXT);
  return (
    head +
    slots +
    `<div class="cmodel" style="${at(A.model)}">${crestOf(g)}${titleLines(g)}${sprite}${racialsBlock(g)}${roleLine(g)}${autoEquip(g, true)}</div>` +
    `<div class="cstats" style="${at(A.stats)}">${statsBlock(g)}</div>` +
    side +
    charTabs(app)
  );
}
