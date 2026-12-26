# Guild and people

Part of the design docs (docs/design.md).

## Decided

- **Renommée keeps its fractions (14 Dec 2026, #384, the owner's delegation).** A gain is no longer rounded, and never lifted to 1: the guild's total is kept to the hundredth (not the tenth: a 2.25 would drift, a kind factor gives 1.125), the player reads the whole part (`renownPoints`), a gain that does not move it prints no line. Arathi Basin (15 × 0.20 = 3) so pays more than Warsong Gulch (10 × 0.20 = 2) over time. A raid of 40 guild members still pays double the old flat pay (kept; read on the cut's raid block).

- The guild is built from encounters, in dungeons and in the zone, through group invitations for XP.
  Zone XP is reduced but the pace rises: a DPS is faster, a healer lasts longer without going back to the inn, a tank pulls two monsters and opens the elite quests.
  Monster XP is shared, quest XP is not; a partner stays 3 to 5 quests and can then be invited.
  Guild management stays at very few actions, to avoid the spreadsheet effect.
  21 Oct 2026 (the sharing rules were reworked on 26 Oct, see `xp-and-pace.md`).
  The journal's « Décisions actées » put it as « rôles utiles en zone grâce à la ressource vie/mana et au repos ».
  That wording is superseded: it described the fake combat, and since the real combat of 31 Oct (v56) a role matters through real threat, resources and healing.
- The guild starts empty and costs a start: recruits go first into a friends list (10 at most, `guild.friends`), which never queues for dungeons; the charter (10 silver, 5 signatures, that is 5 friends) opens the guild, whose members then take the group places.
  23 Oct 2026 (v21).
  (Superseded on 13 Nov 2026 by issue #77: no friends list, the recruits are the guild-to-be's future members, see below.)
- In groups, rolls and the loot log the hero is called « Toi », whatever his name.
  21 Oct 2026 (v6).
  Claude's choice at the creation screen (the name has 2 to 12 letters, with a die), never reversed (`ME`).
- Teammates have a race of the hero's faction ("one does not group with the other faction in Classic") and a sex, both drawn from their name's hash, so a name always has the same face, and nothing is saved.
  22 Oct 2026.
  Their party frame shows the race's face and the class medallion, names in the WoW class colours.
- Race / class pairs are Classic's (1.12), at creation and for teammates: classes a race cannot play are greyed with a bubble naming the races that can.
  23 Oct 2026 (v14).
- The shaman is a class (Horde's hybrid, as the paladin is the Alliance's); teammates only draw classes of the hero's faction.
  23 Oct 2026.
  Claude had proposed keeping the shaman for later.
- The default hero is a night elf druid.
  23 Oct 2026.
- Guild life (v30): members earn XP continuously while online, at a personal pace (0.6 to 1.4, drawn at recruitment and saved) on the game's climb curve, with no cap at the hero's level (only 60); shared runs and quests are a bonus.
  The companion has sessions too and leaves the zone group between two steps (« je dois y aller, à plus ! »).
  Reputation acts through loyalty: an hourly drift by rank (Ninja notoire -6, Douteux -3, Correct 0, Fiable +1, Exemplaire +2), a warning under 25, departure under 10 at a natural moment; a kick vote costs the present members' loyalty.
  Members do dungeons among themselves (about 25 % of online members busy once the guild is big); they are then unavailable for group places but count for the raid.
  24 Oct 2026.
  (Members above the dungeon's level still come: the owner reminded that in WoW a high level cancels the XP, so the rule of WoW dissuades: dungeon XP shared by level, and the queue first takes the members nearest the hero's level.)
- A passing partner does his own quests: one is done at each quest the hero hands in, otherwise one finishes by itself every 10 steps together; at the last he leaves with « Merci pour le coup de main ! » and can be invited to the guild.
  Why: since quests are done once, a zone with no quests left kept the partner stuck in the group for good.
  25 Oct 2026.
  « qu'ils finissent leurs propres quêtes ».
- Partial deaths in the zone: monsters hit the tank first, then damage dealers, then the healer, each with their own life; the one who falls is replaced by the next and the fight lengthens by the lost share.
  A fight won with someone down opens a resurrection phase: a living healer revives at 50 % in 10 s a body, one at a time (30 Nov 2026, issue #6; it was 1.5 s for all), otherwise the group waits for the ghost run. Since #618 the rez is the spell's own cast, mana and amounts (`combat.md`).
  The dead hero gets no XP for that fight but keeps the quest, and the loot waits on the body; the group is defeated only when nobody stands.
  25 Oct 2026 (v35).
  « Tank => DPS => Heal as priority with their own life […] if no Heal and you die, the group wait for the dead to come back to their corps as normal ».
- With the hero, a friend or member earns what the hero earns at his own level: XP of each monster killed (nothing for a monster grey to him), of each quest handed in, of each dungeon pack and boss (shared by level), and no solo climb in the meantime.
  Far from the hero, members still climb alone at their pace (and half a level per hour of absence).
  26 Oct 2026 (v37).
  « he shouldn't go faster than me or even continue gaining xp since he is over level of the mobs ».
  Replaces the "shared runs and quests stay a bonus" of 24 Oct.
- A monster grey to the highest member still standing gives half XP to the others, as in Classic (CMaNGOS `Group::RewardGroupAtKill`), in the zone as in a dungeon.
  26 Oct 2026.
  The owner: « yes ».
- Specialization (role) is chosen at creation and shown on the Character sheet; the finder still lets the player tick roles, but a role outside the specialization plays worse (gear counts x0.75 for the slot's role, no role bonus, +3 % wipe per fight, one inspection per run at most with a reproach, kick vote under 30 patience « mauvais rôle »).
  Changing specialization costs gold at the class trainer in town (1 gold, then 5, then +5 each time up to 50), like Classic's respec.
  27 Oct 2026 (v40).
  In a raid the hero always takes his specialization's place.
  (The inspection's chance follows the strangers' mastery and the level since 13 Nov 2026, issue #114, `dungeons-and-finder.md`.)
- Rerolls return: a real roster of heroes, each with his own progression; one guild per faction with its friends, shared by the faction's heroes (a recruit of the Alliance does not follow a Horde reroll); the finder reputation (`rep`) is shared per faction; zone-faction reputations stay per hero as in Classic.
  3 Nov 2026 (reverses the rejection of alts on 23 Oct 2026).
  The save moves to v5 (`groupe-aleatoire-v5`, a roster, `azeroth-idle-v5` since issue #89); a v4 save becomes a roster of one.
- Only the selected hero, the one who was in the world when leaving, catches up the absence; two heroes never idle in parallel and the shared guild is not caught up twice.
  3 Nov 2026.
- The dungeon set is the specialization's, not the class's: among the class's sets, the specialization aims first at those it takes in Need (rule of rolls, fit >= 0.75), inventing no set.
  3 Nov 2026.
  « a healer won't need what a dps needs (for druid, they would need intel vs strength) ».
  Consequence: the feral druid's set (5 pieces, all at Scholomance) is done in about 6 h against about 143 h for Wildheart: faithful to Classic but a shorter endgame.
  Answered (issue #18, #78 in the earlier repository): the two gaps, the druid's short set and the holy paladin on Lightforge, are met by the complements below.
- The Dungeon Set has « Compléments » (the Game Designer, autopilot of batch `raid-dungeon`, #18, 2026-11-30; on the owner's proposal of 2026-11-13: « no invented sets; the wishlist picks by the spec's stats for the slots the Dungeon Set doesn't serve »):
  - no invented set: Classic's own 55-60 dungeon blues (the dungeons the random queue offers a level-60 hero), picked by `roleFit`;
  - a slot the set leaves empty takes the best such blue; a set piece gives way only to a blue that fits the spec **strictly** better (a tie keeps the piece);
  - a slot with no such blue stays empty and is listed;
  - the hero only: a wishlist is the player's own farming goal, while the others' gear is generated (4 Nov 2026);
  - the owner's BiS lists, once given, become a test that records and does not gate.
  Set bonuses are not modelled by the sim, so a swap gives up nothing; a future set-bonus feature must look at it again.
- Strangers are real players: a unique name serving as identifier, generated equipment at the encounter with the same calculation as the hero, saved guild members find items in the background « like they were playing the game on their end »; names are 3 or 4 fantasy syllables end to end (about 5.9 million names).
  4 Nov 2026 (v93).
  Why: at equal level and different item level DPS barely differed in dungeons (a single multiplier; weapons ignored it); 144,000 names « would be past in a matter of days ».
  Purples come only from raids with the hero; members alone stop at what dungeons and the road give.
  The average strength of a stranger stays the mannequin's, with real differences around it.
  A real inspection window (right click), which reads and puts nothing on; Leroï stays one person who can be met again; a recruit keeps his level instead of being brought near the hero's.
  « when you encounter a player he is unique ».
- Competing guilds: not every encountered player can be recruited; the share in a guild depends on the hero's level (15 % at 1, 65 % at 60), the guild is deduced from the name (no draw, no save), « <{guildname}> » shows on the floating name and profile (green for the hero's own members), a player in a guild groups like the others but cannot be recruited, even as a friend before the charter.
  5 Nov 2026 (v96).
  « every player you encounter is able to be recruited, it's not the case in real life ».
- Every person has a Mastery (`mastery`, « Maîtrise » on screen; `skill` is the professions), derived from the name's hash, never from a stream; 50 plays as before, and it weighs on damage and healing as a percentage, zero at 50; the hero has one like everybody and it rises with the bosses fought, for him as for present members and friends.
  The pro's group bonus (+11 % damage for all) is gone: a pro is simply a better player.
  6 Nov 2026 (v104).
  « Yes, same rule ».
- Each person carries behaviour tags (26 in all: the old 9, the 4 requested (Noob, Pro, Tryharder, Slacker, Ragequiter…), 13 proposed), with no real-world archetypes; a member keeps all his tags, good and bad, and plays them in guild dungeons; each tag has a one-line rule (`tagLines`) shown in a tooltip wherever it appears.
  6-7 Nov 2026.
- The guild has a Renown (« Renommée », apart from the finder reputation), earned in a dungeon with 4 of 5 from the guild and in raids, which decides who accepts to join; it falls a little after a failed guild dungeon or raid and when a member leaves angry; a recruit waits for a renown rank (« Respectée » for a pro), even a friend before the charter.
  6-7 Nov 2026.
- Everyone has two Maîtrises, a PvE one (today's, unchanged) and a PvP one, read wherever players fight players; each is found out, and grows, by playing its kind of event, and the hero follows the same rule.
  The PvP one starts from the name's hash, drawn independently, so someone good at both is rare; a person is PvP-minded, PvE-minded or hybrid by the higher of the two, with no separate orientation and no flat value lowering either.
  4 Dec 2026 (issue #238, to build).
  « they just have one better than the other, but the two can grow on their own. This way there wouldn't be like a flat value that lowers one or the other. »
- A guild has a kind, PvP, PvE or hybrid, which is its members': « having more PvP player in your guild makes you have a PvP guild ».
  A PvP event pays renown to any guild, more to a PvP guild; a raid pays more renown to a PvE guild than to a PvP one.
  Renown never helps to win a match: « It rather allow you to access better and more involved guild members that are aimed at PvP events ». The rank's ceiling: see the #276 entry below.
  As built (#244, the plan's picks, to be approved): the lean is the mean mind of the hero and the titularised members, the pay continuous (JcE gains × `min(1, 1.5 − s)`, JcJ × `min(1, 0.5 + s)`), a battleground won with the hero and 4 titularised members on the team pays 10 × the JcJ factor, a lost one nothing (as in Classic) and leaving one with those seats −3, no cap on the battleground's pay (the rates are measured and left to the owner). The ceiling's Maîtrise was changed by #276 (below); the pay moves for no guild up to an even lean.
  **Decided (the owner, 2026-12-12, issue #276):** the rank's ceiling reads the Maîtrise the guild leans to (`admissionMastery`: `guildKind` of the lean, edges 1/3 and 2/3): the JcE one for a JcE guild, the JcJ one for a JcJ guild, the better of the two for a hybrid guild, and the hero's own lean while no member is past trial. It replaces the better-Maîtrise rule of #244: measured in #274, that rule cut a new guild's recruiting by 30 to 40 % (4.50 to 2.67 recruits in the `guild` block's first 3 hours), and a JcE hero's new guild now recruits as before #244. The rest of #244's picks stand.
  Rejected: the JcE Maîtrise alone (as before #244), because it undoes the owner's 4 Dec words that renown gives access to PvP-minded members; the inline 0.4 / 0.6 edges (`guildKind`'s are the pay's own reading of the lean); « the better of the two until a member is past trial » for a brand-new guild.
  Accepted effect: a JcJ guild admits a JcE expert who is a JcJ beginner, and the hybrid band (lean 1/3 to 2/3) is where both Maîtrises are gated.
  **Decided (the owner, 2026-12-13, issue #354)**, on the rates #346 measured (a JcJ guild of 20 at 60: 16.2 Renommée an hour at Arathi Basin, 10.2 at Warsong Gulch; a JcE one 0, having won 0 of 24 matches): « Keep the flat win », a battleground won pays the same Renommée at every battleground (`CONFIG.guild.renown.bgWin`), as Classic's marks and win honor are flat per match; « Wanted, leave it », a JcE guild earning nothing from battlegrounds is the kinds set apart on purpose; « Measure dungeons first », no number of it moves before the balance report holds a fair guild dungeon figure to set beside it (issue #358).
  Rejected (#354): a win paid by the match's length, or a value per battleground.
  **Decided (the owner, 2026-12-13, issue #363)**, on the measure #358 added (16 seeds: a JcE guild of 20 at 60 earns 3.5 Renommée an hour from random dungeons, a JcJ one 17.7 at Arathi Basin and 14.5 at Warsong Gulch): a JcJ guild's battlegrounds and a JcE guild's dungeons should pay about the same Renommée an hour. Then, his words: « since it's a bigger scale battleground AV also should give more reputation since Renomée is based on the number of your guild that participate in the event (raid or battleground) »; told that nothing is counted per member today (a flat pay past a seats threshold), he chose « By members, raids and dungeons too »: Renommée is paid by the number of guild members taking part, one rule for dungeons, raids and battlegrounds (issue #367, to build), and the equal pace is reached by that rule's numbers. A battleground that pays less Renommée an hour is acceptable: « each specific battleground give it's own reputation to obtain gear specific items, so even if it's not "worth" the Renommée, it might be worth for the token/reputation ».
  Rejected (#363): leaving the rates as measured; lowering `bgWin` alone to about 3 (first chosen, replaced by the per-member rule the same day); raising the dungeon run; a win value per battleground.
  **Decided (the owner, 2026-12-13, issue #367):** « by members, raids and dungeons too »: `CONFIG.guild.renown` pays a rate per titularised member present (`dungeonPer` 2.5, `raidBossPer` 0.4, `raidClearPer` 2, `bgWinPer` 0.20 since #384), and #363's target is reached by these numbers, not by lowering one flat win. As built: the hero counts; the floors stay (`dungeonSeats`, `bgSeats`); a raid pays per guild member with no floor (strangers not counted); a ten-seat dungeon counts its other guild seats; one rounding after the kind factor; the rank thresholds are left as they are (the re-read is in `docs/design/balance.md`). Old saves keep their total, no migration.
  4 Dec 2026 (issue #244).
- Mastery is hidden for everyone but the hero: contacts, candidates, strangers and members (« adding them, revealing, then kicking is bad and kind of a trick »).
  Every recruit enters « À l'essai » (Classic's Initiate) and is then made titular or rejected, one single recruitment path; a trial is a member in everything (roster place, loyalty, gear, companion, guild places, raid night).
  A common « Évaluer » button on any member reveals his mastery by playing with him (4 at a time, the group of five less the hero; knowledge 0-100 rises only with the hero: 1.5 per minute on the road, +10 per dungeon boss, +20 per raid boss, half on a wipe; shown by tiers: `?`, the word (25), a 15-wide range not centred (60), the number (100)).
  7 Nov 2026 (v105-v106).
  « all "Maitrise" should be hidden, even for candidates »; « wouldn't it make it easier to have one common button to reveal the mastery ? »
  Contacts and candidates announce their level by a phrase, never a number (some over- or under-state it: a booster by two tiers, a noob, toxic or tryhard by one, a prudent or casual under by one; the others are frank 70 % of the time).
  Kicking too often costs renown (5, 10, 20 then 40 by recent kicks, -1 per 12 h of play; free once a behaviour tag (ninja, greedy, toxic, ragequit, quitter, AFK, Leeroy) has been seen, never for a noob): « I'd rather have people invest in low Maîtrise than just kick and recruit ».
  Training waits for the evaluation, costs gold and absence time « for the moment, but maybe move to ingame $$ that could be gained and spent to "buys" addons, training ect... ».
  (Training is allowed from the range, insight 60, since 13 Nov 2026, issue #76, see below; it stays in gold, issue #18, `economy.md`.)
  A trial that is rejected costs nothing and is forgotten; a titular gains 10 loyalty.
  (Since 15 Nov 2026 a rejected trial is kept in « Anciens membres » and can be invited again, issue #76, see below.)
- In a dungeon, as in Classic, one enters with the group one is in: nobody joins if he was not in the group before the registration, so a trial comes as a member, by the companion and the guild places.
  7 Nov 2026.
  A conscious exception to the idea rejected as « Groupes constitués dans le finder », which guild places had already bent.
- Racial traits become Classic's real racials.
  10 Nov 2026 (issue #19, to build).
  « Let's change them to Classic's real racials since we use real Classic sumulation ».
- The trial and the evaluation: the evaluation speeds and the kick scale (`guild.audit`, `guild.kick`) are kept, changed only if they feel wrong in play; a rejected trial can be re-invited when met again (the person stays in the world); training is allowed from the range (insight 60), no longer only at full knowledge; road partners' tags act wherever they make sense, not only in dungeons (an « afk » partner idles on the road, a « leeroy » pulls early, a « ninja » rolls need on loot they don't need).
  13 Nov 2026 (issue #76, to build).
  As built, 15 Nov 2026 (the owner: « OK with the recommendations »): a stranger who isn't recruited is never met again, so a rejected trial goes to a « former members » list of the guild (« Anciens membres », 10 at most, their note and evaluation kept), from which « Réinviter à l'essai » asks them again by a contact's path (the renown gate, then a yes at the recruit chance); a recruit removed before the charter goes there too.
  Training from the range: while only the range is known, the price and the gain are reckoned at the range's middle (« environ »), and the return line says the mastery rose without its number, so neither gives the hidden value away.
  Road partners' tags: afk, leeroy and ninja already acted on the road (the road's incidents and Group Loot); the others join where the road has the moment: greedy and generous in the road's roll, ragequit after a lost Need, tryhard, quitter (at its own chance) and toxic when the group falls, the under-geared tank as a road incident.
  The companion follows the same tag rules on the road (issue #33): tryhard, quitter (a tank) and ragequit leave the zone group at `memberLeaveK` of the lever, lose `leaveRunLoyalty` and no renown, and sulk `roadSulkMs` (15 min of game time, a fixed design number with no draw, saved on the member, counted down while away) off the road group only: still online for the queue, their own dungeons and the raid. 30 Nov 2026 (issue #33): the owner accepts every recommendation.
- No friends list any more: the game focuses on guildmates. A good teammate is recruited straight into the guild-to-be: before the charter the recruits are its future members (they sign it, as friends do today), shown in the guild window, and the founding titularises them; a player of another guild stays unrecruitable.
  What « friend » carries moves to the recruits or goes: the evaluation (#76) applies to members and recruits; the roster sides' shared `friends` (`RosterV5`) goes, with its sanitizer.
  The share of players in a guild (15 % at 1 → 65 % at 60) is kept; the other guilds' own life (poaching, ranking) waits in #120.
  13 Nov 2026 (issue #77, to build).
  « All advice. But I think we should remove the notion of friend list, and rather just focus on Guild mates ».
  Supersedes the friends list (23 Oct 2026) and « even as a friend before the charter » (5 and 7 Nov 2026).
  As built, 15 Nov 2026: one list, the guild's members, before and after the charter (the cap before it is the first tier's 10); recruits never queue nor raid before the founding; the save's `friends` is dropped without a version bump (dev saves are disposable).
- The guild window, 13 Nov 2026 (issue #75, every point as advised): a « Masquer hors ligne » filter, remembered (per hero, in the settings); one free-text note per member (Classic's public and officer notes in one, 31 characters), saved with the guild and shown in their pane; a stranger's profile (the member's pane: class, mastery as the hero may read it, tags, gear score) from the party frame's unit menu, « Profil » beside « Inspecter »; the guild window no longer covers the party frames; a stranger's mastery (what the hero can read: « ? » and what they say of themselves) in their frame's tooltip and in that pane.
- The other guilds' own life (issue #25, the Game Designer on the owner's behalf, autopilot; the planner's choices after it): a weekly ranking and poaching, both a departure from Classic (it has neither), with invented numbers (`CONFIG.rivals`). The pilot talks to a courted member only when +10 loyalty reaches the end bar, so it never pays for a lost cause.
  The autopilot's answers: both halves are built; « Lui parler » gives +10 loyalty for 5 po; the hero's count is the real count of distinct raid bosses killed; the rivals' clock is the weeks since the hero's guild was founded; the suggested pace; no flag for « Première »; the courtship is saved and played while away (at most one per catch-up, with a summary line, the pilot talking); no tag on a poached member.
  The plan's choices: the fields live on the guild (`courtship` is one record, since one runs at a time), with one helper sanitizer; poaching draws on its own stream `rng.rivals`, forked last; a rival at place `i` kills `top / (1 + i / mid)` bosses a week with a ±15 % jitter from its name's hash, never fewer as weeks pass; « Le laisser » is cut (the timer already ends it); a rival has no member count (no rule backs it); a tie ranks by the earlier week, then a rival first; the end bar is `max(leaveBelow, leaveFloor)`, so a `loyal` member is never courted.
  Rivals have no attunement, no members and no doors: what they kill is flavour, and the hero never courts theirs (an asymmetry kept as flavour).
- Two Maîtrises, JcE and JcJ, 4 Dec 2026 (issue #238, the owner: « maybe it would make sense to have each non-player both mastery, so both in PvP and PvE, and they just have one better than the other, but the two can grow on their own. This way there wouldn't be like a flat value that lowers one or the other. They can both grow at the same time by doing specific events. » and « having people that do PvP and PvE and are proficient in both is quite rare, so it's good »): the JcE one is today's (the raids' balance does not move), the JcJ one starts from the name's hash drawn independently, the hero follows the same rule.
  The plan's choices: (1) the tags move the JcE one only; (2) « hybride » when both reach « bon » (65), else the higher, a tie reading JcE; (3) no PvP claim until #240; (4) one « Évaluer » button and the same four slots; (5) +0.1 × (100 − JcJ) / 50 and +10 % of evaluation per road PvP fight, half on a loss, nothing when every enemy is gray (both in config, invented); (6) the roster's column stays the JcE one.
  **The slot rule** (a departure from the spec's « on until both are known », to be approved): the slot frees at JcE 100 as before and the JcJ evaluation goes on without it for a member under evaluation or whose JcE is known, since the road gives about 1.5 PvP steps an hour and none in a raid or dungeon, so a held slot would stay held for ever.
  Training takes a kind (the price reads the value trained); « Entraîner » moved from the foot strip to the pane's « Entraînement » block.

## Rejected

- Two characters levelling in the zone from the start.
  Why: in the zone the hero is alone; the companion only arrives as the reward of a recruitment. 20 Oct 2026.
- Starting with 5 characters.
  Why: see the cardinal rule of a single hero. 20 Oct 2026.
- Fixing, on load, saves whose race/class pair is impossible (keep the class, change the race).
  Why: nothing is online, losing them does not matter. 23 Oct 2026.
- Refusing guild members too high for a dungeon.
  Why: the owner prefers WoW's rule, XP shared by level. 24 Oct 2026.
- A direct chance to leave at bad reputation ranks.
  Why: loyalty drifts with the rank and makes them leave under 10. 24 Oct 2026.
- Classic's monthly decrease of the respec price.
  Why: it would need a real date, like the raid week. 27 Oct 2026.
- Granting purples to guild members outside the raids with the hero (a small share of real raid loot each week at 60).
  Rejected 4 Nov 2026: the owner reserves them to raids with him.
- Showing members' mastery (or a candidate's) as a number.
  Why: hidden, revealed by playing together; kicking and recruiting must not be a trick. 7 Nov 2026.
- A pro's group bonus of +11 % damage.
  Why: a pro is a better player. 6 Nov 2026.
- The guild's kind as a straight line of the lean, a share of the team instead of a seat count, a cost for a lost battleground (#244).
  Why: a threshold one recruit flips is the opposite of the decided « more PvP players make a PvP guild »; a loss costs nothing in Classic; a seat count is how the dungeon's already works.
- A flat penalty on one Maîtrise for the other, or an orientation field (PvP-minded / PvE-minded as stored data).
  Why: the owner wants two independent values that grow on their own; the mind is read from which is higher. 4 Dec 2026 (#238).
- One evaluation slot held until both Maîtrises are known.
  Why: the PvP half needs fights the road gives about 1.5 of an hour, so the slot would never free. 4 Dec 2026 (#238).
- No more invitations in a zone with no quests left, to free a stuck partner.
  Why: a partner who arrived when one quest was left, or who saw an abandoned one, stayed stuck anyway; he finishes his own quests instead. 25 Oct 2026.
