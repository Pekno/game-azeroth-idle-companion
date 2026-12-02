/*
 * `node tools/pipeline/land-guard.ts <issue>`: has the owner stopped the landing (#85)? Exit 0: it still runs (the only exit that lets the merge go on); exit 1: the labels could not be read after retries (nothing merges); exit 3: `/stop`
 * took `pipe:land` off the issue. `tools/workflow/land.ts --merge` runs it (LAND_GUARD) after CI
 * went green, right before the merge, so a `/stop` posted during the wait for CI merges nothing.
 */
import { readRetrying, landStopped } from './lib.ts';
import { loadIssue } from './pc.ts';

const issue = Number(process.argv[2]);
const home = process.cwd();
try {
  // A failed read is retried, then ends with exit 1: neither a stop (3) nor a go (0), so `--merge` merges nothing.
  const stopped = readRetrying(() => {
    return landStopped(loadIssue(issue, home).labels);
  });
  process.exit(stopped ? 3 : 0);
} catch (e) {
  console.error(`The labels of #${issue} could not be read: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
