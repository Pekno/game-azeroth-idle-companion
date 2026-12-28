import { tr } from '../i18n/index.ts';
import { $ } from './kit.ts';
import { holdOver } from './hold.ts';
import { roadMomentView } from './road-moment-model.ts';
import { metresOf } from '../sim/zone/walk.ts';
import type { App } from './types.ts';

/*
 * The « Sur la route » frame (issue #482, the client's StaticPopup as the death popup): a moment of the route over the scene,
 * its options with the time added, the risk and the reward, and the bar of the time left. Built when the moment changes, the
 * bar and the countdown drawn every frame. ✕ and Escape take the default. The pointer moving over it holds the game.
 */

let key = '';
let hooked = false;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Answers the open moment with its default (✕, Escape); false when none is open. */
export function roadMomentDefault(app: App): boolean {
  const m = app.game.zone.moment;
  if (!m || m.waitUntil !== undefined) return false;
  app.send({ type: 'roadChoice', id: m.id, pick: m.defaultPick });
  return true;
}

/** Called every frame: shows, updates or hides the frame. */
export function syncRoadMoment(app: App): void {
  const g = app.game;
  const z = g.zone;
  let el = document.getElementById('roadMoment');
  const leg = z.leg;
  const v = roadMomentView(z.moment, leg && leg.step === z.moment?.step ? metresOf(leg.yd) : null, { hp: g.group[0].hp, mana: g.group[0].mana });
  if (!v) {
    if (el && !el.hidden) {
      el.hidden = true;
      el.innerHTML = '';
      key = '';
    }
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'roadMoment';
    el.className = 'pop confirm roadmoment';
    el.setAttribute('role', 'alertdialog');
    $('screen').appendChild(el);
  }
  if (!hooked || !el.dataset.hold) {
    el.dataset.hold = '1';
    hooked = true;
    holdOver(el, () => !!app.game.zone.moment && app.game.zone.moment.waitUntil === undefined);
  }
  if (key !== v.key || el.hidden) {
    key = v.key;
    const m = z.moment!;
    el.innerHTML =
      `<div class="h">${v.title}<button class="rmx" id="rmX" aria-label="${esc(v.defaultLabel)}">✕</button></div>` +
      `<div class="rml" title="${esc(m.name)}">${esc(v.line)}</div>` +
      `<div class="rmrow">${v.options
        .map(
          (o) =>
            `<div class="rmopt"><button class="btn${o.isDefault ? ' default' : ''}" data-pick="${o.pick}">${esc(o.label)}</button>` +
            `<div class="rmn">${tr`Détour : ${o.time}`}</div><div class="rmn">${tr`Risque :`} <span class="pips">${o.pips}</span> ${o.risk}</div>` +
            `<div class="rmn rmr">${esc(o.reward)}</div></div>`,
        )
        .join('')}</div>` +
      `<div class="bar"><i id="rmbar" style="width:${v.pct}%"></i></div><div class="rmc" id="rmcount">${esc(v.countdown)}</div>`;
    el.hidden = false;
    $('rmX').onclick = () => roadMomentDefault(app);
    el.querySelectorAll<HTMLButtonElement>('button[data-pick]').forEach((b) => {
      b.onclick = () => app.send({ type: 'roadChoice', id: m.id, pick: b.dataset.pick as never });
    });
  }
  const bar = document.getElementById('rmbar');
  if (bar) bar.style.width = `${v.pct}%`;
  const c = document.getElementById('rmcount');
  if (c && c.textContent !== v.countdown) c.textContent = v.countdown;
}
