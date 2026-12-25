import type { TipState } from './tips-model.ts';
import type { TipId } from '../save/sanitize/tips.ts';
import type { BookTab } from './spellbook-model.ts';
import type { SortState } from './sort.ts';
import type { CraftId, QuestDef } from '../content/types.ts';
import type { Category } from '../sim/crafting.ts';
import type { Plate } from '../render/actor.ts';
import type { Choreo, Impact } from '../render/combat.ts';
import type { Ring, Fog } from '../render/dungeon-map.ts';
import type { FxDirector } from '../render/fx-director.ts';
import type { TownView } from '../render/inn-scene.ts';
import type { SceneZoneView } from '../render/scene-zone.ts';
import type { Juice } from '../render/juice.ts';
import type { PartyMoves } from '../render/party-moves.ts';
import type { PowerBars } from '../render/power.ts';
import type { Aspect, Stance } from '../render/spell-fx.ts';
import type { Teleport } from '../render/teleport.ts';
import type { WalkView } from '../render/walk.ts';
import type { TotemField } from '../render/totem-field.ts';
import type { Command } from '../sim/commands.ts';
import type { Game } from '../sim/game.ts';
import type { RunMode } from '../sim/run.ts';
import type { RoadCell } from '../sim/road.ts';
import type { Role, SlotKey } from '../sim/types.ts';
import type { QuestPlan, TownPage } from '../sim/zone.ts';

/** The Aventure window's tabs: the standing rules, the loot history. */
export type AdvTab = 'rules' | 'loot';
/** The character window's tab: the paper doll, or the honor panel. */
export type CharTab = 'doll' | 'honor' | 'reputation';
/** The achievements window's tabs (Guilde is greyed: the guild's achievements are not in the game). */
export type AchTab = 'ach' | 'stats';
/** What its left panel shows: the summary, a category, or one of exploration's continents (« Exploration » opens the first). */
export type AchView = 'sum' | 'general' | 'quests' | 'ek' | 'kalimdor' | 'dungeons' | 'reputation' | 'pvp';
/** The windows: the micro menu's (and the bag strip's), the Aventure window (A, the outing bar), the Fabrication window (T, the minimap's profession buttons). */
export type WinId = 'wChar' | 'wQuest' | 'wGuild' | 'wLfg' | 'wBag' | 'wMap' | 'wAch' | 'wAdv' | 'wSpell' | 'wTalent' | 'wTrade' | 'wHelp' | 'wPet' | 'wGoal';

/** The Town window's tabs: the innkeeper, the blacksmith, the goods vendor (« Fournitures »: the bags), the guild registrar (« Registre »), the faction's emissary, the stables, the class trainer, the professions'. */
export type TownTab = TownPage;

/** UI-only state: open windows and the finder form. Never saved, never read by the sim. */
/** The guild roster's columns a header sorts by. */
export type GuildSortCol = 'name' | 'cls' | 'level' | 'gs' | 'mastery' | 'loyalty';
export type GuildSort = SortState<GuildSortCol>;
/** The « Recrutement » tab's columns a header sorts by (the mastery stays « ? » there, so it has no sort). */
export type RecruitSortCol = 'name' | 'cls' | 'level' | 'gs';
export type RecruitSort = SortState<RecruitSortCol>;

