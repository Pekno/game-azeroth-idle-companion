import { tr } from '../i18n/index.ts';
import { glueSceneOf } from '../assets/sheets.ts';
import { zoneById } from '../content/index.ts';
import type { Content } from '../content/types.ts';
import { heroSpec } from '../render/actor.ts';
import { GlueScene } from '../render/glue-scene.ts';
import { H, W } from '../render/pixel.ts';
import { readRoster, deleteStoredHero, resetSave, setNotesSeen } from '../save/storage.ts';
import type { CharSave, RosterV5 } from '../save/schema.ts';
import { CONFIG } from '../sim/config.ts';
import { className } from '../sim/hero.ts';
import { bindBars, frameArt, scrollPart, setFramed, syncBars } from './frame.ts';
import { glueLanguage } from './language.ts';
import { $, esc, frameImg } from './kit.ts';
import { unseenReleases } from './changelog.ts';
import { showNotes } from './notes.ts';
import { absence, hm } from './offline.ts';
import { GAME, versionLine } from './version.ts';

/*
 * The character select (1.12's GlueXML CharacterSelect), after the login and after a logout: the race's glue scene behind the
 * hero standing in their saved gear, the client's info panel on the right listing the heroes (name, « Niveau N Classe », zone,
 * the picked row on the client's highlight), « Créer » and « Supprimer » under it, « Entrer dans le monde » at the bottom
 * and « Retour » (the login, its button only) at its left, the arrows turning the hero. Escape is the menu (the whole save's reset). Everything is the client's glue pictures (ui/skin.ts):
 * no panel, button or border is drawn in CSS. The hero who was in the world when the page was left (`roster.last`) is picked
 * and shows the time away; only they get the offline catch-up (main.ts enterWorld). The notes of the versions the player hasn't
 * read (roster.notesSeen) open over it by themselves; « Nouveautés », above « Retour », opens the latest ones (ui/notes.ts).
 */

export type SelectResult = { kind: 'enter'; id: string } | { kind: 'create' } | { kind: 'back' };

/** The time `roster.last` was away, capped like the catch-up (0: too short for one). */
function away(roster: RosterV5): number {
  const a = absence(roster.savedAt, Date.now());
  return a < CONFIG.offline.minMs ? 0 : Math.min(a, CONFIG.offline.capMs);
}

/** One hero's row on the panel. */
function row(content: Content, c: CharSave, on: boolean, gone: number): string {
  const zone = zoneById(content, c.zone)?.name ?? '';
  return `<button class="csrow${on ? ' on' : ''}" data-id="${esc(c.id)}" role="option" aria-selected="${on}"><i class="rhl"></i><span class="rname">${esc(c.name)}</span><span class="rinfo">${tr`Niveau ${c.level} ${esc(className(content, c.cls, c.gender))}`}</span><span class="rzone">${esc(zone)}</span>${gone ? `<span class="rabs">${tr`Absence : ${hm(gone)}`}</span>` : ''}</button>`;
}

