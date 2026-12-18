import { describe, expect, it } from 'vitest';
import { BANDS, groundK, GZ, H } from '../../src/render/stage.ts';
import { coverAt, intoWater, SHORE_PX, shoresAt } from '../../src/render/water.ts';
import { readTable } from '../../tools/lib/item-icons.ts';
import { liquidOf, zoneWaters } from '../../tools/lib/water.ts';

/** The road's water (issue #487): how deep a column is, and each zone's colours from the client's lights. */
describe('the road water', () => {
  it('a column is as deep as it is far from its nearest shore, the open sea from its one shore', () => {
    const lake = [[100, 500]] as const;
    expect(intoWater(50, lake)).toBe(-1);
    expect(intoWater(130, lake)).toBe(30);
    expect(intoWater(450, lake)).toBe(50);
    // A shore off the frame still counts: the frame's edge is no shore.
    expect(intoWater(0, [[-400, 300]])).toBe(300);
    expect(intoWater(900, [[200, Infinity]])).toBe(700);
  });

  it('a shore goes by on each band of the ground at its pace, upright at the hero, the open sea still open (#489)', () => {
    expect([GZ, GZ + 7, GZ + 8, GZ + 23, GZ + 24, H - 1].map(groundK)).toEqual([0.8, 0.8, 1, 1, 1.3, 1.3]);
    expect(BANDS.map(([, , k]) => k)).toEqual([0.8, 1, 1.3]);
    // 100 px right of the hero on the path: 80 on the verge, 130 on the near ground; at the hero, the same on every band.
    expect(shoresAt([[300, Infinity]], 200, 0.8)).toEqual([[280, Infinity]]);
    expect(shoresAt([[300, Infinity]], 200, 1.3)).toEqual([[330, Infinity]]);
    expect(shoresAt([[-Infinity, 200]], 200, 1.3)).toEqual([[-Infinity, 200]]);
    // The road going by 10 px moves the near ground's shore 13 px: as far as its ground.
    const [[a0]] = shoresAt([[300, 600]], 200, 1.3);
    const [[a1]] = shoresAt([[290, 590]], 200, 1.3);
    expect(a0 - a1).toBeCloseTo(13, 9);
  });

  it('the water covers the ground across the shore band, none of it on the land', () => {
    const lake = [[100, 1000]] as const;
    expect(coverAt(90, lake)).toBe(0);
    expect(coverAt(100 + SHORE_PX / 2, lake)).toBeCloseTo(0.5);
    expect(coverAt(100 + SHORE_PX * 2, lake)).toBe(1);
  });

  const light = readTable(['ID;GameCoords;GameFalloffStart;GameFalloffEnd;ContinentID;LightParamsID', '1;0,0,0;0;0;0;10,0', '2;1000,1000,0;100;500;0;20,0', '3;1100,1000,0;10;50;0;30,0', '4;0,0,0;0;0;1;40,0'].join('\n'));
  const row = (id: number, param: number, time: number, river: [number, number], ocean: [number, number]) => `${id};${param};${time};${ocean[0]};${ocean[1]};${river[0]};${river[1]}`;
  const data = readTable(
    [
      'ID;LightParamID;Time;OceanCloseColor;OceanFarColor;RiverCloseColor;RiverFarColor',
      row(1, 10, 1440, [0x111111, 0x222222], [0x333333, 0x444444]),
      row(2, 20, 0, [0xaaaaaa, 0xaaaaaa], [0xaaaaaa, 0xaaaaaa]),
      row(3, 20, 1500, [0x5a3d1d, 0x255d67], [0, 0]),
      row(4, 30, 1440, [0x010101, 0x010101], [0x010101, 0x010101]),
      row(5, 40, 1440, [0x400000, 0x004000], [0x000040, 0x404040]),
    ].join('\n'),
  );

  it("a zone's water is its light's at midday, a colour its light leaves black its continent's", () => {
    const w = zoneWaters([{ id: 'zone:a', extent: { map: 0, box: [900, 900, 1100, 1100] } }], light, data);
    // The light holding the middle deepest is 2 (the small light 3 does not reach it); its midday row is 3, whose ocean is black: the continent's global light's.
    expect(w['zone:a']).toEqual({ lake: ['#5a3d1d', '#255d67'], ocean: ['#333333', '#444444'] });
  });

  it("a zone no light reaches takes its continent's, a zone with no extent has none", () => {
    const w = zoneWaters([{ id: 'zone:b', extent: { map: 1, box: [5000, 5000, 5200, 5200] } }, { id: 'zone:c' }], light, data);
    expect(w['zone:b']).toEqual({ lake: ['#400000', '#004000'], ocean: ['#000040', '#404040'] });
    expect(w['zone:c']).toBeUndefined();
  });

  it('a texture is cut into levels at the same luminances for every frame, its side averaged down', () => {
    const frame = (v: (x: number, y: number) => number) => {
      const data = new Uint8Array(8 * 8 * 4);
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const o = (y * 8 + x) * 4;
          data.fill(v(x, y), o, o + 3);
          data[o + 3] = 255;
        }
      return { width: 8, height: 8, data };
    };
    const l = liquidOf([frame((x) => x * 30), frame(() => 120)], 4);
    expect(l.levels).toBe(4);
    expect(l.frames).toHaveLength(2);
    expect(l.frames[0]).toHaveLength(4);
    // Darker to the left, lighter to the right, every row alike.
    expect(l.frames[0][0]).toBe(l.frames[0][3]);
    expect(Number(l.frames[0][0][0])).toBeLessThan(Number(l.frames[0][0][3]));
    expect(() => liquidOf([{ width: 6, height: 6, data: new Uint8Array(144) }], 4)).toThrow(/multiple of 4/);
  });
});
