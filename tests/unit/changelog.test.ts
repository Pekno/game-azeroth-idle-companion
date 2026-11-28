import { describe, expect, it } from 'vitest';
import { CHANGELOG, GAME_VERSION, hasNotes, NOTES_MAX, releaseMarkdown, shippedReleases, unseenReleases, type Release } from '../../src/ui/changelog.ts';
import { frenchDate } from '../../src/ui/version.ts';
import { compareVersions, parseVersion } from '../../src/version.ts';

describe('the versions and their notes', () => {
  it('the game’s version is the top entry’s, a semantic version X.Y.Z', () => {
    expect(GAME_VERSION).toBe(CHANGELOG[0].version);
    expect(GAME_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('list each version once, newest first, each with its day and title; the notes start at v0.117.0 and the legacy vNN (up to 0.176.0) follow one another', () => {
    expect(CHANGELOG.at(-1)!.version).toBe('0.117.0');
    for (let i = 0; i < CHANGELOG.length; i++) {
      const r = CHANGELOG[i];
      // Written canonically: `X.Y.Z`, no `v`, no padding.
      expect(r.version, r.version).toMatch(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
      expect(frenchDate(r.date), r.date).not.toBe('');
      expect(r.title.trim(), String(r.version)).not.toBe('');
      for (const s of r.sections) {
        expect(s.head.trim()).not.toBe('');
        expect(s.items.length, `v${r.version} ${s.head}`).toBeGreaterThan(0);
        for (const item of s.items) expect(item.trim()).not.toBe('');
      }
      if (i > 0) {
        // Strictly newer than the one below it (semver order, not the text's); the legacy vNN were 0.NN.0, one after the other.
        expect(compareVersions(CHANGELOG[i - 1].version, r.version), `v${r.version}`).toBeGreaterThan(0);
        if (compareVersions(CHANGELOG[i - 1].version, '0.176.0') <= 0) expect(CHANGELOG[i - 1].version, `v${r.version}`).toBe(`0.${parseVersion(r.version)!.minor + 1}.0`);
        expect(CHANGELOG[i - 1].date >= r.date, `v${r.version}`).toBe(true);
      }
    }
  });

  it('show their day in French', () => {
    expect(frenchDate('2026-11-10')).toBe('10 nov. 2026');
    expect(frenchDate('2027-02-01')).toBe('1 févr. 2027');
    expect(frenchDate('2026-13-01')).toBe('');
    expect(frenchDate('')).toBe('');
  });
});

/** A release of the given minor: `rel(120)` is 0.120.0; `rel('0.120.1')` a fix. */
const ver = (v: number | string): string => (typeof v === 'number' ? `0.${v}.0` : v);
const rel = (v: number | string, items: string[] = ['x']): Release => ({ version: ver(v), date: '2026-11-10', title: `t${v}`, sections: items.length ? [{ head: 'Nouveautés', items }] : [] });
const versions = (rs: Release[]) => rs.map((r) => r.version);

describe('the notes a returning player reads', () => {
  // 0.119.0 changed nothing a player sees.
  const LIST = [rel(120), rel(119, []), rel(118), rel(117)];

  it('are the versions after the last one read, up to the one played, newest first, without the ones players can’t see', () => {
    expect(versions(unseenReleases('0.117.0', '0.120.0', LIST))).toEqual(['0.120.0', '0.118.0']);
    expect(versions(unseenReleases('0.118.0', '0.119.0', LIST))).toEqual([]);
    expect(hasNotes(LIST[1])).toBe(false);
  });

  it('read a version saved by an older build (the number NN of its vNN, or its text) as 0.NN.0', () => {
    expect(versions(unseenReleases(117, 120, LIST))).toEqual(['0.120.0', '0.118.0']);
    expect(versions(unseenReleases('117', '0.120.0', LIST))).toEqual(['0.120.0', '0.118.0']);
    expect(versions(unseenReleases('v118', 120, LIST))).toEqual(['0.120.0']);
  });

  it('are none once the version played was read (or a later one, from another tab)', () => {
    expect(unseenReleases('0.120.0', '0.120.0', LIST)).toEqual([]);
    expect(unseenReleases('0.120.0', '0.118.0', LIST)).toEqual([]);
  });

  it('are the latest version with lines alone for a roster from before the notes (or one that holds no version)', () => {
    expect(versions(unseenReleases(undefined, '0.119.0', LIST))).toEqual(['0.118.0']);
    expect(versions(unseenReleases('nonsense', '0.119.0', LIST))).toEqual(['0.118.0']);
  });

  it('follow the semver order: a fix lands between its minor and the next', () => {
    const list = [rel('0.121.0'), rel('0.120.2'), rel('0.120.1'), rel('0.120.0')];
    expect(versions(unseenReleases('0.120.1', '0.121.0', list))).toEqual(['0.121.0', '0.120.2']);
    // Ten after a hundred is not the text order.
    expect(versions(unseenReleases('0.9.0', '0.100.0', [rel('0.100.0'), rel('0.10.0'), rel('0.9.0')]))).toEqual(['0.100.0', '0.10.0']);
  });

  it('are the latest few after a long absence', () => {
    const many = Array.from({ length: NOTES_MAX + 4 }, (_, i) => rel(200 - i));
    const got = unseenReleases('0.1.0', '0.200.0', many);
    expect(got).toHaveLength(NOTES_MAX);
    expect(got[0].version).toBe('0.200.0');
  });
});

describe('a promotion’s GitHub Release', () => {
  const LIST = [rel(121), rel(120), rel(119, []), rel(118), rel(117)];

  it('ships every version after the previous promotion up to the promoted one; the first promotion, its version alone', () => {
    expect(versions(shippedReleases('0.120.0', '0.117.0', LIST))).toEqual(['0.120.0', '0.119.0', '0.118.0']);
    expect(versions(shippedReleases('0.117.0', null, LIST))).toEqual(['0.117.0']);
    // The previous promotion's tag may be a legacy vNN.
    expect(versions(shippedReleases('0.120.0', 117, LIST))).toEqual(['0.120.0', '0.119.0', '0.118.0']);
  });

  it('lists them as Markdown, each linked to its tag, saying when players can’t see one', () => {
    const md = releaseMarkdown([rel(119, []), { ...rel(118), sections: [{ head: 'Nouveautés', items: ['un', 'deux'] }, { head: 'Corrections', items: ['trois'] }] }], 'o/r');
    expect(md).toBe(
      '## [v0.119.0](https://github.com/o/r/tree/v119) · t119\n\n_2026-11-10_\n\n_Rien de visible pour les joueurs._\n\n' +
        '## [v0.118.0](https://github.com/o/r/tree/v118) · t118\n\n_2026-11-10_\n\n### Nouveautés\n- un\n- deux\n\n### Corrections\n- trois\n',
    );
    // From 0.177.0 on, the tag is the version's own.
    expect(releaseMarkdown([rel('0.177.1')], 'o/r')).toContain('[v0.177.1](https://github.com/o/r/tree/v0.177.1)');
  });
});
