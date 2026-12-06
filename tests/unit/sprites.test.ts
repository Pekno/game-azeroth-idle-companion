import { describe, expect, it } from 'vitest';
import { DRAWN } from '../../src/assets/drawn.ts';
import { SCHOOLS } from '../../src/assets/types.ts';
import { CONTENT } from './helpers/content.ts';
import { NPC_ROLES, NPC_VARIANTS, npcSheetKey } from '../../src/assets/npc-sheets.ts';
import { npcSpec } from '../../src/render/actor.ts';
import { bodyFrame, POSE_FRAMES, POSES, type BodySpec } from '../../src/render/body.ts';
import { townTitle, trainerLook } from '../../src/render/inn-scene.ts';
import { canPlay, mateLook, playableClasses, raceById, sideClasses, sideRace, zoneRace } from '../../src/sim/hero.ts';
import { GENDERS, type ItemKind } from '../../src/sim/types.ts';

const pack = CONTENT;
const A = DRAWN;

function spec(race: string, cls: string, gender: 'm' | 'f', weapon?: ItemKind, offhand?: ItemKind): BodySpec {
  const outfit = A.outfits[cls];
  return { look: A.heroes[race], gender, col: pack.classes[cls].color, outfit, weapon, offhand, quiver: outfit.attack === 'shoot', school: A.schools[outfit.school], side: true };
}

