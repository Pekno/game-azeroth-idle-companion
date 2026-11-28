import { heroSheet, heroSheetKey, registeredHeroSheets, registeredRiderSheets, registeredSteedSheets, riderSheetKey } from '../assets/sheets.ts';
import { classColor } from '../content/index.ts';
import type { Content, RaceDef } from '../content/types.ts';
import { POSE_FRAMES, POSES, type Pose } from '../render/body.ts';
import { frameByTime } from '../render/clock.ts';
import { heroClip, heroSheetSprite, MONSTER_POSES, monsterClip, monsterSheetSprite, riderClip, riderSheetSprite, steedClip, STEED_POSES, steedSheetSprite, type MonsterPose, type SteedPose } from '../render/sheet.ts';
import { canPlay, playableClasses, raceClasses } from '../sim/hero.ts';
import type { Gender } from '../sim/types.ts';
import { bakeTools } from './bake.ts';
import { boxOf, createCells, type CellHost } from './cells.ts';
import { classLabel, heroLabel, raceLabel } from './labels.ts';
import { hashOf, type Panel, type Tab, type Ws } from './shell.ts';
import { createSpellFxPanel } from './spellfx.ts';

/*
 * The Characters tab: the grid of the 40 real race × class pairs (a baked sheet each), and under it the picked hero in
 * four pills: poses, mounts, companions (by class) and spell effects. Heroes are drawn from their baked sheet only.
 */

interface Hero {
  race: string;
  cls: string;
  gender: Gender;
  key: string;
  raceDef: RaceDef;
}

/** A creature that follows a class: a druid form, a hunter's pet, a warlock's demon, a shaman's totem. */
interface Companion {
  title: string;
  display: number;
}

interface Ctx {
  ws: Ws;
  hero: () => Hero;
}

/** The padding around a sheet's cell, in sprite pixels. */
const PAD = 8;
/** How high a flyer floats above its shadow, in sprite pixels. */
const AIR = 24;

const anim = (now: number, key: string, pose: Pose, seed = 0): number => frameByTime(now, heroClip(key, pose).ms, seed, POSE_FRAMES[pose]);
const cellOfSheet = (key: string): number => heroSheet(key).naturalWidth / 4;

/**
 * The one box every hero is shown in, in sprite pixels: wide enough for the farthest reach either side of the feet and
 * high enough for the tallest frame, over every hero, pose and frame (a sheet's own cell is much larger than what it holds).
 */
let heroBoxMemo: { w: number; h: number } | null = null;
function heroBox(): { w: number; h: number } {
  if (heroBoxMemo) return heroBoxMemo;
  let half = 0;
  let up = 0;
  for (const key of registeredHeroSheets()) {
    for (const pose of POSES) {
      for (let f = 0; f < POSE_FRAMES[pose]; f++) {
        const sp = heroSheetSprite(key, pose, f);
        half = Math.max(half, sp.ax, sp.c.width - sp.ax);
        up = Math.max(up, sp.ay);
      }
    }
  }
  // cells.ts stands the feet 6 px above the box's bottom.
  return (heroBoxMemo = { w: half * 2 + PAD, h: up + 6 + PAD / 2 });
}

/** The creatures a class summons (the effects of kind `summon` and this `what` in its spell lines), by display. */
function summoned(content: Content, cls: string, what: 'pet' | 'totem'): Companion[] {
  const out = new Map<number, Companion>();
  for (const l of content.classSpells[cls]?.lines ?? []) {
    for (const r of l.ranks) {
      for (const e of content.spells[r.id]?.effects ?? []) {
        if (e.kind !== 'summon' || e.what !== what) continue;
        const c = content.creatures[e.creature];
        if (c && !out.has(c.display)) out.set(c.display, { title: `${what === 'pet' ? 'Demon' : 'Totem'} · ${c.name}`, display: c.display });
      }
    }
  }
  return [...out.values()].sort((a, b) => a.display - b.display);
}

