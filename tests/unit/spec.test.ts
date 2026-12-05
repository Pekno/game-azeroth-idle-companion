import { describe, expect, it } from 'vitest';
import { CONTENT, dj, game, saveWith } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { equipMember } from '../../src/sim/guild.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { gearScoreOf } from '../../src/sim/mate-gear.ts';
import { classRoles, heroKit, playableClasses, soloStyle } from '../../src/sim/hero.ts';
import { canWear, fitScore, gearScore, isUpgrade, makeItem, peerGroup, peersOf, roleFit, valueFit, wants } from '../../src/sim/items.ts';
import { choose, rollsStep, spawnRoll, type RollPlan } from '../../src/sim/loot.ts';
import { companionMate, guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { addBag, isJunk, mateGot, mateWants, usable } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun } from '../../src/sim/run.ts';
import { zoneGroupInit } from '../../src/sim/zone.ts';
import type { ClassId, GuildMember, Item, Role } from '../../src/sim/types.ts';

/*
 * The spec (Classic's role): an item's worth depends on the wearer's class and role (items.ts roleFit), for the hero's
 * gear score and choices, and for strangers' and members' own.
 */

const FIT = CONFIG.gear.fit;
const piece = (over: Partial<Item>): Item => ({
  name: 'Pièce du test', quality: 'blue', kind: 'chest', slot: 'chest', type: 'Tissu', use: [], level: 40, price: 10, stats: [], ...over,
});
const clothInt = (over: Partial<Item> = {}): Item => piece({ type: 'Tissu', stats: [{ stat: 'Intelligence', v: 20 }, { stat: 'Esprit', v: 13 }], ...over });
const plateStr = (over: Partial<Item> = {}): Item => piece({ type: 'Plaques', stats: [{ stat: 'Force', v: 20 }, { stat: 'Endurance', v: 13 }], ...over });
const fit = (it: Item, cls: ClassId, role: Role, level = 60): number => roleFit(it, CONTENT, cls, role, level);

