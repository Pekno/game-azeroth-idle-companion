import { percent } from '../i18n/index.ts';
import type { AuraView } from '../sim/auras.ts';

/* The buff frame's pure parts (ui/buffs.ts draws them): the timer text, the order, the signature that says when to redraw. */

/** WoW's DebuffTypeColor: the border of a harmful aura by what dispels it (none = a plain red). */
export const DEBUFF_COLOR: Record<string, string> = {
  none: '#cc0000',
  magic: '#3399ff',
  curse: '#9900ff',
  disease: '#996600',
  poison: '#009900',
};

/** The time left under an icon, WoW's way (rounded up): « 12 s » under a minute, « 3 m » under an hour, « 1 h »; '' for a permanent aura. */
export function timeText(left: number | null): string {
  if (left === null) return '';
  const s = Math.max(0, Math.ceil(left / 1000));
  if (s < 60) return `${s} s`;
  if (Math.ceil(s / 60) < 60) return `${Math.ceil(s / 60)} m`; // 3,599 s is « 1 h », never « 60 m »
  return `${Math.ceil(s / 3600)} h`;
}

/** A wait as `m:ss`, rounded up to the second. */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The hero's row: buffs first, then debuffs, each in the engine's order. */
export const heroOrder = (a: readonly AuraView[]): AuraView[] => [...a.filter((x) => !x.debuff), ...a.filter((x) => x.debuff)];

/** The most debuffs the target frame shows: the client's MAX_TARGET_DEBUFFS (a raid boss carries the forty's, more than the frame holds). */
export const TARGET_DEBUFFS = 16;

/** The target's row: debuffs first (WoW lists them under the target frame), the first TARGET_DEBUFFS of them, then buffs. */
export const targetOrder = (a: readonly AuraView[]): AuraView[] => [...a.filter((x) => x.debuff).slice(0, TARGET_DEBUFFS), ...a.filter((x) => !x.debuff)];

/** The most auras a party frame's row holds, and how many of them debuffs keep from the buffs (a raid's long buffs would push them out). */
export const PARTY_AURAS = 10;
export const PARTY_DEBUFFS = 4;

/** A party frame's row: its buffs then its debuffs, the first PARTY_DEBUFFS debuffs always in, the buffs in what is left. */
export function partyOrder(a: readonly AuraView[]): AuraView[] {
  const debuffs = a.filter((x) => x.debuff).slice(0, PARTY_DEBUFFS);
  return [...a.filter((x) => !x.debuff).slice(0, PARTY_AURAS - debuffs.length), ...debuffs];
}

/** What a row looks like, apart from its timers: the DOM is rebuilt only when this changes. */
export const auraSignature = (a: readonly AuraView[]): string => a.map((x) => `${x.spell.id}:${x.stacks}:${x.debuff ? 1 : 0}`).join(',');

/* The mount's buff (ui/buffs.ts draws it while sim/zone.ts `riding` says the hero is on the road with it). */

/** Each race's mount icon, by tier (the client's file base name): in client.json's item pool, or a UI icon of that name (ui-spec.ts). */
export const MOUNT_ICONS: Readonly<Record<string, readonly [string, string]>> = {
  humain: ['ability_mount_ridinghorse', 'ability_mount_ridinghorse'],
  nain: ['ability_mount_mountainram', 'ability_mount_mountainram'],
  'elfe-de-la-nuit': ['ability_mount_jungletiger', 'ability_mount_blackpanther'],
  gnome: ['ability_mount_mechastrider', 'ability_mount_mechastrider'],
  orc: ['ability_mount_whitedirewolf', 'ability_mount_whitedirewolf'],
  'mort-vivant': ['ability_mount_undeadhorse', 'ability_mount_undeadhorse'],
  tauren: ['ability_mount_kodo_01', 'ability_mount_kodo_01'],
  troll: ['ability_mount_raptor', 'ability_mount_raptor'],
};

/** The icon name of a race's mount of this tier (1 or 2); a race with none is an error. */
export function mountIconName(race: string, tier: number): string {
  const name = MOUNT_ICONS[race]?.[tier === 2 ? 1 : 0];
  if (!name) throw new Error(`No mount icon for the race "${race}"`);
  return name;
}

/** The speed the mount's tooltip says, « +60 % » (CONFIG.mount.speed's factor). */
export const mountBonus = (k: number): string => `+${Math.round((k - 1) * 100)}${percent()}`;
