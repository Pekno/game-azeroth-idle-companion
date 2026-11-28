import { describe, expect, it } from 'vitest';
import { BASE, CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { type Loose, loose } from './shared.ts';

describe('the content', () => {
  it('gives 11 zones their side, the client’s AreaTable FactionGroupMask, the other 28 contested; each race starts on its own side', () => {
    const sided = (side: string) => CONTENT.zones.filter((z) => z.side === side).map((z) => z.id).sort();
    expect(sided('alliance')).toEqual(['zone:1', 'zone:12', 'zone:141', 'zone:148', 'zone:38', 'zone:40'].sort());
    expect(sided('horde')).toEqual(['zone:130', 'zone:14', 'zone:17', 'zone:215', 'zone:85'].sort());
    expect(CONTENT.zones.filter((z) => !z.side)).toHaveLength(28);
    for (const r of CONTENT.races) expect(CONTENT.zones.find((z) => z.id === CONTENT.hero.startZone[r.id])?.side, r.id).toBe(r.faction);
    const a = loose();
    a.zones[0].side = 'orcs';
    a.hero.startZone.humain = a.zones.find((z: Loose) => z.side === 'horde').id;
    a.hero.startZone.orc = a.zones.find((z: Loose) => !z.side).id;
    const errors = validateContent(a);
    expect(errors.some((e) => e.startsWith('zones[0].side: unknown side "orcs"'))).toBe(true);
    expect(errors.some((e) => /^hero\.startZone\.humain: .*horde territory, the race is alliance/.test(e))).toBe(true);
    expect(errors.some((e) => /^hero\.startZone\.orc: .*contested, the race is horde/.test(e))).toBe(true);
  }, 30_000);

  it('gives every zone its real people per side, in races of that side or the goblin', () => {
    expect(CONTENT.npcRaces).toEqual([{ id: 'gobelin', name: 'Gobelin' }]);
    const of = (side: 'alliance' | 'horde') => new Set([...BASE.races.filter((r) => r.faction === side).map((r) => r.id), ...CONTENT.npcRaces.map((r) => r.id)]);
    for (const z of CONTENT.zones) {
      for (const side of ['alliance', 'horde'] as const) {
        for (const [race, n] of Object.entries(z.townRaces[side])) {
          expect(of(side).has(race), `${z.id} ${side} ${race}`).toBe(true);
          expect(Number.isInteger(n) && n > 0, `${z.id} ${side} ${race}`).toBe(true);
        }
      }
    }
    const people = (name: string, side: 'alliance' | 'horde') => CONTENT.zones.find((z) => z.name === name)!.townRaces[side];
    const biggest = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0];
    expect(biggest(people('Elwynn Forest', 'alliance'))).toBe('humain');
    expect(Object.keys(people('Durotar', 'horde'))).toEqual(expect.arrayContaining(['orc', 'troll']));
    expect(Object.keys(people('Dun Morogh', 'alliance'))).toEqual(expect.arrayContaining(['nain', 'gnome']));
    for (const side of ['alliance', 'horde'] as const) {
      expect(biggest(people('Tanaris', side)), `Tanaris ${side}`).toBe('gobelin');
      expect(biggest(people('Stranglethorn Vale', side)), `Stranglethorn Vale ${side}`).toBe('gobelin');
    }
    // A quest whose giver is a named human man in the client.
    const dughan = CONTENT.zones.find((z) => z.name === 'Elwynn Forest')!.quests.find((q) => q.giver === 'Marshal Dughan')!;
    expect(dughan.giverLook).toEqual({ race: 'humain', gender: 'm' });
  });

  it('refuses people of the wrong side, a count of 0, a missing side, an unknown race and a bad giver look', () => {
    const a = loose();
    a.zones[0].townRaces.horde.humain = 3;
    expect(validateContent(a).join(' ')).toMatch(/zones\[0\]\.townRaces\.horde\.humain: "humain" is no race of the horde/);
    const b = loose();
    b.zones[0].townRaces.alliance.humain = 0;
    expect(validateContent(b).join(' ')).toMatch(/zones\[0\]\.townRaces\.alliance\.humain: expected a positive integer/);
    const c = loose();
    delete c.zones[0].townRaces.horde;
    expect(validateContent(c).join(' ')).toMatch(/zones\[0\]\.townRaces\.horde: expected a map/);
    const d = loose();
    d.zones[0].townRaces.alliance.draenei = 1;
    expect(validateContent(d).join(' ')).toMatch(/townRaces\.alliance\.draenei: "draenei" is no race/);
    const e = loose();
    delete e.zones[0].townRaces;
    expect(validateContent(e).join(' ')).toMatch(/zones\[0\]\.townRaces: expected/);
    const f = loose();
    const q = f.zones[0].quests.find((x: Loose) => x.giverLook) ?? f.zones[0].quests[0];
    q.giverLook = { race: 'draenei', gender: 'm' };
    expect(validateContent(f).join(' ')).toMatch(/giverLook\.race: expected a race of the base or of npcRaces, got "draenei"/);
    q.giverLook = { race: 'gobelin', gender: 'x' };
    expect(validateContent(f).join(' ')).toMatch(/giverLook\.gender/);
    const g = loose();
    g.npcRaces.push({ id: 'humain', name: 'Humain' }, { id: 'gobelin', name: 'Bis' });
    expect(validateContent(g).join(' ')).toMatch(/npcRaces\[1\]\.id: "humain" is already a race[\s\S]*npcRaces\[2\]\.id: duplicate id "gobelin"/);
  }, 20_000);

  it('refuses a race without mount displays, a druid race without forms, and a zone whose flyer is unknown', () => {
    const a = loose();
    a.races[0].mountDisplays = [0, 5];
    expect(validateContent(a).join(' ')).toMatch(/races\[0\]\.mountDisplays/);
    const b = loose();
    delete b.races.find((r: Loose) => r.id === 'tauren').forms;
    expect(validateContent(b).join(' ')).toMatch(/forms: a race that can play the Druide/);
    const d = loose();
    d.zones[0].flyers.horde = 'npc:1';
    expect(validateContent(d).join(' ')).toMatch(/zones\[0\]\.flyers\.horde/);
    const e = loose();
    delete e.flyerNames['npc:3574'];
    expect(validateContent(e).join(' ')).toMatch(/no French name in the base's flyerNames/);
  });

  it('reports every broken reference', () => {
    const p = loose();
    p.roleClasses.tank.push('Barde');
    p.dungeons[1].id = p.dungeons[0].id;
    p.dungeons[2].bosses = [];
    p.dungeons[3].bosses[1] = 'Glougloth';
    p.zones[0].inn = 3;
    delete p.barks.afk;
    delete p.barks.offSpec;
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/roleClasses\.tank: unknown class "Barde"/);
    expect(errors).toMatch(/zones\[0\]\.inn: expected a string/);
    expect(errors).toMatch(/duplicate id/);
    // A stored map holds one boss at least; a boss is an object.
    expect(errors).toMatch(/dungeons\[2\]\.bosses: expected 1 to 40 bosses/);
    expect(errors).toMatch(/dungeons\[3\]\.bosses\[1\]: expected \{ name, loot, level, look \}/);
    expect(errors).toMatch(/barks\.afk/);
    expect(errors).toMatch(/barks\.offSpec/);
  });
});