describe('roleFit and fitScore', () => {
  it('a Holy paladin values an Intellect/Spirit cloth chest over a Strength/Stamina plate one, a Retribution paladin the reverse', () => {
    const cloth = clothInt();
    const plate = plateStr();
    expect(fitScore(cloth, CONTENT, 'Paladin', 'heal', 60)).toBeGreaterThan(fitScore(plate, CONTENT, 'Paladin', 'heal', 60));
    expect(fitScore(plate, CONTENT, 'Paladin', 'dps', 60)).toBeGreaterThan(fitScore(cloth, CONTENT, 'Paladin', 'dps', 60));
    expect(fit(cloth, 'Paladin', 'heal')).toBe(1);
    // Strength is worth nothing to a healer: the floor, and the whole plate costs the healer no armor step.
    expect(fit(piece({ type: 'Plaques', stats: [{ stat: 'Force', v: 10 }] }), 'Paladin', 'heal')).toBe(FIT.min);
    // Same level, same quality: the plain score is the same, only the fit differs.
    expect(Math.round(fit(cloth, 'Paladin', 'heal') * 100)).toBeGreaterThan(Math.round(fit(plate, 'Paladin', 'heal') * 100));
  });

  it('a warrior tank’s leather Stamina piece costs one armor step (Protection: the armor cost is 1)', () => {
    const leather = piece({ type: 'Cuir', stats: [{ stat: 'Endurance', v: 10 }] });
    const mail = piece({ type: 'Mailles', stats: [{ stat: 'Endurance', v: 10 }] });
    // Mail is the warrior's heaviest before 40: whole; leather is one step under.
    expect(fit(mail, 'Guerrier', 'tank', 30)).toBe(1);
    expect(fit(leather, 'Guerrier', 'tank', 30)).toBeCloseTo(1 - FIT.armorStep, 9);
    // At 40 the plate is the heaviest: leather is two steps under.
    expect(fit(leather, 'Guerrier', 'tank', 40)).toBeCloseTo(1 - 2 * FIT.armorStep, 9);
    // A Fury warrior pays half.
    expect(fit(leather, 'Guerrier', 'dps', 30)).toBeLessThan(1);
    expect(fit(piece({ type: 'Cuir', stats: [{ stat: 'Force', v: 10 }] }), 'Guerrier', 'dps', 30)).toBeCloseTo(1 - 0.5 * FIT.armorStep, 9);
  });

  it('a stat-less cloth piece is bare for a warrior, whole for a mage', () => {
    const robe = piece({ type: 'Tissu', stats: [] });
    expect(fit(robe, 'Guerrier', 'tank', 30)).toBeCloseTo(FIT.bare * (1 - 2 * FIT.armorStep), 9);
    expect(fit(robe, 'Mage', 'dps')).toBe(1);
    // A stat-less piece of the class's own armor type, or a weapon, is whole.
    expect(fit(piece({ type: 'Mailles', stats: [] }), 'Guerrier', 'tank', 30)).toBe(1);
    expect(fit(piece({ kind: 'sword', slot: 'weapon', type: undefined, stats: [] }), 'Guerrier', 'tank', 30)).toBe(1);
  });

  it('every fit is in [0.15, 1]; an unknown stat weighs nothing; no spec, no change', () => {
    for (const cls of Object.keys(CONTENT.classes).filter((c) => CONTENT.classes[c].hero)) {
      for (const role of classRoles(CONTENT, cls)) {
        for (const it of [clothInt(), plateStr(), piece({ stats: [{ stat: 'Chance', v: 5 }] }), piece({ type: 'Cuir', stats: [] })]) {
          const f = fit(it, cls, role, 30);
          expect(f, `${cls} ${role}`).toBeGreaterThanOrEqual(0.15);
          expect(f).toBeLessThanOrEqual(1);
        }
      }
    }
    expect(fit(piece({ stats: [{ stat: 'Chance', v: 5 }] }), 'Mage', 'dps')).toBe(FIT.min);
    expect(fit(plateStr(), 'Mage', 'tank')).toBe(1);
  });

  it('wants: it can be worn and the fit reaches the Need threshold', () => {
    expect(wants(clothInt(), CONTENT, 'Paladin', 'heal', 60)).toBe(true);
    expect(wants(plateStr(), CONTENT, 'Paladin', 'heal', 60)).toBe(false);
    expect(wants(plateStr(), CONTENT, 'Paladin', 'dps', 60)).toBe(true);
    // Not wearable: a mage never wants plate, whatever its stats.
    expect(wants(piece({ type: 'Plaques', stats: [{ stat: 'Intelligence', v: 10 }] }), CONTENT, 'Mage', 'dps', 60)).toBe(false);
    expect(wants(clothInt(), CONTENT, 'Mage', 'dps', 60)).toBe(true);
  });

  it('the gear score is the sum of the fit scores of the worn items, for a role', () => {
    const g = game(1, { cls: 'Paladin', level: 40, role: 'heal' });
    g.player.equipment = { chest: plateStr(), head: clothInt({ slot: 'head', kind: 'helm' }) };
    const total = (role: Role) => fitScore(g.player.equipment.chest, CONTENT, 'Paladin', role, 40) + fitScore(g.player.equipment.head, CONTENT, 'Paladin', role, 40);
    expect(gearScore(g.player, CONTENT)).toBe(total('heal'));
    expect(g.gearScore()).toBe(total('heal'));
    expect(g.gearScore('dps')).toBe(total('dps'));
    expect(g.gearScore('heal')).not.toBe(g.gearScore('dps'));
    // A broken piece counts nothing.
    Object.assign(g.player.equipment.chest!, { maxDur: 100, dcost: 24, dur: 0 });
    expect(g.gearScore('dps')).toBe(fitScore(g.player.equipment.head, CONTENT, 'Paladin', 'dps', 40));
  });
});

