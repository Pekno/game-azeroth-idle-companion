/*
 * `node tools/workflow/gate-part.ts`: one part of a gate, in a job of `.github/workflows/pipeline-gate.yml` (fanout.ts). The part
 * is the job's matrix entry, in GATE_PART as JSON: a shard of the unit tests, a shard of the e2e, or some balance blocks. Its
 * output is shown as it comes and kept in `gate-out/part.log`; `gate-out/result.json` says how it ended, `gate-out/snapshot.json`
 * is a balance run's snapshot and `gate-out/screens/` the e2e's screenshots. The job uploads that folder whatever the outcome.
 */
import { spawn } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PART_OUT, parsePart, partCommand } from './fanout.ts';

const part = parsePart(process.env.GATE_PART);
if (!part) {
  console.error('GATE_PART is not a part of a gate (fanout.ts: an id, a kind, a shard, arguments).');
  process.exit(1);
}
const root = process.cwd();
const out = join(root, PART_OUT);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// A balance run looks for the machine's gate lock here even when told not to wait for it.
mkdirSync(join(root, 'local', 'workflow'), { recursive: true });

const args = partCommand(part);
console.log(`${part.id}: node ${args.join(' ')}`);
const log = createWriteStream(join(out, 'part.log'));
const t0 = Date.now();
const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...(part.kind === 'e2e' ? { E2E_PORT: '4174' } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', (d: Buffer) => {
  process.stdout.write(d);
  log.write(d);
});
child.stderr.on('data', (d: Buffer) => {
  process.stderr.write(d);
  log.write(d);
});
const finish = (code: number): void => {
  const seconds = Math.round((Date.now() - t0) / 1000);
  const screens = join(root, 'test-results', 'screens');
  if (part.kind === 'e2e' && existsSync(screens)) cpSync(screens, join(out, 'screens'), { recursive: true });
  writeFileSync(join(out, 'result.json'), `${JSON.stringify({ id: part.id, code, seconds })}\n`);
  log.end(() => process.exit(code));
};
child.on('error', (e) => {
  log.write(`\n${e.message}\n`);
  finish(1);
});
child.on('close', (code) => finish(code ?? 1));
