/**
 * The Forge, at the Town: its price is Classic's (scale.ts itemRepairCost, from the client's DurabilityCosts and
 * DurabilityQuality). The HUD warns under `warnBelow` average durability, or with a broken item; with « Réparer
 * automatiquement », an item under the hero's `wornBelow` (« équipement < », CONFIG.zone.route.wornBelow, 25 % by default; 0 is off) sends the group home to the Forge once the gold can pay (dungeon after
 * dungeon, the nights at the Town are skipped). A broke hero (broken gear and nothing to pay the Forge: zone.ts poor) goes
 * `poorLevels` levels down for an easier zone (issue #66).
 */
export const repair = { warnBelow: 0.2, poorLevels: 5 } as const;
