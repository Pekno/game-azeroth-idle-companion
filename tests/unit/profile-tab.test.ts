import { describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { mateMastery } from '../../src/sim/mastery.ts';
import { guildMate, newMember } from '../../src/sim/members.ts';
import { Rng } from '../../src/sim/rng.ts';
import type { ContactSave, FormerSave, GuildMember, Mate, Role } from '../../src/sim/types.ts';
import { masteryShown } from '../../src/ui/kit.ts';
import { memberProfile } from '../../src/ui/profile.ts';
import { profileBody, profileHead, profileSubject } from '../../src/ui/profile-tab.ts';
import { CONTENT, game } from './helpers/content.ts';

// The pictures are cut in a browser; the markup around them is what is tested.
vi.mock('../../src/assets/index.ts', async (orig) => ({ ...(await orig<typeof import('../../src/assets/index.ts')>()), classIcon: () => 'class.png', itemIcon: () => 'item.png', im: () => '<img>', uiIcon: () => 'ui.png', uiIconSide: () => 8, uiIconHeight: () => 8 }));
vi.mock('../../src/render/monsters.ts', async (orig) => ({ ...(await orig<typeof import('../../src/render/monsters.ts')>()), heroFace: () => 'face.png' }));

/* Inspect's « Profil » tab (issue #577): who each name resolves to, what the head and the blocks say, and that they only read. */

const member = (name: string, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: 'Guerrier', race: 'humain', gender: 'm', role: 'tank', level: 30, loyalty: 80, gs: 40, xp: 0, traits: [], known: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1,
  mastery: 62, pvpMastery: 83, insight: 40, insightPvp: 10, ...over,
});
const contact = (name: string, over: Partial<ContactSave> = {}): ContactSave => ({ name, cls: 'Mage', role: 'dps', level: 30, traits: [], known: [], ...over });
const former = (name: string): FormerSave => ({ ...contact(name), left: 0, was: 'trial', insight: 100, insightPvp: 0 });

/** A game with one person of each kind: a member, an applicant, a contact, a former member and a stranger of the group. */
function world(over: Partial<GuildMember> = {}) {
  const g = game(7);
  g.player.guild.founded = true;
  g.player.guild.members.push(member('Brogan', over));
  g.player.guild.applicants.push(contact('Ysolde'));
  g.player.guild.contacts.push(contact('Fenric'));
  g.player.guild.former.push(former('Aldric'));
  const role: Role = 'dps';
  const stranger: Mate = { ...newMember(g, new Rng(3), role, true), temp: true, questsLeft: 3 };
  g.group.push(stranger);
  return { g, stranger };
}

const subject = (g: ReturnType<typeof game>, name: string) => profileSubject(g, name)!;
const body = (g: ReturnType<typeof game>, name: string): string => profileBody(g, subject(g, name));
const head = (g: ReturnType<typeof game>, name: string): string => profileHead(g, subject(g, name));

/** The markers are found, one after the other. */
function ordered(html: string, markers: string[]): void {
  const at = markers.map((m) => html.indexOf(m));
  for (const [i, m] of markers.entries()) expect(at[i], m).toBeGreaterThanOrEqual(0);
  expect(at).toEqual([...at].sort((a, b) => a - b));
}

describe('profileSubject', () => {
  it('resolves each kind, and nobody else', () => {
    const { g, stranger } = world();
    expect(subject(g, 'Brogan').kind).toBe('member');
    expect(subject(g, 'Ysolde')).toMatchObject({ kind: 'contact', e: { applicant: true } });
    expect(subject(g, 'Fenric')).toMatchObject({ kind: 'contact', e: { applicant: false } });
    expect(subject(g, 'Aldric').kind).toBe('former');
    expect(subject(g, stranger.name).kind).toBe('stranger');
    expect(profileSubject(g, 'Personne')).toBeNull();
  });
  it('takes a member of the group as a member, and ignores one who has left', () => {
    const { g, stranger } = world();
    g.group.push(guildMate(g.member('Brogan')!, false));
    expect(subject(g, 'Brogan').kind).toBe('member');
    stranger.gone = true;
    expect(profileSubject(g, stranger.name)).toBeNull();
  });
});

