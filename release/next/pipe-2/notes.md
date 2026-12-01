## Summary

- Every person has 0 to 2 professions from their name, crafts included; a member's craft skill is saved, rises with game time online at their `pace`, and is shown as text on members, trials, contacts and applicants, with a filter by profession.
- The hero orders crafts from guild members in the trade window's « Guilde » tab: his reagents, no fee, the member's own cast and cooldown, delivery at the next Town visit (the catch-up included); a recipe item is handed to a member who can learn it; « Suivre » keeps a recipe's reagents from the innkeeper's sale.
- Closes #2

## Decisions

- Answers of the Game Designer on the owner's behalf (autopilot of the batch `guild-life`, #166): 1a, 2a, 3a, 4a, 5 not now, 6 A + B. The owner's words of 10 Nov 2026 stand: « choosing his profession, level and improvement is also one that should be taken into account when promoting to a real guildmate ! » and « Keep both (Classic's own gates). But will be mitigated through the feature of guild crafting ».
- (Game Designer, autopilot, #2) Crafts come from a second hash of the name (35 / 45 / 20 % for none / one / two), cut to the slots the gatherers leave; `mateProfessions` is untouched.
- (Game Designer, autopilot, #2) The rise is 4 points an hour online at pace 1, capped by the level's rank: invented, flagged in `docs/design/balance.md`. A cast also gives Classic's skill-up draw.
- (Game Designer, autopilot, #2) The pace word shows from the recruit or the trial on, not on contacts and applicants (their pace is drawn at `joinGuild`; drawing it earlier would move every seed).
- (Game Designer, autopilot, #2) Anyone on the roster, trials included, takes an order; one `cast` / `ready` order per member, ten rows; orders belong to the hero; « Annuler » and a leaving member return the reagents (at once if they fit, else at the next Town visit).
- (Game Designer, autopilot, #2) « Suivre » (5 recipes) is needed so the innkeeper does not sell an order's reagents; a hero with no craft reaches the Guild tab; no per-recipe cap.
- The save fields go into v4 without a bump, with their own sanitizer (the owner's standing practice).

## Rejected

- A fee per order, a guild bank, a cap on orders per recipe, the player choosing a member's professions (reasons in `docs/design/decisions/professions-and-reputation.md`).

## Open

- The guild gearing itself (C): crafters dress guildmates slowly with no click, tuned against the `raid` blocks before and after on main's own run. To open as its own issue.
- A cap on orders per recipe, only if the measure shows the Arcanite gate gone: per-member cooldowns give ≈ 3.5 Arcanite Bars a week of game time per alchemist who knows the transmute (48 h), so a roster of 40 with ≈ 5 alchemists makes up to ≈ 17 a week against 3.5 for a lone hero, each needing the hero's Thorium Bar and Arcane Crystal. One number in `CONFIG.artisans` and one line in `orderBlock` would cap it.

## Measured

- Shares: the unit test over 2,000 names checks ≈ 52 % of people have at least one craft (0.4 × 0.65 with no gatherer plus 0.4 × 0.65 with one, none with two; the plan's 40-50 % was an arithmetic slip; ≈ 12 % per craft, ≈ 5 of each in a roster of 40).
- Rise: 4 points an hour online at pace 1, so a level-35 member goes from 175 to 300 in ≈ 31 h online; a member recruited at 60 starts at 300.
- Transmutes: ≈ 3.5 a week of game time per alchemist (arithmetic: the pilot places no order); the batch gate's blocks (`climb`, `guild`, `professions`, `reputation`) are expected to read as main's, and this run measured none.
