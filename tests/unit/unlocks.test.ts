import { describe, expect, it } from 'vitest';
import { firstDungeonLevel } from '../../src/sim/queue.ts';
import { MICRO } from '../../src/ui/menubar.ts';
import { openTabs } from '../../src/ui/town.ts';
import { gainedAway, GROUP_LEVEL, TOWN_LEVEL, TRACKER_LEVEL, showTrackerFoot, townTabShown, trackerFull, winShown } from '../../src/ui/unlocks.ts';
import { game } from './helpers/content.ts';

/* The screen grows with the hero (ui/unlocks.ts). */

const shownAt = (level: number): string[] => {
  const g = game(1);
  g.player.level = level;
  return MICRO.filter(([id]) => id === 'menu' || winShown(g, id)).map(([id]) => id);
};

describe('the micro-menu by level', () => {
  it('a new hero has six buttons: no talents, achievements, guild or finder', () => {
    expect(shownAt(1)).toEqual(['wChar', 'wSpell', 'wQuest', 'wMap', 'menu', 'wHelp']);
  });

  it('the talents, the guild and the finder come at their level; the achievements with the first one', () => {
    expect(shownAt(GROUP_LEVEL - 1)).not.toContain('wLfg');
    expect(shownAt(GROUP_LEVEL)).toEqual(['wChar', 'wSpell', 'wTalent', 'wQuest', 'wGuild', 'wLfg', 'wMap', 'menu', 'wHelp']);
    const g = game(1);
    g.player.achievements = { any: 0 };
    expect(winShown(g, 'wAch')).toBe(true);
  });

  it('the group’s level is the one the first dungeon opens at', () => {
    expect(GROUP_LEVEL).toBe(firstDungeonLevel(game(1)));
  });

  it('a window the player had its lesson on stays for a new hero, but for the talents, which wait for their first point', () => {
    const g = game(1);
    const tips = { seen: new Set(['wLfg', 'wGuild', 'wAch', 'wTalent'] as const), off: false };
    expect(MICRO.filter(([id]) => id === 'menu' || winShown(g, id, tips)).map(([id]) => id)).toEqual(['wChar', 'wSpell', 'wAch', 'wQuest', 'wGuild', 'wLfg', 'wMap', 'menu', 'wHelp']);
  });

  it('a player who switched the lessons off is held nothing back, but the talents', () => {
    const g = game(1);
    const off = { seen: new Set<never>(), off: true };
    expect(MICRO.filter(([id]) => id === 'menu' || winShown(g, id, off)).map(([id]) => id)).toEqual(MICRO.map(([id]) => id).filter((id) => id !== 'wTalent'));
    for (const tab of Object.keys(TOWN_LEVEL) as Array<keyof typeof TOWN_LEVEL>) expect(townTabShown(g, tab, off), tab).toBe(true);
    expect(trackerFull(g, off)).toBe(true);
  });

  it('a hero whose side has a guild keeps its button at level 1', () => {
    const g = game(1);
    g.player.guild.founded = true;
    expect(winShown(g, 'wGuild')).toBe(true);
  });
});

describe('a quartermaster’s outpost', () => {
  it('shows its one tab at any level: the window the player ordered never opens on nothing', () => {
    const g = game(1);
    g.player.level = 1;
    // Gorn One Eye's, in Felwood (#516).
    g.zone.town = 'town:qm:11555';
    g.zone.shop = { t: 0 };
    expect(openTabs(g).map(([t]) => t)).toEqual(['emissary']);
  });
});

describe('a window gained while away', () => {
  it('is one whose level the hero crossed during the absence: named at the return, not simply there', () => {
    const g = game(1);
    g.player.level = GROUP_LEVEL;
    // Left at the level before: the finder and the guild came while away.
    expect(gainedAway(g, 'wLfg', GROUP_LEVEL - 1)).toBe(true);
    expect(gainedAway(g, 'wGuild', GROUP_LEVEL - 1)).toBe(true);
    // Left at the level itself, or no absence: they were there already.
    expect(gainedAway(g, 'wLfg', GROUP_LEVEL)).toBe(false);
    expect(gainedAway(g, 'wLfg', null)).toBe(false);
    // A window with no level, and one whose level is still ahead.
    expect(gainedAway(g, 'wChar', 1)).toBe(false);
    g.player.level = GROUP_LEVEL - 1;
    expect(gainedAway(g, 'wLfg', 1)).toBe(false);
  });
});

describe('the tracker’s foot', () => {
  it('comes with its lesson, not with the level: once it played or was seen, or with the lessons off', () => {
    const g = game(1);
    g.player.level = TRACKER_LEVEL;
    expect(trackerFull(g, { seen: new Set(), off: false })).toBe(false);
    expect(trackerFull(g, { seen: new Set(['tracker'] as const), off: false })).toBe(true);
    expect(trackerFull(g, { seen: new Set(), off: true })).toBe(true);
    // (Last: the lesson's first step shows the foot for the rest of the page's life.)
    showTrackerFoot();
    expect(trackerFull(g, { seen: new Set(), off: false })).toBe(true);
  });
});

describe('the Town tabs by level', () => {
  it('every held-back tab is hidden a level before its own and shown at it', () => {
    for (const [tab, at] of Object.entries(TOWN_LEVEL) as Array<[keyof typeof TOWN_LEVEL, number]>) {
      const g = game(1);
      g.player.cls = 'Guerrier';
      g.player.level = at - 1;
      expect(townTabShown(g, tab), tab).toBe(false);
      g.player.level = at;
      expect(townTabShown(g, tab), tab).toBe(true);
    }
  });

  it('a hunter has the stables at the pet’s level', () => {
    const g = game(1);
    g.player.cls = 'Chasseur';
    g.player.level = GROUP_LEVEL;
    expect(townTabShown(g, 'stables')).toBe(true);
  });

  it('a content with no night town still opens no hidden tab', () => {
    const g = game(1);
    expect(openTabs(g).every(([t]) => townTabShown(g, t))).toBe(true);
  });
});
