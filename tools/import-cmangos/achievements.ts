import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACH_CATS, type AchCrit, type AchievementDef, type World, type ZoneArea } from '../../src/content/types.ts';
import { readTable, type Table } from '../lib/item-icons.ts';
import type { AchCritConfig, AchievementEntryConfig, AchZonesConfig, ImportConfig } from './config.ts';

/*
 * The client's side of the world: each zone's map areas and the achievements window's list. Both come from the
 * wow.export CSV tables in the client root (worldMapArt.root, local/client, gitignored) and the config's `achievements`
 * section; nothing is guessed, a zone without areas, a retail id that isn't in the table, a boss the world lacks or an
 * icon that isn't exported is an error.
 */

const table = (root: string, name: string): Table => {
  const path = join(root, name);
  if (!existsSync(path)) throw new Error(`${path} is missing: export the client's ${name.replace(/\.csv$/, '')} table with wow.export (the Achievement tables as the retail build's).`);
  return readTable(readFileSync(path, 'utf8').replace(/^﻿/, ''));
};

const need = (t: Table, name: string, cols: string[]): void => {
  const lacking = cols.filter((c) => !t.columns.includes(c));
  if (lacking.length) throw new Error(`The ${name} table has no ${lacking.join(', ')} column.`);
};

/**
 * Each zone's subzones, as the client's world map discovers them: the zone's UiMap (the assignment of its AreaTable id
 * whose UiMap is a zone, Type 3), that map's art, the art's WorldMapOverlays (their AreaID column lists up to four areas,
 * the first non-zero one counts), once each and in the table's order.
 */
