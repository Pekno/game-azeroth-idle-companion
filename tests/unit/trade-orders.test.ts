import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { guildRecipes, memberKnows, personCrafts } from '../../src/sim/artisans.ts';
import { Game } from '../../src/sim/game.ts';
import { playerName } from '../../src/sim/names.ts';
import { openGuildTab } from '../../src/ui/trade-orders.ts';
import type { App } from '../../src/ui/types.ts';

const ALCHEMISTS = Array.from({ length: 2000 }, (_, i) => playerName(CONTENT, i, i % 2 ? 'horde' : 'alliance')).filter((n) => personCrafts(n).includes('alchemy'));

describe('« Commander… » of a member’s profile', () => {
  it('opens the Guild tab on the crafter and on the hardest recipe they know', () => {
    const VET = veteranSave(CONTENT);
    const members = ALCHEMISTS.slice(0, 2).map((name) => ({ name, cls: 'warrior', role: 'tank' as const, level: 60, loyalty: 60, gs: 150, xp: 0, traits: [], dkp: 0, pace: 1 }));
    const g = new Game({ content: CONTENT, seed: 3, save: { ...VET, companion: null, guild: { ...VET.guild, founded: true, tier: 3, places: 4, members } } });
    const app = { game: g, ui: { tradeSel: null, tradeCrafter: null } } as unknown as App;
    const m = g.members[0];
    openGuildTab(app, 'alchemy', m.name);
    expect(app.ui.tradeGuild).toBe(true);
    expect(app.ui.tradeGuildCraft).toBe('alchemy');
    expect(app.ui.tradeCrafter).toBe(m.name);
    const known = guildRecipes(g, 'alchemy').filter((r) => memberKnows(g, m, r));
    expect(known.length).toBeGreaterThan(0);
    const picked = known.find((r) => r.id === app.ui.tradeSel)!;
    expect(picked).toBeTruthy();
    expect(known.every((r) => r.skill <= picked.skill)).toBe(true);
  });
});
