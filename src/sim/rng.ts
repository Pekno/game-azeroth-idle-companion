/**
 * Seeded PRNG (mulberry32, same generator the prototype used for dungeon maps).
 * The simulation never calls Math.random: every random draw goes through an Rng,
 * so the same seed and the same commands always replay the same game.
 */
export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = seed | 0;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    const a = (this.s = (this.s + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [0, n). */
  int(n: number): number {
    return (this.next() * n) | 0;
  }

  /** Float in [a, b). */
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(list: readonly T[]): T {
    return list[this.int(list.length)];
  }

  /** Picks by weight, with a single draw. Weights are ≥ 0 and the list is not empty. */
  weighted<T>(list: readonly T[], weight: (x: T) => number): T {
    let total = 0;
    for (const x of list) total += weight(x);
    let r = this.next() * total;
    for (const x of list) {
      r -= weight(x);
      if (r < 0) return x;
    }
    return list[list.length - 1];
  }

  /** Like pick, but safe on an empty list. */
  pickOr<T>(list: readonly T[], fallback: T): T {
    return list.length ? this.pick(list) : fallback;
  }

  /** Unbiased Fisher-Yates shuffle, returns a copy. */
  shuffle<T>(list: readonly T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** A new independent stream derived from this one. */
  fork(): Rng {
    return new Rng(this.int(0x7fffffff) ^ 0x5bd1e995);
  }

  /**
   * A new stream seeded from this one's state and a salt, WITHOUT advancing this one: a side stream (the fight's avoid rolls) that
   * leaves every draw of the main stream where it was.
   */
  branch(salt: number): Rng {
    return new Rng(Math.imul(this.s ^ salt, 0x9e3779b1) ^ (salt >>> 3));
  }

  get state(): number {
    return this.s;
  }
}

/** A fresh 31-bit seed from a stream. */
export const newSeed = (rng: Rng): number => rng.int(0x7fffffff);

/** FNV-1a, 32 bits: a stable number from a string, with no stream to advance. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
