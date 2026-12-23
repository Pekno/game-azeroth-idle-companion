import { heroFace } from '../render/monsters.ts';
import { sheetsLoading } from '../assets/sheets.ts';
import { classColor, spellById, zoneById } from '../content/index.ts';
import { titleCard, pulse, slideIn } from '../fx/anim.ts';
import { loadDungeonMaps } from '../assets/dungeon-maps.ts';
import { createFog, drawRun, floorName, revealRun } from '../render/dungeon-map.ts';
import { drawArena } from '../render/arena.ts';
import { drawBg } from '../render/bg-scene.ts';
import { Choreo } from '../render/combat.ts';
import { FxDirector, fxRate } from '../render/fx-director.ts';
import { Juice } from '../render/juice.ts';
import { syncSceneSheets } from '../render/sheet.ts';
import { PowerBars } from '../render/power.ts';
import { drawMinimap } from '../render/minimap.ts';
import { Teleport, TP_END, TP_ENTER } from '../render/teleport.ts';
import { newMoves } from '../render/party-moves.ts';
import { TotemField } from '../render/totem-field.ts';
import { newSceneZone, SNAP_MS } from '../render/scene-zone.ts';
import { newWalk } from '../render/walk.ts';
import { ACH_FX_MS } from '../render/ach-fx.ts';
import { DING_MS } from '../render/ding-fx.ts';
import { closeOutingSummary, showOutingSummary } from './outing-summary.ts';
import { showDing } from './ding.ts';
import { POP_MS } from '../render/events.ts';
import { dungeonBackdrop, drawZone, hideFlightMap, lootSpotsNow } from '../render/zone-scene.ts';
import { markTipsSeen, storedTips, clearSaveLost, onSaveLost, ownsSave, writeSave } from '../save/storage.ts';
import { CONFIG } from '../sim/config.ts';
import type { Change, SimEvent } from '../sim/events.ts';
import type { Game } from '../sim/game.ts';
import { beginCatchUp, catchUpBlock, endCatchUp, type OfflineReport } from '../sim/offline.ts';
import { thisWeek } from './raid.ts';
import { money } from '../sim/text.ts';
import { toastAch } from './ach-toast.ts';
import { recordsSince } from '../sim/combat-log.ts';
import { appendChat, appendCombat, initChat } from './chat.ts';
import { formatRecord } from './combat-log.ts';
import { dummyRunning } from '../sim/dummy.ts';
import { initMeter, renderMeter } from './meter.ts';
import { initBuffs, renderBuffs } from './buffs.ts';
import { renderCombo } from './combo.ts';
import { initSpellTips } from './spell-tip.ts';
import { initTalentTips } from './talents.ts';
import { initClock, initClockClick, initMinimapRing, initDurability, initPetTip, initUnitFrame, initUnitTip, renderClock, renderHUD, renderParty, renderPet, renderTarget, renderTracker, syncMinimapArrow, unitBars } from './hud.ts';
import { $, esc } from './kit.ts';
import { bindLoot, hideLoot, renderLoot, updateLootBar } from './loot-window.ts';
import { ROTATION_SLOTS } from '../sim/bar.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { abilityPress, barFrame, dropPick, flashSlot, initMenuBar, MICRO, microDots, placeChat, renderRestCount, revealNext, WINDOWS } from './menubar.ts';
import { aspectOfLine } from '../render/spell-fx.ts';
import { initStanceBar, stanceFrame } from './stancebar.ts';
import { initMinimapTips, renderMapLive } from './map-marks.ts';
import { renderOuting } from './outing.ts';
import { bindGiver, giverGo, renderGiver, updateGiverBar } from './giver.ts';
import { notesOpen } from './notes.ts';
import { closeGameMenu, gameMenuOpen, initGameMenu, toggleGameMenu } from './game-menu.ts';
import { holdOver, readingHold } from './hold.ts';
import { closeTour, tourOpen } from './tour.ts';
import { LESSONS } from './lessons/index.ts';
import { playLesson } from './lessons/play.ts';
import { winShown } from './unlocks.ts';
import { TIP_IDS, type TipId } from '../save/sanitize/tips.ts';
import { closeLesson, newTipState, revealDue, stepTips, TIP_IDLE_CLOSE_MS, TIP_PRESENT_MS, TIP_QUIET_MS, TIP_STILL_MS } from './tips-model.ts';
import { offlineChat, playWithProgress, showOfflineSummary } from './offline.ts';
import { renderPops, showSummary, syncNightPop, syncRolls, updateInviteBar } from './overlays.ts';
import { bindQueueIndicator, renderQueueIndicator, showBgProposal, showProposal, updateBgProposal, updateProposal } from './queue-indicator.ts';
import { renderBgScore } from './bg-hud.ts';
import { hideBgScore, refreshBgScore, showBgScore } from './bg-score.ts';
import { bgMapOpen, bindBgMap, closeBgMap, openBgMap, renderBgMap } from './bg-map.ts';
import { bgChat, locName, bgPrepStep, bgReloadLine } from './bg-model.ts';
import { bindPlates, syncNumbers, syncPlates } from './plates.ts';
import { ranksAt } from '../sim/trainer.ts';
import { legOf, mourning, townNameOf } from '../sim/zone.ts';
import { syncReleasePop } from './release.ts';
import { roadMomentDefault, syncRoadMoment } from './road-moment.ts';
import { formOfSpell, postureSpell } from '../sim/posture.ts';
import { endLife, lifeSignal } from './life.ts';
import { initScreen, onScreenResize } from './screen.ts';
import { updateDummy } from './dummy.ts';
import { renderTown, updateTownBar } from './town.ts';
import { updateTradeBar } from './trade.ts';
import { closeConfirm } from './confirm.ts';
import { closeItemCard, initItemCard } from './item-card.ts';
import { hideTip, placeTip } from './tooltip.ts';
import { heroRank, titled } from '../sim/honor.ts';
import { heroSide } from '../sim/loot-conditions.ts';
import type { App, UiState, ViewState, WinId } from './types.ts';
import { initSheetTips } from './sheet-tips.ts';
import { bindInspect, inspectOpen, refreshInspect } from './inspect.ts';
import { bindProfile, refreshProfile } from './stranger.ts';
import { bindUnitMenu, closeUnitMenu } from './unit-menu.ts';
import { bindDropdowns, closeDropdown, syncDropdown } from './dropdown.ts';
import { bindTradeButtons, renderTradeButtons } from './trade-buttons.ts';
import { bindBagDrag } from './bag-drag.ts';
import { bindWindowClicks, closeAll, closeWin, mapOpts, reflowBag, refreshWins, renderWin, toggleWin } from './windows.ts';

/* Wires the simulation to the DOM: one rAF loop, sim events and change flags → views. */

const ctx = (id: string) => $<HTMLCanvasElement>(id).getContext('2d')!;

/**
 * `fresh`: the hero was just made on the creation screen. `offline`: the report of the catch-up the boot played
 * (ui/offline.ts bootCatchUp), shown as the game starts. `onLogout`: called once the game is torn down (the Game Menu's
 * « Déconnexion »: the loop, the timers and the listeners stopped, the screen put back as the page served it, ui/life.ts).
 */
