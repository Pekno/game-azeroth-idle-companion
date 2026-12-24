import { describe, expect, it } from 'vitest';
import type { CatchUpRun, OfflineReport } from '../../src/sim/offline.ts';
import type { NightResult } from '../../src/sim/types.ts';
import { nightBlockLines, offlineChat, outingsNote, progressPct, progressText } from '../../src/ui/offline.ts';

/* What the absence's progress bar and summary say of a battleground night. */

const result = (extra: Partial<NightResult> = {}): NightResult => ({
  matches: 6, wins: 4, honor: 1840, hks: 37, marks: 14, renown: 32, me: { kills: 5, bases: 1 },
  came: [
    { name: 'Ysolde', kills: 21, bases: 4 }, { name: 'Kargan', kills: 3, bases: 11 }, { name: 'Mira', kills: 0, bases: 0 }, { name: 'Odo', kills: 1, bases: 0 },
    { name: 'Tessa', kills: 0, bases: 0 }, { name: 'Brannoc', kills: 2, bases: 0 }, { name: 'Lia', kills: 0, bases: 0 },
  ],
  away: true, ...extra,
});
const night = (r: NightResult): OfflineReport['nights'][number] => ({ id: 1, kind: 'bg', bg: 'bg:3', name: 'Arathi Basin', at: Date.UTC(2026, 11, 8, 21), tz: 0, result: r });

describe('the progress bar during the nights', () => {
  it('names the night and fills the bar', () => {
    const run = { phase: 'nights', nightNow: { name: 'Arathi Basin', i: 2, n: 3 }, played: 0, total: 1 } as unknown as CatchUpRun;
    expect(progressText(run)).toBe('Soirée JcJ : Arathi Basin (2/3)');
    expect(progressPct(run)).toBe('100%');
    const road = { phase: 'road', nightNow: null, played: 60_000, total: 120_000 } as unknown as CatchUpRun;
    expect(progressText(road)).toBe('Rattrapage : 1 min / 2 min');
  });
});

describe('the Quêtes cell', () => {
  const note = (deaths: number, retreats: number) => outingsNote({ outings: 3, deaths, retreats } as OfflineReport).replace(/\u00a0/g, ' ');

  it('counts the retreats after the deaths, only when there are any (#573)', () => {
    expect(note(1, 2)).toBe('3 sorties · 1 mort · 2 retraites');
    expect(note(0, 1)).toBe('3 sorties · aucune mort · 1 retraite');
    expect(note(0, 0)).toBe('3 sorties · aucune mort');
  });
});

describe('a night in the summary', () => {
  it('lists the matches, the honor, the tops and the first six who came', () => {
    const l = nightBlockLines(night(result()), 'Hero').map((x) => x.replace(/\s/g, ' '));
    expect(l[1]).toBe('6 matchs · 4 victoires, 2 défaites');
    expect(l[2]).toBe('Honneur 1 840 · 37 victoires honorables · 14 marques');
    expect(l[3]).toBe('Renommée +32 · Coups fatals : Ysolde (21) · Bases : Kargan (11)');
    expect(l[4]).toBe('Présents (7) : Ysolde, Kargan, Mira, Odo, Tessa, Brannoc…');
  });

  it('shows « — » when nobody scored and no list when nobody came', () => {
    const l = nightBlockLines(night(result({ came: [], me: { kills: 0, bases: 0 } })), 'Hero');
    expect(l[3]).toBe('Renommée +32 · Coups fatals : — · Bases : —');
    expect(l).toHaveLength(4);
  });

  it('adds the nights to the gold chat line', () => {
    const r = { xp: 0, level: { from: 60, to: 60 }, gold: { net: 0 }, quests: 0, rares: [], dungeons: { runs: 0 }, orders: [], absent: 3_600_000, capped: false, nights: [night(result()), night(result())] } as unknown as OfflineReport;
    expect(offlineChat(r)[0]).toContain('2 soirées JcJ');
  });
});

describe('a raid night in the summary', () => {
  const raidNight = (raid: Partial<NonNullable<NightResult['raid']>>): OfflineReport['nights'][number] => ({
    ...night(result({ came: [], raid: { id: 'raid:1', killed: 7, down: 7, bosses: 10, wipes: 4, why: 'wipes', boss: 'Garr', epics: 16, mine: [], lapsed: 0, dkp: 70, came: Array.from({ length: 31 }, (_, i) => `M${i}`), strangers: 9, repair: 0, ...raid } })),
    kind: 'raid', name: 'Molten Core',
  });

  it('lists the report, who came and the lock for each way out', () => {
    const l = nightBlockLines(raidNight({}), 'Hero');
    expect(l[0]).toMatch(/^Soirée de raid : Molten Core, /);
    expect(l).toContain('Boss vaincus : 7/10');
    expect(l).toContain('Arrêt : 4 wipes sur Garr');
    expect(l).toContain('Présents : 31 + 9 inconnus');
    expect(l.at(-1)).toBe('Verrou : jusqu’à la semaine prochaine');
    expect(nightBlockLines(raidNight({ why: 'cleared', down: 10 }), 'Hero')).toContain('Raid terminé : tous les boss sont tombés');
    const away = nightBlockLines(raidNight({ why: 'absence' }), 'Hero');
    expect(away).toContain('Arrêt : ton retour (reprise possible cette semaine)');
    expect(away.at(-1)).toBe('Reprise possible cette semaine');
  });

  it('says the pieces the timer let go only when there are some', () => {
    expect(nightBlockLines(raidNight({ lapsed: 0 }), 'Hero').some((x) => x.includes('laissée'))).toBe(false);
    expect(nightBlockLines(raidNight({ lapsed: 2 }), 'Hero')).toContain('2 pièces laissées (délai écoulé)');
  });

  it('counts raid nights apart in the chat and names them in the progress bar', () => {
    const r = { xp: 0, level: { from: 60, to: 60 }, gold: { net: 0 }, quests: 0, rares: [], dungeons: { runs: 0 }, orders: [], absent: 3_600_000, capped: false, nights: [night(result()), raidNight({})] } as unknown as OfflineReport;
    const chat = offlineChat(r)[0];
    expect(chat).toContain('1 soirée JcJ');
    expect(chat).toContain('1 soirée de raid');
    const run = { phase: 'nights', nightNow: { name: 'Molten Core', i: 1, n: 2, kind: 'raid' }, played: 0, total: 1 } as unknown as CatchUpRun;
    expect(progressText(run)).toBe('Soirée de raid : Molten Core (1/2)');
  });
});
