import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { HELP_NOTE, helpSections } from '../../src/ui/help-text.ts';
import { tipsPage } from '../../src/ui/help.ts';
import { MICRO } from '../../src/ui/menubar.ts';
import { MODAL_TIPS, TIP_IDS, HINT_TIPS, LINE_TIPS } from '../../src/save/sanitize/tips.ts';
import { tipTexts } from '../../src/ui/tip-text.ts';
import type { App } from '../../src/ui/types.ts';
import { CLIENT, CONTENT, game } from './helpers/content.ts';

// The pictures are drawn on canvases the node run has none of: the icons' ids are what is checked, against the client's own data.
vi.mock('../../src/assets/index.ts', () => ({
  spellIcon: (s: { icon: string }) => `spell:${s.icon}`,
  art: (id: string) => ({ url: `art:${id}` }),
}));

/*
 * The Aide window's text (ui/help-text.ts, issue #110): twelve sections, each a page with an example, and no number typed in it: every figure
 * is read from CONFIG or the world, so a retuned game keeps its help true.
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

const SOURCE = readFileSync(new URL('../../src/ui/help-text.ts', import.meta.url), 'utf8');
const TITLES = ['Débuter', 'Les sorties', 'La ville', 'Le combat', 'Les quêtes', 'Butin et sacs', 'Groupes et donjons', 'La guilde', 'Métiers', `Le niveau ${CONFIG.levels.max}`, 'Ton absence', 'Où trouver quoi', 'Conseils'];
const textOf = (title: string): string => {
  const s = helpSections(CONTENT).find((x) => x.title === title);
  // The figures keep their spaces in one piece (no-break spaces): read as plain ones here.
  return s ? s.parts.map((p) => `${p.head}\n${p.body}`).join('\n').replace(/ /g, ' ') : '';
};

describe('the Aide window’s sections', () => {
  it('are the thirteen, in order, each a page of sub-titled paragraphs with an example', () => {
    const sections = helpSections(CONTENT);
    expect(sections.map((s) => s.title)).toEqual(TITLES);
    for (const s of sections.filter((x) => x.kind !== 'tips')) {
      expect(s.parts.length, s.title).toBeGreaterThanOrEqual(2);
      expect(s.parts.some((p) => p.head), `${s.title}: a sub-title`).toBe(true);
      expect(s.parts.some((p) => p.body.startsWith('Exemple : ')), `${s.title}: an example`).toBe(true);
      for (const p of s.parts) {
        expect(p.body.trim().length, `${s.title} / ${p.head}`).toBeGreaterThan(0);
        // Plain text, drawn through esc(): no markup, no leftover of a failed interpolation.
        expect(`${p.head}${p.body}`, `${s.title} / ${p.head}`).not.toMatch(/[<>]|undefined|NaN|\[object/);
      }
    }
  });

  it('end on « Conseils », a page of the tutorial tips', () => {
    const sections = helpSections(CONTENT);
    const last = sections[sections.length - 1];
    expect(last.title).toBe('Conseils');
    expect(last.kind).toBe('tips');
  });

  it('close on the prototype’s note, and open on its intro', () => {
    const sections = helpSections(CONTENT);
    expect(sections[sections.length - 2].parts.some((p) => p.body === HELP_NOTE)).toBe(true);
    expect(sections[0].parts[0].body).toContain('Prototype d’idle MMO');
  });

  it('name each key of the micro menu as the bar has it', () => {
    const text = textOf('Débuter');
    for (const [, label, key] of MICRO) if (key) expect(text, label).toContain(`${label} (${key})`);
    // The windows beside the menu: the bag, Aventure and Fabrication on their own keys.
    for (const w of ['sac à dos s’ouvre avec B', 'Aventure avec A', 'Fabrication avec T']) expect(text).toContain(w);
  });

  it('keep the facts the window had wrong: the role is changed for free, distance pays no XP', () => {
    expect(textOf('Débuter')).toContain('gratuitement chez l’entraîneur');
    expect(textOf('Débuter')).not.toContain('contre de l’or');
    expect(textOf('Les sorties')).toContain('ne rapporte pas d’XP en plus');
    // The distance's damage is 1.5 % a step, not a rounded 2 %: step 10 is +15 %, step 30 +45 %.
    expect(textOf('Les sorties')).toContain('1,5 % de plus à chaque étape');
    expect(textOf('Les sorties')).toContain('à l’étape 10, les monstres frappent 15 % plus fort ; à l’étape 30, 45 %');
  });
});

describe('the Aide window’s numbers', () => {
  it('are none typed: no digit in any string or template text of help-text.ts (a figure is a `${…}` of CONFIG or the world)', () => {
    const found = literals(SOURCE);
    // The reader finds the file's texts (a broken reader would find none and pass).
    expect(found.length).toBeGreaterThan(100);
    expect(found.filter((t) => /\d/.test(t))).toEqual([]);
  });

  it('are read by the checker itself: a digit in a string, in a template or inside an interpolation is found, one in a comment or in code is not', () => {
    const src = ['const a = \'x 1\'; // 2', '/* 3 */ const b = `y 4 ${n + 5} ${`z 6`}`; const c = n * 7 + `${\'8\'}`;'].join('\n');
    expect(literals(src).filter((t) => /\d/.test(t)).sort()).toEqual(['8', 'x 1', 'y 4  ', 'z 6']);
  });

  it('follow CONFIG: a retuned game keeps its help true', () => {
    const roster = CONFIG.roster as { max: number };
    const was = roster.max;
    try {
      roster.max = was + 3;
      expect(textOf('Débuter')).toContain(`jusqu’à ${was + 3} héros`);
    } finally {
      roster.max = was;
    }
    expect(textOf('Débuter')).toContain(`jusqu’à ${was} héros`);
  });

  it('read the world: the first talent point, the potions’ shared cooldown and the Hearthstone’s', () => {
    expect(textOf('Débuter')).toContain(`À partir du niveau ${CONTENT.talentPoints.findIndex((n) => n > 0)}, tu gagnes un point de talent`);
    expect(textOf('Les sorties')).toContain('1 h à se recharger');
    expect(textOf('Le combat')).toContain('2 min');
  });

  it('give the guild’s loyalty example from the rules: a member who loses a Need roll to the hero leaves under the limit, one just above stays', () => {
    const lo = CONFIG.guild.leaveBelowLoyalty;
    const took = CONFIG.loot.loyalty.tookNeeded;
    // The two ends of the example, as the sim's rule has them (sim/loot.ts: loyalty + tookNeeded, then « under leaveBelowLoyalty » leaves).
    expect(lo - took - 2 + took).toBeLessThan(lo);
    expect(lo - took + took).not.toBeLessThan(lo);
    expect(textOf('La guilde')).toContain(
      'Exemple : un membre à 20 de loyauté fait Besoin et perd le jet contre toi : −12, il tombe à 8, sous 10 : il quitte la guilde à son prochain passage. À 22, il serait resté.',
    );
  });
});