/** Shows the select and resolves with what was asked; the screen is gone by then. The roster must not be empty. */
export function showCharSelect(content: Content, first: RosterV5): Promise<SelectResult> {
  let roster = first;
  let sel = roster.chars.find((c) => c.id === roster.last)?.id ?? roster.chars[0].id;
  const info = frameArt('infoPanel');
  const root = document.createElement('div');
  root.className = 'glue charselect';
  root.id = 'charselect';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', tr('Sélection du personnage'));
  root.innerHTML = `<canvas id="csScene" class="world" width="${W}" height="${H}"></canvas>
<div class="wlogo" aria-hidden="true"></div>
<div class="cspanel" id="csPanel"></div>
<button class="gbtn" id="csCreate">${tr`Créer un personnage`}</button>
<button class="gbtn" id="csDelete">${tr`Supprimer le personnage`}</button>
<button class="gbtn" id="csMenu">${tr`Menu`}</button>
<button class="gbtn" id="csNotes">${tr`Nouveautés`}</button>
<button class="gbtn" id="csBack">${tr`Retour`}</button>
<button class="gbig" id="csEnter">${tr`Entrer dans le monde`}</button>
<button class="csrot l" id="csRotL" aria-label="${tr`Tourner le personnage vers la gauche`}"></button>
<button class="csrot" id="csRotR" aria-label="${tr`Tourner le personnage vers la droite`}"></button>`;
  glueLanguage(root);
  $('screen').appendChild(root);
  const panel = $('csPanel');
  setFramed(panel, info, 'cspanel');
  const scene = new GlueScene($<HTMLCanvasElement>('csScene'));

  const listHTML = (): string => scrollPart('cslist', info.areas.inner, info.areas.bar, roster.chars.map((c) => row(content, c, c.id === sel, c.id === roster.last ? away(roster) : 0)).join(''));
  /** The panel's picture, the rows and their scroll bar, rebuilt (the roster changed). */
  function build(): void {
    panel.innerHTML = frameImg(info) + listHTML();
    bindBars(panel);
    syncBars(panel);
    pick(sel);
    const full = roster.chars.length >= CONFIG.roster.max;
    const create = $<HTMLButtonElement>('csCreate');
    create.disabled = full;
    create.title = full ? tr`Un royaume garde ${CONFIG.roster.max} personnages au plus.` : '';
  }

  /** The hero picked: their row lit, their scene and their gear on it. */
  function pick(id: string): void {
    sel = id;
    const c = roster.chars.find((x) => x.id === id);
    if (!c) return;
    panel.querySelectorAll<HTMLElement>('.csrow').forEach((r) => {
      const on = r.dataset.id === id;
      r.classList.toggle('on', on);
      r.setAttribute('aria-selected', String(on));
      // The list scrolls itself (scrollIntoView would move the page's frame).
      const list = panel.querySelector<HTMLElement>('.qscroll.cslist');
      if (on && list) {
        if (r.offsetTop < list.scrollTop) list.scrollTop = r.offsetTop;
        else if (r.offsetTop + r.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = r.offsetTop + r.offsetHeight - list.clientHeight;
        syncBars(panel);
      }
    });
    scene.show(glueSceneOf(c.race));
    scene.setHero(heroSpec(content, c));
  }

  return new Promise<SelectResult>((resolve) => {
    let closed = false;
    const done = (r: SelectResult) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      scene.stop();
      root.remove();
      resolve(r);
    };

    /** « Supprimer le personnage »: the client's dialog, a glue edit box in which SUPPRIMER is typed, as Classic asks for DELETE. */
    function askDelete(): void {
      const c = roster.chars.find((x) => x.id === sel);
      if (!c || root.querySelector('#csDelVeil')) return;
      const veil = document.createElement('div');
      veil.className = 'csveil';
      veil.id = 'csDelVeil';
      veil.innerHTML = `<div class="pop csdlg" id="csDelDialog" role="alertdialog" aria-label="${tr`Supprimer le personnage`}"><div class="wt"><span class="wtt">${tr`Supprimer le personnage`}</span></div><p>${tr`Tapez`} <b>${tr`SUPPRIMER`}</b> ${tr`pour confirmer la suppression de`} <b class="csname">${esc(c.name)}</b>.</p><input class="geb" id="csDelInput" autocomplete="off" spellcheck="false" aria-label="${tr`Confirmation`}"><div class="csdbtn"><button class="btn" id="csDelGo" disabled>${tr`Supprimer`}</button><button class="btn" id="csDelCancel">${tr`Annuler`}</button></div></div>`;
      root.appendChild(veil);
      const input = $<HTMLInputElement>('csDelInput');
      const go = $<HTMLButtonElement>('csDelGo');
      const close = () => {
        veil.remove();
        $('csDelete').focus();
      };
      const ok = () => input.value.trim().toLowerCase() === tr('supprimer');
      input.addEventListener('input', () => (go.disabled = !ok()));
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') close();
        else if (e.key === 'Enter' && ok()) go.click();
      });
      $('csDelCancel').onclick = close;
      go.onclick = () => {
        if (!ok()) return;
        deleteStoredHero(c.id, content);
        roster = readRoster(content).roster;
        veil.remove();
        // The last hero gone: the creation screen, as on a first visit.
        if (!roster.chars.length) return done({ kind: 'create' });
        sel = roster.chars.find((x) => x.id === roster.last)?.id ?? roster.chars[0].id;
        build();
        $('csEnter').focus();
      };
      input.focus();
    }

    /** The select's menu, in the Game Menu's look: its one action is the reset of the whole save. */
    function openMenu(): void {
      if (root.querySelector('#csMenuVeil')) return;
      const veil = document.createElement('div');
      veil.className = 'gmveil';
      veil.id = 'csMenuVeil';
      veil.innerHTML = `<div class="pop gmdlg" role="dialog" aria-label="${tr`Menu`}"><div class="wt"><span class="wtt">${tr`Menu`}</span></div><button class="btn" id="csmReset">${tr`Réinitialiser la sauvegarde`}</button><button class="btn" id="csmClose">${tr`Fermer`}</button><div class="gmver">${esc(versionLine())}</div></div>`;
      root.appendChild(veil);
      veil.addEventListener('pointerdown', (e) => {
        if (e.target === veil) closeMenu();
      });
      $('csmClose').onclick = closeMenu;
      $('csmReset').onclick = () => {
        veil.remove();
        askReset();
      };
      $('csmReset').focus();
    }
    function closeMenu(): void {
      root.querySelector('#csMenuVeil')?.remove();
      $('csEnter').focus();
    }

    /** « Réinitialiser la sauvegarde »: the whole roster erased once SUPPRIMER is typed, then the creation screen. */
    function askReset(): void {
      if (root.querySelector('#csResetVeil')) return;
      const veil = document.createElement('div');
      veil.className = 'csveil';
      veil.id = 'csResetVeil';
      veil.innerHTML = `<div class="pop csdlg" id="csResetDialog" role="alertdialog" aria-label="${tr`Réinitialiser la sauvegarde`}"><div class="wt"><span class="wtt">${tr`Réinitialiser la sauvegarde`}</span></div><p>${tr`Tous les personnages, les guildes, les amis et la réputation de la recherche de groupe des deux factions seront perdus définitivement.`}</p><p>${tr`Tapez`} <b>${tr`SUPPRIMER`}</b> ${tr`pour confirmer.`}</p><input class="geb" id="csResetInput" autocomplete="off" spellcheck="false" aria-label="${tr`Confirmation`}"><div class="csdbtn"><button class="btn" id="csResetGo" disabled>${tr`Réinitialiser`}</button><button class="btn" id="csResetCancel">${tr`Annuler`}</button></div></div>`;
      root.appendChild(veil);
      const input = $<HTMLInputElement>('csResetInput');
      const go = $<HTMLButtonElement>('csResetGo');
      const cancel = () => {
        veil.remove();
        openMenu();
      };
      const ok = () => input.value.trim().toLowerCase() === tr('supprimer');
      input.addEventListener('input', () => (go.disabled = !ok()));
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') cancel();
        else if (e.key === 'Enter' && ok()) go.click();
      });
      $('csResetCancel').onclick = cancel;
      go.onclick = () => {
        if (!ok()) return;
        if (resetSave()) {
          veil.remove();
          return done({ kind: 'create' });
        }
        if (!veil.querySelector('.csderr')) {
          const err = document.createElement('p');
          err.className = 'csderr';
          err.textContent = tr("La sauvegarde n'a pas pu être effacée (un autre onglet joue).");
          veil.querySelector('.csdbtn')!.before(err);
        }
      };
      input.focus();
    }

    function onKey(e: KeyboardEvent): void {
      if (root.querySelector('#csDelVeil')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          $('csDelCancel').click();
        }
        return;
      }
      if (root.querySelector('#csResetVeil')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          $('csResetCancel').click();
        }
        return;
      }
      if (root.querySelector('#csMenuVeil')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeMenu();
        }
        return;
      }
      const at = roster.chars.findIndex((c) => c.id === sel);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = roster.chars[Math.max(0, Math.min(roster.chars.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))];
        pick(next.id);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        done({ kind: 'enter', id: sel });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        openMenu();
      }
    }
    document.addEventListener('keydown', onKey);

    panel.addEventListener('click', (e) => {
      const r = (e.target as Element).closest<HTMLElement>('.csrow');
      if (r) pick(r.dataset.id!);
    });
    panel.addEventListener('dblclick', (e) => {
      const r = (e.target as Element).closest<HTMLElement>('.csrow');
      if (r) done({ kind: 'enter', id: r.dataset.id! });
    });
    $('csEnter').onclick = () => done({ kind: 'enter', id: sel });
    $('csCreate').onclick = () => done({ kind: 'create' });
    $('csBack').onclick = () => done({ kind: 'back' });
    $('csDelete').onclick = askDelete;
    $('csMenu').onclick = openMenu;
    $('csRotL').onclick = () => scene.turn(-1);
    $('csRotR').onclick = () => scene.turn(1);
    $('csNotes').onclick = () => showNotes(root, undefined, () => $('csEnter').focus());
    build();
    scene.start();
    $('csEnter').focus();
    // The versions out since the player last read the notes: shown once, then marked read.
    const unseen = unseenReleases(roster.notesSeen, GAME.version);
    if (unseen.length) {
      showNotes(root, unseen, () => {
        setNotesSeen(GAME.version, content);
        roster = readRoster(content).roster;
        $('csEnter').focus();
      });
    }
  });
}
