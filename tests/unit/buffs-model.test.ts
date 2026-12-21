import { describe, expect, it } from 'vitest';
import type { SpellDef } from '../../src/content/types.ts';
import type { AuraView } from '../../src/sim/auras.ts';
import { BASE, CLIENT, CONTENT, trainedSave } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { riding } from '../../src/sim/zone.ts';
import { auraSignature, DEBUFF_COLOR, heroOrder, mountBonus, mountIconName, PARTY_AURAS, PARTY_DEBUFFS, partyOrder, TARGET_DEBUFFS, targetOrder, clockText, timeText } from '../../src/ui/buffs-model.ts';

const aura = (id: number, debuff: boolean, stacks = 1): AuraView => ({ spell: { id } as SpellDef, left: null, debuff, by: '', stacks });

describe('buff frame model', () => {
  it('writes the time left, rounded up', () => {
    expect(timeText(null)).toBe('');
    expect(timeText(0)).toBe('0 s');
    expect(timeText(11_001)).toBe('12 s');
    expect(timeText(59_000)).toBe('59 s');
    expect(timeText(61_000)).toBe('2 m');
    expect(timeText(180_000)).toBe('3 m');
    expect(timeText(3_599_000)).toBe('1 h');
    expect(timeText(3_540_000)).toBe('59 m');
    expect(timeText(3_600_000)).toBe('1 h');
    expect(timeText(3_600_001)).toBe('2 h');
  });
  it('writes a wait as m:ss, rounded up', () => {
    expect(clockText(42_000)).toBe('0:42');
    expect(clockText(6_001)).toBe('0:07');
    expect(clockText(65_000)).toBe('1:05');
    expect(clockText(0)).toBe('0:00');
    expect(clockText(-5)).toBe('0:00');
  });
  it('puts buffs before debuffs for the hero and the reverse for the target, keeping the engine order', () => {
    const a = [aura(1, true), aura(2, false), aura(3, true), aura(4, false)];
    expect(heroOrder(a).map((x) => x.spell.id)).toEqual([2, 4, 1, 3]);
    expect(targetOrder(a).map((x) => x.spell.id)).toEqual([1, 3, 2, 4]);
  });
  it('a party frame’s row: buffs then debuffs, and a raid’s long buffs never push the debuffs out', () => {
    const buffs = Array.from({ length: 20 }, (_, i) => aura(100 + i, false));
    const debuffs = Array.from({ length: 6 }, (_, i) => aura(i, true));
    const row = partyOrder([...debuffs, ...buffs]);
    expect(row).toHaveLength(PARTY_AURAS);
    expect(row.filter((x) => x.debuff).map((x) => x.spell.id)).toEqual(debuffs.slice(0, PARTY_DEBUFFS).map((x) => x.spell.id));
    expect(row.slice(0, PARTY_AURAS - PARTY_DEBUFFS).every((x) => !x.debuff)).toBe(true);
    expect(partyOrder([aura(1, true), aura(2, false)]).map((x) => x.spell.id)).toEqual([2, 1]);
  });
  it('shows the target’s first sixteen debuffs, as the client’s frame does (a raid boss carries the forty’s)', () => {
    const many = [aura(0, false), ...Array.from({ length: 40 }, (_, i) => aura(i + 1, true))];
    const row = targetOrder(many);
    expect(TARGET_DEBUFFS).toBe(16);
    expect(row.filter((x) => x.debuff).map((x) => x.spell.id)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(row.at(-1)!.spell.id).toBe(0);
  });
  it('changes its signature with the ids, the stacks and the side', () => {
    const s = auraSignature([aura(1, false), aura(2, true, 3)]);
    expect(s).toBe('1:1:0,2:3:1');
    expect(auraSignature([aura(1, false), aura(2, true, 2)])).not.toBe(s);
    expect(auraSignature([aura(1, false), aura(2, false, 3)])).not.toBe(s);
  });
  it('has a colour for each dispel type and a red default', () => {
    expect(Object.keys(DEBUFF_COLOR).sort()).toEqual(['curse', 'disease', 'magic', 'none', 'poison']);
  });

  it('gives each race its mount’s icon, a picture client.json holds (the item pool or a UI icon), with no stand-in', () => {
    const c = CLIENT as { icons: Record<string, unknown>; ui: Record<string, unknown> };
    for (const r of BASE.races) {
      for (const tier of [1, 2]) {
        const name = mountIconName(r.id, tier);
        expect(c.icons[name] ?? c.ui[name], `${r.id} tier ${tier}`).toBeTruthy();
      }
    }
    expect(() => mountIconName('inconnu', 1)).toThrow();
    expect(mountBonus(1.6)).toBe('+60 %');
    expect(mountBonus(2)).toBe('+100 %');
  });
  it('rides only on the road with a mount: between steps and the trip’s walks, not in a fight, at the inn or on the flyer', () => {
    const g = new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Cavalier', race: 'humain', cls: 'Guerrier' }), level: 45, mount: 1 } });
    const z = g.zone;
    const at = (phase: typeof z.phase) => { z.phase = phase; z.t = 0; return riding(g); };
    expect(at('wait')).toBe(true);
    for (const ph of ['come', 'fight', 'die', 'loot', 'rest', 'dead', 'fallen', 'event', 'cast'] as const) expect(at(ph), ph).toBe(false);
    // The inn: the stone's cast and the night are not on the mount; the walk home on foot and the walk back are.
    z.walk = 0;
    expect(at('inn')).toBe(false);
    z.t = CONFIG.zone.inn.hearthMs + CONFIG.zone.inn.stayMs + 1;
    expect(riding(g)).toBe(true);
    z.walk = 5000;
    z.t = 100;
    expect(riding(g)).toBe(true);
    // No mount, no buff.
    g.player.mount = 0;
    expect(at('wait')).toBe(false);
  });
});
