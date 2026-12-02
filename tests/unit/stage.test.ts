import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initTownInfo } from '../../src/assets/sheets.ts';
import { CLIENT } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { FLOOR_H, FLOOR_W } from '../../src/assets/dungeon-maps.ts';
import { MAP_H, MAP_W } from '../../src/sim/map.ts';
import { H as PIXEL_H, W as PIXEL_W } from '../../src/render/pixel.ts';
import { GZ as SCENE_GZ, LW as SCENE_LW } from '../../src/render/scene.ts';
import { CHEST_X, SPOT, STOP } from '../../src/render/events.ts';
import { HOME } from '../../src/render/slots.ts';
import { COME_FADE_PX, comeFade } from '../../src/render/zone-scene.ts';
import { STROLL_SPEED, strangerAt } from '../../src/render/events.ts';
import { ROAD_SPEED } from '../../src/render/walk.ts';
import type { ZoneState } from '../../src/sim/zone.ts';
import { FEET as TOWN_FEET_FROM_STYLE, townLayout } from '../../src/render/town-style.ts';
import { boxFor, layoutFor } from '../../src/ui/layout.ts';
import * as S from '../../src/render/stage.ts';
import { pictureSize, type ClientPicture } from '../../src/assets/types.ts';

/*
 * The scene's size and its named places (render/stage.ts). At this size the stage and the view are the same width and the
 * stage sits left of the canvas (OX < 0: the fight is centred): this file pins every anchor's value, and the two kinds of
 * anchor (stage-relative, edge-relative).
 */

const pace = CONFIG.zone.pace;

const INFO = JSON.parse(readFileSync(join('src', 'assets', 'sheets', 'town.json'), 'utf8')) as Record<string, unknown>;
beforeAll(() => initTownInfo(INFO));

// Other tests rely on the default view (the stage's width): every test here puts it back.
afterEach(() => {
  S.setViewWidth(S.STAGE_W);
});

describe('the scene size', () => {
  it('is 384 x 216 with the ground line at H - 76', () => {
    expect([S.STAGE_W, S.W, S.H, S.OX, S.GZ, S.LW]).toEqual([384, 384, 216, -47, 140, 640]);
    expect(S.GZ).toBe(S.H - 76);
  });

  it('is what pixel.ts and scene.ts re-export', () => {
    expect([PIXEL_W, PIXEL_H, SCENE_GZ, SCENE_LW]).toEqual([S.W, S.H, S.GZ, S.LW]);
  });

  it("keeps the sim's monsters on the stage: they start 12 px past its edge and walk 92 px", () => {
    expect(pace.mobStartX).toBe(S.STAGE_W + 12);
    expect(pace.mobStartX - pace.mobStopX).toBe(92);
    expect([pace.mobStartX, pace.mobStopX]).toEqual([396, 304]);
  });
});

describe('the stage-relative anchors', () => {
  it('stand at the values the stage gives them', () => {
    expect(S.PARTY_GAP).toBe(67);
    expect(S.PARTY_HOME).toEqual([190, 164, 138]);
    expect(S.FOE_MAX_X).toBe(317);
    expect(S.LEEROY_X).toBe(243);
    expect([S.EVENT_STOP_X, S.EVENT_SPOT_X, S.GATHER_X]).toEqual([216, 211, 201]);
    expect(S.ARENA_OX).toBe(4);
    expect(S.ARENA_HOME).toEqual([242, 216, 190, 164, 138]);
    expect([S.ARENA_BOSS_X, S.ARENA_PACK_X, S.ARENA_PULLED_X, S.ARENA_PATROL_X]).toEqual([306, 292, 356, 364]);
    expect(S.ARENA_CROWD_X).toEqual([18, 252]);
    expect(S.ARENA_FLOOR).toBe(156);
    expect(S.ARENA_CROWD_FEET).toEqual([142, 146, 150]);
  });

  it('are the ones the files use', () => {
    expect(HOME).toEqual([190, 164, 138]);
    expect([STOP, SPOT, CHEST_X]).toEqual([216, 211, 217]);
  });

  it('follow the sim\'s stop, less the party gap', () => {
    expect(S.PARTY_HOME[0]).toBe(S.OX + pace.mobStopX - S.PARTY_GAP);
    expect(S.PARTY_HOME[0] - S.PARTY_HOME[1]).toBe(26);
    expect(S.LEEROY_X).toBe(S.OX + pace.mobStopX - 14);
  });
});

