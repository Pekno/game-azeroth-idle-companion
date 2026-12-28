import { LANGS, type Lang } from '../i18n/index.ts';

/* The player's language, kept beside the save (it is the browser's, not a hero's). Storage may be blocked: French then. */

const KEY = 'azeroth-idle-lang';

export function savedLang(): Lang {
  try {
    const l = localStorage.getItem(KEY);
    if (l && l in LANGS) return l as Lang;
  } catch {
    // No storage: the default.
  }
  return 'fr';
}

export function saveLang(l: Lang): void {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    // Not kept: the page comes back in the default.
  }
}
