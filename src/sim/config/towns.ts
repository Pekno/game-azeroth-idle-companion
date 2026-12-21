/**
 * The towns (sim/towns.ts, issue #502): a town is an inn or a flight master's camp, with the people who stand in it.
 * `peopleYd`: a person belongs to a town when they stand within 150 yards of its anchor (measured around the 45 innkeepers: Razor Hill's repairers,
 * trainers and stable master, Goldshire's six class trainers all stand inside it). `joinYd`: a flight master within 250 yards of an innkeeper is that inn's
 * town, not one of its own (the dump puts the masters of Lakeshire, Theramore and Ratchet 185 to 225 yards from their innkeeper).
 *
 * `quartermasterStops` (issue #516, sim/emissary.ts): where a faction's quartermaster stands on a dungeon's or a raid's route, by instance id then the person's creature entry: the route node
 * `[x, y, f]` (the layout's frame, the floor `f`) nearest his place, found by the importer's own projection (the client's UiMap rectangles, `tools/dungeon-maps/floors.ts` `onPicture`, over the
 * place `Person.at` gives in yards), among the floors whose rectangle holds it (the ground's height is not in the world: the floor whose node is nearest). The page opens once the run has walked to that node.
 * Blackrock Depths' Lokhtos Darkbargainer: the Shadowforge City floor's node of Plugger Spazzring (5 units away; Lord Incendius' on the Detention Block's is 18). Dire Maul's Knot Thimblejack stands in
 * the North wing's Gordok Commons (his place is outside the East and West wings' pictures: no stop, his page never opens there). The Temple of Ahn'Qiraj's Kandrostrasz: the Temple Gates' second node (6 units;
 * the Hive Undergrounds' node 9 is nearer on the picture, but the Temple is entered by the Gates). A test checks each is a node of its instance's route.
 */
export const towns = {
  peopleYd: 150,
  joinYd: 250,
  quartermasterStops: {
    'dungeon:230': { 12944: [149.4, 121.7, 1] },
    'dungeon:429:3': { 14338: [81.6, 111.4, 0] },
    'raid:531': { 15503: [183.1, 136.1, 1] },
  } as Readonly<Record<string, Readonly<Record<number, readonly [number, number, number]>>>>,
} as const;
