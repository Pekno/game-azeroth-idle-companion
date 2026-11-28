import { describe, expect, it } from 'vitest';
import { bumpVersion, compareSemver, compareVersions, formatVersion, highestVersion, legacyVersion, LEGACY_LAST, normalizeVersion, parseVersion, tagOf } from '../../src/version.ts';
import { CHANGELOG } from '../../src/ui/changelog.ts';

describe('semantic versions', () => {
  it('parse X.Y.Z, with or without the v', () => {
    expect(parseVersion('0.177.0')).toEqual({ major: 0, minor: 177, patch: 0 });
    expect(parseVersion('v1.20.3')).toEqual({ major: 1, minor: 20, patch: 3 });
    expect(formatVersion(parseVersion('v1.20.3')!)).toBe('1.20.3');
  });

  it('read the legacy vNN, as a number or as text, as 0.NN.0', () => {
    expect(parseVersion(176)).toEqual({ major: 0, minor: 176, patch: 0 });
    expect(normalizeVersion('176')).toBe('0.176.0');
    expect(normalizeVersion('v176')).toBe('0.176.0');
    expect(normalizeVersion(' 117 ')).toBe('0.117.0');
    expect(formatVersion(legacyVersion(5))).toBe('0.5.0');
  });

  it('refuse anything else', () => {
    for (const bad of [0, -3, 1.5, NaN, Infinity, '', 'x', '1.2', '1.2.3.4', '1.2.x', 'v', '0', '-1', null, undefined, {}, [], '1.2.3-rc1']) {
      expect(parseVersion(bad), String(bad)).toBeNull();
    }
  });

  it('compare by number, not by text', () => {
    expect(compareVersions('0.9.0', '0.10.0')).toBeLessThan(0);
    expect(compareVersions('0.177.10', '0.177.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '0.999.999')).toBeGreaterThan(0);
    expect(compareVersions('0.176.0', 176)).toBe(0);
    expect(compareVersions(177, '0.176.0')).toBeGreaterThan(0);
    expect(compareSemver(legacyVersion(1), legacyVersion(2))).toBeLessThan(0);
    expect(() => compareVersions('nope', '0.1.0')).toThrow(/Not a version/);
  });

  it('bump: a fix keeps the minor, a minor zeroes the fix, a major zeroes both', () => {
    const v = parseVersion('0.176.3')!;
    expect(formatVersion(bumpVersion(v, 'fix'))).toBe('0.176.4');
    expect(formatVersion(bumpVersion(v, 'minor'))).toBe('0.177.0');
    expect(formatVersion(bumpVersion(v, 'major'))).toBe('1.0.0');
    expect(formatVersion(bumpVersion(parseVersion('1.4.9')!, 'major'))).toBe('2.0.0');
    // The input is not changed.
    expect(v).toEqual({ major: 0, minor: 176, patch: 3 });
  });

  it('find the highest of a list, ignoring what is no version', () => {
    expect(formatVersion(highestVersion(['v100', '0.99.0', 'x', 'v0.100.2', 150])!)).toBe('0.150.0');
    expect(highestVersion([])).toBeNull();
    expect(highestVersion(['x'])).toBeNull();
  });

  it('tag: the legacy versions keep their vNN tag, the next ones are vX.Y.Z', () => {
    expect(tagOf('0.176.0')).toBe('v176');
    expect(tagOf('0.117.0')).toBe('v117');
    expect(tagOf('0.177.0')).toBe('v0.177.0');
    expect(tagOf('0.176.1')).toBe('v0.176.1');
    expect(tagOf('1.0.0')).toBe('v1.0.0');
    expect(LEGACY_LAST).toBe(176);
  });

  it('the changelog’s own versions all parse, and v176 is its last legacy one', () => {
    for (const r of CHANGELOG) expect(parseVersion(r.version), r.version).not.toBeNull();
    expect(CHANGELOG.some((r) => r.version === '0.176.0')).toBe(true);
  });
});
