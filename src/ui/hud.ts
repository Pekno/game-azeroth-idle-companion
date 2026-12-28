import { decimal, percent, pl, tr } from '../i18n/index.ts';
import { art, artTinted, im, uiIcon, uiIconSide, uiTwinCanvas, type Art } from '../assets/index.ts';
import { ARROW_TEXTURE_PX, MINIMAP_RATIO, minimapArrowState } from '../render/minimap.ts';
import { foeNameAt, foeSpecAt } from '../render/run-foes.ts';
import { shownEnemy } from '../render/zone-scene.ts';
import { frameForm, mateSpec } from '../render/actor.ts';
import { walking } from '../render/walk.ts';
import { walkLine } from '../render/zone-marks.ts';
import { foeKey, foePortrait, heroFace, npcPortrait, type FoeSpec } from '../render/monsters.ts';
import { zoneFoeSpec } from '../render/foe-looks.ts';
import { mobAt } from '../sim/zone/pack.ts';
import { POWER_MAX } from '../render/power.ts';
import { classColor, zoneById } from '../content/index.ts';
import type { MobRank, PowerKind } from '../content/types.ts';
import { frameMates, isSpirit } from '../sim/auras.ts';
import { CONFIG } from '../sim/config.ts';
import { classAndRace, className, raceById, raceName } from '../sim/hero.ts';
import { deSide, isSkull } from '../sim/pvp.ts';
import { conOf } from '../sim/levels.ts';
import { supplyKinds } from '../sim/road.ts';
import { creatureOf, petOf, petsOf } from '../sim/pet.ts';
import { newFamilyHere } from '../sim/hunter-pet.ts';
import { othersOf } from '../sim/raid.ts';
import { nodeLevel } from '../sim/run.ts';
import { repairBill } from '../sim/forge.ts';
import { factionOfZone, factionPoints, reputationRank } from '../sim/reputation.ts';
import { heroShown, lifeOf } from '../sim/mate-gear.ts';
import { fightForm } from '../sim/trainer.ts';
import { averageDur, broken, heroSheet, wornOut } from '../sim/scale.ts';
import { claimPhrase, mateMastery } from '../sim/mastery.ts';
import { clockStr, isNight, money, thousands } from '../sim/text.ts';
import type { Game } from '../sim/game.ts';
import { SLOTS, type Mate } from '../sim/types.ts';
import { heroGhost, hearthLeftMs, landed, legLeft, questsLeft, questsOpen, questsWaitFor, questsWaitRep, stepSeen, zoneProgress } from '../sim/zone.ts';
import { questsWaiting } from '../sim/quest-group.ts';
import { bgTrackerLines } from './bg-model.ts';
import { matchView } from '../sim/bg/engine.ts';
import { bgHero, bgHeroLife } from '../sim/bg/view.ts';
import { $, at, bagMoney, cap, classMedal, coins, CON_COLOR, conLevel, esc, FACTION_COLOR, FRAME_K, frameImg, imWhole, link, masteryShown, nameBar, POWER_COLOR, pvpIcon, POWER_HOW, POWER_NAME, rankTip, repBar, RL, standingText, TONE } from './kit.ts';
import { frameArt } from './frame.ts';
import { fareText, glue, nextTrip, stageTime, tripView, wayText } from './route-text.ts';
import { questsHTML, TRACKED_MAX } from './quest-tracker.ts';
import { enemySideOf, enemyWho } from './pvp.ts';
import { placeTargetBuffs, renderPartyAuras } from './buffs.ts';
import { heroFoeIndex, placeCombo } from './combo.ts';
import { playerHpText } from './frame-text.ts';
import { bgRaidBars, bgRaidFramesHTML, raidFrameBars, raidFramesHTML, raidSeat } from './raid-frames.ts';
import { runTracker } from './run-tracker.ts';
import { interruptView } from '../sim/hand.ts';
import { fightNow } from '../sim/potion.ts';
import { spellName } from './combat-log.ts';
import { heroMate, microDots, renderBar, renderXp } from './menubar.ts';
import { traitTags } from './overlays.ts';
import { showWin } from './windows.ts';
import { hourText } from '../sim/calendar.ts';
import { hideTip, placeTip } from './tooltip.ts';
import { distanceText, supplyImg } from './town.ts';
import type { App } from './types.ts';
import { trackerFull } from './unlocks.ts';
import { onLifeEnd } from './life.ts';

/* ---------- player frame ---------- */

/**
 * The hero's frame, the client's player frame: the portrait in its ring, name and level in its top bar, life and their
 * power (mana, rage or energy) in the two bars below; the party under it.
 */
export function initUnitFrame(): void {
  const f = frameArt('playerFrame');
  const A = f.areas;
  const unit = $('unit');
  unit.style.cssText = `width:${f.width * FRAME_K}px;height:${f.height * FRAME_K}px`;
  unit.innerHTML =
    nameBar('self', A.name) +
    `<img class="por" id="upor" alt="" style="${at(A.portrait)}">` +
    `<div class="urow" style="${at(A.name)}"><span id="uname"></span><span class="lvb" id="ulvl"></span></div>` +
    `<div class="hpb" style="${at(A.hp)}"><i id="uhp"></i><span id="uhpt"></span></div>` +
    `<div class="mpb" style="${at(A.mana)}"><i id="ump"></i><span id="umpt"></span></div>` +
    frameImg(f);
  PARTY_TOP = 8 + f.height * FRAME_K + 4;
  // Classic's PetFrame: right under the hero's frame, its ring starting under the hero's bars (to the right of the portrait).
  const pf = frameArt('petFrame');
  $('petf').style.top = `${8 + f.height * FRAME_K - PET_TUCK}px`;
  $('petf').style.left = `${8 + A.name[0] * FRAME_K - pf.areas.portrait[0] * FRAME_K}px`;
  layoutParty(false);
}

/** How far a pet frame tucks up into the transparent edge of the frame above it, so the two touch (screen px). */
const PET_TUCK = 24;

/** The target frame's left edge, screen px: left-anchored, beside the hero frame. */
const TARGET_X = 261;

/** Where the party's column starts when no pet frame is under the hero's (screen px). */
let PARTY_TOP = 0;

/** The party's column starts under the hero's frame, and under the pet's when it shows. */
function layoutParty(pet: boolean): void {
  $('party').style.top = `${PARTY_TOP + (pet ? frameArt('petFrame').height * FRAME_K - PET_TUCK : 0)}px`;
}

/** The hero frame's tooltip: the name, the level, how rage or energy comes and goes, and the reputation's rank with what it brings (kit.ts rankTip). */
export function initUnitTip(app: App): void {
  const el = $('unit');
  el.addEventListener('pointerenter', () => {
    const g = app.game;
    const p = g.player;
    const kind = app.view.power.of(g, heroMate(g)).kind;
    const power = kind === 'mana' ? '' : `<div style="color:${POWER_COLOR[kind]}">${POWER_NAME[kind]}</div><div>${POWER_HOW[kind]}</div>`;
    placeTip(`<div style="color:#fff;font-weight:700;font-size:14px">${esc(p.name)}</div><div>${tr`${esc(g.hero.clsName)} de niveau ${p.level}`}</div>${power}${rankTip(p.rep)}`, el);
  });
  el.addEventListener('pointerleave', hideTip);
}

export function renderHUD(app: App): void {
  const p = app.game.player;
  $('ulvl').textContent = String(p.level);
  // As in WoW, the money only shows in the bag.
  const bm = document.getElementById('bagMoney');
  if (bm && bm.dataset.c !== String(p.gold)) bm.outerHTML = bagMoney(p.gold);
  renderXp(app);
  renderBar(app);
  microDots(app);
  renderDurability(app);
}

/* ---------- the clock ---------- */

