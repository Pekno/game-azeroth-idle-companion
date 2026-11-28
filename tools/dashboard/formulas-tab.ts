/*
 * The Formulas tab: the genre's curves, drawn live from the sim's own pure modules (config, scale, levels), so a
 * change to CONFIG shows here as soon as Vite reloads the page. Nothing here needs the world content.
 */
import { CONFIG } from '../../src/sim/config.ts';
import { grayLevel, recommendedGs, xpFactor } from '../../src/sim/levels.ts';
import {
  chestCoins,
  curve,
  eliteCoins,
  itemPrice,
  minutesPerLevel,
  mobXp,
  questMoney,
  questXpBase,
  tierHeal,
  tierPrice,
  tierSeconds,
  xpToLevel,
} from '../../src/sim/scale.ts';
import type { Quality, SlotKey } from '../../src/sim/types.ts';
import { lineChart, PALETTE, type ChartSeries } from './chart.ts';
import { qualityColor } from './icons.ts';
import { api, h, store } from './ui.ts';
import type { RunSummary } from './api-types.ts';
import { reviveSnapshot, type Snapshot } from '../balance/report.ts';

const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const LEVELS = range(1, 60);
const tier = (level: number) => ({ level }) as unknown as Parameters<typeof tierPrice>[0];
const lvl = (v: number): string => String(Math.round(v));
const QUALITIES: Quality[] = ['gray', 'white', 'green', 'blue', 'purple'];
const HEROES = [10, 20, 30, 40, 50, 60];

const fn = (label: string, f: (l: number) => number, xs = LEVELS, extra: Partial<ChartSeries> = {}): ChartSeries => ({ label, x: xs, y: xs.map(f), ...extra });

/** TTK and life lost by level and class, from the newest local run (else the newest ref) that has a `combat` block. */
async function drawCombat(box: HTMLElement): Promise<void> {
  try {
    const runs = await api<RunSummary[]>('/runs?kind=balance');
    const run = [...runs].sort((a, b) => b.date.localeCompare(a.date)).find((r) => r.blocks?.includes('combat'));
    if (!run) {
      box.append(h('p', { class: 'muted' }, 'No balance run with the combat block yet: run it from the Balance tab (--blocks combat).'));
      return;
    }
    const snap: Snapshot = reviveSnapshot(await api<Snapshot>(`/runs/balance/${encodeURIComponent(run.id)}`));
    const block = snap.blocks.find((b) => b.id === 'combat');
    if (!block) return;
    const draw = (prefix: string, title: string, yLabel: string, percent: boolean) => {
      const series: ChartSeries[] = block.series
        .filter((s) => s.key.startsWith(prefix))
        .map((s, i) => ({ label: s.key.slice(prefix.length), x: s.x, y: percent ? s.y.map((v) => v * 100) : s.y, color: PALETTE[i % PALETTE.length] }));
      if (series.length) box.append(lineChart({ title, xLabel: 'hero level', yLabel, xFormat: lvl, zero: true, series }));
    };
    draw('combat.ttk.', `Seconds to kill the zone's typical foe, by class (run ${run.id})`, 's', false);
    draw('combat.life.', 'Life lost a fight, by class (%)', '%', true);
  } catch {
    box.append(h('p', { class: 'muted' }, 'The run list is not available.'));
  }
}

