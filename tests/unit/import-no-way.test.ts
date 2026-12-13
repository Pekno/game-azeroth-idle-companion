import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Spot } from '../../src/content/types.ts';
import { assertNoWayUsed, dropNoWay } from '../../tools/import-cmangos/places.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The node places nobody can walk to (#317, 2026-12-13): `config.json` `positions.noWay` drops a node's cluster the walk grid proves has no way on foot.
 * The importer fails when an entry matches nothing.
 */

const config = JSON.parse(readFileSync(new URL('../../tools/import-cmangos/config.json', import.meta.url), 'utf8')) as { positions: { noWay: Array<{ zone: number; node: string; at: [number, number]; why: string }> } };
const noWay = config.positions.noWay;
const SPOTS: Spot[] = [[-100, 0, 50, 10], [-5622, -2317, 368, 11], [200, 300, 20, 4]];

describe('the places a node loses because no one can walk to them', () => {
  it('drops only the matching cluster, in the matching zone and node', () => {
    const used = new Set<number>();
    const out = dropNoWay(SPOTS, 400, 'node:1735@400', noWay, used);
    expect(out).toEqual([SPOTS[0], SPOTS[2]]);
    expect([...used]).toEqual([0]);
    expect(dropNoWay(SPOTS, 401, 'node:1735@400', noWay, new Set())).toEqual(SPOTS);
    expect(dropNoWay(SPOTS, 400, 'node:9@400', noWay, new Set())).toEqual(SPOTS);
  });

  it('an entry that matches nothing is an error, naming the node and its place', () => {
    expect(() => assertNoWayUsed(noWay, new Set())).toThrow(/noWay\[0\].*node:1735@400.*matches nothing/);
    expect(() => assertNoWayUsed(noWay, new Set([0, 1]))).not.toThrow();
    const far = dropNoWay([[-5000, -2000, 10, 3]], 400, 'node:1735@400', noWay, new Set());
    expect(far).toHaveLength(1);
  });

  it('every entry says why, and names a node of its zone in the world', () => {
    expect(noWay).toHaveLength(2);
    for (const w of noWay) {
      expect(w.why.length).toBeGreaterThan(80);
      const z = CONTENT.zones.find((q) => q.id === `zone:${w.zone}`)!;
      expect(z.nodes.some((n) => n.id === w.node)).toBe(true);
    }
  });

  it('the world holds no place at the two cliff nodes, and keeps the other places of both nodes', () => {
    const at = (zone: number, node: string) => CONTENT.zones.find((q) => q.id === `zone:${zone}`)!.nodes.find((n) => n.id === node)!.at!;
    const iron = at(400, 'node:1735@400');
    expect(iron.some((s) => Math.hypot(s[0] + 5622, s[1] + 2317) <= 2)).toBe(false);
    expect(iron).toHaveLength(11);
    const lotus = at(3, 'node:142140@3');
    expect(lotus.some((s) => Math.hypot(s[0] + 6583, s[1] + 3132) <= 2)).toBe(false);
    expect(lotus).toHaveLength(4);
  });
});
