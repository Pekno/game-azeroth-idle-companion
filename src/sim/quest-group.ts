import { tr } from '../i18n/index.ts';
import type { QuestDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { available, contactChance, contactMate } from './guild.ts';
import { guildMate } from './members.ts';
import { questDone, questEntry, questsFor } from './quests.ts';
import { takeBlock } from './quest-items.ts';
import { stat } from './stats.ts';
import type { ContactSave, GuildMember, Mate } from './types.ts';
import { acceptQuest, planQuest } from './zone.ts';

/*
 * « Chercher un groupe » on a group quest (Classic's « (Groupe) », the dump's quest_template Type 1: QuestDef.group), issue #41.
 * The guild members available come first (they always say yes, as in the finder), then the contacts, who answer at the guild
 * invitation's chance (guild.ts contactChance, on the social stream); they fill the zone group (CONFIG.zone.party.max) for that quest
 * alone (Mate.forQuest): it is no longer put off for a skull while they are there (zone.ts skullBlock), its giver comes on the next step,
 * and they leave once it is done, given up or put off (questGroupEnd). A manual action: neither pilot sends it. A quest group is runtime,
 * as a road partner is (`temp`): a reload or an absence starts without them.
 */

const Q = CONFIG.zone.questGroup;
const MAX = CONFIG.zone.party.max;

/** The contacts who said no for a quest, this session (by game and quest entry): not asked again for it. */
const refused = new WeakMap<Game, Map<number, Set<string>>>();

/** Whether the group was called in for this quest (a quest entry). */
export const groupedFor = (g: Game, entry: number): boolean => g.group.some((m) => m.forQuest === entry);

/** The quest a group was called in for, or null. */
export const questGroupOf = (g: Game): number | null => g.group.find((m) => m.forQuest != null)?.forQuest ?? null;

/** The zone's quest of that entry, for the hero (questsFor), or null. */
export function groupQuestDef(g: Game, entry: number): QuestDef | null {
  if (g.mode !== 'zone') return null;
  return questsFor(g, g.zoneDef()).find((q) => questEntry(q) === entry) ?? null;
}

/** Who would be asked, in order: the guild members available, closest to the hero's level first, then the contacts not refused yet, the most played with first. */
export function seekCandidates(g: Game, entry: number): { members: GuildMember[]; contacts: ContactSave[] } {
  const L = g.player.level;
  const inGroup = new Set(g.group.map((m) => m.name));
  const fits = (level: number): boolean => level >= L - Q.levelBelow;
  const members = g.members
    .filter((m) => available(m) && fits(m.level) && !inGroup.has(m.name))
    .sort((a, b) => Math.abs(a.level - L) - Math.abs(b.level - L) || a.name.localeCompare(b.name));
  const no = refused.get(g)?.get(entry);
  const contacts = g.player.guild.contacts
    .filter((c) => fits(c.level) && !inGroup.has(c.name) && !no?.has(c.name))
    .sort((a, b) => (b.times ?? 0) - (a.times ?? 0) || a.name.localeCompare(b.name));
  return { members, contacts };
}

/**
 * Why « Chercher un groupe » is greyed for that quest, or null. Not a group quest, or one done: the button isn't shown (the UI reads
 * QuestDef.group and questDone first).
 */
export function seekBlock(g: Game, entry: number): string | null {
  if (g.mode !== 'zone') return tr('Tu es en donjon.');
  const z = g.zone;
  if (z.phase === 'inn' || z.phase === 'travel') return tr('Pas de groupe à chercher pendant la nuit en ville ni en vol.');
  const def = groupQuestDef(g, entry);
  if (!def?.group) return tr('Ce n’est pas une quête de groupe.');
  if (questDone(g, def)) return tr('Tu as déjà fait cette quête.');
  if (groupedFor(g, entry)) return tr('Ton groupe est là pour cette quête.');
  const other = questGroupOf(g);
  if (other != null) return tr`Ton groupe fait déjà « ${groupQuestDef(g, other)?.name ?? tr('une autre quête')} ».`;
  if (g.group.length >= MAX) return tr('Ton groupe est complet.');
  const { members, contacts } = seekCandidates(g, entry);
  if (!members.length && !contacts.length) return tr('Personne de ta guilde en ligne ni parmi tes contacts à ton niveau.');
  return null;
}

/** The partners joining for a quest: a guild member (their own level and gear) or a contact (contactMate), with the quest they come for. */
const joining = (m: Mate, entry: number): Mate => ({ ...m, temp: true, forQuest: entry });

/**
 * The `seekGroup` command. The members fill the free places first, then the contacts are asked one by one at contactChance (a no is
 * remembered for that quest). Once someone joined, the quest comes: taken at once on its giver's frame, else its giver is placed on the
 * next steps (placeGiver) unless it is in hand or ahead on the track. Returns whether anyone joined.
 */
export function seekGroup(g: Game, entry: number): boolean {
  const why = seekBlock(g, entry);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const def = groupQuestDef(g, entry)!;
  const { members, contacts } = seekCandidates(g, entry);
  const joined: string[] = [];
  for (const m of members) {
    if (g.group.length >= MAX) break;
    g.group.push(joining(guildMate(m, false), entry));
    joined.push(m.name);
  }
  for (const c of contacts) {
    if (g.group.length >= MAX) break;
    if (g.rng.social.chance(contactChance(g, c))) {
      g.group.push(joining(contactMate(g, c), entry));
      joined.push(c.name);
    } else {
      const byQuest = refused.get(g) ?? new Map<number, Set<string>>();
      refused.set(g, byQuest);
      byQuest.set(entry, (byQuest.get(entry) ?? new Set()).add(c.name));
      g.say(tr`${c.name} ne peut pas t’aider pour « ${def.name} ».`, 'faint');
    }
  }
  if (!joined.length) {
    g.say(tr`Personne n’a répondu pour « ${def.name} ».`, 'orange');
    return false;
  }
  stat(g, 'groups');
  // Each takes their posture, a real cast, when the group next walks (pet.ts queueMateCast).
  for (const name of joined) g.unposed.add(name);
  g.say(tr`${joined.join(tr(' et '))} ${joined.length > 1 ? tr('te rejoignent') : tr('te rejoint')} pour « ${def.name} ».`, 'gold');
  g.touch('party', 'pops', 'tracker', 'guild');
  const z = g.zone;
  // A giver's frame on it: taken at once. Else a giver ahead offers it (every giver offers all the quests open), or one is placed.
  if (z.event?.kind === 'offer' && z.event.plan?.quest === entry) acceptQuest(g);
  else if (!z.log.some((t) => t.plan.quest === entry) && !z.track.some((n, i) => i >= z.outing && n.kind === 'quest' && !n.done && !n.failed)) placeGiver(g, def);
  return true;
}

/**
 * A giver on the next two free steps (two fights in a row past the step reached, and past the giver whose offer is under way), the quest's
 * objective after it (the objective step works the quest a group was called in for first); with none free, at the end of the track.
 */
function placeGiver(g: Game, def: QuestDef): void {
  const z = g.zone;
  const plan = planQuest(g, def);
  const from = z.outing + (z.track[z.outing]?.kind === 'quest' ? 2 : 1);
  const free = (i: number): boolean => z.track[i]?.kind === 'fight' && !z.track[i].done && !z.track[i].failed;
  let i = from;
  while (i + 1 < z.track.length && !(free(i) && free(i + 1))) i++;
  if (i + 1 < z.track.length) {
    z.track[i] = { kind: 'quest', plan };
    z.track[i + 1] = { kind: 'objective', plan };
  } else z.track.push({ kind: 'quest', plan }, { kind: 'objective', plan });
  g.touch('tracker', 'save');
}

/** The quest is over (done, given up or put off): the group called in for it breaks up. */
export function questGroupEnd(g: Game, entry: number): void {
  const going = g.group.filter((m) => m.forQuest === entry);
  if (!going.length) return;
  g.group = g.group.filter((m) => m.forQuest !== entry);
  const name = groupQuestDef(g, entry)?.name;
  g.say(tr`Le groupe${name ? tr` pour « ${name} »` : ''} se sépare : ${going.map((m) => m.name).join(tr(' et '))} ${going.length > 1 ? tr('repartent') : tr('repart')}.`, 'dim');
  g.touch('party', 'pops', 'tracker');
}

/**
 * The zone's quests put off (Player.questsLater) that still can't be taken, with the reason (quest-items.ts takeBlock: the bag, the
 * gold, a skull), in the order they were put off: the quest log's « En attente » and the tracker's count. One whose giver is ahead on the track is not.
 */
export function questsWaiting(g: Game): { def: QuestDef; why: string }[] {
  if (g.mode !== 'zone') return [];
  const zd = g.zoneDef();
  const mine = questsFor(g, zd);
  // A giver still ahead on the track brings it back: not waiting. (One met and put off this outing, its step failed, is.)
  const z = g.zone;
  const onTrack = new Set(z.track.flatMap((n, i) => (i >= z.outing && n.kind === 'quest' && !n.done && !n.failed && n.plan && n.plan.quest >= 0 ? [n.plan.quest] : [])));
  return g.player.questsLater.flatMap((e) => {
    const def = mine.find((q) => questEntry(q) === e);
    if (!def || onTrack.has(e) || questDone(g, def)) return [];
    const why = takeBlock(g, def, zd);
    return why ? [{ def, why }] : [];
  });
}