export interface UiState {
  cat: 'dj' | 'raid' | 'bg';
  /** The battleground the finder's third tab has selected (its id; '' for the first). */
  bgSel: string;
  /** The battleground's map window is open (ui/bg-map.ts: its own element, not a `WinId`). */
  bgMap: boolean;
  type: 'random' | 'specific';
  roles: Set<Role>;
  /** Selected dungeon ids for "Donjons spécifiques". */
  sel: Set<string>;
  collapsed: boolean;
  win: Exclude<WinId, 'wBag'> | null;
  bag: boolean;
  /** The cell of the bag's item being dragged (ui/bag-drag.ts), -1: none; its icon is dimmed while the pointer carries it. */
  bagDrag: number;
  /** The bag's stone or a supply, picked: its box says what it is (an item and a road cell are never both picked). */
  bagRoad: RoadCell | null;
  /** The room the bag window was laid out in (its height from its floor up, in screen pixels): the outing bar moves it, and the window is laid out again. */
  bagAvail: number;
  /** The left edge of the room it was laid out in (its margin, or the Town window's right edge and a gap while that is open), in screen pixels. */
  bagLeft: number;
  /** Zone selected on the world map (null: the hero's zone). */
  mapSel: string | null;
  /** The world map window shows the selected zone's own map (over a world map picture). */
  mapZoom: boolean;
  /**
   * Quest picked in the quest log: one of the outing (its plan) or one of the zone done before (its def); null, or one no
   * longer listed: the one in hand, else the next.
   */
  questSel: QuestPlan | QuestDef | null;
  /** The quest log's zone header is folded. */
  questFold: boolean;
  /** The Aide window's picked section (its index in the list; not saved, the window reopens on it). Missing: the first. */
  helpSel?: number;
  /** Member picked in the guild's roster (the game's social frame acts on the picked one). */
  guildSel: string | null;
  /** The guild window's tab: its roster, the recruits, the raid nights' calendar, or the ranking. */
  guildTab: 'roster' | 'recruit' | 'calendar' | 'rank';
  /** Guild picked in the guild's « Classement » tab (by name; null: the hero's guild, else the top). */
  rankSel: string | null;
  /** The calendar tab: the month shown (null: the picked day's), the day picked (a local date « 2026-12-02 », null: today's or the next event's) and what the pane shows. */
  calMonth: { y: number; m: number } | null;
  calDay: string | null;
  calView: 'day' | 'form' | 'dkp';
  /** The guild window's profession filter (a gathering profession's or a craft's id; null: everyone), shared by the roster and the « Recrutement » tab. */
  guildProf: string | null;
  /** The raid night whose prompt was answered (« Lancer le raid » or « Plus tard »), null at boot: the prompt shows once per event and session. */
  nightAsked: number | null;
  /** The creation form's values (the kind, the raid's id, the battleground's id, « hh:mm », weekly): kept across re-renders so the expected sign-ups stay live. */
  calForm: { kind: 'raid' | 'bg'; raid: string; bg: string; hour: string; repeat: boolean };
  /** The roster's sort (a click on a column header: ui/guild.ts), null for the roster's own order. */
  guildSort: GuildSort | null;
  /** Contact or applicant picked in the guild's « Recrutement » tab (by name). */
  recruitSel: string | null;
  /** The « Recrutement » tab's sort, its own (null for the candidates' and contacts' own order). */
  recruitSort: RecruitSort | null;
  /** The Aventure window's tab: the standing rules, or the loot history. */
  advTab: AdvTab;
  /** The character window's tab, kept while the window closes. */
  charTab: CharTab;
  /** The achievements window: its tab, the left panel's pick (the statistics' category in `achStat`), the row opened (an achievement's id). */
  achTab: AchTab;
  achView: AchView;
  achStat: string;
  achOpen: string | null;
  /** What is picked up for the action bar: a slot (its next click swaps it) or a spellbook line (its next click places it); null: nothing. */
  pick: { slot: number } | { line: string } | null;
  /** The spellbook's tab: the spells, or the class's posture. */
  bookTab: BookTab;
  /** The spellbook's page (0-based). */
  bookPage: number;
  /** The talent window (N): the tree shown (a `TalentTab.id`; null: the hero's spec) and the points waiting, an ordered list of talent ids (one per point, ui/talent-pending.ts): never the sim's. */
  talentTab: number | null;
  talentPending: number[];
  /** The totems tab's page (0-based): one per element. */
  totemPage: number;
  /** The poisons tab's page (0-based): both hands, or one per hand when they do not fit. */
  poisonPage: number;
  /** The trade-skill window (T): the craft shown (null: the first the hero practices), the recipe picked, the list's kind filter, « Fabricable seulement » and the copies « Créer » queues. */
  tradeCraft: CraftId | null;
  /** The window's « Guilde » tab (orders with the guild's crafters): shown, the craft it lists (null: the first the roster has) and the crafter picked (null: the first who can). */
  tradeGuild: boolean;
  tradeGuildCraft: CraftId | null;
  tradeCrafter: string | null;
  /** « Plans à confier »: the member picked for a bag cell's recipe item. */
  giveTo: Record<number, string>;
  /** The « Familier » window's picked row: a tameable creature's id, or the active pet. */
  petSel: string | null;
  tradeSel: string | null;
  tradeFilter: 'all' | Category;
  tradeMakeable: boolean;
  tradeQty: number;
  /** The trade window's Enchanting tab: « recipes » or the « Désenchanter » view, and the worn slot an enchantment is aimed at (null: the first that takes it). */
  tradeView: 'recipes' | 'disenchant' | 'give';
  tradeSlot: SlotKey | null;
  /** The Town window's tab (set when it opens, at night or at a flight's arrival: the Forge's when it opened for the repairs alone). */
  townTab: TownTab;
  /** The quartermaster's page of a run (#516) is shown: opened by the group's arrival at his place and by his line on the tracker, closed by its ×; `runPageFor`: the run it was last opened for. */
  runPage: boolean;
  runPageFor: number | null;
  /** The loot window hidden for this pile (its ×, Escape): a right click on what sparkles opens it again; another pile shows itself. */
  lootHidden: number | null;
  /** The DPS meter's tab, and whether it is open (else only its title bar shows). */
  meterTab: 'dmg' | 'heal';
  meterOpen: boolean;
  speed: number;
}

