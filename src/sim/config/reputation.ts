/**
 * The zones' reputation factions (the endgame's second pillar, sim/reputation.ts; distinct from CONFIG.rep, the hero's
 * standing with strangers). A zone may belong to a faction for each side (ZoneDef.factions): a quest gives each faction it
 * rewards its own reputation (QuestDef.rep: Classic's), ;
 * a kill gives the zone's `kill` × the level gap's XP factor (a gray monster none), × `special` for a rare step's monster or an
 * elite; all × Diplomacy (the human racial). Points from 0, the genre's ladder (`ranks`, from `min` up), `max` at most.
 * Tuned on the world at 60 (a druid in greens, a 55-60 zone
 * with a faction: tools/balance.ts): ≈ 2 400 points an hour, Honoré in ≈ 4 h, Révéré in ≈ 9 h, Exalté in ≈ 18 h.
 * The faction's emissary at the Town sells by rank (`goods`), at the hero's reputation rank price (rep.ts pricedFor):
 * its tabard (cosmetic), and at Exalté the stables' epic mount at −CONFIG.mount.discount.
 * A dungeon's or raid's kills pay the dump's own reputation (creature_onkill_reputation, sim/run.ts win) unsplit to the hero, up to each
 * creature's rank cap; the emissary also takes the repeatable quests' items for reputation (`turnIn`, sim/turnin.ts).
 * `attune`: the raids whose door asks a standing and gold at the faction's emissary (sim/attunement.ts), keyed by raid. Classic's
 * Naxxramas: Honored with the Argent Dawn, then the attunement quests (9121-9123): 60 po at Honored, 30 po at Revered, free at Exalted.
 * Their item costs (Arcane Crystal, Nexus Crystal, Righteous Orb) are left out on purpose: the Nexus Crystal is disenchant-only
 * and the game has no Auction House. A raid without an entry here has no door of this kind (see `questDoors`).
 */
import { tr } from '../../i18n/index.ts';
export const reputation = {
  kill: 5,
  special: 3,
  max: 42_999,
  ranks: [
    { id: 'neutre', min: 0, name: tr('Neutre') },
    { id: 'amical', min: 3_000, name: tr('Amical') },
    { id: 'honore', min: 9_000, name: tr('Honoré') },
    { id: 'revere', min: 21_000, name: tr('Révéré') },
    { id: 'exalte', min: 42_000, name: tr('Exalté') },
  ],
  goods: { tabard: 'amical', discount: 'exalte' },
  prices: { tabard: 10_000 },
  /**
   * Argent Dawn's food (World.factionGoods: Blessed Sunfruit, Juice and Enriched Manna Biscuit): the dump's BuyPrice is for a stack of
   * BuyCount (5, item_template), which the world file does not record for these goods, so the lot is here, by item. The emissary sells
   * the lot at that price, through the reputation rank's rate; the stack of 20 is the item's.
   */
  lots: { 'item:13810': 5, 'item:13813': 5, 'item:13724': 5 } as Readonly<Record<string, number>>,
  /** At the level cap the materials a turn-in asks are kept: the first `keepStacks` stacks of each in the bag (sim/turnin.ts keptMaterial); the rest is junk as before. */
  turnIn: { keepStacks: 3 },
  attune: {
    'raid:533': { faction: 'faction:529', rank: 'honore', price: { honore: 600_000, revere: 300_000, exalte: 0 } },
  } as Readonly<Record<string, { faction: string; rank: 'amical' | 'honore' | 'revere' | 'exalte'; price: Readonly<Record<'honore' | 'revere' | 'exalte', number>> }>>,
  /**
   * `questDoors`: the raids whose door is Classic's access quest, read from the hero's boss kills (`player.bossKills`; sim/attunement.ts),
   * keyed by raid then by side: the quest shown, and the bosses whose kills it asks (npc ids, in a dungeon of the world). The key items
   * (Core Fragment, Drakefire Amulet, Blackhand's Command) are not in the world, and the escorts, scripted events and the Horde's
   * Test of Skulls dragons can't be played: only the bosses are kept. Zul'Gurub and Ahn'Qiraj have no door (level 50 in the dump);
   * Naxxramas keeps `attune`.
   */
  questDoors: {
    'raid:409': {
      alliance: { quest: tr('Harmonisation avec le Cœur du Magma'), steps: [{ inst: 'dungeon:230', boss: 'npc:9156' }] },
      horde: { quest: tr('Harmonisation avec le Cœur du Magma'), steps: [{ inst: 'dungeon:230', boss: 'npc:9156' }] },
    },
    'raid:469': {
      alliance: { quest: tr('Les instructions de Main-noire'), steps: [{ inst: 'dungeon:229:2', boss: 'npc:10363' }] },
      horde: { quest: tr('Les instructions de Main-noire'), steps: [{ inst: 'dungeon:229:2', boss: 'npc:10363' }] },
    },
    'raid:249': {
      alliance: {
        quest: tr('Amulette drakefeu'),
        steps: [{ inst: 'dungeon:230', boss: 'npc:9033' }, { inst: 'dungeon:230', boss: 'npc:8983' }, { inst: 'dungeon:229:2', boss: 'npc:10363' }],
      },
      horde: {
        quest: tr('Le sang du champion des dragons noirs'),
        steps: [
          { inst: 'dungeon:229:1', boss: 'npc:9196' },
          { inst: 'dungeon:229:1', boss: 'npc:9237' },
          { inst: 'dungeon:229:1', boss: 'npc:9568' },
          { inst: 'dungeon:229:2', boss: 'npc:10429' },
          { inst: 'dungeon:229:2', boss: 'npc:10363' },
        ],
      },
    },
  } as Readonly<Record<string, Readonly<Record<string, { quest: string; steps: ReadonlyArray<{ inst: string; boss: string }> }>>>>,
} as const;
