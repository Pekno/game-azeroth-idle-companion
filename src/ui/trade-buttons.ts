import { tr } from '../i18n/index.ts';
import { art, professionIcon } from '../assets/index.ts';
import type { CraftId } from '../content/types.ts';
import { craftsOf, craftState, CRAFT_NAME } from '../sim/crafting.ts';
import type { Game } from '../sim/game.ts';
import { $, esc } from './kit.ts';
import type { App } from './types.ts';
import { renderWin, toggleWin } from './windows.ts';
import { onLifeEnd } from './life.ts';

/*
 * The Fabrication window's buttons on the minimap's rim: one round button per craft the hero practices (the same crafts as the
 * window's tabs: Forge, Travail du cuir, Couture, Enchantement, Alchimie, and the Fonderie that comes with the Minage), each with the
 * craft's own client icon in the client's tracking-button ring. A click opens the window on that craft (or closes it when it is the one
 * shown); T keeps opening it on the last one. The gathering professions (Minage's mining apart, Herboristerie, Dépeçage) have no
 * recipes, so they have no button.
 */

/** What a button says of its craft. */
export interface TradeButton {
  craft: CraftId;
  name: string;
  skill: number;
  max: number;
}

/** The buttons the hero has now, in the world's order of the crafts. */
export const tradeButtons = (g: Game): TradeButton[] =>
  craftsOf(g).map((craft) => {
    const st = craftState(g, craft)!;
    return { craft, name: CRAFT_NAME[craft], skill: st.skill, max: st.max };
  });

/**
 * Where each button's centre sits on the minimap's rim, as an angle from its right (clockwise, degrees): the left side, going up from the
 * queue's eye (at ≈ 158°), clear of the zone's name above and of the sun and the moon on the right. Two: a hero has two main professions at most
 * (Mining's Fonderie is not one of its own).
 */
const ANGLES = [190, 219] as const;
/** The minimap's ring: its centre in the box of `.mini` (x 62, y 82: the zone's name is 22 tall, the 112-pixel canvas 4 under it) and the radius of the buttons' centres (the rim is at 56). */
const CENTRE = [62, 82] as const;
const RADIUS = 66;
/** The ring's picture is 36 pixels at 1 texel a screen pixel (FRAME_K 3): its box, and where its hole's centre is in it. */
const BOX = 36;
const HOLE = [17, 17.5] as const;
/** The icon's side (16 pixels, shown as they are) and the dark disc behind it, which fills the ring's hole. */
const ICON = 16;
const DISC = 22;

/** What the buttons show now: their crafts and skills (drawn again when it changes). */
let shown = '';

/** The buttons, drawn on the minimap's rim; a no-op while they are as drawn. */
export function renderTradeButtons(app: App): void {
  const host = document.getElementById('tbtns');
  if (!host) return;
  const list = tradeButtons(app.game).slice(0, ANGLES.length);
  const key = list.map((b) => `${b.craft}:${b.skill}/${b.max}`).join(',');
  if (key === shown) return;
  shown = key;
  const ring = art('trackBorder');
  host.innerHTML = list
    .map((b, i) => {
      const a = (ANGLES[i] * Math.PI) / 180;
      const x = Math.round(CENTRE[0] + RADIUS * Math.cos(a) - HOLE[0]);
      const y = Math.round(CENTRE[1] + RADIUS * Math.sin(a) - HOLE[1]);
      const tip = tr`${b.name} : compétence ${b.skill} sur ${b.max} (T)`;
      const at = (side: number) => `left:${Math.round(HOLE[0] - side / 2)}px;top:${Math.round(HOLE[1] - side / 2)}px`;
      return (
        `<button class="tbtn${app.ui.win === 'wTrade' && shownCraft(app) === b.craft ? ' on' : ''}" data-craft="${b.craft}" data-stip="${esc(tip)}" aria-label="${esc(b.name)}" style="left:${x}px;top:${y}px;width:${BOX}px;height:${BOX}px">` +
        `<i class="tbd" style="${at(DISC)};width:${DISC}px;height:${DISC}px"></i>` +
        `<img class="tbi" src="${professionIcon(b.craft)}" alt="" style="${at(ICON)};width:${ICON}px;height:${ICON}px">` +
        `<img class="tbr" src="${ring.url}" alt="" style="width:${ring.width * 3}px;height:${ring.height * 3}px"></button>`
      );
    })
    .join('');
}

/** The craft the open Fabrication window shows (its tab: the one picked, else the hero's first). */
function shownCraft(app: App): CraftId | null {
  const mine = craftsOf(app.game);
  const want = app.ui.tradeCraft;
  return want && mine.includes(want) ? want : (mine[0] ?? null);
}

/** Lights the button of the craft the window shows (called when the window opens, closes or changes tab). */
export function markTradeButtons(app: App): void {
  const shownNow = app.ui.win === 'wTrade' ? shownCraft(app) : null;
  document.querySelectorAll<HTMLElement>('#tbtns .tbtn').forEach((b) => b.classList.toggle('on', b.dataset.craft === shownNow));
}

/** A click on a button opens the window on its craft; on the craft already shown, closes it. */
export function bindTradeButtons(app: App): void {
  $('tbtns').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.tbtn');
    if (!b) return;
    const craft = b.dataset.craft as CraftId;
    const open = app.ui.win === 'wTrade';
    if (open && shownCraft(app) === craft) {
      toggleWin(app, 'wTrade');
    } else {
      app.ui.tradeCraft = craft;
      app.ui.tradeGuild = false;
      app.ui.tradeSel = null;
      app.ui.tradeView = 'recipes';
      if (open) renderWin(app, 'wTrade');
      else toggleWin(app, 'wTrade');
    }
    markTradeButtons(app);
  });
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  shown = '';
});