/** The picked hero's companions: nothing for a class that has none. */
function companionsOf(content: Content, h: Hero): Companion[] {
  if (h.cls === 'Druide' && h.raceDef.forms) {
    const f = h.raceDef.forms;
    return [{ title: 'Bear form', display: f.bear }, { title: 'Cat form', display: f.cat }, ...(f.moonkin ? [{ title: 'Moonkin form', display: f.moonkin }] : []), ...(f.travel ? [{ title: 'Travel form', display: f.travel }] : [])];
  }
  if (h.cls === 'Chasseur' && h.raceDef.pet) return [{ title: `Pet · ${h.raceDef.pet.name}`, display: h.raceDef.pet.display }];
  if (h.cls === 'Démoniste') return summoned(content, h.cls, 'pet');
  if (h.cls === 'Chaman') return summoned(content, h.cls, 'totem');
  return [];
}

/* ---------- the pills' panels ---------- */

/** A panel that rebuilds its cells when the hero or a sheet changes: `fill` draws the picked hero into `root`. */
function rebuildingPanel(fill: (root: HTMLElement, host: CellHost) => void): Panel {
  let root: HTMLElement;
  let host: CellHost;
  let built = false;
  const rebuild = (): void => {
    host.clear();
    root.replaceChildren();
    fill(root, host);
    built = true;
  };
  return {
    mount(r, ws) {
      root = r;
      host = createCells(ws);
    },
    show() {
      if (!built) rebuild();
    },
    frame(now) {
      host.paint(now);
    },
    changed(what) {
      if (what === 'hero' || what === 'sheet') {
        host.invalidate();
        rebuild();
      }
    },
  };
}

/** Every pose × frame, the four left-facing animated rows, the tints. */
function posesPanel(ctx: Ctx): Panel {
  return rebuildingPanel((root, host) => {
    const h = ctx.hero();
    const box = heroBox();
    const strip = host.strip(root);
    const add = (label: string, draw: (now: number) => ReturnType<typeof heroSheetSprite>, still = false) => host.cell(strip, { label, w: box.w, h: box.h, draw, still });
    for (const pose of POSES) {
      for (let f = 0; f < POSE_FRAMES[pose]; f++) add(`${pose}${POSE_FRAMES[pose] > 1 ? ` ${f + 1}` : ''}`, () => heroSheetSprite(h.key, pose, f), true);
    }
    for (const pose of ['idle', 'walk', 'strike', 'cast'] as const) add(`${pose}, facing left`, (now) => heroSheetSprite(h.key, pose, anim(now, h.key, pose), { left: true }));
    add('hit (white)', () => heroSheetSprite(h.key, 'hit', 0, { tint: 'white' }), true);
    add('away (grey)', () => heroSheetSprite(h.key, 'idle', 0, { tint: 'grey' }), true);
    add('ghost', (now) => heroSheetSprite(h.key, 'ghost', anim(now, h.key, 'ghost'), { tint: 'ghost' }));
    add('hovered', () => heroSheetSprite(h.key, 'idle', 0, { lit: true }), true);
  });
}

/** One steed alone or ridden: 2 rows × 4 frames, then the two rows played at their own pace. */
const STEED_ROWS = STEED_POSES;

