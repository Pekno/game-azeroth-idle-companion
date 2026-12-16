import '../styles/workshop-zones.css';
import { floraOf, heroSheetKey, registeredHeroSheets, registeredRiderSheets, riderSheetKey } from '../assets/sheets.ts';
import { sceneOf } from '../assets/index.ts';
import { looksOf, type Looked } from '../content/displays.ts';
import type { Content, DungeonDef, RaidDef, ZoneDef } from '../content/types.ts';
import { POSE_FRAMES } from '../render/body.ts';
import { frameByDistance, frameByTime } from '../render/clock.ts';
import { dungeonMapImage, FLOOR_H, FLOOR_W } from '../assets/dungeon-maps.ts';
import { drawStreet, shadow, townBeasts, townOf, townPeople, type Layer } from '../render/inn-scene.ts';
import { arenaAmbient } from '../render/instance-ambient.ts';
import { foeIdleFrame } from '../render/monsters.ts';
import { H, W } from '../render/pixel.ts';
import { drawScene, GZ, LW, nearDrawables } from '../render/scene.ts';
import { drawMixed, mixedNear, newSceneZone, stepSceneZone } from '../render/scene-zone.ts';
import { heroClip, heroSheetSprite, monsterClip, monsterSheetSprite, nodeSheetSprite, riderClip, riderSheetSprite } from '../render/sheet.ts';
import { HOME, FEET } from '../render/slots.ts';
import { townStyle } from '../render/town-style.ts';
import { ROAD_SPEED } from '../render/walk.ts';
import { CONFIG } from '../sim/config.ts';
import { Game } from '../sim/game.ts';
import { canPlay } from '../sim/hero.ts';
import { defaultSave } from '../sim/player.ts';
import { fnv1a } from '../sim/rng.ts';
import { createCells, type CellHost } from './cells.ts';
import { raceLabel } from './labels.ts';
import { hashOf, type Tab, type Ws } from './shell.ts';

/*
 * The Zones tab: every zone, dungeon and raid of the world in a list, and its scene moving in a W×H canvas (render/stage.ts).
 * Views: Road (a zone's scene scrolling, with a walker), Town (a zone's street for one side, panning), Room (an
 * instance's room, scrolling or on the stretch of each pull) and Map (an instance's stored map). Hash:
 * `#zones/<id>/<view>?side=horde&mode=pulls`. Nothing here steps a Game: the Town's is only read by the renderer.
 */

type Kind = 'zone' | 'dungeon' | 'raid';
type View = 'road' | 'town' | 'room' | 'map';
type Side = 'alliance' | 'horde';
type Walker = 'foot' | 'mount' | 'epic' | 'none';
type Place = { kind: 'zone'; def: ZoneDef } | { kind: 'dungeon'; def: DungeonDef } | { kind: 'raid'; def: RaidDef };
type Instance = DungeonDef | RaidDef;

const SPEEDS = [0, 1, 2, 4] as const;
const SPEED_LABEL = ['Pause', '×1', '×2', '×4'];
const WALKERS: ReadonlyArray<[Walker, string]> = [['foot', 'On foot'], ['mount', 'Mount'], ['epic', 'Epic mount'], ['none', 'None']];
/** Where the game stands a foe: the monsters stop at mobStopX and the first one stands 10 px in front (zone-scene.ts foeSpots). */
const FOE_X = CONFIG.zone.pace.mobStopX + 10;
const FOE_FEET = GZ + 20;
/** The Town's pan speed (px per second) and the longest frame (ms) a pan or a road may jump. */
const PAN_PX_S = 36;
const MAX_DT = 100;
/** The scroll mode's ambient stretch: one key, so the loops keep playing while the room scrolls. */
const SCROLL_STRETCH = 'scroll';