/** The minimap's screen pixels a pixel (its 56 minimap pixels shown at 112, main.css #mm; the canvas itself is 168 px, smoothed): the sun, the moon and the clock's plate share it. */
const MINIMAP_K = 2;

let todShown: boolean | null = null;

/** The client's clock plate under the minimap, over its ring's foot, and the sun or the moon's size, at the minimap's density. */
export function initClock(): void {
  const plate = art('minimapClock');
  $('clock').style.cssText = `width:${plate.width * MINIMAP_K}px;height:${plate.height * MINIMAP_K}px;background-image:url("${plate.url}")`;
  const tod = $<HTMLImageElement>('tod');
  tod.width = tod.height = uiIconSide('todDay') * MINIMAP_K;
}

/**
 * The client's border texture, in its own texels: the hole's centre in the picture (ui-spec.ts minimapBorder: (76, 75) in the
 * 152-texel rect) and its diameter.
 */
const RING_HOLE = { cx: 76, cy: 75, d: 125, rect: 152 };

/** The client's ring round the minimap: its hole as wide as the 112-px canvas and centred on it, clicks passing through. */
export function initMinimapRing(): void {
  const ring = art('minimapBorder');
  const img = $<HTMLImageElement>('mmb');
  const mm = $('mm');
  const k = mm.clientHeight / RING_HOLE.d; // screen pixels a texel
  const side = RING_HOLE.rect * k;
  img.src = ring.url;
  const placeRing = (): void => {
    const cx = mm.offsetLeft + mm.offsetWidth / 2;
    const cy = mm.offsetTop + mm.offsetHeight / 2;
    img.style.cssText = `width:${side}px;height:${side}px;left:${cx - RING_HOLE.cx * k}px;top:${cy - RING_HOLE.cy * k}px`;
  };
  const mma = $<HTMLImageElement>('mma');
  const pic = uiTwinCanvas('minimapArrow');
  mma.src = pic.toDataURL();
  // The client's arrow at its own proportion on our 112-px minimap (render/minimap.ts MINIMAP_RATIO), turned by CSS.
  const aw = ARROW_TEXTURE_PX * MINIMAP_RATIO;
  mma.style.width = `${aw}px`;
  mma.style.height = `${(aw * pic.height) / pic.width}px`;
  const place = (): void => {
    placeRing();
    mma.style.left = `${mm.offsetLeft + mm.offsetWidth / 2}px`;
    mma.style.top = `${mm.offsetTop + mm.offsetHeight / 2}px`;
  };
  place();
  // the zone's name above the canvas changes height as its text comes in: the canvas moves, the ring follows
  new ResizeObserver(place).observe($('loc'));
}

/** The arrow over the minimap, turned the way the last frame drew it (a CSS rotation of the native picture: one resampling, at the screen's resolution). */
export function syncMinimapArrow(): void {
  const a = minimapArrowState();
  const el = $<HTMLImageElement>('mma');
  el.hidden = !a.on;
  if (!a.on) return;
  el.style.transform = `translate(-50%,-50%) rotate(${a.facing}rad)`;
  el.classList.toggle('ghost', a.ghost);
}

/** Today's event, if any, on the plate: the class `ev` (a « • » before the hour, not colour alone) and its line in the tooltip. */
function markClockEvent(app: App, clock: HTMLElement): void {
  const g = app.game;
  const ev = g.clock > 0 ? g.player.calendar.events.find((e) => !e.missed && Math.floor((e.at + e.tz * 60_000) / 86_400_000) === Math.floor((g.clock + e.tz * 60_000) / 86_400_000)) : undefined;
  const raid = ev ? g.content.raids.find((r) => r.id === ev.raidId) : undefined;
  const title = ev && raid ? tr`${CLOCK_TITLE} Événement aujourd’hui : ${raid.name} à ${hourText(ev.at, ev.tz)} (heure réelle)` : CLOCK_TITLE;
  clock.classList.toggle('ev', !!ev && !!raid);
  if (clock.title !== title) clock.title = title;
}

const CLOCK_TITLE = tr('Heure du jeu. Clic : calendrier de guilde');

/** A click on the plate opens the guild window on its calendar. */
export function initClockClick(app: App): void {
  const clock = $('clock');
  clock.onclick = () => {
    app.ui.guildTab = 'calendar';
    showWin(app, 'wGuild');
  };
}

/** The time on the clock's plate, and the client's sun or moon on the minimap's ring (sim/text.ts isNight), swapped at dawn and dusk. */
export function renderClock(app: App): void {
  const t = app.game.time;
  const clock = $('clock');
  clock.textContent = clockStr(t);
  markClockEvent(app, clock);
  const night = isNight(t);
  if (night === todShown) return;
  todShown = night;
  const el = $<HTMLImageElement>('tod');
  el.src = night ? uiIcon('todNight') : uiIcon('todDay');
  el.title = night ? tr('Nuit') : tr('Jour');
}

/* ---------- the durability figure ---------- */

let duraShown = false;

/** What the figure's tooltip says: the warning, the average, what is broken, the bill, and what a click does. */
function duraTip(app: App): string {
  const p = app.game.player;
  const out = SLOTS.map((k) => p.equipment[k]).filter((it) => broken(it));
  return (
    `<div style="color:${TONE.red};font-weight:700">${tr`Ton équipement est abîmé : répare-le à la forge.`}</div>` +
    `<div>${tr`Durabilité moyenne : ${Math.round(averageDur(p.equipment) * 100)} %`}</div>` +
    (out.length ? `<div>${tr`Cassé${pl(out.length)} (ne compte${out.length > 1 ? 'nt' : ''} plus) : ${out.map((it) => link(it!)).join(', ')}`}</div>` : '') +
    `<div style="color:${TONE.gold}">${tr`Réparations : ${coins(repairBill(app.game))}`}</div>` +
    `<div style="color:var(--muted)">${tr`${p.autoRepair ? tr('Le forgeron répare chaque nuit en ville ; tu y rentres dès que tu as de quoi payer.') : tr('Coche « Réparer automatiquement » chez le forgeron, en ville.')} Clic : ta fiche de personnage.`}</div>`
  );
}

/**
 * The figure the genre shows when the gear wants the Forge (scale.ts wornOut: under 20 % on average, or an item
 * broken), near the micro menu: the client's, tinted red. A click opens the character sheet, where the worn slots are red.
 */
export function initDurability(app: App, open: () => void): void {
  const el = $('dura');
  el.addEventListener('click', open);
  el.addEventListener('pointerenter', () => placeTip(duraTip(app), el));
  el.addEventListener('pointerleave', hideTip);
  renderDurability(app);
}

export function renderDurability(app: App): void {
  const el = $('dura');
  const show = wornOut(app.game.player.equipment);
  if (show === duraShown) return;
  duraShown = show;
  el.hidden = !show;
  if (!show) {
    hideTip();
    return;
  }
  const fig = art('durabilityFigure');
  el.innerHTML = `<img src="${artTinted('durabilityFigure', '#ff5a40')}" alt="" width="${fig.width * FRAME_K}" height="${fig.height * FRAME_K}">`;
}

/**
 * A power bar's fill (0..100): rage and energy as drawn (render/power.ts), mana as the fight shows it (`mana`); its
 * color by kind (kit.ts POWER_COLOR), set when it changes, as a druid's does with their form.
 */
function fillPower(el: HTMLElement, p: { kind: PowerKind; pct: number | null }, mana: number, dead = false): number {
  const v = dead ? 0 : Math.max(0, p.pct ?? mana);
  el.style.width = `${v}%`;
  if (el.dataset.k !== p.kind) {
    el.dataset.k = p.kind;
    el.style.background = POWER_COLOR[p.kind];
  }
  return v;
}

/** Who follows the fight on screen: the records player (the zone's and the dungeon arena's). */
export const choreoOf = (app: App) => app.view.choreo;

