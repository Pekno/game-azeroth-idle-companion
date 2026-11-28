import { NPC_VARIANTS, type NpcRole } from '../../src/assets/npc-sheets.ts';

/*
 * What the game's people wear, hand-picked (src/assets/npc-sheets.ts lists the roles): one outfit per role and variant,
 * in wow.export's slots (1 head, 3 shoulders, 4 shirt, 5 chest, 6 belt, 7 legs, 8 feet, 10 hands, 15 back, 16 main hand,
 * 17 off hand, 19 tabard). Every id was checked against local/client/Item.csv (InventoryType → slot, SLOT_OF_TYPE of
 * characters.ts) and named from ItemSparse.csv. A side override (`alliance`, `horde`) is merged over `equipment`; a
 * goblin is neutral and wears `equipment` alone. `npm run bake:characters -- --npcs` copies them into npcs.json.
 */

export interface Outfit {
  equipment: Record<string, number>;
  alliance?: Record<string, number>;
  horde?: Record<string, number>;
}

/** A villager's plain clothes: Brown Linen Vest, Ragged Leather Pants, Walking Boots. */
const VILLAGER = { 5: 2568, 7: 1366, 8: 4660 };

export const OUTFITS: Record<NpcRole, Outfit[]> = {
  innkeeper: [{ equipment: { ...VILLAGER, 16: 2703 /* Monster - Item, Tankard Wooden */ } }],
  blacksmith: [{ equipment: { 5: 6226 /* Bloody Apron */, 7: 1366 /* Ragged Leather Pants */, 8: 2467 /* Studded Boots */, 10: 2469 /* Studded Gloves */, 16: 5956 /* Blacksmith Hammer */ } }],
  registrar: [{ equipment: { 1: 10111 /* Wanderer's Hat */, 5: 6140 /* Apprentice's Robe */, 17: 12743 /* Monster - Item, Book - Brown Offhand */ } }],
  emissary: [{
    equipment: { 5: 2957 /* Journeyman's Vest */, 7: 2958 /* Journeyman's Pants */, 8: 2959 /* Journeyman's Boots */, 15: 4662 /* Journeyman's Cloak */, 19: 5976 /* Guild Tabard */ },
    alliance: { 19: 15198 /* Knight's Colors: the Tabard of Stormwind (11364) has no appearance in the client */ },
    horde: { 19: 15199 /* Stone Guard's Herald */ },
  }],
  stableMaster: [{
    equipment: { 3: 15116 /* Rigid Shoulders */, 5: 3585 /* Camouflaged Tunic */, 6: 15110 /* Rigid Belt */, 7: 798 /* Rough Leather Pants */, 8: 796 /* Rough Leather Boots */, 16: 3362 /* Monster - Item, Broom */ },
  }],
  flightMaster: [{
    // Dungar Longdrink's kit (Stormwind) for the alliance and by default; Doras' (Orgrimmar) for the horde.
    equipment: { 1: 9653 /* Speedy Racer Goggles */, 5: 2957 /* Journeyman's Vest */, 6: 9687 /* Grappler's Belt */, 7: 4108 /* Panther Hunter Leggings */, 8: 2467 /* Studded Boots */, 10: 2469 /* Studded Gloves */ },
    horde: {
      1: 0, 3: 15019 /* Lupine Mantle */, 5: 3943 /* Crochet Vest */, 6: 15302 /* Grizzly Belt */, 7: 15303 /* Grizzly Pants */,
      8: 14599 /* Warden's Footpads */, 10: 18744 /* Plaguebat Fur Gloves */,
    },
  }],
  questGiver: [
    // 1: a townsperson.
    { equipment: { ...VILLAGER } },
    // 2: a well-off townsperson, Citizen Wilkes' (entry 2449, `--outfit-of`) clothes and Apprentice Soren's (1354) shirt and vest.
    { equipment: { 4: 859 /* Fine Cloth Shirt */, 5: 10553 /* Foreman Vest */, 6: 7476 /* Regal Sash */, 7: 7469 /* Regal Leggings */, 8: 7472 /* Regal Boots */ } },
    // 3: a rougher one, Brother Sammuel's kit (entry 925).
    { equipment: { 5: 3999 /* Laminated Scale Armor */, 6: 5975 /* Ruffian Belt */, 7: 1423 /* Worn Leather Pants */, 8: 3993 /* Laminated Scale Boots */ } },
  ],
  escortee: [{ equipment: { ...VILLAGER, 17: 13609 /* Monster - Item, Lantern - Round Offhand */ } }],
  // Someone who gathers for a living: a leather vest, plain trousers and boots, a mining pick in hand.
  professionTrainer: [{ equipment: { 5: 799 /* Rough Leather Vest */, 7: 7280 /* Rugged Leather Pants */, 8: 796 /* Rough Leather Boots */, 16: 2901 /* Mining Pick */ } }],
  // A general goods vendor: Drake Lindgren's (entry 1250, « General & Trade Supplies », `--outfit-of`) shirt, belt, trousers and boots,
  // under a Canvas Vest (the dump gives him a vest that no item of the client shows), and the brown bag in hand that the General
  // Goods vendors (Malygen 2803, Sarah Raycroft 3541, Mrs. Winters 2134…) carry.
  merchant: [{
    equipment: { 4: 3342 /* Captain Sander's Shirt */, 5: 1770 /* Canvas Vest */, 6: 3376 /* Canvas Belt */, 7: 3834 /* Sturdy Cloth Trousers */, 8: 4660 /* Walking Boots */, 16: 12744 /* Monster - Item, Bag - Brown */ },
  }],
};

for (const role of Object.keys(OUTFITS) as NpcRole[]) {
  if (OUTFITS[role].length !== NPC_VARIANTS[role]) throw new Error(`${role}: ${OUTFITS[role].length} outfits for ${NPC_VARIANTS[role]} variants`);
}

/** The outfit of a role's variant (1-based) for a side: the override merged over `equipment` (an item 0 leaves the slot bare). */
export function outfitOf(role: NpcRole, variant: number, side: 'alliance' | 'horde' | null): Record<string, number> {
  const outfit = OUTFITS[role][variant - 1];
  if (!outfit) throw new Error(`${role}: no variant ${variant}`);
  const merged: Record<string, number> = { ...outfit.equipment, ...(side ? outfit[side] : undefined) };
  for (const [slot, id] of Object.entries(merged)) if (!id) delete merged[slot];
  return merged;
}
