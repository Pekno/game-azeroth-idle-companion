import '../styles/workshop-scenes.css';
import { glueInfo, glueSceneOf, registeredGlueSheets, type GlueMark } from '../assets/sheets.ts';
import { classColor } from '../content/index.ts';
import type { Content } from '../content/types.ts';
import { heroSpec, starterEquipment, type ActorSpec } from '../render/actor.ts';
import { GlueScene } from '../render/glue-scene.ts';
import { GlueShowcase } from '../render/glue-showcase.ts';
import { H, W } from '../render/stage.ts';
import { canPlay, raceClasses } from '../sim/hero.ts';
import { heroLabel, raceLabel } from './labels.ts';
import { hashOf, type Tab, type Ws } from './shell.ts';

/*
 * The Scenes tab: the glue scenes (the login's Dark Portal and the character select's race scenes) on the game's own
 * GlueScene, with a hero standing on the scene's foot point in a race scene. Hash: `#scenes/<scene>` (no scene: mainmenu).
 */

const LOGIN = 'mainmenu';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The races that use each race scene, in the content's order. */
function racesByScene(content: Content): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of content.races) {
    let scene: string;
    try {
      scene = glueSceneOf(r.id);
    } catch {
      continue;
    }
    out.set(scene, [...(out.get(scene) ?? []), r.id]);
  }
  return out;
}

const fmtMark = (m: GlueMark): string => {
  if (typeof m[0] === 'number') return (m as readonly number[]).join(', ');
  return (m as ReadonlyArray<readonly [number, number]>).map((p) => `(${p.join(', ')})`).join(' ');
};

export const scenesTab: Tab = (() => {
  let ws: Ws;
  let content: Content;
  let root: HTMLElement;
  let glue: GlueScene;
  let races = new Map<string, string[]>();
  let scenes: string[] = [];
  let name = LOGIN;
  let heroOn = true;
  let shown = false;

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;

  const labelOf = (scene: string): string => {
    if (scene === LOGIN) return 'Login · Dark Portal';
    const rs = races.get(scene) ?? [];
    return rs.length ? rs.map(raceLabel).join(' / ') : scene;
  };

  /** The hero shown in a race scene: the picked one when its race uses the scene, else the first class of the first race that does. */
  function heroOf(scene: string): { spec: ActorSpec; race: string; cls: string } | null {
    const rs = races.get(scene);
    if (!rs?.length) return null;
    const { race: pr, cls: pc, gender } = ws.state;
    let race = pr;
    let cls = pc;
    if (!rs.includes(pr) || !canPlay(content, pr, pc)) {
      race = rs[0];
      cls = raceClasses(content, content.races.find((r) => r.id === race)!)[0];
    }
    return { spec: heroSpec(content, { cls, race, gender, equipment: starterEquipment(content, cls, race) }), race, cls };
  }

  /** Puts the hero (or nobody) in the scene and refreshes the facts. */
  function apply(): void {
    const h = heroOn ? heroOf(name) : null;
    glue.setHero(h?.spec ?? null);
    const info = glueInfo(name);
    const hasHero = races.has(name);
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-act]')) b.disabled = !hasHero || (b.dataset.act !== 'hero' && !h);
    q('.sc-hero').classList.toggle('on', heroOn && hasHero);
    const marks = Object.entries(info.marks);
    const heroLine = hasHero ? (h ? `${heroLabel(h.race, h.cls)} (${esc(ws.state.gender === 'm' ? 'male' : 'female')})` : 'hidden') : 'none (the login has no hero)';
    q('.sc-facts').innerHTML = `<h3>${esc(labelOf(name))}</h3>
      <dl>
        <dt>Scene</dt><dd><code>${esc(name)}</code></dd>
        <dt>Size</dt><dd>${info.w} × ${info.h}</dd>
        <dt>Hero foot point</dt><dd>${info.hero ? info.hero.join(', ') : 'none'}</dd>
        <dt>Hero</dt><dd>${heroLine}</dd>
        <dt>Used by</dt><dd>${hasHero ? esc((races.get(name) ?? []).map(raceLabel).join(', ')) : 'the login screen'}</dd>
      </dl>
      <h3>Marks (${marks.length})</h3>
      <table>${marks.map(([k, m]) => `<tr><td>${esc(k)}</td><td>${esc(fmtMark(m))}</td></tr>`).join('')}</table>`;
  }

  function showScene(scene: string): void {
    name = scene;
    for (const a of root.querySelectorAll<HTMLElement>('.sc-pick a')) a.classList.toggle('on', a.dataset.scene === scene);
    glue.show(scene);
    apply();
  }

  return {
    id: 'scenes',
    title: 'Scenes',
    mount(r, w) {
      ws = w;
      content = w.content;
      root = r;
      races = racesByScene(content);
      scenes = registeredGlueSheets();
      root.innerHTML = `
        <nav class="sc-pick">${scenes.map((s) => `<a href="#${hashOf('scenes', [s])}" data-scene="${esc(s)}">${esc(labelOf(s))}</a>`).join('')}</nav>
        <div class="sc-body">
          <div>
            <canvas class="sc-cv" width="${W}" height="${H}"></canvas>
            <div class="sc-btns">
              <button data-act="left">Turn left</button><button data-act="right">Turn right</button>
              <button data-act="pulse">Pulse</button><button data-act="hero" class="sc-hero">Hero</button>
            </div>
          </div>
          <div class="sc-facts"></div>
        </div>`;
      glue = new GlueScene(q<HTMLCanvasElement>('.sc-cv'));
      glue.setShowcase(new GlueShowcase());
      const act: Record<string, () => void> = {
        left: () => glue.turn(-1),
        right: () => glue.turn(1),
        pulse: () => {
          const h = heroOf(name);
          if (h) glue.pulse(classColor(content, h.cls), h.cls);
        },
        hero: () => {
          heroOn = !heroOn;
          apply();
        },
      };
      for (const b of root.querySelectorAll<HTMLButtonElement>('[data-act]')) b.onclick = () => act[b.dataset.act!]();
    },
    show(path) {
      const want = path[0] && scenes.includes(path[0]) ? path[0] : LOGIN;
      showScene(want);
      glue.start();
      shown = true;
      if (path[0] !== want) ws.replace(hashOf('scenes', [want]));
    },
    hide() {
      glue.stop();
      shown = false;
    },
    changed(what) {
      if (what === 'hero' && shown) apply();
    },
  };
})();

