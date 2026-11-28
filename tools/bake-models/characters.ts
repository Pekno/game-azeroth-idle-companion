import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTable, type Table } from '../lib/item-icons.ts';
import { BASE } from '../../src/content/index.ts';
import { NPC_ROLES, NPC_VARIANTS, npcRaceIds, npcSheetKeys, type NpcRole } from '../../src/assets/npc-sheets.ts';
import { CHR_OF_RACE, RACE_OF_CHR } from '../lib/races.ts';
import { applyRules, completeChoices, defaultChoices } from './looks.ts';
import { outfitOf } from './npc-outfits.ts';
import type { CharacterData } from './wowexport.ts';

/*
 * `npm run bake:characters`: the heroes to bake, one per Classic race × class × gender, in tools/bake-models/heroes.json
 * (committed: the workshop edits each one's look). A missing hero is added dressed in the class's starting outfit and
 * holding its weapon, with the model's default face and hair; one already there is never overwritten. The outfits are
 * the client's own (CharStartOutfit), the models its race × sex table (ChrRaceXChrModel), the slots wow.export's
 * (EquipmentSlots.js: an item type to a slot). The default-look rules (looks.ts: a troll's hair and tusks) fill every
 * unedited look, the heroes' and the NPCs'.
 *
 * Flags: `--only <key>` (a hero, or with `--npcs` an NPC key); `--out <dir>` also writes them as wow.export saved
 * characters there (its « My Characters » folder, `~/wow.export/My Characters`), named `<key>-<id>.json`, to open in
 * its own UI; `--npcs` fills tools/bake-models/npcs.json, the game's people (src/assets/npc-sheets.ts: a role × race ×
 * gender key each, 216 with the nine character races), from the hand-picked outfits (npc-outfits.ts) and a varied
 * default look, never overwriting an entry (`--force` rewrites the named keys from the table);
 * `--outfit-of <creature entry>` prints a game NPC's kit as wow.export equipment JSON (to pick outfits from real ones).
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT = join(ROOT, 'local/client');
export const HEROES_FILE = join(dirname(fileURLToPath(import.meta.url)), 'heroes.json');

/** A hero's look: wow.export's saved character without its fixed fields. */
export type Hero = Pick<CharacterData, 'race_id' | 'model_id' | 'choices' | 'equipment'>;
export type Heroes = Record<string, Hero>;

export const NPCS_FILE = join(dirname(fileURLToPath(import.meta.url)), 'npcs.json');

export const readLooks = (file: string): Heroes => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
/** Sorted by name, so an edit is a one-entry diff. */
export const writeLooks = (file: string, looks: Heroes) =>
  writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(looks).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);

export const readHeroes = (): Heroes => readLooks(HEROES_FILE);
export const writeHeroes = (heroes: Heroes) => writeLooks(HEROES_FILE, heroes);
/** The game's people, by sheet key (`innkeeper.humain.m`, `questGiver.2.orc.f`): looks like the heroes'. */
export const readNpcs = (): Heroes => readLooks(NPCS_FILE);
export const writeNpcs = (npcs: Heroes) => writeLooks(NPCS_FILE, npcs);

/**
 * The saved character wow.export loads for a hero, its look's choices completed with the defaults of the options it
 * leaves out (looks.ts completeChoices). A version-2 save doesn't mirror a left shoulder (slot 3) to the right one
 * (slot 30): the same item goes in both.
 */
export const characterData = (h: Hero): CharacterData => ({
  version: 2,
  ...h,
  choices: completeChoices(h.model_id, h.choices),
  equipment: h.equipment['3'] !== undefined && h.equipment['30'] === undefined ? { ...h.equipment, 30: h.equipment['3'] } : h.equipment,
  guild_tabard: { background: 0, border_style: 0, border_color: 0, emblem_design: 0, emblem_color: 0 },
});

/** The client's ChrClasses ids, to the game's (base.json); the races' are in tools/lib/races.ts. */
const CLASSES: Record<number, string> = { 1: 'Guerrier', 2: 'Paladin', 3: 'Chasseur', 4: 'Voleur', 5: 'Prêtre', 7: 'Chaman', 8: 'Mage', 9: 'Démoniste', 11: 'Druide' };

/** wow.export's INVENTORY_TYPE_TO_SLOT_ID (EquipmentSlots.js); a type it doesn't show (ring, ammo, thrown, bag) is left out. */
export const SLOT_OF_TYPE: Record<number, number> = {
  1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 13: 16, 14: 17, 15: 16, 16: 15, 17: 16, 19: 19, 20: 5, 21: 16, 22: 17, 23: 17, 26: 16,
};
/** A bow, a gun or a crossbow: what a hunter holds in the scenes, so it takes the main hand over the melee weapon. */
const RANGED = new Set([15, 26]);

