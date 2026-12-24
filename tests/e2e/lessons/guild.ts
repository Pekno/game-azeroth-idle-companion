import { expect } from '@playwright/test';
import type { GUILD_TIPS } from '../../../src/save/sanitize/tips.ts';
import { personCrafts } from '../../../src/sim/artisans.ts';
import { playerName } from '../../../src/sim/names.ts';
import { levelSkill, mateProfessions } from '../../../src/sim/professions.ts';
import { CONTENT } from '../../unit/helpers/content.ts';
import { barrensSave, heroSave, townId } from '../playthrough/fixture.ts';
import { ga, type Staging } from './kit.ts';

/* How each lesson of ui/lessons/guild.ts is put on screen (tests/e2e/lessons.spec.ts). */

const LEVEL = 20;
const SKILL = levelSkill(LEVEL);
const MC = 'raid:409';

/** `count` names of the world's own generator that pass `want` (their crafts come from the name's hash). */
function names(want: (n: string) => boolean, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < count && i < 5000; i++) {
    const n = playerName(CONTENT, i, 'alliance');
    if (want(n) && !out.includes(n)) out.push(n);
  }
  return out;
}
const [ALCH] = names((n) => personCrafts(n).join() === 'alchemy' && mateProfessions(n).length === 0, 1);

const member = (name: string, over: Record<string, unknown> = {}) => ({
  name, cls: 'Guerrier', role: 'tank', race: 'humain', gender: 'm', level: LEVEL, loyalty: 60, gs: 150, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12, ...over,
});

const people = [
  member('Vieilleroche'),
  member('Lumifoi', { cls: 'Prêtre', role: 'heal', gender: 'f', traits: ['generous'] }),
  member('Gromak', { cls: 'Chasseur', role: 'dps' }),
  member('Zul', { cls: 'Voleur', role: 'dps', online: false }),
  member(ALCH, { cls: 'Mage', role: 'dps', crafts: { alchemy: SKILL }, trial: true, since: Date.now() - 3_600_000 }),
];

const met = { how: 'dungeon', where: 'The Deadmines', at: Date.now() - 3_600_000 };
const contacts = [
  { name: 'Sombrevent', cls: 'Démoniste', role: 'dps', level: LEVEL, traits: [], known: [], met, times: 2 },
  { name: 'Brumepierre', cls: 'Paladin', role: 'tank', level: LEVEL, traits: [], known: [], met: { ...met, how: 'road', where: 'Durotar' } },
];

/** A hero with a founded guild: members (one on trial, one a crafter), contacts and a candidate. */
export const guildSave = () =>
  heroSave({
    name: 'Commandeur', race: 'humain', gender: 'm', cls: 'Guerrier', level: LEVEL, zone: 'zone:12', spells: null, gold: 50_000, settings: { autoTravel: false },
    guild: { founded: true, name: 'Les Conseillers', tier: 1, places: 1, renown: 100, members: people, contacts, applicants: [{ name: 'Tourbillon', cls: 'Guerrier', role: 'tank', level: LEVEL, traits: [], known: [] }] },
  });

/** A level-14 hero with recruits and contacts, no charter yet. */
const recruitsSave = () => ({
  ...barrensSave(),
  guild: { founded: false, name: 'Les Trolls', members: people.slice(0, 3), contacts, applicants: [] },
});

/** A guild with a raid night planned the day after tomorrow at 21:00, weekly. */
const planned: Staging = {
  save: guildSave,
  stage: async (page) => {
    await page.evaluate((id) => {
      const g = (window as any).__ga.game;
      const d = new Date();
      d.setDate(d.getDate() + 2);
      d.setHours(21, 0, 0, 0);
      g.dispatch({ type: 'planEvent', kind: 'raid', raidId: id, at: d.getTime(), tz: -d.getTimezoneOffset(), repeat: true });
    }, MC);
    expect(await ga(page, (g) => g.game.player.calendar.events.length)).toBe(1);
  },
};

export const GUILD_STAGING: Record<(typeof GUILD_TIPS)[number], Staging> = {
  'town.guild': {
    save: barrensSave,
    stage: async (page) => {
      // The registrar is the capitals': Orgrimmar for the Horde (as the guild story does it), with five recruits to sign.
      await page.evaluate((town) => {
        const g = (window as any).__ga.game;
        for (const [name, cls, role] of [['Bouclidur', 'Guerrier', 'tank'], ['Lumifoi', 'Prêtre', 'heal'], ['Gromak', 'Chasseur', 'dps'], ['Zul', 'Voleur', 'dps'], ['Sombrevent', 'Démoniste', 'dps']]) {
          g.player.guild.members.push({ name, cls, role, race: 'troll', gender: 'm', level: 14, loyalty: 60, gs: 120, xp: 0, traits: [], dkp: 0, online: true, nextToggle: 1e9 });
        }
        g.player.gold += 2000;
        g.zone.town = town;
        g.zone.shop = { t: 0 };
        g.touch('shop', 'guild');
      }, townId('Orgrimmar'));
      const tab = page.locator('#wTown [data-tab="guild"]');
      await expect(tab).toBeVisible();
      await tab.click();
      await expect(page.locator('#wTown [data-act="charter"]')).toBeVisible();
    },
  },
  recruitOffer: {
    save: barrensSave,
    stage: async (page) => {
      await page.evaluate(() => {
        const g = (window as any).__ga.game;
        g.zone.offer = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal', race: 'troll', gender: 'f', level: 14, hp: 100, mana: 100, mastery: 60, traits: [], known: [] };
        g.touch('pops');
      });
      await expect(page.locator('#zrec')).toBeVisible();
    },
  },
  wGuild: { save: recruitsSave },
  'wGuild.member': { save: guildSave },
  'wGuild.renown': { save: guildSave },
  'wGuild.recruit': { save: guildSave },
  'wInspect.profile': { save: guildSave },
  'wGuild.calendar': { save: guildSave },
  'wGuild.plan': { save: guildSave },
  'wGuild.event': planned,
  'wGuild.rank': { save: guildSave },
  raidNight: {
    save: guildSave,
    stage: async (page) => {
      await planned.stage!(page);
      // The sim's clock held five minutes before the hour: the guild connects, then the prompt comes up between two steps.
      await page.evaluate(() => {
        const w = window as any;
        w.__calNow = w.__ga.game.player.calendar.events[0].at - 5 * 60_000;
        w.__ga.game.dispatch({ type: 'clock', now: w.__calNow });
        w.__calTimer = setInterval(() => w.__ga.game.dispatch({ type: 'clock', now: w.__calNow }), 200);
        w.__ga.setSpeed(8);
      });
      await expect(page.locator('#nightgo')).toBeVisible({ timeout: 90_000 });
      await page.evaluate(() => (window as any).__ga.setSpeed(1));
    },
  },
  guildOrders: { save: guildSave },
};
