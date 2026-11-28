import { describe, expect, it } from 'vitest';
import { atlasTwin, CLIENT, CONTENT, game } from './helpers/content.ts';
import { CAP_OVERLAP, MICRO, WINDOWS } from '../../src/ui/menubar.ts';
import { FRAME_K } from '../../src/ui/kit.ts';
import { tradeButtons } from '../../src/ui/trade-buttons.ts';
import { helpSections } from '../../src/ui/help-text.ts';

/*
 * The bottom bar's micro menu (ui/menubar.ts) and the minimap's profession buttons (ui/trade-buttons.ts): the tables the buttons are laid out from.
 */

describe('the micro menu', () => {
  it('has the ten buttons of a recent client, in order', () => {
    expect(MICRO.map(([id]) => id)).toEqual(['wChar', 'wSpell', 'wTalent', 'wAch', 'wQuest', 'wGuild', 'wLfg', 'wMap', 'menu', 'wHelp']);
    expect(MICRO.map(([, label]) => label)).toEqual([
      'Personnage',
      'Livre de sorts',
      'Talents',
      'Hauts faits',
      'Quêtes',
      'Guilde',
      'Recherche de groupe',
      'Carte du monde',
      'Menu du jeu',
      'Aide',
    ]);
    expect(MICRO.map(([, , key]) => key)).toEqual(['C', 'K', 'N', 'Y', 'L', 'O', 'I', 'M', 'Échap', '']);
  });

  it('leaves the backpack to the bag strip, and the Aventure and Fabrication windows to their own buttons', () => {
    const ids = MICRO.map(([id]) => id as string);
    for (const gone of ['wBag', 'wAdv', 'wTrade']) expect(ids).not.toContain(gone);
  });

  it('gives every window with a key one key, none twice; the Game Menu (Escape) and Aide have none to press', () => {
    const keys = WINDOWS.map(([, , k]) => k.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((k) => k.length === 1)).toBe(true);
    expect(WINDOWS.map(([id]) => id)).toEqual(['wChar', 'wSpell', 'wTalent', 'wAch', 'wQuest', 'wGuild', 'wLfg', 'wMap', 'wBag', 'wAdv', 'wTrade']);
    // P stays the spellbook's second key (ui/app.ts), so no window takes it.
    expect(keys).not.toContain('p');
  });
});

describe('the gryphons at the bar’s ends', () => {
  it('stand against the bar: no row of the picture leaves the scene showing between the gryphon and the bar’s end', () => {
    const art = (CLIENT as { art: Record<string, { size: [number, number] }> }).art;
    // The UI's pictures are in the atlas at the twin's resolution: n twin pixels to one of the picture's.
    const cap = atlasTwin('art:endcap');
    const [capW, capH] = art.endcap.size;
    const n = cap.width / capW;
    expect(Number.isInteger(n)).toBe(true);
    const width = capW;
    const xpRows = art.xpBar.size[1];
    // The picture is as tall as the XP bar and the action bar together: the head is at the XP bar's height, the chest below it.
    expect(capH).toBe(xpRows + art.actionBar.size[1]);
    // The last opaque column of each picture row (its twin's n rows agree to the pixel: the rightmost of them).
    const last = Array.from({ length: capH }, (_, y) => {
      let x = -1;
      for (let r = y * n; r < (y + 1) * n; r++) for (let c = cap.width - 1; c > x; c--) if (cap.data[(r * cap.width + c) * 4 + 3] >= 128) { x = c; break; }
      return x;
    });
    // The same columns in the picture's own pixels (n twin pixels to one).
    const lastPx = last.map((x) => (x < 0 ? -1 : Math.floor(x / n)));
    const over = CAP_OVERLAP / FRAME_K;
    expect(Number.isInteger(over)).toBe(true);
    // Every row reaches the bar's end (the pixels from `width - over` on lie over the bar), but for the crest's tip on the top row.
    for (const [y, x] of lastPx.entries()) if (y > 0) expect(x, `row ${y}`).toBeGreaterThanOrEqual(width - over - 1);
    // And no more overlap than that takes: the chest's rows stop at the bar's end or a pixel over it; only the head goes further.
    const chest = last.slice(xpRows + 1);
    // In the twin's own pixels: the rows reach the bar's end (`width - over` picture pixels) at the least and go at most one picture pixel over it.
    // The client's edge is not snapped to a picture pixel, so it lands between those two bounds; both are exact twin pixels.
    expect(Math.min(...chest)).toBeGreaterThanOrEqual((width - over) * n);
    expect(Math.max(...chest)).toBeLessThanOrEqual((width - over + 1) * n);
    expect(Math.max(...lastPx.slice(0, xpRows))).toBe(width - 1);
  });
});

describe('the Aide window’s text', () => {
  it('describes the bar as it is: the micro menu, the bag strip and the minimap’s profession buttons, not « en bas à droite »', () => {
    const text = helpSections(CONTENT).flatMap((s) => [s.title, ...s.parts.map((p) => `${p.head} ${p.body}`)]).join(' ');
    expect(text).not.toContain('En bas à droite');
    for (const word of ['Talents', 'Menu du jeu', 'Aide', 'sac à dos', 'minimap', 'Fabrication']) expect(text).toContain(word);
  });
});

describe('the minimap’s profession buttons', () => {
  it('none for a hero with no craft', () => {
    expect(tradeButtons(game(1))).toEqual([]);
  });

  it('one per craft the hero practices, with its name and skill, in the Fabrication window’s order', () => {
    const g = game(2);
    g.player.crafts.tailoring = { skill: 31, max: 75, spec: null };
    g.player.crafts.alchemy = { skill: 12, max: 75, spec: null };
    expect(tradeButtons(g)).toEqual([
      { craft: 'tailoring', name: 'Couture', skill: 31, max: 75 },
      { craft: 'alchemy', name: 'Alchimie', skill: 12, max: 75 },
    ]);
  });

  it('Mining brings the Fonderie (its Smelting page) and no more: the gatherers have no page, so no button', () => {
    const g = game(3);
    g.player.professions.mining = { skill: 40, max: 75 };
    expect(tradeButtons(g).map((b) => b.craft)).toEqual(['smelting']);
    expect(tradeButtons(g)[0]).toMatchObject({ name: 'Fonderie', skill: 40, max: 75 });
    const h = game(4);
    h.player.professions.herbalism = { skill: 20, max: 75 };
    h.player.professions.skinning = { skill: 10, max: 75 };
    expect(tradeButtons(h)).toEqual([]);
  });

  it('follows the professions as they are learned and dropped', () => {
    const g = game(5);
    g.player.professions.mining = { skill: 5, max: 75 };
    g.player.crafts.blacksmithing = { skill: 1, max: 75, spec: null };
    expect(tradeButtons(g).map((b) => b.craft)).toEqual(['blacksmithing', 'smelting']);
    delete g.player.crafts.blacksmithing;
    expect(tradeButtons(g).map((b) => b.craft)).toEqual(['smelting']);
  });
});
