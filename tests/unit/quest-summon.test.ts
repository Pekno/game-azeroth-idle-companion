import { describe, expect, it } from 'vitest';
import type { Content, QuestDef } from '../../src/content/types.ts';
import { cloneContent, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { playQuest } from './helpers/quest-play.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot, simulate } from '../../src/sim/headless.ts';
import { catchUp, xpTotal } from '../../src/sim/offline.ts';

/*
 * A quest whose creature has no spawn point (« summon », the world-import work): the pull is an ordinary fight, a chat line says
 * what brought the creature, and the quest is done online, offline and in order after its chain's first part.
 */

const ZONE = 'zone:12';
const H = 3_600_000;
const SUMMONED = 'npc:99001@12';

/** Elwynn with Kobold Camp Cleanup (quest 7) hunting a creature of no spawn point, which the quest's start summons. */
function summoned(by: 'quest' | 'item' | 'object' | 'mob' = 'quest', id?: string): { content: Content; def: QuestDef } {
  const content = cloneContent();
  const zd = content.zones.find((z) => z.id === ZONE)!;
  const base = zd.mobs.find((m) => m.id === 'npc:6@12')!;
  content.creatures['npc:99001'] = { ...content.creatures['npc:6'], name: 'Kobold Invoqué' };
  zd.questMobs = [...(zd.questMobs ?? []), { ...base, id: SUMMONED, name: 'Kobold Invoqué', weight: 1 }];
  const def = zd.quests.find((q) => q.id === 'quest:7')!;
  def.goals = [{ kind: 'kill', target: SUMMONED, count: 3, summon: id ? { by, id } : { by } }];
  // Its own prerequisite stands in another zone: free play would never offer it.
  delete def.prev;
  zd.quests = [def];
  return { content, def };
}

const hero = (content: Content) => ({ ...trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), zone: ZONE, level: 6, equipment: dollOf(content, 'Guerrier', 6, 'blue') });

describe('a quest of a summoned creature', () => {
  it('the pilot takes and turns it in, the chat says « surgit » before each pull', () => {
    const { content } = summoned();
    const p = playQuest(content, ZONE, 7, { level: 6 });
    expect(p.done).toBe(true);
    const pulls = p.fights.filter((f) => f.obj === 'kill');
    expect(pulls.length).toBeGreaterThanOrEqual(1);
    expect(pulls.every((f) => f.mob === SUMMONED)).toBe(true);
    expect(p.chat.filter((l) => l === 'Kobold Invoqué surgit.')).toHaveLength(pulls.length);
  });

  it('the other summoners have their own line', () => {
    const item = Object.keys(summoned().content.items)[0];
    const itemName = summoned().content.items[item].name;
    const obj = Object.keys(summoned().content.objects)[0];
    const lines = (by: 'item' | 'object' | 'mob', id: string) => playQuest(summoned(by, id).content, ZONE, 7, { level: 6 }).chat.filter((l) => l.includes('Kobold Invoqué') && !l.startsWith('Quête'));
    expect(lines('item', item).some((l) => l === `Tu utilises [${itemName}] : Kobold Invoqué apparaît.` || l === `Tu utilises ${itemName} : Kobold Invoqué apparaît.`)).toBe(true);
    expect(lines('object', obj).some((l) => l.endsWith(': Kobold Invoqué apparaît.'))).toBe(true);
    expect(lines('mob', 'npc:6@12').some((l) => l.endsWith('appelle Kobold Invoqué.'))).toBe(true);
  });

  it('the offline catch-up completes it too, pays its XP once, and reports it', () => {
    const { content } = summoned();
    const online = new Game({ seed: 5, content, save: hero(content) });
    online.settings.invitePolicy = 'none';
    const x0 = xpTotal(online.player.level, online.player.xp);
    simulate(online, H, { quests: 'now', loot: 'take' });
    expect(online.player.questsDone).toContain(7);
    const gain = xpTotal(online.player.level, online.player.xp) - x0;

    const offline = (c: Content) => {
      const g = new Game({ seed: 5, content: c, save: { ...hero(c), settings: { ...hero(c).settings, awayDungeons: false } } });
      g.settings.invitePolicy = 'none';
      return { g, r: catchUp(g, H)! };
    };
    const { g: off, r } = offline(content);
    expect(off.player.questsDone).toContain(7);
    expect(off.player.questsDone.filter((q) => q === 7)).toHaveLength(1);
    expect(r.quests).toBe(1);
    // The quest's own XP is paid once, online and offline alike: the same run with the quest's XP at zero differs by that XP, once.
    const qxp = content.zones.find((z) => z.id === ZONE)!.quests[0].xp!;
    expect(qxp).toBeGreaterThan(0);
    expect(gain).toBeGreaterThanOrEqual(qxp);
    const free = structuredClone(content);
    free.zones.find((z) => z.id === ZONE)!.quests[0].xp = 0;
    const { r: r0 } = offline(free);
    // (the XP the quest pays is scaled by the hero's level against the quest's, so the bound is loose, and the two runs' fights drift apart by a few points (the fleeing monster, the racials): once is well under 2 * qxp, twice would reach it)
    expect(r.xp - r0.xp).toBeGreaterThan(0);
    expect(r.xp - r0.xp).toBeLessThan(2 * qxp);
  });
});

describe('a chain pair: B brings the reward of A', () => {
  it('the pilot does A, then B', () => {
    const content = cloneContent();
    const zd = content.zones.find((z) => z.id === ZONE)!;
    const a = zd.quests.find((q) => q.id === 'quest:7')!;
    delete a.prev;
    const itemId = Object.keys(content.items).find((i) => content.items[i].kind === 'quest')!;
    a.reward = { ...a.reward, items: [itemId] };
    const b: QuestDef = { ...structuredClone(a), id: 'quest:99002', name: 'Suite du chaînon', prev: ['quest:7'], goals: [{ kind: 'bring', item: itemId, count: 1, via: 'chain' }] };
    zd.quests = [a, b];
    const g = new Game({ seed: 5, content, save: hero(content) });
    g.settings.invitePolicy = 'none';
    const order: number[] = [];
    const seen = new Set<number>();
    for (let t = 0; t < 3 * H && !g.player.questsDone.includes(99002); t += 20) {
      autopilot(g, { quests: 'now', loot: 'take' });
      g.step();
      for (const q of g.player.questsDone) if (!seen.has(q) && (q === 7 || q === 99002)) { seen.add(q); order.push(q); }
    }
    expect(order).toEqual([7, 99002]);
    expect(a.reward?.items).toContain(itemId);
    expect(b.goals?.[0]).toMatchObject({ kind: 'bring', item: itemId });
    expect(b.prev).toEqual(['quest:7']);
  });
});
