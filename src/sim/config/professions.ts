/**
 * The gathering professions (Mining, Herbalism, Skinning: sim/professions.ts, the owner 2026-11-02): `max` of them per hero
 * (Classic's two primaries); the ranks' caps are the genre's (the client has no SkillTiers) and their French names are
 * the base's `professionRanks`. `skillUp`: CMaNGOS's Player::UpdateGatherSkill / SkillGainChance: the percent of a point
 * a use gives by the skill against the one the node asks (`orange` 100 % below the node's + `bands[0]` (25),
 * `yellow` 75 % below + `bands[1]` (50), `green` 25 % below + `bands[2]` (100), gray none), halved every `steps` points for Mining and Skinning
 * (SkillChance.MiningSteps / SkinningSteps 75; Herbalism 0: never). `mate`: a partner's skill is their level times
 * `perLevel`, capped by the rank their level allows (`rankLevels`: Classic's trainer levels, a table of ours: the dump's
 * reqlevel is 0 but for the last Skinning rank).
 */
import { tr } from '../../i18n/index.ts';
export const professions = {
  max: 2,
  ranks: [{ id: 'apprentice', name: tr('Apprenti'), max: 75 }, { id: 'journeyman', name: tr('Compagnon'), max: 150 }, { id: 'expert', name: tr('Expert'), max: 225 }, { id: 'artisan', name: tr('Artisan'), max: 300 }],
  skillUp: { orange: 100, yellow: 75, green: 25, bands: [25, 50, 100], steps: { mining: 75, herbalism: 0, skinning: 75 } },
  mate: { perLevel: 5, rankLevels: [5, 10, 20, 35] },
} as const;
