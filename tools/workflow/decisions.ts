/*
 * `npm run decisions:audit [-- --fix]`: the open issues whose bookkeeping lags behind the owner's answer (docs/commands/workflow.md).
 * An answer on an issue (« **Decided (the owner, …)** ») must carry the `decided` label (or `task`, without `decided`), lose `decision`,
 * and be recorded under `## Decided` of its topic's page in `docs/design/decisions/` (CLAUDE.md, « Starting work »).
 * Reads the issues with `gh`; `--fix` sets the labels (the docs are written by hand). Exits 1 while a problem is left.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { capture, DECISION_FIX, decisionProblems, git, type IssueInfo, recordedIssues } from './lib.ts';

const { values } = parseArgs({ options: { fix: { type: 'boolean', default: false } } });
const top = git(['rev-parse', '--show-toplevel']);

function gh(args: readonly string[]): string {
  const r = capture('gh', args, { cwd: top });
  if (r.code !== 0) {
    console.error(`gh ${args.join(' ')} failed:\n${r.out}`);
    process.exit(2);
  }
  return r.out;
}

interface GhIssue {
  number: number;
  title: string;
  labels: { name: string }[];
  comments: { body: string }[];
}

const raw = JSON.parse(gh(['issue', 'list', '--state', 'open', '--limit', '1000', '--json', 'number,title,labels,comments'])) as GhIssue[];
const issues: IssueInfo[] = raw.map((i) => ({ number: i.number, title: i.title, labels: i.labels.map((l) => l.name), comments: i.comments.map((c) => c.body) }));

const dir = join(top, 'docs', 'design', 'decisions');
const pages = readdirSync(dir)
  .filter((f) => f.endsWith('.md'))
  .map((f) => readFileSync(join(dir, f), 'utf8'));
let problems = decisionProblems(issues, recordedIssues(pages));

if (values.fix) {
  for (const p of problems) {
    if (p.kind === 'unrecorded') continue;
    const args = p.kind === 'unlabelled' ? ['--add-label', 'decided'] : ['--remove-label', p.kind === 'still-decided' ? 'decided' : 'decision'];
    console.log(`$ gh issue edit ${p.number} ${args.join(' ')}`);
    gh(['issue', 'edit', String(p.number), ...args]);
  }
  problems = problems.filter((p) => p.kind === 'unrecorded');
}

console.log(`${issues.length} open issues, ${issues.filter((i) => i.labels.includes('decided')).length} labelled decided.`);
if (problems.length === 0) {
  console.log('Every answered issue is labelled `decided` or `task` and recorded in docs/design/decisions/.');
  process.exit(0);
}
for (const kind of Object.keys(DECISION_FIX) as (keyof typeof DECISION_FIX)[]) {
  const list = problems.filter((p) => p.kind === kind);
  if (list.length === 0) continue;
  console.log(`\n${list.length} ${DECISION_FIX[kind]}:`);
  for (const p of list) console.log(`  #${p.number} ${p.title}`);
}
if (!values.fix && problems.some((p) => p.kind !== 'unrecorded')) console.log('\n`--fix` sets the labels; the docs are written by hand.');
process.exit(1);
