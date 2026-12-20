import type { Content } from '../../content/types.ts';
import type { SaveV4 } from '../schema.ts';
import { sanitizeArtisans } from './artisans.ts';
import { sanitizeBag } from './bag.ts';
import { sanitizeBg } from './bg.ts';
import { sanitizeCalendar } from './calendar.ts';
import { sanitizeCombatState } from './combat-state.ts';
import { prelude } from './context.ts';
import { sanitizeCrafting } from './crafting.ts';
import { sanitizeDummy } from './dummy.ts';
import { sanitizeFactions } from './factions.ts';
import { sanitizeCompanion, sanitizeGuild } from './guild.ts';
import { sanitizeGoal } from './goal.ts';
import { sanitizeHabit } from './habit.ts';
import { sanitizeHonor } from './honor.ts';
import { sanitizeHunterPet } from './hunter-pet.ts';
import { sanitizeIdentity } from './identity.ts';
import { sanitizeJournal } from './journal.ts';
import { sanitizeLoot } from './loot.ts';
import { sanitizeMapOrder } from './map-order.ts';
import { sanitizeMarks } from './marks.ts';
import { sanitizeOuting } from './outing.ts';
import { sanitizeProfessions } from './professions.ts';
import { sanitizeQuests } from './quests.ts';
import { sanitizeRaid } from './raid.ts';
import { sanitizeRares } from './rares.ts';
import { sanitizeRole } from './role.ts';
import { sanitizeSettings } from './settings.ts';
import { sanitizeSpells } from './spells.ts';
import { sanitizeSpawns } from './spawns.ts';
import { sanitizeStart } from './start.ts';
import { sanitizeSupplies } from './supplies.ts';
import { sanitizeTalents } from './talents.ts';
import { sanitizeTaxi } from './taxi.ts';
import { sanitizeWishlist } from './wishlist.ts';

/**
 * Coerces anything into a valid SaveV4, falling back to defaults field by field.
 * Race and class ids are checked against the content later, in createPlayer; the wishlist's item ids against
 * `content` when it is given (loadSave's caller passes it), else in createPlayer too.
 *
 * One sanitizer per feature, each returning its own fields. The list below is ORDERED, not alphabetical: it follows the
 * key order of the saved object (JSON.stringify of the result, hence the order of the keys in the localStorage text), cut
 * along contiguous runs of keys, and a feature whose fields sit in two distant runs is two sanitizers. Do not reorder it.
 * A NEW feature's sanitizer goes in the "added since the split" group at the end, in alphabetical order, so that two
 * features added on parallel branches only touch different lines of it; `outing` stays the last of the whole list (the
 * outing under way and `savedAt` close the save), so the group sits just above it. Its keys then come after everything
 * older, which no reader of a save depends on.
 */
export function sanitizeV4(raw: unknown, d: SaveV4, content?: Content): SaveV4 {
  const c = prelude(raw, d, content);
  return {
    ...sanitizeIdentity(c),
    ...sanitizeCompanion(c),
    ...sanitizeBag(c),
    ...sanitizeGuild(c),
    ...sanitizeQuests(c),
    ...sanitizeSupplies(c),
    ...sanitizeSettings(c),
    ...sanitizeWishlist(c),
    ...sanitizeFactions(c),
    ...sanitizeRaid(c),
    ...sanitizeLoot(c),
    ...sanitizeJournal(c),
    ...sanitizeRole(c),
    ...sanitizeProfessions(c),
    ...sanitizeCrafting(c),
    ...sanitizeSpells(c),
    ...sanitizeRares(c),
    ...sanitizeCombatState(c),
    // Added since the split: new sanitizers here, in alphabetical order.
    ...sanitizeArtisans(c),
    ...sanitizeBg(c),
    ...sanitizeCalendar(c),
    ...sanitizeDummy(c),
    ...sanitizeGoal(c),
    ...sanitizeHabit(c),
    ...sanitizeHonor(c),
    ...sanitizeHunterPet(c),
    ...sanitizeMapOrder(c),
    ...sanitizeMarks(c),
    ...sanitizeSpawns(c),
    ...sanitizeStart(c),
    ...sanitizeTalents(c),
    ...sanitizeTaxi(c),
    ...sanitizeOuting(c),
  };
}
