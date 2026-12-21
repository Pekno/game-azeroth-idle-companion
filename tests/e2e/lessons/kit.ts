import type { Page } from '@playwright/test';

/**
 * How a lesson is put on screen for tests/e2e/lessons.spec.ts: the hero it boots, and what brings the game to the point where
 * the lesson's controls are there (the hero in town, a popup up, a guild with members). The lesson is then played as Aide
 * replays it, one step at a time, with a screenshot of each at the two screen widths.
 */
export interface Staging {
  /** The v4 hero save the test boots (tests/e2e/playthrough/fixture.ts `heroSave` and its kin). */
  save: () => Record<string, unknown>;
  /** Brings the game where the lesson shows its controls; missing: the lesson needs nothing but the hero in their zone. */
  stage?: (page: Page) => Promise<void>;
}

/** The game's debug hook, in the page. */
export const ga = <T>(page: Page, fn: (g: any) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__ga)`) as Promise<T>;