/** The race's mount and epic mount, and the two flyers of the hero's side, each alone and ridden. */
function mountsPanel(ctx: Ctx): Panel {
  return rebuildingPanel((root, host) => {
    const h = ctx.hero();
    const { content } = ctx.ws;
    const steeds = new Set(registeredSteedSheets());
    const riders = new Set(registeredRiderSheets().filter((k) => k.startsWith(`${h.key}.`)));
    const items: Array<{ title: string; display: number; flyer: boolean }> = [
      { title: 'Mount', display: h.raceDef.mountDisplays[0], flyer: false },
      { title: 'Epic mount', display: h.raceDef.mountDisplays[1], flyer: false },
    ];
    const flyerIds = new Set(content.zones.map((z) => z.flyers[h.raceDef.faction as 'alliance' | 'horde']).filter(Boolean));
    for (const f of content.flyers) if (flyerIds.has(f.id)) items.push({ title: `Flyer · ${f.name}`, display: f.display, flyer: true });

    for (const it of items) {
      const d = it.display;
      const title = `${it.title} · display ${d}`;
      if (!steeds.has(d)) {
        const p = document.createElement('p');
        p.className = 'lead';
        p.textContent = `${title}: no steed sheet.`;
        root.appendChild(p);
        continue;
      }
      const riderKey = riderSheetKey(h.key, d);
      const hasRider = riders.has(riderKey);
      /** One box for the steed alone and the hero on it, so both rows line up. */
      const box = (): number => {
        const mount = boxOf(steedSheetSprite(d, 'idle', 0), 24, 112);
        const on = hasRider ? riderSheetSprite(h.key, d, 'idle', 0) : null;
        return Math.max(mount, on ? boxOf(on, 24, 112) : 0);
      };
      const height = (): number => box() + (it.flyer ? AIR : 0);
      const row = (parent: HTMLElement, draw: (pose: SteedPose, f: number) => ReturnType<typeof steedSheetSprite> | null, clip: (pose: SteedPose) => number) => {
        for (const pose of STEED_ROWS) {
          for (const f of [0, 1, 2, 3]) host.cell(parent, { label: `${pose} ${f + 1}`, w: box, h: box, draw: () => draw(pose, f), still: true });
        }
        for (const pose of STEED_ROWS) host.cell(parent, { label: `${pose}, animated`, w: box, h: height, draw: (now) => draw(pose, frameByTime(now, clip(pose))), air: it.flyer ? AIR : 0 });
      };
      row(host.titled(root, `${title} · alone`, bakeTools(`steed.${d}`)), (pose, f) => steedSheetSprite(d, pose, f), (pose) => steedClip(d, pose).ms);
      if (hasRider) {
        row(host.titled(root, `${title} · ${heroLabel(h.race, h.cls)} riding`, bakeTools(`rider.${riderKey}`)), (pose, f) => riderSheetSprite(h.key, d, pose, f), (pose) => riderClip(h.key, d, pose).ms);
      } else {
        const p = document.createElement('p');
        p.className = 'lead';
        p.textContent = `No rider sheet for ${heroLabel(h.race, h.cls)} on display ${d}.`;
        root.appendChild(p);
      }
    }
  });
}

/** The class's companions, each as a creature strip: the five rows × four frames, the rows animated. */
function companionsPanel(ctx: Ctx): Panel {
  return rebuildingPanel((root, host) => {
    const h = ctx.hero();
    for (const c of companionsOf(ctx.ws.content, h)) {
      const d = c.display;
      /** One box for the whole creature, from its idle frame once the sheet is in. */
      const box = (): number => boxOf(monsterSheetSprite(d, 'idle', 0, 'none', true), 16, 72);
      const strip = host.titled(root, `${c.title} · display ${d}`, bakeTools(`monster.${d}`));
      const at = (pose: MonsterPose, f: number, right: boolean) => () => monsterSheetSprite(d, pose, f, 'none', right);
      for (const pose of MONSTER_POSES) for (let f = 0; f < 4; f++) host.cell(strip, { label: `${pose} ${f + 1}`, w: box, draw: at(pose, f, true), still: true });
      for (const pose of ['idle', 'walk'] as const) for (let f = 0; f < 4; f++) host.cell(strip, { label: `${pose} ${f + 1}, toward the party`, w: box, draw: at(pose, f, false), still: true });
      for (const pose of ['walk', 'idle', 'attack'] as const) host.cell(strip, { label: `${pose}, animated`, w: box, draw: (now) => monsterSheetSprite(d, pose, frameByTime(now, monsterClip(d, pose).ms), 'none', false) });
      host.cell(strip, { label: 'hit (white)', w: box, draw: () => monsterSheetSprite(d, 'hit', 0, 'white', false), still: true });
    }
  });
}

