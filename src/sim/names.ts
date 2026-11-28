import type { Content } from '../content/types.ts';
import { fnv1a } from './rng.ts';

/*
 * Every player the hero meets has a name of their own, and it is their id (their face, their gear, the meters, the guild's
 * roster all key on it). A name is three or four of the base's syllables end to end (`playerNames`: start + middle(s) + end).
 * The save keeps one number per faction, how many people it has met (`namesMet`): the n-th one's name is a scrambled
 * permutation of n, so a name never comes back until the whole space has gone by, nothing is kept per person, and no random
 * stream is touched. validate.ts checks that the pieces can't glue into one word two ways.
 */

/** How many names the pieces make: start + middle + end, and start + middle + middle + end. */
export function nameSpace(content: Content): number {
  const { start, middle, end } = content.playerNames;
  return start.length * middle.length * end.length * (1 + middle.length);
}

/** The smallest even number of bits that holds `n` values: the Feistel network's two halves are equal. */
function halfBits(n: number): number {
  let bits = 2;
  while (2 ** bits < n) bits += 2;
  return bits / 2;
}

/** A round's mixing of one half (a 32-bit multiply and a shift, on the key and the round). */
function round(x: number, key: number, i: number): number {
  let h = Math.imul(x ^ key ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const ROUNDS = 4;

/**
 * Where `index` lands in a permutation of [0, n), by `key`: a Feistel network over a power of 4 (always a bijection), walked
 * again whenever it lands past n (Black and Rogaway's cycle walking, which keeps it a bijection of [0, n)). It has no visible
 * order, where a plain multiply would step each syllable by a constant from one person to the next.
 */
export function scramble(index: number, n: number, key: number): number {
  const half = halfBits(n);
  const size = 2 ** half;
  let v = index;
  do {
    let l = Math.floor(v / size);
    let r = v % size;
    for (let i = 0; i < ROUNDS; i++) {
      const next = l ^ (round(r, key, i) & (size - 1));
      l = r;
      r = next;
    }
    v = l * size + r;
  } while (v >= n);
  return v;
}

/** The name at a place of the space: the three-syllable names first, then the four-syllable ones. */
function nameAt(content: Content, at: number): string {
  const { start, middle, end } = content.playerNames;
  const three = start.length * middle.length * end.length;
  const four = at >= three;
  let v = four ? at - three : at;
  const e = end[v % end.length];
  v = Math.floor(v / end.length);
  const m2 = four ? middle[v % middle.length] : '';
  if (four) v = Math.floor(v / middle.length);
  const m1 = middle[v % middle.length];
  v = Math.floor(v / middle.length);
  return start[v] + m1 + m2 + e;
}

/**
 * The name of the `index`-th person a faction meets. `sideKey` is the faction's id, so the two factions of a roster don't walk
 * the names in the same order. An index past the space wraps around: old names come back (after years of play), never a crash.
 */
export function playerName(content: Content, index: number, sideKey: string): string {
  const n = nameSpace(content);
  const i = ((index % n) + n) % n;
  return nameAt(content, scramble(i, n, fnv1a(sideKey)));
}
