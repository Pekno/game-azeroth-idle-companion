import { describe, expect, it } from 'vitest';
import { NPC_KEY_RE, NPC_ROLES, NPC_VARIANTS, npcRaceIds, npcSheetKey, npcSheetKeys } from '../../src/assets/npc-sheets.ts';
import { CONTENT } from './helpers/content.ts';

describe('npc sheet keys', () => {
  it('names a sheet role, variant (when the role has some), race and gender', () => {
    expect(npcSheetKey('innkeeper', 'humain', 'm')).toBe('innkeeper.humain.m');
    expect(npcSheetKey('questGiver', 'orc', 'f', 2)).toBe('questGiver.2.orc.f');
    expect(npcSheetKey('escortee', 'elfe-de-la-nuit', 'f')).toBe('escortee.elfe-de-la-nuit.f');
  });

  it('lists role × variant × race × gender, sorted, all matching NPC_KEY_RE', () => {
    const races = npcRaceIds(CONTENT);
    expect(races).toHaveLength(9);
    expect(races).toContain('gobelin');
    const keys = npcSheetKeys(races);
    const variants = NPC_ROLES.reduce((n, r) => n + NPC_VARIANTS[r], 0);
    expect(keys).toHaveLength(variants * races.length * 2);
    expect(keys).toEqual([...keys].sort());
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(NPC_KEY_RE);
    expect(keys).toHaveLength(234);
    expect(keys.filter((k) => k.startsWith('quartermaster.'))).toHaveLength(18);
    expect(keys.filter((k) => k.startsWith('professionTrainer.'))).toHaveLength(18);
    expect(keys.filter((k) => k.startsWith('merchant.'))).toHaveLength(18);
  });
});