describe('the hero chooses by their spec', () => {
  it('a Holy paladin wants and auto-equips the cloth piece over the plate one', () => {
    const g = game(2, { cls: 'Paladin', level: 40, role: 'heal' });
    g.player.autoEquip = true;
    g.player.equipment = {};
    const cloth = clothInt({ level: 36, req: 30 });
    const plate = plateStr({ level: 36, req: 30 });
    expect(usable(g, cloth)).toBe(true);
    expect(usable(g, plate)).toBe(false);
    expect(isUpgrade(g.player, plate, CONTENT)).toBe(false);
    expect(isUpgrade(g.player, cloth, CONTENT)).toBe(true);
    addBag(g, cloth);
    expect(g.player.equipment.chest).toBe(cloth);
    // The plate is no upgrade even at a higher level and quality, when its fit score is lower; it is junk to the innkeeper.
    const big = plateStr({ level: 44, req: 30, quality: 'purple' });
    expect(fitScore(big, CONTENT, 'Paladin', 'heal', 40)).toBeLessThan(fitScore(cloth, CONTENT, 'Paladin', 'heal', 40));
    expect(isUpgrade(g.player, big, CONTENT)).toBe(false);
    expect(isJunk(g, big)).toBe(true);
    // The same piece is an upgrade for a Retribution paladin.
    const ret = game(2, { cls: 'Paladin', level: 40, role: 'dps' });
    ret.player.equipment = {};
    expect(isUpgrade(ret.player, big, CONTENT)).toBe(true);
  });

  it('procedural items made for a spec draw its stats first', () => {
    const src = { minLevel: 40, maxLevel: 40, itemSuffixes: ['du test'] };
    const heal = CONTENT.classes.Paladin.hero!.specs.heal!;
    const bases = CONTENT.itemBases.filter((b) => b.slot === 'chest' && b.stats.length > 2);
    expect(bases.length).toBeGreaterThan(0);
    const wt = (name: string) => heal.stats[({ Force: 'str', Agilité: 'agi', Endurance: 'sta', Intelligence: 'int', Esprit: 'spi' } as Record<string, 'str' | 'agi' | 'sta' | 'int' | 'spi'>)[name]] ?? 0;
    for (let s = 1; s <= 40; s++) {
      const it = makeItem(new Rng(s), { ...CONTENT, itemBases: bases }, 'blue', src, heal);
      const plain = makeItem(new Rng(s), { ...CONTENT, itemBases: bases }, 'blue', src);
      expect(it.name).toBe(plain.name);
      expect(it.stats).toHaveLength(plain.stats.length);
      const weight = (x: Item) => x.stats.reduce((n, st) => n + wt(st.stat), 0);
      expect(weight(it)).toBeGreaterThanOrEqual(weight(plain) - 1e-9);
    }
  });
});