/**
 * The portrait a member's frame shows (render/actor.ts `frameForm`): the head of the form the scene draws them in, keyed
 * `form|<display>` (`url` null while the creature's sheet loads), otherwise their face.
 */
function faceOf(app: App, m: Mate): { key: string; url: string | null } {
  const g = app.game;
  const form = frameForm(g, m, g.mode === 'zone' && walking(app.view.walk));
  if (form) return { key: `form|${form.display}`, url: foePortrait(form) };
  return { key: 'face', url: heroFace(g.content, m.me ? g.player : m) };
}

/** Writes a portrait only when its key changes; a form whose sheet still loads leaves the old one and is tried again next frame. */
function syncPortrait(img: HTMLImageElement | null, f: { key: string; url: string | null }): void {
  if (!img || f.key === img.dataset.face || !f.url) return;
  img.src = f.url;
  img.dataset.face = f.key;
}

/** A partner's frame as a spirit of Redemption: the class `spirit` (over `dead`) while he is one; true when he is. */
function spiritFrame(g: App['game'], i: number, m: Mate): boolean {
  const sp = isSpirit(g, m);
  const el = document.getElementById(`pf${i}`);
  if (el) {
    el.classList.toggle('spirit', sp);
    if (sp) el.classList.remove('dead');
    else if (m.hp <= 0 && !m.gone) el.classList.add('dead');
  }
  return sp;
}

export function unitBars(app: App): void {
  const g = app.game;
  let hp: number;
  let mana: number;
  let dead: boolean;
  let down = false;
  const C = choreoOf(app);
  const P = app.view.power;
  const me = heroMate(g);
  if (g.mode === 'dungeon' && g.run) {
    // The fight's life steps with the blows (render/combat.ts); between fights the Mates' own (the engine's, written every tick; empty after a wipe).
    const r = g.run;
    dead = r.mode === 'ghost' || r.mode === 'dead';
    hp = dead ? 0 : (C.shownHp(me) ?? me.hp);
    mana = dead ? 0 : (C.shownMana(me) ?? me.mana);
    if (othersOf(r).length) raidFrameBars(app, r, fillPower);
    else r.mates.forEach((m, i) => {
      if (m.me) return;
      const h = document.getElementById(`ph${i}`);
      const k = document.getElementById(`pm${i}`);
      syncPortrait(document.querySelector<HTMLImageElement>(`#pf${i} > img.por`), faceOf(app, m));
      const sp = !dead && spiritFrame(g, i, m);
      if (h) h.style.width = `${sp ? 100 : dead || m.hp <= 0 ? 0 : (C.shownHp(m) ?? m.hp)}%`;
      if (k) fillPower(k, P.of(g, m), C.shownMana(m) ?? m.mana, dead || sp);
    });
    partnerPetBars(app, r.mates, (m) => (dead ? 0 : C.shownHp(m)));
  } else if (g.mode === 'bg') {
    // A match: the life and mana of the hero's unit in the fight he is seated in (as the fight shows them), else his player's; « Mort » while dead.
    const L = bgHeroLife(g);
    dead = L?.dead ?? false;
    hp = !L || dead ? 0 : (C.shownHp(me) ?? L.hp);
    mana = !L || dead ? 0 : (C.shownMana(me) ?? L.mana);
    down = dead;
    dead = false;
    bgRaidBars(app, fillPower);
  } else {
    // In a fight, the bars move when the blows and heals land (render/combat.ts), not between them.
    hp = me.hp <= 0 ? 0 : (C.shownHp(me) ?? me.hp);
    mana = C.shownMana(me) ?? me.mana;
    // A ghost only when the hero runs back from the inn; a hero down in a fight that goes on (or awaits a rez) is « Mort ».
    dead = heroGhost(g);
    down = !dead && g.mode === 'zone' && me.hp <= 0;
  }
  // Life and the power in points, as the genre's player frame writes them (« 450 / 450 », a warrior's « 35 / 100 »).
  // (The hero as the fight builds them: a talent's life and mana are in the frame's points.)
  // A priest fallen with Spirit of Redemption: « Esprit », the life bar full in the spirit's color, the power empty.
  const spirit = !dead && isSpirit(g, me);
  $('unit').classList.toggle('spirit', spirit);
  if (spirit) { hp = 100; mana = 0; down = false; }
  const shown = heroShown(g.content, g.player, true, fightForm(g));
  const sheet = { life: shown.stats.hpMax, mana: heroSheet(g.content, g.player).mana === null ? null : shown.manaMax };
  syncPortrait($<HTMLImageElement>('upor'), faceOf(app, me));
  $('uhp').style.width = `${Math.max(0, hp)}%`;
  $('uhpt').textContent = playerHpText(dead, spirit, down, (Math.max(0, hp) * sheet.life) / 100, sheet.life);
  const power = P.of(g, me);
  const v = fillPower($('ump'), power, mana, dead || spirit);
  $('umpt').textContent =
    dead || spirit ? '' : power.kind !== 'mana' ? `${Math.floor(v)} / ${POWER_MAX}` : sheet.mana === null ? '' : `${thousands((v * sheet.mana) / 100)} / ${thousands(sheet.mana)}`;
  if (g.mode === 'zone') {
    g.group.forEach((m, i) => {
      if (m.me) return;
      const h = document.getElementById(`ph${i}`);
      const k = document.getElementById(`pm${i}`);
      syncPortrait(document.querySelector<HTMLImageElement>(`#pf${i} > img.por`), faceOf(app, m));
      const sp = spiritFrame(g, i, m);
      if (h) h.style.width = `${sp ? 100 : m.hp <= 0 ? 0 : Math.max(0, C.shownHp(m) ?? m.hp)}%`;
      if (k) fillPower(k, P.of(g, m), C.shownMana(m) ?? m.mana, sp);
    });
    partnerPetBars(app, g.group, (m) => C.shownHp(m));
  }
}

/* ---------- the pet's frame ---------- */

/** A pet frame's parts on the client's small targeting frame at `k` screen px per frame px: the beast's face, its name, a life bar `barId`. */
function petInner(g: App['game'], pet: Mate, face: string | null, k: number, barId: string, named = true): string {
  const f = frameArt('petFrame');
  const A = f.areas;
  return (
    `<img class="por" src="${face ?? ''}" alt="" style="${at(A.portrait, k)}"><img class="ufr" src="${f.url}" alt="" style="width:${f.width * k}px;height:${f.height * k}px">` +
    (named ? `<div class="pfn" style="${at(A.name, k)}"><span class="nm" style="color:${classColor(g.content, pet.cls)}">${esc(pet.name)}</span></div>` : '') +
    `<div class="bar" style="${at(A.hp, k)}"><i id="${barId}" style="background:#3fbf4f"></i></div>`
  );
}

/**
 * The hunter's pet, under the hero's frame as Classic's PetFrame is (the small targeting frame, one life bar): its beast's
 * face (cut from its sheet like a target's), its name « Familier de <hunter> » in the hunter's color, its life as the fight
 * shows it (the blows land on the bar like a member's), greyed when it is down. Shown while the hero has one (sim/pet.ts);
 * rebuilt only when the pet or its face changes, the bar and the dead look move every frame.
 */
