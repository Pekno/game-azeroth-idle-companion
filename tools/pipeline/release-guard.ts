/*
 * `node tools/pipeline/release-guard.ts <issue> [member…]`: has the owner stopped the release (#85)? Exit 0: it still runs (the only exit that lets the merge go on); exit 1: the labels could not be read after retries (nothing merges); exit 3: `/stop`
 * took `pipe:release` off the issue (or a member left the batch). `tools/workflow/release.ts --land` runs it (RELEASE_GUARD) after CI
 * went green, right before the merge, so a `/stop` posted during the wait for CI merges nothing.
 */
import { batchOf, isTracker, readRetrying, releaseStopped } from './lib.ts';
import { batchMembers, loadIssue } from './pc.ts';

const [issue, ...members] = process.argv.slice(2).map(Number);
const home = process.cwd();
try {
  // A failed read is retried, then ends with exit 1: neither a stop (3) nor a go (0), so `--land` merges nothing.
  const stopped = readRetrying(() => {
    const { labels } = loadIssue(issue, home);
    const topic = isTracker(labels) ? batchOf(labels) : null;
    const listed = topic ? batchMembers(topic, home) : [];
    return releaseStopped(labels, members, listed);
  });
  process.exit(stopped ? 3 : 0);
} catch (e) {
  console.error(`The labels of #${issue} could not be read: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
