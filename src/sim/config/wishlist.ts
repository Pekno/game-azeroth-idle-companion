/**
 * The wishlist (« Liste de souhaits », sim/wishlist.ts; the endgame's first pillar): at most `max` items. The finder
 * stars the dungeons whose bosses or packs drop one, with its chance per run; with « Préférer ma liste de souhaits »
 * the random dungeon is one of those when there is one; the roll policies Need a wished item whatever its score, at no
 * patience cost; a wished item the hero gets leaves the list.
 */
export const wishlist = { max: 10 } as const;
