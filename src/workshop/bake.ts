import { npcSheetKey, type NpcRole } from '../assets/npc-sheets.ts';
import { replaceSheet } from '../assets/sheets.ts';
import { playableClasses } from '../sim/hero.ts';
import type { Gender } from '../sim/types.ts';
import { classLabel, raceLabel, roleLabel } from './labels.ts';
import type { Tab, Ws } from './shell.ts';

/*
 * The Bake tab and the bake buttons (dev server only). It talks to the bake API of tools/bake-models/api.ts, which only
 * `npm run dev` serves, so the built workshop (no API) has no Bake tab. A hero's look is saved to heroes.json, exported
 * from wow.export and baked; a baked sheet can be baked again or exported again; a creature of the game is found by
 * name. The jobs run one at a time on the server and come back as events: a finished one reloads its sheet and tells
 * the visible tab (`Ws.sheetChanged`). The job status sits in the header (`#bake-job`) on every tab.
 */

export interface BakeJob { id: number; name: string; export: boolean; state: 'queued' | 'running' | 'done' | 'failed'; step?: 'start' | 'export' | 'bake'; error?: string }
interface BakeChoice { id: number; name: string; swatch: string }
interface BakeOption { id: number; name: string; choices: BakeChoice[] }
interface BakeHero { race_id: number; model_id: number; choices: Array<{ optionID: number; choiceID: number }>; equipment: Record<string, number> }

