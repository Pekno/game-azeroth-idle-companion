/*
 * Semantic versions `X.Y.Z` (major, minor, fix), the game's version scheme since v0.177.0 (the owner, 2026-11-28).
 * The older `vNN` (an integer, v1 to v176) is read as `v0.NN.0`, so the order is continuous (v176 = 0.176.0) and v1.0.0 stays free
 * for a real launch. Pure, with no DOM and no Node: src/ui, src/save, vite.config.ts and tools/ import it.
 */

/** A parsed version. */
export interface Semver {
  major: number;
  minor: number;
  patch: number;
}

/** How a release moves the version: `fix` (Z + 1), `minor` (Y + 1, Z = 0) or `major` (X + 1, Y = Z = 0). */
export type Bump = 'major' | 'minor' | 'fix';

/** `0.177.0` and `v0.177.0`. */
const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/;
/** The legacy `176` and `v176`. */
const LEGACY = /^v?(\d+)$/;

/** A legacy `vNN` number as a version: 176 is 0.176.0. */
export function legacyVersion(n: number): Semver {
  return { major: 0, minor: n, patch: 0 };
}

/**
 * Reads a version from `0.177.0`, `v0.177.0`, a legacy `v176` / `'176'` or a legacy number (176): null for anything else
 * (a negative or fractional number, a text, a version with a missing part).
 */
export function parseVersion(raw: unknown): Semver | null {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw > 0 ? legacyVersion(raw) : null;
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  const m = SEMVER.exec(s);
  if (m) return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
  const l = LEGACY.exec(s);
  return l && Number(l[1]) > 0 ? legacyVersion(Number(l[1])) : null;
}

/** `0.177.0`, with no `v`. */
export function formatVersion(v: Semver): string {
  return `${v.major}.${v.minor}.${v.patch}`;
}

/** The canonical `X.Y.Z` of anything `parseVersion` reads; null otherwise. */
export function normalizeVersion(raw: unknown): string | null {
  const v = parseVersion(raw);
  return v ? formatVersion(v) : null;
}

/** Negative, zero or positive as `a` is before, equal to or after `b` (the versions' own order, not the text's). */
export function compareSemver(a: Semver, b: Semver): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/** Compares two versions given as text or legacy numbers; one that does not parse throws (a changelog entry is always valid). */
export function compareVersions(a: string | number, b: string | number): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) throw new Error(`Not a version: ${!x ? String(a) : String(b)}`);
  return compareSemver(x, y);
}

/** The version `bump` after `v`. */
export function bumpVersion(v: Semver, bump: Bump): Semver {
  if (bump === 'major') return { major: v.major + 1, minor: 0, patch: 0 };
  if (bump === 'minor') return { major: v.major, minor: v.minor + 1, patch: 0 };
  return { major: v.major, minor: v.minor, patch: v.patch + 1 };
}

/** The last version that was a `vNN` integer: v176 (0.176.0). Its tag, and every one before it, is still `vNN`. */
export const LEGACY_LAST = 176;

/** The git tag of a version: `v0.177.0`, but `v176` for the versions up to 0.176.0, which were tagged as integers. */
export function tagOf(version: string): string {
  const v = parseVersion(version);
  if (!v) throw new Error(`Not a version: ${version}`);
  return v.major === 0 && v.patch === 0 && v.minor <= LEGACY_LAST ? `v${v.minor}` : `v${formatVersion(v)}`;
}

/** The highest of `versions` (the ones that parse); null when none does. */
export function highestVersion(versions: readonly unknown[]): Semver | null {
  let best: Semver | null = null;
  for (const raw of versions) {
    const v = parseVersion(raw);
    if (v && (!best || compareSemver(v, best) > 0)) best = v;
  }
  return best;
}
