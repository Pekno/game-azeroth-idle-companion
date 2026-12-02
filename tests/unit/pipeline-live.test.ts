import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import { runLive } from '../../tools/pipeline/pc.ts';
import { agentLine, teeArgs } from '../../tools/pipeline/tee.ts';

const dir = mkdtempSync(join(tmpdir(), 'ga-live-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const TEE = join(process.cwd(), 'tools', 'pipeline', 'tee.ts');

describe('the live runner: a stage’s log moves while its tool works', () => {
  it('reads its own arguments off the front, and refuses a list with no program', () => {
    expect(teeArgs(['o', 'e', '--', 'git', 'status'])).toEqual({ out: 'o', err: 'e', shell: false, agent: null, cmd: 'git', args: ['status'] });
    expect(teeArgs(['o', 'e', '--shell', '--agent', 's.jsonl', 'QA', '--', 'claude', '-p', 'x'])).toEqual({ out: 'o', err: 'e', shell: true, agent: { stream: 's.jsonl', who: 'QA' }, cmd: 'claude', args: ['-p', 'x'] });
    expect(teeArgs(['o', 'e', '--'])).toBeNull();
    expect(teeArgs(['o', '--', 'git'])).toBeNull();
    expect(teeArgs(['o', 'e', '--nope', '--', 'git'])).toBeNull();
  });

  it('shows what the program prints, keeps stdout and stderr apart for the caller, and ends with its exit code', () => {
    const script = join(dir, 'p.mjs');
    writeFileSync(script, "console.log('one');console.error('oops');console.log('two');process.exit(3);");
    const [out, err] = [join(dir, 'out'), join(dir, 'err')];
    const r = spawnSync(process.execPath, [TEE, out, err, '--', process.execPath, script], { encoding: 'utf8' });
    expect(r.status).toBe(3);
    // The log holds both streams; the files hold each.
    expect(r.stdout).toContain('one');
    expect(r.stdout).toContain('oops');
    expect(readFileSync(out, 'utf8').split(/\r?\n/).filter(Boolean)).toEqual(['one', 'two']);
    expect(readFileSync(err, 'utf8').trim()).toBe('oops');
  });

  it('a persona’s stream goes to its file and is not echoed', () => {
    const script = join(dir, 'a.mjs');
    writeFileSync(script, "console.log(JSON.stringify({ type: 'result', result: 'done' }));");
    const [out, err, stream] = [join(dir, 'aout'), join(dir, 'aerr'), join(dir, 'a.jsonl')];
    const r = spawnSync(process.execPath, [TEE, out, err, '--agent', stream, 'QA', '--', process.execPath, script], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain('result');
    expect(JSON.parse(readFileSync(stream, 'utf8'))).toEqual({ type: 'result', result: 'done' });
    expect(readFileSync(out, 'utf8')).toBe('');
  });

  it('an agent’s line says its turns and what it is doing', () => {
    const stream = [
      JSON.stringify({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'src/sim/run.ts' } }] } }),
      JSON.stringify({ type: 'assistant', message: { id: 'm2', content: [{ type: 'tool_use', name: 'Edit', input: { file_path: 'src/sim/run.ts' } }] } }),
    ].join('\n');
    const line = agentLine('builder', stream, 125_000);
    expect(line).toContain('builder, 2 min: 2 turns');
    expect(line).toContain('run.ts');
    expect(agentLine('builder', '', 5_000)).toBe('  … builder, 5 s: 0 turns');
  });

  it('runLive gives the stage what run gave it: the code, stdout and stderr', () => {
    const script = join(dir, 'q.mjs');
    writeFileSync(script, "console.log('Next version: v1.2.3');console.error('warn');process.exit(2);");
    const r = runLive('a tool', process.execPath, [script], dir, process.env, 1);
    expect(r).toEqual({ code: 2, out: expect.stringMatching(/^Next version: v1\.2\.3\r?\n$/), err: expect.stringMatching(/^warn\r?\n$/) });
  });
});