describe('the tutorial tips’ texts (ui/tip-text.ts, issue #161)', () => {
  const TIPS = tipTexts(CONTENT);
  const SRC = readFileSync(new URL('../../src/ui/tip-text.ts', import.meta.url), 'utf8');
  const plain = (s: string): string => s.replace(/\u00a0/g, ' ');

  it('are none typed: no digit in any string or template text of tip-text.ts', () => {
    const found = literals(SRC);
    expect(found.length).toBeGreaterThan(20);
    expect(found.filter((t) => /\d/.test(t))).toEqual([]);
  });

  it('name the keys as the micro menu has them', () => {
    const all = TIP_IDS.map((id) => `${TIPS[id].title}\n${TIPS[id].body}`).join('\n');
    for (const [, label, key] of MICRO) if (key) for (const m of all.matchAll(new RegExp(`${label} \\((.)\\)`, 'g'))) expect(m[1], label).toBe(key);
    expect(TIPS['hint.wSpell'].title).toBe('Livre de sorts (K)');
    expect(TIPS['hint.wGuild'].title).toBe('Guilde (O)');
  });

  it('give every tip a title of at most 32 characters, and a body within its kind’s cap', () => {
    expect(Object.keys(TIPS).sort()).toEqual([...TIP_IDS].sort());
    for (const id of TIP_IDS) expect(TIPS[id].title.length, id).toBeLessThanOrEqual(32);
    for (const id of MODAL_TIPS) {
      expect(plain(TIPS[id].body).length, id).toBeLessThanOrEqual(260);
      for (const line of TIPS[id].body.split('\n')) expect(line.length, id).toBeLessThanOrEqual(130);
    }
    for (const id of LINE_TIPS) expect(plain(TIPS[id].body).length, id).toBeLessThanOrEqual(200);
    for (const id of HINT_TIPS) expect(plain(TIPS[id].body).length, id).toBeLessThanOrEqual(140);
  });

  it('light a gold term that occurs in each modal’s body, and read the wear and the guild’s audit from CONFIG', () => {
    for (const id of MODAL_TIPS) {
      const gold = TIPS[id].gold;
      expect(gold, id).toBeTruthy();
      expect(TIPS[id].body, id).toContain(gold);
    }
    expect(plain(TIPS.death.body)).toContain(`${Math.round(CONFIG.wear.death * 100)} %`);
    expect(TIPS['hint.wGuild'].body).toContain(`${CONFIG.guild.audit.slots} membres`);
    expect(TIPS.cap.title).toBe(`Le niveau ${CONFIG.levels.max}`);
  });

  it('give each modal a client icon the game has', () => {
    const app = { game: game(3) } as unknown as App;
    const client = CLIENT as { art: Record<string, unknown>; spells: Record<string, unknown> };
    for (const id of MODAL_TIPS) {
      const url = TIPS[id].icon?.(app);
      expect(url, id).toBeTruthy();
      const [kind, name] = (url as string).split(':');
      expect(kind === 'art' ? client.art[name] : client.spells[name], `${id}: ${url}`).toBeTruthy();
    }
  });
});

describe('the « Conseils » page', () => {
  const texts = tipTexts(CONTENT);
  const html = (seen: string[], off: boolean): string => tipsPage(texts, new Set(seen), off);

  it('lists the three kinds and every tip, dimming the unseen ones', () => {
    const page = html([MODAL_TIPS[0]], false);
    for (const h of ['Au moment clé', 'Dans le fil de discussion', 'Dans les fenêtres']) expect(page).toContain(h);
    for (const id of TIP_IDS) expect(page, id).toContain(texts[id].title);
    expect((page.match(/tipun/g) ?? []).length).toBe(TIP_IDS.length - 1);
    expect((page.match(/pas encore vu/g) ?? []).length).toBe(TIP_IDS.length - 1);
    expect(MODAL_TIPS.length + LINE_TIPS.length + HINT_TIPS.length).toBe(TIP_IDS.length);
  });

  it('reflects the switch in its checkbox', () => {
    expect(html([], false)).toContain('aria-checked="true"');
    expect(html([], true)).toContain('aria-checked="false"');
    expect(html([], true)).toContain('Réinitialiser les conseils');
  });
});
