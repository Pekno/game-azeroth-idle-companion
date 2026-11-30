import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { canWear } from '../../src/sim/items.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { companionMate, meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave, isUp, mateNeeds, usable } from '../../src/sim/player.ts';
import type { GuildMember, Item, Mate } from '../../src/sim/types.ts';
import { coinShare, corpseLoot, type Pickup } from '../../src/sim/zone.ts';

/*
 * Classic's Group Loot on the road (2026-10-30, the owner: « looting as a group should split the loot between people and
 * follow proper WoW rules »; CONFIG.zone.groupLoot): the coins split evenly, an item of `rollFrom` or better rolled for
 * (Need by those who can use it, else Greed by all), the rest of each corpse to one member in turn.
 */

const VETERAN = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40' };

/** A level-18 hero in Westfall with `n` partners of the road (no ninja, no trait), and the chat's lines. */
function party(n: number, seed = 3): { g: Game; mates: Mate[]; chat: () => string[] } {
  const g = new Game({ content: CONTENT, seed, save: VETERAN });
  g.settings.invitePolicy = 'none';
  const mates = Array.from({ length: n }, () => ({ ...newMember(g, g.rng.queue, 'dps', true), cls: 'mage' as const, traits: [], temp: true }));
  g.group = [g.group[0] ?? meMate(g, g.hero.style), ...mates];
  const chat = () => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
  return { g, mates, chat };
}

/** Up to `n` items of the world matching `ok` (at least one). */
function findAll(ok: (it: Item) => boolean, n: number): Item[] {
  const out: Item[] = [];
  for (const id of Object.keys(CONTENT.items)) {
    const it = instantiate(CONTENT, id);
    if (it && ok(it)) out.push(it);
    if (out.length >= n) break;
  }
  if (!out.length) throw new Error('no such item');
  return out;
}

/** The first item of the world matching `ok`. */
const find = (ok: (it: Item) => boolean): Item => findAll(ok, 1)[0];

/** `n` corpses each dropping one `it`: how many came to the hero. */
function corpses(g: Game, it: Item, n: number): number {
  let mine = 0;
  for (let k = 0; k < n; k++) {
    const pickup: Pickup = [];
    corpseLoot(g, [{ it, count: 1 }], pickup);
    mine += pickup.length;
  }
  return mine;
}

describe('Group Loot on the road', () => {
  it('alone, everything on the corpse is the hero’s, the coins whole', () => {
    const { g } = party(0);
    const gray = find((it) => it.quality === 'gray');
    expect(corpses(g, gray, 40)).toBe(40);
    expect(coinShare(g, 101)).toBe(101);
  });

  it('the coins are split evenly, the remainder lost', () => {
    expect(coinShare(party(1).g, 101)).toBe(50);
    expect(coinShare(party(2).g, 101)).toBe(33);
  });

  it('below green, round robin: each corpse to one member, the hero’s turn about once in the group’s size', () => {
    const { g, mates, chat } = party(2);
    const gray = find((it) => it.quality === 'gray');
    const mine = corpses(g, gray, 300);
    expect(mine).toBeGreaterThan(70);
    expect(mine).toBeLessThan(130);
    const lines = chat().filter((l) => l.endsWith(`reçoit ${gray.name}.`));
    expect(lines.length).toBe(300 - mine);
    expect(lines.every((l) => mates.some((m) => l.startsWith(`${m.name} reçoit`)))).toBe(true);
  });

  it('green or better is rolled for: Need by the one who can use it, else Greed by all', () => {
    const { g, mates, chat } = party(1);
    const rollFrom = CONFIG.zone.groupLoot.rollFrom;
    expect(rollFrom).toBe('green');
    // The hero alone can use it: they Need and win it, every time, as their gear (`won`).
    const theirs = find((it) => it.quality === 'green' && !!it.slot && usable(g, it) && !mateNeeds(g, mates[0], it));
    const pickup: Pickup = [];
    for (let k = 0; k < 20; k++) corpseLoot(g, [{ it: theirs, count: 1 }], pickup);
    expect(pickup.length).toBe(20);
    expect(pickup.every((d) => d.won)).toBe(true);
    // Nobody can use it: everyone Greeds, the hero wins about half (for the innkeeper), the partner the rest.
    chat();
    const nobody = find((it) => it.quality === 'green' && !!it.slot && !usable(g, it) && !mateNeeds(g, mates[0], it));
    const mine = corpses(g, nobody, 200);
    expect(mine).toBeGreaterThan(70);
    expect(mine).toBeLessThan(130);
    expect(chat().filter((l) => l === `${mates[0].name} remporte : ${nobody.name} (Cupidité).`).length).toBe(200 - mine);
    // Only the partner can use it: they Need, the hero never gets it (each a different item: a partner who won one wants
    // no second copy).
    const partners = findAll((it) => it.quality === 'green' && !!it.slot && !usable(g, it) && !isUp(g, it) && mateNeeds(g, mates[0], it), 5);
    // (Five items a partner Needs: a stranger's own Need is drawn from the worth of their gear, so one of them can reach a hero whose spec weighs it a little; never most.)
    expect(partners.reduce((sum, it) => sum + corpses(g, it, 1), 0)).toBeLessThanOrEqual(1);
  });
});