const bake = {
  on: false,
  jobs: new Map<number, BakeJob>(),
  heroes: {} as Record<string, BakeHero>,
  /** The game's people (npcs.json) by sheet key. */
  npcs: {} as Record<string, BakeHero>,
  options: {} as Record<number, BakeOption[]>,
  /** The client's item names by id (the starting outfits are mostly items the game's world doesn't have). */
  items: {} as Record<string, string>,
  loaded: false,
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** True when the dev bake API answered (see `probeBake`). */
export const bakeOn = (): boolean => bake.on;

/** Calls the bake API (`/api/bake/<path>`). */
export async function bakeApi<T>(path: string, method = 'GET', json?: unknown): Promise<T> {
  const res = await fetch(`/api/bake/${path}`, json === undefined ? { method } : { method, body: JSON.stringify(json), headers: { 'content-type': 'application/json' } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

/** Asks `GET /api/bake/status`: true under the dev server. Call it once at boot. */
export async function probeBake(): Promise<boolean> {
  try {
    const res = await fetch('/api/bake/status');
    const status = res.ok ? ((await res.json()) as { ok?: boolean }) : {};
    bake.on = !!status.ok;
  } catch {
    bake.on = false;
  }
  return bake.on;
}

/** The job status in the header, on every tab. */
export function bakeStatus(text: string, error = false): void {
  const el = document.getElementById('bake-job');
  if (!el) return;
  el.textContent = text;
  el.className = error ? 'err' : 'ok';
  el.hidden = !text;
}

/** The buttons of a baked sheet: bake it again, or export it again then bake. Nothing without the API. `out` is the bake tool's name (`monster.<id>`, `steed.<id>`, `rider.<hero key>.<id>`, `npc.<key>`, `object.<id>`, `node.<id>`, a hero's key). */
export function bakeTools(out: string): HTMLElement | undefined {
  if (!bake.on) return undefined;
  const box = document.createElement('div');
  box.className = 'tools';
  for (const [text, exp] of [['Re-bake', 0], ['Re-export', 1]] as const) {
    const b = document.createElement('button');
    b.textContent = text;
    b.title = exp ? 'Export again from wow.export, then bake' : 'Bake the existing export again';
    b.onclick = () => {
      b.disabled = true;
      bakeApi(`regenerate/${encodeURIComponent(out)}?export=${exp}`, 'POST', {})
        .catch((e) => bakeStatus(`${out}: ${(e as Error).message}`, true))
        .finally(() => (b.disabled = false));
    };
    box.appendChild(b);
  }
  return box;
}

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((ok, ko) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ko(new Error(`sheet ${url} did not load`));
    im.src = url;
  });

/** A sheet again from the disk (the `?t=` makes the browser fetch it), in place of the one shown. */
async function reloadSheet(out: string): Promise<void> {
  const parts = out.split('.');
  // The bake tool's out names: `monster.<id>`, `steed.<id>`, `object.<id>`, `node.<id>`, `rider.<hero key>.<id>`, `npc.<key>`, else a hero's key.
  const kind = (parts.length === 2 || parts[0] === 'monster') && (parts[0] === 'monster' || parts[0] === 'steed' || parts[0] === 'object' || parts[0] === 'node') ? (parts[0] as 'monster' | 'steed' | 'object' | 'node') : parts[0] === 'rider' ? 'rider' : parts[0] === 'npc' ? 'npc' : 'hero';
  const key = kind === 'rider' || kind === 'npc' ? parts.slice(1).join('.') : kind === 'hero' ? out : kind === 'monster' ? parts.slice(1).join('.') : parts[1];
  const dir = { monster: 'monsters', steed: 'steeds', object: 'objects', node: 'nodes', rider: 'riders', npc: 'npcs', hero: 'heroes' }[kind];
  const im = await loadImage(`/src/assets/sheets/${dir}/${encodeURIComponent(key)}.png?t=${Date.now()}`);
  replaceSheet(kind, key, im);
}

/** Follows the server's job events: shows the status in the header and reloads a finished job's sheet, then calls `onSheet`. */
export function startBakeEvents(onSheet: () => void): void {
  const onJob = (job: BakeJob, replay: boolean): void => {
    const before = bake.jobs.get(job.id);
    bake.jobs.set(job.id, job);
    const STEPS = { start: 'starting wow.export', export: 'exporting', bake: 'baking' };
    if (job.state === 'failed') bakeStatus(`${job.name}: ${job.error}`, true);
    else if (job.state === 'done') bakeStatus(`${job.name}: baked`);
    else bakeStatus(`${job.name}: ${job.state === 'queued' ? 'queued' : STEPS[job.step ?? 'bake']}…`);
    // A job already done when the page connects is the server's replay: its sheet is the one loaded.
    if (job.state === 'done' && (before || !replay)) {
      reloadSheet(job.name)
        .then(onSheet)
        .catch((e) => bakeStatus((e as Error).message, true));
    }
  };
  const events = new EventSource('/api/bake/events');
  let replay = true;
  events.onmessage = (e) => onJob(JSON.parse(e.data), replay);
  setTimeout(() => (replay = false), 1500);
}

/** The equipment slots wow.export dresses (EquipmentSlots.js), in the order of the paper doll. */
const GEAR_SLOTS: Array<[slot: string, name: string]> = [
  ['1', 'Head'], ['2', 'Neck'], ['3', 'Shoulders'], ['15', 'Back'], ['5', 'Chest'], ['4', 'Shirt'], ['19', 'Tabard'], ['9', 'Wrists'],
  ['10', 'Hands'], ['6', 'Belt'], ['7', 'Legs'], ['8', 'Feet'], ['16', 'Main hand'], ['17', 'Off hand'],
];

/** The Bake tab. */
export function createBakeTab(): Tab {
  let ws: Ws;
  let root: HTMLElement;
  let started = false;
  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;

  /** The look editor of a hero (`heroes`) or of a game person (`npcs`, by sheet key): its customization options, its item per slot. */
  function lookEditor(kind: 'heroes' | 'npcs', name: string): void {
    const hero = bake[kind][name];
    const save = q<HTMLButtonElement>('.bake-save');
    if (!hero) {
      q('.bake-options').replaceChildren(`${name}: not in ${kind}.json (npm run bake:characters${kind === 'npcs' ? ' -- --npcs' : ''}).`);
      q('.bake-gear').replaceChildren();
      save.onclick = null;
      return;
    }
    const options = bake.options[hero.model_id] ?? [];
    const picked = new Map(options.map((o) => [o.id, hero.choices.find((c) => c.optionID === o.id)?.choiceID ?? o.choices[0]?.id]));
    const items = new Map(GEAR_SLOTS.map(([slot]) => [slot, String(hero.equipment[slot] ?? '')]));

    // A choice's colour, when the client gives one (SwatchColor; "0,0" is none).
    const swatch = (c: BakeChoice) => {
      const [a, b] = c.swatch.split(',').map(Number);
      return a || b ? `#${((a || b) & 0xffffff).toString(16).padStart(6, '0')}` : undefined;
    };
    q('.bake-options').replaceChildren(
      ...options.map((o) => {
        const label = document.createElement('label');
        label.append(o.name);
        const sel = document.createElement('select');
        sel.innerHTML = o.choices.map((c) => `<option value="${c.id}"${c.id === picked.get(o.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
        sel.onchange = () => picked.set(o.id, Number(sel.value));
        label.appendChild(sel);
        const colors = o.choices.filter((c) => swatch(c));
        if (colors.length) {
          const row = document.createElement('div');
          for (const c of colors) {
            const sw = document.createElement('button');
            sw.className = 'sw';
            sw.style.background = swatch(c)!;
            sw.title = c.name;
            sw.onclick = () => {
              picked.set(o.id, c.id);
              sel.value = String(c.id);
            };
            row.appendChild(sw);
          }
          label.appendChild(row);
        }
        return label;
      }),
    );
    const nameOf = (id: string) => (id ? (bake.items[id] ?? '(no client item for this slot)') : '');
    q('.bake-gear').replaceChildren(
      ...GEAR_SLOTS.map(([slot, label]) => {
        const box = document.createElement('label');
        box.append(label);
        const input = document.createElement('input');
        input.inputMode = 'numeric';
        input.placeholder = 'id';
        input.value = items.get(slot)!;
        const shown = document.createElement('span');
        shown.className = 'name';
        shown.textContent = nameOf(input.value);
        input.oninput = () => {
          items.set(slot, input.value.trim());
          shown.textContent = nameOf(input.value.trim());
        };
        box.append(input, shown);
        return box;
      }),
    );
    // Saving writes the look to heroes.json / npcs.json and queues an export and a bake: this is the button the page never clicks by itself.
    save.onclick = async () => {
      const equipment: Record<string, number> = {};
      for (const [slot, id] of items) if (id) equipment[slot] = Number(id);
      const choices = [...picked].filter(([, c]) => c !== undefined).map(([optionID, choiceID]) => ({ optionID, choiceID: choiceID! }));
      try {
        const r = await bakeApi<{ job: BakeJob; hero: BakeHero }>(`${kind}/${encodeURIComponent(name)}`, 'PUT', { choices, equipment });
        bake[kind][name] = r.hero;
        bakeStatus(`${name}: saved, queued`);
      } catch (e) {
        bakeStatus((e as Error).message, true);
      }
    };
  }

  async function start(): Promise<void> {
    const data = await bakeApi<{ heroes: Record<string, BakeHero>; npcs: Record<string, BakeHero>; options: Record<number, BakeOption[]>; items: Record<string, string> }>('heroes');
    bake.heroes = data.heroes;
    bake.npcs = data.npcs;
    bake.options = data.options;
    bake.items = data.items;
    bake.loaded = true;
    const content = ws.content;
    const classes = playableClasses(content);

    // « Who » picks the kind of look: a hero (key `<race>.<Class>.<g>` of heroes.json) or a game person (key
    // `<role>[.<n>].<race>.<g>` of npcs.json: the Town's, the quest giver's variant, the escortee); race and sex follow.
    const names = Object.keys(bake.heroes);
    const [race, cls, g] = (names.includes('troll.Mage.m') ? 'troll.Mage.m' : names[0]).split('.');
    const cur: Record<string, string> = { who: 'heroes', race, cls, g, role: 'innkeeper', variant: '1' };
    const WHO: Array<[string, string]> = [['heroes', 'Heroes'], ['town', 'Town people'], ['questGiver', 'Quest giver'], ['escortee', 'Escortee']];
    const TOWN: NpcRole[] = ['innkeeper', 'blacksmith', 'registrar', 'emissary', 'quartermaster', 'stableMaster', 'flightMaster'];
    const pick = () => {
      const sel = (label: string, key: string, values: Array<[string, string]>) =>
        `<label>${label}<select data-k="${key}">${values.map(([v, n]) => `<option value="${v}"${cur[key] === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
      const heroes = cur.who === 'heroes';
      // Races of the picked list: the heroes' eight, or the people's nine (the goblin too).
      const races = heroes ? [...new Set(names.map((n) => n.split('.')[0]))] : [...new Set(Object.keys(bake.npcs).map((n) => n.split('.').at(-2)!))];
      if (!races.includes(cur.race)) cur.race = races[0];
      const classesOf = names.filter((n) => n.startsWith(`${cur.race}.`)).map((n) => n.split('.')[1]);
      q('.bake-pick').innerHTML =
        sel('Who', 'who', WHO) +
        sel('Race', 'race', races.map((id): [string, string] => [id, raceLabel(id)])) +
        (heroes ? sel('Class', 'cls', [...new Set(classesOf)].map((id): [string, string] => [id, classes.includes(id) ? classLabel(id) : id])) : '') +
        (cur.who === 'town' ? sel('Role', 'role', TOWN.map((r): [string, string] => [r, roleLabel(r)])) : '') +
        (cur.who === 'questGiver' ? sel('Variant', 'variant', [['1', '1'], ['2', '2'], ['3', '3']]) : '') +
        sel('Gender', 'g', [['m', 'Male'], ['f', 'Female']]);
      q('.bake-pick').querySelectorAll<HTMLSelectElement>('select').forEach((s) => {
        s.onchange = () => {
          cur[s.dataset.k!] = s.value;
          // A class the race doesn't have: the first it has.
          if (cur.who === 'heroes' && !bake.heroes[`${cur.race}.${cur.cls}.${cur.g}`]) cur.cls = names.find((n) => n.startsWith(`${cur.race}.`))?.split('.')[1] ?? cur.cls;
          pick();
        };
      });
      if (heroes) lookEditor('heroes', `${cur.race}.${cur.cls}.${cur.g}`);
      else {
        const role: NpcRole = cur.who === 'town' ? (cur.role as NpcRole) : (cur.who as NpcRole);
        lookEditor('npcs', npcSheetKey(role, cur.race, cur.g as Gender, cur.who === 'questGiver' ? Number(cur.variant) : 1));
      }
    };
    pick();
  }

  return {
    id: 'bake',
    title: 'Bake',
    mount(r, w) {
      ws = w;
      root = r;
      root.innerHTML = `
        <p class="lead">A hero's look, saved in <code>tools/bake-models/heroes.json</code>, then exported from wow.export and baked into a sheet. Available under <code>npm run dev</code> only. Saving queues an export and a bake; the job's status is in the header.</p>
        <div class="panel">
          <div class="row bake-pick"></div>
          <div class="row bake-options"></div>
          <div class="row bake-gear"></div>
          <div class="row"><button class="bake-save">Save and bake</button></div>
        </div>
        <p class="lead">Creatures of the game that have no baked sheet yet are found in the Assets tab (search a name).</p>`;
    },
    show() {
      if (started) return;
      started = true;
      start().catch((e) => bakeStatus((e as Error).message, true));
    },
  };
}