export const table = (name: string): Table => {
  const path = join(CLIENT, `${name}.csv`);
  if (!existsSync(path)) throw new Error(`local/client/${name}.csv is missing: export it from wow.export's Data tab`);
  return readTable(readFileSync(path, 'utf8'));
};

/** Every hero from the starting outfits, by name. */
function startingHeroes(): Heroes {
  const itemType = new Map(table('Item').rows.map((r) => [Number(r.ID), Number(r.InventoryType)]));
  const modelOf = new Map(table('ChrRaceXChrModel').rows.map((r) => [`${r.ChrRacesID}|${r.Sex}`, Number(r.ChrModelID)]));
  const heroes: Heroes = {};
  for (const row of table('CharStartOutfit').rows) {
    const race = RACE_OF_CHR[Number(row.RaceID)];
    // The goblin (race 9) is no playable race: its outfit rows make no hero.
    const cls = CLASSES[Number(row.ClassID)];
    if (!race || !cls || !BASE.races.some((r) => r.id === race)) continue;
    const sex = Number(row.SexID);
    const name = `${race}.${cls}.${sex ? 'f' : 'm'}`;
    const model = modelOf.get(`${row.RaceID}|${sex}`);
    if (model === undefined) throw new Error(`${name}: no ChrRaceXChrModel row for race ${row.RaceID}, sex ${sex}`);

    const equipment: Record<string, number> = {};
    const mainHandType: Record<string, number> = {};
    for (const id of row.ItemID.split(',').map(Number).filter(Boolean)) {
      const type = itemType.get(id);
      if (type === undefined) throw new Error(`${name}: item ${id} is not in local/client/Item.csv`);
      const slot = SLOT_OF_TYPE[type];
      if (slot === undefined) continue;
      // Two items for the main hand (a hunter's axe and bow): the ranged weapon wins.
      if (equipment[slot] !== undefined && !(slot === 16 && RANGED.has(type) && !RANGED.has(mainHandType[slot]))) continue;
      equipment[slot] = id;
      mainHandType[slot] = type;
    }
    // No choices: wow.export gives the model its default face, skin and hair.
    heroes[name] = { race_id: Number(row.RaceID), model_id: model, choices: [], equipment };
  }
  return heroes;
}

/** NPCModelItemSlotDisplayInfo's ItemSlot to wow.export's slots (helm, shoulder, shirt, chest, belt, legs, boots, wrist, gloves, tabard, cape). */
const NPC_SLOT: Record<number, number> = { 0: 1, 1: 3, 2: 4, 3: 5, 4: 6, 5: 7, 6: 8, 7: 9, 8: 10, 9: 19, 10: 15 };

/** Prints a game NPC's kit (creature entry) as wow.export equipment JSON, and its race and sex. */
export async function printOutfitOf(entry: number): Promise<void> {
  const { creatures } = await import('./models.ts');
  const c = (await creatures()).find((x) => x.entry === entry);
  if (!c) throw new Error(`--outfit-of ${entry}: no such creature (local/bake/displays.json, built from the dump)`);
  const display = c.displays[0];
  const info = table('CreatureDisplayInfo').rows.find((r) => Number(r.ID) === display);
  const extended = Number(info?.ExtendedDisplayInfoID) || 0;
  if (!extended) {
    console.log(`${c.name} (${entry}): display ${display} is not a humanoid (no ExtendedDisplayInfoID)`);
    return;
  }
  const extra = table('CreatureDisplayInfoExtra').rows.find((r) => Number(r.ID) === extended);
  const race = Number(extra?.DisplayRaceID);
  console.log(`${c.name} (${entry}): display ${display}, extended ${extended}, race ${race} ${RACE_OF_CHR[race] ?? '?'}, sex ${Number(extra?.DisplaySexID) ? 'f' : 'm'}`);

  const itemType = new Map(table('Item').rows.map((r) => [Number(r.ID), Number(r.InventoryType)]));
  const appearanceDisplay = new Map(table('ItemAppearance').rows.map((r) => [Number(r.ID), Number(r.ItemDisplayInfoID)]));
  const itemsOfDisplay = new Map<number, Array<{ item: number; modifier: number }>>();
  for (const r of table('ItemModifiedAppearance').rows) {
    const d = appearanceDisplay.get(Number(r.ItemAppearanceID));
    if (!d) continue;
    const list = itemsOfDisplay.get(d) ?? [];
    list.push({ item: Number(r.ItemID), modifier: Number(r.ItemAppearanceModifierID) });
    itemsOfDisplay.set(d, list);
  }
  const names = new Map(table('ItemSparse').rows.map((r) => [Number(r.ID), r.Display_lang]));
  const equipment: Record<string, number | string> = {};
  const notes: string[] = [];
  for (const r of table('NPCModelItemSlotDisplayInfo').rows) {
    if (Number(r.NpcModelID) !== extended) continue;
    const slot = NPC_SLOT[Number(r.ItemSlot)];
    if (slot === undefined) continue;
    const shown = Number(r.ItemDisplayInfoID);
    // The item showing this display that goes in this slot, its base appearance first.
    const found = (itemsOfDisplay.get(shown) ?? [])
      .filter((i) => SLOT_OF_TYPE[itemType.get(i.item) ?? -1] === slot)
      .sort((a, b) => (a.modifier === 0 ? 0 : 1) - (b.modifier === 0 ? 0 : 1))[0];
    equipment[slot] = found ? found.item : `disp${shown}?`;
    notes.push(`  slot ${slot}: ${found ? `${found.item} ${names.get(found.item)}` : `no item shows display ${shown}`}`);
  }
  if (c.equip[0]) equipment['16'] = c.equip[0];
  if (c.equip[1]) equipment['17'] = c.equip[1];
  for (const [slot, id] of [['16', c.equip[0]], ['17', c.equip[1]]] as const) if (id) notes.push(`  slot ${slot}: ${id} ${names.get(id)}`);
  console.log(notes.join('\n'));
  console.log(JSON.stringify(equipment));
}

