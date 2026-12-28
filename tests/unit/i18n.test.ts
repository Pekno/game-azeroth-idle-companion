import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { BASE, CONTENT, GRIDS, saveWith } from './helpers/content.ts';
import en from '../../src/i18n/en.json';
import { decimal, nth, percent, pl, setLang, tr, trLine } from '../../src/i18n/index.ts';
import { overlay } from '../../src/i18n/files.ts';
import baseEn from '../../src/content/names/base.en.json';
import { assertContent, buildContent, type Base, type Content } from '../../src/content/index.ts';
import { enOf, localizeWorld, visitNames, type NamesFile } from '../../src/content/names.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { allKeys, strangers } from '../../tools/i18n/scan.ts';
import { loadWorld } from '../../tools/lib/content.ts';

/* The game's two languages (issue #23): the English table against the French the code writes, Classic's names laid over the world, and a save that changes language. */

const FR = JSON.parse(readFileSync('src/content/names/fr.json', 'utf8')) as NamesFile;
const table: Record<string, string> = en;
const french = (): Content => assertContent(buildContent(BASE, localizeWorld(loadWorld(), FR, trLine), GRIDS));
const english = (): Content => {
  setLang('en', table);
  return assertContent(buildContent(overlay(BASE, baseEn) as Base, localizeWorld(loadWorld(), { lang: 'en', names: {}, quests: {} }, trLine), GRIDS));
};

afterEach(() => setLang('fr', null));

describe('the English table', () => {
  it('has every text the game writes, none it no longer writes, and no value the French does not give (npm run i18n)', () => {
    const keys = allKeys('.');
    expect([...keys.keys()].filter((k) => !(k in table))).toEqual([]);
    expect(Object.keys(table).filter((k) => !keys.has(k))).toEqual([]);
    expect(Object.entries(table).filter(([k, to]) => strangers(k, to).length)).toEqual([]);
  });

  it('reads a template by its French, and French is the source as it is', () => {
    const say = (n: number) => tr`Niveau ${n}`;
    expect(say(5)).toBe('Niveau 5');
    setLang('en', { 'Niveau {0}': 'Level {0}', '+{0} à la résistance': '+{0} resistance' });
    expect(say(5)).toBe('Level 5');
    expect(trLine('+7 à la résistance')).toBe('+7 resistance');
    expect(tr('Inconnu')).toBe('Inconnu');
  });

  it('ranks, plurals and marks follow the language', () => {
    expect([nth(1), nth(2), pl(0), pl(1), pl(2), decimal(), percent()]).toEqual(['1re', '2e', '', '', 's', ',', ' %']);
    setLang('en', table);
    expect([nth(1), nth(2), nth(3), nth(11), nth(21), pl(0), pl(1), pl(2), decimal(), percent()]).toEqual(['1st', '2nd', '3rd', '11th', '21st', 's', '', 's', '.', '%']);
  });
});

describe('Classic’s names', () => {
  it('carry no web markup nor a later patch’s mark', () => {
    const texts = [...Object.values(FR.names).flatMap((m) => Object.values(m)), ...Object.values(FR.quests).flatMap((q) => Object.values(q))];
    expect(texts.filter((t) => /&[a-z]+;|<br|<NYI>|\[(DEPRECATED|PÉRIMÉ|INUTILISÉ)/.test(t))).toEqual([]);
  });

  it('reach every name the world holds: a list an import adds is walked too', () => {
    const world = loadWorld();
    visitNames(world, { name: () => '', quest: () => {}, effect: (l) => l });
    const left = new Set<string>();
    const walk = (o: unknown, path: string): void => {
      if (Array.isArray(o)) for (const x of o) walk(x, path);
      else if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) typeof x === 'string' ? x && /^(name|npcName|title|place)$/.test(k) && left.add(`${path}.${k}`) : walk(x, /^[a-z][A-Za-z]*$/.test(k) ? `${path}.${k}` : path);
    };
    walk(world, '');
    // A pet family's shows as `fr`; the professions' names are the base's; a spell group's is never shown.
    expect([...left].sort()).toEqual(['.crafting.professions.name', '.hunterPets.families.name', '.professions.name', '.spellGroups.name']);
  });

  it('in French, Classic’s English one kept beside for what the code tells apart by it', () => {
    const c = french();
    const it25 = c.items['item:25'];
    expect(it25.name).not.toBe(CONTENT.items['item:25'].name);
    expect(enOf(it25)).toBe(CONTENT.items['item:25'].name);
    expect(c.zones.map((z) => z.name)).toContain('Forêt d’Elwynn');
    // The same ids in the same order: a language changes words alone.
    expect(Object.keys(c.items)).toEqual(Object.keys(CONTENT.items));
    expect(c.zones.map((z) => z.id)).toEqual(CONTENT.zones.map((z) => z.id));
  });

  it('a save follows the player from French to English and back: the items, a rolled suffix, everything else as it was', () => {
    const fr = french();
    const load = (content: Content, raw: unknown) => new Game({ content, seed: 5, save: sanitizeV4(raw, defaultSave(content), content) });
    const saved = (g: Game) => JSON.parse(JSON.stringify(toSave(g.player)));
    const rolled = Object.values(fr.items).find((t) => t.suffixPool && t.slot)!;
    const g = new Game({ content: fr, seed: 5, save: saveWith() });
    const it = instantiate(fr, rolled.id!, g.rng.loot)!;
    expect(it.name).not.toBe(rolled.name);
    g.player.bag = [structuredClone(fr.items['item:25']), it];
    const first = saved(load(fr, saved(g)));

    const inEnglish = load(english(), first);
    const [sword, suffixed] = inEnglish.player.bag;
    expect(sword.name).toBe(CONTENT.items['item:25'].name);
    expect(suffixed.name).toBe(`${CONTENT.items[rolled.id!].name} ${CONTENT.suffixes[it.suffix!].name}`);
    expect(suffixed.stats).toEqual(it.stats);

    const again = saved(inEnglish);
    setLang('fr', null);
    expect(saved(load(fr, again))).toEqual(first);
  });

  it('plays the same in both: ten minutes of one seed end alike', () => {
    const play = (content: Content) => {
      const g = new Game({ content, seed: 11, save: saveWith({ level: 12 }) });
      for (let t = 0; t < 10 * 60_000; t += CONFIG.tickMs) g.step();
      const p = g.player;
      return { xp: p.xp, level: p.level, gold: p.gold, hp: g.zone.at, bag: p.bag.map((x) => [x.id, x.count ?? 1]), quests: p.questsDone };
    };
    const inFrench = play(french());
    expect(play(english())).toEqual(inFrench);
  });
});