export function renderPet(app: App): void {
  const g = app.game;
  const el = $('petf');
  const pet = petOf(g);
  const def = pet ? creatureOf(g, pet) : undefined;
  if (!pet || !def) {
    if (!el.hidden) {
      el.hidden = true;
      el.innerHTML = '';
      el.dataset.sig = '';
      layoutParty(false);
    }
    return;
  }
  const face = foePortrait({ display: def.display });
  const fresh = newFamilyHere(g);
  const sig = `${pet.name}|${face ? 1 : 0}|${fresh ? 1 : 0}`;
  if (el.dataset.sig !== sig) {
    el.dataset.sig = sig;
    const f = frameArt('petFrame');
    el.style.width = `${f.width * FRAME_K}px`;
    el.style.height = `${f.height * FRAME_K}px`;
    el.innerHTML = petInner(g, pet, face, FRAME_K, 'peth') + (fresh ? '<i class="pdot"></i>' : '');
    el.hidden = false;
    layoutParty(true);
  }
  const hp = pet.hp <= 0 ? 0 : Math.max(0, choreoOf(app).shownHp(pet) ?? pet.hp);
  $('peth').style.width = `${hp}%`;
  el.classList.toggle('dead', pet.hp <= 0);
}

/** The size of a partner's pet frame: the hero's pet frame, smaller (screen px per frame px). */
const PARTNER_PET_K = 2;

/**
 * Where a partner's pet frame sits on their party frame (screen px from its top-left), as Classic's party pet frame: its
 * ring against the bottom of the owner's portrait, from its middle on; `bar`: the bottom of its life bar.
 */
function partnerPetSpot(): { left: number; top: number; bar: number } {
  const f = frameArt('petFrame');
  const [ox, oy, ow, oh] = frameArt('partyFrame').areas.portrait;
  const k = PARTNER_PET_K;
  const top = Math.round((oy + oh - 1) * FRAME_K - f.areas.portrait[1] * k);
  return { left: Math.round((ox + ow / 2) * FRAME_K - f.areas.portrait[0] * k) + 4, top, bar: top + Math.round((f.areas.hp[1] + f.areas.hp[3]) * k) };
}

/**
 * A partner's pet frame under their party frame `i` (partnerPetSpot), with no name (the tooltip and the scene's plate
 * give it). The owner's auras go under its bar (pfHTML's `auraTop`), and the next frame after them.
 */
function partnerPetHTML(app: App, owner: Mate, i: number): string {
  const g = app.game;
  const pet = petsOf(g).find((p) => p.owner === owner.name);
  const def = pet ? creatureOf(g, pet) : undefined;
  if (!pet || !def) return '';
  const f = frameArt('petFrame');
  const k = PARTNER_PET_K;
  const s = partnerPetSpot();
  const top = s.top - frameArt('partyFrame').height * FRAME_K;
  return `<div class="pf pet ppet" id="pp${i}" style="width:${f.width * k}px;height:${f.height * k}px;margin:${top}px 0 6px ${s.left}px">${petInner(g, pet, foePortrait({ display: def.display }), k, `pph${i}`, false)}</div>`;
}

/** A teammate's frame and, a hunter's, their pet's under it (their auras then under the pet's bar). */
function memberHTML(app: App, m: Mate, i: number, hp: number, mana: number, pets = true): string {
  const pet = pets ? partnerPetHTML(app, m, i) : '';
  return pfHTML(app, m, i, hp, mana, pet ? partnerPetSpot().bar + 6 : undefined) + pet;
}

/** The partners' pet frames follow their pets: the life as the fight shows it, grey when down, the face once its sheet is there. */
function partnerPetBars(app: App, owners: readonly Mate[], shown: (m: Mate) => number | null): void {
  const g = app.game;
  for (const pet of petsOf(g)) {
    const i = owners.findIndex((m) => m.name === pet.owner && !m.me);
    if (i < 0) continue;
    const el = document.getElementById(`pp${i}`);
    if (!el) continue;
    const bar = document.getElementById(`pph${i}`);
    if (bar) bar.style.width = `${pet.hp <= 0 ? 0 : Math.max(0, shown(pet) ?? pet.hp)}%`;
    el.classList.toggle('dead', pet.hp <= 0);
    const por = el.querySelector('img.por');
    const def = creatureOf(g, pet);
    if (por && !por.getAttribute('src') && def) {
      const face = foePortrait({ display: def.display });
      if (face) por.setAttribute('src', face);
    }
  }
}

/** A pet frame's tooltip: « Familier de X », what it is (« Bloodtalon Scythemaw (Raptor) ») and its life in points. */
function petTip(app: App, pet: Mate): void {
  const g = app.game;
  const def = creatureOf(g, pet);
  const mine = pet.owner === g.group[0].name;
  const el = mine ? $('petf') : document.getElementById(`pp${(g.mode === 'dungeon' ? (g.run?.mates ?? []) : g.group).findIndex((m) => m.name === pet.owner)}`);
  if (!def || !el) return;
  const max = lifeOf(g.content, g.player, pet);
  const hp = pet.hp <= 0 ? 0 : Math.max(0, choreoOf(app).shownHp(pet) ?? pet.hp);
  app.view.hover = pet.name;
  const note = pet.hp <= 0
    ? mine ? tr('Il est à terre : tu le ranimes après le combat.') : tr('Il est à terre : il est ranimé après le combat.')
    : mine ? tr('Il tient les monstres à ta place : le chasseur tire de loin.') : tr('Il tient les monstres à la place de son maître, qui tire de loin.');
  placeTip(
    `<div style="color:${classColor(g.content, pet.cls)};font-weight:700;font-size:14px">${esc(pet.name)}</div><div>${esc(def.name)} (${esc(def.family)})</div>` +
      `<div style="color:${TONE.gold}">${tr`Vie : ${thousands((hp * max) / 100)} / ${thousands(max)}`}</div>` +
      `<div style="color:var(--muted)">${note}</div>` +
      (mine && g.player.cls === 'Chasseur' ? `<div style="color:${TONE.gold}">${tr`Clic : la fenêtre « Familier »${newFamilyHere(g) ? tr(' (une nouvelle famille s’apprivoise ici)') : ''}.`}</div>` : ''),
    el,
  );
}

/** The pet frames' tooltip (the hero's, and the partners' in the party column); hovering one lights the beast in the scene. */
export function initPetTip(app: App): void {
  const el = $('petf');
  el.addEventListener('pointerenter', () => {
    const pet = petOf(app.game);
    if (pet) petTip(app, pet);
  });
  el.addEventListener('pointerleave', () => {
    app.view.hover = null;
    hideTip();
  });
  const party = $('party');
  party.addEventListener('pointerover', (e) => {
    // A seat of the raid's frames: who they are, and they light in the scene.
    const seat = (e.target as Element).closest<HTMLElement>('.rfc');
    if (seat) {
      const m = app.game.run ? raidSeat(app.game.run, Number(seat.dataset.seat)) : undefined;
      app.view.hover = m?.name ?? null;
      // The hero's own seat has one too, without the right click's line (the menu is for the others).
      if (m) placeTip(m.me ? memberTip(app, m).replace(/<div[^>]*>Clic droit[^<]*<\/div>$/, '') : memberTip(app, m), seat);
      else hideTip();
      return;
    }
    const pf = (e.target as Element).closest<HTMLElement>('.ppet');
    if (!pf) {
      // A teammate's portrait or name (its level's badge sits on the portrait): who they are (memberTip).
      const frame = (e.target as Element).closest(MEMBER_SPOT)?.closest('.pf');
      if (frame) showMemberTip(app, Number(frame.id.slice(2)));
      return;
    }
    const g = app.game;
    const owner = (g.mode === 'dungeon' ? g.run?.mates : g.group)?.[Number(pf.id.slice(2))];
    const pet = petsOf(g).find((p) => p.owner === owner?.name);
    if (pet) petTip(app, pet);
  });
  party.addEventListener('pointerout', (e) => {
    const t = e.target as Element;
    if (t.closest('.ppet,.rfc')) app.view.hover = null;
    else if (!t.closest(MEMBER_SPOT)) return;
    tipMember = null;
    hideTip();
  });
}

/* ---------- party frames ---------- */

/** What of a teammate's frame shows their tooltip. */
const MEMBER_SPOT = '.por,.pfn,.pfl';
/** The frame whose tooltip shows, to place it again when the frames are rebuilt under the pointer. */
let tipMember: number | null = null;

