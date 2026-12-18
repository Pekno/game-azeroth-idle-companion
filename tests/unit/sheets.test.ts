import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { npcRaceIds, npcSheetKeys } from '../../src/assets/npc-sheets.ts';
import { GZ, LW, STAGE_W } from '../../src/render/stage.ts';
import { LANDMARK_MID } from '../../src/render/scene.ts';
import { FLORA_KEY_RE, FLORA_KINDS, FLORA_SET_RE, floraOf, glueInfo, initFloraInfo, glueSceneOf, heroSheetKey, initSheets, initGlueInfo, initTransportInfo, riderSheetKey, transportDisplay, transportInfo, type GlueInfo, type TownInfo, type TransportInfo } from '../../src/assets/sheets.ts';
import { glueInfoOf, type GlueScene } from '../../tools/bake-models/glues.ts';
import { scaleMarks } from '../../tools/bake-models/town.ts';
import { scaleTransportMarks } from '../../tools/bake-models/transports.ts';
import { hoverPx, towerOf, towerRise } from '../../src/render/road-water.ts';
import { floorColorsOf, variantsOf, type FloraPiece } from '../../tools/bake-models/flora.ts';
import { classSign, SERVICE_PIECE, SERVICE_SIGNS } from '../../src/render/town-style.ts';
import { creatureLooks, objectDisplays, questObjectDisplays, steedDisplays } from '../../src/content/displays.ts';
import { formOf, heroSpec, mateSpec, starterEquipment } from '../../src/render/actor.ts';
import { NPC_POSES, POSE_FRAMES, POSES, type Pose } from '../../src/render/body.ts';
import { anchorOf, CELLS, frameBoxes, MONSTER_FRAMES, MONSTER_POSES, OBJECT_FRAMES, NODE_FRAMES, NODE_POSES, OBJECT_POSES, STEED_POSES } from '../../src/render/sheet.ts';
import { canPlay, factionOf, playableClasses } from '../../src/sim/hero.ts';
import { Game } from '../../src/sim/game.ts';

import { GENDERS } from '../../src/sim/types.ts';
import { BASE, CLIENT, CONTENT, trainedSave } from './helpers/content.ts';

/*
 * The baked sheets (src/assets/sheets/): the files are what the game asks for, in the layout render/sheet.ts slices.
 * Read here with pngjs; the game's own loading and slicing need a browser (the e2e).
 */

const DIR = join('src', 'assets', 'sheets');
const names = (kind: 'heroes' | 'monsters' | 'steeds' | 'riders' | 'objects' | 'nodes' | 'npcs') => (existsSync(join(DIR, kind)) ? readdirSync(join(DIR, kind)) : []).filter((f) => f.endsWith('.png')).sort();

/** A PNG's header: its size and colour type, without decoding it. */
function header(file: string): { w: number; h: number; type: number; depth: number } {
  const fd = openSync(file, 'r');
  const b = Buffer.alloc(26);
  readSync(fd, b, 0, 26, 0);
  closeSync(fd);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), depth: b[24], type: b[25] };
}

const heroTriples = (): string[] =>
  CONTENT.races.flatMap((r) => playableClasses(CONTENT).flatMap((c) => (canPlay(CONTENT, r.id, c) ? GENDERS.map((g) => heroSheetKey(r.id, c, g)) : [])));

/** A hero-layout sheet is 4 cells wide, a row of cells for each of `poses`, indexed (a hero's has the swim last, a game person's has none). */
function expectHeroLayout(kind: string, files: string[], poses: readonly Pose[] = POSES): void {
  for (const f of files) {
    const h = header(join(DIR, kind, f));
    const cell = h.w / 4;
    expect(CELLS, f).toContain(cell);
    expect(h.h, f).toBe(poses.length * cell);
    expect(h.type, f).toBe(3);
  }
}

/** Frames where POSE_FRAMES says and nothing after; the ghost row carries its own outline colour, never the baked #100c12. */
function expectHeroFrames(kind: string, files: string[], poses: readonly Pose[] = POSES): void {
  for (const f of files) {
    const png = PNG.sync.read(readFileSync(join(DIR, kind, f)));
    const cell = png.width / 4;
    const boxes = frameBoxes(png.data, png.width, png.height, cell);
    poses.forEach((pose, row) => {
      boxes[row].forEach((b, col) => expect(!!b, `${f} ${pose} ${col}`).toBe(col < POSE_FRAMES[pose]));
    });
    const ghost = POSES.indexOf('ghost');
    let outlined = 0;
    for (let y = ghost * cell; y < (ghost + 1) * cell; y++) {
      for (let x = 0; x < png.width; x++) {
        const i = (y * png.width + x) * 4;
        if (png.data[i + 3] && png.data[i] === 16 && png.data[i + 1] === 12 && png.data[i + 2] === 18) outlined++;
      }
    }
    expect(outlined, `${f} ghost row`).toBe(0);
  }
}

describe('frameBoxes', () => {
  it('finds the opaque box of each cell, null for an empty one', () => {
    // Two cells of 4 px side by side (8 × 8), the second row left empty.
    const w = 8;
    const h = 8;
    const rgba = new Uint8Array(w * h * 4);
    const put = (x: number, y: number) => rgba.set([9, 9, 9, 255], (y * w + x) * 4);
    put(1, 2);
    put(2, 3);
    put(5, 0);
    expect(frameBoxes(rgba, w, h, 4)).toEqual([
      [{ x0: 1, y0: 2, x1: 3, y1: 4 }, { x0: 1, y0: 0, x1: 2, y1: 1 }],
      [null, null],
    ]);
  });

  it('anchors the feet of the cell at (cell / 2, cell - 3) in the crop', () => {
    expect(anchorOf({ x0: 20, y0: 10, x1: 30, y1: 40 }, 48)).toEqual({ ax: 4, ay: 35 });
  });
});

