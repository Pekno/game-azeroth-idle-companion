import { tr } from '../i18n/index.ts';
import type { Art } from '../assets/index.ts';
import type { CreatureDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import { familyOf, heldFamilies, heroBeast, tameBlock, zoneTameables } from '../sim/hunter-pet.ts';
import { frameClose, frameTitle, ringImg, scrollPart, wellButton } from './frame.ts';
import { at, esc, frameImg } from './kit.ts';
import { foePortrait } from '../render/monsters.ts';
import { petPaneHTML } from './pet-pane.ts';
import type { App } from './types.ts';
import type { Game } from '../sim/game.ts';

/*
 * The « Familier » window (a click on the hero's pet frame; Escape closes it): on the trade-skill window's frame, a list at left (the active pet, the stable's
 * two slots, then the zone's tameable creatures under their family) and the picked creature's pane at right (ui/pet-pane.ts). « Apprivoiser » sends
 * `tame` (sim/hunter-pet.ts): a 20 s channel between fights. A disabled button writes its reason under the abilities, never in a tooltip alone.
 */

const ACTIVE = '@active';

/** The creature's level range in the zone, « 10-12 » (or « 10 »). */
function levels(g: Game, c: CreatureDef): string {
  const zone = g.content.zones.find((z) => z.id === g.player.zone);
  const ms = (zone?.mobs ?? []).filter((m) => m.id.replace(/@.*$/, '') === c.id);
  const lo = Math.min(...ms.map((m) => m.level[0]));
  const hi = Math.max(...ms.map((m) => m.level[1]));
  return lo === hi ? `${lo}` : `${lo}-${hi}`;
}

/** The lowest level each family is met at in any zone (the families the zone doesn't offer are said to be elsewhere). */
const lowest = new WeakMap<Game['content'], Map<number, number>>();
function lowestLevels(g: Game): Map<number, number> {
  let m = lowest.get(g.content);
  if (!m) {
    m = new Map();
    for (const z of g.content.zones)
      for (const mob of z.mobs) {
        const c = g.content.creatures[mob.id.replace(/@.*$/, '')];
        if (!c?.tame || c.rank === 'rare' || c.rank === 'rareElite' || mob.rank === 'rare' || mob.rank === 'rareElite') continue;
        m.set(c.tame.family, Math.min(m.get(c.tame.family) ?? 99, mob.level[0]));
      }
    lowest.set(g.content, m);
  }
  return m;
}

/** The picked row: a tameable creature of the zone, or the active pet. */
function pickedOf(app: App, list: CreatureDef[]): string {
  const sel = app.ui.petSel;
  return sel && (sel === ACTIVE || list.some((c) => c.id === sel)) ? sel : ACTIVE;
}

function listHTML(app: App, list: CreatureDef[], sel: string): string {
  const g = app.game;
  const hb = heroBeast(g);
  const active = hb ? g.content.creatures[hb.creature] : undefined;
  const activeFam = hb ? familyOf(g.content, hb.creature) : undefined;
  const st = g.player.stable;
  const held = heldFamilies(g);
  const slot = (i: number) => {
    const kept = st.pets[i];
    if (i >= st.slots) return `<div class="prow pslot"><span class="pn">${tr`Emplacement verrouillé`}</span></div>`;
    const c = kept ? g.content.creatures[kept.creature] : undefined;
    return `<div class="prow pslot"><span class="pn"${c ? ` data-stip="${esc(c.name)}"` : ''}>${c ? `${esc(familyOf(g.content, c.id)?.fr ?? '')} · ${esc(c.name)} (${kept!.level})` : tr('Emplacement libre')}</span></div>`;
  };
  let h = `<div class="psec">${tr`Actif`}</div>`;
  h += active
    ? `<button class="trow prow${sel === ACTIVE ? ' on' : ''}" data-psel="${ACTIVE}" data-stip="${esc(active.name)}"><span class="pn">${esc(activeFam?.fr ?? '')} · ${esc(active.name)}</span><span class="pc">${hb!.level}</span></button>`
    : '<div class="pnone">' + tr('Aucun familier.') + '</div>';
  h += `<div class="psec">${tr`Écurie`}</div>${slot(0)}${slot(1)}<div class="pnone">${tr`Échanger à l’Écurie de la ville.`}</div>`;
  h += `<div class="psec">${tr`Apprivoisables ici`}</div>`;
  if (!list.length) h += '<div class="pnone">' + tr('Aucune bête apprivoisable ici à ton niveau.') + '</div>';
  let fam = -1;
  for (const c of list) {
    const f = familyOf(g.content, c.id);
    if (c.tame!.family !== fam) {
      fam = c.tame!.family;
      const fresh = !held.has(c.tame!.family);
      h += `<div class="pfam">${esc(f?.fr ?? '')}${fresh ? ' <i class="pnew">' + tr('Nouvelle famille ici') + '</i>' : ''}</div>`;
    }
    h += `<button class="trow prow${sel === c.id ? ' on' : ''}" data-psel="${c.id}" data-stip="${esc(c.name)}"><span class="pn">${esc(c.name)}</span><span class="pc">${levels(g, c)}</span></button>`;
  }
  const here = new Set(list.map((c) => c.tame!.family));
  const elsewhere = [...lowestLevels(g)]
    .filter(([id]) => !here.has(id))
    .sort((a, b) => a[1] - b[1])
    .map(([id, lv]) => tr`${g.content.hunterPets?.families[String(id)]?.fr ?? id} (niv. ${lv})`);
  if (elsewhere.length) h += `<div class="pnone">${tr`Les autres familles s’apprivoisent dans d’autres zones : ${esc(elsewhere.join(', '))}.`}</div>`;
  return h;
}

/** The window's HTML for its frame (ui/windows.ts renderWin). */
export function petFramed(app: App, f: Art): string {
  const g = app.game;
  const A = f.areas;
  const list = zoneTameables(g.content, g.player.zone, g.player.level);
  const sel = pickedOf(app, list);
  const hb = heroBeast(g);
  const casting = g.zone.cast?.why === 'tame';
  const pane = [A.detail[0], A.detail[1], A.detail[2], A.reagents[1] + A.reagents[3] - A.detail[1]] as [number, number, number, number];
  let body: string;
  let button = '';
  if (sel === ACTIVE) {
    body = hb ? petPaneHTML(g, { creature: hb.creature, level: hb.level, tag: tr('Actif') }) : '<div class="ppnone">' + tr('Aucun familier.') + '</div>';
    button = wellButton(A.button3, tr('Apprivoiser'), 'data-act="petTame"', tr('Choisis une bête de la liste.'));
  } else {
    const c = g.content.creatures[sel];
    const top = Math.max(...(g.content.zones.find((z) => z.id === g.player.zone)?.mobs ?? []).filter((m) => m.id.replace(/@.*$/, '') === sel).map((m) => m.level[1]));
    const level = Math.min(top, g.player.level);
    const why = casting ? tr('Apprivoisement en cours…') : (tameBlock(g, sel) ?? (hb?.creature === sel ? tr('C’est déjà ton familier.') : ''));
    const note = why ? `<div class="ppwhy">${esc(why)}</div>` : `<div class="ppnote">${tr`Hors combat seulement : le canal dure ${CONFIG.pet.tame.ms / 1000} s. Ton familier actuel part.`}</div>`;
    body = petPaneHTML(g, { creature: c.id, level }, note);
    button = wellButton(A.button3, tr('Apprivoiser'), `data-act="petTame" data-creature="${c.id}"`, why);
  }
  const face = hb ? foePortrait({ display: g.content.creatures[hb.creature].display }) : null;
  return (
    (face ? ringImg(face, A.portrait) : '') +
    frameImg(f) +
    frameTitle(A.title, tr('Familier')) +
    frameClose('wPet', A.close) +
    scrollPart('plist', A.list, A.listBar, `<div class="plistin">${listHTML(app, list, sel)}</div>`) +
    `<div class="qscroll ppane" style="${at(pane)}">${body}</div>` +
    button
  );
}

/** A click in the window; false when it is none of its own. */
export function petClick(app: App, target: Element, redraw: () => void): boolean {
  const row = target.closest<HTMLElement>('[data-psel]');
  if (row) {
    app.ui.petSel = row.dataset.psel!;
    redraw();
    return true;
  }
  const a = target.closest<HTMLElement>('[data-act="petTame"]');
  if (a) {
    if (a.dataset.creature) app.send({ type: 'tame', creature: a.dataset.creature });
    return true;
  }
  return false;
}