/* ---------- the tab ---------- */

export function createCharactersTab(): Tab {
  let ws: Ws;
  let content: Content;
  let root: HTMLElement;
  let gridHost: CellHost;
  let pose: Pose | 'cycle' = 'cycle';
  let panelId = 'poses';
  /** What the hero view shows now; another pick rebuilds it. */
  let viewSig = '';
  let applying = false;
  let heroKeys = new Set<string>();

  interface Sub {
    id: string;
    title: string;
    panel: Panel;
    root: HTMLElement;
    mounted: boolean;
    dirty: boolean;
  }
  const subs: Sub[] = [];
  let active: Sub | null = null;

  const hero = (): Hero => {
    const { race, cls, gender } = ws.state;
    return { race, cls, gender, key: heroSheetKey(race, cls, gender), raceDef: content.races.find((r) => r.id === race)! };
  };
  const hashFor = (id = panelId, rest: string[] = []): string => hashOf('characters', [hero().key, id, ...rest]);

  /** The hero a hash key names, when it is a real pair with a baked sheet. */
  function parseHero(part: string | undefined): { race: string; cls: string; gender: Gender } | null {
    const bits = part?.split('.') ?? [];
    if (bits.length !== 3) return null;
    const [race, cls, g] = bits;
    if ((g !== 'm' && g !== 'f') || !canPlay(content, race, cls) || !heroKeys.has(heroSheetKey(race, cls, g))) return null;
    return { race, cls, gender: g };
  }

  function mark(): void {
    const { race, cls } = ws.state;
    for (const b of root.querySelectorAll<HTMLElement>('#grid .cell')) b.classList.toggle('sel', b.dataset.pair === `${race}.${cls}`);
  }

  /** The tab shows one of two views: the grid of every hero (`#characters`), or the picked hero (`#characters/<key>/…`). */
  let view: 'grid' | 'hero' = 'grid';
  function setView(v: 'grid' | 'hero'): void {
    view = v;
    root.querySelector<HTMLElement>('#grid')!.hidden = v !== 'grid';
    root.querySelector<HTMLElement>('.pose-pick')!.hidden = v !== 'grid';
    root.querySelector<HTMLElement>('.hero')!.hidden = v !== 'hero';
  }

  /** The classes a race has, in the classes' own order. */
  const classesOf = (race: RaceDef): string[] => playableClasses(content).filter((c) => raceClasses(content, race).includes(c));

  function renderHero(): void {
    const h = hero();
    const cell = cellOfSheet(h.key);
    root.querySelector('.htitle')!.textContent = `${heroLabel(h.race, h.cls)} · ${h.key} · sheet ${cell}×${cell}`;
    // The hero view's own pickers: another race or class without going back to the grid.
    root.querySelector<HTMLSelectElement>('.hrace')!.value = h.race;
    const clsSel = root.querySelector<HTMLSelectElement>('.hcls')!;
    clsSel.innerHTML = classesOf(h.raceDef).map((c) => `<option value="${c}">${classLabel(c)}</option>`).join('');
    clsSel.value = h.cls;
    const tools = root.querySelector<HTMLElement>('.htools')!;
    const t = bakeTools(h.key);
    tools.replaceChildren(...(t ? [t] : []));
    const companions = companionsOf(content, h).length > 0;
    const pills = root.querySelector('.pills')!;
    pills.replaceChildren(
      ...subs
        .filter((s) => s.id !== 'companions' || companions)
        .map((s) => {
          const a = document.createElement('a');
          a.textContent = s.title;
          a.dataset.pill = s.id;
          a.href = `#${hashFor(s.id)}`;
          return a;
        }),
    );
    for (const s of subs) s.dirty = true;
    for (const a of pills.querySelectorAll<HTMLElement>('a')) a.classList.toggle('on', a.dataset.pill === panelId);
  }

  function activate(id: string, rest: string[], query: URLSearchParams): void {
    const h = hero();
    const wantId = id === 'companions' && companionsOf(content, h).length === 0 ? 'poses' : id;
    const next = subs.find((s) => s.id === wantId) ?? subs[0];
    panelId = next.id;
    if (active && active !== next) {
      active.panel.hide?.();
      active.root.hidden = true;
    }
    active = next;
    next.root.hidden = false;
    for (const a of root.querySelectorAll<HTMLElement>('.pills a')) a.classList.toggle('on', a.dataset.pill === next.id);
    if (!next.mounted) {
      next.mounted = true;
      next.dirty = false;
      next.panel.mount(next.root, ws);
    } else if (next.dirty) {
      next.dirty = false;
      next.panel.changed?.('hero');
    }
    next.panel.show(rest, query);
  }

  return {
    id: 'characters',
    title: 'Characters',
    mount(r, w) {
      ws = w;
      content = w.content;
      root = r;
      heroKeys = new Set(registeredHeroSheets());
      root.innerHTML = `
        <div class="controls">
          <label>Gender <select class="gender"><option value="m">Male</option><option value="f">Female</option></select></label>
          <label class="pose-pick">Pose <select class="pose"><option value="cycle">Cycle through all</option>${POSES.map((p) => `<option value="${p}">${p}</option>`).join('')}</select></label>
        </div>
        <div id="grid"></div>
        <section class="hero" hidden>
          <div class="hhead">
            <a class="back" href="#characters">&larr; All heroes</a>
            <label>Race <select class="hrace">${content.races.map((x) => `<option value="${x.id}">${raceLabel(x.id)}</option>`).join('')}</select></label>
            <label>Class <select class="hcls"></select></label>
          </div>
          <h2 class="htitle"></h2>
          <div class="htools"></div>
          <nav class="pills"></nav>
          <div class="subs"></div>
        </section>`;
      const genderSel = root.querySelector<HTMLSelectElement>('.gender')!;
      genderSel.value = ws.state.gender;
      genderSel.onchange = () => ws.set({ gender: genderSel.value as Gender });
      const poseSel = root.querySelector<HTMLSelectElement>('.pose')!;
      poseSel.onchange = () => {
        pose = poseSel.value as Pose | 'cycle';
      };
      // The hero view's pickers: `ws.set` tells this tab (`changed('hero')`), which renders the new hero and its address.
      const raceSel = root.querySelector<HTMLSelectElement>('.hrace')!;
      raceSel.onchange = () => {
        const race = content.races.find((x) => x.id === raceSel.value)!;
        const has = classesOf(race);
        ws.set({ race: race.id, cls: has.includes(ws.state.cls) ? ws.state.cls : has[0] });
      };
      const clsSel = root.querySelector<HTMLSelectElement>('.hcls')!;
      clsSel.onchange = () => ws.set({ cls: clsSel.value });

      // The grid: Alliance, then Horde; a row per race, the classes it has; every cell the same box (heroBox).
      gridHost = createCells(ws);
      const box = heroBox();
      const classes = playableClasses(content);
      const poseAt = (now: number, key: string, seed: number): [Pose, number] => {
        const p = pose === 'cycle' ? POSES[((now / 1400) | 0) % POSES.length] : pose;
        return [p, anim(now, key, p, seed)];
      };
      const grid = root.querySelector<HTMLElement>('#grid')!;
      let seed = 0;
      for (const f of content.factions) {
        const races = content.races.filter((x) => x.faction === f.id);
        if (!races.length) continue;
        const block = document.createElement('section');
        block.className = 'faction';
        block.innerHTML = `<h2>${f.name}</h2>`;
        for (const race of races) {
          const row = document.createElement('div');
          row.className = 'race-row';
          const lab = document.createElement('div');
          lab.className = 'race-label';
          lab.textContent = raceLabel(race.id);
          row.appendChild(lab);
          const cellsBox = document.createElement('div');
          cellsBox.className = 'race-cells';
          row.appendChild(cellsBox);
          for (const cls of classes.filter((c) => raceClasses(content, race).includes(c))) {
            const s = seed++;
            gridHost.cell(cellsBox, {
              w: box.w,
              h: box.h,
              label: classLabel(cls),
              labelColor: classColor(content, cls),
              selected: ws.state.race === race.id && ws.state.cls === cls,
              data: { pair: `${race.id}.${cls}` },
              title: heroLabel(race.id, cls),
              onClick: () => {
                ws.set({ race: race.id, cls });
                ws.go(hashFor());
              },
              draw: (now) => {
                const key = heroSheetKey(race.id, cls, ws.state.gender);
                if (!heroKeys.has(key)) return null;
                const [p, fr] = poseAt(now, key, s);
                return heroSheetSprite(key, p, fr);
              },
            });
          }
          block.appendChild(row);
        }
        grid.appendChild(block);
      }

      // The hero view's four pills, each in its own container, built when first shown.
      const holder = root.querySelector('.subs')!;
      const ctx: Ctx = { ws, hero };
      const add = (id: string, title: string, panel: Panel) => {
        const el = document.createElement('div');
        el.hidden = true;
        el.className = `sub sub-${id}`;
        holder.appendChild(el);
        subs.push({ id, title, panel, root: el, mounted: false, dirty: false });
      };
      add('poses', 'Poses', posesPanel(ctx));
      add('mounts', 'Mounts', mountsPanel(ctx));
      add('companions', 'Companions', companionsPanel(ctx));
      add('fx', 'Spell effects', createSpellFxPanel());
    },
    show(path, query) {
      const named = parseHero(path[0]);
      const genderSel = root.querySelector<HTMLSelectElement>('.gender')!;
      if (!named) {
        // No (or an unknown) hero in the hash: the grid of them all. The pick we keep must be a real pair.
        const { race, cls } = ws.state;
        if (!canPlay(content, race, cls) || !heroKeys.has(hero().key)) {
          const first = content.races.find((x) => raceClasses(content, x).length)!;
          applying = true;
          ws.set({ race: first.id, cls: raceClasses(content, first)[0] });
          applying = false;
        }
        if (path.length) ws.replace('characters');
        genderSel.value = ws.state.gender;
        if (view === 'hero') active?.panel.hide?.();
        setView('grid');
        mark();
        return;
      }
      applying = true;
      ws.set(named);
      applying = false;
      genderSel.value = ws.state.gender;
      setView('hero');
      const sig = hero().key;
      if (sig !== viewSig) {
        viewSig = sig;
        mark();
        renderHero();
      }
      activate(path[1] ?? panelId, path.slice(2), query);
      // A hash without a pill gets the canonical one, so the address can be shared.
      if (path[1] === undefined) ws.replace(hashFor(panelId, path.slice(2)));
    },
    hide() {
      if (view === 'hero') active?.panel.hide?.();
    },
    frame(now) {
      if (view === 'grid') gridHost.paint(now);
      else active?.panel.frame?.(now);
    },
    changed(what) {
      if (applying) return;
      if (what === 'hero') {
        mark();
        // In the grid, the cells follow the pick by themselves; the hero view is rendered when it is opened.
        if (view === 'grid') return;
        viewSig = hero().key;
        renderHero();
        // The gender may have changed the key: keep the address true.
        if (active?.id === 'companions' && companionsOf(content, hero()).length === 0) {
          // The new hero has no companions: back to the poses.
          ws.go(hashFor('poses'));
          return;
        }
        ws.replace(hashFor());
        if (active) {
          active.dirty = false;
          active.panel.changed?.('hero');
        }
      } else if (what === 'sheet') {
        gridHost.invalidate();
        if (view === 'grid') {
          // The hero view is rendered afresh the next time it opens.
          viewSig = '';
          return;
        }
        renderHero();
        if (active) {
          active.dirty = false;
          active.panel.changed?.('sheet');
        }
      }
    },
  };
}
