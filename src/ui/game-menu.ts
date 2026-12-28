import { tr } from '../i18n/index.ts';
import { setLastHero, writeSave } from '../save/storage.ts';
import { $, esc } from './kit.ts';
import { languageButton } from './language.ts';
import { onLifeEnd } from './life.ts';
import { showNotes } from './notes.ts';
import { versionLine } from './version.ts';
import type { App } from './types.ts';

/*
 * The Game Menu (Escape with nothing else open, as in the client): a small dialog on the client's dialog border and plate,
 * « Nouveautés » (the release notes, ui/notes.ts), the other language (ui/language.ts), « Déconnexion » and « Retour au jeu », the game's version at its foot. The game keeps running behind it. « Déconnexion » saves the hero, makes them the one
 * the character select opens on and has the app tear the game down (ui/app.ts logout, ui/life.ts: no page reload), then main.ts shows
 * the select. (« Jouer ici », on a tab another one took the save from, still reloads: it has to claim the save back.)
 */

let leaving = false;

/** Is the menu up? */
export const gameMenuOpen = (): boolean => !!document.getElementById('gamemenu') && !$('gamemenu').hidden;

/** Closes the menu (a no-op when it is not up). */
export function closeGameMenu(): void {
  const m = document.getElementById('gamemenu');
  if (m) m.hidden = true;
}

/** Opens the menu when it is closed, closes it when it is open. */
export function toggleGameMenu(): void {
  const m = $('gamemenu');
  m.hidden = !m.hidden;
  if (!m.hidden) $('gmResume').focus();
}

/** Builds the menu (hidden) on the screen and wires its buttons. `heroId` is the hero in the world. */
export function initGameMenu(app: App, heroId: string, logout: () => void): void {
  const m = document.createElement('div');
  m.className = 'gmveil';
  m.id = 'gamemenu';
  m.hidden = true;
  m.innerHTML = `<div class="pop gmdlg" role="dialog" aria-label="${tr`Menu du jeu`}"><div class="wt"><span class="wtt">${tr`Menu du jeu`}</span></div><button class="btn" id="gmNotes">${tr`Nouveautés`}</button><button class="btn" id="gmLang"></button><button class="btn" id="gmLogout">${tr`Déconnexion`}</button><button class="btn" id="gmResume">${tr`Retour au jeu`}</button><div class="gmver" id="gmVersion">${esc(versionLine())}</div></div>`;
  $('screen').appendChild(m);
  $('gmResume').onclick = closeGameMenu;
  // The notes over the game, the menu closed behind them.
  $('gmNotes').onclick = () => {
    closeGameMenu();
    showNotes($('screen'));
  };
  // A click on the dimmed game behind it closes it too.
  m.addEventListener('pointerdown', (e) => {
    if (e.target === m) closeGameMenu();
  });
  languageButton($<HTMLButtonElement>('gmLang'));
  $('gmLogout').onclick = () => {
    if (leaving) return;
    leaving = true;
    writeSave(app.game, heroId);
    setLastHero(heroId, app.game.content);
    logout();
  };
}

/** A logout tears the screen down (ui/life.ts): the next game's menu can be used again. */
onLifeEnd(() => {
  leaving = false;
});
