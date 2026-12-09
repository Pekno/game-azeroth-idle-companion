/*
 * The baked sheets' URLs (src/assets/sheets/, written by tools/bake-models), one eager glob per kind. Only main.ts and the
 * workshop import this module (a unit test guards it): every importer would otherwise load the 2,000 glob entries.
 */
export const HERO_SHEET_URLS = import.meta.glob('./sheets/heroes/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const MONSTER_SHEET_URLS = import.meta.glob('./sheets/monsters/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const STEED_SHEET_URLS = import.meta.glob('./sheets/steeds/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const RIDER_SHEET_URLS = import.meta.glob('./sheets/riders/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const OBJECT_SHEET_URLS = import.meta.glob('./sheets/objects/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const NODE_SHEET_URLS = import.meta.glob('./sheets/nodes/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const NPC_SHEET_URLS = import.meta.glob('./sheets/npcs/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

export const TOWN_SHEET_URLS = import.meta.glob('./sheets/town/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const TRANSPORT_SHEET_URLS = import.meta.glob('./sheets/transports/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const GLUE_SHEET_URLS = import.meta.glob('./sheets/glues/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const FLORA_SHEET_URLS = import.meta.glob('./sheets/flora/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** The zone maps' native pictures (written by `npm run client:pixelize`). */
export const ZONE_MAP_URLS = import.meta.glob('./zone-maps/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** The UI atlas page (written by `npm run client:pixelize`). An eager glob: a missing file is `{}`, not a build error. */
export const UI_ATLAS_URLS = import.meta.glob('./ui-atlas.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