/** Presentation state derived from the sim (fog, effects, cosmetic HP). */
export interface ViewState {
  /** Remaining ms of the level-up round the hero (on the effects' clock: real ms at the game's speed up to ×2, render/ding-fx.ts). */
  ding: number;
  /** The pixelfx effects of the spells, the level-up and the hearthstone, started by the scenes from the fight's frame (render/fx-director.ts). */
  fx: FxDirector;
  /** Remaining ms of the white flash of the hero's shift into a form (the posture's cast landing). */
  shift: number;
  /** The warrior stance the hero just took on the road (the posture event): its icon pops over them as the shift lands, once (render/zone-scene.ts). */
  stance: Stance | null;
  /** The hunter's aspect the hero just took on the road (the posture event): its animal pops over their head as the shift lands, once (render/zone-scene.ts). */
  aspect: Aspect | null;
  /** Remaining ms of the achievement sparkle round the hero. */
  achFx: number;
  /** Remaining ms of the quest item pop over the fight. */
  pop: number;
  rings: Ring[];
  fog: Fog | null;
  tp: Teleport | null;
  tpEntered: boolean;
  prevRunMode: RunMode | null;
  /** When the dungeon's fight came on screen, and until when it stays after a win (real ms, the side view's fade and the last fall). */
  arenaIn: number;
  arenaOut: number;
  /** The fight choreography (who swings, what flies), followed from one frame to the next. */
  choreo: Choreo;
  /** Everyone's rage and energy (the fights carry the real ones). */
  power: PowerBars;
  /** The character hovered in the scene or in the party frames: their name in the group. */
  hover: string | null;
  /** The road the group walked in the zone (the scene's layers go by with it), and what it left on it. */
  walk: WalkView;
  /** The zone the road draws, from the hero's place in the world (render/scene-zone.ts). */
  scene: SceneZoneView;
  /** The shamans' planted totems (render/totem-field.ts). */
  totems: TotemField;
  /** Who just left the zone group (their hearthstone) or joined it (the walk to their slot). */
  moves: PartyMoves;
  /**
   * The Town window's tab while it is open (null: shut), set each frame: the Town's street (the night's, and the flight's
   * arrival at the new zone's Town, whose window opens every time) brings that one beside the window.
   */
  townTab: TownTab | null;
  /**
   * The Town's street: its view's offset, the hero's place on it, the last frame's real time. The night's, and the
   * flight's two Town legs (the walk to the flight master's perch, the landing and its window).
   */
  town: TownView;
  /** What the scene put on screen this frame: names over heads, and blows that landed. */
  plates: Plate[];
  impacts: Impact[];
  /** The hero's bar slots pressed this frame (the records' casts and blows): they flash. */
  presses: number[];
  /** Numbers, sparks, shake and hitstop of the blows that land. */
  juice: Juice;
  proposalId: number;
  /** The battleground queue whose ready dialog is up (keyed on the object). */
  bgProposal: object | null;
}

export interface App {
  game: Game;
  ui: UiState;
  view: ViewState;
  /** The lessons' scheduler (ui/tips-model.ts). */
  tips: TipState;
  /** The only way the UI changes the game. */
  send: (c: Command) => unknown;
  /** Plays a lesson (ui/lessons/): `replay` when Aide asks for it again, `after` once it is over. False when it cannot play now. */
  lesson: (id: TipId, opts?: { replay?: boolean; after?: () => void }) => boolean;
}
