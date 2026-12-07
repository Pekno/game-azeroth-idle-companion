import { describe, expect, it } from 'vitest';
import { cloneContent, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { asKill, eliteMob, onlyQuest } from './helpers/quests.ts';
import type { Content, QuestDef } from '../../src/content/types.ts';
import { toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { groupedFor, questsWaiting, seekBlock, seekCandidates } from '../../src/sim/quest-group.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { takeBlock } from '../../src/sim/quest-items.ts';
import { giveUp, planQuest, skullBlock } from '../../src/sim/zone.ts';
import type { ContactSave, GuildMember } from '../../src/sim/types.ts';

/*
 * « Chercher un groupe » on a group quest (issue #41, sim/quest-group.ts): the guild members available, then the contacts, join the zone
 * group for that quest alone; the skull no longer puts it off; the group breaks up once it is over; nothing of it is saved.
 */

const ELWYNN = 'zone:12';

/** The content with Elwynn's first quest turned into a group quest whose one target is the zone's elite. */
function groupContent(): { content: Content; def: QuestDef } {
  const content = cloneContent();
  const zd = content.zones.find((z) => z.id === ELWYNN)!;
  const def: QuestDef = { ...asKill(zd.quests[0], eliteMob(zd)), group: true };
  zd.quests[0] = def;
  return { content, def };
}

function hero(seed: number, content: Content, level = 2): Game {
  const save = trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Mage' });
  const g = new Game({ content, seed, save: { ...save, zone: ELWYNN, level, equipment: dollOf(content, 'Mage', level, 'green') } });
  g.settings.invitePolicy = 'none';
  return g;
}

const member = (name: string, level: number, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: 'Guerrier', race: 'humain', gender: 'm', role: 'tank', level, loyalty: 60, gs: 50, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

const contact = (name: string, level: number): ContactSave => ({ name, cls: 'Prêtre', role: 'heal', level, traits: [], known: [], aff: 90 });

function onTrack(g: Game, def: QuestDef): void {
  onlyQuest(g, def);
  const plan = planQuest(g, def);
  const fights = Array.from({ length: 8 }, () => ({ kind: 'fight' as const }));
  Object.assign(g.zone, { track: [{ kind: 'fight' }, { kind: 'quest', plan }, { kind: 'objective', plan }, ...fights], outing: 0, task: null, phase: 'wait', t: 0, event: null });
}

function runTo(g: Game, done: () => boolean, max = 5 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, event ${g.zone.event?.kind}, step ${g.zone.outing})`);
    g.step();
  }
}

describe('Chercher un groupe', () => {
  it('says why it can’t: not a group quest, nobody to ask, a full group', () => {
    const { content, def } = groupContent();
    const g = hero(1, content);
    const entry = questEntry(def);
    const other = questEntry(content.zones.find((z) => z.id === ELWYNN)!.quests[1]);
    expect(seekBlock(g, other)).toBe('Ce n’est pas une quête de groupe.');
    expect(seekBlock(g, entry)).toBe('Personne de ta guilde en ligne ni parmi tes contacts à ton niveau.');
    // Offline, busy, or too far under the hero's level: not asked.
    g.player.guild.members.push(member('Horsligne', 5, { online: false }), member('Troplow', 1));
    g.player.level = 5;
    expect(seekBlock(g, entry)).toBe('Personne de ta guilde en ligne ni parmi tes contacts à ton niveau.');
    g.player.level = 2;
    expect(seekCandidates(g, entry).members.map((m) => m.name)).toEqual(['Troplow']);
    expect(g.dispatch({ type: 'seekGroup', quest: other })).toBe(false);
  });

  it('on the giver’s frame: the guild members join, the quest is taken despite its skull, and they leave once it is given up', () => {
    const { content, def } = groupContent();
    const g = hero(2, content);
    const entry = questEntry(def);
    g.player.guild.members.push(member('Bouclier', 4), member('Lame', 3, { cls: 'Voleur', role: 'dps' }), member('Troisième', 2));
    expect(skullBlock(g, def)).toMatch(/trop fort pour toi/);
    onTrack(g, def);
    runTo(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'offer');
    expect(g.dispatch({ type: 'seekGroup', quest: entry })).toBe(true);
    // The two closest to the hero's level fill the group (the cap), each called in for that quest.
    expect(g.group.length).toBe(CONFIG.zone.party.max);
    expect(g.group.filter((m) => m.forQuest === entry).map((m) => m.name)).toEqual(['Troisième', 'Lame']);
    expect(groupedFor(g, entry)).toBe(true);
    expect(skullBlock(g, def)).toBeNull();
    expect(takeBlock(g, def)).toBeNull();
    expect(g.zone.log[0]?.plan.quest).toBe(entry);
    expect(seekBlock(g, entry)).toBe('Ton groupe est là pour cette quête.');
    // Not saved: a reload starts without them.
    const back = new Game({ content, seed: 3, save: toSave(g.player) });
    expect(back.group.some((m) => m.forQuest != null)).toBe(false);
    giveUp(g, g.zone.log[0], 'test');
    expect(g.group.some((m) => m.forQuest != null)).toBe(false);
    expect(g.group.length).toBe(1);
  });

  it('from the log: a quest put off comes back on the next free steps', () => {
    const { content, def } = groupContent();
    const g = hero(4, content);
    const entry = questEntry(def);
    g.player.questsLater.push(entry);
    const fights = Array.from({ length: 10 }, () => ({ kind: 'fight' as const }));
    Object.assign(g.zone, { track: fights, outing: 2, task: null, phase: 'wait', t: 0, event: null });
    // Put off, its giver nowhere ahead: the log's « En attente », with its reason.
    expect(questsWaiting(g).map((w) => [questEntry(w.def), w.why])).toEqual([[entry, skullBlock(g, def)]]);
    g.player.guild.members.push(member('Bouclier', 3));
    expect(g.dispatch({ type: 'seekGroup', quest: entry })).toBe(true);
    // Its giver on the track again (and the group there for it): no longer waiting.
    expect(questsWaiting(g)).toEqual([]);
    expect(g.zone.track[3]).toMatchObject({ kind: 'quest' });
    expect(g.zone.track[3].plan?.quest).toBe(entry);
    expect(g.zone.track[4]).toMatchObject({ kind: 'objective' });
    expect(g.zone.track).toHaveLength(10);
  });

  it('asks a contact at the guild invitation’s chance, and not again for that quest after a no', () => {
    const { content, def } = groupContent();
    const entry = questEntry(def);
    let yes = 0;
    let no = 0;
    for (let seed = 10; seed < 30 && !(yes && no); seed++) {
      const g = hero(seed, content);
      g.player.rep = 60;
      g.player.guild.contacts.push({ ...contact('Soigne', 3), aff: 40 });
      const joined = g.dispatch({ type: 'seekGroup', quest: entry }) as boolean;
      if (joined) {
        yes++;
        expect(g.group.find((m) => m.name === 'Soigne')?.forQuest).toBe(entry);
      } else {
        no++;
        expect(seekCandidates(g, entry).contacts).toHaveLength(0);
        expect(seekBlock(g, entry)).toBe('Personne de ta guilde en ligne ni parmi tes contacts à ton niveau.');
      }
    }
    expect(yes).toBeGreaterThan(0);
    expect(no).toBeGreaterThan(0);
  });
});
