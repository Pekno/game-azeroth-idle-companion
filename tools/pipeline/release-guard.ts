/*
 * `node tools/pipeline/release-guard.ts <issue> [member…]`: has the owner stopped the release (#85)? Exit 0: it still runs; exit 3: `/stop`
 * took `pipe:release` off the issue (or a member left the batch). `tools/workflow/release.ts --land` runs it (RELEASE_GUARD) after CI
 * went green, right before the merge, so a `/stop` posted during the wait for CI merges nothing.
 */
import { batchOf, isTracker, releaseStopped } from './lib.ts';
import { batchMembers, loadIssue } from './pc.ts';

const [issue, ...members] = process.argv.slice(2).map(Number);
const home = process.cwd();
const { labels } = loadIssue(issue, home);
const topic = isTracker(labels) ? batchOf(labels) : null;
const listed = topic ? batchMembers(topic, home) : [];
process.exit(releaseStopped(labels, members, listed) ? 3 : 0);
