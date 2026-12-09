import '../styles/workshop-assets.css';
import { artCanvas, art, assets, itemIcon, spellIconCanvas, uiCanvas, uiIcon } from '../assets/index.ts';
import {
  floraSetsInfo, floraSheet, floraZonesInfo, floraInstancesInfo, glueInfo, glueSheet, registeredGlueSheets, registeredHeroSheets,
  registeredMonsterLooks, registeredNodeSheets, registeredNpcSheets, registeredObjectSheets, registeredRiderSheets, registeredSteedSheets, registeredTownSheets,
  townInfo, townSheet, type FloraPiece,
} from '../assets/sheets.ts';
import type { Content } from '../content/types.ts';
import type { Sprite } from '../render/actor.ts';
import { NPC_POSES, POSE_FRAMES, POSES, type Pose } from '../render/body.ts';
import { frameByTime } from '../render/clock.ts';
import {
  heroClip, heroSheetSprite, MONSTER_POSES, monsterClip, monsterSheetSprite, nodeClip, nodeSheetSprite, NODE_FRAMES, npcClip, npcSheetSprite, objectClip, objectSheetSprite,
  OBJECT_FRAMES, OBJECT_POSES, riderClip, riderSheetSprite, sheetClip, sheetSprite, steedClip, steedSheetSprite, STEED_POSES, type MonsterPose, type SheetRef, type SteedPose,
} from '../render/sheet.ts';
import { bakeApi, bakeTools } from './bake.ts';
import { boxOf, createCells, type CellHost } from './cells.ts';
import { heroLabel } from './labels.ts';
import {
  buildIndex, countKinds, displayUses, findEntry, KIND_LABELS, KINDS, rankAll, steedNames,
  type AssetEntry, type AssetIndex, type DisplayUse, type Kind,
} from './search.ts';
import { hashOf, type Tab, type Ws } from './shell.ts';

/*
 * The Assets tab: one search over every asset by name or id (search.ts), a grid of thumbnails on the left, the picked
 * result in detail on the right. The hash is `#assets/<kind>/<id>?q=<text>&kind=<filter>`: the path picks the detail, the
 * query holds the search. Other tabs link here (`#assets/creature/<display>`, `#assets?kind=flora&q=<set>`…).
 */

const PAGE = 60;
const THUMB = 96;
/** How high a flyer floats above its shadow, in sprite pixels. */
const AIR = 24;
/** Kinds whose picture is a moving sheet; the rest are painted once. */
const ANIMATED: ReadonlySet<Kind> = new Set<Kind>(['creature', 'node', 'npc', 'steed', 'rider', 'hero']);

type Draw = (now: number) => Sprite | null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const link = (text: string, hash: string): HTMLAnchorElement => {
  const a = el('a', 'as-link', text);
  a.href = `#${hash}`;
  return a;
};

/** A sprite out of a rect of an image or canvas, the feet at (ax, ay) of the rect. */
function rectSprite(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, ax: number, ay: number): Sprite {
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  return { c, ax, ay };
}

/** A picture from a canvas, its feet at the bottom centre. */
const canvasSprite = (c: HTMLCanvasElement): Sprite => ({ c, ax: c.width / 2, ay: c.height });

const urlSprites = new Map<string, Sprite | HTMLImageElement>();
/** A sprite from a data URL: null for the frames until the image has loaded. */
function urlSprite(url: string): Sprite | null {
  let v = urlSprites.get(url);
  if (!v) {
    const im = new Image();
    im.src = url;
    urlSprites.set(url, (v = im));
  }
  if (v instanceof HTMLImageElement) {
    if (!v.complete || !v.naturalWidth) return null;
    const s = rectSprite(v, 0, 0, v.naturalWidth, v.naturalHeight, v.naturalWidth / 2, v.naturalHeight);
    urlSprites.set(url, s);
    return s;
  }
  return v;
}

/** Runs a draw that may throw (a sheet not baked, a missing icon): the frame loop must survive it. */
const safe = (fn: Draw): Draw => (now) => {
  try {
    return fn(now);
  } catch {
    return null;
  }
};

