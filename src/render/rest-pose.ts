import type { Meal } from '../sim/road.ts';
import type { Mate } from '../sim/types.ts';
import { clockAt, type ActorSpec } from './actor.ts';
import type { Pose } from './body.ts';

/**
 * A meal: everyone sits; the hero eats and drinks while what they had still gives back (`meal`, null when they have none),
 * anyone else eats under 100 life and drinks under 100 mana when they use it (`manaUser`).
 */
export function mealPose(spec: ActorSpec, m: Mate, meal: Meal | null, manaUser: boolean, now: number, k: number): [Pose, number] {
  const food = !!meal && meal.food.left > 0;
  const drink = !!meal && meal.drink.left > 0;
  const f = clockAt(spec, 'eat', now, 650, k);
  if (m.me) {
    if (food && drink) return [((now / 2600) | 0) % 2 ? 'drink' : 'eat', f];
    if (food) return ['eat', f];
    if (drink) return ['drink', f];
    return ['sit', 0];
  }
  if (m.hp < 100) return ['eat', f];
  if (m.mana < 100 && manaUser) return ['drink', f];
  return ['sit', 0];
}