/**
 * A teammate's tooltip: their name, class, race and level, their role and life, then what the frame's tags used to say:
 * guild, the traits the hero knows of them (the good in gold, the bad in red), the quests a zone partner has left.
 */
function memberTip(app: App, m: Mate): string {
  const g = app.game;
  const c = g.content;
  const race = raceById(c, m.race);
  const line = (s: string, color?: string): string => `<div${color ? ` style="color:${color}"` : ''}>${s}</div>`;
  // (The hero's own seat is « Toi » in the sim: the tooltip gives their name.)
  let h = `<div style="color:${classColor(c, m.cls)};font-weight:700;font-size:14px">${esc(m.me ? g.player.name : m.name)}</div>`;
  h += line(tr`${race ? classAndRace(esc(className(c, m.cls, m.gender)), esc(raceName(race, m.gender))) : esc(className(c, m.cls, m.gender))} de niveau ${shownLevel(app, m)}`);
  h += line(esc(RL[m.role].n));
  if (!m.gone) {
    const max = lifeOf(c, g.player, m, fightForm(g));
    const hp = m.hp <= 0 ? 0 : Math.max(0, choreoOf(app).shownHp(m) ?? m.hp);
    h += line(tr`Vie : ${thousands((hp * max) / 100)} / ${thousands(max)}`, TONE.gold);
  }
  if (m.guild) h += line(g.player.guild.founded ? tr('Membre de ta guilde') : tr('Recrue de ta future guilde'), TONE.gold);
  // Their mastery as far as the hero's evaluation goes (a member of the guild: the word, the range, the number), « ? » and their own words for anyone else.
  if (!m.me && !m.pet) {
    const saved = m.guild || m.comp ? g.member(m.name) : undefined;
    h += line(saved ? tr`Maîtrise JcE : ${esc(masteryShown(saved, saved.insight ?? 0).text)}` : tr`Maîtrise JcE : ? · « ${esc(claimPhrase(c, m.name, m.traits, mateMastery(g, m)))} »`, 'var(--muted)');
    h += line(saved ? tr`Maîtrise JcJ : ${esc(masteryShown(saved, saved.insightPvp ?? 0, 'pvp').text)}` : tr('Maîtrise JcJ : ?'), 'var(--muted)');
  }
  const traits = traitTags(g, m.known);
  if (traits) h += line(traits);
  if (m.temp && g.mode === 'zone') {
    const left = m.questsLeft ?? 0;
    h += line(tr`Encore ${left} quête${pl(left)} avec toi`, 'var(--muted)');
  }
  if (m.gone) h += line(tr('A quitté le groupe'), TONE.red);
  else h += line(tr('Clic droit : menu'), 'var(--muted)');
  return h;
}

/** Shows the tooltip of the party frame `i`, beside the frame; a frame gone from the column closes it. */
function showMemberTip(app: App, i: number): void {
  const m = frameMates(app.game)[i];
  const el = document.getElementById(`pf${i}`);
  if (!m || m.me || !el) {
    tipMember = null;
    hideTip();
    return;
  }
  tipMember = i;
  placeTip(memberTip(app, m), el);
}

/**
 * A teammate's frame, the client's party frame: their race's face, their name in their class color, their life and
 * their power (mana, a warrior's rage, a rogue's energy, a druid's form's in a fight), the row of their auras under it
 * (`#pa<i>`, ui/buffs.ts fills it), and their class medallion beside the frame. `auraTop`: where the row goes when not
 * right under the bars (under a pet's frame).
 */
function pfHTML(app: App, m: Mate, i: number, hp: number, mana: number, auraTop?: number): string {
  const content = app.game.content;
  const col = classColor(content, m.cls);
  const shown = faceOf(app, m);
  const face = shown.url ?? heroFace(content, m);
  const faceKey = shown.url ? ` data-face="${shown.key}"` : '';
  const medal = classMedal(content, m.cls, m.gender, 20);
  const f = frameArt('partyFrame');
  const A = f.areas;
  const power = app.view.power.of(app.game, m);
  return `<div class="pf${m.gone ? ' gone' : ''}${hp <= 0 ? ' dead' : ''}" id="pf${i}" style="width:${f.width * FRAME_K}px;height:${f.height * FRAME_K}px"><img class="por" src="${face}"${faceKey} alt="" style="${at(A.portrait)}">${frameImg(f)}<div class="pfn" style="${at(A.name)}"><span class="nm" style="color:${col}">${esc(m.name)}</span>${im(RL[m.role].ic, 10)}<span class="pfs">${tr`Esprit`}</span></div><span class="pfl" style="left:${A.portrait[0] * FRAME_K - 6}px;top:${(A.portrait[1] + A.portrait[3]) * FRAME_K - 9}px">${conLevel(app.game.player.level, shownLevel(app, m))}</span><div class="bar" style="${at(A.hp)}"><i id="ph${i}" style="width:${hp}%;background:#3fbf4f"></i></div><div class="bar" style="${at(A.mana)}"><i id="pm${i}" data-k="${power.kind}" style="width:${Math.max(0, power.pct ?? mana)}%;background:${POWER_COLOR[power.kind]}"></i></div><div class="pa" id="pa${i}" style="left:${Math.round(A.hp[0] * FRAME_K)}px;top:${auraTop ?? Math.round((A.mana[1] + A.mana[3]) * FRAME_K + 3)}px"></div>${medal}</div>`;
}

/**
 * The level a party frame's badge shows, in its con color against the hero's: a guild member's own
 * (they climb on their own: over the hero the fights go faster and the dungeon's XP is split, under it slower), a
 * carry's once known (until then they pass for the hero's level), a dungeon stranger's within the dungeon's range
 * (members.ts strangerLevel), a zone stranger's the hero's.
 */
function shownLevel(app: App, m: Mate): number {
  const hero = app.game.player.level;
  if (m.level == null) return hero;
  if (m.traits.includes('carry')) return m.known.includes('carry') ? m.level : hero;
  return m.level;
}

export function renderParty(app: App): void {
  const g = app.game;
  const el = $('party');
  if (g.mode === 'bg') {
    // The hero's side is a raid: the raid frames the PvE raids use (issue #423).
    el.classList.add('raid');
    el.innerHTML = bgRaidFramesHTML(app);
    return;
  }
  if (g.mode === 'zone') {
    el.classList.remove('raid');
    el.innerHTML = g.group.map((m, i) => (m.me ? '' : memberHTML(app, m, i, m.hp, m.mana))).join('');
    partyDrawn(app);
    return;
  }
  const r = g.run;
  if (!r) return;
  // A raid: the raid's frames, every seat, in the party column's place.
  // (A ten-player dungeon's too: its two groups of five.)
  const crowd = othersOf(r).length > 0;
  el.classList.toggle('raid', crowd);
  if (crowd) {
    el.innerHTML = raidFramesHTML(app, r);
    return;
  }
  el.innerHTML = r.mates.map((m, i) => (m.me || i >= r.arrived ? '' : memberHTML(app, m, i, 100, 100, !m.gone))).join('');
  partyDrawn(app);
}

/** The frames were just drawn: their auras go in at once, and the tooltip under the pointer follows its member. */
function partyDrawn(app: App): void {
  renderPartyAuras(app.game);
  if (tipMember !== null) showMemberTip(app, tipMember);
}

/* ---------- target frame ---------- */

type TargetRank = MobRank | 'boss';

/** The client's target frame for a rank: the plain one, the gold dragon (elite, boss) or the silver one (rare, rare elite). */
const targetArt = (rank: TargetRank): Art =>
  frameArt(rank === 'elite' || rank === 'boss' ? 'targetFrameElite' : rank === 'rare' || rank === 'rareElite' ? 'targetFrameRareElite' : 'targetFrame');

