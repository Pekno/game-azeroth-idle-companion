import { tr } from '../i18n/index.ts';
import { $ } from './kit.ts';
import { onLifeEnd } from './life.ts';
import { hideTip } from './tooltip.ts';

/*
 * The client's confirmation popup (its StaticPopup): a question at the top of the screen in the dialog's border, « Oui » and
 * « Non ». « Détruire [objet] ? » when an item of the bag is dropped on the world (ui/bag-drag.ts), « Remplacer « X » par
 * « Y » ? » when a right click would enchant over an enchantment (ui/windows.ts). One at a time: a new question replaces the
 * one shown. « Non », Escape (ui/app.ts) or a logout drop it; nothing is done until « Oui ».
 */

/** What « Oui » does, while the popup is up. */
let onYes: (() => void) | null = null;

/** Shows the popup with `html` (an item's name may be a link) and runs `yes` on « Oui ». */
export function askConfirm(html: string, yes: () => void): void {
  const el = $('confirmPop');
  onYes = yes;
  hideTip();
  el.innerHTML = `<div class="cfq">${html}</div><div class="row" style="justify-content:center"><button class="btn red" id="cfYes">${tr`Oui`}</button><button class="btn" id="cfNo">${tr`Non`}</button></div>`;
  el.hidden = false;
  $('cfYes').onclick = () => {
    const run = onYes;
    closeConfirm();
    run?.();
  };
  $('cfNo').onclick = () => closeConfirm();
}

/** Drops the popup without doing anything: true when one was up. */
export function closeConfirm(): boolean {
  if (!onYes) return false;
  onYes = null;
  const el = $('confirmPop');
  el.hidden = true;
  el.innerHTML = '';
  return true;
}

/** A logout tears the screen down (ui/life.ts): the next game starts with no question asked. */
onLifeEnd(() => {
  onYes = null;
});