describe('strangers and members choose by their own class and role', () => {
  function inRun(): { g: Game; mates: ReturnType<typeof meMate>[] } {
    const g = new Game({ content: CONTENT, seed: 3, save: { ...saveWith({ level: 40 }), zone: 'zone:40' } });
    const heal = newMember(g, g.rng.queue, 'heal', true);
    const tank = newMember(g, g.rng.queue, 'tank', true);
    // (Bare-handed, so a level-18 piece is an upgrade for them: what they already wear is the subject of mateUpgrades' own test.)
    Object.assign(heal, { cls: 'Prêtre', role: 'heal', gear: {} });
    Object.assign(tank, { cls: 'Guerrier', role: 'tank', gear: {} });
    const mates = [meMate(g, 'dps'), heal, tank];
    g.run = createRun(g, dj('dungeon:36'), 700, mates, false);
    g.mode = 'dungeon';
    return { g, mates };
  }

  it('a healer stranger plans a Need on an Intellect/Spirit cloth piece, a tank stranger doesn’t', () => {
    const { g, mates } = inRun();
    const robe = clothInt({ use: ['Prêtre', 'Mage', 'Démoniste'], level: 18 });
    expect(mateWants(g, mates[1], robe)).toBe(true);
    expect(mateWants(g, mates[2], robe)).toBe(false);
    spawnRoll(g, robe);
    const plan = g.rolls[0].plan;
    expect(plan.find((p) => p.name === mates[1].name)!.usable).toBe(true);
    expect(plan.find((p) => p.name === mates[2].name)!.usable).toBe(false);
    // And the Strength plate: the other way around.
    const plate = plateStr({ use: ['Guerrier', 'Paladin'], level: 18 });
    expect(mateWants(g, mates[1], plate)).toBe(false);
    expect(mateWants(g, mates[2], plate)).toBe(true);
  });

  it('a member wears a better piece of their spec in the slot, and not a worse one: their score follows the real gear', () => {
    const g = game(3);
    const cloth = Object.entries(CONTENT.items)
      .filter(([, x]) => x.slot === 'chest' && x.use.includes('Prêtre') && x.level <= 40 && (x.req ?? 0) <= 40 && x.type === 'Tissu' && x.quality !== 'gray')
      .sort((a, b) => fitScore(a[1], CONTENT, 'Prêtre', 'heal', 40) - fitScore(b[1], CONTENT, 'Prêtre', 'heal', 40));
    const [low, high] = [cloth[0], cloth[cloth.length - 1]];
    expect(fitScore(high[1], CONTENT, 'Prêtre', 'heal', 40)).toBeGreaterThan(fitScore(low[1], CONTENT, 'Prêtre', 'heal', 40));
    const m: GuildMember = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal', level: 40, gs: 0, gear: { chest: low[0] }, race: 'humain', gender: 'f', loyalty: 60, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 };
    g.player.guild.members.push(m);
    const before = gearScoreOf(CONTENT, m, m.gear!);
    expect(equipMember(g, m, { ...instantiate(CONTENT, high[0])!, id: high[0] })).toBe(true);
    expect(m.gear!.chest).toBe(high[0]);
    expect(m.gs).toBeGreaterThan(before);
    expect(m.gs).toBe(gearScoreOf(CONTENT, m, m.gear!));
    expect(equipMember(g, m, { ...instantiate(CONTENT, low[0])!, id: low[0] })).toBe(false);
    expect(m.gear!.chest).toBe(high[0]);
  });

  it('a teammate who won it doesn’t Need another: the next copy is no Need of theirs, and their Greed win on it no ninja’s', () => {
    const { g, mates } = inRun();
    const [, heal, tank] = mates;
    const robe = clothInt({ id: 'item:9601', use: ['Prêtre', 'Mage', 'Démoniste'], level: 18 });
    /** One roll played out: the hero passes, the teammates' plans as given (`u: 0` Needs what they want). */
    const roll = (plans: Record<string, Partial<RollPlan>>) => {
      spawnRoll(g, { ...robe });
      const r = g.rolls[g.rolls.length - 1];
      for (const pl of r.plan) Object.assign(pl, plans[pl.name]);
      choose(g, r.id, 'pass');
      rollsStep(g, CONFIG.loot.rollMs);
      return r;
    };
    const first = roll({ [heal.name]: { u: 0 }, [tank.name]: { alt: 'pass' } });
    expect(first.choices[heal.name]).toBe('need');
    expect(first.winner).toBe(heal.name);
    expect(heal.got).toEqual(['item:9601']);
    expect(mateWants(g, heal, robe)).toBe(false);
    const second = roll({ [heal.name]: { u: 0, alt: 'greed' }, [tank.name]: { alt: 'pass' } });
    expect(second.plan.find((p) => p.name === heal.name)!.usable).toBe(false);
    expect(second.choices[heal.name]).toBe('greed');
    expect(second.winner).toBe(heal.name);
    for (let t = 0; t < CONFIG.loot.reactMs.ninja + 200; t += CONFIG.tickMs) g.step();
    expect(g.run!.kickOffer).toBeNull();
  });

  it('a member or a recruit keeps what they won (MemberSave.got): their seat in the next run doesn’t want another', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: saveWith({ level: 40 }) });
    const robe = clothInt({ id: 'item:9602', use: ['Prêtre'], level: 18 });
    const priest = (name: string): GuildMember => ({
      name, cls: 'Prêtre', race: 'humain', gender: 'f', role: 'heal', level: 40, loyalty: 60, gs: 500, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
    });
    const gm = priest('Membre');
    const fr = priest('Amie');
    g.player.guild.members.push(gm);
    g.player.guild.members.push(fr);
    const seat = guildMate(gm, false);
    const walk = companionMate(fr);
    expect(mateWants(g, seat, robe) && mateWants(g, walk, robe)).toBe(true);
    mateGot(g, seat, robe);
    mateGot(g, walk, robe);
    expect([gm.got, fr.got]).toEqual([['item:9602'], ['item:9602']]);
    expect(mateWants(g, guildMate(gm, false), robe)).toBe(false);
    expect(mateWants(g, companionMate(fr), robe)).toBe(false);
    // A stranger of the same name is nobody's saved self; an item with no template (a procedural one) is never had.
    expect(mateWants(g, { ...guildMate(gm, false), guild: false }, robe)).toBe(true);
    expect(mateWants(g, guildMate(gm, false), { ...robe, id: undefined })).toBe(true);
  });
});

