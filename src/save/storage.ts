import type { Content } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { CONFIG } from '../sim/config.ts';
import { outingSave } from '../sim/resume.ts';
import { loadRoster, toSave } from './migrate.ts';
import { addHero, deleteHero, freeId, splitSave } from './roster.ts';
import { LEGACY_KEYS, SAVE_KEY, type RosterV5, type SaveSource, type SaveV4 } from './schema.ts';
import { TIP_IDS, type TipId } from './sanitize/tips.ts';

/* Browser persistence. Every storage access is wrapped: private windows and blocked storage must not break the game. */

/*
 * One tab writes the save. Two live tabs of the game each played their own copy of the hero and wrote it over the
 * other's every few steps, so a reload read whichever wrote last (2026-10-25: back to the zone the other tab was in).
 * A tab that boots claims the save before it reads it (claimSave); every other tab writes its last state once and stops
 * (onSaveLost), so the newest tab reads what they left and no one writes over it.
 */
let owner = true;
let lost: (() => void) | null = null;
let channel: BroadcastChannel | null = null;

/**
 * This tab plays the save from now on: the others hand it over (their onSaveLost) and stop writing. Called at boot, and again when a
 * hero enters the world after a logout (the tab may have been handed over meanwhile, at the character select).
 */
export function claimSave(): void {
  owner = true;
  if (typeof BroadcastChannel === 'undefined') return;
  if (!channel) {
    channel = new BroadcastChannel(SAVE_KEY);
    channel.onmessage = (e: MessageEvent) => {
      if (e.data !== 'claim' || !owner) return;
      // Its last write, while it still may.
      lost?.();
      owner = false;
    };
  }
  channel.postMessage('claim');
}

/** What this tab does when another one claims the save (writeSave still writes during it). */
export function onSaveLost(fn: () => void): void {
  lost = fn;
}

/** The game that handed the save over is gone (a logout): another tab claiming it needs no last write from this one. */
export function clearSaveLost(): void {
  lost = null;
}

/** Does this tab still write the save (no other tab claimed it since)? */
export const ownsSave = (): boolean => owner;

const readKey = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * The roster as this tab last read or wrote it: the tab that owns the save is the only writer, so writeSave (every few steps)
 * splits into it instead of reading and sanitizing the whole storage again.
 */
let current: RosterV5 | null = null;

/** The roster of the browser, read from the storage: the v5 key, else the older save as a roster of one (migrate.ts loadRoster); empty on a first visit. */
export function readRoster(content: Content): { roster: RosterV5; from: SaveSource } {
  const r = loadRoster(readKey, Date.now(), content);
  current = r.roster;
  return r;
}

/** Writes the roster under SAVE_KEY. Nothing once another tab has claimed the save. */
export function writeRoster(roster: RosterV5): boolean {
  if (!owner) return false;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(roster));
    current = roster;
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves the hero `id` under SAVE_KEY: the game's player (toSave) with the outing under way and the time it is written
 * (`savedAt`, stamped on the hero and on the roster: the next boot measures the absence of `last` from it, sim/offline.ts),
 * split into the hero and their side, the rest of the roster as this tab last read or wrote it. Nothing once another tab has claimed
 * the save. `last` is left as it is: setLastHero changes it.
 */
export function writeSave(g: Game, id: string, savedAt: number = Date.now()): boolean {
  if (!owner) return false;
  const content = g.content;
  const roster = current ?? readRoster(content).roster;
  const stamped = Math.max(0, Math.round(savedAt));
  const next = splitSave(roster, id, toSave(g.player, outingSave(g), stamped), content);
  return writeRoster({ ...next, savedAt: stamped });
}

/** Adds a hero to the stored roster under a free id (returned, null when the roster is full or nothing was written) and makes them `last`. */
export function addStoredHero(save: SaveV4, content: Content, savedAt: number = Date.now()): string | null {
  const { roster } = readRoster(content);
  if (roster.chars.length >= CONFIG.roster.max) return null;
  const id = freeId(roster);
  return writeRoster({ ...addHero(roster, save, id, content), last: id, savedAt: Math.round(savedAt) }) ? id : null;
}

/** Removes a hero from the stored roster (their side keeps its guild). */
export function deleteStoredHero(id: string, content: Content): boolean {
  return writeRoster(deleteHero(readRoster(content).roster, id));
}

/**
 * Erases the whole roster (every hero, both sides' guilds, friends and finder reputation) under the current key and every legacy key:
 * loadRoster (migrate.ts) falls back to the legacy ones and would otherwise bring an old save back. Nothing once another tab has
 * claimed the save. True only when every removal went through.
 */
export function resetSave(): boolean {
  if (!owner) return false;
  let ok = true;
  for (const key of [SAVE_KEY, ...Object.values(LEGACY_KEYS)]) {
    try {
      localStorage.removeItem(key);
    } catch {
      ok = false;
    }
  }
  current = null;
  return ok;
}

/** The notes of `version` were read (or the hero started on it): the character select shows only later ones (ui/notes.ts). */
export function setNotesSeen(version: string, content: Content): boolean {
  const { roster } = readRoster(content);
  if (roster.notesSeen === version) return true;
  return writeRoster({ ...roster, notesSeen: version });
}

/** The tips met and the off switch of the stored roster. */
export function storedTips(content: Content): { seen: TipId[]; off: boolean } {
  const { roster } = readRoster(content);
  return { seen: (roster.tipsSeen ?? []) as TipId[], off: roster.tipsOff === true };
}

/** Marks tips as met (a union; nothing is written when none is new). */
export function markTipsSeen(ids: readonly TipId[], content: Content): boolean {
  const { roster } = readRoster(content);
  const have = new Set(roster.tipsSeen ?? []);
  if (ids.every((id) => have.has(id))) return true;
  return writeRoster({ ...roster, tipsSeen: TIP_IDS.filter((id) => have.has(id) || ids.includes(id)) });
}

/** Sets the tips met and the off switch together (Aide › Conseils). */
export function setTips(seen: readonly TipId[], off: boolean, content: Content): boolean {
  const { roster } = readRoster(content);
  return writeRoster({ ...roster, tipsSeen: TIP_IDS.filter((id) => seen.includes(id)), tipsOff: off });
}

/** Makes the hero `id` the one the character select opens on. */
export function setLastHero(id: string | null, content: Content): boolean {
  const { roster } = readRoster(content);
  return writeRoster({ ...roster, last: id !== null && roster.chars.some((c) => c.id === id) ? id : null });
}
