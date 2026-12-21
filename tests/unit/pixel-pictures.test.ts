import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

/*
 * Guards the pixelized path: a window or scene that draws a picture through `artCanvas` / `uiCanvas` gets the 1×
 * bitmap. Only the pictures listed here may, each for the reason given; a zone map never (its native twin,
 * src/assets/zone-maps/<id>.png, exists: assets/zone-maps.ts). Anything else is a UI or map picture drawn blocky.
 */
const ON_PURPOSE: Record<string, string> = {
  'src/ui/worldmap.ts': 'the map arrow (a sprite on the pixel #mapc) and the world map art, whose atlas twin artCanvas returns',
  'src/ui/cursor.ts': 'the cursor: its bitmap sets the size, the twin is drawn at it',
  'src/ui/tour.ts': 'the lesson’s hand, the same cursor: its bitmap sets the size, the twin is drawn at it',
  'src/render/ach-fx.ts': 'the achievement stars, sprites of the scene canvas',
  'src/render/events.ts': 'the quest giver’s « ! » and « ? », sprites of the scene canvas',
  'src/render/minimap.ts': 'the minimap’s arrow bitmap (its native twin is drawn at its size)',
};

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

describe('pictures drawn through the pixelized path', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const files = [...walk(join(root, 'src/ui')), ...walk(join(root, 'src/render'))].filter((f) => !f.includes('/pixelfx/'));
  const calls: Array<{ file: string; arg: string }> = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\b(?:artCanvas|uiCanvas)\(([^)]*)\)/g)) calls.push({ file: f.slice(root.length).replace(/\\/g, '/'), arg: m[1] });
  }

  it('never draws a zone map as a bitmap', () => {
    expect(calls.filter((c) => /zoneMap|\.map\b|\bmap!/.test(c.arg))).toEqual([]);
  });

  it('only the listed files draw a picture that way', () => {
    const stray = [...new Set(calls.map((c) => c.file))].filter((f) => !(f in ON_PURPOSE));
    expect(stray).toEqual([]);
  });

  it('the flight draws the native zone map', () => {
    const src = readFileSync(join(root, 'src/render/zone-scene.ts'), 'utf8');
    expect(src).toContain('zoneMapNative(to.map!)');
    // The scene canvas is pixelated by the stylesheet: the map goes on a smoothed layer (.wnat) behind it, never on `g`.
    expect(src).toContain("cv.className = 'world wnat flightmap'");
    expect(src).not.toMatch(/\bg\.drawImage\(pic/);
  });
});