describe('character sprites', () => {
  it('every playable class has an outfit, every school six tones', () => {
    for (const cls of playableClasses(pack)) expect(A.outfits[cls], cls).toBeDefined();
    for (const s of SCHOOLS) expect(A.schools[s]).toHaveLength(6);
  });

  it('every race, gender, class, pose and frame draws whole pixels in a sane box', () => {
    const weapons: Array<[ItemKind | undefined, ItemKind | undefined]> = [
      [undefined, undefined], ['sword', 'shield'], ['dagger', 'dagger'], ['staff', 'offhand'], ['bow', undefined], ['gun', undefined], ['polearm', undefined], ['axe', 'fist'], ['wand', undefined], ['mace', 'shield'], ['crossbow', undefined],
    ];
    const bad: string[] = [];
    const color = /^(#[0-9a-f]{6}|rgb\(\d+,\d+,\d+\))$/i;
    for (const race of pack.races) {
      for (const cls of playableClasses(pack)) {
        for (const g of GENDERS) {
          for (const [w, o] of weapons) {
            for (const pose of POSES) {
              for (let f = 0; f < POSE_FRAMES[pose]; f++) {
                const { rects, ax, ay } = bodyFrame(spec(race.id, cls, g, w, o), pose, f);
                const at = `${race.id} ${cls} ${g} ${w}/${o} ${pose} ${f}`;
                if (rects.length < 20 || !Number.isFinite(ax) || !Number.isFinite(ay)) bad.push(`${at}: ${rects.length} rects, anchor ${ax},${ay}`);
                for (const [x, y, wd, h, c] of rects) {
                  // A staff raised high or a blade thrust forward may leave the body's box, never by much, nor under the ground.
                  const ok = Number.isInteger(x) && Number.isInteger(y) && wd > 0 && h > 0 && color.test(c) && x >= -6 && x + wd <= 36 && y >= -12 && y + h <= ay;
                  if (!ok) bad.push(`${at}: [${x}, ${y}, ${wd}, ${h}, ${c}]`);
                }
              }
            }
          }
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('standing characters touch the ground at the anchor, ghosts float, and lying ones lie flat', () => {
    for (const race of pack.races) {
      expect(Math.max(...bodyFrame(spec(race.id, 'Guerrier', 'm', 'sword'), 'ghost', 0).rects.map(([, y, , h]) => y + h))).toBeLessThan(24);
      for (const pose of POSES.filter((p) => p !== 'ghost')) {
        const { rects, ay } = bodyFrame(spec(race.id, 'Guerrier', 'm', 'sword'), pose, 0);
        expect(Math.max(...rects.map(([, y, , h]) => y + h)), `${race.id} ${pose}`).toBe(ay);
      }
      const lying = bodyFrame(spec(race.id, 'Mage', 'f', 'staff'), 'lying', 0).rects;
      const w = Math.max(...lying.map(([x, , wd]) => x + wd)) - Math.min(...lying.map(([x]) => x));
      const h = Math.max(...lying.map(([, y, , hh]) => y + hh)) - Math.min(...lying.map(([, y]) => y));
      expect(w).toBeGreaterThan(h);
    }
  });

  it('the hero looks to the side in the scenes and ahead on the creation screen', () => {
    const at = (side: boolean) => bodyFrame({ ...spec('humain', 'Mage', 'm', 'staff'), side }, 'idle', 0).rects.filter((r) => r[4] === A.heroes.humain.eye).map((r) => r[0]);
    expect(at(false)).toEqual([6, 9]);
    expect(at(true)).toEqual([7, 10]);
  });

  it('an NPC is drawn from the sheet of its role × race × gender, the quest giver in one of three outfits', () => {
    for (const role of NPC_ROLES) {
      for (const [race, gender] of [['troll', 'f'], ['humain', 'm'], ['gobelin', 'f']] as const) {
        const s = npcSpec(role, { race, gender });
        expect(s.sheet).toEqual({ kind: 'npc', key: npcSheetKey(role, race, gender) });
        expect(s).toMatchObject({ id: role, race, gender });
      }
    }
    expect(npcSpec('innkeeper', { race: 'troll', gender: 'f' }).sheet?.key).toBe('innkeeper.troll.f');
    expect(npcSpec('blacksmith', { race: 'nain', gender: 'm' }).sheet?.key).toBe('blacksmith.nain.m');
    expect(npcSpec('professionTrainer', { race: 'gobelin', gender: 'f' }).sheet?.key).toBe('professionTrainer.gobelin.f');
    expect(npcSpec('merchant', { race: 'tauren', gender: 'm' }).sheet?.key).toBe('merchant.tauren.m');
    const keys = new Set<string>();
    for (let v = 1; v <= NPC_VARIANTS.questGiver; v++) keys.add(npcSpec('questGiver', { race: 'orc', gender: 'm' }, v).sheet!.key);
    expect([...keys]).toEqual(['questGiver.1.orc.m', 'questGiver.2.orc.m', 'questGiver.3.orc.m']);
  });

  it('the Town’s titles agree with the gender, and the flight master’s name the side’s flyer', () => {
    expect(townTitle('quartermaster', 'm', 'gryphons')).toBe('Intendant');
    expect(townTitle('quartermaster', 'f', 'gryphons')).toBe('Intendante');
    expect(townTitle('forge', 'm', 'gryphons')).toBe('Forgeron');
    expect(townTitle('forge', 'f', 'gryphons')).toBe('Forgeronne');
    expect(townTitle('professions', 'm', 'gryphons')).toBe('Maître des métiers');
    expect(townTitle('professions', 'f', 'gryphons')).toBe('Maîtresse des métiers');
    expect(townTitle('merchant', 'm', 'gryphons')).toBe('Fournitures générales');
    expect(townTitle('merchant', 'f', 'gryphons')).toBe('Fournitures générales');
    expect(townTitle('trainer', 'm', 'gryphons', 'guerriers')).toBe('Maître des guerriers');
    expect(townTitle('trainer', 'f', 'gryphons', 'mages')).toBe('Maîtresse des mages');
    expect(townTitle('flight', 'm', 'gryphons')).toBe('Maître des gryphons');
    expect(townTitle('flight', 'f', 'gryphons')).toBe('Maîtresse des gryphons');
    expect(townTitle('flight', 'm', 'hippogriffes')).toBe('Maître des hippogriffes');
    expect(townTitle('flight', 'f', 'chauves-souris')).toBe('Maîtresse des chauves-souris');
    expect(townTitle('flight', 'm', 'coursiers du vent')).toBe('Maître des coursiers du vent');
    expect(townTitle('flight', 'f', 'coursiers du vent')).toBe('Maîtresse des coursiers du vent');
  });

  it('sideRace: a race of the hero’s faction and a gender, the same for the same key', () => {
    for (const hero of ['humain', 'orc']) {
      const side = pack.races.filter((r) => r.faction === raceById(pack, hero)!.faction).map((r) => r.id);
      const seen = new Set<string>();
      const genders = new Set<string>();
      for (let i = 0; i < 60; i++) {
        const key = `zone-${i}:innkeeper`;
        const a = sideRace(pack, hero, key);
        expect(side, `${hero} ${key}`).toContain(a.race);
        expect(sideRace(pack, hero, key)).toEqual(a);
        seen.add(a.race);
        genders.add(a.gender);
      }
      // Towns have their own faces: every race of the side shows up, men and women.
      expect([...seen].sort()).toEqual([...side].sort());
      expect([...genders].sort()).toEqual(['f', 'm']);
    }
  });

  it('zoneRace: the zone’s own people by their weights, the same for the same key', () => {
    const side = (hero: string) => pack.races.filter((r) => r.faction === raceById(pack, hero)!.faction).map((r) => r.id);
    const zone = { townRaces: { alliance: { humain: 12, nain: 1, gnome: 0 }, horde: { orc: 12, troll: 1 } } };
    for (const [hero, common, rare] of [['humain', 'humain', 'nain'], ['orc', 'orc', 'troll']] as const) {
      let n = 0;
      let rares = 0;
      const genders = new Set<string>();
      for (let i = 0; i < 200; i++) {
        const key = `z:${i}:innkeeper`;
        const a = zoneRace(pack, zone, hero, key);
        expect(zoneRace(pack, zone, hero, key)).toEqual(a);
        expect([common, rare], `${hero} ${key}`).toContain(a.race);
        n++;
        if (a.race === rare) rares++;
        genders.add(a.gender);
      }
      expect(rares / n).toBeLessThan(0.2);
      expect(rares).toBeGreaterThan(0);
      expect([...genders].sort()).toEqual(['f', 'm']);
    }
    // A side with nobody falls back to the side's races.
    const empty = { townRaces: { alliance: {}, horde: {} } };
    for (const hero of ['humain', 'orc']) for (let i = 0; i < 20; i++) expect(side(hero)).toContain(zoneRace(pack, empty, hero, `k${i}`).race);
    expect(zoneRace(pack, empty, 'orc', 'k1')).toEqual(sideRace(pack, 'orc', 'k1'));
  });

  it('zoneRace on the real world: a goblin where only goblins serve, on either side', () => {
    for (const side of ['alliance', 'horde'] as const) {
      const hero = pack.races.find((r) => r.faction === side)!.id;
      const zone = pack.zones.find((z) => Object.keys(z.townRaces[side]).length > 0 && Object.keys(z.townRaces[side]).every((r) => r === 'gobelin'));
      expect(zone, `a zone with only goblins for the ${side}`).toBeDefined();
      for (let i = 0; i < 10; i++) expect(zoneRace(pack, zone!, hero, `${zone!.id}:k${i}`).race).toBe('gobelin');
    }
    for (const z of pack.zones) for (const hero of ['humain', 'orc']) {
      const side = raceById(pack, hero)!.faction as 'alliance' | 'horde';
      const allowed = Object.keys(z.townRaces[side]);
      const r = zoneRace(pack, z, hero, `${z.id}:innkeeper`).race;
      if (allowed.length) expect(allowed, z.id).toContain(r);
    }
  });

  it('trainerLook: the zone’s people when the race plays the class, else a race of the side that does', () => {
    let zones = 0;
    let falls = 0;
    for (const z of pack.zones) for (const hero of ['humain', 'orc']) {
      const faction = raceById(pack, hero)!.faction;
      for (const cls of sideClasses(pack, hero, playableClasses(pack))) {
        const key = `${z.id}:trainer`;
        const look = trainerLook(pack, z, hero, key, cls);
        expect(canPlay(pack, look.race, cls), `${z.id} ${hero} ${cls}`).toBe(true);
        expect(raceById(pack, look.race)!.faction).toBe(faction);
        expect(trainerLook(pack, z, hero, key, cls)).toEqual(look);
        const zr = zoneRace(pack, z, hero, key);
        if (canPlay(pack, zr.race, cls)) { expect(look).toEqual(zr); zones++; }
        else { expect(look).toEqual(mateLook(pack, hero, key, cls)); falls++; }
      }
    }
    expect(zones).toBeGreaterThan(0);
    expect(falls).toBeGreaterThan(0);
  });
});