let targetKey = '';

export function renderTarget(app: App): void {
  const g = app.game;
  const T = $('target');
  let t: { n: string; level: number | null; rank: TargetRank; lvCol: string; hp: number; kind: 'mob' | 'boss'; spec: FoeSpec; label: string; pvp?: { side: string; face: string | null } } | null = null;
  const z = g.zone;
  // A match: the hero's fight, read through the same branch as a zone's PvP fight (the scene's own fields, the fight's engine).
  const bgS = g.mode === 'bg' ? bgHero(g) : null;
  const bgF = bgS?.scene && bgS.fight ? { pvp: bgS.scene.pvp, foeIds: bgS.scene.foeIds, combat: bgS.fight.combat } : null;
  if (bgF) {
    const front = app.view.choreo.front;
    const k = shownEnemy(bgF, front?.i, app.view.choreo.foesSeen);
    if (k !== null) {
      const e = bgF.pvp[k];
      const fu = bgF.combat.units.get(bgF.foeIds[k]);
      const own = fu && fu.alive ? (100 * fu.hp) / fu.stats.hpMax : 0;
      const skull = isSkull(g.player.level, e.level);
      const sp = mateSpec(g.content, e);
      let face: string | null = null;
      try {
        face = sp.sheet ? npcPortrait(sp) : null;
      } catch {
        face = null;
      }
      t = {
        n: e.name,
        level: skull ? null : e.level,
        rank: 'normal',
        lvCol: skull ? '' : CON_COLOR[conOf(g.player.level, e.level)],
        hp: front && k === front.i ? 100 * front.hp : own,
        kind: 'mob',
        spec: { display: 0 },
        label: enemyWho(g.content, e).replace(', ', ' · '),
        pvp: { side: enemySideOf(g.content, e), face },
      };
    }
  } else if (g.mode === 'zone' && z.fight && (z.phase === 'come' || z.phase === 'fight' || z.phase === 'die')) {
    const f = z.fight;
    // The monster in front: its own name and life, dropping with the party's blows (the scene draws each of a pack).
    const front = app.view.choreo.front;
    if (f.pvp) {
      // An enemy player: the one in front (the foes are in `pvp` order), his portrait cut from his baked sheet, the other faction's emblem.
      // One nobody sees yet (hidden until their opener) is not shown; during `come` the choreography still holds the last fight's set.
      const k = shownEnemy(f, front?.i, z.phase === 'come' ? undefined : app.view.choreo.foesSeen);
      if (k === null) {
        T.hidden = true;
        targetKey = '';
        return;
      }
      const e = f.pvp[k];
      const fu = f.combat.units.get(f.foeIds[k]);
      const own = fu && fu.alive ? (100 * fu.hp) / fu.stats.hpMax : 0;
      const skull = isSkull(g.player.level, e.level);
      const sp = mateSpec(g.content, e);
      let face: string | null = null;
      try {
        face = sp.sheet ? npcPortrait(sp) : null;
      } catch {
        face = null;
      }
      t = {
        n: e.name,
        level: skull ? null : e.level,
        rank: 'normal',
        lvCol: skull ? '' : CON_COLOR[conOf(g.player.level, e.level)],
        hp: z.phase === 'come' ? 100 : front && k === front.i ? 100 * front.hp : front ? own : z.phase === 'die' ? 0 : 100,
        kind: 'mob',
        spec: { display: 0 },
        label: enemyWho(g.content, e).replace(', ', ' · '),
        pvp: { side: enemySideOf(g.content, e), face },
      };
    } else
    t = {
      n: f.name,
      level: f.level,
      rank: f.rank,
      lvCol: CON_COLOR[conOf(g.player.level, f.level)],
      // The killing blow still on its way when the engine has won: the bar drops when it lands.
      hp: z.phase === 'come' ? 100 : front ? 100 * front.hp : z.phase === 'die' ? 0 : 100,
      kind: f.elite ? 'boss' : 'mob',
      // The monster as the scene draws it (render/zone-scene.ts).
      spec: zoneFoeSpec(g, mobAt(f, front?.i ?? 0)!, front?.i ?? 0, f),
      label: f.label || RANK_LABEL[f.rank],
    };
  } else if (g.mode === 'dungeon' && g.run?.mode === 'fight' && g.run.fight) {
    const r = g.run;
    const f = r.fight!;
    const boss = f.node.t === 'boss';
    // Trash shows its own level (its def's); a boss, a skull.
    const level = boss ? null : nodeLevel(f.node);
    // The monster in front as the side view draws it (render/arena.ts): a boss, or the pack's member by its place, in its own look and name.
    const front = app.view.choreo.front;
    // The hero's own target when they have one (the frame turns as they do), else the one in front.
    const own = heroFoeIndex(g, f.foeIds);
    const i = own ?? (front && front.i < f.foeIds.length ? front.i : 0);
    const unit = f.combat.units.get(f.foeIds[i]);
    t = {
      n: foeNameAt(r, i),
      level,
      rank: boss ? 'boss' : 'elite',
      lvCol: level === null ? '' : CON_COLOR[conOf(g.player.level, level)],
      hp: own !== null && own !== front?.i ? (unit && unit.alive ? (100 * unit.hp) / unit.stats.hpMax : 0) : 100 * (front && front.i < f.foeIds.length ? front.hp : f.combat.over ? 0 : 1),
      kind: boss ? 'boss' : 'mob',
      spec: foeSpecAt(r, i),
      label: boss ? tr('Boss') : tr('Élite'),
    };
  }
  if (!t) {
    T.hidden = true;
    targetKey = '';
    return;
  }
  // Polymorphed, the target wears the sheep's face; its name stays the monster's.
  const sheep = app.view.choreo.front?.morph ?? null;
  if (sheep !== null && !t.pvp) t.spec = { display: sheep };
  T.hidden = false;
  // Its face is cut from the creature's sheet: none while that loads, and the frame is written again once it is there.
  const por = t.pvp ? t.pvp.face : foePortrait(t.spec, t.kind === 'boss');
  const key = `${t.pvp?.side ?? ''}|${t.n}|${t.level}|${t.rank}|${t.lvCol}|${t.kind}|${foeKey(t.spec)}|${por ? 1 : 0}|${t.label}`;
  if (key !== targetKey) {
    targetKey = key;
    // The client's frame: the name on the red bar of a hostile unit, the level in the small ring (a skull for a boss).
    const f = targetArt(t.rank);
    const A = f.areas;
    const [nx, ny] = A.name;
    // Its name bar lines up with the hero frame's.
    const top = 8 + frameArt('playerFrame').areas.name[1] * FRAME_K - ny * FRAME_K;
    T.style.cssText = `left:${Math.round(TARGET_X - nx * FRAME_K)}px;top:${Math.round(top)}px;width:${f.width * FRAME_K}px;height:${f.height * FRAME_K}px`;
    buffsAt = top + f.height * FRAME_K;
    castShift = -1;
    placeTargetBuffs(TARGET_X, buffsAt);
    placeCombo(Math.round(TARGET_X - nx * FRAME_K), top, A.portrait);
    T.title = [t.level === null ? (t.pvp ? tr('Niveau ??') : '') : tr`Niveau ${t.level}`, t.label].filter(Boolean).join(' · ');
    T.innerHTML =
      `${nameBar('hostile', A.name)}<img class="por"${por ? ` src="${por}"` : ''} alt="" style="${at(A.portrait)}">${frameImg(f)}` +
      `<div class="urow" style="${at(A.name)}"><span>${esc(t.n)}</span></div>` +
      `<div class="hpb" style="${at(A.hp)}"><i id="thp" style="width:100%;transition:width .15s"></i><span id="thpt"></span></div>` +
      (A.mana ? `<div class="mpb" style="${at(A.mana)}"></div>` : '') +
      // The faction's emblem on the frame's edge, where the client puts a player's (the pulse is the road pin's).
      (t.pvp ? `<span class="pvpic pulse ${t.pvp.side}" style="left:${(A.portrait[0] + A.portrait[2]) * FRAME_K - 20}px;top:${(A.portrait[1] - 6) * FRAME_K}px">${pvpIcon(t.pvp.side, 24)}</span>` : '') +
      `<div class="tlv" style="${at(A.level)}${t.lvCol ? `;color:${t.lvCol}` : ''}">${t.level === null ? im('skull', 16) : t.level}</div>` +
      castRowHTML(f.width * FRAME_K, f.height * FRAME_K);
  }
  const hp = Math.max(0, t.hp);
  $('thp').style.width = `${hp}%`;
  $('thpt').textContent = `${Math.round(hp)}${percent()}`;
  targetCastFrame(app, t.n);
}

