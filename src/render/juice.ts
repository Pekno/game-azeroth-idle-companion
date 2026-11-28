import { BUDGET, reduced } from '../fx/anim.ts';
import type { Impact } from './combat.ts';
import { fxRng } from './pixel.ts';

/*
 * The fight's juice: what lands. Numbers rising off the struck (white blows, big yellow crits, red blows taken, green heals), the
 * scene shaking and holding still a few ms on the blows that count (fx/anim.ts BUDGET). All in real time, so it reads the
 * same at any game speed; shake and hitstop respect prefers-reduced-motion. The numbers are the client's damage font, so the
 * UI writes them over the scene, crisp (ui/plates.ts syncNumbers, from `numbers()`). What flies and what bursts on a body is the
 * pixelfx director's (render/fx-director.ts); the sparks this once threw are gone.
 */

/* ---------- numbers ---------- */

interface Num {
  id: number;
  text: string;
  col: string;
  big: boolean;
  x: number;
  y: number;
  vx: number;
  t: number;
  life: number;
}

/** A number where it shows this frame: its foot's middle on the scene (canvas px), and how opaque it is. */
export interface NumView {
  id: number;
  text: string;
  col: string;
  big: boolean;
  x: number;
  y: number;
  alpha: number;
}

/** The hero's blows in white, a teammate's in a softer grey; crits in gold. */
const NUM_COL = { hit: '#ffffff', mate: '#b8bcc8', crit: '#ffd36b', taken: '#ff5a4a', heal: '#7ad06a', word: '#9aa0ac' } as const;
/** Numbers alive at once: past it, plain blows wait their turn (crits, kills and heals never do). */
const MAX_NUMS = 9;

export class Juice {
  private nums: Num[] = [];
  private nextNum = 0;
  private shake = 0;
  /** Real ms the scene still holds still (hitstop). */
  hold = 0;
  /** Hitstops come at most this often (real ms), so a flurry doesn't stutter. */
  private holdCool = 0;

  /** Turns the blows that landed this frame into numbers, a shake and a hitstop. */
  add(impacts: readonly Impact[]): void {
    const calm = reduced();
    for (const b of impacts) {
      const tier = BUDGET[Math.min(3, b.power)];
      if (b.kind === 'word') {
        // A miss, a dodge, a parry, a resist, an absorb: a grey word in the numbers' font.
        if (this.nums.length < MAX_NUMS) this.number(b.word ?? '', NUM_COL.word, false, b.x, b.y, 700);
      } else if (b.tick) {
        // A tick of a damage or heal over time: a small number and no shake.
        if (this.nums.length < MAX_NUMS) this.number(b.kind === 'taken' ? `-${b.amount}` : b.kind === 'heal' ? `+${b.amount}` : String(b.amount), b.kind === 'taken' ? NUM_COL.taken : b.kind === 'heal' ? NUM_COL.heal : NUM_COL.mate, false, b.x, b.y, 500);
      } else if (b.kind === 'hit') {
        // As in the genre: the hero's crits and a boss's fall in big gold; a teammate's blows smaller and softer.
        const mine = !!b.by?.me;
        if (this.nums.length < MAX_NUMS || (b.power > 0 && mine) || b.power >= 2) {
          const big = (b.crit && mine) || b.power === 3;
          this.number(String(b.amount), b.crit ? NUM_COL.crit : mine ? NUM_COL.hit : NUM_COL.mate, big, b.x, b.y, big ? 900 : 650);
        }
        if (!calm) {
          this.shake = Math.max(this.shake, tier.shake);
          // ×2 is the game's top speed: the hitstop always fits.
          if (tier.hold && this.holdCool <= 0) {
            this.hold = tier.hold;
            this.holdCool = 260;
          }
        }
      } else if (b.kind === 'taken') {
        if (this.nums.length < MAX_NUMS || b.power > 0) this.number(`-${b.amount}`, NUM_COL.taken, false, b.x, b.y, 650);
        if (!calm && b.power > 0) this.shake = Math.max(this.shake, 1);
      } else {
        this.number(`+${b.amount}`, NUM_COL.heal, false, b.x, b.y, 850);
      }
    }
  }

  private number(text: string, col: string, big: boolean, x: number, y: number, life: number): void {
    // Side by side when several land together, and drifting apart a little.
    const n = this.nums.filter((v) => v.t < 250 && Math.abs(v.x - x) < 16).length;
    const spread = n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 11 : 0;
    this.nums.push({ id: this.nextNum++, text, col, big, x: x + spread + fxRng.int(5) - 2, y: y - (n % 3) * 4, vx: (fxRng.next() - 0.5) * 0.006, t: 0, life });
  }

  /** The numbers alive, where they show this frame: a quick pop up, then a slow rise; they fade only at the end. */
  numbers(): NumView[] {
    return this.nums.map((v) => {
      const q = v.t / v.life;
      const rise = q < 0.15 ? (q / 0.15) * 8 : 8 + (q - 0.15) * 14;
      return { id: v.id, text: v.text, col: v.col, big: v.big, x: v.x + v.vx * v.t, y: v.y - rise, alpha: q > 0.75 ? (1 - q) / 0.25 : 1 };
    });
  }

  /** Ages everything by `dt` real ms. */
  update(dt: number): void {
    this.hold = Math.max(0, this.hold - dt);
    this.holdCool -= dt;
    this.shake *= Math.pow(0.86, dt / 16.7);
    if (this.shake < 0.3) this.shake = 0;
    this.nums = this.nums.filter((v) => (v.t += dt) < v.life);
  }

  /** The scene's offset this frame (whole px). */
  offset(): [number, number] {
    if (!this.shake) return [0, 0];
    return [Math.round((fxRng.next() * 2 - 1) * this.shake), Math.round((fxRng.next() * 2 - 1) * this.shake * 0.6)];
  }
}
