import { CHANGELOG, GAME_VERSION, releaseMarkdown, shippedReleases } from '../src/ui/changelog.ts';
import { compareVersions, normalizeVersion } from '../src/version.ts';

/*
 * The deploy's view of src/ui/changelog.ts (.github/workflows/deploy.yml):
 *   node tools/release-notes.ts --version                      the game's version (the top entry), e.g. 0.177.0
 *   node tools/release-notes.ts --title                        the GitHub Release's name, « v0.177.0 · <title> »
 *   node tools/release-notes.ts --since <X.Y.Z|none> --repo <o/r>  its body: every version after X.Y.Z (the previous promotion) up to
 *                                                              the game's, newest first, each linked to its tag
 * A legacy `vNN` (v176) is read as 0.176.0 wherever a version is given.
 */

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const top = CHANGELOG[0];

const ci = args.indexOf('--compare');
if (ci >= 0) {
  // `--compare <a> <b>`: -1, 0 or 1 as a is before, equal to or after b (the deploy's « is this an older version than the latest release? »).
  const a = normalizeVersion(args[ci + 1]);
  const b = normalizeVersion(args[ci + 2]);
  if (!a || !b) {
    console.error(`--compare takes two versions, not ${args[ci + 1]} and ${args[ci + 2]}.`);
    process.exit(1);
  }
  process.stdout.write(`${Math.sign(compareVersions(a, b))}\n`);
} else if (args.includes('--version')) {
  process.stdout.write(`${GAME_VERSION}\n`);
} else if (args.includes('--title')) {
  process.stdout.write(`v${top.version} · ${top.title}\n`);
} else {
  const since = opt('--since');
  const repo = opt('--repo') ?? 'Pekno/game-azeroth-idle-companion';
  const from = since === undefined || since === 'none' || since === '' ? null : normalizeVersion(since);
  if (since !== undefined && since !== 'none' && since !== '' && from === null) {
    console.error(`--since takes a version (X.Y.Z, or a legacy vNN) or none, not ${since}.`);
    process.exit(1);
  }
  process.stdout.write(releaseMarkdown(shippedReleases(GAME_VERSION, from !== null && compareVersions(from, GAME_VERSION) < 0 ? from : null), repo));
}
