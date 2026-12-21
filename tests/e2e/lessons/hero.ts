import { talentStart, type HERO_TIPS } from '../../../src/save/sanitize/tips.ts';
import { CONTENT } from '../../unit/helpers/content.ts';
import { barrensSave, heroSave } from '../playthrough/fixture.ts';
import { ga, type Staging } from './kit.ts';

/* How each lesson of ui/lessons/hero.ts is put on screen (tests/e2e/lessons.spec.ts). */

/** A fully trained hero: the bar holds several spells, the book several cells. */
const trained: Staging = { save: barrensSave };

export const HERO_STAGING: Record<(typeof HERO_TIPS)[number], Staging> = {
  spellOrder: trained,
  wSpell: trained,
  // A warrior: the class whose stances sit on the stance bar.
  stance: { save: () => heroSave({ cls: 'Guerrier', race: 'orc', gender: 'm', spells: null, level: 5 }) },
  wChar: trained,
  wBag: trained,
  // The first level that gives a point, fully trained: a point is there to place.
  wTalent: { save: () => heroSave({ level: talentStart(CONTENT), spells: null }) },
  // The window stays shut before the first achievement: one is earned, as the achievements story's.
  wAch: {
    save: () => heroSave({ level: 3 }),
    stage: (page) =>
      ga(page, (g) => {
        const game = g.game;
        const a = game.content.achievements.find((x: any) => x.cat === 'general' && !x.side && !(x.id in game.player.achievements));
        game.player.achievements[a.id] = Date.now() - 86_400_000;
        game.touch('achievements', 'save');
      }),
  },
  // A hunter at the level that tames, in Durotar, which has beasts (the pet window's own spec).
  wPet: { save: () => heroSave({ cls: 'Chasseur', race: 'orc', gender: 'm', level: 12, spells: null, settings: { autoTravel: false } }) },
};