const sideLabel = (s: Side): string => (s === 'alliance' ? 'Alliance' : 'Horde');
const levels = (p: { minLevel: number; maxLevel: number }): string => `${p.minLevel}-${p.maxLevel}`;
const isInstance = (p: Place): p is Exclude<Place, { kind: 'zone' }> => p.kind !== 'zone';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Radio-like buttons in `parent`: the one whose value is current is lit. */
function group<T extends string | number>(parent: HTMLElement, title: string, options: ReadonlyArray<[T, string]>, onPick: (v: T) => void): { set(v: T): void; box: HTMLElement } {
  const box = el('div', 'zn-group');
  box.appendChild(el('span', 'zn-glabel', title));
  const buttons = options.map(([v, label]) => {
    const b = el('button', undefined, label);
    b.type = 'button';
    b.onclick = () => onPick(v);
    box.appendChild(b);
    return [v, b] as const;
  });
  parent.appendChild(box);
  return { box, set: (cur) => buttons.forEach(([v, b]) => b.classList.toggle('on', v === cur)) };
}

function mount(root: HTMLElement, ws: Ws): { show: Tab['show']; frame: NonNullable<Tab['frame']>; changed: NonNullable<Tab['changed']>; hide: () => void } {
  const content: Content = ws.content;
  const places: Place[] = [
    ...content.zones.map((def): Place => ({ kind: 'zone', def })),
    ...content.dungeons.map((def): Place => ({ kind: 'dungeon', def })),
    ...content.raids.map((def): Place => ({ kind: 'raid', def })),
  ];
  const byId = new Map(places.map((p) => [p.def.id, p] as const));
  const riderKeys = new Set(registeredRiderSheets());
  const heroKeys = new Set(registeredHeroSheets());

  // ---- view state
  let place: Place = places[0];
  let view: View = 'road';
  let side: Side = 'alliance';
  let walker: Walker = 'foot';
  let speed = 1;
  let road = 0;
  let last = -1;
  let ox = 0;
  let dir = 1;
  let auto = true;
  let mode: 'scroll' | 'pulls' = 'scroll';
  let pull = 0;
  let mapSeed = 1;
  let msg = '';
  let shown = false;
  // The road's crossing into another zone (#475): the game's own border and dither, the zone under the hero being `crossTo`; a jump moves the hero's place by far.
  let cross = newSceneZone();
  let crossTo: string | null = null;
  let crossAt = 0;
  const games = new Map<string, Game | string>();

  // ---- DOM
  root.classList.add('zn');
  const listBox = el('div', 'zn-list');
  const filter = el('input');
  filter.type = 'search';
  filter.placeholder = 'Filter by name or id';
  const rowsBox = el('div', 'zn-rows');
  listBox.append(filter, rowsBox);

  const stage = el('div', 'zn-stage');
  const title = el('h2', 'zn-title');
  const pills = el('div', 'zn-pills');
  const controls = el('div', 'zn-controls');
  const status = el('p', 'zn-status');
  const canvas = el('canvas', 'zn-canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const caption = el('p', 'zn-caption');
  const facts = el('div', 'zn-facts');
  stage.append(title, pills, controls, status, canvas, caption, facts);
  root.append(listBox, stage);

  // Controls, one row per kind; `sync` shows the ones the view uses.
  const walkerG = group(controls, 'Walker', WALKERS, (v) => {
    walker = v;
    sync();
  });
  const speedG = group<number>(controls, 'Speed', SPEEDS.map((s, i) => [s, SPEED_LABEL[i]] as [number, string]), (v) => {
    speed = v;
    sync();
  });
  const sideG = group<Side>(controls, 'Side', [['alliance', 'Alliance'], ['horde', 'Horde']], (v) => {
    side = v;
    save();
    sync();
  });
  const panBox = el('div', 'zn-group');
  const slider = el('input');
  slider.type = 'range';
  slider.min = '0';
  slider.step = '1';
  const panBtn = el('button', undefined, 'Pause');
  panBtn.type = 'button';
  const styleName = el('span', 'zn-glabel');
  panBox.append(el('span', 'zn-glabel', 'Street'), slider, panBtn, styleName);
  controls.appendChild(panBox);
  slider.oninput = () => {
    auto = false;
    ox = Number(slider.value);
    sync();
  };
  panBtn.onclick = () => {
    auto = !auto;
    sync();
  };
  const modeG = group<'scroll' | 'pulls'>(controls, 'Room', [['scroll', 'Scroll'], ['pulls', 'Pulls']], (v) => {
    mode = v;
    save();
    sync();
  });
  const pullBox = el('div', 'zn-group');
  const prevPull = el('button', undefined, 'Previous');
  const nextPull = el('button', undefined, 'Next');
  const pullLabel = el('span', 'zn-glabel');
  prevPull.type = nextPull.type = 'button';
  pullBox.append(prevPull, nextPull, pullLabel);
  controls.appendChild(pullBox);
  prevPull.onclick = () => stepPull(-1);
  nextPull.onclick = () => stepPull(1);
  const seedBox = el('div', 'zn-group');
  const prevSeed = el('button', undefined, 'Previous floor');
  const nextSeed = el('button', undefined, 'Next floor');
  const seedLabel = el('span', 'zn-glabel');
  prevSeed.type = nextSeed.type = 'button';
  seedBox.append(prevSeed, nextSeed, seedLabel);
  controls.appendChild(seedBox);
  prevSeed.onclick = () => {
    mapSeed = Math.max(1, mapSeed - 1);
    sync();
  };
  nextSeed.onclick = () => {
    mapSeed = Math.min(mapSeed + 1, (place.def as Instance).layout.floors.length);
    sync();
  };

  const crossBox = el('div', 'zn-group');
  const crossPick = el('select');
  for (const z of content.zones) crossPick.append(new Option(z.name, z.id));
  const crossWalk = el('button', undefined, 'Walk across');
  const crossJump = el('button', undefined, 'Jump');
  const crossBack = el('button', undefined, 'Back');
  crossWalk.type = crossJump.type = crossBack.type = 'button';
  crossBox.append(el('span', 'zn-glabel', 'Cross into'), crossPick, crossWalk, crossJump, crossBack);
  controls.appendChild(crossBox);
  crossWalk.onclick = () => {
    crossTo = crossPick.value;
  };
  crossJump.onclick = () => {
    crossTo = crossPick.value;
    crossAt += 10_000;
  };
  crossBack.onclick = () => {
    cross = newSceneZone();
    crossTo = null;
  };

  const thumbs: CellHost = createCells(ws);

  // ---- the list
  const rowEls = new Map<string, HTMLElement>();
  function buildList(): void {
    rowsBox.replaceChildren();
    rowEls.clear();
    const groups: Array<[string, Kind]> = [['Zones', 'zone'], ['Dungeons', 'dungeon'], ['Raids', 'raid']];
    for (const [name, kind] of groups) {
      const head = el('h3', undefined, name);
      rowsBox.appendChild(head);
      for (const p of places.filter((x) => x.kind === kind)) {
        const row = el('a', 'zn-row');
        row.href = `#${hashOf('zones', [p.def.id])}`;
        row.dataset.id = p.def.id;
        row.append(el('span', 'zn-name', p.def.name), el('span', 'zn-id', p.def.id), el('span', 'zn-lv', levels(p.def)));
        rowsBox.appendChild(row);
        rowEls.set(p.def.id, row);
      }
    }
  }
  function applyFilter(): void {
    const q = filter.value.trim().toLowerCase();
    for (const [id, row] of rowEls) {
      const p = byId.get(id)!;
      row.hidden = !!q && !p.def.name.toLowerCase().includes(q) && !id.toLowerCase().includes(q);
    }
    // A group head with no row left shows nothing.
    for (const h of rowsBox.querySelectorAll('h3')) {
      let n = h.nextElementSibling;
      let any = false;
      while (n && n.tagName !== 'H3') {
        if (!(n as HTMLElement).hidden) any = true;
        n = n.nextElementSibling;
      }
      (h as HTMLElement).hidden = !any;
    }
  }
  buildList();
  filter.oninput = applyFilter;

  // ---- places
  // Every zone has a Town: the hero sleeps at its inn between outings (`town` and `inn` only name it).
  const viewsOf = (p: Place): View[] => (p.kind === 'zone' ? ['road', 'town'] : ['room', 'map']);
  const VIEW_LABEL: Record<View, string> = { road: 'Road', town: 'Town', room: 'Room', map: 'Map' };

  /** A pull of an instance: its route node, and the pack or boss there. */
  interface Pull {
    x: number;
    y: number;
    name: string;
    display: number;
    /** Its first look's key. */
    look: string;
    level: number;
    boss: boolean;
    n: number;
  }
  const pullsMemo = new Map<string, Pull[]>();
  function pullsOf(def: Instance): Pull[] {
    let out = pullsMemo.get(def.id);
    if (out) return out;
    out = [];
    for (const n of def.layout.route) {
      if ((n.t !== 'pack' && n.t !== 'boss') || n.ref === undefined) continue;
      const d = n.t === 'boss' ? def.bosses[n.ref] : def.packs[n.ref];
      if (!d) continue;
      out.push({ x: n.x, y: n.y, name: d.name, display: d.look.display, look: looksOf(d.look)[0], level: d.level, boss: n.t === 'boss', n: n.t === 'pack' ? (d as DungeonDef['packs'][number]).mobs.reduce((a, m) => a + m.n, 0) : 1 });
    }
    pullsMemo.set(def.id, out);
    return out;
  }
  /** The fixed stretch of the instance's layers a pull is fought before (arena.ts drawArena). */
  const stretchOf = (def: Instance, p: Pull): number => fnv1a(`${def.id}:${p.x}:${p.y}`) % LW;

  function stepPull(d: number): void {
    if (!isInstance(place)) return;
    const n = pullsOf(place.def).length;
    if (!n) return;
    pull = (pull + d + n) % n;
    save();
    sync();
  }

  /** The Town's unstepped Game for a zone and a side, or why there is none. */
  function townGame(zoneId: string, s: Side): Game | string {
    const cls = canPlay(content, content.races.find((r) => r.faction === s)?.id ?? '', ws.state.cls) ? ws.state.cls : 'Guerrier';
    const key = `${zoneId}|${s}|${cls}`;
    let hit = games.get(key);
    if (hit === undefined) {
      try {
        const race = content.races.find((r) => r.faction === s);
        if (!race) throw new Error(`no race plays the ${sideLabel(s)} side`);
        townStyle(content, zoneId, s);
        hit = new Game({ seed: 1, content, save: { ...defaultSave(content), zone: zoneId, race: race.id, gender: 'm', cls } });
      } catch (e) {
        hit = `The ${sideLabel(s)} Town cannot be shown: ${e instanceof Error ? e.message : String(e)}`;
      }
      games.set(key, hit);
    }
    return hit;
  }

  // ---- hash
  const hashNow = (): string => hashOf('zones', [place.def.id, view], { ...(view === 'town' ? { side } : {}), ...(view === 'room' && mode === 'pulls' ? { mode: 'pulls', pull: String(pull + 1) } : {}) });
  function save(): void {
    ws.replace(hashNow());
  }

  function pick(v: View): void {
    view = v;
    save();
    sync();
  }

  // ---- sync: DOM to the state
  function sync(): void {
    for (const [id, row] of rowEls) row.classList.toggle('on', id === place.def.id);
    rowEls.get(place.def.id)?.scrollIntoView({ block: 'nearest' });
    title.textContent = `${place.def.name} · ${place.def.id}`;
    pills.replaceChildren(
      ...viewsOf(place).map((v) => {
        const b = el('button', view === v ? 'on' : undefined, VIEW_LABEL[v]);
        b.type = 'button';
        b.onclick = () => pick(v);
        return b;
      }),
    );
    const walks = view === 'road' || (view === 'room');
    walkerG.box.hidden = !walks;
    speedG.box.hidden = !(view === 'road' || (view === 'room' && mode === 'scroll'));
    sideG.box.hidden = view !== 'town';
    panBox.hidden = view !== 'town';
    modeG.box.hidden = view !== 'room';
    pullBox.hidden = !(view === 'room' && mode === 'pulls');
    seedBox.hidden = view !== 'map';
    crossBox.hidden = view !== 'road';
    walkerG.set(walker);
    speedG.set(speed);
    sideG.set(side);
    modeG.set(mode);
    panBtn.textContent = auto ? 'Pause' : 'Play';
    {
      const fl = place.kind === 'zone' ? [] : (place.def as Instance).layout.floors;
      seedLabel.textContent = fl.length ? `floor ${Math.min(mapSeed, fl.length)} of ${fl.length}: ${fl[Math.min(mapSeed, fl.length) - 1].name}` : '';
    }
    if (view === 'town') {
      const max = townMax();
      slider.max = String(max);
      if (document.activeElement !== slider) slider.value = String(Math.round(ox));
      const gm = townGame(place.def.id, side);
      styleName.textContent = typeof gm === 'string' ? '' : `style: ${townStyle(content, place.def.id, side)} (${max + W} px wide)`;
    }
    if (isInstance(place)) {
      const ps = pullsOf(place.def);
      pull = Math.min(pull, Math.max(0, ps.length - 1));
      const p = ps[pull];
      pullLabel.textContent = p ? `pull ${pull + 1} / ${ps.length}` : 'no pulls';
      caption.textContent = view === 'room' && mode === 'pulls' && p ? `Pull ${pull + 1} / ${ps.length} · ${p.boss ? 'boss' : `pack of ${p.n}`} · ${p.name} · level ${p.level} · display ${p.display} · stretch ${stretchOf(place.def, p)}` : '';
    } else caption.textContent = '';
  }

  function townMax(): number {
    const gm = townGame(place.def.id, side);
    return typeof gm === 'string' ? 0 : Math.max(0, townOf(gm, place.def.id).width - W);
  }

  // ---- facts and thumbnails
  const a = (href: string, text: string): HTMLAnchorElement => {
    const l = el('a', undefined, text);
    l.href = href;
    return l;
  };
  function line(label: string, ...parts: Array<string | Node>): HTMLElement {
    const p = el('div', 'zn-fact');
    p.append(el('span', 'zn-flabel', label), ...parts);
    return p;
  }
  function buildFacts(): void {
    thumbs.clear();
    facts.replaceChildren();
    const def = place.def;
    facts.appendChild(line('Levels', levels(def)));
    const set = (() => {
      try {
        return floraOf(def.id).name;
      } catch {
        return null;
      }
    })();
    facts.appendChild(line('Flora set', set ? a(`#assets?kind=flora&q=${encodeURIComponent(set)}`, set) : 'none'));
    const outside = place.kind === 'zone' ? def.id : (def as Instance).zone;
    const decor = outside ? sceneOf(outside).decor : undefined;
    facts.appendChild(line('Weather', decor ?? 'clear'));
    if (place.kind === 'zone') {
      const z = place.def;
      const fl = (s: Side): string => content.flyers.find((f) => f.id === z.flyers[s])?.name ?? z.flyers[s] ?? 'none';
      facts.appendChild(line('Flyers', `Alliance: ${fl('alliance')} · Horde: ${fl('horde')}`));
      facts.appendChild(line('Territory', z.side ? sideLabel(z.side) : 'contested'));
      {
        const st = (s: Side): string => {
          try {
            return townStyle(content, z.id, s);
          } catch (e) {
            return e instanceof Error ? 'none' : 'none';
          }
        };
        facts.appendChild(line('Town style', `Alliance: ${st('alliance')} · Horde: ${st('horde')}`));
        const races = (s: Side): string => Object.entries(z.townRaces[s]).map(([r, n]) => `${raceLabel(r)} ${n}`).join(', ') || 'nobody';
        facts.appendChild(line('Town people', `Alliance: ${races('alliance')} · Horde: ${races('horde')}`));
      }
    } else {
      const d = place.def as Instance;
      facts.appendChild(line('Theme', d.theme));
      facts.appendChild(line('Entrance', d.zone && byId.get(d.zone) ? a(`#${hashOf('zones', [d.zone])}`, `${byId.get(d.zone)!.def.name} (${d.zone})`) : (d.zone ?? 'none')));
      facts.appendChild(line('Route', `${d.bosses.length} bosses, ${d.packs.length} packs, ${d.layout.floors.length} floors${'size' in d && d.size ? `, ${d.size} players` : ''}`));
    }

    const seen = new Set<string>();
    // One cell per look (a model with the weapons it holds), labelled with the look's key.
    const mobCell = (strip: HTMLElement, name: string, def: Looked, sub: string): void => {
      for (const look of looksOf(def)) {
        if (seen.has(look)) continue;
        seen.add(look);
        thumbs.cell(strip, {
          fit: 72,
          label: `${name}${sub}`,
          title: `${name} · ${look.includes('.') ? 'look' : 'display'} ${look}`,
          draw: (now) => {
            try {
              return monsterSheetSprite(look, 'idle', frameByTime(now, monsterClip(look, 'idle').ms));
            } catch {
              return null;
            }
          },
          onClick: () => ws.go(`assets/creature/${look}`),
        });
      }
    };
    const box = el('div', 'zn-thumbs');
    facts.appendChild(box);
    if (place.kind === 'zone') {
      const z = place.def;
      const strip = thumbs.titled(box, `Monsters (${new Set(z.mobs.flatMap((m) => looksOf(m))).size} looks)`);
      for (const m of z.mobs) mobCell(strip, m.name, m, ` ${levels({ minLevel: m.level[0], maxLevel: m.level[1] })}`);
      if (z.nodes.length) {
        const ns = thumbs.titled(box, `Resource nodes (${z.nodes.length})`);
        const nseen = new Set<number>();
        for (const n of z.nodes) {
          if (nseen.has(n.display)) continue;
          nseen.add(n.display);
          thumbs.cell(ns, {
            fit: 72,
            label: n.name,
            title: `${n.name} · ${n.prof} · display ${n.display}`,
            draw: (now) => {
              try {
                return nodeSheetSprite(n.display, frameByTime(now, 180));
              } catch {
                return null;
              }
            },
            onClick: () => ws.go(`assets/node/${n.display}`),
          });
        }
      }
    } else {
      const d = place.def as Instance;
      const bs = thumbs.titled(box, `Bosses (${d.bosses.length})`);
      for (const b of d.bosses) mobCell(bs, b.name, b.look, ` ${b.level}`);
      const ps = thumbs.titled(box, `Packs (${d.packs.length})`);
      for (const p of d.packs) mobCell(ps, p.name, p.look, ` ${p.level}`);
    }
  }

  // ---- the walker
  /** The hero in their slot, as a layer: on foot or on a mount, the legs following the road walked (or idle). */
  function walkerLayer(now: number, moving: boolean): Layer | null {
    if (walker === 'none') return null;
    const { race, cls, gender } = ws.state;
    const key = heroSheetKey(race, cls, gender);
    if (!heroKeys.has(key)) {
      msg = `No hero sheet for ${key}.`;
      return null;
    }
    const x = HOME[0];
    const feet = FEET[0];
    if (walker === 'foot') {
      const sp = moving
        ? heroSheetSprite(key, 'walk', frameByDistance(road, heroClip(key, 'walk').px, 0, POSE_FRAMES.walk))
        : heroSheetSprite(key, 'idle', frameByTime(now, heroClip(key, 'idle').ms, 0, POSE_FRAMES.idle));
      return { feet, draw: () => { shadow(g, x, feet); g.drawImage(sp.c, Math.round(x - sp.ax), Math.round(feet - sp.ay)); } };
    }
    const raceDef = content.races.find((r) => r.id === race);
    const display = raceDef?.mountDisplays[walker === 'mount' ? 0 : 1];
    if (display === undefined || !riderKeys.has(riderSheetKey(key, display))) {
      msg = `No rider sheet for ${key} on display ${display}.`;
      return null;
    }
    const pose = moving ? 'move' : 'idle';
    const fr = moving ? frameByDistance(road, riderClip(key, display, 'move').px) : frameByTime(now, riderClip(key, display, 'idle').ms);
    const sp = riderSheetSprite(key, display, pose, fr);
    if (!sp) return null;
    return { feet, draw: () => { shadow(g, x, feet, Math.min(40, Math.max(16, Math.round(sp.c.width * 0.7)))); g.drawImage(sp.c, Math.round(x - sp.ax), Math.round(feet - sp.ay)); } };
  }

  const roadK = (): number => (walker === 'mount' ? CONFIG.mount.speed[0] : walker === 'epic' ? CONFIG.mount.speed[1] : 1);

  function drawRoad(now: number, dt: number): void {
    road += ROAD_SPEED * dt * speed * roadK();
    const id = place.def.id;
    const mix = stepSceneZone(cross, crossTo ?? id, { map: 0, at: [crossAt, 0] }, id, road, now);
    drawMixed(g, mix, (c, zone) => drawScene(c, zone, now, road));
    msg = mix.zone !== id ? `Drawing ${content.zones.find((z) => z.id === mix.zone)?.name ?? mix.zone}${mix.from ? ' (crossing)' : ''}.` : msg;
    const layers: Array<{ feet: number; draw: () => void }> = mixedNear(mix, road).map((n) => ({ feet: n.feet, draw: () => n.draw(g) }));
    const w = walkerLayer(now, speed > 0);
    if (w) layers.push(w);
    layers.sort((p, q) => p.feet - q.feet).forEach((l) => l.draw());
  }

  function drawTown(now: number, dt: number): void {
    const id = place.def.id;
    const gm = townGame(id, side);
    if (typeof gm === 'string') {
      g.fillStyle = '#05060a';
      g.fillRect(0, 0, W, H);
      msg = gm;
      return;
    }
    const max = townMax();
    if (auto && max > 0) {
      ox += dir * PAN_PX_S * dt / 1000;
      if (ox >= max) { ox = max; dir = -1; }
      if (ox <= 0) { ox = 0; dir = 1; }
      slider.value = String(Math.round(ox));
    }
    ox = Math.min(Math.max(ox, 0), max);
    const px = Math.round(ox);
    drawStreet(g, gm, id, now, px);
    const layers: Layer[] = [];
    townPeople(g, gm, id, now, px, layers, [], { named: false, picked: null });
    townBeasts(g, gm, now, px, layers);
    layers.sort((p, q) => p.feet - q.feet).forEach((l) => l.draw());
  }

  function drawRoom(now: number, dt: number): void {
    const def = place.def as Instance;
    const id = def.id;
    const outside = def.zone ?? id;
    const pulls = pullsOf(def);
    const pulling = mode === 'pulls' && pulls.length > 0;
    if (pulling) road = stretchOf(def, pulls[pull]);
    else road += ROAD_SPEED * dt * speed * roadK();
    drawScene(g, id, now, road, outside);
    // The ambient effects sit at fixed screen positions, so they do not scroll with the floor (the game's arena is the same).
    const ambient = arenaAmbient(floraOf(id).name, pulling ? String(road) : SCROLL_STRETCH, now);
    ambient.draw(g, 'back');
    const layers: Array<{ feet: number; draw: () => void }> = nearDrawables(id, road, outside).map((n) => ({ feet: n.feet, draw: () => n.draw(g) }));
    const w = walkerLayer(now, !pulling && speed > 0);
    if (w) layers.push(w);
    if (pulling) {
      const f = pulls[pull];
      const sp = monsterSheetSprite(f.look, 'idle', foeIdleFrame({ display: f.display, look: f.look }, now));
      if (sp) {
        layers.push({
          feet: FOE_FEET,
          draw: () => {
            shadow(g, FOE_X, FOE_FEET, Math.min(40, Math.max(16, Math.round(sp.c.width * 0.7))));
            g.drawImage(sp.c, Math.round(FOE_X - sp.ax), Math.round(FOE_FEET - sp.ay));
          },
        });
      }
    }
    layers.sort((p, q) => p.feet - q.feet).forEach((l) => l.draw());
    ambient.draw(g, 'front');
  }

  /** The layout's floor `mapSeed` (1-based): the client's picture with the route over it, packs and bosses marked. */
  function drawMap(): void {
    const L = (place.def as Instance).layout;
    const f = Math.min(mapSeed, L.floors.length) - 1;
    const pic = dungeonMapImage(L.floors[f].map);
    g.fillStyle = '#0b0d14';
    g.fillRect(0, 0, W, H);
    if (!pic) return;
    // The picture's 3:2 fitted in the canvas, the route in its layout units over it.
    const s = Math.min(W / FLOOR_W, H / FLOOR_H);
    const ox = (W - FLOOR_W * s) / 2;
    const oy = (H - FLOOR_H * s) / 2;
    g.drawImage(pic, ox, oy, FLOOR_W * s, FLOOR_H * s);
    const k = (FLOOR_W * s) / 300;
    g.save();
    g.translate(ox, oy);
    g.strokeStyle = 'rgba(255,224,102,.85)';
    g.lineWidth = 1;
    g.beginPath();
    L.route.forEach((n, i) => {
      if (n.f !== f) return;
      const prev = L.route[i - 1];
      if (prev && prev.f === f) g.lineTo(n.x * k, n.y * k);
      else g.moveTo(n.x * k, n.y * k);
    });
    g.stroke();
    for (const n of L.route) {
      if (n.f !== f || !n.t) continue;
      g.fillStyle = n.t === 'boss' ? '#ff4a3a' : n.t === 'pack' ? '#e0a040' : n.t === 'chest' ? '#f5d36b' : '#7fe07f';
      const r = n.t === 'boss' ? 3 : 2;
      g.fillRect(n.x * k - r, n.y * k - r, r * 2, r * 2);
    }
    g.fillStyle = '#7fe07f';
    if (L.graveyard.f === f) g.fillRect(L.graveyard.x * k - 2, L.graveyard.y * k - 2, 4, 4);
    g.restore();
  }

  function resize(): void {
    const k = Math.min(ws.state.zoom, 3);
    canvas.style.width = `${W * k}px`;
    canvas.style.height = `${H * k}px`;
  }
  resize();

  return {
    show(path, query) {
      const wanted = byId.get(path[0] ?? '') ?? places[0];
      const changed = wanted !== place || !shown;
      shown = true;
      place = wanted;
      const views = viewsOf(place);
      const v = path[1] as View | undefined;
      view = v && views.includes(v) ? v : views[0];
      const s = query.get('side');
      side = s === 'horde' || s === 'alliance' ? s : place.kind === 'zone' && place.def.side ? place.def.side : changed ? 'alliance' : side;
      mode = query.get('mode') === 'pulls' ? 'pulls' : 'scroll';
      pull = Math.max(0, (Number(query.get('pull')) || 1) - 1);
      if (changed) {
        road = 0;
        ox = 0;
        dir = 1;
        auto = true;
        mapSeed = 1;
        cross = newSceneZone();
        crossTo = null;
        buildFacts();
      }
      last = -1;
      sync();
      resize();
    },
    hide() {
      last = -1;
    },
    frame(now) {
      const dt = last < 0 ? 0 : Math.min(MAX_DT, now - last);
      last = now;
      g.clearRect(0, 0, W, H);
      msg = '';
      if (view === 'road') drawRoad(now, dt);
      else if (view === 'town') drawTown(now, dt);
      else if (view === 'room') drawRoom(now, dt);
      else drawMap();
      if (status.textContent !== msg) status.textContent = msg;
      thumbs.paint(now);
    },
    changed(what) {
      if (what === 'zoom') resize();
      else if (what === 'hero' || what === 'sheet') {
        thumbs.invalidate();
        if (what === 'hero') games.clear();
      }
    },
  };
}

/** The Zones tab. */
export const zonesTab: Tab = (() => {
  let impl: ReturnType<typeof mount> | null = null;
  return {
    id: 'zones',
    title: 'Zones',
    mount(root, ws) {
      impl = mount(root, ws);
    },
    show(path, query) {
      impl?.show(path, query);
    },
    hide() {
      impl?.hide();
    },
    frame(now) {
      impl?.frame(now);
    },
    changed(what) {
      impl?.changed(what);
    },
  };
})();