describe('the edge-relative anchors', () => {
  it('stand at the values the stage gives them', () => {
    expect(S.JOIN_EDGE_X).toBe(394);
    expect([S.CENTER_X, S.CENTER_Y]).toEqual([192, 108]);
  });

  it('follow the canvas width', () => {
    expect(S.JOIN_EDGE_X).toBe(S.W + 10);
    expect(S.CENTER_X).toBe(S.W / 2);
    expect(S.CENTER_Y).toBe(S.H / 2);
  });
});

describe('the Town anchors', () => {
  it('stand at the values the stage gives them', () => {
    expect(S.TOWN_FEET).toBe(160);
    expect(TOWN_FEET_FROM_STYLE).toBe(160);
    expect(S.TOWN_LINE_FEET).toEqual([164, 162, 166]);
    expect(S.INN_DOOR_X).toBe(241);
    expect([S.TOWN_WIN_X1, S.TOWN_STAGE_X, S.TOWN_HERO_X]).toEqual([265, 301, 279]);
    expect(S.TOWN_WALK_OUT).toBe(947);
  });

  it('hang from the ground line and the Town window (at the left of the screen, issue #67), not from the canvas centre', () => {
    expect(S.TOWN_FEET).toBe(S.GZ + 20);
    // The window's right edge on the canvas: its left (256 screen px) and its frame's width (180 canvas px), 3 screen px a canvas px.
    expect(S.TOWN_WIN_X1).toBe(Math.round(S.TOWN_WIN_LEFT / S.SCREEN_PER_PX + S.TOWN_WIN_W));
    // ... which is the merchant frame's own width (client.json's art) at the Town window's scale, and the CSS's left edge.
    const frame = (CLIENT as { art: Record<string, ClientPicture> }).art.merchantFrame;
    expect(S.TOWN_WIN_W).toBe(pictureSize(frame)[0]);
    const css = readFileSync(join('src', 'styles', 'main', 'town', 'town.css'), 'utf8');
    expect(S.TOWN_WIN_LEFT).toBe(Number(/\.win\.town\{left:(\d+)px/.exec(css)![1]));
    // ... just right of the player frame (issue #183): the frame's 8 px left, its own width at 3 screen px a frame px, an 8 px gap.
    const player = (CLIENT as { art: Record<string, ClientPicture> }).art.playerFrame;
    expect(S.TOWN_WIN_LEFT).toBe(8 + pictureSize(player)[0] * 3 + 8);
    expect(S.INN_DOOR_X).toBe(S.TOWN_WIN_X1 - 24);
    expect(S.TOWN_STAGE_X).toBe(S.TOWN_WIN_X1 + 36);
    expect(S.TOWN_HERO_X).toBe(S.TOWN_STAGE_X - 22);
  });
});

describe('the page', () => {
  const html = readFileSync('index.html', 'utf8');
  const sizeOf = (id: string): [number, number] => {
    const m = new RegExp(`<canvas id="${id}"[^>]*?width="(\\d+)" height="(\\d+)"`).exec(html);
    expect(m, `index.html has no canvas #${id}`).not.toBeNull();
    return [Number(m![1]), Number(m![2])];
  };

  it('draws the scene on canvases of the scene size', () => {
    expect(sizeOf('sc')).toEqual([S.W, S.H]);
    expect(sizeOf('tp')).toEqual([S.W, S.H]);
  });

  it("draws the dungeon map on a canvas of the floor pictures' size (1002×668, their 3:2 on the layout's 300×200), whatever the scene's", () => {
    expect(sizeOf('mapc')).toEqual([FLOOR_W, FLOOR_H]);
    expect([FLOOR_W, FLOOR_H]).toEqual([1002, 668]);
    expect([MAP_W, MAP_H]).toEqual([300, 200]);
    expect(FLOOR_W / FLOOR_H).toBeCloseTo(MAP_W / MAP_H, 2);
  });
});

describe('the layers', () => {
  it('keep the simulation free of the render: nothing under src/sim imports render/stage.ts', () => {
    const files = (readdirSync('src/sim', { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const text = readFileSync(`src/sim/${f}`, 'utf8');
      expect(/from\s+['"][^'"]*render\/[^'"]*['"]/.test(text), `${f} imports the render`).toBe(false);
      expect(/stage\.ts['"]/.test(text), `${f} imports stage.ts`).toBe(false);
    }
  });
});

describe('the view width', () => {
  /** Every anchor that follows the view, by name. */
  const stageKind = () => ({
    PARTY_HOME: S.PARTY_HOME, FOE_MAX_X: S.FOE_MAX_X, LEEROY_X: S.LEEROY_X, EVENT_STOP_X: S.EVENT_STOP_X, EVENT_SPOT_X: S.EVENT_SPOT_X, EVENT_CHEST_X: S.EVENT_CHEST_X, GATHER_X: S.GATHER_X,
    ARENA_HOME: S.ARENA_HOME, ARENA_BOSS_X: S.ARENA_BOSS_X, ARENA_PACK_X: S.ARENA_PACK_X, ARENA_PULLED_X: S.ARENA_PULLED_X, ARENA_PATROL_X: S.ARENA_PATROL_X, ARENA_CROWD_X: S.ARENA_CROWD_X,
  });
  const flat = (o: Record<string, number | readonly number[]>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? [v] : [...v]]));

  it('is clamped to the stage and the widest backdrop, and snapped down to a multiple of 4', () => {
    expect(S.setViewWidth(100)).toBe(384);
    expect(S.setViewWidth(9999)).toBe(504);
    expect(S.setViewWidth(450)).toBe(448);
    expect(S.W).toBe(448);
    expect(S.setViewWidth(Number.NaN)).toBe(384);
    expect(S.OX).toBe(-47);
  });

  it("centres the fight: its middle at the canvas's middle, unless that puts the third slot behind the chat", () => {
    const mid = (stage: number) => S.OX + stage;
    // The middle is halfway between the leader's slot and the first monster's spot.
    expect(S.FIGHT_MID_X).toBe((pace.mobStopX - S.PARTY_GAP + pace.mobStopX + S.FOE_NEAR_DX) / 2);
    for (const w of [384, 400, 440, 448, 452, 480, 504]) {
      S.setViewWidth(w);
      const free = Math.round(S.W / 2 - S.FIGHT_MID_X);
      if (free >= S.THIRD_SLOT_MIN_X - (pace.mobStopX - S.PARTY_GAP - 52)) expect(S.OX, `${w}`).toBe(free);
      else expect(S.PARTY_HOME[2], `${w}`).toBe(S.THIRD_SLOT_MIN_X);
      // The third slot never goes behind the chat, and the whole stage's anchors are in the canvas.
      expect(S.PARTY_HOME[2], `${w}`).toBeGreaterThanOrEqual(S.CHAT_EDGE_X);
      expect(S.PARTY_HOME[2]).toBeGreaterThanOrEqual(S.THIRD_SLOT_MIN_X);
      expect(mid(pace.mobStartX), `${w}`).toBeLessThan(S.W);
      expect(S.ARENA_CROWD_X[0], `${w}`).toBeGreaterThanOrEqual(0);
    }
    S.setViewWidth(384);
    expect(mid(S.FIGHT_MID_X) / S.W).toBeCloseTo(0.59, 1);
    S.setViewWidth(440);
    expect(S.OX).toBe(-47);
    expect(mid(S.FIGHT_MID_X) / S.W).toBeCloseTo(0.51, 1);
    S.setViewWidth(504);
    expect(S.OX).toBe(-20);
    expect(Math.abs(mid(S.FIGHT_MID_X) - S.CENTER_X)).toBeLessThanOrEqual(0.5);
  });

  it('moves the stage-relative anchors by OX and the edge-relative ones by the width (384 to 504)', () => {
    const narrow = flat(stageKind());
    const edgeNarrow = [S.JOIN_EDGE_X, S.CENTER_X, S.INN_DOOR_X, S.TOWN_WIN_X1, S.TOWN_STAGE_X, S.TOWN_HERO_X, S.GLUE_CROP_X];
    const townNarrow = [S.INN_DOOR_X, S.TOWN_WIN_X1, S.TOWN_STAGE_X, S.TOWN_HERO_X];
    const ox384 = S.OX;
    const arena384 = S.ARENA_OX;
    S.setViewWidth(504);
    expect(S.OX).toBe(-20);
    const wide = flat(stageKind());
    // Every stage anchor moves with the stage (the crowd's left bound is the canvas's, not the stage's).
    for (const [k, v] of Object.entries(narrow)) {
      if (k === 'ARENA_CROWD_X') expect(wide[k], k).toEqual([v[0], v[1] + S.ARENA_OX - arena384]);
      else if (k.startsWith('ARENA')) expect(wide[k], k).toEqual(v.map((x) => x + S.ARENA_OX - arena384));
      else expect(wide[k], k).toEqual(v.map((x) => x + S.OX - ox384));
    }
    // ... the same stage in a wider canvas: the sim's own start and stop are stage coordinates, 27 px further in.
    expect(S.OX + pace.mobStartX).toBe(376);
    expect(S.PARTY_HOME[0]).toBe(S.OX + pace.mobStopX - S.PARTY_GAP);
    expect([S.JOIN_EDGE_X, S.CENTER_X]).toEqual([514, 252]);
    // The Town's anchors hang from the window at the screen's left, whatever the view's width: they don't move.
    expect([S.INN_DOOR_X, S.TOWN_WIN_X1, S.TOWN_STAGE_X, S.TOWN_HERO_X]).toEqual(townNarrow);
    expect(S.GLUE_CROP_X).toBe(0);
    expect(S.JOIN_EDGE_X - edgeNarrow[0]).toBe(120);
    expect(S.CENTER_X - edgeNarrow[1]).toBe(60);
    // The walk-out still ends at the canvas's right edge (one pixel in: the formula's own).
    expect(S.INN_DOOR_X + S.TOWN_WALK_OUT * 0.15).toBeCloseTo(S.W - 1, 0);
  });

  it("places the arena the same way: its fifth slot clear of the chat, its crowd and patrol's start in the canvas", () => {
    for (const w of [384, 420, 448, 504]) {
      S.setViewWidth(w);
      expect(S.ARENA_HOME[4], `${w}`).toBeGreaterThanOrEqual(S.THIRD_SLOT_MIN_X);
      expect(S.ARENA_HOME[0] - S.ARENA_HOME[1]).toBe(26);
      expect(S.ARENA_CROWD_X[0], `${w}`).toBeGreaterThanOrEqual(0);
      expect(S.ARENA_CROWD_X[1], `${w}`).toBeLessThanOrEqual(S.ARENA_HOME[0] + 11);
      // The arena's middle is at the canvas's, unless its fifth slot would go behind the chat.
      const free = Math.round(S.W / 2 - S.ARENA_MID_X);
      expect(S.ARENA_OX, `${w}`).toBe(Math.max(free, S.THIRD_SLOT_MIN_X - (S.ARENA_HOME[4] - S.ARENA_OX)));
      expect(S.ARENA_PATROL_X + S.PATROL_APPROACH_PX, `${w}`).toBeLessThan(S.W + 90);
    }
  });

  it('keeps the party a fixed way into the stage, whatever the width', () => {
    for (const w of [384, 420, 504]) {
      S.setViewWidth(w);
      expect(S.PARTY_HOME[0] - S.PARTY_HOME[1]).toBe(26);
      expect(S.PARTY_HOME[0] - S.OX).toBe(237);
      expect(S.FOE_MAX_X - S.OX).toBe(364);
      expect(S.OX).toBeLessThan(0);
    }
  });

  it('is what pixel.ts and the other re-exports read, live', () => {
    S.setViewWidth(504);
    expect([PIXEL_W, HOME[0], STOP, SPOT, CHEST_X]).toEqual([504, 217, 243, 238, 244]);
  });

  it('calls its listeners when the width changes, and not when it stays', () => {
    const seen: number[] = [];
    S.onViewWidth((w) => seen.push(w));
    S.setViewWidth(384);
    S.setViewWidth(480);
    S.setViewWidth(481);
    expect(seen).toEqual([480]);
  });

  it('keeps the Town street offset (the inn door under the window, at the left) whatever the width, and the street is wider than any view', () => {
    const L = townLayout('human');
    const narrow = L.ox;
    // The door's screen x is the anchor's own: the offset puts the door's middle there.
    expect(Math.round(L.doorCx) - L.ox).toBe(S.INN_DOOR_X);
    S.setViewWidth(504);
    expect(narrow - L.ox).toBe(0);
    expect(S.OX).toBe(-20);
    expect(L.width).toBeGreaterThanOrEqual(S.GLUE_PIC_W);
  });
});

describe('the page box and the screen', () => {
  const table: Array<[number, number, [number, number], number]> = [
    // window, box, screen width
    [1280, 720, [1280, 720], 1152],
    [1920, 940, [1920, 940], 1320],
    [1920, 1080, [1920, 1080], 1152],
    [1440, 900, [1440, 810], 1152],
    [1680, 720, [1680, 720], 1512],
    [2560, 1080, [1920, 1080], 1152],
    [3440, 1440, [1920, 1080], 1152],
    [1000, 700, [1000, 562.5], 1152],
    [800, 600, [960, 540], 1152],
  ];
  it.each(table)('a %i x %i window gives a %j box and a screen %i wide', (w, h, box, screen) => {
    const b = boxFor(w, h);
    expect([b.width, b.height]).toEqual(box);
    expect(layoutFor(b.width, b.height).screenW).toBe(screen);
  });

  it('keeps the screen between 16:9 and 21:9 in steps of 12, centred in its box', () => {
    for (let w = 960; w <= 1920; w += 37) {
      for (const h of [540, 600, 720, 823, 940, 1080]) {
        const b = boxFor(w, h);
        const l = layoutFor(Math.round(b.width), Math.round(b.height));
        expect(l.screenW % 12).toBe(0);
        expect(l.screenW).toBeGreaterThanOrEqual(1152);
        expect(l.screenW).toBeLessThanOrEqual(1512);
        expect(l.dx).toBeLessThan(12 * l.k + 1);
        expect((l.screenW / 3) % 4).toBe(0);
      }
    }
  });
});

describe('a pack coming into the view', () => {
  const at = (x: number, phase = 'come') => comeFade({ phase, mobX: x } as unknown as ZoneState);

  it('stands on the ground at the sim start, inside the canvas at every width, and fades in over its first stretch of approach', () => {
    for (const w of [384, 440, 504]) {
      S.setViewWidth(w);
      expect(S.OX + pace.mobStartX, `${w}`).toBeLessThan(S.W);
      expect(at(pace.mobStartX)).toBe(0);
      expect(at(pace.mobStartX - COME_FADE_PX / 2)).toBeCloseTo(0.5, 5);
      expect(at(pace.mobStartX - COME_FADE_PX)).toBe(1);
      expect(at(pace.mobStopX)).toBe(1);
      expect(at(pace.mobStartX, 'fight')).toBe(1);
    }
  });

  it("fades in over about a third of a second of the monsters' own pace", () => {
    expect(COME_FADE_PX / pace.mobSpeed).toBeGreaterThan(300);
    expect(COME_FADE_PX / pace.mobSpeed).toBeLessThan(400);
  });
});

describe('a stranger on the road', () => {
  const A = { gx: 200, at: 1000 };
  const trace = (leaveAt: number | null) => Array.from({ length: 2001 }, (_, t) => strangerAt(A, t, leaveAt));

  it("strolls at no more than half the road's pace over the ground, in and out", () => {
    expect(STROLL_SPEED).toBeLessThanOrEqual(ROAD_SPEED);
    const tr = trace(1500);
    for (let t = 1; t < tr.length; t++) expect(Math.abs(tr[t].gx - tr[t - 1].gx)).toBeLessThanOrEqual(STROLL_SPEED + 1e-9);
  });

  it('strolls in from the right, stands where they arrive, and strolls off to the right', () => {
    const tr = trace(1500);
    expect(tr[0].gx).toBeGreaterThan(A.gx);
    expect(tr[0].moving).toBe(true);
    expect(tr[1000].gx).toBeCloseTo(A.gx, 6);
    expect(tr[1200].moving).toBe(false);
    expect(tr[1500].leaving).toBe(false);
    expect(tr[1600].leaving).toBe(true);
    expect(tr[2000].gx).toBeGreaterThan(A.gx);
  });
});