/** The target buffs' own top (below the frame), and the height the cast row pushes them down by (-1: not placed since the frame was drawn). */
let buffsAt = 0;
let castShift = -1;
const CAST_LABEL_H = 18;

/** The cast row under the target's life bar (the client's casting bar, then one line): `#tcast`, written with the frame, shown by `targetCastFrame`. */
function castRowHTML(w: number, y: number): string {
  const cb = frameArt('castingBar');
  const k = Math.min(FRAME_K, w / cb.width);
  const h = Math.round(cb.height * k);
  return (
    `<div class="tcast" id="tcast" hidden style="left:0;top:${y}px;width:${w}px;height:${h + CAST_LABEL_H}px" data-h="${h + CAST_LABEL_H}">` +
    `<div class="tcb" style="width:${Math.round(cb.width * k)}px;height:${h}px">` +
    `<div class="cfill" style="${at(cb.areas.fill, k)}"><i id="tcastf"></i></div>` +
    `<img class="bpic" src="${cb.url}" alt="" style="left:0;top:0;width:${Math.round(cb.width * k)}px;height:${h}px">` +
    `<span class="ct" id="tcastt"></span></div>` +
    `<div class="tcl" id="tcastl" style="top:${h}px"></div></div>`
  );
}

let castHooked = false;

/** Every frame: the cast the hero's interrupt would cut (the sim's `interruptView`, the command's own target), its fill, its name and the click's label; hidden with no cast or no interrupt. */
function targetCastFrame(app: App, shownName: string): void {
  const el = document.getElementById('tcast');
  if (!el) return;
  if (!castHooked) {
    castHooked = true;
    $('target').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('#tcast')) app.send({ type: 'interruptNow' });
    });
  }
  const v = interruptView(app.game);
  const h = v ? Number(el.dataset.h) : 0;
  if (el.hidden !== !h) el.hidden = !h;
  if (castShift !== h) {
    castShift = h;
    placeTargetBuffs(TARGET_X, buffsAt + h);
  }
  if (!v || !h) return;
  const now = fightNow(app.game)?.now ?? v.start;
  const p = Math.min(1, Math.max(0, (now - v.start) / Math.max(1, v.until - v.start)));
  $('tcastf').style.width = `${(p * 100).toFixed(1)}%`;
  const left = Math.max(0, v.until - now) / 1000;
  const spell = spellName(app.game.content, v.spell);
  const text = `${v.foeName === shownName ? '' : tr`${v.foeName} : `}${spell} · ${left.toFixed(1).replace('.', decimal())} s`;
  const t = $('tcastt');
  if (t.textContent !== text) t.textContent = text;
  const ready = v.readyInMs <= 0;
  const label = ready ? tr`Clic : ${v.name}` : tr`Prêt dans ${Math.ceil(v.readyInMs / 1000)} s`;
  const l = $('tcastl');
  if (l.textContent !== label) l.textContent = label;
  el.classList.toggle('wait', !ready);
}

/* ---------- objective tracker ---------- */

function rateText(app: App): string {
  const g = app.game;
  const a = g.xpLog.filter((x) => g.time - x[0] < 60000).reduce((s, x) => s + x[1], 0);
  const span = Math.min(60000, Math.max(15000, g.time));
  const rate = ((a * 100 * 60000) / span).toFixed(1).replace('.', decimal());
  return tr`${rate} % niv/min · ${g.group.length > 1 ? tr`groupe de ${g.group.length}` : tr('solo')}`;
}