describe('hero sheets', () => {
  const files = names('heroes');

  it('are exactly the legal race × class × gender, with NFC names', () => {
    for (const f of files) expect(f, f).toBe(f.normalize('NFC'));
    const want = heroTriples().map((k) => `${k}.png`).sort();
    expect(want).toHaveLength(80);
    expect(files).toEqual(want);
  });

  it('are indexed PNGs of 4 cells × 19 rows (the swim last, #301), cell 48 to 192', () => {
    expectHeroLayout('heroes', files);
  });

  it('end with a swim row of 4 frames, the body low, under the height of a standing hero', () => {
    for (const f of files) {
      const png = PNG.sync.read(readFileSync(join(DIR, 'heroes', f)));
      const cell = png.width / 4;
      const row = frameBoxes(png.data, png.width, png.height, cell)[POSES.indexOf('swim')];
      expect(row.filter(Boolean), f).toHaveLength(POSE_FRAMES.swim);
      const wide = row.filter((b) => b && b.x1 - b.x0 > b.y1 - b.y0).length;
      expect(wide, f).toBeGreaterThanOrEqual(3);
    }
  });

  it('hold a frame where the pose has one and nothing after, the ghost row pre-tinted', () => {
    expectHeroFrames('heroes', files);
  });

  it('a human man stands about as tall as a painted one (≈ 26 px)', () => {
    const png = PNG.sync.read(readFileSync(join(DIR, 'heroes', 'humain.Guerrier.m.png')));
    const cell = png.width / 4;
    const idle = frameBoxes(png.data, png.width, png.height, cell)[POSES.indexOf('idle')][0]!;
    expect(Math.abs(anchorOf(idle, cell).ay - 26)).toBeLessThanOrEqual(3);
  });

  it('are what heroSpec and mateSpec point at: a sheet for a legal pair, none for the others', () => {
    let legal = 0;
    for (const r of CONTENT.races) {
      for (const c of playableClasses(CONTENT)) {
        for (const g of GENDERS) {
          const m = mateSpec(CONTENT, { cls: c, race: r.id, gender: g, role: 'dps' });
          const h = heroSpec(CONTENT, { cls: c, race: r.id, gender: g, equipment: starterEquipment(CONTENT, c, r.id) });
          if (canPlay(CONTENT, r.id, c)) {
            legal++;
            expect(m.sheet?.key, `${r.id} ${c} ${g}`).toBe(heroSheetKey(r.id, c, g));
            expect(h.sheet).toEqual(m.sheet);
            expect(files).toContain(`${m.sheet?.key}.png`);
          } else {
            expect(m.sheet, `${r.id} ${c} ${g}`).toBeUndefined();
            expect(h.sheet).toBeUndefined();
          }
        }
      }
    }
    expect(legal).toBe(80);
  });
});

describe('monster sheets', () => {
  const files = names('monsters');

  it('registers a look by <display>[.<mh>.<oh>] and refuses another name', () => {
    const urls = (m: Record<string, string>) => ({ heroes: {}, monsters: m });
    expect(() => initSheets(urls({ 'monsters/123.45.0.png': 'x' }))).not.toThrow();
    expect(() => initSheets(urls({ 'monsters/123.45.png': 'x' }))).toThrow(/<display>\[\.<mh>\.<oh>\]/);
  });

  it('are exactly the displays the world draws and the druids’ forms (this fails until the bake has finished)', () => {
    const have = new Set(files.map((f) => f.replace(/\.png$/, '')));
    const want = creatureLooks(CONTENT);
    const missing = want.filter((d) => !have.has(d));
    const extra = [...have].filter((d) => !want.includes(d));
    expect({ files: files.length, wanted: want.length, missing: missing.length, extra: extra.length }).toEqual({ files: want.length, wanted: want.length, missing: 0, extra: 0 });
  });

  it('are indexed PNGs of 4 cells × 5 rows', () => {
    for (const f of files) {
      expect(f, f).toMatch(/^\d+(\.\d+\.\d+)?\.png$/);
      const h = header(join(DIR, 'monsters', f));
      const cell = h.w / 4;
      expect(CELLS, f).toContain(cell);
      expect(h.h, f).toBe(MONSTER_POSES.length * cell);
      expect(h.type, f).toBe(3);
    }
  });

  // Decoding the ≈ 2,240 sheets takes ≈ 5-10 s.
  it('draw every frame of every row', { timeout: 60_000 }, () => {
    for (const f of files) {
      const png = PNG.sync.read(readFileSync(join(DIR, 'monsters', f)));
      const boxes = frameBoxes(png.data, png.width, png.height, png.width / 4);
      for (const [row, r] of boxes.entries()) expect(r.every(Boolean), `${f} ${MONSTER_POSES[row]}`).toBe(true);
      expect(boxes[0]).toHaveLength(MONSTER_FRAMES);
    }
  });
});

/** The displays of the flyers a side's flight masters give (the world's zones'). */
function sideFlyers(side: 'alliance' | 'horde'): number[] {
  const ids = new Set(CONTENT.zones.map((z) => z.flyers[side]));
  return CONTENT.flyers.filter((f) => ids.has(f.id)).map((f) => f.display);
}

describe('steed sheets', () => {
  const files = names('steeds');

  it('are exactly the races’ two mounts and the world’s flyers', () => {
    const want = steedDisplays(CONTENT).map((d) => `${d}.png`).sort();
    expect(want).toHaveLength(20);
    expect(files).toEqual(want);
  });

  it('are indexed PNGs of 4 cells × 2 rows, every frame drawn', { timeout: 30_000 }, () => {
    for (const f of files) {
      const h = header(join(DIR, 'steeds', f));
      const cell = h.w / 4;
      expect(CELLS, f).toContain(cell);
      expect(h.h, f).toBe(STEED_POSES.length * cell);
      expect(h.type, f).toBe(3);
      const png = PNG.sync.read(readFileSync(join(DIR, 'steeds', f)));
      for (const [row, r] of frameBoxes(png.data, png.width, png.height, cell).entries()) expect(r.every(Boolean) && r.length === 4, `${f} ${STEED_POSES[row]}`).toBe(true);
    }
  });
});

describe('object sheets', () => {
  const files = names('objects');

  it('are exactly the base’s objectDisplays', () => {
    expect(files).toEqual(objectDisplays(CONTENT).map((d) => `${d}.png`).sort());
    expect(files).toEqual(['259.png']);
  });

  it('are indexed PNGs of 4 cells × 3 rows, a frame drawn where the pose has one and nothing after', () => {
    for (const f of files) {
      const h = header(join(DIR, 'objects', f));
      const cell = h.w / 4;
      expect(CELLS, f).toContain(cell);
      expect(h.h, f).toBe(OBJECT_POSES.length * cell);
      expect(h.type, f).toBe(3);
      const png = PNG.sync.read(readFileSync(join(DIR, 'objects', f)));
      for (const [row, r] of frameBoxes(png.data, png.width, png.height, cell).entries()) {
        const pose = OBJECT_POSES[row];
        expect(r.map(Boolean), `${f} ${pose}`).toEqual(r.map((_, c) => c < OBJECT_FRAMES[pose]));
      }
    }
  });
});