describe('the road partners’ tags in the roll (2026-11-15, #76)', () => {
  const mage = (g: Game, name: string, traits: Mate['traits']): Mate => ({ ...newMember(g, g.rng.queue, 'dps', true), name, cls: 'Mage', traits, temp: true });

  it('a greedy partner Needs what their class can wear, even when no use to their role, and the tag is learned', () => {
    const { g, mates, chat } = party(1);
    mates[0].cls = 'Mage';
    mates[0].traits = ['greedy'];
    // Wearable by a mage, no use to the hero or to the partner's role.
    const it = find((x) => x.quality === 'green' && !!x.slot && !usable(g, x) && !mateNeeds(g, mates[0], x) && canWear(x, CONTENT, 'Mage', mates[0].level ?? g.player.level));
    chat();
    const pickup: Pickup = [];
    corpseLoot(g, [{ it, count: 1 }], pickup);
    expect(pickup).toHaveLength(0);
    expect(chat().some((l) => l === `${mates[0].name} remporte : ${it.name} (Besoin).`)).toBe(true);
    expect(mates[0].known).toContain('greedy');
    // Without the tag: Greed, as before.
    const plain = party(1);
    plain.mates[0].cls = 'Mage';
    plain.chat();
    corpseLoot(plain.g, [{ it, count: 1 }], []);
    expect(plain.chat().some((l) => l.endsWith('(Besoin).'))).toBe(false);
  });

  it('a generous partner passes on what the hero Needs too, says so once, and is learned', () => {
    const { g, mates, chat } = party(1);
    mates[0].cls = 'Mage';
    mates[0].traits = ['generous'];
    const items = findAll((x) => x.quality === 'green' && !!x.slot && usable(g, x) && mateNeeds(g, mates[0], x), 4);
    chat();
    let mine = 0;
    for (const it of items) {
      const pickup: Pickup = [];
      corpseLoot(g, [{ it, count: 1 }], pickup);
      mine += pickup.length;
    }
    expect(mine).toBe(items.length);
    expect(mates[0].known).toContain('generous');
    const lines = chat().filter((l) => l.includes('Prends-le'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(mates[0].name);
  });

  it('a ragequitter who Needed and lost the roll leaves at its lever, in anger: no recruit offer; a casual one stays; none leaves when the roll fails', () => {
    const run = (traitsA: Mate['traits'], roll: boolean) => {
      const { g, chat } = party(0, 5);
      const a = mage(g, 'Colerique', traitsA);
      const b = mage(g, 'Rival', []);
      g.group = [g.group[0], a, b];
      // The hero has no use for them: A and B Need, one wins, the other lost.
      const items = findAll((x) => x.quality === 'green' && !!x.slot && !usable(g, x) && mateNeeds(g, a, x) && mateNeeds(g, b, x), 12);
      vi.spyOn(g.rng.loot, 'chance').mockReturnValue(roll);
      chat();
      for (const it of items) {
        corpseLoot(g, [{ it, count: 1 }], []);
        if (!g.group.includes(a)) break;
      }
      return { g, a, lines: chat() };
    };
    const left = run(['ragequit'], true);
    expect(left.g.group.includes(left.a)).toBe(false);
    expect(left.a.known).toContain('ragequit');
    expect(left.g.zone.offer).toBeNull();
    expect(left.lines.some((l) => l === 'Colerique a quitté le groupe.')).toBe(true);
    expect(left.lines.some((l) => l.startsWith('[Groupe] Colerique : '))).toBe(true);
    expect(run(['ragequit'], false).g.group.some((m) => m.name === 'Colerique')).toBe(true);
    expect(run(['ragequit', 'loyal'], true).g.group.some((m) => m.name === 'Colerique')).toBe(true);
    expect(run([], true).g.group.some((m) => m.name === 'Colerique')).toBe(true);
  });

  it('a ragequit companion who loses a Need leaves at leaveOnLostNeed × memberLeaveK: loyalty lost, no renown, a sulk, no offer', () => {
    const { g, chat } = party(0, 5);
    const gm = { ...newMember(g, g.rng.queue, 'dps', true), name: 'Colerecomp', loyalty: 60, level: 18, cls: 'Mage', race: 'humain', gender: 'm' } as unknown as GuildMember;
    gm.online = true;
    gm.nextToggle = 1e12;
    gm.traits = ['ragequit'];
    gm.known = [];
    g.player.guild.members.push(gm);
    const comp = { ...companionMate(gm), cls: 'mage' as const };
    const b = { ...newMember(g, g.rng.queue, 'dps', true), name: 'Rival', cls: 'mage' as const, traits: [], temp: true };
    g.group = [g.group[0], comp, b];
    const items = findAll((x) => x.quality === 'green' && !!x.slot && !usable(g, x) && mateNeeds(g, comp, x) && mateNeeds(g, b, x), 12);
    const chance = vi.spyOn(g.rng.loot, 'chance').mockReturnValue(true);
    const renown = g.player.guild.renown;
    chat();
    for (const it of items) {
      corpseLoot(g, [{ it, count: 1 }], []);
      if (!g.group.includes(comp)) break;
    }
    expect(g.group.includes(comp)).toBe(false);
    expect(chance).toHaveBeenCalledWith((CONFIG.tags.rules.ragequit.leaveOnLostNeed ?? 0) * CONFIG.tags.memberLeaveK);
    expect(gm.loyalty).toBe(60 + CONFIG.guild.leaveRunLoyalty);
    expect(g.player.guild.renown).toBe(renown);
    expect(gm.sulk).toBe(CONFIG.guild.roadSulkMs);
    expect(g.zone.offer).toBeNull();
  });
});
