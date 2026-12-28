import { LANGS, lang, type Lang } from '../i18n/index.ts';
import { saveLang } from '../save/lang.ts';

/* The language's button (the login, the character select, the creation screen, the Game Menu): it reads the other language's own name, as a player who can't read this one looks for. */

const other = (): Lang => (lang() === 'fr' ? 'en' : 'fr');

/** Wires a button to the other language. The page loads again in it; a game in play saves itself on the way out (`pagehide`). */
export function languageButton(b: HTMLButtonElement): HTMLButtonElement {
  const to = other();
  b.textContent = LANGS[to];
  b.lang = to;
  b.onclick = () => {
    saveLang(to);
    location.reload();
  };
  return b;
}

/** The glue screens' button, in the corner. */
export function glueLanguage(root: HTMLElement): void {
  const b = document.createElement('button');
  b.className = 'gbtn glang';
  root.appendChild(languageButton(b));
}