describe('the spec', () => {
  it('a Paladin created with role dps has hero.role and style dps; the defaults per class', () => {
    expect(game(1, { cls: 'Paladin', role: 'dps' }).hero).toMatchObject({ role: 'dps', style: 'dps' });
    expect(game(1, { cls: 'Guerrier', role: 'tank' }).hero).toMatchObject({ role: 'tank', style: 'tank' });
    const def = (cls: ClassId) => heroKit(CONTENT, cls, 'humain').role;
    expect(def('Guerrier')).toBe('dps');
    expect(def('Paladin')).toBe('dps');
    expect(def('Prêtre')).toBe('dps');
    for (const c of playableClasses(CONTENT)) expect(def(c)).toBe('dps');
    expect(def('Mage')).toBe('dps');
    expect(soloStyle(classRoles(CONTENT, 'Paladin'))).toBe('dps');
    // A role the class doesn't play falls back to the default spec.
    expect(heroKit(CONTENT, 'Mage', 'humain', 'm', 'heal').role).toBe('dps');
    expect(game(1, { cls: 'Mage', role: 'heal' }).player.role).toBe('dps');
  });

  it('refreshHero after a change of player.role changes the style and the roles stay', () => {
    const g = game(5, { cls: 'Paladin', role: 'heal' });
    expect(g.hero.style).toBe('heal');
    g.player.role = 'dps';
    expect(g.hero.style).toBe('heal');
    g.refreshHero();
    expect(g.hero).toMatchObject({ role: 'dps', style: 'dps', roles: ['tank', 'heal', 'dps'] });
  });

  it('the zone seat follows the spec', () => {
    const g = game(6, { cls: 'Paladin', role: 'dps' });
    expect(g.group.find((m) => m.me)!.role).toBe('dps');
    const t = game(6, { cls: 'Paladin', role: 'tank' });
    expect(t.group.find((m) => m.me)!.role).toBe('tank');
    t.player.role = 'heal';
    t.refreshHero();
    t.group = [];
    zoneGroupInit(t);
    expect(t.group[0].role).toBe('heal');
  });
});

describe('the PvP gear in the peers (#243)', () => {
  // A rank good and a faction good are valued against their slot's peers, the other goods among them: a fit that is neither zero nor beyond the best of its kind.
  const wearable = (ids: string[]) => ids.map((id) => CONTENT.items[id]).find((it) => it?.slot && it.quality !== 'white' && canWear(it, CONTENT, 'Guerrier', 60, undefined) && valueFit(it, CONTENT, 'Guerrier', 'dps', 60) > 0);
  const inRange = (it: Item) => {
    const f = valueFit(it, CONTENT, 'Guerrier', 'dps', 60);
    expect(f).toBeLessThanOrEqual(1);
    expect(f).toBeGreaterThan(CONFIG.gear.fit.min);
  };
  it('a rank piece has a fit within the peers', () => {
    const it = wearable((CONTENT.pvp?.rankGoods ?? []).map((g) => g.item));
    expect(it).toBeTruthy();
    inRange(it!);
    expect(peersOf(CONTENT).get(peerGroup(it!))).toContain(it);
  });
  it('a faction good has a fit within the peers', () => {
    const it = wearable(Object.values(CONTENT.pvp?.factions ?? {}).flatMap((f) => f.goods.map((g) => g.item)));
    expect(it).toBeTruthy();
    inRange(it!);
    expect(peersOf(CONTENT).get(peerGroup(it!))).toContain(it);
  });
});
