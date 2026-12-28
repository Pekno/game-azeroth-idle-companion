import { tr } from '../i18n/index.ts';
import { CHANGELOG, hasNotes, NOTES_MAX, type Release } from './changelog.ts';
import { esc } from './kit.ts';
import { frenchDate, versionLine } from './version.ts';

/*
 * « Nouveautés »: the release notes (ui/changelog.ts) in a dialog on the client's dialog border, over the character select or
 * the game. The select opens it by itself on the versions the player hasn't read (roster.notesSeen, ui/charselect.ts), and its
 * « Nouveautés » button and the Game Menu's open it on the latest ones. Modal: it takes every key while it is up (Escape and
 * Enter close it), so the select or the game behind it never acts on one.
 */

/** One version's notes. */
function releaseHtml(r: Release): string {
  const day = frenchDate(r.date);
  return `<section class="nrel"><div class="nhead"><b>v${r.version}</b>${day ? `<span>${day}</span>` : ''}</div><div class="ntitle">${esc(r.title)}</div>${r.sections
    .filter((s) => s.items.length)
    .map((s) => `<div class="nsh">${esc(s.head)}</div><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`)
    .join('')}</section>`;
}

/** Is the dialog up? */
export const notesOpen = (): boolean => !!document.getElementById('notesVeil');

/**
 * Shows the notes of `releases` (newest first; the latest NOTES_MAX versions with lines when omitted) on `host` and calls
 * `onClose` once it is closed. A no-op when it is already up.
 */
export function showNotes(host: HTMLElement, releases: readonly Release[] = CHANGELOG.filter(hasNotes).slice(0, NOTES_MAX), onClose: () => void = () => {}): void {
  if (notesOpen() || !releases.length) return;
  const veil = document.createElement('div');
  veil.className = 'nveil';
  veil.id = 'notesVeil';
  const newer = releases.length > 1 ? tr`Les ${releases.length} dernières versions` : '';
  veil.innerHTML = `<div class="pop ndlg" id="notesDialog" role="dialog" aria-modal="true" aria-label="${tr`Nouveautés`}"><div class="wt"><span class="wtt">${tr`Nouveautés`}</span></div>${newer ? `<div class="nsub">${newer}</div>` : ''}<div class="nbody">${releases.map(releaseHtml).join('')}</div><div class="nfoot"><span class="nver">${esc(versionLine())}</span><button class="btn" id="notesOk">${tr`Fermer`}</button></div></div>`;
  host.appendChild(veil);
  const ok = veil.querySelector<HTMLButtonElement>('#notesOk')!;
  const close = (): void => {
    window.removeEventListener('keydown', onKey, true);
    veil.remove();
    onClose();
  };
  // Capture on the window, ahead of every other listener: the keys are the dialog's while it is up.
  function onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      close();
    }
  }
  window.addEventListener('keydown', onKey, true);
  ok.onclick = close;
  veil.addEventListener('pointerdown', (e) => {
    if (e.target === veil) close();
  });
  ok.focus();
}