describe('node sheets', () => {
  const files = names('nodes');
  // The displays of the world's resource nodes (src/content/displays.ts nodeDisplays, once the importer has written them) and of the objects its quests gather from or use (questObjectDisplays: same pipeline, one `stand` row).
  const wanted = [...new Set([...CONTENT.zones.flatMap((z) => ((z as { nodes?: Array<{ display: number }> }).nodes ?? []).map((n) => n.display)), ...questObjectDisplays(CONTENT)])].sort((a, b) => a - b);

  it('are exactly the displays of the world’s nodes and of the objects its quests use', () => {
    expect(files).toEqual(wanted.map((d) => `${d}.png`).sort());
  });

  it('are indexed PNGs of 4 cells × 1 row, every frame drawn', () => {
    for (const f of files) {
      const h = header(join(DIR, 'nodes', f));
      const cell = h.w / 4;
      expect(CELLS, f).toContain(cell);
      expect(h.h, f).toBe(NODE_POSES.length * cell);
      expect(h.type, f).toBe(3);
      const png = PNG.sync.read(readFileSync(join(DIR, 'nodes', f)));
      for (const [row, r] of frameBoxes(png.data, png.width, png.height, cell).entries()) {
        const pose = NODE_POSES[row];
        expect(r.map(Boolean), `${f} ${pose}`).toEqual(r.map((_, c) => c < NODE_FRAMES[pose]));
      }
    }
  });
});

describe('rider sheets', () => {
  const files = names('riders');

  it('are exactly every hero on its race’s two mounts and its side’s flyers', () => {
    const want = CONTENT.races
      .flatMap((r) => {
        const side = factionOf(CONTENT, r)?.id === 'alliance' ? 'alliance' : 'horde';
        const displays = [...r.mountDisplays, ...sideFlyers(side)];
        return heroTriples().filter((k) => k.startsWith(`${r.id}.`)).flatMap((k) => displays.map((d) => `${riderSheetKey(k, d)}.png`));
      })
      .sort();
    expect(want).toHaveLength(320);
    for (const f of files) expect(f, f).toBe(f.normalize('NFC'));
    expect(files).toEqual(want);
  });

  it('are indexed PNGs of 4 cells × 2 rows, every frame drawn', { timeout: 60_000 }, () => {
    for (const f of files) {
      expect(f, f).toMatch(/^[^.]+\.[^.]+\.[mf]\.\d+\.png$/);
      const h = header(join(DIR, 'riders', f));
      const cell = h.w / 4;
      expect(CELLS, f).toContain(cell);
      expect(h.h, f).toBe(STEED_POSES.length * cell);
      expect(h.type, f).toBe(3);
    }
  });

  it('draw every frame of both rows', { timeout: 120_000 }, () => {
    for (const f of files) {
      const png = PNG.sync.read(readFileSync(join(DIR, 'riders', f)));
      for (const [row, r] of frameBoxes(png.data, png.width, png.height, png.width / 4).entries()) expect(r.every(Boolean) && r.length === 4, `${f} ${STEED_POSES[row]}`).toBe(true);
    }
  });

  it('a rider on the first mount stands taller than the same hero on foot', () => {
    const hero = readFileSync(join(DIR, 'heroes', 'humain.Guerrier.m.png'));
    const on = readFileSync(join(DIR, 'riders', `${riderSheetKey('humain.Guerrier.m', CONTENT.races.find((r) => r.id === 'humain')!.mountDisplays[0])}.png`));
    const tall = (buf: Buffer, row: number) => {
      const png = PNG.sync.read(buf);
      const cell = png.width / 4;
      return anchorOf(frameBoxes(png.data, png.width, png.height, cell)[row][0]!, cell).ay;
    };
    expect(tall(on, STEED_POSES.indexOf('idle'))).toBeGreaterThan(tall(hero, POSES.indexOf('idle')));
  });
});

describe('the druids’ forms', () => {
  it('are the display their race wears for the form of the hero’s posture in effect', () => {
    const druid = (race: string, style: 'tank' | 'dps') => {
      const save = { ...trainedSave(CONTENT, { name: 'Testeur', race, cls: 'Druide' }), level: 30 };
      const g = new Game({ content: CONTENT, seed: 1, save });
      // The posture in effect decides (sim/posture.ts), not the role; level 30 knows both forms.
      g.zone.posture = style === 'tank' ? 'Bear Form' : 'Cat Form';
      return formOf(g, g.group.find((m) => m.me)!, style);
    };
    const races = CONTENT.races.filter((r) => r.forms);
    expect(races.map((r) => r.id).sort()).toEqual(['elfe-de-la-nuit', 'tauren']);
    for (const r of races) {
      expect(druid(r.id, 'tank')).toEqual({ display: r.forms!.bear });
      expect(druid(r.id, 'dps')).toEqual({ display: r.forms!.cat });
    }
    // Other classes take no form.
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' });
    const g = new Game({ content: CONTENT, seed: 1, save });
    expect(formOf(g, g.group.find((m) => m.me)!, 'tank')).toBeNull();
  });
});

describe('npc sheets', () => {
  const files = names('npcs');

  it('are exactly the role × race × gender the world expects (and the bake’s list), with NFC names', () => {
    for (const f of files) expect(f, f).toBe(f.normalize('NFC'));
    const want = npcSheetKeys(npcRaceIds(CONTENT)).map((k) => `${k}.png`).sort();
    expect(want).toHaveLength(234);
    expect(files).toEqual(want);
    const baked = Object.keys(JSON.parse(readFileSync(join('tools', 'bake-models', 'npcs.json'), 'utf8')) as Record<string, unknown>).map((k) => `${k.normalize('NFC')}.png`).sort();
    expect(files).toEqual(baked);
  });

  it('are indexed PNGs of 4 cells × 18 rows (the heroes’ but the swim: a person of the street never swims), cell 48 to 192', () => {
    expectHeroLayout('npcs', files, NPC_POSES);
  });

  it('hold a frame where the pose has one and nothing after, the ghost row pre-tinted', () => {
    expectHeroFrames('npcs', files, NPC_POSES);
  });
});