export function renderTracker(app: App): void {
  const g = app.game;
  const T = $('tracker');
  const r = g.run;
  if (g.mode === 'dungeon' && r) {
    const { width, html } = runTracker(g, r);
    T.style.width = `${width}px`;
    T.innerHTML = html;
    return;
  }
  if (g.mode === 'bg' && g.match) {
    const b = bgTrackerLines(matchView(g.match), g.match.def.name);
    T.style.width = '196px';
    T.innerHTML = `<div class="h" style="font-size:14px">${esc(b.title)}</div><div class="ob" style="padding-left:0">${esc(b.order)}</div><div class="ob" style="padding-left:0">${esc(b.hero)}</div>`;
    return;
  }
  const z = g.zone;
  const p = g.player;
  const zd = g.zoneDef();
  const [done, all] = zoneProgress(g, zd);
  // The zone the hero is headed for, until the flight lands there (then the new zone's own block shows).
  const road = z.travel && !landed(g) ? zoneById(g.content, z.travel.to)?.name : undefined;
  // The quests of the log (sim/zone/log.ts), as the client's tracker lists them (ui/quest-tracker.ts), and the next giver in view under them
  // (the outing bar's horizon: the rest is fog).
  const i = z.track.findIndex((n, j) => j >= z.outing && n.kind === 'quest' && stepSeen(z, j));
  const n = i - z.outing;
  const giver = i < 0 ? '' : n ? tr`Donneur de quête dans ${n} étape${pl(n)}` : tr('Un donneur de quête t’attend');
  const walkNow = z.phase === 'travel' ? null : legLeft(g);
  const paint = (cap: number, compact: boolean): void => {
    const held = questsHTML(g, cap, compact);
    let quest: string;
    if (held) quest = held + (giver ? `<div class="ob" style="padding-left:0;color:#c8ccd8">${imWhole('roadQuest', 12)} ${esc(giver)}</div>` : '');
    else {
      // No quest in the log: the next giver, or why none is in view (sim zone.ts questsOpen: the level the zone's next ones ask, or the standing).
      const wait = questsOpen(g, zd).length ? null : questsWaitFor(g, zd);
      const rep = questsOpen(g, zd).length ? null : questsWaitRep(g, zd);
      quest = giver
        ? `<div class="ti">${imWhole('roadQuest', 12)} ${esc(giver)}</div>`
        : `<div class="ob" style="padding-left:0">${wait ? tr`Prochaines quêtes de la zone au niveau ${wait}.` : rep ? tr`Les prochaines quêtes de la zone demandent ${esc(rep)}.` : questsLeft(g, zd).length ? tr('Pas de donneur de quête en vue.') : tr('Toutes les quêtes de la zone sont faites.')}</div>`;
    }
    // The quests put off that still wait (the quest log's « En attente »): how many, and how many of them could be done with a group.
    const waiting = questsWaiting(g);
    if (waiting.length && z.phase !== 'travel') {
      const grp = waiting.filter((w) => w.def.group).length;
      quest += `<div class="ob" style="padding-left:0;color:#c8ccd8">${tr`En attente : ${waiting.length} quête${pl(waiting.length)}${grp ? tr` (dont ${grp} de groupe)` : ''}${waiting.length === 1 ? tr` : ${esc(waiting[0].why)}` : ''} · Quêtes (L), « En attente »`}</div>`;
    }
    // The next PvP step in view, as a red line: the « see it coming » hook (the pin on the outing bar pulses the same way).
    const pj = z.track.findIndex((n, j) => j >= z.outing && n.kind === 'pvp' && !n.done && !n.failed && stepSeen(z, j));
    const pn = pj < 0 ? null : z.track[pj];
    if (pn?.pvp?.[0] && z.phase !== 'travel') {
      const side = enemySideOf(g.content, pn.pvp[0]);
      const d = pj - z.outing;
      const who = pn.pvp.length > 1 ? tr`Joueurs ${deSide(side)}` : tr`Un joueur ${deSide(side)}`;
      quest += `<div class="ob pvpl" style="padding-left:0;color:${TONE.red}"><span class="pvpic pulse ${side}">${pvpIcon(side, 12)}</span> ${d <= 0 ? esc(pn.pvp.length > 1 ? tr`Des joueurs ${deSide(side)} attaquent` : tr`Un joueur ${deSide(side)} attaque`) : esc(`${who} ${d === 1 ? tr('à la prochaine étape') : tr`dans ${d} étapes`}`)}</div>`;
    }
    // How far from the inn, and the food and drink left (in red when there is none).
    const far = distanceText(g);
    const kit = supplyKinds(g).map((k) => `<span${p.supplies[k] ? '' : ' style="color:#ff7a6e"'}>${supplyImg(g, k, 10)} ${p.supplies[k]}</span>`).join(' · ');
    T.style.width = '196px';
    T.innerHTML =
      `<div class="h" style="font-size:14px">${tr`Quêtes`}</div>` +
      (z.phase === 'travel' && road
        ? flightTrack(app, road)
        : quest +
          (road ? `<div class="ob" style="color:#ffd36b">${tr`Ensuite : vol pour ${esc(road)}`}</div>` : nextHtml(g)) +
          (z.hearth ? `<div class="ob" style="color:#8fd0ff">${tr`Ensuite : pierre de foyer`}</div>` : '')) +
      // The walk under way, in words and metres (the real walks; the outing bar says the time left too).
      (walkNow ? `<div class="ob tkwalk" style="padding-left:0;color:#ffd36b">${esc(walkLine(walkNow, false))}</div>` : '') +
      // On a trip the box keeps to the trip (its stages are long and the outing bar stands under it).
      // (Its foot comes at its level, ui/unlocks.ts: a new hero's tracker holds the quests alone.)
      (!trackerFull(g, app.tips) || (z.phase === 'travel' && road)
        ? ''
        : `<div class="ob" style="margin-top:3px;padding-left:0">${tr`${esc(zd.name)} · ${done}/${all} quêtes ${deSide(g.hero.race.faction)}`}</div>` +
      factionTrack(app) +
      (far ? `<div class="ob" style="padding-left:0">${tr`Éloignement : ${esc(far)}`}</div>` : '') +
      // The stone is on its hour's cooldown (Classic's): the way home will be on foot.
      (hearthLeftMs(g) > 0 ? `<div class="ob" style="padding-left:0;color:#8fd0ff">${tr`Pierre de foyer : ${Math.max(1, Math.ceil(hearthLeftMs(g) / 60_000))} min (retour à pied)`}</div>` : '') +
      `<div class="ob tkit" style="padding-left:0">${tr`Provisions : ${kit}`}</div>` +
      `<div class="ob" style="padding-left:0">${rateText(app)}</div>`);
  };
  // The box may not run down over the outing bar under it: first the quests not worked shrink to their titles, then they drop out from the last
  // (« + n autres quêtes ») until it fits.
  let cap = TRACKED_MAX;
  paint(cap, false);
  const trip = document.getElementById('trip');
  const over = (): boolean => !!trip && !trip.hidden && T.offsetTop + T.offsetHeight > trip.offsetTop - 4;
  if (over()) paint(cap, true);
  while (cap > 1 && over()) paint(--cap, true);
}

/** What the planner decided the hero does once the work here is done (« Ensuite : Westfall · 9 min · foyer → vol → bateau · 1 pa »): the next zone and the way, priced by the sim. */
function nextHtml(g: Game): string {
  const n = nextTrip(g);
  if (!n) return '';
  const way = wayText(n);
  return `<div class="ob tknext" style="color:#ffd36b;padding-left:12px;text-indent:-12px">${tr`${imWhole('townFlight', 12)} Ensuite : ${esc(n.to)} · ${stageTime(n.ms)}`}<br><span style="color:#9aa4b0">${esc(way)}${n.fare > 0 ? ` · ${esc(glue(money(n.fare)))}` : ''}${n.broke ? tr(' · faute d’or') : ''}</span></div>`;
}

/**
 * The trip on the tracker, until it lands (issue #339, step 4): every stage of it as the group will play it, the ones behind ticked, the one under way in gold with its time left, the
 * ones to come dim, then the fare and the flight masters it teaches (ui/route-text.ts tripView). The stages come from the saved route, the hearthstone's lead and the arrival around it.
 */
function flightTrack(app: App, to: string): string {
  const name = esc(to);
  const t = tripView(app.game);
  if (!t) return `<div class="ti" style="color:#ffd36b">${tr`${imWhole('townFlight', 12)} En route vers ${name}…`}</div>`;
  // The stages behind are one line (the list is long and the box may not run down over the outing bar).
  const behind = t.stages.filter((s) => s.state === 'done').length;
  const rows = (behind > 1 ? `<div class="ob tkst done" style="color:#6f8f6a;padding-left:12px;text-indent:-12px">${tr`✓ ${behind} étapes faites`}</div>` : '') + t.stages
    .map((s, i) => {
      if (behind > 1 && s.state === 'done') return '';
      const left = i === t.now ? ` · ${stageTime(s.from + s.ms - app.game.zone.t)}` : ` · ${stageTime(s.ms)}`;
      const mark = s.state === 'done' ? '✓' : i === t.now ? '▶' : '·';
      const color = s.state === 'done' ? '#6f8f6a' : i === t.now ? '#ffd36b' : '#9aa4b0';
      const learn = s.learn.length ? `<div class="ob tkst" style="color:#8fd0ff;padding-left:12px">${tr`Nouveau trajet : ${esc(s.learn.join(', '))}`}</div>` : '';
      return `<div class="ob tkst ${s.state}" style="color:${color};padding-left:12px;text-indent:-12px">${mark} ${esc(s.text)}${left}</div>${s.state === 'done' ? '' : learn}`;
    })
    .join('');
  const fare = fareText(t);
  return (
    `<div class="ti" style="color:#ffd36b">${tr`${imWhole('townFlight', 12)} Voyage vers ${name} · ${stageTime(t.left)}`}</div>` +
    rows +
    (fare ? `<div class="ob tkst" style="color:#c8ccd8;padding-left:0">${esc(fare)}</div>` : '') +
    (t.broke ? `<div class="ob tkst" style="color:#ff9a7a;padding-left:0">${tr`Faute d’or, le groupe fait la route à pied et en bateau.`}</div>` : '')
  );
}

/** At the level cap, the zone's faction and the hero's standing with it (« Argent Dawn · Honoré 12 340 / 21 000 »), on the tracker. */
function factionTrack(app: App): string {
  const g = app.game;
  const f = factionOfZone(g);
  if (!f || g.player.level < CONFIG.levels.max) return '';
  const pts = factionPoints(g, f.id);
  return `<div class="ob trep" style="padding-left:0">${esc(cap(f.name))} · <b style="color:${FACTION_COLOR[reputationRank(pts).id]}">${esc(standingText(pts))}</b>${repBar(pts)}</div>`;
}

const RANK_LABEL: Record<MobRank, string> = { normal: '', rare: tr('Rare'), elite: tr('Élite'), rareElite: tr('Rare élite') };

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  todShown = null;
  duraShown = false;
  tipMember = null;
  targetKey = '';
});
