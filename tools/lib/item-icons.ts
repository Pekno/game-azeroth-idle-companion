import { ITEM_KINDS, type Item, type ItemKind } from '../../src/sim/types.ts';

/*
 * Each world item's own icon, as the game client knows it (tools/pixelize-client.ts): its row of the client's Item
 * table names an icon file (IconFileDataID), and the ManifestInterfaceData table gives that file's path. Both are
 * wow.export's CSV exports of the client's tables (local/client, gitignored). Text in, data out: no files read here.
 */

/** A table of the client as wow.export writes it: the header's column names, and each row by column name. */
export interface Table {
  columns: string[];
  rows: Array<Record<string, string>>;
}

/**
 * A `;`-separated table with a header row. A field may be quoted ("a;b", "" for a quote inside), lines may end in
 * CRLF, blank lines (the last one) are skipped; a short row's missing fields read as ''.
 */
export function readTable(text: string): Table {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  const endRecord = () => {
    record.push(field);
    if (record.length > 1 || record[0] !== '') records.push(record);
    record = [];
    field = '';
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ';') {
      record.push(field);
      field = '';
    } else if (ch === '\n') endRecord();
    else if (ch !== '\r' || text[i + 1] !== '\n') field += ch;
  }
  if (field !== '' || record.length) endRecord();
  const [columns = [], ...body] = records;
  return { columns, rows: body.map((r) => Object.fromEntries(columns.map((c, k) => [c, r[k] ?? '']))) };
}

/** The client's icon folder: only an icon there counts (the manifest also lists Interface\PVPFrame\Icons\ and the like). */
const ICON_DIR = 'interface\\icons\\';

/**
 * The icon name of each item (its file's base name in lower case, without `.blp`: inv_misc_branch_01), from the
 * client's Item and ManifestInterfaceData tables; `problems` names every item that has none, and why.
 */
export function itemIconNames(itemIds: readonly string[], itemTable: Table, manifestTable: Table): { byItem: Map<string, string>; problems: string[] } {
  const byItem = new Map<string, string>();
  const problems: string[] = [];
  const lacking = [
    ...['ID', 'IconFileDataID'].filter((c) => !itemTable.columns.includes(c)).map((c) => `the Item table has no ${c} column`),
    ...['ID', 'FilePath', 'FileName'].filter((c) => !manifestTable.columns.includes(c)).map((c) => `the ManifestInterfaceData table has no ${c} column`),
  ];
  if (lacking.length) return { byItem, problems: lacking };
  const iconOf = new Map(itemTable.rows.map((r) => [r.ID, r.IconFileDataID]));
  const files = new Map(manifestTable.rows.map((r) => [r.ID, r]));
  for (const id of itemIds) {
    const icon = iconOf.get(id.replace(/^item:/, ''));
    const file = icon === undefined ? undefined : files.get(icon);
    if (icon === undefined) problems.push(`${id}: no row in the Item table`);
    else if (!Number(icon)) problems.push(`${id}: no icon (IconFileDataID ${icon || 'empty'})`);
    else if (!file) problems.push(`${id}: icon file ${icon} is not in the ManifestInterfaceData table`);
    else if (file.FilePath.replace(/\//g, '\\').toLowerCase() !== ICON_DIR) problems.push(`${id}: icon file ${icon} is ${file.FilePath}${file.FileName}, not an icon`);
    else byItem.set(id, file.FileName.toLowerCase().replace(/\.blp$/, ''));
  }
  return { byItem, problems };
}

/**
 * For each item kind, the icons its items use, sorted and once each: the pool an item with no id of that kind picks
 * from. A kind no item has borrows another's (`borrow`: cloth, since the world's cloth is junk).
 */
export function kindPools(
  items: Iterable<Pick<Item, 'id' | 'kind'>>,
  byItem: ReadonlyMap<string, string>,
  borrow: Partial<Record<ItemKind, ItemKind>> = { cloth: 'junk' },
): Partial<Record<ItemKind, string[]>> {
  const sets = new Map<ItemKind, Set<string>>();
  for (const it of items) {
    const name = it.id === undefined ? undefined : byItem.get(it.id);
    if (!name) continue;
    if (!sets.has(it.kind)) sets.set(it.kind, new Set());
    sets.get(it.kind)!.add(name);
  }
  const pools: Partial<Record<ItemKind, string[]>> = {};
  for (const kind of ITEM_KINDS) {
    const from = borrow[kind];
    const own = sets.get(kind) ?? (from ? sets.get(from) : undefined);
    if (own?.size) pools[kind] = [...own].sort();
  }
  return pools;
}