describe('town sheets', () => {
  const files = (existsSync(join(DIR, 'town')) ? readdirSync(join(DIR, 'town')) : []).filter((f) => f.endsWith('.png')).sort();
  const info = JSON.parse(readFileSync(join(DIR, 'town.json'), 'utf8')) as Record<string, TownInfo>;
  const config = JSON.parse(readFileSync(join('tools', 'bake-models', 'town.json'), 'utf8')) as { styles: Record<string, Record<string, unknown>> };

  it('every style’s merchant door clears a hero once scaled', () => {
    // The tallest idle hero of the styles that use a tent is 27 px (orc); a tent's door, as baked, is at least 32.
    const TENT_DOOR_MIN = 32;
    const pieces = config.styles as unknown as Record<string, Record<string, { scale?: number; marks: { door: number[] } }>>;
    for (const [style, p] of Object.entries(pieces)) {
      const m = p.merchant;
      expect(m.marks.door[3] * (m.scale ?? 1), style).toBeGreaterThanOrEqual(TENT_DOOR_MIN);
    }
  });

  it('keep the trainers and registrars that were too wide within a scene canvas (504 px), as baked', () => {
    // #22: the dwarf barracks (756 px), the tauren shaman tent (616) and druid tent (724) were swapped for smaller client buildings.
    for (const key of ['dwarf.trainer', 'dwarfWet.trainer', 'tauren.trainer', 'tauren.registrar']) expect(info[key].w, key).toBeLessThanOrEqual(504);
  });

  it('give the Horde styles a flight master’s perch of their own, not one model for all three', () => {
    // #22: Orgrimmar's wind rider tower for the orc, the Barrens' roost for the tauren, a wind rider's nest for the goblin.
    const pieces = config.styles as unknown as Record<string, Record<string, { m2?: string; wmo?: string }>>;
    const model = (style: string) => pieces[style].flight.m2 ?? pieces[style].flight.wmo;
    expect(new Set(['orc', 'tauren', 'goblin'].map(model)).size).toBe(3);
  });

  it('scaleMarks multiplies a piece’s marks by its own scale', () => {
    const marks = { door: [11, 21, 12, 20], perch: [31, 11], windows: [[5, 6, 4, 3], [9, 9, 1, 1]], custom: [7, 7] };
    expect(scaleMarks(marks, 1)).toEqual(marks);
    expect(scaleMarks({ door: [11, 21, 12, 20], perch: [31, 11] }, 1.67)).toEqual({ door: [18, 34, 20, 33], perch: [51, 18] });
    expect(scaleMarks(marks, 1.67).windows).toEqual([[8, 9, 7, 5], [14, 14, 2, 2]]);
    expect(scaleMarks(marks, 1.67).custom).toEqual([7, 7]);
    // a mark at 0 (the picture's edge) stays at 0, never goes outside
    expect(scaleMarks({ sign: [0, 4], door: [0, 0, 5, 5] }, 1.67)).toEqual({ sign: [0, 6], door: [0, 0, 8, 8] });
  });

  it('are exactly the pieces of town.json and of the bake’s config, with the keys the game loads', () => {
    for (const f of files) expect(f, f).toMatch(/^[a-zA-Z]+\.[a-z][a-zA-Z]*\.png$/);
    const baked = Object.entries(config.styles).flatMap(([s, pieces]) => Object.keys(pieces).map((p) => `${s}.${p}`)).sort();
    expect(files.map((f) => f.replace(/\.png$/, ''))).toEqual(baked);
    expect(Object.keys(info).sort()).toEqual(baked);
  });

  it('are indexed PNGs of the size town.json says, their ground row and their marks inside the picture', () => {
    for (const f of files) {
      const key = f.replace(/\.png$/, '');
      const h = header(join(DIR, 'town', f));
      const i = info[key];
      expect([h.type, h.depth], f).toEqual([3, 8]);
      expect([h.w, h.h], f).toEqual([i.w, i.h]);
      expect(i.ground, f).toBeLessThan(i.h);
      const inside = (x: number, y: number, w = 0, hh = 0) => x >= 0 && y >= 0 && x + w <= i.w && y + hh <= i.h;
      for (const k of ['door', 'furnace'] as const) {
        const r = i.marks[k];
        if (r) expect(inside(r[0], r[1], r[2], r[3]), `${f} ${k}`).toBe(true);
      }
      for (const w of i.marks.windows ?? []) expect(inside(w[0], w[1], w[2], w[3]), `${f} window`).toBe(true);
      for (const k of ['chimney', 'banner', 'perch', 'light', 'sign', 'strike'] as const) {
        const p = i.marks[k];
        if (p) expect(inside(p[0], p[1]), `${f} ${k}`).toBe(true);
      }
    }
  });

  it('give each building that carries a shop sign a sign mark on its facade, in the lowest 140 px above the ground (the street cuts what is higher)', () => {
    for (const style of Object.keys(config.styles)) {
      for (const piece of ['inn', 'forge', 'merchant', 'professions', 'registrar', 'trainer', 'flight']) {
        const i = info[`${style}.${piece}`];
        const s = i.marks.sign;
        expect(s, `${style}.${piece} sign`).toBeTruthy();
        expect(s![1], `${style}.${piece} sign y`).toBeGreaterThanOrEqual(i.ground - 140);
      }
    }
  });

  it('give every style an anvil with its strike mark, and the shop signs the street hangs: one per service and one per class', () => {
    for (const style of Object.keys(config.styles)) {
      const strike = info[`${style}.anvil`]?.marks.strike;
      expect(strike, `${style} anvil strike`).toBeTruthy();
      expect(strike![1], `${style} anvil strike y`).toBeLessThan(info[`${style}.anvil`].ground);
      for (const sign of [...SERVICE_SIGNS, ...Object.keys(BASE.classes).map(classSign)]) expect(info[`${style}.${sign}`], `${style}.${sign}`).toBeTruthy();
    }
  });

  it('give every service a door, and the pieces their marks (the street throws without them)', () => {
    for (const style of Object.keys(config.styles)) {
      for (const piece of Object.values(SERVICE_PIECE)) expect(info[`${style}.${piece}`]?.marks.door, `${style}.${piece} door`).toBeTruthy();
      expect(info[`${style}.inn`].marks.windows?.length, `${style} inn windows`).toBeGreaterThan(0);
      expect(info[`${style}.flight`].marks.perch, `${style} perch`).toBeTruthy();
      expect(info[`${style}.lamp`].marks.light, `${style} lamp light`).toBeTruthy();
      for (const piece of ['trainer', 'registrar', 'emissary'] as const) expect(info[`${style}.${piece}`].marks.banner, `${style}.${piece} banner`).toBeTruthy();
      for (const piece of ['inn', 'forge', 'professions'] as const) expect(info[`${style}.${piece}`].marks.chimney, `${style}.${piece} chimney`).toBeTruthy();
      expect(info[`${style}.forge`].marks.furnace, `${style} furnace`).toBeTruthy();
    }
  });
});