export function zoneAreas(root: string, zoneIds: number[]): Map<number, ZoneArea[]> {
  const assign = table(root, 'UiMapAssignment.csv');
  const maps = table(root, 'UiMap.csv');
  const arts = table(root, 'UiMapXMapArt.csv');
  const overlays = table(root, 'WorldMapOverlay.csv');
  const areas = table(root, 'AreaTable.csv');
  need(assign, 'UiMapAssignment', ['UiMapID', 'AreaID']);
  need(maps, 'UiMap', ['ID', 'Type']);
  need(arts, 'UiMapXMapArt', ['UiMapID', 'UiMapArtID']);
  need(overlays, 'WorldMapOverlay', ['UiMapArtID', 'AreaID']);
  need(areas, 'AreaTable', ['ID', 'AreaName_lang']);
  const zoneMaps = new Set(maps.rows.filter((r) => r.Type === '3').map((r) => r.ID));
  const nameOf = new Map(areas.rows.map((r) => [r.ID, r.AreaName_lang]));
  const out = new Map<number, ZoneArea[]>();
  const problems: string[] = [];
  for (const z of zoneIds) {
    const mapIds = new Set(assign.rows.filter((r) => r.AreaID === String(z) && zoneMaps.has(r.UiMapID)).map((r) => r.UiMapID));
    const artIds = new Set(arts.rows.filter((r) => mapIds.has(r.UiMapID)).map((r) => r.UiMapArtID));
    const list: ZoneArea[] = [];
    for (const o of overlays.rows) {
      if (!artIds.has(o.UiMapArtID)) continue;
      const id = o.AreaID.split(',').map(Number).find((n) => n > 0);
      if (id === undefined || list.some((a) => a.id === `area:${id}`)) continue;
      const name = nameOf.get(String(id))?.trim();
      if (!name) problems.push(`zone ${z}: overlay area ${id} is not in the AreaTable`);
      else list.push({ id: `area:${id}`, name });
    }
    if (!list.length) problems.push(`zone ${z}: no area (the zone's UiMap is not in UiMapAssignment, or its art has no WorldMapOverlay)`);
    out.set(z, list);
  }
  if (problems.length) throw new Error(`The zones' map areas:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  return out;
}

/**
 * Each zone's territory, from the AreaTable's FactionGroupMask (2 Alliance, 4 Horde): 0 and 6 (both) are contested, so
 * the zone has no entry; any other mask, or a zone the table lacks, is an error.
 */
export function zoneSides(root: string, zoneIds: number[]): Map<number, 'alliance' | 'horde'> {
  const areas = table(root, 'AreaTable.csv');
  need(areas, 'AreaTable', ['ID', 'FactionGroupMask']);
  const mask = new Map(areas.rows.map((r) => [r.ID, r.FactionGroupMask]));
  const out = new Map<number, 'alliance' | 'horde'>();
  const problems: string[] = [];
  for (const z of zoneIds) {
    const m = mask.get(String(z));
    if (m === undefined) problems.push(`zone ${z}: not in the AreaTable`);
    else if (m === '2') out.set(z, 'alliance');
    else if (m === '4') out.set(z, 'horde');
    else if (m !== '0' && m !== '6') problems.push(`zone ${z}: unknown FactionGroupMask ${m}`);
  }
  if (problems.length) throw new Error(`The zones' sides:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  return out;
}

/** A retail row, with the fields the list reads. */
interface Retail {
  id: string;
  title: string;
  desc: string;
  points: number;
  icon: string;
  after: string;
  category: string;
}

/** An achievement before its criterion's groups and zones are resolved, in the order it will sort. */
interface Draft {
  def: Omit<AchievementDef, 'order' | 'crit'>;
  group?: string;
  crit: AchCritConfig;
  /** At the end of its category (the config's `last`). */
  last: boolean;
  seq: number;
}

export interface AchievementsResult {
  achievements: AchievementDef[];
  /** Lines for the importer's report. */
  lines: string[];
}

/** The icon name of each icon file the manifest lists in Interface/Icons (file id → lower-case base name; Gnomeregan’s has a space before its .blp). */
function iconFiles(manifest: Table): Map<string, string> {
  need(manifest, 'ManifestInterfaceData', ['ID', 'FilePath', 'FileName']);
  const out = new Map<string, string>();
  for (const r of manifest.rows) {
    if (r.FilePath.replace(/\//g, '\\').toLowerCase() === 'interface\\icons\\') out.set(r.ID, r.FileName.trim().toLowerCase().replace(/\s*\.blp$/, ''));
  }
  return out;
}

/**
 * The achievements: the config's entries (retail rows with their criterion, or ones the config makes), the Explore
 * achievements of the zones and the rares ones, sorted by category, then in the order they are made: the zones'
 * Explore ones (the world's order), the config's entries (its order), the zones' rares ones, then the `last` entries.
 * Retail's Ui_order is not used: it orders retail's own categories, not the mix ours are.
 */
export function buildAchievements(root: string, cfg: ImportConfig, world: World): AchievementsResult {
  const A = cfg.achievements;
  const achTable = table(root, 'Achievement-retail.csv');
  need(achTable, 'Achievement-retail', ['ID', 'Title_lang', 'Description_lang', 'Supercedes', 'Category', 'Points', 'IconFileID']);
  const manifest = iconFiles(table(root, 'ManifestInterfaceData.csv'));
  const retail = new Map<string, Retail>();
  for (const r of achTable.rows) {
    retail.set(r.ID, {
      id: r.ID,
      title: r.Title_lang,
      desc: r.Description_lang,
      points: Number(r.Points),
      icon: manifest.get(r.IconFileID) ?? '',
      after: r.Supercedes,
      category: r.Category,
    });
  }
  const problems: string[] = [];
  const fail = (msg: string) => void problems.push(msg);
  const iconOk = (id: string, icon: string): string => {
    if (!icon) fail(`${id}: the retail row's icon is not in Interface/Icons of the ManifestInterfaceData table`);
    else if (!existsSync(join(root, 'icons', `${icon}.png`))) fail(`${id}: ${join(root, 'icons', `${icon}.png`)} is missing: export Interface/Icons/${icon}.blp as PNG`);
    return icon;
  };

  const zoneNum = (id: string): number => Number(id.replace(/^zone:/, ''));
  const continentOf = new Map(cfg.zones.map((z) => [`zone:${z.id}`, z.map]));
  const hasRare = (zid: string): boolean => (world.zones.find((z) => z.id === zid)?.mobs ?? []).some((m) => m.rank === 'rare' || m.rank === 'rareElite');
  const subOf = (map: number | undefined): 'ek' | 'kalimdor' | undefined => (map === undefined ? undefined : A.subs[String(map)]);

  const drafts: Draft[] = [];
  let seq = 0;
  const seen = new Set<string>();
  /** A draft from a retail row with overrides, or from a made one (everything given). */
  const push = (e: Pick<AchievementEntryConfig, 'id' | 'cat' | 'sub' | 'side' | 'group' | 'title' | 'desc' | 'icon' | 'points' | 'after' | 'last' | 'crit'>): void => {
    const made = typeof e.id === 'string';
    const rid = String(e.id);
    const r = made ? undefined : retail.get(rid);
    const id = made ? (e.id as string) : `ach:${rid}`;
    if (seen.has(id)) return fail(`${id}: listed twice`);
    seen.add(id);
    if (!made && !r) return fail(`${id}: no row with this id in the Achievement-retail table`);
    const title = e.title ?? r?.title;
    const desc = e.desc ?? r?.desc;
    const points = e.points ?? r?.points;
    const icon = e.icon ?? r?.icon;
    if (!title || !desc || points === undefined || icon === undefined) return fail(`${id}: a made achievement carries its title, desc, points and icon`);
    if (!ACH_CATS.includes(e.cat)) return fail(`${id}: unknown category "${e.cat}"`);
    const after = e.after ?? (r && r.after !== '0' ? `ach:${r.after}` : undefined);
    drafts.push({
      def: { id, title, desc, points, icon: iconOk(id, icon), cat: e.cat, ...(e.sub ? { sub: e.sub } : {}), ...(e.side ? { side: e.side } : {}), ...(after ? { after } : {}) },
      ...(e.group ? { group: e.group } : {}),
      crit: e.crit,
      last: !!e.last,
      seq: seq++,
    });
  };

  // Explore <zone>, per world zone: the retail title in the continent's category, or the config's override.
  const exploreCats = Object.entries(A.explore.categories);
  const exploreIcon = new Map<string, string>();
  for (const z of world.zones) {
    const num = zoneNum(z.id);
    const map = continentOf.get(z.id);
    const sub = subOf(map);
    if (map === undefined || !sub) {
      fail(`${z.id}: no continent (the config's zones and achievements.subs)`);
      continue;
    }
    const over = A.explore.overrides[String(num)];
    const crit: AchCritConfig = { t: 'explore', zone: z.id };
    const base = { cat: 'exploration' as const, sub, group: `explore:${sub}`, crit };
    if (over?.id) {
      push({ ...base, id: over.id, title: over.title, desc: over.desc, icon: over.icon, points: over.points });
      exploreIcon.set(z.id, over.icon ?? '');
      continue;
    }
    let rid = over?.retail !== undefined ? String(over.retail) : undefined;
    if (rid === undefined) {
      const cats = exploreCats.filter(([, m]) => m === map).map(([c]) => c);
      const found = [...retail.values()].filter((r) => cats.includes(r.category) && r.title === `Explore ${z.name}`);
      if (found.length !== 1) {
        fail(`${z.id}: ${found.length} retail rows titled "Explore ${z.name}" in categories ${cats.join(', ')} (add an explore override)`);
        continue;
      }
      rid = found[0].id;
    }
    push({ ...base, id: Number(rid), title: over?.title, desc: over?.desc, icon: over?.icon, points: over?.points });
    exploreIcon.set(z.id, over?.icon ?? retail.get(rid)?.icon ?? '');
  }

  // The config's entries.
  for (const e of A.entries) push(e);

  // « <Zone> Rares », per zone with a rare.
  const rareZones: Array<{ id: string; sub: 'ek' | 'kalimdor' }> = [];
  for (const z of world.zones) {
    if (!hasRare(z.id)) continue;
    const sub = subOf(continentOf.get(z.id));
    if (!sub) continue;
    rareZones.push({ id: z.id, sub });
    push({
      id: `ach:rares:${zoneNum(z.id)}`,
      cat: 'exploration',
      sub,
      group: `rares:${sub}`,
      title: A.zoneRares.title.replace(/\{zone\}/g, z.name),
      desc: A.zoneRares.desc.replace(/\{zone\}/g, z.name),
      points: A.zoneRares.points,
      icon: exploreIcon.get(z.id) ?? '',
      crit: { t: 'rares', zone: z.id },
    });
  }

  // Resolve the criteria: names to indexes, selectors to lists.
  const zoneKnown = new Set(world.zones.map((z) => z.id));
  const zonesOf = (at: string, z: AchZonesConfig): string[] => {
    if (Array.isArray(z)) {
      for (const id of z) if (!zoneKnown.has(id)) fail(`${at}: unknown zone "${id}"`);
      return z;
    }
    const list = world.zones.filter((x) => continentOf.get(x.id) === z.continent && (!z.rares || hasRare(x.id))).map((x) => x.id);
    if (!list.length) fail(`${at}: no zone on continent ${z.continent}`);
    return list;
  };
  const instances = new Map([...world.dungeons, ...world.raids].map((d) => [d.id, d]));
  const resolve = (d: Draft): AchCrit => {
    const at = d.def.id;
    const c = d.crit;
    switch (c.t) {
      case 'level': case 'gold': case 'quests': case 'exalted': case 'profession': case 'hk': return { t: c.t, n: c.n };
      case 'mount': return { t: 'mount', tier: c.tier };
      case 'tabard': return { t: 'tabard' };
      case 'explore': case 'rares':
        if (!zoneKnown.has(c.zone)) fail(`${at}: unknown zone "${c.zone}"`);
        return { t: c.t, zone: c.zone };
      case 'lore': case 'rare': return { t: c.t, zones: zonesOf(at, c.zones) };
      case 'boss':
        return {
          t: 'boss',
          of: c.of.map((b) => {
            const inst = instances.get(b.inst);
            if (!inst) {
              fail(`${at}: unknown instance "${b.inst}"`);
              return { inst: b.inst, boss: -1 };
            }
            const boss = inst.bosses.findIndex((x) => x.name === b.boss);
            if (boss < 0) fail(`${at}: "${b.boss}" is not a boss of ${b.inst} (${inst.bosses.map((x) => x.name).join(', ')})`);
            return { inst: b.inst, boss };
          }),
        };
      case 'exaltedWith': return { t: 'exaltedWith', factions: c.factions };
      case 'meta': {
        const of = Array.isArray(c.of) ? c.of : drafts.filter((x) => x.group === (c.of as { group: string }).group).map((x) => x.def.id);
        if (!of.length) fail(`${at}: the meta gathers nothing`);
        return { t: 'meta', of };
      }
    }
  };

  // Sorted by category, then the order they were made in, the `last` ones at the end.
  const sorted = drafts.map((d, i) => ({ d, i })).sort((a, b) => {
    const ca = ACH_CATS.indexOf(a.d.def.cat) - ACH_CATS.indexOf(b.d.def.cat);
    if (ca) return ca;
    return Number(a.d.last) - Number(b.d.last) || a.d.seq - b.d.seq;
  });
  const next = new Map<string, number>();
  const achievements: AchievementDef[] = sorted.map(({ d }) => {
    const order = (next.get(d.def.cat) ?? 0) + 1;
    next.set(d.def.cat, order);
    return { ...d.def, order, crit: resolve(d) };
  });
  // A series kept only when the superseded one is in the list too.
  const ids = new Set(achievements.map((a) => a.id));
  for (const a of achievements) if (a.after && !ids.has(a.after)) delete a.after;
  if (problems.length) throw new Error(`The achievements:\n${problems.map((p) => `  ${p}`).join('\n')}`);

  const byCat = ACH_CATS.map((c) => `${c} ${achievements.filter((a) => a.cat === c).length}`).join(', ');
  const lines = [
    `Achievements: ${achievements.length} (${byCat}), ${achievements.reduce((s, a) => s + a.points, 0)} points; ${rareZones.length} zones have rares.`,
  ];
  return { achievements, lines };
}

/** Lays the client's side on the world: the zones' areas and the achievements. Returns the report's lines. */
export function addClientData(world: World, cfg: ImportConfig): string[] {
  const root = cfg.worldMapArt?.root ?? 'local/client';
  const areas = zoneAreas(root, world.zones.map((z) => Number(z.id.replace(/^zone:/, ''))));
  for (const z of world.zones) z.areas = areas.get(Number(z.id.replace(/^zone:/, ''))) ?? [];
  const counts = world.zones.map((z) => z.areas.length);
  const sides = zoneSides(root, world.zones.map((z) => Number(z.id.replace(/^zone:/, ''))));
  for (const z of world.zones) {
    const s = sides.get(Number(z.id.replace(/^zone:/, '')));
    if (s) z.side = s;
    else delete z.side;
  }
  const nSide = (s: string): number => world.zones.filter((z) => z.side === s).length;
  const { achievements, lines } = buildAchievements(root, cfg, world);
  world.achievements = achievements;
  return [
    `Zone areas: ${counts.reduce((s, n) => s + n, 0)} over ${counts.length} zones (${Math.min(...counts)} to ${Math.max(...counts)} each).`,
    `Zone sides: ${nSide('alliance')} Alliance, ${nSide('horde')} Horde, ${world.zones.filter((z) => !z.side).length} contested.`,
    ...lines,
  ];
}