const heroParts = (key: string): { hero: string; race: string; cls: string; g: string } => {
  const [race, cls, g] = key.split('.');
  return { hero: `${race}.${cls}.${g}`, race, cls, g };
};
const riderParts = (key: string): { hero: string; display: number } => {
  const at = key.lastIndexOf('.');
  return { hero: key.slice(0, at), display: Number(key.slice(at + 1)) };
};

export const assetsTab: Tab = (() => {
  let ws: Ws;
  let content: Content;
  let root: HTMLElement;
  let index: AssetIndex;
  let uses: Map<number, DisplayUse>;
  let steeds: Map<number, string[]>;
  let rhost: CellHost;
  let dhost: CellHost;
  let qEl: HTMLInputElement;
  let chips: HTMLElement;
  let grid: HTMLElement;
  let status: HTMLElement;
  let more: HTMLButtonElement;
  let unbaked: HTMLElement;
  let detail: HTMLElement;

  let query = '';
  let kind: Kind | null = null;
  let ranked: AssetEntry[] = [];
  let list: AssetEntry[] = [];
  let shown = 0;
  let selected: AssetEntry | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unbakedToken = 0;
  let ready = false;

  /* ---------- the thumbnails ---------- */

  const flora = new Map<string, Sprite>();
  const floraPiece = (key: string): FloraPiece | undefined => floraSetsInfo().get(key.slice(0, key.indexOf('.')))?.pieces.find((p) => p.key === key);

  function thumb(e: AssetEntry): Draw {
    const d = Number(e.id);
    switch (e.kind) {
      case 'creature':
        return safe((now) => monsterSheetSprite(e.id, 'idle', frameByTime(now, monsterClip(e.id, 'idle').ms), 'none', true));
      case 'node':
        return safe((now) => nodeSheetSprite(d, frameByTime(now, nodeClip(d).ms, 0, NODE_FRAMES.stand)));
      case 'npc':
        return safe((now) => npcSheetSprite(e.id, 'idle', frameByTime(now, npcClip(e.id, 'idle').ms, 0, POSE_FRAMES.idle)));
      case 'hero':
        return safe((now) => heroSheetSprite(e.id, 'idle', frameByTime(now, heroClip(e.id, 'idle').ms, 0, POSE_FRAMES.idle)));
      case 'steed':
        return safe((now) => steedSheetSprite(d, 'idle', frameByTime(now, steedClip(d, 'idle').ms)));
      case 'rider': {
        const r = riderParts(e.id);
        return safe((now) => riderSheetSprite(r.hero, r.display, 'idle', frameByTime(now, riderClip(r.hero, r.display, 'idle').ms)));
      }
      case 'object':
        return safe(() => objectSheetSprite(d, 'closed', 0));
      case 'town':
        return safe(() => {
          const i = townInfo(e.id);
          let s = flora.get(`town:${e.id}`);
          if (!s) flora.set(`town:${e.id}`, (s = rectSprite(townSheet(e.id), 0, 0, i.w, i.h, i.ax, i.ground)));
          return s;
        });
      case 'glue':
        return safe(() => {
          let s = flora.get(`glue:${e.id}`);
          if (!s) {
            const im = glueSheet(e.id);
            flora.set(`glue:${e.id}`, (s = rectSprite(im, 0, 0, im.naturalWidth, im.naturalHeight, im.naturalWidth / 2, im.naturalHeight)));
          }
          return s;
        });
      case 'flora':
        return safe(() => {
          let s = flora.get(e.id);
          if (!s) {
            const p = floraPiece(e.id)!;
            const v = [...p.variants].sort((a, b) => b.weight - a.weight)[0];
            flora.set(e.id, (s = rectSprite(floraSheet(e.id.slice(0, e.id.indexOf('.'))), v.x, v.y, v.w, v.h, v.ax, v.ground)));
          }
          return s;
        });
      case 'item':
        return safe(() => urlSprite(itemIcon(content.items[e.id])));
      case 'spell':
        return safe(() => canvasSprite(spellIconCanvas(content.spells[d])));
      case 'icon':
        return safe(() => canvasSprite(uiCanvas(e.id)));
      case 'frame':
        return safe(() => canvasSprite(artCanvas(e.id)));
    }
  }

  /* ---------- the search ---------- */

  const keyOf = (e: AssetEntry): string => `${e.kind}/${e.id}`;

  function renderChips(): void {
    const counts = countKinds(ranked);
    const mk = (id: Kind | null, label: string, n: number): HTMLButtonElement => {
      const b = el('button', 'as-chip', `${label} `);
      b.append(el('span', 'n', String(n)));
      b.classList.toggle('on', kind === id);
      b.classList.toggle('zero', n === 0);
      b.onclick = () => {
        kind = id;
        applyList();
        updateHash();
      };
      return b;
    };
    chips.replaceChildren(mk(null, 'All', ranked.length), ...KINDS.map((k) => mk(k, KIND_LABELS[k], counts[k])));
  }

  /** Re-runs the search: the chips' counts, the list of the filtered kind. */
  function runSearch(): void {
    ranked = rankAll(index, query);
    applyList();
    void loadUnbaked();
  }

  /** The result grid for the current kind filter. */
  function applyList(): void {
    list = kind ? ranked.filter((e) => e.kind === kind) : ranked;
    renderChips();
    rhost.clear();
    grid.replaceChildren();
    shown = 0;
    addMore();
    grid.parentElement!.scrollTop = 0;
  }

  function addMore(): void {
    const next = list.slice(shown, shown + PAGE);
    shown += next.length;
    for (const e of next) {
      const box = rhost.cell(grid, {
        fit: THUMB,
        label: e.name,
        title: `${e.name}\n${e.sub}`,
        draw: thumb(e),
        still: !ANIMATED.has(e.kind),
        selected: selected === e,
        onClick: () => pick(e),
        data: { k: keyOf(e) },
      });
      box.appendChild(el('span', 'sub', e.sub));
    }
    more.hidden = shown >= list.length;
    more.textContent = `Show more (${list.length - shown} left)`;
    status.textContent = list.length ? `${Math.min(shown, list.length)} of ${list.length} shown` : 'No result.';
  }

  /** Unbaked game creatures (dev API): the game's creatures of that name whose display has no sheet yet. */
  async function loadUnbaked(): Promise<void> {
    const token = ++unbakedToken;
    const text = query.trim();
    unbaked.replaceChildren();
    if (!ws.bakeOn() || (kind && kind !== 'creature') || text.length < 2) return;
    let found: Array<{ name: string; displays: Array<{ id: string; baked: boolean; exported: boolean }> }>;
    try {
      found = await bakeApi(`mobs?q=${encodeURIComponent(text)}`);
    } catch (err) {
      if (token === unbakedToken) unbaked.textContent = (err as Error).message;
      return;
    }
    if (token !== unbakedToken) return;
    const rows = found.map((c) => ({ name: c.name, displays: c.displays.filter((d) => !d.baked) })).filter((c) => c.displays.length);
    if (!rows.length) return;
    const wrap = el('div', 'as-unbaked-list');
    wrap.append(el('h3', undefined, 'Game creatures with no baked sheet'));
    for (const c of rows) {
      const row = el('div', 'row');
      row.append(c.name);
      for (const d of c.displays) {
        for (const [verb, exp] of [['Re-bake', 0], ['Re-export', 1]] as const) {
          if (!exp && !d.exported) continue;
          const btn = el('button', undefined, `${verb} · ${d.id.includes('.') ? 'look' : 'display'} ${d.id}`);
          btn.title = exp ? 'Export again from wow.export, then bake' : 'Bake the existing export again';
          btn.onclick = () => {
            btn.disabled = true;
            bakeApi(`regenerate/monster.${d.id}?export=${exp}`, 'POST', {})
              .catch((err) => {
                unbaked.append(el('p', 'err', (err as Error).message));
              })
              .finally(() => (btn.disabled = false));
          };
          row.appendChild(btn);
        }
      }
      wrap.appendChild(row);
    }
    unbaked.replaceChildren(wrap);
  }

  function updateHash(): void {
    const q: Record<string, string> = {};
    if (query) q.q = query;
    if (kind) q.kind = kind;
    ws.replace(hashOf('assets', selected ? [selected.kind, selected.id] : [], q));
  }

  function mark(): void {
    for (const b of grid.querySelectorAll<HTMLElement>('.cell')) b.classList.toggle('sel', !!selected && b.dataset.k === keyOf(selected));
  }

  function pick(e: AssetEntry | null): void {
    selected = e;
    mark();
    renderDetail();
    updateHash();
  }

  /* ---------- the detail ---------- */

  const field = (rows: HTMLElement, label: string, value: string | number | undefined | HTMLElement): void => {
    if (value === undefined || value === '') return;
    const dt = el('dt', undefined, label);
    const dd = el('dd');
    dd.append(value instanceof HTMLElement ? value : String(value));
    rows.append(dt, dd);
  };

  const facts = (parent: HTMLElement, rows: Array<[string, string | number | undefined | HTMLElement]>): void => {
    const dl = el('dl', 'as-facts');
    for (const [l, v] of rows) field(dl, l, v);
    parent.appendChild(dl);
  };

  function placeLinks(places: Array<{ id: string; name: string; kind?: string }>): HTMLElement {
    const box = el('div', 'as-places');
    for (const p of places) box.append(link(p.kind ? `${p.name} (${p.kind})` : p.name, hashOf('zones', [p.id])));
    return box;
  }

  /** Every frame of a character sheet (hero or NPC) and the rows played at their pace. */
  function characterDetail(r: HTMLElement, host: CellHost, ref: SheetRef): void {
    // A game person's sheet has no swim row.
    const poses = ref.kind === 'npc' ? NPC_POSES : POSES;
    const memo = (): { w: number; h: number } => {
      let half = 0;
      let up = 0;
      for (const pose of poses) {
        for (let f = 0; f < POSE_FRAMES[pose]; f++) {
          const sp = sheetSprite(ref, pose, f);
          half = Math.max(half, sp.ax, sp.c.width - sp.ax);
          up = Math.max(up, sp.ay);
        }
      }
      return { w: half * 2 + 8, h: up + 10 };
    };
    let box: { w: number; h: number } | null = null;
    const dims = (): { w: number; h: number } => (box ??= memo());
    const anim = (now: number, pose: Pose): number => frameByTime(now, sheetClip(ref, pose).ms, 0, POSE_FRAMES[pose]);
    const strip = host.strip(r);
    const add = (label: string, draw: Draw, still = false) => host.cell(strip, { label, w: () => dims().w, h: () => dims().h, draw: safe(draw), still });
    for (const pose of poses) {
      for (let f = 0; f < POSE_FRAMES[pose]; f++) add(`${pose}${POSE_FRAMES[pose] > 1 ? ` ${f + 1}` : ''}`, () => sheetSprite(ref, pose, f), true);
    }
    for (const pose of ['idle', 'walk', 'strike', 'cast'] as const) add(`${pose}, facing left`, (now) => sheetSprite(ref, pose, anim(now, pose), { left: true }));
    add('hit (white)', () => sheetSprite(ref, 'hit', 0, { tint: 'white' }), true);
    add('away (grey)', () => sheetSprite(ref, 'idle', 0, { tint: 'grey' }), true);
    add('ghost', (now) => sheetSprite(ref, 'ghost', anim(now, 'ghost'), { tint: 'ghost' }));
  }

  /** A steed or a rider: 2 rows x 4 frames, then the rows animated. */
  function steedDetail(r: HTMLElement, host: CellHost, title: string, tools: HTMLElement | undefined, flyer: boolean, draw: (pose: SteedPose, f: number) => Sprite | null, ms: (pose: SteedPose) => number): void {
    let box: number | null = null;
    const side = (): number => {
      const b = boxOf(draw('idle', 0), 24, 112);
      if (draw('idle', 0)) box = b;
      return box ?? b;
    };
    const tall = (): number => side() + (flyer ? AIR : 0);
    const strip = host.titled(r, title, tools);
    for (const pose of STEED_POSES) for (const f of [0, 1, 2, 3]) host.cell(strip, { label: `${pose} ${f + 1}`, w: side, draw: safe(() => draw(pose, f)), still: true });
    for (const pose of STEED_POSES) host.cell(strip, { label: `${pose}, animated`, w: side, h: tall, draw: safe((now) => draw(pose, frameByTime(now, ms(pose)))), air: flyer ? AIR : 0 });
  }

  function creatureDetail(r: HTMLElement, host: CellHost, e: AssetEntry): void {
    const d = e.id;
    const box = (): number => boxOf(monsterSheetSprite(d, 'idle', 0, 'none', true), 16, 72);
    const strip = host.titled(r, 'Sheet', bakeTools(`monster.${d}`));
    const at = (pose: MonsterPose, f: number, right: boolean): Draw => safe(() => monsterSheetSprite(d, pose, f, 'none', right));
    for (const pose of MONSTER_POSES) for (let f = 0; f < 4; f++) host.cell(strip, { label: `${pose} ${f + 1}`, w: box, draw: at(pose, f, true), still: true });
    for (const pose of ['idle', 'walk'] as const) for (let f = 0; f < 4; f++) host.cell(strip, { label: `${pose} ${f + 1}, toward the party`, w: box, draw: at(pose, f, false), still: true });
    for (const pose of ['walk', 'idle', 'attack'] as const) host.cell(strip, { label: `${pose}, animated`, w: box, draw: safe((now) => monsterSheetSprite(d, pose, frameByTime(now, monsterClip(d, pose).ms), 'none', false)) });
    host.cell(strip, { label: 'hit (white)', w: box, draw: safe(() => monsterSheetSprite(d, 'hit', 0, 'white', false)), still: true });

    const display = Number(d.split('.')[0]);
    const u = uses.get(display);
    const others = index.byKind.creature.filter((o) => o !== e && Number(o.id.split('.')[0]) === display);
    if (others.length) {
      r.append(el('h3', undefined, `Other looks of display ${display} (${others.length})`));
      const ol = el('p', 'lead');
      others.forEach((o, i) => ol.append(...(i ? [', '] : []), link(o.id, hashOf('assets', ['creature', o.id]))));
      r.append(ol);
    }
    if (u?.wearers.length) {
      r.append(el('h3', undefined, `Creatures wearing display ${display} (${u.wearers.length})`));
      const t = el('table', 'as-table');
      t.innerHTML = '<thead><tr><th>Name</th><th>Id</th><th>Level</th><th>Rank</th></tr></thead>';
      const body = el('tbody');
      for (const w of u.wearers.slice(0, 80)) {
        const tr = el('tr');
        tr.append(el('td', undefined, w.name));
        const idc = el('td');
        idc.append(link(w.id, hashOf('assets', [], { q: w.id })));
        tr.append(idc, el('td', undefined, w.level[0] === w.level[1] ? String(w.level[0]) : `${w.level[0]}-${w.level[1]}`), el('td', undefined, w.rank ?? ''));
        body.appendChild(tr);
      }
      t.appendChild(body);
      r.appendChild(t);
      if (u.wearers.length > 80) r.append(el('p', 'lead', `and ${u.wearers.length - 80} more.`));
    }
    r.append(el('h3', undefined, 'Used in'));
    r.append(u?.places.length ? placeLinks(u.places) : el('p', 'lead', 'No zone, dungeon or raid fields it (a druid form, a pet, a totem or a flyer).'));
  }

  function nodeDetail(r: HTMLElement, host: CellHost, e: AssetEntry): void {
    const d = Number(e.id);
    const box = (): number => boxOf(nodeSheetSprite(d, 0), 16, 72);
    const strip = host.titled(r, 'Sheet', bakeTools(`node.${d}`));
    for (let f = 0; f < NODE_FRAMES.stand; f++) host.cell(strip, { label: `stand ${f + 1}`, w: box, draw: safe(() => nodeSheetSprite(d, f)), still: true });
    host.cell(strip, { label: 'stand, animated', w: box, draw: safe((now) => nodeSheetSprite(d, frameByTime(now, nodeClip(d).ms, 0, NODE_FRAMES.stand))) });
    const used = content.zones.flatMap((z) => z.nodes.filter((n) => n.display === d).map((n) => ({ z, n })));
    r.append(el('h3', undefined, 'Used in'));
    const box2 = el('div', 'as-places');
    for (const { z, n } of used) box2.append(link(`${n.name} · ${n.prof} · ${z.name}`, hashOf('zones', [z.id])));
    r.append(used.length ? box2 : el('p', 'lead', 'No zone uses it.'));
  }

  function floraDetail(r: HTMLElement, host: CellHost, e: AssetEntry): void {
    const set = e.id.slice(0, e.id.indexOf('.'));
    const piece = floraPiece(e.id);
    if (!piece) {
      r.append(el('p', 'err', `No flora info for ${e.id}.`));
      return;
    }
    const side = Math.max(...piece.variants.map((v) => Math.max(v.w, v.h))) + 16;
    const strip = host.titled(r, `${piece.variants.length} variants · ${piece.kind} · weight ${piece.weight}`);
    piece.variants.forEach((v, i) => {
      host.cell(strip, {
        label: `variant ${i + 1} · ${v.w}×${v.h} · weight ${v.weight}`,
        w: side,
        h: side,
        draw: safe(() => {
          const key = `${e.id}#${i}`;
          let s = flora.get(key);
          if (!s) flora.set(key, (s = rectSprite(floraSheet(set), v.x, v.y, v.w, v.h, v.ax, v.ground)));
          return s;
        }),
        still: true,
      });
    });
    const info = floraSetsInfo().get(set);
    const where: Array<{ id: string; name: string; kind: string }> = [];
    const named = (id: string) => content.zones.find((z) => z.id === id)?.name ?? content.dungeons.find((x) => x.id === id)?.name ?? content.raids.find((x) => x.id === id)?.name ?? id;
    for (const [id, s] of floraZonesInfo()) if (s === set) where.push({ id, name: named(id), kind: 'zone' });
    for (const [id, s] of floraInstancesInfo()) if (s === set) where.push({ id, name: named(id), kind: 'instance' });
    facts(r, [
      ['Set', link(set, hashOf('assets', [], { kind: 'flora', q: set }))],
      ['Set atlas', info ? `${info.atlas[0]}×${info.atlas[1]} · ${info.pieces.length} pieces` : undefined],
    ]);
    r.append(el('h3', undefined, 'Zones and instances using the set'));
    r.append(where.length ? placeLinks(where) : el('p', 'lead', 'Nothing uses it.'));
  }

  function townDetail(r: HTMLElement, host: CellHost, e: AssetEntry): void {
    const i = townInfo(e.id);
    const strip = host.titled(r, `${i.w}×${i.h}`);
    host.cell(strip, {
      w: i.w + 16,
      h: i.h + 12,
      label: e.id,
      draw: safe(() => {
        let s = flora.get(`town:${e.id}`);
        if (!s) flora.set(`town:${e.id}`, (s = rectSprite(townSheet(e.id), 0, 0, i.w, i.h, i.ax, i.ground)));
        return s;
      }),
      still: true,
    });
    facts(r, [
      ['Size', `${i.w}×${i.h}`],
      ['Origin x', i.ax],
      ['Ground row', i.ground],
      ...Object.entries(i.marks).map(([k, v]): [string, string] => [k, JSON.stringify(v)]),
    ]);
  }

  function glueDetail(r: HTMLElement, e: AssetEntry): void {
    const im = glueSheet(e.id);
    const cv = el('canvas', 'as-picture');
    cv.width = im.naturalWidth;
    cv.height = im.naturalHeight;
    cv.getContext('2d')!.drawImage(im, 0, 0);
    r.append(cv);
    const info = glueInfo(e.id);
    facts(r, [
      ['Size', `${info.w}×${info.h}`],
      ['Hero point', info.hero ? info.hero.join(', ') : undefined],
      ...Object.entries(info.marks).map(([k, v]): [string, string] => [k, JSON.stringify(v)]),
    ]);
    r.append(link('Open in Scenes', hashOf('scenes', [e.id])));
  }

  /** An icon shown large, pixelated. */
  function bigIcon(url: string, size = 96): HTMLImageElement {
    const im = el('img', 'as-big');
    im.src = url;
    im.width = size;
    im.height = size;
    return im;
  }

  function itemDetail(r: HTMLElement, e: AssetEntry): void {
    const it = content.items[e.id];
    r.append(bigIcon(itemIcon(it)));
    facts(r, [
      ['Id', e.id],
      ['Name', it.name],
      ['Quality', it.quality],
      ['Kind', it.kind],
      ['Type', it.type],
      ['Slot', it.slot],
      ['Item level', it.level],
      ['Required level', it.req],
      ['Price (copper)', it.price],
      ['Classes', it.use?.length ? it.use.join(', ') : undefined],
      ['Only', it.only?.length ? it.only.join(', ') : undefined],
    ]);
  }

  function spellDetail(r: HTMLElement, e: AssetEntry): void {
    const s = content.spells[Number(e.id)];
    if (s.icon) r.append(bigIcon(canvasSprite(spellIconCanvas(s)).c.toDataURL()));
    facts(r, [
      ['Id', s.id],
      ['Name', s.name],
      ['Rank', s.rank],
      ['Line', s.line || undefined],
      ['School', s.school],
      ['Level', s.level],
      ['Power', s.power],
      ['Cost', s.cost],
      ['Cast (ms)', s.castMs],
      ['Cooldown (ms)', s.cooldownMs],
      ['Duration (ms)', s.durationMs || undefined],
      ['Icon', s.icon],
    ]);
  }

  function renderDetail(): void {
    dhost.clear();
    detail.replaceChildren();
    const e = selected;
    if (!e) {
      detail.append(el('p', 'lead', 'Pick a result to see it in full.'));
      return;
    }
    const head = el('div', 'as-head');
    head.append(el('h2', undefined, e.name), el('div', 'as-sub', `${KIND_LABELS[e.kind]} · ${e.sub}`));
    detail.append(head);
    try {
      const d = Number(e.id);
      switch (e.kind) {
        case 'creature':
          creatureDetail(detail, dhost, e);
          break;
        case 'node':
          nodeDetail(detail, dhost, e);
          break;
        case 'flora':
          floraDetail(detail, dhost, e);
          break;
        case 'npc':
          detail.append(...[bakeTools(`npc.${e.id}`)].filter((t): t is HTMLElement => !!t));
          characterDetail(detail, dhost, { kind: 'npc', key: e.id });
          break;
        case 'hero':
          detail.append(...[bakeTools(e.id)].filter((t): t is HTMLElement => !!t), link('Open in Characters', hashOf('characters', [e.id])));
          characterDetail(detail, dhost, { kind: 'hero', key: e.id });
          break;
        case 'steed': {
          const flyer = content.flyers.some((f) => f.display === d);
          steedDetail(detail, dhost, 'Sheet', bakeTools(`steed.${d}`), flyer, (pose, f) => steedSheetSprite(d, pose, f), (pose) => steedClip(d, pose).ms);
          facts(detail, [['Names', (steeds.get(d) ?? []).join(', ')], ['Flyer', flyer ? 'yes' : 'no']]);
          break;
        }
        case 'rider': {
          const rp = riderParts(e.id);
          const flyer = content.flyers.some((f) => f.display === rp.display);
          steedDetail(detail, dhost, 'Sheet', bakeTools(`rider.${e.id}`), flyer, (pose, f) => riderSheetSprite(rp.hero, rp.display, pose, f), (pose) => riderClip(rp.hero, rp.display, pose).ms);
          const hp = heroParts(rp.hero);
          detail.append(
            link(`Hero ${heroLabel(hp.race, hp.cls)}`, hashOf('assets', ['hero', rp.hero])),
            document.createTextNode(' · '),
            link(`Steed ${(steeds.get(rp.display) ?? [String(rp.display)])[0]}`, hashOf('assets', ['steed', String(rp.display)])),
            document.createTextNode(' · '),
            link('Open in Characters', hashOf('characters', [rp.hero, 'mounts'])),
          );
          break;
        }
        case 'object': {
          const box = (): number => boxOf(objectSheetSprite(d, 'closed', 0), 16, 72);
          const strip = dhost.titled(detail, 'Sheet', bakeTools(`object.${d}`));
          for (const pose of OBJECT_POSES) for (let f = 0; f < OBJECT_FRAMES[pose]; f++) dhost.cell(strip, { label: `${pose} ${f + 1}`, w: box, draw: safe(() => objectSheetSprite(d, pose, f)), still: true });
          dhost.cell(strip, { label: 'open, animated', w: box, draw: safe((now) => objectSheetSprite(d, 'open', frameByTime(now, objectClip(d, 'open').ms, 0, OBJECT_FRAMES.open))) });
          break;
        }
        case 'town':
          townDetail(detail, dhost, e);
          break;
        case 'glue':
          glueDetail(detail, e);
          break;
        case 'item':
          itemDetail(detail, e);
          break;
        case 'spell':
          spellDetail(detail, e);
          break;
        case 'icon':
          detail.append(bigIcon(uiIcon(e.id)));
          facts(detail, [['Id', e.id]]);
          break;
        case 'frame': {
          const a = art(e.id);
          const im = el('img', 'as-frame');
          im.src = a.url;
          im.width = a.width;
          im.height = a.height;
          detail.append(im);
          facts(detail, [['Id', e.id], ['Size', `${a.width}×${a.height}`], ['Areas', Object.keys(a.areas).join(', ') || undefined], ['Slots', a.slots.length || undefined]]);
          break;
        }
      }
    } catch (err) {
      detail.append(el('p', 'err', (err as Error).message));
    }
  }

  /* ---------- the tab ---------- */

  const parseKind = (s: string | null): Kind | null => (s && (KINDS as readonly string[]).includes(s) ? (s as Kind) : null);

  return {
    id: 'assets',
    title: 'Assets',
    mount(r, w) {
      ws = w;
      content = w.content;
      root = r;
      const a = assets();
      const icons = [...new Set([...Object.keys(a.uiOverrides), ...Object.keys(a.uiOff)])];
      const fl = [...floraSetsInfo().values()];
      steeds = steedNames(content);
      uses = displayUses(content);
      index = buildIndex({
        content,
        monsters: registeredMonsterLooks(),
        nodes: registeredNodeSheets(),
        steeds: registeredSteedSheets(),
        riders: registeredRiderSheets(),
        heroes: registeredHeroSheets().sort(),
        npcs: registeredNpcSheets(),
        objects: registeredObjectSheets(),
        town: registeredTownSheets(),
        glues: registeredGlueSheets(),
        flora: { sets: fl.map((s) => ({ name: s.name, pieces: s.pieces.map((p) => p.key) })), zones: floraZonesInfo(), instances: floraInstancesInfo() },
        icons,
        frames: Object.keys(a.art),
      });
      rhost = createCells(ws);
      dhost = createCells(ws);
      root.innerHTML = `
        <div class="as-bar"><input class="as-q" type="search" placeholder="Name or id: murloc, 478, npc:46, item:5375, zone:12…" autocomplete="off" spellcheck="false"></div>
        <div class="as-chips"></div>
        <div class="as-cols">
          <div class="as-col as-results"><div class="as-status"></div><div class="as-grid"></div><button class="as-more">Show more</button><div class="as-unbaked"></div></div>
          <div class="as-col as-detail"></div>
        </div>`;
      qEl = root.querySelector('.as-q')!;
      chips = root.querySelector('.as-chips')!;
      grid = root.querySelector('.as-grid')!;
      status = root.querySelector('.as-status')!;
      more = root.querySelector('.as-more')!;
      unbaked = root.querySelector('.as-unbaked')!;
      detail = root.querySelector('.as-detail')!;
      more.onclick = () => addMore();
      qEl.oninput = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          query = qEl.value;
          runSearch();
          updateHash();
        }, 80);
      };
    },
    show(path, params) {
      const hasState = path.length > 0 || params.has('q') || params.has('kind');
      if (ready && !hasState) {
        // Back on the tab from another one: keep the search and the pick, and make the address true again.
        updateHash();
        return;
      }
      const sel = path.length >= 2 ? findEntry(index, path[0], path[1]) : undefined;
      query = params.get('q') ?? '';
      kind = parseKind(params.get('kind')) ?? (sel && !query ? sel.kind : null);
      qEl.value = query;
      selected = sel ?? null;
      ranked = rankAll(index, query);
      applyList();
      renderDetail();
      mark();
      void loadUnbaked();
      ready = true;
      updateHash();
    },
    frame(now) {
      rhost.paint(now);
      dhost.paint(now);
    },
    changed(what) {
      if (what === 'sheet' && ready) {
        rhost.invalidate();
        dhost.invalidate();
        renderDetail();
      }
    },
  };

})();