describe('flora sheets', () => {
  type Rect = { x: number; y: number; w: number; h: number };
  type Variant = Rect & { ax: number; ground: number; weight: number };
  const files = (existsSync(join(DIR, 'flora')) ? readdirSync(join(DIR, 'flora')) : []).filter((f) => f.endsWith('.png')).sort();
  const sheet = JSON.parse(readFileSync(join(DIR, 'flora.json'), 'utf8')) as {
    zones: Record<string, string>;
    instances: Record<string, string>;
    sets: Record<string, { trees: number[]; bushes: number; rocks: number; grass: number; fore?: number; tint?: string; tintAmount?: number; wall?: Rect; floor?: { ground: string[]; path: string[]; bits: string[] }; atlas: number[] }>;
    pieces: Record<string, { kind: string; weight: number; variants: Variant[] }>;
  };
  const config = JSON.parse(readFileSync(join('tools', 'bake-models', 'flora.json'), 'utf8')) as {
    zones: Record<string, string>;
    instances: Record<string, string>;
    sets: Record<string, { interior?: unknown; pieces: Record<string, FloraPiece> }>;
  };
  const piecesOf = (set: string) => Object.entries(sheet.pieces).filter(([k]) => k.startsWith(`${set}.`));

  it('are one atlas a set, and flora.json holds the sets and pieces of the bake’s config, with the keys the game loads', () => {
    for (const f of files) expect(f.replace(/\.png$/, ''), f).toMatch(FLORA_SET_RE);
    const sets = Object.keys(config.sets).sort();
    expect(files.map((f) => f.replace(/\.png$/, ''))).toEqual(sets);
    expect(Object.keys(sheet.sets).sort()).toEqual(sets);
    const pieces = Object.entries(config.sets).flatMap(([s, set]) => Object.keys(set.pieces).map((p) => `${s}.${p}`)).sort();
    expect(Object.keys(sheet.pieces).sort()).toEqual(pieces);
    for (const k of pieces) expect(k, k).toMatch(FLORA_KEY_RE);
    expect(sheet.zones).toEqual(Object.fromEntries(Object.entries(config.zones).map(([z, s]) => [`zone:${z}`, s])));
    expect(sheet.instances).toEqual(config.instances);
  });

  it('are indexed atlases of the size flora.json says, in at most 255 colours', () => {
    for (const f of files) {
      const set = f.replace(/\.png$/, '');
      const h = header(join(DIR, 'flora', f));
      expect([h.type, h.depth], f).toEqual([3, 8]);
      expect([h.w, h.h], f).toEqual(sheet.sets[set].atlas);
    }
  });

  it('give each piece the variants of its angles and sizes, each a rect inside its atlas, none over another, with its origin and ground row inside it', () => {
    for (const [set, { atlas, wall }] of Object.entries(sheet.sets)) {
      const rects: Array<Rect & { key: string }> = [];
      for (const [part, r] of [['wall', wall]] as const) {
        if (!r) continue;
        expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= atlas[0] && r.y + r.h <= atlas[1], `${set}'s ${part} in the atlas`).toBe(true);
        rects.push({ ...r, key: `${set}'s ${part}` });
      }
      for (const [key, p] of piecesOf(set)) {
        expect(FLORA_KINDS, key).toContain(p.kind);
        expect(p.weight, key).toBeGreaterThan(0);
        expect(p.kind, key).toBe(config.sets[set].pieces[key.slice(set.length + 1)].kind);
        // A variant seen edge-on (a flat card) is left out by the bake: at most the angles and sizes the config asks for, and one at least.
        expect(p.variants.length, key).toBeLessThanOrEqual(variantsOf(config.sets[set].pieces[key.slice(set.length + 1)]).length);
        expect(p.variants.length, key).toBeGreaterThan(0);
        for (const v of p.variants) {
          expect(v.x >= 0 && v.y >= 0 && v.x + v.w <= atlas[0] && v.y + v.h <= atlas[1], `${key} in the atlas`).toBe(true);
          expect(v.ground, key).toBeLessThan(v.h);
          expect(v.ax >= 0 && v.ax <= v.w, `${key} origin`).toBe(true);
          expect(v.weight, key).toBeGreaterThan(0);
          rects.push({ ...v, key });
        }
      }
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const [a, b] = [rects[i], rects[j]];
          expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.key} and ${b.key} overlap in ${set}`).toBe(true);
        }
      }
    }
  });

  it('give every set a piece, a tree unless it is a dune or rock set, and a piece for every density the layers read', () => {
    for (const [name, s] of Object.entries(sheet.sets)) {
      const kinds = piecesOf(name).map(([, p]) => p.kind);
      expect(kinds.length, name).toBeGreaterThan(0);
      if (!/dune|desert|rock|badland/.test(name) && !s.wall) expect(kinds, name).toContain('tree');
      expect(s.trees[0], name).toBeGreaterThan(0);
      expect(s.trees[1], name).toBeGreaterThanOrEqual(s.trees[0]);
      if (s.bushes > 0) expect(kinds, name).toContain('bush');
      if (s.rocks > 0) expect(kinds, name).toContain('rock');
      if (s.grass > 0) expect(kinds, name).toContain('grass');
      if (s.fore) expect(kinds, name).toContain('fore');
      if (s.tint) expect(s.tint, name).toMatch(/^#[0-9a-f]{6}$/i);
      if (s.tintAmount !== undefined) expect(s.tintAmount >= 0 && s.tintAmount <= 1, name).toBe(true);
    }
  });

  it('bake flora.json’s trees at several sizes and every piece at several angles, unless it says otherwise', () => {
    const p = (kind: FloraPiece['kind'], more: Partial<FloraPiece> = {}): FloraPiece => ({ m2: 'x.m2', kind, height: 100, ...more });
    expect(variantsOf(p('tree')).map((v) => [v.yaw, v.height])).toEqual([[0, 85], [0, 100], [0, 115], [120, 85], [120, 100], [120, 115], [240, 85], [240, 100], [240, 115]]);
    expect(variantsOf(p('tree')).map((v) => v.weight)).toEqual([1, 2, 1, 1, 2, 1, 1, 2, 1]);
    expect(variantsOf(p('bush')).map((v) => v.yaw)).toEqual([0, 120, 240]);
    expect(variantsOf(p('grass')).map((v) => v.yaw)).toEqual([0, 90]);
    expect(variantsOf(p('rock', { yaws: [0, 180], sizes: [1, 1.5], yaw: 10 })).map((v) => [v.yaw, v.height])).toEqual([[10, 100], [10, 150], [190, 100], [190, 150]]);
    // A landmark is one picture, at its own yaw.
    expect(variantsOf(p('far', { yaw: 90 })).map((v) => [v.yaw, v.height])).toEqual([[90, 100]]);
  });

  it('give an outdoor instance at most one far landmark, a WMO in one picture, whole in the narrowest view at every stretch the arena shows', () => {
    const withOne: string[] = [];
    for (const [name, set] of Object.entries(config.sets)) {
      const far = Object.entries(set.pieces).filter(([, p]) => p.kind === 'far');
      for (const [, p] of Object.entries(set.pieces)) expect(!!p.wmo !== !!p.m2, `${name}: a piece is { m2 } or { wmo }`).toBe(true);
      for (const [piece, p] of Object.entries(set.pieces)) if (p.wmo) expect(p.kind, `${name}.${piece}: only a landmark is a WMO`).toBe('far');
      if (!far.length) continue;
      withOne.push(name);
      expect(far.length, name).toBe(1);
      expect(set.interior, `${name}: a landmark needs a sky`).toBeUndefined();
      const [v, ...more] = sheet.pieces[`${name}.${far[0][0]}`].variants;
      expect(more, name).toEqual([]);
      // The far layer's left edge in view is anywhere in [0, LW / 4) (render/scene.ts K.far): the picture stays within [that, that + STAGE_W).
      const left = Math.round(LANDMARK_MID - v.w / 2);
      expect(left, `${name} at the far left`).toBeGreaterThanOrEqual(LW / 4 - 1);
      expect(left + v.w, `${name} at the far right`).toBeLessThanOrEqual(STAGE_W);
    }
    expect(withOne.sort()).toEqual(['ruinsahnqiraj', 'scarletgraveyard', 'zulgurub']);
  });

  it('are refused by the game with two landmarks in a set, or one in a room', () => {
    const copy = () => JSON.parse(JSON.stringify(sheet)) as typeof sheet;
    try {
      initFloraInfo(sheet);
      expect(floraOf('raid:309').pieces.filter((p) => p.kind === 'far').map((p) => p.key)).toEqual(['zulgurub.landmark']);
      const two = copy();
      two.pieces['zulgurub.landmark2'] = two.pieces['zulgurub.landmark'];
      expect(() => initFloraInfo(two)).toThrow(/more than one far landmark/);
      const room = copy();
      room.pieces['deadmines.landmark'] = { ...room.pieces['zulgurub.landmark'], variants: [{ ...room.pieces['zulgurub.landmark'].variants[0], x: 0, y: 0, w: 1, h: 2, ax: 0, ground: 1 }] };
      expect(() => initFloraInfo(room)).toThrow(/indoor set/);
    } finally {
      initFloraInfo(sheet);
    }
  });

  it('give every zone of the world that has a scene a set', () => {
    const scenes = (CLIENT as { scenes: Record<string, unknown> }).scenes;
    const zones = CONTENT.zones.map((z) => z.id).filter((id) => scenes[id]);
    expect(zones.length).toBeGreaterThan(30);
    expect(zones.filter((id) => !sheet.sets[sheet.zones[id]])).toEqual([]);
  });

  it('read an interior floor\u2019s colours from its texture: the median, tones around it, a path of its hue and darker', () => {
    // Five greys, each a pixel.
    const px = new Uint8Array([10, 50, 100, 150, 200].flatMap((v) => [v, v, v, 255]));
    const c = floorColorsOf(px);
    expect(c.ground).toEqual(['#646464', '#c8c8c8', '#323232']);
    expect(c.path).toEqual(['#3e3e3e', '#464646']);
    expect(c.bits).toHaveLength(4);
    expect(() => floorColorsOf(new Uint8Array([0, 0, 0, 0]))).toThrow();
  });

  it('have no hard line where an interior\u2019s wall repeats sideways or upward', () => {
    /** The step across the join against the ordinary step between two lines: 1 is no seam. */
    const seamOf = (d: Uint8Array, W: number, r: Rect, across: boolean): number => {
      const [n, m] = across ? [r.w, r.h] : [r.h, r.w];
      const at = (line: number, i: number, c: number) => d[((across ? r.y + i : r.y + line) * W + (across ? r.x + line : r.x + i)) * 4 + c];
      const step = (a: number, b: number) => {
        let sum = 0;
        for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) sum += Math.abs(at(a, i, c) - at(b, i, c));
        return sum / (m * 3);
      };
      let plain = 0;
      for (let k = 0; k < n - 1; k++) plain += step(k, k + 1);
      return step(n - 1, 0) / (plain / (n - 1));
    };
    const bad: string[] = [];
    for (const [name, s] of Object.entries(sheet.sets)) {
      if (!s.wall || !s.floor) continue;
      const png = PNG.sync.read(readFileSync(join(DIR, 'flora', `${name}.png`)));
      const worst = [['wall across', seamOf(png.data, png.width, s.wall, true)]] as Array<[string, number]>;
      // A wall as tall as the ground line (GZ) never repeats upward.
      if (s.wall.h < GZ) worst.push(['wall down', seamOf(png.data, png.width, s.wall, false)]);
      for (const [what, ratio] of worst) if (ratio > 4) bad.push(`${name} ${what} ${ratio.toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });

  it('give every dungeon and raid of the world a set and the zone outside it, and an interior set both its wall and its floor', () => {
    const instances = [...CONTENT.dungeons, ...CONTENT.raids];
    expect(instances.length).toBeGreaterThan(30);
    expect(instances.filter((d) => !sheet.sets[sheet.instances[d.id]]).map((d) => d.id)).toEqual([]);
    expect(instances.filter((d) => !d.zone).map((d) => d.id)).toEqual([]);
    for (const [name, c] of Object.entries(config.sets)) {
      expect(!!sheet.sets[name].wall, name).toBe(!!c.interior);
      expect(!!sheet.sets[name].floor, name).toBe(!!c.interior);
    }
  });
});