export function startApp(game: Game, debug: Record<string, unknown> = {}, fresh = false, offline: OfflineReport | null = null, heroId = '', onLogout: () => void = () => undefined): App {
  const ui: UiState = {
    cat: 'dj',
    bgSel: '',
    bgMap: false,
    type: 'random',
    roles: new Set([game.hero.role]),
    sel: new Set(),
    collapsed: false,
    win: null,
    bag: false,
    bagDrag: -1,
    bagRoad: null,
    bagAvail: 0,
    bagLeft: 0,
    mapSel: null,
    mapZoom: false,
    questSel: null,
    questFold: false,
    guildSel: null,
    guildTab: 'roster',
    rankSel: null,
    calMonth: null,
    calDay: null,
    calView: 'day',
    nightAsked: null,
    calForm: { kind: 'raid', raid: '', bg: '', hour: '21:00', repeat: false },
    guildSort: null,
    guildProf: null,
    recruitSel: null,
    recruitSort: null,
    advTab: 'rules',
    charTab: 'doll',
    achTab: 'ach',
    achView: 'sum',
    achStat: 'perso',
    achOpen: null,
    townTab: 'inn',
    runPage: false,
    runPageFor: null,
    tradeCraft: null,
    tradeGuild: false,
    tradeGuildCraft: null,
    tradeCrafter: null,
    giveTo: {},
    petSel: null,
    tradeSel: null,
    tradeFilter: 'all',
    tradeMakeable: false,
    tradeQty: 1,
    tradeView: 'recipes',
    tradeSlot: null,
    lootHidden: null,
    pick: null,
    bookPage: 0,
    totemPage: 0,
    poisonPage: 0,
    bookTab: 'general',
    talentTab: null,
    talentPending: [],
    meterTab: 'dmg',
    meterOpen: true,
    speed: 1,
  };
  const view: ViewState = {
    ding: 0, fx: new FxDirector(), shift: 0, stance: null, aspect: null, achFx: 0, pop: 0, rings: [], fog: null, tp: null, tpEntered: false,
    prevRunMode: null, arenaIn: 0, arenaOut: 0, proposalId: 0, bgProposal: null,
    choreo: new Choreo(), power: new PowerBars(), hover: null, walk: newWalk(), scene: newSceneZone(), totems: new TotemField(), moves: newMoves(), townTab: null, town: { ox: 0, hero: 0, at: -1, goal: null, heroV: 0, oxV: 0, walking: false }, plates: [], impacts: [], presses: [], juice: new Juice(),
  };
  const stored = storedTips(game.content);
  /** The session's tips are off without being saved: `?tips=0`, or an automated browser (every Playwright spec) unless `?tips=1`. */
  const sessionOff = ((): boolean => {
    const q = new URLSearchParams(location.search).get('tips');
    return q === '0' || (q !== '1' && navigator.webdriver === true);
  })();
  const tips = newTipState(stored.seen, stored.off || sessionOff);
  const app: App = {
    game,
    ui,
    view,
    tips,
    send: (c) => {
      const result = game.dispatch(c);
      // A gesture the player made unaided needs no lesson: it counts as seen.
      const known = knownBy.get(c.type)?.filter((id) => !tips.seen.has(id) && tips.open !== id) ?? [];
      for (const id of known) tips.seen.add(id);
      saveTips(known);
      flush();
      return result;
    },
    lesson: (id, opts) => lesson(id, opts),
  };
  /** The lessons a command proves known (ui/lessons/kit.ts `knownBy`). */
  const knownBy = new Map<string, TipId[]>();
  for (const id of TIP_IDS) for (const type of LESSONS[id].knownBy ?? []) knownBy.set(type, [...(knownBy.get(type) ?? []), id]);
  const sc = ctx('sc');
  const mapc = ctx('mapc');
  const mapfl = $('mapfl');
  const tpc = ctx('tp');
  const mm = ctx('mm');
  /** The zone's title card waits for the walk into the zone: the flight landed at the Town, whose window would cut it (issue #34). */
  let titleOnWalk = false;
  /** The zone whose title card played last (a zone's card plays once as the hero comes into it, by the road's border or a trip's arrival), and the road's zone on the last frame (null: the road was not drawn). */
  let titledZone: string | null = null;
  let roadWas: string | null = null;
  let veil: 'prop' | 'summary' | 'offline' | 'elsewhere' | null = null;

  function hideVeil(): void {
    $('veil').hidden = true;
    $('veil').innerHTML = '';
    veil = null;
  }

  /* ---------- the offline catch-up (sim/offline.ts, ui/offline.ts) ---------- */

  /** A catch-up is playing: the frame loop neither advances the game nor drains it, and the keys wait. */
  let busy = false;
  /** Another tab of the game took the save (save/storage.ts claimSave): this one stopped for good. */
  let elsewhere = false;
  /** The game was torn down by a logout: nothing of it runs any more. */
  let stopped = false;
  const timers: ReturnType<typeof setInterval>[] = [];

  /** This tab wrote its last state and stops: the frame loop and the keys, under « Jouer ici » (a reload, which claims the save back). */
  function playedElsewhere(): void {
    elsewhere = true;
    busy = true;
    closeTipsDialog(true);
    hideTip();
    const v = $('veil');
    v.innerHTML = `<div class="prop offl" id="elsewhere"><div class="h" style="text-align:center;font-size:20px">Partie ouverte ailleurs</div><div class="osub">Ton aventure continue dans un autre onglet : celui-ci s’est arrêté pour ne pas écraser ta sauvegarde.</div><div style="display:flex;justify-content:center;margin-top:12px"><button class="btn red" id="playhere">Jouer ici</button></div></div>`;
    v.hidden = false;
    veil = 'elsewhere';
    $('playhere').onclick = () => location.reload();
  }
  /** The last catch-up's report (the debug hook's `offline`). */
  let lastOffline: OfflineReport | null = offline;

  /* ---------- the lessons (ui/lessons/, ui/tips-model.ts, ui/tour.ts) ---------- */

  /** An absence's catch-up and its summary: no lesson meanwhile. */
  let absence = false;
  /** A logout or another tab: the lesson closes without being saved. */
  let tipDiscard = false;
  /** The player's last input and last click (performance.now): a lesson opens by itself only for a present player, and never under a click. */
  let lastInputAt = performance.now();
  let lastDownAt = 0;
  /** The pointer's last move or press: no lesson opens under a pointer on its way somewhere. */
  let lastPointerAt = 0;
  /** Real ms since the lessons' moments were last read: a few times a second, not every frame. */
  let tipsWait = 0;
  const TIPS_EVERY_MS = 150;

  /** Saves the lessons seen (never in a session whose lessons are off by the URL or the browser). */
  function saveTips(ids: readonly TipId[]): void {
    if (!sessionOff && ids.length) markTipsSeen(ids, game.content);
  }
  /** Plays a lesson (ui/lessons/play.ts): by itself the first time, or again from Aide (`replay`). Once over, read or skipped, it is seen. */
  function lesson(id: TipId, opts: { replay?: boolean; after?: () => void } = {}): boolean {
    if (tourOpen()) return false;
    const ok = playLesson(app, id, !!opts.replay, () => {
      if (tipDiscard) return;
      const done = closeLesson(tips);
      if (done) saveTips([done]);
      opts.after?.();
    });
    if (ok) tips.open = id;
    return ok;
  }
  function closeTipsDialog(discard: boolean): void {
    if (!tourOpen()) return;
    tipDiscard = discard;
    closeTour();
    tipDiscard = false;
    if (discard) tips.open = null;
  }
  /** Is anything holding the game's attention (a fight, the loot, a window, a proposal, an absence)? A lesson that waits for a calm moment waits for none of them. */
  function tipsCalm(): boolean {
    return !(
      busy || document.visibilityState === 'hidden' || ui.win || ui.bag || inspectOpen() || game.zone.shop || game.zone.moment || game.zone.invite || game.queue?.phase === 'prop' || game.bgQueue?.phase === 'prop' || !$('lootw').hidden || !$('wGiver').hidden ||
      game.rolls.length || !$('veil').hidden || notesOpen() || gameMenuOpen() || game.mode !== 'zone' || ['come', 'fight', 'die', 'loot'].includes(game.zone.phase) || !!mourning(game)
    );
  }
  /**
   * The lessons' step of a frame. One whose subject is on screen plays at once (the player is looking at it); one whose moment
   * has come waits for a calm moment; then a control unlocked appears, one at a time. An idle one closes.
   */
  function tipsFrame(now: number, rdt: number): void {
    if (tourOpen() && now - lastInputAt > TIP_IDLE_CLOSE_MS) closeTipsDialog(false);
    tipsWait += rdt;
    if (tipsWait < TIPS_EVERY_MS) return;
    const ms = tipsWait;
    tipsWait = 0;
    const idle = busy || absence || stopped || document.visibilityState === 'hidden' || tourOpen() || notesOpen() || gameMenuOpen();
    const present = now - lastInputAt < TIP_PRESENT_MS;
    // (A lesson that came up as a tester reached for « Accepter » took the click: the pointer rests first.)
    const still = now - lastPointerAt > TIP_STILL_MS;
    const calm = !idle && tipsCalm() && still && now - lastDownAt > TIP_QUIET_MS;
    const unseen = tips.off || idle ? [] : TIP_IDS.filter((id) => !tips.seen.has(id));
    if (present && still && unseen.some((id) => !!LESSONS[id].on?.(app) && lesson(id))) return;
    if (stepTips(tips, ms, { calm, present, due: unseen.length > 0 }) && unseen.some((id) => !!LESSONS[id].due?.(app) && lesson(id))) return;
    // With the lessons off a control unlocked is simply there; else it appears glowing and named, away from a lesson.
    if (idle) return;
    if (tips.off) while (revealNext(app, null));
    else if (revealDue(tips, { calm, present })) revealNext(app, () => (tips.sinceReveal = 0));
  }

  /** The summary of an absence, and its one gold line in the chat. */
  function offlineDone(r: OfflineReport): void {
    lastOffline = r;
    appendChat(offlineChat(r, game.content), 'gold');
    showOfflineSummary(app, r, () => {
      hideVeil();
      absence = false;
    });
    veil = 'offline';
  }

  /**
   * A hidden tab came back after `away` ms (the browser stopped the frame loop meanwhile): the live game plays them
   * (sim/offline.ts), with the progress bar, then the summary. Not in a dungeon or a raid (the hidden tab's timer
   * played the run on: only the debug hook asks then).
   */
  async function catchUpNow(away: number): Promise<OfflineReport | null> {
    if (busy) return null;
    flush();
    // Nobody looks at the screen during an absence: its moments are raised and take their default, whatever was left open.
    if (game.zone.covered) game.dispatch({ type: 'screenCovered', on: false });
    const block = catchUpBlock(game, away);
    if (block === 'dungeon') appendChat(['Ton groupe t’a attendu : pas de rattrapage pendant un donjon ou un raid.'], 'faint');
    const run = block ? null : beginCatchUp(game, away, { since: Date.now() - away, weekId: thisWeek() });
    if (!run) return null;
    const zoneWas = game.player.zone;
    busy = true;
    // No lesson until the summary closes.
    absence = true;
    hideTip();
    try {
      await playWithProgress(run);
    } finally {
      busy = elsewhere;
    }
    // Another tab took the save meanwhile, or the player logged out: this one has stopped.
    if (elsewhere || stopped) return null;
    const r = endCatchUp(run);
    // What changed meanwhile re-renders (the events went to the report); the save is written at once. The absence's fights
    // are not read out in the Combat tab.
    flush();
    combatSeq = game.combat.seq;
    $('loc').textContent = locName(game);
    if (game.player.zone !== zoneWas) zoneTitle();
    renderParty(app);
    renderHUD(app);
    renderTracker(app);
    renderRestCount(app);
    writeSave(game, heroId);
    offlineDone(r);
    return r;
  }

  /** The big zone name over the scene, as on arrival in a new place: the sim's zone, or `id` (the road's, crossing a border); once a zone, until another's played. */
  function zoneTitle(id: string = game.player.zone): void {
    const z = zoneById(game.content, id);
    if (!z || id === titledZone) return;
    titledZone = id;
    $('zt').textContent = z.name;
    $('zs').textContent = `Zone · niveau ${z.minLevel}–${z.maxLevel}`;
    titleCard($('zone'));
  }

  function applyChanges(ch: Set<Change>): void {
    if (ch.has('party')) {
      renderParty(app);
      refreshProfile(app);
    }
    if (ch.has('pops')) renderPops(app);
    if (ch.has('inventory')) {
      refreshWins(app);
      renderRestCount(app);
    }
    // (A run's quartermaster page, #516: drawn while the group stands at him, taken away once the run is over.)
    if (ch.has('shop') || (ch.has('inventory') && (game.zone.shop || game.mode === 'dungeon')) || (ch.has('tracker') && game.mode !== 'zone' && !$('wTown').hidden)) renderTown(app);
    // Don't re-render the guild window under the player's typing.
    if (ch.has('guild') && ui.win === 'wGuild' && document.activeElement?.id !== 'gname' && !document.activeElement?.classList.contains('gnote')) renderWin(app, 'wGuild');
    // The raid tab's readiness follows who is online.
    if (ch.has('guild') && ui.win === 'wLfg' && ui.cat === 'raid') renderWin(app, 'wLfg');
    if (ch.has('honor') && ui.win === 'wChar') renderWin(app, 'wChar');
    if (ch.has('lootLog') && ui.win === 'wAdv' && ui.advTab === 'loot') renderWin(app, 'wAdv');
    if (ch.has('achievements') && ui.win === 'wAch') renderWin(app, 'wAch');
    if (ch.has('bg')) { renderQueueIndicator(app); renderBgScore(app); renderBgMap(app); }
    if (ch.has('bg') && ui.win === 'wLfg') renderWin(app, 'wLfg');
    if (ch.has('queue')) {
      renderQueueIndicator(app);
      if (ui.win === 'wLfg') renderWin(app, 'wLfg');
    }
    if ((ch.has('hud') || ch.has('party')) && ui.win === 'wPet') renderWin(app, 'wPet');
    if (ch.has('hud')) {
      renderHUD(app);
      renderTradeButtons(app);
      // The bar's commands and the trainer's lessons: an open spellbook follows.
      if (ui.win === 'wSpell') renderWin(app, 'wSpell');
      // The level raises the points to spend.
      if (ui.win === 'wTalent') renderWin(app, 'wTalent');
    }
    // The talents learned or forgotten: the window and the button's count follow.
    if (ch.has('talents')) {
      microDots(app);
      if (ui.win === 'wTalent') renderWin(app, 'wTalent');
    }
    // The loot window: a pile opened, a row taken, the pile closed.
    if (ch.has('loot')) renderLoot(app);
    if (ch.has('tracker')) {
      renderTracker(app);
      renderBgScore(app);
      renderMeter(app);
    }
    // The quest giver's frames: shown while their event lasts (its pick may change with the gear), hidden after.
    if (ch.has('tracker') || ch.has('inventory')) renderGiver(app);
    if (ch.has('save')) writeSave(game, heroId);
    if (ch.has('tracker') && (ui.win === 'wMap' || ui.win === 'wQuest')) renderWin(app, ui.win);
  }

  function handle(e: SimEvent): void {
    switch (e.type) {
      case 'chat':
        appendChat(e.segs, e.tone, e.cat);
        break;
      case 'bgProposal':
      case 'bgStart':
      case 'bgDeclined':
      case 'bgGates':
      case 'bgAssault':
      case 'bgTaken':
      case 'bgDefended':
      case 'bgNear':
      case 'bgFlagTaken':
      case 'bgFlagDropped':
      case 'bgFlagReturned':
      case 'bgCapture':
      case 'bgEnd': {
        if (e.type === 'bgStart') bgPrepSaid = 2;
        // A night's next match: the last one's score board goes.
        if (e.type === 'bgStart' && e.night !== undefined) hideBgScore();
        if (e.type === 'bgStart') {
          // The match's name over the minimap, as a dungeon's (the zone's comes back with the end).
          $('loc').textContent = locName(game);
          openBgMap(app);
        }
        if (e.type === 'bgEnd') {
          closeBgMap(app);
          $('loc').textContent = locName(game);
          if (e.quit) hideBgScore();
          else showBgScore(app, e.view, true);
        }
        const line = bgChat(e, game);
        if (line) appendChat([line], 'gold');
        break;
      }
      case 'questItem':
        // A gathering's things burst as they are picked (render/events.ts): no pop over them.
        if (e.by !== 'object') view.pop = POP_MS;
        break;
      case 'questOffer':
      case 'questTurnIn':
        renderGiver(app);
        break;
      case 'outingEnd':
        // Not on the return from an absence: its events went to the report (ui/offline.ts says the same by cause).
        if (!absence && !busy) showOutingSummary(game, e);
        break;
      case 'levelUp':
        view.ding = DING_MS;
        showDing(e.level, e.gains, game.player.cls, ranksAt(game, e.level));
        break;
      case 'achievement':
        toastAch(app, e.id);
        view.achFx = ACH_FX_MS;
        break;
      case 'discover': {
        // The subzone's name on the title card, unless a card is playing (a zone's, the Town's).
        const area = zoneById(game.content, e.zone)?.areas.find((a) => a.id === e.area);
        const card = $('zone');
        if (area && !card.getAnimations().some((a) => a.playState === 'running')) {
          $('zt').textContent = area.name;
          $('zs').textContent = 'Zone découverte';
          titleCard(card);
        }
        break;
      }
      case 'cast':
      case 'posture':
        // A posture cast begins or lands: an open spellbook follows (its buttons say pending, running, active); the hero
        // flashes as they shift. A cast on the road presses its line's slot, as a fight's casts do (an instant has no bar).
        if (e.type === 'posture') {
          view.shift = 220;
          // A warrior's stance: its icon over the hero as they take it (the zone scene plays it).
          const form = e.line ? formOfSpell(postureSpell(game, e.line)) : null;
          view.stance = form === 'battle' || form === 'defensive' || form === 'berserker' ? form : null;
          // A hunter's aspect: its animal over the hero (the same pop).
          view.aspect = aspectOfLine(e.line);
        }
        if (e.type === 'cast') {
          const line = spellById(game.content, e.spell).line;
          const slot = barViewOf(game).cells.findIndex((c) => c.line.line === line);
          if (slot >= 0) flashSlot(slot);
        }
        if (ui.win === 'wSpell') renderWin(app, 'wSpell');
        break;
      case 'rest':
        abilityPress(ROTATION_SLOTS, 4000);
        break;
      case 'inn':
        if (e.leg === 'stay') {
          // The night's town's name, under it the night's rest.
          const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
          $('zt').textContent = big(townNameOf(game));
          $('zs').textContent = 'Une nuit de repos';
          titleCard($('zone'));
          abilityPress(ROTATION_SLOTS, CONFIG.zone.inn.stayMs / ui.speed);
        }
        break;
      case 'errands':
        // The night's money, in short, under the Town's name, when the window stays shut (else it carries the receipt).
        if (!game.zone.shop) {
          const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
          const red = (s: string) => `<span style="color:#ff9a7a">${esc(s)}</span>`;
          const parts = [
            e.sold.n ? esc(`butin +${money(e.sold.copper)}`) : '',
            e.spent ? esc(`provisions −${money(e.spent)}`) : '',
            e.repaired ? esc(`forge −${money(e.repaired)}`) : '',
            e.trained ? esc(`sorts −${money(e.trainSpent)}`) : '',
            e.short ? red('provisions manquantes') : '',
            e.repairShort ? red('réparations impayées') : '',
            e.trainShort ? red('sorts non appris') : '',
          ].filter(Boolean);
          if (parts.length) $('zs').innerHTML = [esc(big(townNameOf(game))), ...parts].join(' · ');
        }
        break;
      case 'queueFilled':
        pulse($('qpill'));
        break;
      case 'teleport': {
        closeAll(app);
        hideVeil();
        // A dungeon's proposal, or a raid (started at once: its run is there already).
        const d = game.queue?.final?.dungeon ?? game.run?.dungeon;
        $('zt').textContent = d?.name ?? '';
        $('zs').textContent = d ? `${game.run?.raid ? `Raid de ${game.run.raid.size}` : (d.size ?? 5) > 5 ? `Donjon (${d.size})` : 'Donjon'} · niveau ${d.minLevel}–${d.maxLevel}` : '';
        view.tp = new Teleport(e.classes.map((c) => classColor(game.content, c)));
        view.tpEntered = false;
        $('tp').hidden = false;
        break;
      }
      case 'enterDungeon': {
        const r = game.run!;
        $('party').innerHTML = '';
        $('loc').textContent = r.dungeon.name;
        $('mapf').hidden = false;
        view.fog = createFog(r.map.floors.length, r.f);
        revealRun(view.fog, r);
        // The floors' pictures load with the run: the map draws without one still on its way (assets/dungeon-maps.ts).
        void loadDungeonMaps(r.map.floors.map((fl) => fl.map));
        view.prevRunMode = null;
        view.arenaOut = 0;
        renderTracker(app);
        break;
      }
      case 'arrived': {
        const el = document.getElementById(`pf${e.index}`);
        if (el) slideIn(el);
        const start = game.run?.map.route[0];
        if (start) view.rings.push({ x: start.x, y: start.y, f: start.f, t: 0 });
        break;
      }
      case 'summary':
        showSummary(app, e.kind);
        veil = 'summary';
        break;
      case 'travel':
        // The trip sets off (a master’s icon on the map, or the auto-travel between two steps): the world map closes if it is the
        // window open (the others stay), and the tracker names the flight's leg (sim zone.ts travelLegOf).
        if (ui.win === 'wMap') closeWin(app, 'wMap');
        renderTracker(app);
        break;
      case 'arrivedZone':
        // In the new zone: the flight has landed at its Town (the Town window opens a moment later and would cancel the
        // title card: it waits for the walk into the zone, `frame`), or a trip asked in a dungeon was done at once on the way
        // back (sim zone.ts landing, arrive): no Town window, the card plays now.
        $('loc').textContent = game.zoneDef().name;
        if (game.zone.travel) titleOnWalk = true;
        else zoneTitle();
        renderTracker(app);
        if (ui.win === 'wMap') renderWin(app, 'wMap');
        break;
      case 'guildFounded': {
        // The charter is signed: the guild window opens on its name, to give it one (the content's default stays otherwise).
        if (ui.win !== 'wGuild') toggleWin(app, 'wGuild');
        else renderWin(app, 'wGuild');
        const gn = document.getElementById('gname') as HTMLInputElement | null;
        if (gn) {
          gn.focus();
          gn.select();
        }
        appendChat(['Ta guilde est fondée : donne-lui un nom dans la fenêtre de guilde (O).'], 'guild', 'guild');
        break;
      }
      case 'backToZone':
        hideVeil();
        $('mapf').hidden = true;
        $('loc').textContent = game.zoneDef().name;
        $('zone').getAnimations().forEach((a) => a.cancel());
        view.fog = null;
        renderHUD(app);
        renderTracker(app);
        break;
    }
  }

  /** Brings the views up to date with everything the sim did since the last flush. */
  function flush(): void {
    const changes = game.takeChanges();
    const events = game.takeEvents();
    applyChanges(changes);
    events.forEach(handle);
  }

  function syncProposal(): void {
    const q = game.queue;
    const visible = !!q && q.phase === 'prop' && !q.autoAccepted;
    const bq = game.bgQueue;
    const bgVisible = !visible && !!bq && bq.phase === 'prop' && !bq.accepted;
    if (visible && view.proposalId !== q.proposalId) {
      view.proposalId = q.proposalId;
      view.bgProposal = null;
      showProposal(app);
      veil = 'prop';
    } else if (visible) updateProposal(app);
    else if (bgVisible) {
      if (view.bgProposal !== bq) {
        view.bgProposal = bq;
        view.proposalId = 0;
        showBgProposal(app);
        veil = 'prop';
      } else updateBgProposal(app);
    } else if (veil === 'prop') {
      hideVeil();
      view.proposalId = 0;
      view.bgProposal = null;
    }
  }

  function dungeonView(now: number): void {
    const r = game.run;
    if (game.mode !== 'dungeon' || !r || !view.fog) return;
    revealRun(view.fog, r);
    drawRun(mapc, game, r, view.fog, view.rings, now);
    const name = floorName(r);
    if (mapfl.textContent !== name) mapfl.textContent = name;
  }

  /** How long the dungeon's fight stays on screen after a win (the last one falls), and its fade in, in real ms at ×1: faster at higher speeds, like the fight. */
  const ARENA_OUT = 500;
  const ARENA_IN = 250;
  const arenaMs = (ms: number) => Math.max(40, ms / ui.speed);

  /**
   * Is the dungeon in side view? During a fight and a wipe, and a moment after a win; the map's
   * frame steps aside meanwhile (the minimap keeps the map).
   */
  function arenaView(now: number): boolean {
    const r = game.run;
    if (game.mode !== 'dungeon' || !r) return false;
    if (r.mode !== view.prevRunMode) {
      // (A raid's next pull of the node follows in the same scene: no fade.)
      if ((r.mode === 'fight' && !(r.raid && view.prevRunMode === 'wait')) || (r.mode === 'rest' && view.prevRunMode !== 'dead' && view.prevRunMode !== 'fight')) view.arenaIn = now;
      else if ((view.prevRunMode === 'fight' || view.prevRunMode === 'rest') && r.mode !== 'dead' && r.mode !== 'rest' && r.mode !== 'fight') view.arenaOut = now + arenaMs(ARENA_OUT);
      view.prevRunMode = r.mode;
    }
    // The hero's share of the fight waits in the loot window: its fallen stay on screen (they sparkle, and a right click on one
    // opens the window again: ui/loot-window.ts); the map comes back once the pile is closed.
    if (r.mode === 'loot' && r.fight && game.loot) view.arenaOut = now + arenaMs(ARENA_OUT);
    // Between two pulls of a raid's pack the fight stays on screen: the map comes back when the node is cleared.
    const pulls = !!r.raid && (r.mode === 'wait' || r.mode === 'loot') && r.fight?.node.t === 'pack' && !r.fight.node.cleared;
    const on = !!r.fight && (r.mode === 'fight' || r.mode === 'dead' || r.mode === 'rest' || pulls || now < view.arenaOut);
    const mapf = $('mapf');
    if (mapf.hidden !== on) mapf.hidden = on;
    return on;
  }

  /** The hero's spells light up on the bar as they land in the scene. */
  function heroBlows(): void {
    // The presses come from the records (the sweep is the engine's cooldowns: ui/menubar.ts barFrame).
    for (const b of view.impacts) if (b.slot !== null) abilityPress(b.slot, 1200 / ui.speed);
    for (const i of view.presses) flashSlot(i);
  }

  function teleportView(rdt: number): void {
    const tp = view.tp;
    if (!tp) return;
    tp.t += rdt;
    if (tp.t >= TP_ENTER && !view.tpEntered) {
      view.tpEntered = true;
      // A raid is in already (startRaid); a dungeon waits for the teleport.
      if (game.queue?.phase === 'go') app.send({ type: 'enterDungeon' });
    }
    tp.draw(tpc);
    if (tp.t >= TP_END) {
      $('tp').hidden = true;
      titleCard($('zone'));
      view.tp = null;
    }
  }

  /* ---------- the clock: the sim follows real time, not the frames ---------- */

  /** Game ms per call to game.advance, under its cap of ticks a call: a longer stretch is played in several. */
  const ADVANCE_MS = 5_000;
  /**
   * The real ms one play covers at most: a frame's, or the hidden tab's timer's, which the browser wakes once a minute
   * at worst. Beyond, the time is dropped (a computer asleep with the page in view).
   */
  const PLAY_MAX_MS = 5 * 60_000;
  /** Where the sim's clock stands (performance.now). */
  let simAt = performance.now();

  /**
   * Plays the real time since the sim last played, at the game's speed, and returns the game ms played: a window in
   * the background may get few frames, and each plays all the time since the last. Nothing while a catch-up plays or
   * the player reads: that time is dropped, the game holds.
   */
  /** Is a window the player opened, or a veil, over the screen? A « Sur la route » frame has no place over one. */
  function screenCovered(): boolean {
    return !!ui.win || ui.bag || inspectOpen() || !$('veil').hidden || notesOpen() || gameMenuOpen();
  }
  /** Tells the sim when the screen gets covered or clear (only on a change; not at the innkeeper's, where any command restarts his countdown and no moment is raised). */
  function syncCovered(): void {
    const on = screenCovered();
    if (on !== game.zone.covered && !game.zone.shop) game.dispatch({ type: 'screenCovered', on });
  }

  function play(now: number, reading: boolean): number {
    const real = Math.min(PLAY_MAX_MS, Math.max(0, now - simAt));
    simAt = Math.max(simAt, now);
    if (busy) return 0;
    const ms = reading ? 0 : real * ui.speed;
    // The events drained after each stretch: the sim keeps only its last MAX_EVENTS.
    let left = ms;
    syncCovered();
    do {
      const step = Math.min(left, ADVANCE_MS);
      game.advance(step);
      flush();
      // (The stretch may have put a veil up, a battleground's score board: the next one knows.)
      syncCovered();
      left -= step;
    } while (left > 0);
    return ms;
  }

  /** The combat ring read up to: the Combat tab takes the records after it, each frame (the choreography reads the ring on its own). */
  let combatSeq = game.combat.seq;
  function pumpCombat(): void {
    const fresh = recordsSince(game.combat, combatSeq);
    combatSeq = game.combat.seq;
    const ctx = { content: game.content, names: game.combat.names };
    for (const r of fresh) {
      const line = formatRecord(ctx, r);
      if (line) appendCombat(line);
    }
  }

  let last = performance.now();
  let slow = 0;
  let partySeat: object | null = null;
  /** The preparation's countdown lines already written: 2 the start's, 1 the minute's, 0 the 30 seconds'. */
  let bgPrepSaid = 2;
  let walkHold = 0;
  let wasWalking = false;
  function frame(now: number): void {
    if (elsewhere || stopped) return;
    // The zone the road drew this frame (null when another scene, or no scene, was drawn).
    let roadZone: string | null = null;
    // The animations' step, capped so a long gap doesn't jump them (the sim plays all of it).
    const rdt = Math.min(50, now - last);
    last = now;
    // The sheets of the scene to come (a trip, a proposal, a run) start loading before it is drawn.
    syncSceneSheets(game);
    // The card of a zone reached by flight: as the group walks out of the Town into it (or at once if the trip ended otherwise).
    if (titleOnWalk && (!game.zone.travel || legOf(game)?.leg === 'back')) {
      titleOnWalk = false;
      zoneTitle();
    }
    // The pointer moving over a window whose time runs (ui/hold.ts): the player reads, the game holds (« lecture » on the speed line).
    const reading = readingHold();
    if ($('reading').hidden === reading) $('reading').hidden = !reading;
    // A lesson holds the game the same way (ui/tour.ts): the time is dropped, never caught up.
    const tipHeld = tourOpen();
    if ($('tipHold').hidden === tipHeld) $('tipHold').hidden = !tipHeld;
    const dt = play(now, reading || tipHeld);
    tipsFrame(now, rdt);
    pumpCombat();
    view.shift = Math.max(0, view.shift - dt);
    view.achFx = Math.max(0, view.achFx - rdt);
    // The effects live on their own clock: real ms at the game's speed, up to ×2 (0 when the game is frozen).
    view.fx.feed(rdt, ui.speed);
    view.ding = Math.max(0, view.ding - rdt * fxRate(ui.speed));
    view.pop = Math.max(0, view.pop - dt);
    view.rings = view.rings.filter((r) => (r.t += dt) < 420);
    view.juice.update(rdt);
    const arena = arenaView(now);
    if (game.mode === 'zone' || game.mode === 'bg' || arena) {
      // A hitstop holds the last frame still; the sim runs on, and the next frame catches up.
      if (view.juice.hold > 0) {
        view.impacts.length = 0;
        view.presses.length = 0;
      }
      else {
        const [sx, sy] = view.juice.offset();
        sc.setTransform(1, 0, 0, 1, sx, sy);
        if (game.mode === 'zone') {
          // The street stays at the training dummy while its fight runs, whatever page the window shows.
          // (The quartermaster has no spot in the street yet: his tab picks nobody.)
          view.townTab = game.zone.shop ? (dummyRunning(game) ? 'dummy' : ui.townTab) : null;
          drawZone(sc, game, now, view);
          // The road's zone (render/scene-zone.ts): the zone under the hero, not the sim's until the trip lands, while the road is the scene (the Town, the inn and
          // the flight's map keep what the sim's events set). The minimap's name and picture follow it, and a border crossed plays the zone's title card.
          roadZone = now - view.scene.seen <= SNAP_MS ? view.scene.zone : null;
          const shown = roadZone ? zoneById(game.content, roadZone)?.name : null;
          if (shown && $('loc').textContent !== shown) $('loc').textContent = shown;
          // (A trip's own destination has its card on the walk out of its Town, `titleOnWalk`: never under the Town's window.)
          if (roadZone && roadWas && roadZone !== roadWas && roadZone !== game.zone.travel?.to) zoneTitle(roadZone);
        }
        else if (game.mode === 'bg') {
          // A match: the hero's fight or his walk on the battleground's zone (render/bg-scene.ts); the map window is the match's other view.
          hideFlightMap();
          drawBg(sc, game, now, view);
        }
        else {
          hideFlightMap();
          const r = game.run!;
          const after = r.mode === 'fight' || r.mode === 'dead' || r.mode === 'rest' ? 0 : Math.min(1, 1 - (view.arenaOut - now) / arenaMs(ARENA_OUT));
          drawArena(sc, game, r, now, view, { fadeIn: Math.min(1, (now - view.arenaIn) / arenaMs(ARENA_IN)), after });
        }
        view.juice.add(view.impacts);
        sc.setTransform(1, 0, 0, 1, 0, 0);
      }
    } else {
      hideFlightMap();
      sc.drawImage(dungeonBackdrop(), 0, 0);
      view.plates.length = 0;
      view.impacts.length = 0;
      view.presses.length = 0;
      view.choreo.idle();
    }
    syncPlates(view.plates);
    // The numbers go over the names.
    const fight = game.mode === 'zone' || game.mode === 'bg' || arena;
    syncNumbers(fight ? view.juice.numbers() : []);
    // Rage and energy follow the blows that just landed.
    view.power.step(game);
    heroBlows();
    barFrame(app);
    stanceFrame(app);
    dungeonView(now);
    drawMinimap(mm, game, view.fog, roadZone);
    roadWas = roadZone;
    syncMinimapArrow();
    syncRolls(app);
    teleportView(rdt);
    // A match's party column is the hero's side as a raid: drawn when a match begins and again when it ends.
    const seat = game.mode === 'bg' ? (game.match ?? null) : null;
    if (seat !== partySeat) {
      partySeat = seat;
      renderParty(app);
    }
    unitBars(app);
    renderPet(app);
    renderTarget(app);
    renderBuffs(app);
    renderCombo(app);
    renderOuting(app, now);
    renderMapLive(app);
    syncProposal();
    updateInviteBar(app);
    updateLootBar(app);
    updateTownBar(app);
    updateTradeBar(app);
    updateGiverBar(app);
    slow += rdt;
    if (slow > 250) {
      slow = 0;
      // The Town's walk to a tab can outlast the window's idle countdown (game time, shorter at ×4): the walk counts as the player's action,
      // sent once a second of real time, and once more on arrival so the full countdown restarts there.
      const walking = view.town.walking;
      walkHold += 250;
      if (game.zone.shop && !reading && ((walking && walkHold >= 1000) || (wasWalking && !walking))) {
        app.send({ type: 'shopTouch' });
        walkHold = 0;
      }
      wasWalking = walking;
      renderHUD(app);
      reflowBag(app);
      refreshInspect(app);
      refreshProfile(app);
      renderTracker(app);
      renderMeter(app);
      renderBgMap(app);
      // The score lines follow the match's clock (the gates' countdown, the resources), which no change flag announces.
      renderBgScore(app);
      refreshBgScore(app);
      renderBgScore(app);
      const prep = bgPrepStep(game, bgPrepSaid);
      bgPrepSaid = prep.said;
      if (prep.line) appendChat([prep.line], 'gold');
      updateDummy(app);
      renderClock(app);
      syncNightPop(app);
      syncDropdown();
      syncReleasePop(app);
      syncRoadMoment(app);
      if (game.queue || game.bgQueue) renderQueueIndicator(app);
      if (ui.win === 'wLfg' && game.player.deserterMs > 0) renderWin(app, 'wLfg');
      if (ui.win === 'wLfg' && ui.cat === 'bg' && game.player.bg.deserterMs > 0) renderWin(app, 'wLfg');
    }
    requestAnimationFrame(frame);
  }

  /**
   * The Game Menu's « Déconnexion » (the hero is saved by then): the loop and the timers stop, another tab's claim no longer
   * writes this game over the save, the screen is put back as the page served it and the modules forget (ui/life.ts), then
   * the caller shows the character select. No page reload.
   */
  function logout(): void {
    if (stopped) return;
    stopped = true;
    busy = true;
    for (const t of timers) clearInterval(t);
    clearSaveLost();
    closeTipsDialog(true);
    hideTip();
    endLife($('screen'));
    delete (window as unknown as { __ga?: unknown }).__ga;
    onLogout();
  }

  /* ---------- boot ---------- */
  initScreen();
  onScreenResize(() => reflowBag(app, true));
  initChat();
  initMeter(app);
  initMenuBar(app, offline?.level.from ?? null);
  bindTradeButtons(app);
  renderTradeButtons(app);
  initStanceBar(app);
  initUnitFrame();
  initBuffs();
  initClock();
  initClockClick(app);
  initMinimapRing();
  bindWindowClicks(app);
  bindBagDrag(app);
  bindInspect(app);
  bindProfile(app);
  bindBgMap(app);
  initSheetTips();
  bindUnitMenu(app);
  bindDropdowns();
  bindQueueIndicator(app);
  bindPlates(app);
  initDurability(app, () => toggleWin(app, 'wChar'));
  bindLoot(app);
  bindGiver(app);
  initGameMenu(app, heroId, logout);
  // The Town window's countdown holds under the pointer too (every action starts it over anyway).
  // (The training dummy's fight runs against the sim's clock: the hold would stop it under the pointer.)
  holdOver($('wTown'), () => game.mode === 'zone' && !!game.zone.shop && !dummyRunning(game));
  initUnitTip(app);
  initPetTip(app);
  initSpellTips(app);
  initTalentTips(app, () => renderWin(app, 'wTalent'));
  initItemCard(app);
  $('mm').addEventListener('click', () => toggleWin(app, 'wMap', undefined, mapOpts(app, 'wMap')));
  initMinimapTips(app);
  const signal = lifeSignal();
  const present = (): void => {
    lastInputAt = performance.now();
  };
  addEventListener('pointerdown', () => {
    present();
    lastDownAt = lastPointerAt = performance.now();
  }, { signal, capture: true });
  addEventListener('keydown', present, { signal, capture: true });
  addEventListener('pointermove', (e) => {
    if (!e.movementX && !e.movementY) return;
    present();
    lastPointerAt = performance.now();
  }, { signal, capture: true });
  document.addEventListener('keydown', (e) => {
    if (busy) return;
    const tag = (e.target as Element | null)?.tagName;
    // Typing in a field isn't a shortcut.
    if (tag === 'INPUT') return;
    // The Game Menu is modal: Escape closes it, nothing else answers meanwhile.
    if (gameMenuOpen()) {
      if (e.key === 'Escape') closeGameMenu();
      return;
    }
    // The client's question goes first (« Non »), then an item's card, over whatever it was opened from.
    if (e.key === 'Escape' && (closeDropdown() || closeConfirm() || closeUnitMenu() || closeItemCard())) return;
    // (A window over the frame is what Escape closes first.)
    if (e.key === 'Escape' && !screenCovered() && roadMomentDefault(app)) return;
    if (e.key === 'Escape' && closeOutingSummary()) return;
    if (e.key === 'Escape') {
      // As in the client, Escape closes whatever is open, and with nothing open it opens the Game Menu. A prompt on the
      // veil (a dungeon proposal, a summary) is answered by its own buttons: Escape leaves it be.
      const open = !!ui.win || ui.bag || inspectOpen() || bgMapOpen(app) || !!ui.pick || !!game.zone.shop || !$('wGiver').hidden || !$('lootw').hidden;
      if (!open) {
        if ($('veil').hidden) toggleGameMenu();
        return;
      }
      // Escape leaves the Town too, and hides the loot window (a right click on what sparkles brings it back); the quest giver's frame
      // accepts, or completes (its only way forward).
      if (game.zone.shop) app.send({ type: 'closeShop' });
      giverGo(app);
      hideLoot(app);
      dropPick(app);
      return closeAll(app);
    }
    // P is the spellbook's old key: it stays an alias of K.
    const key = e.key.toLowerCase() === 'p' ? 'k' : e.key.toLowerCase();
    const m = WINDOWS.find((x) => x[2].toLowerCase() === key);
    if (m && !e.ctrlKey && !e.metaKey && !e.altKey) toggleWin(app, m[0], undefined, mapOpts(app, m[0]));
  }, { signal });
  document.querySelectorAll<HTMLButtonElement>('#speed button').forEach((b) =>
    b.addEventListener('click', () => {
      ui.speed = Number(b.dataset.s);
      document.querySelectorAll('#speed button').forEach((x) => x.classList.toggle('on', x === b));
    }),
  );
  const saveNow = () => writeSave(game, heroId);
  addEventListener('pagehide', saveNow, { signal });
  // Another tab of the game booted: this one hands the save over (its last write) and stops.
  onSaveLost(() => {
    saveNow();
    playedElsewhere();
  });
  // A hidden tab gets no frames. In the zone its game stands still: back in view, the time it was away is caught up,
  // or under a minute played by the first frame. A run, which the catch-up doesn't play, goes on meanwhile (below):
  // the group doesn't wait for a player who looks elsewhere.
  const inRun = () => game.mode === 'dungeon' || game.mode === 'bg' || game.queue?.phase === 'go' || (game.bgQueue?.phase === 'prop');
  /** When the zone's absence began (Date.now): 0 in view, or in a run. */
  let hiddenAt = document.visibilityState === 'hidden' && !inRun() ? Date.now() : 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      closeTipsDialog(false);
      // A tab nobody watches never waits for the countdown (journaled, as a click would be).
      if (mourning(game)?.kind === 'release') app.send({ type: 'releaseSpirit' });
      saveNow();
      hiddenAt = inRun() ? 0 : Date.now();
      return;
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (away < CONFIG.offline.minMs) return;
    // The catch-up plays the absence: the frames don't play it again.
    simAt = performance.now();
    void catchUpNow(away);
  }, { signal });
  // The run in a hidden tab: a timer plays it (the browser wakes it once a second, once a minute after a while), and
  // the teleport nobody watches is skipped: the hero goes in at once, as headless.
  let nightRun = false;
  timers.push(setInterval(() => {
    if (document.visibilityState !== 'hidden' || hiddenAt || busy) return;
    nightRun = inRun() && game.match?.night !== undefined;
    if (game.queue?.phase === 'go') {
      view.tp = null;
      $('tp').hidden = true;
      app.send({ type: 'enterDungeon' });
    }
    if (mourning(game)?.kind === 'release') app.send({ type: 'releaseSpirit' });
    play(performance.now(), tourOpen());
    // A night's match that ended in a hidden tab starts the absence: the rest of the window is caught up on return.
    if (nightRun && !inRun()) hiddenAt = Date.now();
  }, 1000));

  const content = game.content;
  const p = game.player;
  const col = classColor(content, p.cls);
  $<HTMLImageElement>('upor').src = heroFace(content, p);
  $('uname').textContent = p.name;
  $('uname').style.color = col;
  // The rank's title, as the tooltip of the hero's name (none without a rank).
  const uname = $('uname');
  uname.addEventListener('mouseover', () => {
    const rank = heroRank(game.player);
    if (rank > 0) placeTip(`<b>${esc(titled(heroSide(game), rank, game.player.name))}</b>`, uname);
  });
  uname.addEventListener('mouseout', hideTip);
  const zone = game.zoneDef();
  $('loc').textContent = zone.name;
  // A hero loaded in his zone has its card behind him: the next one plays at a border or an arrival.
  if (!fresh) titledZone = zone.id;
  placeChat();
  flush();
  renderParty(app);
  renderHUD(app);
  renderTracker(app);
  renderRestCount(app);
  drawMinimap(mm, game, null);
  syncMinimapArrow();
  renderClock(app);
  const who = `${p.name}, ${game.hero.clsName.toLowerCase()} ${game.hero.raceName.toLowerCase()}`;
  if (fresh) {
    appendChat([`Bienvenue, ${p.name} ! Ton aventure commence ici : ${zone.name}.`], 'gold');
    zoneTitle();
  } else appendChat([p.runs ? `Bon retour, ${p.name} ! Tu reprends tes quêtes : ${zone.name}.` : `${who}, en quête : ${zone.name}.`], 'faint');
  const reload = bgReloadLine(game);
  if (reload) appendChat([reload], 'gold');
  // The line names only the buttons that are there (ui/unlocks.ts).
  const menu = MICRO.filter(([id, , key]) => id !== 'menu' && key && winShown(game, id, tips)).map(([, label, key]) => `${label} (${key})`);
  appendChat([`Le menu à droite de la barre d’action ouvre tes fenêtres : ${menu.join(', ')} ; le sac (B) est tout à droite. Le bouton Aide explique le reste.`], 'faint');

  // Debug hook, same surface as the prototype's plus the game object.
  (window as unknown as { __ga: unknown }).__ga = {
    game,
    get P() {
      return game.player;
    },
    UI: ui,
    /** View state (the road walked: `view.walk`). */
    view,
    get S() {
      return game.queue;
    },
    get RUN() {
      return game.run;
    },
    setSpeed: (v: number) => {
      ui.speed = v;
    },
    /** How many baked sheets are loading (assets/sheets.ts); the e2e waits for 0. */
    sheets: sheetsLoading,
    toggleWin: (id: WinId) => toggleWin(app, id),
    /** The last offline catch-up's report (sim/offline.ts OfflineReport), null before any. */
    get offline() {
      return lastOffline;
    },
    /** Catches up `ms` of absence on the live game, as a hidden tab coming back does. */
    catchUp: (ms: number) => catchUpNow(ms),
    /** Plays a lesson on demand, as Aide replays it (the e2e). */
    lesson: (id: TipId, replay = true) => lesson(id, { replay }),
    /** The lessons' scheduler, and whether it finds the game calm and the player present. */
    tips,
    tipsWhy: () => ({ calm: tipsCalm(), present: performance.now() - lastInputAt < TIP_PRESENT_MS }),
    /** What sparkles on the road this frame, in the scene's pixels (the e2e's right click on a body). */
    lootSpots: lootSpotsNow,
    /** Dev only (the native-resolution UI trial, assets/native.ts): stores the look and reloads into it; a build ignores it. */
    ...debug,
  };

  // The wall clock for the achievements' dates (the sim never reads it): at boot, then every minute.
  app.send({ type: 'clock', now: Date.now() });
  app.send({ type: 'week', weekId: thisWeek() });
  // The honor week turns with the raid's (a no-op while the id is the same).
  let weekSeen = thisWeek();
  timers.push(
    setInterval(() => {
      app.send({ type: 'clock', now: Date.now() });
      if (thisWeek() !== weekSeen) {
        weekSeen = thisWeek();
        app.send({ type: 'week', weekId: weekSeen });
      }
    }, 60_000),
  );
  if (offline) offlineDone(offline);
  // Taken by another tab while this one booted (the world loading, the creation screen): it never plays.
  if (!ownsSave()) playedElsewhere();
  requestAnimationFrame(frame);
  return app;
}