/** The CLI: a function, not top-level code, as `--outfit-of` imports models.ts, which imports this module back. */
async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const opt = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const flag = (name: string) => argv.includes(`--${name}`);
  const only = opt('only');
  const out = opt('out');

  if (opt('outfit-of') !== undefined) {
    await printOutfitOf(Number(opt('outfit-of')));
    return;
  }

  let saved: Heroes;
  if (flag('npcs')) {
    const npcs = readNpcs();
    const modelOf = new Map(table('ChrRaceXChrModel').rows.map((r) => [`${r.ChrRacesID}|${r.Sex}`, Number(r.ChrModelID)]));
    const sides = new Map<string, 'alliance' | 'horde'>(BASE.races.map((r) => [r.id, r.faction as 'alliance' | 'horde']));
    let added = 0;
    for (const key of npcSheetKeys(npcRaceIds(BASE))) {
      if (only && key !== only) continue;
      if (npcs[key] && !flag('force')) continue;
      const parts = key.split('.');
      const role = parts[0] as NpcRole;
      const g = parts[parts.length - 1];
      const race = parts[parts.length - 2];
      const variant = NPC_VARIANTS[role] > 1 ? Number(parts[1]) : 1;
      const raceId = CHR_OF_RACE[race];
      const model = modelOf.get(`${raceId}|${g === 'f' ? 1 : 0}`);
      if (model === undefined) throw new Error(`${key}: no ChrRaceXChrModel row for race ${raceId}`);
      npcs[key] = { race_id: raceId, model_id: model, choices: defaultChoices(model, key), equipment: outfitOf(role, variant, sides.get(race) ?? null) };
      added++;
    }
    if (only && !npcs[only]) throw new Error(`--only ${only}: not an NPC key (<role>.<race>.<g>, roles ${NPC_ROLES.join(', ')})`);
    const filled = applyRules(npcs, 'npcs');
    writeNpcs(npcs);
    console.log(`${added} npcs written, ${filled} unedited looks given the default-look rules, ${Object.keys(npcs).length} in tools/bake-models/npcs.json`);
    saved = npcs;
  } else {
    const heroes = readHeroes();
    let added = 0;
    for (const [name, hero] of Object.entries(startingHeroes())) {
      if (only && name !== only) continue;
      if (heroes[name]) continue;
      heroes[name] = hero;
      added++;
    }
    const filled = applyRules(heroes, 'heroes');
    writeHeroes(heroes);
    console.log(`${added} heroes added, ${filled} looks given the default-look rules, ${Object.keys(heroes).length} in tools/bake-models/heroes.json`);
    saved = heroes;
  }

  if (out) {
    mkdirSync(out, { recursive: true });
    for (const [name, hero] of Object.entries(saved)) {
      if (only && name !== only) continue;
      // A stable 5-digit id (wow.export wants one). A hero's: 1, the race, the class on two digits, the sex. An NPC's: 2,
      // the race, the role's index, the variant (0 without), the sex.
      const parts = name.split('.');
      const g = parts[parts.length - 1];
      const raceId = String(CHR_OF_RACE[parts[parts.length - 2]]);
      let id: string;
      if (flag('npcs')) {
        const role = parts[0] as NpcRole;
        id = `2${raceId}${NPC_ROLES.indexOf(role)}${NPC_VARIANTS[role] > 1 ? parts[1] : 0}${g === 'f' ? 1 : 0}`;
      } else {
        const classId = Object.entries(CLASSES).find(([, c]) => c === parts[1])![0];
        id = `1${raceId}${classId.padStart(2, '0')}${g === 'f' ? 1 : 0}`;
      }
      writeFileSync(join(out, `${name}-${id}.json`), JSON.stringify(characterData(hero), null, '\t'));
    }
    console.log(`saved characters written to ${out}`);
  }
}


if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