describe('glue sheets', () => {
  const files = (existsSync(join(DIR, 'glues')) ? readdirSync(join(DIR, 'glues')) : []).filter((f) => f.endsWith('.png')).sort();
  const sheet = JSON.parse(readFileSync(join(DIR, 'glues.json'), 'utf8')) as { races: Record<string, string>; scenes: Record<string, GlueInfo> };
  const config = JSON.parse(readFileSync(join('tools', 'bake-models', 'glues.json'), 'utf8')) as { races: Record<string, string>; scenes: Record<string, { m2: string; marks: Record<string, unknown> }> };

  it('glueInfoOf gives the size, the marks and the hero point of a scene’s config', () => {
    const scenes = JSON.parse(readFileSync(join('tools', 'bake-models', 'glues.json'), 'utf8')).scenes as Record<string, GlueScene>;
    for (const [name, def] of Object.entries(scenes)) {
      const info = glueInfoOf(def);
      expect(info.w, name).toBe(504);
      expect(info.h, name).toBe(216);
      expect(info.marks, name).toEqual(def.marks);
      expect('hero' in info, name).toBe(!!def.hero);
      if (def.hero) expect(info.hero, name).toEqual(def.hero);
    }
  });

  it('are exactly the scenes of glues.json and of the bake’s config, with the names the game loads', () => {
    for (const f of files) expect(f, f).toMatch(/^(mainmenu|ui_[a-z]+)\.png$/);
    const baked = Object.keys(config.scenes).sort();
    expect(files.map((f) => f.replace(/\.png$/, ''))).toEqual(baked);
    expect(Object.keys(sheet.scenes).sort()).toEqual(baked);
    expect(sheet.races).toEqual(config.races);
    for (const [name, s] of Object.entries(config.scenes)) expect(s.m2, name).toMatch(/^interface\/glues\/models\/ui_[a-z_]+\/ui_[a-z_]+\.m2$/);
  });

  it('are indexed 504x216 PNGs (the widest view by the scene’s height), their marks and hero point inside the picture', () => {
    for (const f of files) {
      const name = f.replace(/\.png$/, '');
      const h = header(join(DIR, 'glues', f));
      const i = sheet.scenes[name];
      expect([h.type, h.depth], f).toEqual([3, 8]);
      expect([h.w, h.h], f).toEqual([504, 216]);
      expect([i.w, i.h], f).toEqual([504, 216]);
      const inside = (x: number, y: number, w = 0, hh = 0) => x >= 0 && y >= 0 && x + w <= i.w && y + hh <= i.h;
      for (const [k, v] of Object.entries(i.marks)) {
        const list = (Array.isArray(v[0]) ? v : [v]) as unknown as number[][];
        for (const m of list) expect(inside(m[0], m[1], m[2] ?? 0, m[3] ?? 0), `${f} ${k}`).toBe(true);
      }
      if (i.hero) expect(inside(i.hero[0], i.hero[1]), `${f} hero`).toBe(true);
    }
  });

  it('give every race of the game a scene with a picture, marks and a hero point (the dwarf’s for the gnome, the orc’s for the troll)', () => {
    for (const r of CONTENT.races) {
      const scene = sheet.races[r.id];
      expect(scene, `the race ${r.id} has a scene`).toBeTruthy();
      expect(files, `${r.id}: ${scene}.png`).toContain(`${scene}.png`);
      expect(Object.keys(sheet.scenes[scene].marks).length, `${scene} marks`).toBeGreaterThan(0);
      expect(sheet.scenes[scene].hero, `${scene} hero`).toBeTruthy();
    }
    expect(sheet.races.gnome).toBe(sheet.races.nain);
    expect(sheet.races.troll).toBe(sheet.races.orc);
    expect(Object.keys(sheet.scenes['mainmenu'].marks)).toContain('portal');
  });

  it('are read by initGlueInfo, which refuses a race whose scene is missing or has no hero point', () => {
    initGlueInfo(sheet);
    for (const r of CONTENT.races) expect(glueInfo(glueSceneOf(r.id)).hero).toBeTruthy();
    expect(() => glueSceneOf('inconnu')).toThrow();
    expect(() => initGlueInfo({ races: { humain: 'ui_human' }, scenes: {} })).toThrow(/not baked/);
    expect(() => initGlueInfo({ races: { humain: 'ui_human' }, scenes: { ui_human: { w: 320, h: 200, marks: {} } } })).toThrow(/no hero point/);
    expect(() => initGlueInfo({ races: {}, scenes: { ui_human: { w: 320, h: 200, marks: { sky: [1, 2, 3] } } } })).toThrow(/mark sky/);
    initGlueInfo(sheet);
  });
});

