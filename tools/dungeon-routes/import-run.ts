import { spawn } from 'node:child_process';

/*
 * The full import, run by the dev server when a save could not patch the world (a creature kind it lacks: store.ts answers
 * `patched: false`): `node tools/import-cmangos/index.ts build` in a child process, one at a time, its last lines kept for the
 * tab's status line. The import rewrites world.json at its end, which reloads the workshop page on the same dungeon.
 */

export interface ImportState {
  state: 'idle' | 'running' | 'done' | 'failed';
  id?: string;
  startedAt?: number;
  /** How long it took (ms), once it ended. */
  ms?: number;
  /** The last lines of its output. */
  tail: string[];
}

let state: ImportState = { state: 'idle', tail: [] };

export const importState = (): ImportState => state;

/** Starts the import unless one is running; returns the state. */
export function startImport(root: string, id: string): ImportState {
  if (state.state === 'running') return state;
  const t0 = Date.now();
  state = { state: 'running', id, startedAt: t0, tail: [] };
  const child = spawn(process.execPath, ['tools/import-cmangos/index.ts', 'build'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const take = (b: Buffer) => {
    state.tail = [...state.tail, ...b.toString('utf8').split(/\r?\n/).filter(Boolean)].slice(-12);
  };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  child.on('error', (e) => {
    state = { ...state, state: 'failed', ms: Date.now() - t0, tail: [...state.tail, e.message].slice(-12) };
  });
  child.on('close', (code) => {
    state = { ...state, state: code === 0 ? 'done' : 'failed', ms: Date.now() - t0 };
  });
  return state;
}
