import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { pageHTML } from '../../src/ui/help.ts';
import { LESSONS, THEMES } from '../../src/ui/lessons/index.ts';
import { MICRO } from '../../src/ui/menubar.ts';
import { TIP_IDS } from '../../src/save/sanitize/tips.ts';
import { newTipState } from '../../src/ui/tips-model.ts';
import type { App } from '../../src/ui/types.ts';
import { GROUP_LEVEL } from '../../src/ui/unlocks.ts';
import { game } from './helpers/content.ts';

// The pictures are drawn on canvases the node run has none of.
vi.mock('../../src/assets/index.ts', () => ({
  spellIcon: (s: { icon: string }) => `spell:${s.icon}`,
  art: (id: string) => ({ url: `art:${id}` }),
  artTinted: (id: string) => `art:${id}`,
}));

/*
 * The lessons' words (ui/lessons/<theme>.ts) and Aide's page (ui/help.ts). No number is typed in a lesson: every figure is read
 * from CONFIG or the world, so a retuned game keeps its lessons true.
 */

/**
 * The text of every string and template literal of a TypeScript source, comments left out and what is inside a template's `${…}` read as code
 * (a literal inside it counts too): the words the player reads, which must hold no digit.
 */
function literals(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  const quoted = (q: string): void => {
    i++;
    let text = '';
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') {
        text += src[i + 1];
        i += 2;
      } else text += src[i++];
    }
    i++;
    out.push(text);
  };
  const template = (): void => {
    i++;
    let text = '';
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') {
        text += src[i + 1];
        i += 2;
      } else if (src[i] === '$' && src[i + 1] === '{') {
        i += 2;
        code(true);
      } else text += src[i++];
    }
    i++;
    out.push(text);
  };
  const code = (inTemplate: boolean): void => {
    let depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === '/' && src[i + 1] === '/') while (i < src.length && src[i] !== '\n') i++;
      else if (ch === '/' && src[i + 1] === '*') i = src.indexOf('*/', i + 2) + 2;
      else if (ch === "'" || ch === '"') quoted(ch);
      else if (ch === '`') template();
      else if (ch === '}' && inTemplate && depth === 0) {
        i++;
        return;
      } else {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        i++;
      }
    }
  };
  code(false);
  return out;
}


const LANES = new URL('../../src/ui/lessons/', import.meta.url);
const SOURCES = readdirSync(LANES).filter((f) => f.endsWith('.ts')).map((f) => [f, readFileSync(new URL(f, LANES), 'utf8')] as const);
const plain = (s: string): string => s.replace(/\u00a0/g, ' ');

describe('the lessons’ words (ui/lessons/)', () => {
  it('are none typed: no digit in any string or template text of a lessons file', () => {
    for (const [file, src] of SOURCES) {
      const found = literals(src);
      // A selector may hold a digit (`[data-slot="1"]`); a sentence may not: a text is a literal with a space and a letter.
      const words = found.filter((t) => / /.test(t) && /[a-zà-ÿ]{3}/i.test(t) && !/^[#.\[]/.test(t.trim()));
      expect(words.filter((t) => /\d/.test(t)), file).toEqual([]);
    }
  });

  it('give every lesson a title of at most 32 characters and what it teaches in at most 220', () => {
    expect(Object.keys(LESSONS).sort()).toEqual([...TIP_IDS].sort());
    for (const id of TIP_IDS) {
      const l = LESSONS[id];
      expect(l.title.length, id).toBeGreaterThan(2);
      expect(l.title.length, id).toBeLessThanOrEqual(32);
      expect(plain(l.about).length, id).toBeGreaterThan(20);
      expect(plain(l.about).length, id).toBeLessThanOrEqual(220);
    }
  });

  it('name the keys as the micro menu has them', () => {
    const all = TIP_IDS.map((id) => `${LESSONS[id].title}\n${LESSONS[id].about}`).join('\n') + SOURCES.map(([, src]) => literals(src).join('\n')).join('\n');
    for (const [, label, key] of MICRO) if (key) for (const m of all.matchAll(new RegExp(`${label} \\((.)\\)`, 'g'))) expect(m[1], label).toBe(key);
  });

  it('play each by itself: its subject on screen, or its moment at a calm time', () => {
    for (const id of TIP_IDS) expect(!!LESSONS[id].on !== !!LESSONS[id].due, id).toBe(true);
  });

  it('list each under one theme, in the roster’s order', () => {
    expect(THEMES.flatMap(([, ids]) => ids)).toEqual([...TIP_IDS]);
  });
});

describe('Aide’s page', () => {
  const app = (level: number, seen: string[] = [], off = false): App => {
    const g = game(3);
    g.player.level = level;
    return { game: g, tips: newTipState(seen as never, off) } as unknown as App;
  };

  it('says what the lesson teaches and where it stands: not seen, seen, or not open to the hero yet', () => {
    const fresh = pageHTML(app(1), 'combat');
    expect(fresh).toContain(LESSONS.combat.title);
    expect(fresh).toContain('Pas encore vue');
    expect(pageHTML(app(1, ['combat']), 'combat')).toContain('Déjà vue');
    expect(pageHTML(app(GROUP_LEVEL - 1), 'wLfg')).toContain(`Pas encore ouverte à ton héros : au niveau ${GROUP_LEVEL}`);
    expect(pageHTML(app(GROUP_LEVEL), 'wLfg')).not.toContain('Pas encore ouverte');
  });

  it('reflects the switch in its checkbox', () => {
    expect(pageHTML(app(1), 'combat')).toContain('aria-checked="true"');
    expect(pageHTML(app(1, [], true), 'combat')).toContain('aria-checked="false"');
  });
});
