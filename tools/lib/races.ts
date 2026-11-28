/*
 * The client's ChrRaces ids to the game's race ids: base.json's `races` (the eight playable), and its `npcRaces` for the
 * goblin, which staffs the neutral towns (Booty Bay, Ratchet, Gadgetzan, Everlook) without being playable. The Classic
 * Era client has exactly these nine character races (ChrRaceXChrModel: the goblin's models are 17 and 18). The bake
 * (tools/bake-models) and the importer (tools/import-cmangos) both read it.
 */

export const RACE_OF_CHR: Readonly<Record<number, string>> = {
  1: 'humain', 2: 'orc', 3: 'nain', 4: 'elfe-de-la-nuit', 5: 'mort-vivant', 6: 'tauren', 7: 'gnome', 8: 'troll', 9: 'gobelin',
};

/** The reverse: a game race id to the client's ChrRaces id. */
export const CHR_OF_RACE: Readonly<Record<string, number>> = Object.fromEntries(Object.entries(RACE_OF_CHR).map(([k, v]) => [v, Number(k)]));
