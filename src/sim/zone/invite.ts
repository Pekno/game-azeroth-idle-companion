import { tr } from '../../i18n/index.ts';
import { zoneById } from '../../content/index.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { addContact, joinGuild, joinK, memberLeftRoad, policyRecruits, recruitBlock, renownRefusal } from '../guild.ts';
import { know } from '../members.ts';
import { stat } from '../stats.ts';
import { clamp, ROLE_NOUN } from '../text.ts';
import type { Mate } from '../types.ts';

const Z = CONFIG.zone;

/** Where the road met someone, for a contact's last meeting: the zone's name. */
const roadMeeting = (g: Game): { how: 'road'; where: string } => ({ how: 'road', where: zoneById(g.content, g.player.zone)?.name ?? g.player.zone });


export function zoneLeave(g: Game, m: Mate, text: string, offer = true): void {
  g.group = g.group.filter((x) => x !== m);
  g.say(`${m.name} ${text}`, 'dim');
  if (m.comp) {
    const gm = g.member(m.name);
    if (gm) memberLeftRoad(g, gm);
  }
  // A carry goes back to their own level, and another guild's stays in it: no one to recruit (nor one who leaves in anger: `offer` false).
  if (offer && m.forQuest == null && !m.comp && !m.known.includes('ninja') && !m.traits.includes('carry') && !m.rivalGuild) {
    // The guild's renown does not admit them: no offer (no draw), but a contact.
    if (renownRefusal(g, m)) addContact(g, m, { why: 'renown', met: roadMeeting(g) });
    else {
      g.zone.offer = m;
      answerOffer(g);
    }
  }
  g.touch('party', 'pops');
}

/**
 * « Recrutement » (settings.recruitPolicy) answers a leaving partner's offer at once, so no popup waits: `all` recruits
 * them while the roster has room (else lets them go, quietly), `good` recruits one whose good trait
 * was found out and who showed no bad one (guild.ts policyRecruits; a full list says why) and lets the others go;
 * `manual` leaves the offer to the player.
 */
function answerOffer(g: Game): void {
  const m = g.zone.offer;
  const pol = g.settings.recruitPolicy;
  if (!m || pol === 'manual') return;
  if (policyRecruits(pol, m) && (pol === 'good' || !recruitBlock(g))) recruitOffer(g);
  else dismissOffer(g);
}

/** One of a zone partner's own quests done (alongside the hero's, or on its own: markStep): one less, and they like you more. */
export function partnerQuest(m: Mate): void {
  m.questsLeft = (m.questsLeft ?? 1) - 1;
  m.questSteps = 0;
  m.affinity = (m.affinity ?? Z.affinity.start) + Z.affinity.perQuest;
}

export function acceptInvite(g: Game): void {
  const v = g.zone.invite;
  if (!v) return;
  g.zone.invite = null;
  g.group.push(v.mate);
  // The partner takes their posture, a real cast, when the group next walks (pet.ts queueMateCast).
  g.unposed.add(v.mate.name);
  stat(g, 'groups');
  g.say(tr`Tu rejoins le groupe de ${v.mate.name} (${tr(v.mate.cls)}, ${ROLE_NOUN[v.mate.role]}) pour « ${v.quest} ».`, 'gold');
  // A carry shows at once: their level says it all.
  if (v.mate.traits.includes('carry')) {
    know(g, v.mate, 'carry');
    g.say(tr`${v.mate.name} est niveau ${v.mate.level} : ${g.content.traits.carry}, le temps d’une quête.`, 'gold');
  }
  g.touch('party', 'pops', 'tracker');
}

export function declineInvite(g: Game, expired = false): void {
  const v = g.zone.invite;
  if (!v) return;
  g.zone.invite = null;
  g.say(expired ? tr`L’invitation de ${v.mate.name} a expiré.` : tr`Tu as décliné l’invitation de ${v.mate.name}.`, 'faint');
  g.touch('pops');
}

/** "Inviter dans la guilde" on a partner who just left. */
export function recruitOffer(g: Game): void {
  const m = g.zone.offer;
  if (!m) return;
  // A full roster: refused, with the reason.
  const full = recruitBlock(g);
  if (full) {
    g.zone.offer = null;
    addContact(g, m, { met: roadMeeting(g) });
    g.say(full, 'red', 'guild');
    g.touch('pops');
    return;
  }
  // The renown rule is the same as the dungeon's: no draw.
  const why = renownRefusal(g, m);
  if (why) {
    g.zone.offer = null;
    g.say(tr`${m.name} décline : ${why}.`, 'red');
    addContact(g, m, { why: 'renown', met: roadMeeting(g) });
    g.touch('pops');
    return;
  }
  const C = CONFIG.guild.recruit;
  // A hopper says yes more easily (CONFIG.tags.rules.hopper.joinK).
  const ch = clamp(joinK(m) * clamp((g.player.rep - C.repPivot) / C.repDiv + ((m.affinity ?? Z.affinity.start) - C.zone.pivot) / C.zone.div, C.min, C.max), C.min, C.max);
  g.zone.offer = null;
  g.touch('pops');
  if (g.rng.zone.chance(ch)) joinGuild(g, m, true);
  else {
    g.say(tr`${m.name} décline : ${g.content.barks.recruitDecline}`, 'red');
    addContact(g, m, { why: 'declined', met: roadMeeting(g) });
  }
}

export function dismissOffer(g: Game): void {
  // A partner who leaves without joining is kept as a contact.
  if (g.zone.offer) addContact(g, g.zone.offer, { met: roadMeeting(g) });
  g.zone.offer = null;
  g.touch('pops');
}
