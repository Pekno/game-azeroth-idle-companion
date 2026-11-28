/*
 * The talent window's pictures, by id in client.json's `art` section (the pixelizer writes them, tools/lib/ui-spec.ts says where each
 * comes from; the UI asks for them by these ids and a missing one is an error, never a stand-in).
 * - `talentBg:<bg>`: a tree's background (TalentTab.bg), one per tab of the world.
 * - `talentRank`: the border round a rank's number, at a talent's lower right.
 * - `talentArrow:<down|left|right>[:off]`: the arrow that ends a branch on a talent that needs another (it points into the talent: from above
 *   `down`, from its left `right`, from its right `left`); `:off` is the grey one, while the prerequisite is not yet at its last rank.
 * - `talentBranch:<name>[:off]`: the pieces of the lines between talents, one cell each, gold when lit, `:off` grey.
 */

/** The branch pieces' names, the client's (TalentFrame's TALENT_BRANCH_TEXTURECOORDS). */
export const TALENT_BRANCHES = ['down', 'up', 'left', 'right', 'topright', 'topleft', 'tup', 'tdown'] as const;
export type TalentBranch = (typeof TALENT_BRANCHES)[number];
/** The arrows' directions. */
export const TALENT_ARROWS = ['down', 'left', 'right'] as const;
export type TalentArrow = (typeof TALENT_ARROWS)[number];

export const TALENT_RANK_ID = 'talentRank';
export const talentBgId = (bg: string): string => `talentBg:${bg}`;
export const talentArrowId = (dir: TalentArrow, lit = true): string => `talentArrow:${dir}${lit ? '' : ':off'}`;
export const talentBranchId = (name: TalentBranch, lit = true): string => `talentBranch:${name}${lit ? '' : ':off'}`;

/** Every talent picture the world does not decide: the rank border, the arrows and the branches, lit and grey. */
export const TALENT_ART_IDS: readonly string[] = [
  TALENT_RANK_ID,
  ...TALENT_ARROWS.flatMap((d) => [talentArrowId(d), talentArrowId(d, false)]),
  ...TALENT_BRANCHES.flatMap((b) => [talentBranchId(b), talentBranchId(b, false)]),
];