describe('transport sheets', () => {
  const files = (existsSync(join(DIR, 'transports')) ? readdirSync(join(DIR, 'transports')) : []).filter((f) => f.endsWith('.png')).sort();
  const sheet = JSON.parse(readFileSync(join(DIR, 'transports.json'), 'utf8')) as { kinds: Record<string, number>; sheets: Record<string, TransportInfo> };
  const config = JSON.parse(readFileSync(join('tools', 'bake-models', 'transports.json'), 'utf8')) as { kinds: Record<string, number>; displays: Record<string, unknown> };

  it('give every transport of the world a picture, by the display its kind wears (#307)', () => {
    expect((CONTENT.transports ?? []).length).toBeGreaterThan(0);
    initTransportInfo(sheet);
    for (const t of CONTENT.transports ?? []) {
      const display = transportDisplay(t.kind);
      expect(files, `${t.id} (${t.kind}) wears ${display}`).toContain(`${display}.png`);
      expect(transportInfo(display).w, t.id).toBeGreaterThan(0);
    }
  });

  it('give every zeppelin dock its tower, at the zeppelin’s scale (the Town’s), with a door and a doorway onto its platform, the platform over the zeppelin’s cruise (render/dock-tower.ts)', () => {
    initTransportInfo(sheet);
    const zep = sheet.sheets[sheet.kinds.zeppelin];
    const docks = (CONTENT.transports ?? []).filter((t) => t.kind === 'zeppelin').flatMap((t) => t.docks.map((d) => d.name));
    expect(new Set(docks)).toEqual(new Set(['Orgrimmar', 'Undercity', "Grom'Gol Base Camp"]));
    for (const dock of docks) {
      const tower = sheet.sheets[towerOf(dock)];
      expect(tower, dock).toBeDefined();
      // Baked at the zeppelin's px a yard (both 0.6 of the heroes' scale, the Town's buildings').
      expect(tower.w / tower.yards, dock).toBeCloseTo(zep.w / zep.yards, 0);
      expect(towerRise(towerOf(dock)), dock).toBeGreaterThan(hoverPx());
      // The door down to the ground line, the doorway onto the platform over it: each inside the picture, its top over its foot.
      const { door, hatch, deck } = tower.marks;
      for (const [m, foot] of [[door, tower.ground], [hatch, deck[2]]] as const) {
        expect(m, dock).toHaveLength(3);
        expect(m![0], dock).toBeGreaterThan(0);
        expect(m![0], dock).toBeLessThan(m![1]);
        expect(m![1], dock).toBeLessThan(tower.w);
        expect(m![2], dock).toBeLessThan(foot);
      }
    }
    // The zeppelin's gondola: its near edge over its deck's line, its keel under it; its propeller's hub inside it, the propeller's own on its blade.
    expect(zep.marks.rail).toBeLessThan(zep.marks.deck[2]);
    const prop = sheet.sheets[sheet.kinds.propeller];
    expect(zep.marks.prop![0]).toBeLessThan(zep.marks.deck[0]);
    expect(zep.marks.prop![1]).toBeLessThan(zep.ground);
    expect(prop.marks.hub![0]).toBeLessThan(prop.w);
    expect(prop.marks.hub![1]).toBeLessThan(prop.h);
    expect(hoverPx()).toBeGreaterThan(zep.ground - zep.marks.deck[2]);
    // A ship's dock has none: it is a pier on the sea.
    expect(() => towerOf('Auberdine')).toThrow(/no transport display/);
  });

  it('are one indexed picture a display, and transports.json holds the config’s displays and kinds and no other', () => {
    expect(sheet.kinds).toEqual(config.kinds);
    expect(files.map((f) => f.replace('.png', ''))).toEqual(Object.keys(config.displays).sort((a, b) => Number(a) - Number(b)).map(String).sort());
    expect(Object.keys(sheet.sheets).sort()).toEqual(Object.keys(config.displays).sort());
    for (const f of files) {
      const h = header(join(DIR, 'transports', f));
      const i = sheet.sheets[f.replace('.png', '')];
      expect([h.w, h.h], f).toEqual([i.w, i.h]);
      expect(h.type, f).toBe(3);
    }
  });

  it('fit a 504 px scene across and stand passengers on a deck inside the picture, the keel on the ground line', () => {
    const kindOf = (d: string): string[] => Object.entries(sheet.kinds).filter(([, v]) => v === Number(d)).map(([k]) => k);
    for (const [d, i] of Object.entries(sheet.sheets)) {
      // (The zeppelin, the ship, its views on its way in included, and the lift's top (#489, #490) are drawn at the Town's scale: wider than a scene, they are cut at its edges.)
      const town = kindOf(d).some((k) => k === 'zeppelin' || k === 'ship' || k.startsWith('ship:') || k === 'lift:top');
      if (!town) expect(i.w, d).toBeLessThanOrEqual(504);
      // (The propeller is a part of the zeppelin, the ship's views on its way in carry nobody, a near half (the pier's, the lift's car's and landing's) is drawn over the whole one: no deck.)
      if (kindOf(d).some((k) => k === 'propeller' || k.endsWith(':near') || k.startsWith('ship:'))) continue;
      const [x0, x1, y] = i.marks.deck;
      expect(x0, d).toBeLessThan(x1);
      expect(x0, d).toBeGreaterThanOrEqual(0);
      expect(x1, d).toBeLessThan(i.w);
      expect(y, d).toBeGreaterThan(0);
      expect(y, d).toBeLessThan(i.ground);
      expect(i.ax, d).toBeGreaterThan(0);
      expect(i.ax, d).toBeLessThan(i.w);
    }
    // A ship has a sea to stand in, a zeppelin has none.
    expect(sheet.sheets[sheet.kinds.ship].marks.waterline).toBeGreaterThan(sheet.sheets[sheet.kinds.ship].marks.deck[2]);
    expect(sheet.sheets[sheet.kinds.zeppelin].marks.waterline).toBeUndefined();
    // The ship's far view on its way in (#489): the same ship at the same scale, bow left (yaw 0; docked, bow right); its hull's ends on the docked one.
    const ship = sheet.sheets[sheet.kinds.ship];
    for (const yaw of [0]) {
      const view = sheet.sheets[sheet.kinds[`ship:${yaw}`]];
      expect(view.w / view.yards, String(yaw)).toBeCloseTo(ship.w / ship.yards, 1);
      expect(view.h, String(yaw)).toBe(ship.h);
    }
    const [h0, h1] = ship.marks.hull!;
    expect(h0).toBeLessThan(ship.marks.deck[0]);
    expect(h1).toBeGreaterThan(ship.marks.deck[1]);
    // The pier's section (#489): at the ship's scale, its next section laid on its right post, inside its planks.
    const pier = sheet.sheets[sheet.kinds.pier];
    expect(pier.w / pier.yards).toBeCloseTo(ship.w / ship.yards, 0);
    expect(pier.marks.post!).toBeGreaterThan(pier.marks.deck[0]);
    expect(pier.marks.post!).toBeLessThanOrEqual(pier.marks.deck[1]);
    // Its near half, drawn again over who walks on it, is the same picture's frame.
    const near = sheet.sheets[sheet.kinds['pier:near']];
    expect([near.w, near.h, near.ax, near.ground]).toEqual([pier.w, pier.h, pier.ax, pier.ground]);
    // The lifts' car (#301): one display for the dump's Mesa Elevators, at the heroes' own scale, a floor to stand on and no sea.
    expect(sheet.kinds.lift).toBe(360);
    expect(sheet.sheets[360].marks.waterline).toBeUndefined();
    expect(sheet.sheets[360].yards).toBeCloseTo(9.6, 0);
    // The lifts' landing (#323): the Thousand Needles elevator's deck, ramp and base, at the same scale as the car (12 px a yard), with where the ramp meets the ground
    // (`foot`), where it reaches the deck (`ramp`) and where the car's middle stands on it (`car`): the ramp climbs from the foot to the deck's level, the car is past it.
    const landing = sheet.sheets[sheet.kinds.landing];
    expect(landing.w / landing.yards).toBeCloseTo(sheet.sheets[360].w / sheet.sheets[360].yards, 0);
    const { foot, ramp, car, deck } = landing.marks;
    expect(foot![1]).toBeGreaterThan(deck[2]);
    expect(foot![1]).toBeLessThan(landing.ground);
    expect(ramp!).toBeGreaterThan(foot![0]);
    expect(car!).toBeGreaterThan(ramp!);
    expect(car!).toBeLessThan(landing.w);
    // The car's floor stands level with the deck: the car's own `deck` row on the landing's.
    expect(sheet.sheets[360].marks.deck[0]).toBeLessThan(sheet.sheets[360].marks.deck[1]);
  });

  it('scale the marks of the config like the picture, keeping the outline pixel', () => {
    expect(scaleTransportMarks({ deck: [42, 743, 639], waterline: 711 }, 0.3)).toEqual({ deck: [13, 224, 192], waterline: 214 });
    expect(scaleTransportMarks({ deck: [10, 20, 30] }, 1)).toEqual({ deck: [10, 20, 30] });
    expect(scaleTransportMarks({ deck: [239, 493, 566], rail: 550, prop: [143, 516] }, 0.6)).toEqual({ deck: [144, 296, 340], rail: 330, prop: [86, 310] });
    expect(scaleTransportMarks({ deck: [0, 678, 153], door: [336, 383, 451], hatch: [334, 361, 109] }, 0.6)).toEqual({ deck: [0, 407, 92], door: [202, 230, 271], hatch: [201, 217, 66] });
    expect(scaleTransportMarks({ deck: [100, 300, 260], foot: [96, 366], ramp: 285, car: 385 }, 0.5)).toEqual({ deck: [51, 151, 131], foot: [49, 184], ramp: 143, car: 193 });
  });

  it('refuse a kind with no picture and a malformed entry', () => {
    expect(() => initTransportInfo({ kinds: { ship: 1 }, sheets: {} })).toThrow(/no entry/);
    expect(() => initTransportInfo({ kinds: {}, sheets: { 1: { w: 1, h: 1, ax: 0, ground: 0, yards: 1, marks: { deck: [1, 2] } } } })).toThrow(/not \{ w, h/);
    expect(() => initTransportInfo({ kinds: {}, sheets: { 1: { w: 9, h: 9, ax: 0, ground: 5, yards: 1, marks: { deck: [1, 2, 3], foot: [1] } } } })).toThrow(/foot is not/);
    initTransportInfo(sheet);
    expect(() => transportDisplay('submarine')).toThrow(/no transport display/);
    expect(() => transportInfo(1)).toThrow(/no transport info/);
  });
});
