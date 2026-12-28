import { tr } from '../i18n/index.ts';
import { reduced } from '../fx/anim.ts';
import { spellIcon } from '../assets/index.ts';
import type { LevelGains } from '../sim/events.ts';
import { rankText, trainerName, type Learnable } from '../sim/trainer.ts';
import { STAT_NAME } from '../sim/scale.ts';
import { $, esc } from './kit.ts';
import { onLifeEnd } from './life.ts';

/*
 * The level-up banner: « Tu as atteint le / Niveau N » in gold in the middle of the screen, between two gold rules, the
 * level's gains under it (life, mana, each stat, the numbers in the client's green); it swells in, holds and fades, while
 * the XP bar flashes gold. Above the zone's title card, so both read when a level and a new place come together. A level
 * reached while one shows replaces it. Real time, like the other windows' animations.
 */

const HOLD_MS = 3600;
/** The banner holds longer when it announces the trainer's new spells, to read and hover them. */
const HOLD_SPELLS_MS = 7000;

let playing: Animation[] = [];

/** The gains in short: « Vie +15 · Mana +20 · Force +1 ». */
function gainsHtml(x: LevelGains): string {
  const part = (name: string, n: number) => `${esc(name)} <i>+${n}</i>`;
  return [part(tr('Vie'), x.life), x.mana ? part(tr('Mana'), x.mana) : '', ...x.stats.map(([k, n]) => part(STAT_NAME[k], n))].filter(Boolean).join(' · ');
}

/**
 * The spells the class trainer starts teaching at this level, as Classic's level-up toast would list them: the client's icon, the
 * name and rank, « nouveau », each hoverable with the spell's tooltip (`data-spell` and `data-rank`, ui/spell-tip.ts).
 */
function teachesHtml(cls: string, spells: Learnable[]): string {
  if (!spells.length) return '';
  const row = (l: Learnable) =>
    `<span class="dsp" data-spell="${esc(l.line.line)}" data-rank="${l.rank.id}" tabindex="0"><img class="px" src="${spellIcon(l.spell)}" alt=""><span class="dsn">${esc(rankText(l))}</span><em>${tr`nouveau`}</em></span>`;
  return `<span class="dt"><small>${tr`Nouveaux sorts chez le ${esc(trainerName(cls))}`}</small>${spells.map(row).join('')}</span>`;
}

/** The hero reached `level`: the banner and the XP bar's flash. `teaches`: the ranks the trainer has from this level (sim/trainer.ts ranksAt). */
export function showDing(level: number, gains: LevelGains, cls = '', teaches: Learnable[] = []): void {
  const el = $('ding');
  const hold = teaches.length ? HOLD_SPELLS_MS : HOLD_MS;
  el.innerHTML = `<small>${tr`Tu as atteint le`}</small><i class="dr"></i><b>${tr`Niveau ${level}`}</b><i class="dr"></i><span class="dg">${gainsHtml(gains)}</span>${teachesHtml(cls, teaches)}`;
  for (const a of playing) a.cancel();
  playing = [];
  if (reduced()) {
    playing.push(el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: hold, fill: 'forwards' }));
    holdUnderPointer(el);
    return;
  }
  // Swells in with a glow, holds, fades; the rules run out from the middle, the title flares once.
  playing.push(
    el.animate(
      [
        { opacity: 0, transform: 'scale(1.35)', filter: 'brightness(2.4)' },
        { opacity: 1, transform: 'scale(.97)', filter: 'brightness(1.5)', offset: 0.07 },
        { opacity: 1, transform: 'none', filter: 'none', offset: 0.12 },
        // (Still while it holds: without a transform here it slid up all along, its rows moving under the pointer.)
        { opacity: 1, transform: 'none', offset: 0.85 },
        { opacity: 0, transform: 'translateY(-6px)' },
      ],
      { duration: hold, easing: 'ease-out', fill: 'forwards' },
    ),
  );
  holdUnderPointer(el);
  for (const r of el.querySelectorAll('.dr')) playing.push(r.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 520, delay: 120, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }));
  const b = el.querySelector('b');
  if (b) playing.push(b.animate([{ textShadow: '0 2px 0 #000, 0 0 4px #fff2b0, 0 0 18px #ffb000' }, { textShadow: '0 2px 0 #000, 0 0 12px rgba(255,170,0,.45)' }], { duration: 1400, delay: 200, fill: 'backwards' }));
  const dt = el.querySelector('.dt');
  if (dt) playing.push(dt.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 800, fill: 'backwards' }));
  const dg = el.querySelector('.dg');
  if (dg) playing.push(dg.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 450, fill: 'backwards' }));
  $('xpbar').animate([{ filter: 'brightness(2.6) sepia(1) saturate(3) hue-rotate(-15deg)' }, { filter: 'none' }], { duration: 1200, easing: 'ease-out' });
}

/**
 * The pointer over a new spell keeps the banner on screen (its animations pause) until it leaves. Once faded the banner
 * is emptied: its rows, unseen, still took the pointer (a click meant for the window under them, their tooltip on a
 * hover, and a leave that played the whole banner again).
 */
function holdUnderPointer(el: HTMLElement): void {
  playing[0]!.onfinish = () => el.replaceChildren();
  for (const row of el.querySelectorAll('.dsp')) {
    row.addEventListener('pointerenter', () => playing.forEach((a) => a.pause()));
    row.addEventListener('pointerleave', () => playing.forEach((a) => a.play()));
  }
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  for (const a of playing) a.cancel();
  playing = [];
});
