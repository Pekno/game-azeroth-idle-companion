import { art, artTinted } from '../assets/index.ts';
import { frameArt } from './frame.ts';
import { $, FRAME_K } from './kit.ts';

/*
 * The game's backdrops and small controls, the client's pictures, for the parts drawn in HTML: the item tooltip and the
 * queue popover in the tooltip's border, the popups and the windows without a frame in the dialog's (their title on its
 * plate), the dungeon proposal and the loot rolls in the gold dialog's; the quest tracker and the queue's role counters
 * in the tooltip's; the chat's tabs; the checkboxes, the dropdowns, the edit box, the popups' red buttons and the
 * windows' (the panel button); the timer bars (the skills bar, tinted, in its border); the dialog's divider. Each
 * picture becomes CSS variables on the screen, which main.css reads.
 */

type Vars = CSSStyleDeclaration;

/** A backdrop (optionally tinted, as the game colors its tooltip border): its picture, its slice (a third of it), the border's width on screen and where the background starts. */
function backdrop(s: Vars, name: string, id: string, tint?: string): void {
  const a = frameArt(id);
  const cell = a.width / 3;
  s.setProperty(`--${name}`, `url("${tint ? artTinted(id, tint) : a.url}")`);
  // border-image-slice counts image pixels: a native picture's slice is its bitmap's times `scale`.
  s.setProperty(`--${name}-sl`, String(cell * a.scale));
  s.setProperty(`--${name}-w`, `${cell * FRAME_K}px`);
  s.setProperty(`--${name}-in`, `${a.areas.inner[0] * FRAME_K}px`);
}

/**
 * Pictures as CSS variables, `--name` and its screen size `--name-w` / `--name-h`, by variable name; `cap` (pixels)
 * also gives `--name-sl` and `--name-cap`, the ends a 3-sliced picture keeps. `k`: screen pixels per pixel (the
 * frames' FRAME_K, or 2 for a piece cut finer).
 */
function pictures(s: Vars, ids: Record<string, string>, cap = 0, k = FRAME_K): void {
  for (const [name, id] of Object.entries(ids)) {
    const a = art(id);
    s.setProperty(`--${name}`, `url("${a.url}")`);
    s.setProperty(`--${name}-w`, `${a.width * k}px`);
    s.setProperty(`--${name}-h`, `${a.height * k}px`);
    if (cap) {
      s.setProperty(`--${name}-sl`, String(cap * a.scale));
      s.setProperty(`--${name}-cap`, `${cap * k}px`);
    }
  }
}