export function mountFormulas(root: HTMLElement): { show(): void } {
  let built = false;

  function build(): void {
    root.replaceChildren(h('p', { class: 'muted' }, 'Drawn from src/sim/config.ts, scale.ts and levels.ts as they are now. Hover a chart for its values; "table" lists them.'));
    const grid = h('div', { class: 'charts wide' });
    root.append(grid);
    const C = CONFIG.scale;

    grid.append(lineChart({ title: 'XP to the next level (xpToLevel)', xLabel: 'level', yLabel: 'XP', xFormat: lvl, series: [fn('xpToLevel', xpToLevel, range(1, 59))] }));

    // Climb: minutes per level against the bracket target, and the cumulative hours.
    const bracket: ChartSeries = { label: 'CONFIG.scale.climb (bracket)', x: [], y: [], dash: 'dotted', color: PALETTE[3], step: true };
    for (const [from, to, min] of C.climb) {
      for (let l = from; l <= Math.min(to, 59); l++) (bracket.x.push(l), bracket.y.push(min));
    }
    grid.append(lineChart({ title: 'Minutes per level (minutesPerLevel)', xLabel: 'level', yLabel: 'min', xFormat: lvl, zero: true, series: [fn('minutesPerLevel', minutesPerLevel, range(1, 59), { color: PALETTE[0] }), bracket] }));
    let acc = 0;
    const cum = range(1, 59).map((l) => (acc += minutesPerLevel(l) / 60));
    grid.append(lineChart({ title: 'Target hours from level 1', xLabel: 'level', yLabel: 'h', xFormat: lvl, zero: true, series: [{ label: 'cumulative hours to reach the level after', x: range(1, 59), y: cum, color: PALETTE[0] }] }));

    // Kill XP and the gap factor, for a chosen hero level.
    const heroIn = h('input', { type: 'number', min: 1, max: 60, value: store.get('formulas.hero') ?? '30', style: 'width:4em' });
    const gapBox = h('div', { class: 'charts wide' });
    const drawGap = () => {
      const hero = Math.max(1, Math.min(60, Number(heroIn.value) || 30));
      store.set('formulas.hero', String(hero));
      const mobs = range(Math.max(1, hero - 15), Math.min(63, hero + 8));
      const gray = grayLevel(hero);
      const marks = [{ x: gray, label: `gray ≤ ${gray}` }, { x: hero, label: 'hero' }].filter((m) => m.x >= mobs[0]);
      gapBox.replaceChildren(
        lineChart({
          title: `Kill XP at hero level ${hero} (mobXp)`,
          xLabel: 'mob level',
          yLabel: 'XP',
          xFormat: lvl,
          zero: true,
          marks,
          series: [fn('normal', (m) => mobXp(hero, m), mobs), fn('elite', (m) => mobXp(hero, m, true), mobs, { dash: 'dashed' })],
        }),
        lineChart({ title: `XP factor at hero level ${hero} (xpFactor)`, xLabel: 'mob level', xFormat: lvl, zero: true, marks, series: [fn('xpFactor', (m) => xpFactor(hero, m), mobs)] }),
      );
    };
    heroIn.oninput = drawGap;
    root.append(h('h2', {}, 'By level gap'), h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'hero level'), heroIn)), gapBox);
    drawGap();
    grid.append(
      lineChart({
        title: 'Kill XP of a normal mob by its level, for a few hero levels (0: gray)',
        xLabel: 'mob level',
        yLabel: 'XP',
        xFormat: lvl,
        zero: true,
        series: HEROES.map((hero) => fn(`hero ${hero}`, (m) => mobXp(hero, m), range(Math.max(1, hero - 12), Math.min(63, hero + 6)))),
      }),
    );

    grid.append(
      lineChart({ title: 'Quest XP (questXpBase)', xLabel: 'quest level', yLabel: 'XP', xFormat: lvl, zero: true, series: [fn('questXpBase', questXpBase)] }),
      lineChart({ title: 'Coins from a mob, an elite and a chest (copper)', xLabel: 'level', yLabel: 'copper', xFormat: lvl, zero: true, series: [fn('mob', (l) => curve(C.coins.mob, l)), fn('elite (eliteCoins)', eliteCoins), fn('chest (chestCoins)', chestCoins)] }),
      lineChart({ title: 'Quest money (questMoney)', xLabel: 'quest level', yLabel: 'copper', xFormat: lvl, zero: true, series: [fn('questMoney', questMoney)] }),
      lineChart({ title: 'Recommended gear score (recommendedGs)', xLabel: 'level', yLabel: 'GS', xFormat: lvl, zero: true, series: [fn('recommendedGs', recommendedGs)] }),
    );

    // Item prices by quality for one slot.
    const slotSel = h('select', {}, ...(['weapon', '2h weapon', ...Object.keys(CONFIG.gear.slotWeight).filter((s) => s !== 'weapon')]).map((s) => h('option', { value: s }, s)));
    slotSel.value = store.get('formulas.slot') ?? 'weapon';
    const priceBox = h('div', { class: 'charts wide' });
    const drawPrice = () => {
      store.set('formulas.slot', slotSel.value);
      const two = slotSel.value === '2h weapon';
      const slot = (two ? 'weapon' : slotSel.value) as SlotKey;
      priceBox.replaceChildren(lineChart({ title: `Sell price of a ${slotSel.value} by quality (itemPrice)`, xLabel: 'item level', yLabel: 'copper', xFormat: lvl, zero: true, series: QUALITIES.map((q) => fn(q, (l) => itemPrice(slot, two, q, l), LEVELS, { color: qualityColor(q) })) }));
    };
    slotSel.onchange = drawPrice;
    root.append(h('h2', {}, 'Items'), h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'slot'), slotSel)), priceBox);
    drawPrice();

    // The fight engine by class and level: the curves of the latest balance run's `combat` block (the engine's estimate and fights
    // need the world, which this tab never loads: the run measured them).
    const combatBox = h('div', { class: 'charts wide' });
    root.append(h('h2', {}, 'The fight engine (latest balance run with the combat block)'), combatBox);
    void drawCombat(combatBox);

    // Supply tiers (food and drink at their level, when a tier gives no figures of its own).
    root.append(
      h('h2', {}, 'Food and drink (tier defaults)'),
      h(
        'div',
        { class: 'charts wide' },
        lineChart({ title: 'Price per item (tierPrice)', xLabel: 'tier level', yLabel: 'copper', xFormat: lvl, zero: true, series: [fn('price', (l) => tierPrice(tier(l)), range(1, 55))] }),
        lineChart({ title: 'Restored per item (tierHeal)', xLabel: 'tier level', yLabel: 'points', xFormat: lvl, zero: true, series: [fn('food (life)', (l) => tierHeal('food', tier(l)), range(1, 55)), fn('drink (mana)', (l) => tierHeal('drink', tier(l)), range(1, 55))] }),
        lineChart({ title: 'Seconds to restore (tierSeconds)', xLabel: 'tier level', yLabel: 's', xFormat: lvl, zero: true, series: [fn('seconds', (l) => tierSeconds(tier(l)), range(1, 55))] }),
      ),
    );
  }

  return {
    show() {
      if (built) return;
      built = true;
      build();
    },
  };
}