describe('the mastery word', () => {
  it('is masteryShown’s, the same the gear tab reads for that member', () => {
    for (const insight of [10, 40, 70, 100]) {
      const { g } = world({ insight });
      const m = g.member('Brogan')!;
      const shown = masteryShown(m, insight).text;
      // Inspect's gear tab, for a member walking with the hero (ui/inspect.ts): read through mateMastery.
      const mate = guildMate(m, false);
      expect(masteryShown({ name: m.name, traits: m.traits, mastery: mateMastery(g, mate) }, insight).text).toBe(shown);
      expect(body(g, 'Brogan')).toContain(insight >= 100 ? `<b style="color:#8fb4ff">${shown}</b>` : `<b class="pword">${shown}</b>`);
    }
  });
  it('is « ? » for a stranger and a contact, both kinds', () => {
    const { g, stranger } = world();
    for (const name of [stranger.name, 'Ysolde', 'Fenric']) {
      const html = body(g, name);
      expect(html.match(/<b class="pword">\?<\/b>/g)).toHaveLength(2);
      expect(html).toContain('-même : «');
    }
  });
});

describe('the head', () => {
  it('says the loyalty threshold from the config, for a member alone', () => {
    const { g, stranger } = world();
    expect(head(g, 'Brogan')).toContain(`<div class="pdim">Sous ${CONFIG.guild.leaveBelowLoyalty}, ils s’en vont.</div>`);
    for (const name of [stranger.name, 'Ysolde', 'Aldric']) expect(head(g, name)).not.toContain('Loyauté');
  });
  it('says where each one stands', () => {
    const { g, stranger } = world();
    expect(head(g, 'Ysolde')).toContain('Candidat');
    expect(head(g, 'Fenric')).toContain('Contact');
    expect(head(g, 'Aldric')).toContain('Ancien membre : rejeté à l’essai');
    stranger.rivalGuild = 'Les Loups';
    expect(head(g, stranger.name)).toContain('&lt;Les Loups&gt;');
  });
});

describe('the body', () => {
  it('has a member’s blocks in order, with the training, the trial and a rival’s offer as text', () => {
    const { g } = world({ trial: true, got: [] });
    g.player.guild.courtship = { name: 'Brogan', by: 'Les Loups', left: 600_000 };
    ordered(body(g, 'Brogan'), [
      'Membre depuis le', '>Équipement<', 'Maîtrise JcE', '>Avec toi<', '>Métiers<', '>Étiquettes<', '>Entraînement<', 'À l’essai', 'Offre de « Les Loups »',
    ]);
  });
  it('has a contact’s, a former member’s and a stranger’s blocks in order', () => {
    const { g, stranger } = world();
    for (const name of ['Ysolde', 'Aldric']) ordered(body(g, name), ['>Verdict<', '>Équipement<', 'Maîtrise JcE', '>Métiers<', '>Étiquettes vues<']);
    ordered(body(g, stranger.name), ['>Recrutement<', '>Équipement<', 'Maîtrise JcE', '>Avec toi<', 'Encore 3 quêtes', '>Métiers<', '>Étiquettes<']);
  });
  it('only reads: no button, no field, no action', () => {
    const { g, stranger } = world({ trial: true, insight: 100, got: [Object.values(CONTENT.items)[0].id!] });
    g.player.gold = 1e9;
    g.player.guild.courtship = { name: 'Brogan', by: 'Les Loups', left: 600_000 };
    // A training that can go: the line the pane ends with « Entraîner ».
    expect(body(g, 'Brogan')).toMatch(/JcE : .*min · /);
    expect(body(g, 'Brogan')).toContain('data-pid=');
    for (const name of ['Brogan', 'Ysolde', 'Fenric', 'Aldric', stranger.name]) {
      const html = head(g, name) + body(g, name);
      expect(html).not.toContain('<button');
      expect(html).not.toContain('<input');
      expect(html).not.toMatch(/ data-(?!pid=|tip=)[a-z]/);
    }
  });
});

describe('the guild’s pane', () => {
  it('keeps the loyalty line and the mastery word, and leaves the rest to the tab', () => {
    for (const insight of [10, 70, 100]) {
      const { g } = world({ insight });
      const m = g.member('Brogan')!;
      const pane = memberProfile(g, m);
      expect(pane).toContain('data-inspect-tab="profile"');
      expect(pane).toContain(`<div class="pdim">Sous ${CONFIG.guild.leaveBelowLoyalty}, ils s’en vont.</div>`);
      const word = `<span class="plab">Maîtrise JcE</span><b class="pword">${masteryShown(m, insight).text}</b>`;
      expect(pane).toContain(word);
      expect(pane).toContain(`Évaluation : ${insight >= 100 ? 'connue' : 'à l’arrêt'}`);
      // The tab's row says the same word (a known one is a number beside its bar).
      expect(body(g, 'Brogan')).toContain(`>${masteryShown(m, insight).text}</b>`);
      expect(pane).not.toContain('Métiers');
      expect(pane).not.toContain('Avec toi');
      expect(pane).not.toContain('Étiquettes');
    }
  });
});
