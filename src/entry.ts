import { lang, setLang, tr } from './i18n/index.ts';
import { savedLang } from './save/lang.ts';

/*
 * The page's first module: the language is set, then the game's own modules load (main.ts), so the texts they build as they
 * load are already in it.
 */

const chosen = savedLang();
if (chosen !== 'fr') setLang(chosen, (await import('./i18n/en.json')).default);

/** The page's own words (index.html, in French): its texts, and the attributes a player reads. */
document.documentElement.lang = lang();
if (chosen !== 'fr') {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) walk.currentNode.nodeValue = tr(walk.currentNode.nodeValue ?? '');
  for (const a of ['title', 'aria-label']) for (const el of document.querySelectorAll(`[${a}]`)) el.setAttribute(a, tr(el.getAttribute(a)!));
}

await import('./main.ts');