/** Puts the client's backdrops and controls on the screen, as CSS variables. */
export function initSkin(): void {
  const s = $('screen').style;
  backdrop(s, 'tip', 'tooltipBorder');
  backdrop(s, 'dlg', 'dialogBorder');
  // Not --gold: that's the gold text color, which every rule under the screen would lose.
  backdrop(s, 'gdlg', 'dialogGoldBorder');
  // The achievements window's wood (--achw…): its band is a part of its 16-px cells, so mind --achw-in.
  backdrop(s, 'achw', 'achWood');
  // The achievement rows' outline: the tooltip border in the game's gold (earned) and grey (not).
  backdrop(s, 'achbd', 'tooltipBorder', '#ffac20');
  backdrop(s, 'achbdoff', 'tooltipBorder', '#808080');
  // The glue screens' (login, character select): the tooltip's border (--gtip…) and its flat background tile.
  backdrop(s, 'gtip', 'glueTooltip');
  pictures(s, { gtipbg: 'glueTooltipBg' });
  // The glue controls are cut at 4 texture pixels per pixel and shown at FRAME_K: the panel button (3-sliced, --gpb pressed
  // --gpbd, greyed --gpbo, hover glow --gpbh), the big button (--gbb, --gbbd, hover --gbbh, the « enter » glow --gbbg),
  // the edit box (--geb), the checkbox (--gcbx, its tick --gcbxc, pressed --gcbxd, glow --gcbxh), the picked row's bar
  // (--csh), the hero's rotation arrow (--rot, pressed --rotd; the left one is mirrored) and the logo (--wlogo).
  pictures(s, { gpb: 'gluePanelButton', gpbd: 'gluePanelButtonDown', gpbo: 'gluePanelButtonOff', gpbh: 'gluePanelButtonHi' }, 4);
  pictures(s, { gbb: 'glueBigButton', gbbd: 'glueBigButtonDown', gbbh: 'glueBigButtonHi', gbbg: 'glueBigButtonGlow' }, 6);
  pictures(s, { geb: 'glueEditBox' }, 6);
  pictures(s, { gcbx: 'glueCheckBox', gcbxc: 'glueCheckBoxCheck', gcbxd: 'glueCheckBoxDown', gcbxh: 'glueCheckBoxHi' });
  pictures(s, { csh: 'charSelectHi' }, 8);
  pictures(s, { rot: 'rotateRight', rotd: 'rotateRightDown', wlogo: 'wowLogo' });
  // The icon buttons' glows (the creation screen's races and classes): hovered --slh, picked --slc.
  pictures(s, { slh: 'slotHighlight', slc: 'slotChecked' });
  pictures(s, { hdr: 'dialogHeader' }, 3);
  pictures(s, { cbx: 'checkBox', cbxc: 'checkBoxCheck', cbxo: 'checkBoxCheckOff', cbxh: 'checkBoxHighlight' });
  pictures(s, { db: 'dialogButton', dbd: 'dialogButtonDown', dbo: 'dialogButtonOff' }, 4);
  pictures(s, { pb: 'panelButton', pbd: 'panelButtonDown', pbo: 'panelButtonOff' }, 4);
  pictures(s, { dd: 'dropDown', dda: 'scrollDown' }, 2);
  pictures(s, { ib: 'inputBox' }, 2);
  pictures(s, { ct: 'chatTab' }, 3);
  pictures(s, { colt: 'columnTab' }, 2);
  pictures(s, { ftab: 'frameTab', ftabon: 'frameTabOn' }, 3);
  // The tabs over a panel (the inspect window's talent trees): --ttab, picked --ttabon.
  pictures(s, { ttab: 'topTab', ttabon: 'topTabOn' }, 3);
  // The unit menu (ui/unit-menu.ts) in the tooltip's border (--tip): its background tile tinted as the client tints it
  // (TOOLTIP_DEFAULT_BACKGROUND_COLOR, 0.09 0.09 0.19), --menubg, and the line under the pointer's added glow, --menuhl.
  s.setProperty('--menubg', `url("${artTinted('menuBg', '#171730')}")`);
  pictures(s, { menuhl: 'menuHighlight' }, 8);
  pictures(s, { bf: 'barFill', bb: 'barBorder' }, 2);
  // The guild calendar's grid (ui/calendar.ts), stretched over its cells: the day's parchment in its four tiles (--calday0…3), the
  // weekday row's two strips (--calweek0, 1), today's metal frame (--caltoday) and the picked day's gold glow (--calsel).
  pictures(s, { calday0: 'cal:day0', calday1: 'cal:day1', calday2: 'cal:day2', calday3: 'cal:day3' });
  pictures(s, { calweek0: 'cal:week0', calweek1: 'cal:week1', caltoday: 'cal:today', calsel: 'cal:sel' });
  pictures(s, { div: 'dialogDivider' }, 2);
  // The achievements window's stretched backgrounds, 3-sliced: the rows (earned, not, the hover glow), the category
  // buttons (and their glow), the progress bar's border, a stat row, the metal strips.
  pictures(s, { achrow: 'achf:row', achrowoff: 'achf:rowOff', achrowhi: 'achf:rowHi' }, 8);
  pictures(s, { achtitle: 'achf:title', achtitleoff: 'achf:titleOff' }, 8);
  pictures(s, { achcat: 'achf:cat', achcathi: 'achf:catHi' }, 4);
  // The progress bar's border, cut at 2 texture pixels per pixel, shown ×2: its own size.
  pictures(s, { achbar: 'achf:bar' }, 6, 2);
  // The bars' fill: the game's status bar (achf:fill, TargetingFrame's UI-StatusBar) tinted green.
  s.setProperty('--achfill', `url("${artTinted('achf:fill', '#22c822')}")`);
  // The parchment's tile and the statistics' dragon, as backgrounds.
  s.setProperty('--achpar', `url("${art('achf:parchment').url}")`);
  s.setProperty('--achdrag', `url("${art('achf:stats').url}")`);
  pictures(s, { achstat: 'achf:statRow', achmt: 'achf:metalTop', achml: 'achf:metalLeft' }, 3);
  // The merchant's label plates are set inline by the Town (--ml) with a slice of 3 that main.css writes as a literal; in the
  // atlas scale above 1 the `ui-resolution` rules there read this one.
  const label = art('merchantLabel');
  if (label.scale > 1) s.setProperty('--ml-sl', String(3 * label.scale));
}
