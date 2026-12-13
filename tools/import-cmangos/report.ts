import { BASE, buildContent } from '../../src/content/index.ts';
import type { Content, MobDef, QuestDef, ZoneDef } from '../../src/content/types.ts';
import { expectedDrops } from '../../src/sim/loot-table.ts';
import { isRareRank, respawnMs } from '../../src/sim/rares.ts';
import { classRoles } from '../../src/sim/hero.ts';
import { heroSet } from '../../src/sim/sets.ts';
import { durationText } from '../../src/sim/text.ts';
import type { Quality } from '../../src/sim/types.ts';
import { runChance } from '../../src/sim/wishlist.ts';
import { eligibleMobs, encounterWeight } from '../../src/sim/zone.ts';
import type { ReputationDef, World } from '../../src/content/types.ts';
import type { BuildReport, QuestTally, ZoneReport } from './build.ts';
import { AURA_MAP, EFFECT_MAP } from './spells.ts';
import { talentTotals } from './talents.ts';

/*
 * The import report (local/import/data-report.txt), to read before playing the world: what each zone's encounter table
 * looks like, what 100 kills there drop (exact expectations from the tables), what was left out, and each dungeon's and
 * raid's wing, bosses, packs and drops.
 */

/** The talents section: the totals only (the whole trees, every effect and where it landed, are in talents-report.txt). */
function talentSection(r: BuildReport, L: string[]): void {
  const t = r.combat?.talents;
  if (!t) return;
  L.push('', '== Talents ==', ...talentTotals(t).map((l) => `  ${l}`), '  The trees, effect by effect: local/import/talents-report.txt.');
}

/** The racials section: each race's racials and where each effect landed. */
function racialSection(r: BuildReport, L: string[]): void {
  const t = r.combat?.racials;
  if (!t) return;
  L.push('', '== Racials ==', ...t.map((l) => `  ${l}`));
}

/** The spells section: each class's lines and ranks with the trainers' prices, the creatures' spells kept and dropped, the coefficients. */
function spellReport(r: BuildReport, L: string[]): void {
  const c = r.combat;
  if (!c || !c.classes.length) return;
  const gold = (copper: number) => `${(copper / 10000).toFixed(1)} g`;
  L.push('', '== Spells ==');
  for (const k of c.classes) {
    L.push('', `-- ${k.cls}: ${k.lines.length} lines, ${k.lines.reduce((n, l) => n + l.ranks.length, 0)} ranks, ${gold(k.total)} of training from level 1 to 60 --`);
    for (const l of k.lines) {
      L.push(`  ${pad(l.line, 26)} ${l.ranks.map((x) => `r${x.rank} ${x.id}@${x.level}${x.from === 'trainer' ? ` ${gold(x.price)}` : ` (${x.from})`}`).join(', ')}`);
    }
  }
  for (const p of c.pets ?? []) {
    L.push('', `-- pet ${p.creature} ${p.name} --`);
    for (const l of p.lines) L.push(`  ${pad(l.line, 26)} ${l.ranks.map((x) => `r${x.rank} ${x.id}@L${x.level}`).join(', ')}`);
  }
  L.push('', `${c.spellsKept} spells in the world; ${c.emptied} creature spells left with no modeled effect (dropped).`);
  L.push(`Creatures' spells dropped whole for a charm the game does not play (${c.charmed.length}): ${c.charmed.map((x) => `${x.id} ${x.name}${x.casters.length ? ` (cast by ${x.casters.join(', ')})` : ''}`).join('; ') || 'none'}.`);
  L.push(`Creatures that start a fight with a mana their EventAI sets (${c.startMana.length}): ${c.startMana.map((x) => `${x.entry} ${x.name} ${x.mana}`).join(', ') || 'none'}.`);
  L.push(`Creatures: ${c.creatures.total}, ${c.creatures.withSpells} with spells; ${c.creatures.noMelee.length} with no melee damage${c.creatures.noMelee.length ? `: ${c.creatures.noMelee.map((x) => `${x.entry} ${x.name}`).join(', ')}` : ''}.`);
  const im = c.creatures.immunities;
  L.push(`Immunities (creature_immunities): ${im.effects} creatures with an effect immunity, ${im.auras} with an aura immunity${im.unknownAuras.length ? `; aura ids no enum holds (left out): ${im.unknownAuras.map(([v, n]) => `${v} on ${n}`).join(', ')}` : ''}${im.otherTypes.length ? `; types not read: ${im.otherTypes.map(([t, n]) => `${t} (${n} rows)`).join(', ')}` : ''}.`);
  const k = c.casts;
  L.push('', 'Casts (what each creature casts and when), by source: creatures / casts');
  L.push(`  written lists (bosses/*.json): ${k.creatures.file} bosses, ${k.casts.file} casts; ${k.silent.length} more declared silent`);
  L.push(`  the dump's creature_spell_list: ${k.creatures.list} bosses, ${k.casts.list} casts; ${k.creatures.listOther} other creatures, ${k.casts.listOther} casts`);
  L.push(`  EventAI (bosses with no file and no list): ${k.creatures.ai} bosses, ${k.casts.ai} casts`);
  const o = k.others;
  L.push(`  Creatures that are not bosses, by cast source: EventAI only ${o.ai}, the dump's list only ${o.list}, both ${o.both}, none (they cast nothing) ${o.none}; ${o.aiCasts} EventAI casts`);
  L.push(`  EventAI casts kept, by event type: ${k.events.kept.map(([t, n]) => `${t} x${n}`).join(', ') || 'none'}`);
  L.push('  EventAI rows left out, by event and reason:', ...(k.events.left.length ? k.events.left.map(([why, n]) => `    ${lpad(n, 5)}  ${why}`) : ['    none']));
  L.push(`  Bars (creature_template_spells, which the core never reads) dropped: ${k.bars.creatures} creatures, ${k.bars.spells} spells; ${k.bars.castSomething} of them cast their EventAI or list spells instead, ${k.bars.castNothing} cast nothing`);
  L.push(`  Phases (not bosses): ${k.phases.masked} creatures with casts under an inverse phase mask (rows masked in the phase it starts in are left out), ${k.phases.changing} change phase (actions 22 and 23: the fight plays the first phase only)`);
  L.push(`  C++ scripted creatures with a bar and no casts: ${k.scripted.bosses} bosses (their real spells are in the boss scripts), ${k.scripted.others.length} others, silent:`,
    ...k.scripted.others.map((x) => `    ${x.entry} ${x.name} (L${x.level} ${x.rank}) ${x.script}, bar of ${x.bar}`));
  L.push('  Left out, by reason:', ...(k.left.length ? k.left.map(([why, n]) => `    ${lpad(n, 5)}  ${why}`) : ['    none']));
  L.push(`  Bosses with EventAI phase masks (their casts are played in any phase): ${k.phaseMasks.length ? k.phaseMasks.map((b) => `${b.entry} ${b.name}`).join(', ') : 'none'}.`);
  L.push(`  Silent bosses (${k.silent.length}):`, ...k.silent.map((b) => `    ${b.entry} ${b.name}: ${b.reason}`));
  L.push(`  Bosses with no source (${k.noSource.length}):${k.noSource.length ? ' ' + k.noSource.map((b) => `${b.entry} ${b.name}`).join(', ') : ' none'}`);
  if (k.failures.length) L.push(`  Failures (a written-list cast dropped, a main spell lost), ${k.failures.length}:`, ...k.failures.map((f) => `    ${f}`));
  const g = c.ranged;
  const names = (xs: Array<{ entry: number; name: string }>, n = 12) => xs.slice(0, n).map((b) => `${b.entry} ${b.name}`).join(', ') + (xs.length > n ? `, ... (${xs.length - n} more)` : '');
  const hist = (xs: Array<[number, number]>) => xs.map(([k, n]) => `${k} x${n}`).join(', ') || 'none';
  L.push('', 'Ranged creatures and flee (EventAI action 57 SET_RANGED_MODE and 25 FLEE_FOR_ASSIST, the main spells):');
  L.push(`  creatures with a ranged field: ${g.creatures.ai + g.creatures.list + g.creatures.both}; main spell from EventAI (cast flag 0x100) ${g.creatures.ai}, from the list (Flags & 2) ${g.creatures.list}, both ${g.creatures.both}`);
  L.push(`  mode, type x chase: ${g.modes.map(([k, n]) => `${k} x${n}`).join('; ') || 'none'}; type 3 (never melee) ${g.noMelee}`);
  L.push(`  meleeBelow (back to melee for good under that life %): ${hist(g.meleeBelow)}`);
  L.push(`  casts: mode ranged ${g.casts.ranged}, mode melee ${g.casts.melee}, near ${g.casts.near}, free ${g.casts.free}, list chance ${g.casts.chance}; creatures with twin casts (same spell in both modes) ${g.twins}`);
  L.push(`  flee (life %): ${hist(g.flee)}; ${g.fleeBosses} of them bosses`);
  L.push('  left out, by reason:', ...(g.left.length ? g.left.map(([why, n]) => `    ${lpad(n, 5)}  ${why}`) : ['    none']));
  L.push(`  action 57 and no kept main spell (the creature fights in melee), ${g.noMain.length}: ${names(g.noMain)}`);
  L.push(`  a kept main spell and no action 57 (the casts play, nothing stands back), ${g.mainNoMode.length}: ${names(g.mainNoMode)}`);
  L.push(`  ranged creatures whose bar is replaced by their casts: ${g.barReplaced}`);
  L.push(`  ranged creatures whose main EventAI spell has no mode (in melee mode it is cast whenever it can be paid; the core's behaviour): ${g.mainNoStance}`);
  L.push(`  creatures with a costed mana cast and no mana (they never cast it): ${g.zeroMana.length}, ${g.zeroMana.filter((z) => z.ranged).length} ranged: ${names(g.zeroMana, 14)}`);
  if (g.notes.length) L.push(`  creature_spell_list notes (${g.notes.length}):`, ...g.notes.map((n) => `    ${n}`));
  if (c.scriptTargeted.length) L.push(`  Script-target spells (implicit targets 7/8, landing on the creatures spell_script_target names): ${c.scriptTargeted.length}: ${c.scriptTargeted.join(', ')}`);
  if (c.noRadius.length) L.push(`  Area effects with no radius in the client's table (kept without an \`area\`): ${c.noRadius.length}: ${c.noRadius.slice(0, 8).join(', ')}`);
  if (c.petFallbacks.length) L.push(`Hunter pets with no pet_levelstats row of their own (the default hunter pet's, creature 1, are used): ${c.petFallbacks.join(', ')}.`);
  if (c.hunterPets) {
    const h = c.hunterPets;
    const ranks = (l: { line: string; ranks: Array<{ rank: number; level: number }> }): string => `${l.line} ${l.ranks.map((r) => `${r.rank}@${r.level}`).join(' ')}`;
    L.push('', `Hunter pets: ${h.families.length} families; every one learns ${h.general.map(ranks).join('; ')}.`);
    for (const f of h.families) L.push(`- ${f.id} ${f.name} (passive ${f.passive}: damage ${f.dmgPct} %, armor ${f.armorPct} %, health ${f.hpPct} %): ${f.lines.map(ranks).join('; ')}`);
    if (h.left.length) L.push(`Left out on purpose: ${h.left.join(', ')}.`);
    if (h.absent.length) L.push(`Skill line spells the dump lacks (the modern client's): ${h.absent.join(', ')}.`);
    if (h.tameable) L.push(`Tameable world creatures: ${h.tameable.total} (${Object.entries(h.tameable.byFamily).map(([k, n]) => `${k}: ${n}`).join(', ')}), ${h.tameable.withSpells} of them knowing abilities.`);
  }
  L.push('', 'Effects and auras dropped from the lenient (creature) spells, by id (listed skips included), with examples:');
  const listed = (k: string): boolean => {
    const [type, id] = k.split(':');
    return type === 'effect' ? EFFECT_MAP[Number(id)] === 'skip' : AURA_MAP[Number(id)]?.kind === 'skip';
  };
  for (const [k, t] of c.dropped) L.push(`  ${lpad(t.n, 6)}  ${pad(k, 11)} ${/^(effect|aura):\d+$/.test(k) ? (listed(k) ? 'listed skip  ' : 'unmodeled    ') : ''}${t.examples.join(', ')}`);
  L.push('', `Class magic spells whose client coefficient (SpellEffect.EffectBonusCoefficient) differs from the dump's by more than 10 %: ${c.deviations.length}.`);
  for (const d of c.deviations) L.push(`  ${pad(d.name, 26)} r${d.rank} ${d.id}: client ${d.client.toFixed(3)}, expected ${d.expected.toFixed(3)} (${d.source})`);
}

const pct = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1)} %`;
const pad = (s: string | number, n: number) => String(s).padEnd(n).slice(0, n);
const lpad = (s: string | number, n: number) => String(s).padStart(n);

/**
 * Expected drops per kill in a zone, by quality, plus what waits in the bag for the innkeeper (no slot, or
 * gray) and the bag slots that takes (each item over its stack).
 */
export function zoneDrops(world: World, zoneId: string): Record<Quality | 'sold' | 'slots', number> {
  const content = world as unknown as Content;
  const out: Record<Quality | 'sold' | 'slots', number> = { gray: 0, white: 0, green: 0, blue: 0, purple: 0, sold: 0, slots: 0 };
  const zone = world.zones.find((z) => z.id === zoneId);
  if (!zone) return out;
  const normal = zone.mobs.filter((m) => m.rank !== 'elite' && m.rank !== 'rareElite');
  const total = normal.reduce((s, m) => s + (m.weight ?? 1), 0);
  for (const m of normal) {
    if (!m.loot) continue;
    const share = (m.weight ?? 1) / total;
    for (const [id, n] of expectedDrops(content, m.loot)) {
      const it = world.items[id];
      if (!it) continue;
      out[it.quality] += share * n;
      if (it.slot && it.quality !== 'gray') continue;
      out.sold += share * n;
      out.slots += (share * n) / (it.stack ?? 1);
    }
  }
  return out;
}

type Drops = Record<Quality, number>;
const NO_DROPS = (): Drops => ({ gray: 0, white: 0, green: 0, blue: 0, purple: 0 });

/** Expected items by quality from one roll of a table. */
export function tableDrops(world: World, table: string | undefined): Drops {
  const out = NO_DROPS();
  if (!table) return out;
  // Each drop counts once, whatever its stack (a stack of throwing axes is one roll, cannon balls one pickup).
  for (const [id, n] of expectedDrops(world as unknown as Content, table, () => true)) {
    const it = world.items[id];
    if (it) out[it.quality] += n;
  }
  return out;
}

const dropsText = (d: Drops, k = 1) => (['gray', 'white', 'green', 'blue', 'purple'] as const).map((q) => `${(d[q] * k).toFixed(1)} ${q}`).join(', ');

/**
 * A rare's share of a hero's ordinary fights at its level (held to its zone's band), while it is up and every other
 * monster too: its encounter weight against all of those the hero meets there (sim/zone.ts eligibleMobs, encounterWeight).
 * 0 for a rare elite (met on rare steps and quests only) or a rare out of the band's reach.
 */
export function rareShare(zone: ZoneDef, m: MobDef): { level: number; share: number } {
  const level = Math.min(zone.maxLevel, Math.max(zone.minLevel, m.level[0]));
  const pool = eligibleMobs(zone, level, false);
  if (!pool.includes(m)) return { level, share: 0 };
  const total = pool.reduce((s, x) => s + encounterWeight(x, level), 0);
  return { level, share: total > 0 ? encounterWeight(m, level) / total : 0 };
}

/**
 * The zones' rares: how many, their respawn timers (away that long once killed) and their share of a hero's ordinary fights
 * at their level while up (rareShare); then, per zone, each one.
 */
function rareReport(world: World, L: string[]): void {
  const all = world.zones.flatMap((z) => z.mobs.filter((m) => isRareRank(m.rank)).map((m) => ({ z, m, ...rareShare(z, m) })));
  if (!all.length) return;
  const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
  const mid = (xs: number[]) => sorted(xs)[Math.floor(xs.length / 2)] ?? 0;
  const timers = all.map((x) => respawnMs(x.m));
  const met = all.filter((x) => x.share > 0).map((x) => x.share);
  const zones = new Set(all.map((x) => x.z.id)).size;
  L.push(
    '',
    `Rares: ${all.length} in ${zones} zones, ${all.filter((x) => x.m.respawn).length} with their respawn from the dump; each counts fully while up, then stays away for its respawn once killed ` +
      `(median ${durationText(mid(timers))}, ${durationText(sorted(timers)[0])} – ${durationText(sorted(timers)[timers.length - 1])}). ` +
      `Share of a hero's ordinary fights at its level while up: median ${pct(mid(met))} (${pct(sorted(met)[0] ?? 0)} – ${pct(sorted(met)[met.length - 1] ?? 0)}) for the ${met.length} met in ordinary fights; ` +
      `${all.filter((x) => x.m.rank === 'rareElite').length} rare elites (rare steps and quests only), ${all.filter((x) => x.m.rank === 'rare' && !x.share).length} out of their zone's band.`,
  );
}

/** A zone's rares, one line each: levels, rank, respawn, and their share of a hero's ordinary fights at their level while up. */
function zoneRareLines(z: ZoneDef, L: string[]): void {
  const rares = z.mobs.filter((m) => isRareRank(m.rank));
  if (!rares.length) return;
  L.push(`  Rares (${rares.length}; met while up, away for their respawn once killed):`);
  for (const m of rares) {
    const s = rareShare(z, m);
    const where = m.rank === 'rareElite' ? 'rare steps and quests only' : s.share ? `${pct(s.share)} of the fights at ${s.level}` : 'out of the band';
    L.push(`    ${pad(m.id, 16)} ${pad(m.name, 32)} ${pad(`${m.level[0]}-${m.level[1]}`, 7)} ${pad(m.rank ?? '', 10)} respawn ${pad(`${durationText(respawnMs(m))}${m.respawn ? '' : ' (default)'}`, 16)} ${where}`);
  }
}

/** A zone's resource nodes, one line each: the profession and skill they ask, their weight (the share of the zone's nodes), uses and loot table. */
function zoneNodeLines(z: ZoneReport, L: string[]): void {
  const count = (p: 'mining' | 'herbalism') => z.nodes.filter((n) => n.prof === p).length;
  if (z.nodes.length) {
    const total = z.nodes.reduce((s, n) => s + n.weight, 0);
    L.push(`  Nodes (${z.nodes.length}; mining ${count('mining')}, herbalism ${count('herbalism')}):`);
    for (const n of z.nodes) {
      L.push(`    ${pad(n.entry, 7)} ${pad(n.name, 26)} ${pad(n.prof, 10)} skill ${lpad(n.skill, 3)} ${lpad(n.weight.toFixed(2), 8)} (${pct(n.weight / total)}) ${lpad(n.points.toFixed(1), 7)} points · ${n.uses[0]}-${n.uses[1]} uses · ${n.loot}`);
    }
  } else L.push('  Nodes (0)');
  L.push(`  Skinnable monsters: ${z.skinnable} of ${z.mobs.length}`);
}

/** The professions: the nodes' labelling and totals, each profession's ranks (price, skill, level, trainer rows) and gathering spells (cast time, icon), what the spell import left out. */
function professionReport(r: BuildReport, world: World, L: string[]): void {
  const nodes = world.zones.flatMap((z) => z.nodes);
  const withNodes = world.zones.filter((z) => z.nodes.length).length;
  const skinnable = world.zones.reduce((s, z) => s + z.mobs.filter((m) => m.skin).length, 0);
  L.push(
    '',
    `Resource nodes: ${nodes.length} in ${withNodes} of ${world.zones.length} zones (${r.nodes.templates} node templates in the dump, ${r.nodes.spawns} spawn points on the continents; ` +
      `${r.nodes.labeled.pools} labelled by their pool's zone name, ${r.nodes.labeled.neighbours} labelled from the anchors, ${r.nodes.labeled.unlabeled} left out); ${skinnable} skinnable monsters.`,
  );
  const P = r.professions;
  if (!P) return;
  const gold = (copper: number) => (copper >= 10000 ? `${copper / 10000} g` : copper >= 100 ? `${copper / 100} s` : `${copper} c`);
  L.push('', '== Professions ==');
  for (const p of P.professions) {
    L.push(`-- ${p.name} (skill line ${p.skill}) --`);
    p.ranks.forEach((k, i) => {
      const cast = p.casts[i];
      L.push(`  ${pad(['Apprentice', 'Journeyman', 'Expert', 'Artisan'][i], 11)} learn ${pad(k.spell, 6)} ${lpad(gold(k.cost), 9)}, from skill ${lpad(k.reqSkill, 3)}, level ${lpad(k.level, 2)} (${k.trainers} trainer rows) · gathering spell ${cast.spell}, cast ${cast.ms} ms, icon ${cast.icon}`);
    });
  }
  if (P.disagreements.length) {
    L.push('Trainer rows that disagree:');
    for (const d of P.disagreements) L.push(`  ${d}`);
  } else L.push('The trainers agree on every price and requirement.');
  L.push('Gathering spells\' effects left unmodeled (counted once per spell):');
  for (const [k, t] of P.unmodeled) L.push(`  ${lpad(t.n, 6)}  ${pad(k, 11)} ${t.examples.join(', ')}`);
}

/** The instances: a summary, then each dungeon and raid with its wing, bosses, packs and drops. */
function dungeonReport(r: BuildReport, world: World, L: string[]): void {
  const D = r.dungeons;
  const all = [...world.dungeons, ...world.raids];
  if (!all.length && !D.empty.length) return;
  const wings = D.wings.filter((w) => !w.raid);
  const raids = D.wings.filter((w) => w.raid);
  const maps = new Set(wings.map((w) => w.map));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  L.push(
    '',
    `Instances: ${wings.length} dungeons (the wings of ${maps.size} instances) and ${raids.length} raids, from ${D.spawns} spawn points; ` +
      `${avg(wings.map((w) => w.bosses.length)).toFixed(1)} bosses and ${avg(wings.map((w) => w.packs.length)).toFixed(1)} packs per dungeon ` +
      `(raids ${avg(raids.map((w) => w.bosses.length)).toFixed(1)} and ${avg(raids.map((w) => w.packs.length)).toFixed(1)}); ` +
      `${D.tables} loot tables and ${D.items} items added for their bosses and packs.`,
  );
  if (D.empty.length) L.push(`Instance maps with no spawn in the dump, left out: ${D.empty.join(', ')}.`);
  if (D.skipped.length) L.push(`Wings left out: ${D.skipped.join('; ')}.`);
  const themes = new Map<string, string[]>();
  for (const w of D.wings) themes.set(w.theme, [...(themes.get(w.theme) ?? []), w.name]);
  L.push(`Themes: ${[...themes].map(([t, ns]) => `${t} (${ns.length})`).join(', ')}.`);
  const zoneName = (id: number | null) => (id === null ? 'unknown zone' : (world.zones.find((z) => z.id === `zone:${id}`)?.name ?? `zone ${id}`));
  for (const w of D.wings) {
    const def = all.find((d) => d.id === w.id);
    L.push(
      '',
      `== ${w.name} (${w.id}, map ${w.map}, levels ${w.band[0]}-${w.band[1]}, ${w.size} players${w.raid ? ', raid' : ''}): entrance ${w.triggers.length ? `trigger ${w.triggers.join(' + ')}` : 'from the config'}, in ${zoneName(w.zone)}, theme ${w.theme} ==`,
    );
    L.push(`  ${w.elites} elite spawns: ${w.bosses.length} bosses, ${w.packs.length} packs (${w.clusters} before the merge)${w.dropped.length ? `; over the cap, left out: ${w.dropped.join(', ')}` : ''}.`);
    L.push(`  The route: ${(def?.layout?.route ?? []).filter((n) => n.t).map((n) => (n.t === 'pack' ? 'p' : n.t === 'boss' ? 'B' : n.t === 'start' ? '>' : '$')).join('')} (> entrance, p pack, B boss, $ chest).`);
    L.push(`  Floors: ${(def?.layout?.floors ?? []).map((f) => `${f.name} (${f.map})`).join(', ')}.`);
    let boss = NO_DROPS();
    for (const b of w.bosses) {
      const d = tableDrops(world, b.loot);
      (Object.keys(boss) as Quality[]).forEach((q) => (boss[q] += d[q]));
      L.push(`    boss ${pad(b.entry, 6)} ${pad(b.name, 32)} ${pad(`lv ${b.level}`, 6)} ${pad(b.loot, 16)} ${pad(b.why, 18)} per kill: ${d.green.toFixed(2)} green, ${d.blue.toFixed(2)} blue, ${d.purple.toFixed(2)} purple`);
    }
    let pack = NO_DROPS();
    for (const p of w.packs) {
      // One table roll per monster: each kind's table n times.
      const d = NO_DROPS();
      for (const m of p.mobs ?? []) {
        const t = tableDrops(world, m.loot);
        (Object.keys(d) as Quality[]).forEach((q) => (d[q] += t[q] * m.n));
      }
      (Object.keys(pack) as Quality[]).forEach((q) => (pack[q] += d[q]));
      L.push(`    pack ${pad(p.entry, 6)} ${pad(p.name, 32)} ${pad(`lv ${p.level}`, 6)} ${pad(p.loot, 16)} ${p.why}`);
    }
    if (w.bosses.length) boss = Object.fromEntries(Object.entries(boss).map(([q, n]) => [q, n / w.bosses.length])) as Drops;
    if (w.packs.length) pack = Object.fromEntries(Object.entries(pack).map(([q, n]) => [q, n / w.packs.length])) as Drops;
    L.push(`  Per 100 pack kills: ${dropsText(pack, 100)}. Per 100 boss kills: ${dropsText(boss, 100)}.`);
  }
}

/**
 * The zones' reputation factions: each with its zones and what its quests give on average, the zones without one, and the
 * average reputation a quest of a faction zone gives its faction (0 for the quests that reward it none).
 */
function factionReport(r: BuildReport, world: World, L: string[]): void {
  const reps = Object.values(world.reputations);
  const zoneOf = (id: string) => world.zones.find((z) => z.id === id);
  const reps0 = (f: string, id: string) => (zoneOf(id)?.quests ?? []).map((q) => q.rep?.[f] ?? 0);
  const of = (f: ReputationDef) => f.zones.flatMap((id) => reps0(f.id, id));
  const all = reps.flatMap(of);
  const giving = all.filter((v) => v > 0);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const none = r.zones.filter((z) => z.factions.alliance === null && z.factions.horde === null).map((z) => z.name);
  L.push(
    '',
    `Reputation factions: ${reps.length}, held by ${world.zones.filter((z) => z.factions).length} of ${world.zones.length} zones; a quest of a faction zone gives it ${mean(all).toFixed(1)} on average (${mean(giving).toFixed(1)} over the ${giving.length} of ${all.length} that reward it).`,
  );
  for (const f of reps) {
    const xs = of(f);
    L.push(`  ${pad(f.id, 14)} ${pad(f.name, 26)} ${f.zones.map((id) => zoneOf(id)?.name ?? id).join(', ')} · ${mean(xs).toFixed(0)} a quest (${xs.filter((v) => v > 0).length}/${xs.length} reward it)`);
  }
  if (none.length) L.push(`  No faction (fewer than the config's factionMinQuests quests reward one): ${none.join(', ')}.`);
}

/**
 * The item sets: how many were kept (a piece drops in a dungeon) and their pieces with a source; each kept set's
 * dungeons; then each class's Dungeon Set (sim/sets.ts heroSet) and, per dungeon that drops it, its pieces and how many
 * of them a run drops on average.
 */
function setReport(r: BuildReport, world: World, L: string[]): void {
  const S = r.sets;
  if (!S?.total) return;
  const pieces = S.kept.reduce((a, s) => a + s.pieces, 0);
  const sourced = S.kept.reduce((a, s) => a + s.sourced, 0);
  L.push('', `Item sets: ${S.total} in item_template, ${S.kept.length} kept (a piece of them drops in a dungeon): ${pieces} pieces, ${sourced} of them with a source (a boss's or a pack's table reaches them).`);
  const djName = (id: string) => world.dungeons.find((d) => d.id === id)?.name ?? id;
  for (const s of S.kept) {
    L.push(`  ${pad(s.id, 9)} ${pad(s.name, 26)} ${pad(s.cls.join(', ') || '—', 28)} ${s.sourced}/${s.pieces} with a source: ${s.dungeons.map(([d, n]) => `${djName(d)} ${n}`).join(', ') || 'none'}`);
  }
  if (!S.kept.length) return;
  const content = buildContent(BASE, world) as Content;
  L.push('', "Each class's Dungeon Set (« Tenue de donjon »), per spec when they differ, and per dungeon that drops it: its pieces there and how many of them a run drops on average:");
  for (const cls of Object.keys(content.classes).filter((c) => content.classes[c].hero)) {
    const bySpec = classRoles(content, cls).map((r) => ({ r, set: heroSet(content, cls, r) }));
    const one = new Set(bySpec.map((x) => x.set?.id)).size <= 1;
    for (const { r, set } of one ? bySpec.slice(0, 1) : bySpec) setLine(one ? cls : `${cls} ${r}`, set);
  }
  function setLine(label: string, set: ReturnType<typeof heroSet>): void {
    if (!set) {
      L.push(`  ${pad(label, 10)} none`);
      return;
    }
    const by = content.dungeons
      .map((d) => {
        const own = set.pieces.filter((pc) => runChance(content, d, pc.item) > 0);
        return { d, n: own.length, perRun: own.reduce((a, pc) => a + runChance(content, d, pc.item), 0) };
      })
      .filter((x) => x.n)
      .sort((a, b) => b.perRun - a.perRun);
    L.push(`  ${pad(label, 10)} ${set.name} (${set.id}), ${set.pieces.filter((p) => p.from.length).length}/${set.pieces.length} with a source: ${by.map((x) => `${x.d.name} (${x.d.minLevel}-${x.d.maxLevel}) ${x.n} pieces, ${x.perRun.toFixed(3)} a run`).join(' · ') || 'none'}`);
  }
}

/** Reward items left out, the most first: « 12 consumables (no food or drink), 3 special bags (soul, herb, enchanting…) ». */
const leftOut = (dropped: Record<string, number>) =>
  Object.entries(dropped)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([k, n]) => `${n} ${k}`)
    .join(', ');

/** Classic's gates on quests (build.ts questGates): « 9 left out (3 for a faction's standing, 6 exchanges), 4 wait for a standing », or ''. */
function gateLine(g: QuestTally['gated']): string {
  const out = [[g.reputation, 'for a faction the world doesn’t keep'], [g.exclusive, 'for their exclusive group'], [g.exchange, 'repeatable exchanges of gear']] as const;
  const n = g.reputation + g.exclusive + g.exchange;
  const why = out.filter(([k]) => k).map(([k, w]) => `${k} ${w}`).join(', ');
  return [n ? `${n} left out (${why})` : '', g.waiting ? `${g.waiting} wait for a standing` : ''].filter(Boolean).join(', ');
}

/** A zone's quests: what they give (gear, a choice of it, food or drink), how many carry their text and their giver, what their rewards left out, Classic's gates. */
function questLine(z: ZoneReport): string {
  const t = z.questRewards;
  const out = leftOut(t.dropped);
  const gated = gateLine(t.gated);
  return `Quests: ${z.quests}${t.subzone ? ` (${t.subzone} from its subzones)` : ''} · ${t.gear} give gear (${t.choice} a choice) · ${t.supplies} food or drink · ${t.text} with their text · ${t.giver} with their giver (${t.giverLook} drawn as a character)${out ? ` · left out: ${out}` : ''}${gated ? ` · gates: ${gated}` : ''}`;
}

/** Every zone's quests together: their rewards, texts and givers, the gear they give by quality, what was left out. */
function questSummary(r: BuildReport, world: World): string {
  const sum = (k: 'subzone' | 'gear' | 'choice' | 'supplies' | 'text' | 'giver' | 'giverLook') => r.zones.reduce((s, z) => s + z.questRewards[k], 0);
  const dropped: Record<string, number> = {};
  for (const z of r.zones) for (const [k, n] of Object.entries(z.questRewards.dropped)) dropped[k] = (dropped[k] ?? 0) + n;
  const gated: QuestTally['gated'] = { reputation: 0, exclusive: 0, exchange: 0, waiting: 0 };
  for (const z of r.zones) for (const k of Object.keys(gated) as Array<keyof typeof gated>) gated[k] += z.questRewards.gated[k];
  const gear = new Set(world.zones.flatMap((z) => z.quests.flatMap((q) => [...(q.reward?.items ?? []), ...(q.reward?.choices ?? [])])));
  const by = new Map<Quality, number>();
  for (const id of gear) {
    const q = world.items[id]?.quality;
    if (q) by.set(q, (by.get(q) ?? 0) + 1);
  }
  const qualities = (['gray', 'white', 'green', 'blue', 'purple'] as const).filter((q) => by.get(q)).map((q) => `${by.get(q)} ${q}`).join(', ');
  const quests = r.zones.reduce((s, z) => s + z.quests, 0);
  const top = r.unplacedQuests.slice(0, 15).map((u) => `${u.zone} ${u.quests} (« ${u.sample} »)`).join(', ');
  const rest = r.unplacedQuests.slice(15).reduce((s, u) => s + u.quests, 0);
  return (
    `Quests: ${quests} in ${r.zones.length} zones${sum('subzone') ? ` (${sum('subzone')} from their subzones, the config's questZones)` : ''}; ` +
    `${sum('gear')} give gear (${sum('choice')} a choice of it), ${sum('supplies')} food or drink; ` +
    `${sum('text')} carry their text, ${sum('giver')} their giver (${sum('giverLook')} drawn as a character). Their gear: ${gear.size} items${qualities ? ` (${qualities})` : ''}. ` +
    `Reward items left out: ${leftOut(dropped) || 'none'}.` +
    ` Classic's gates: ${gateLine(gated) || 'none'}.` +
    (r.unplacedQuests.length
      ? `\nQuests in no zone of the config (ZoneOrSort > 0 neither a zone nor mapped by questZones; class and profession quests aside), by id, the most first: ${top}` +
        `${rest ? `, and ${rest} more in ${r.unplacedQuests.length - 15} other ids` : ''}.`
      : '')
  );
}

/* ---------- the quests (v120): objectives, sides, chains, what was left out ---------- */

const BANDS: Array<[number, number]> = [[1, 10], [11, 20], [21, 30], [31, 40], [41, 50], [51, 60]];
/** A quest's main objective type, as the plan's table names them. */
const TYPES = [
  'Collect items (loot, gather)', 'Deliver an item (given, made, chain, vendor)', 'Talk: go see another NPC or object', 'Talk: same NPC, no objective', 'Kill only', 'Kill and collect',
  'Escort', 'Explore', 'Cast a spell or use a creature', 'Use an object', 'Reputation only', 'Other mixes',
] as const;

function questType(q: QuestDef): (typeof TYPES)[number] {
  const kinds = new Set((q.goals ?? []).map((g) => g.kind));
  if (!kinds.size) return q.ender ? TYPES[2] : TYPES[3];
  if (kinds.has('escort')) return TYPES[6];
  if (kinds.has('explore')) return TYPES[7];
  const collect = kinds.has('loot') || kinds.has('gather');
  if (kinds.has('kill')) return collect ? TYPES[5] : kinds.size === 1 ? TYPES[4] : TYPES[11];
  if (collect) return TYPES[0];
  if (kinds.size === 1 && kinds.has('bring')) return TYPES[1];
  if (kinds.size === 1 && kinds.has('use')) return (q.goals ?? []).some((g) => g.kind === 'use' && g.object) ? TYPES[9] : TYPES[8];
  if (kinds.size === 1 && kinds.has('standing')) return TYPES[10];
  return TYPES[11];
}

const bandOf = (level: number): number => Math.max(0, BANDS.findIndex(([, hi]) => level <= hi));
/** Whether a hero of the side (and no race in particular) gets the quest. */
const forSide = (q: QuestDef, side: 'alliance' | 'horde'): boolean => !q.side || q.side === side;

/** The quests of the world: objectives × level band, zones × side, bands × side, chains, what was left out, what the quests added. */
function questReport(r: BuildReport, world: World, L: string[]): void {
  const all = world.zones.flatMap((z) => z.quests.map((q) => ({ q, zone: z })));
  if (!r.quests) return;
  const P = r.quests;
  L.push('', '== Quests (v120): what the zones ask, for whom, in which chains ==');
  L.push(`${P.candidates} candidates (every quest of the zones but the hidden ones and the gear exchanges), ${P.kept} kept after the gates, ${P.leftOut.length} left out by the planner.`);
  // Objective types by level band.
  L.push('', 'Main objective by the quest level band (QuestLevel; the quests of the zones, both sides):');
  L.push(`  ${pad('Type', 44)} ${BANDS.map(([a, b]) => lpad(`${a}-${b}`, 6)).join('')}${lpad('All', 7)}`);
  for (const t of TYPES) {
    const row = BANDS.map(() => 0);
    for (const { q } of all) if (questType(q) === t) row[bandOf(q.level ?? 1)]++;
    L.push(`  ${pad(t, 44)} ${row.map((n) => lpad(n, 6)).join('')}${lpad(row.reduce((s, n) => s + n, 0), 7)}`);
  }
  const total = BANDS.map((_, i) => all.filter(({ q }) => bandOf(q.level ?? 1) === i).length);
  L.push(`  ${pad('Total', 44)} ${total.map((n) => lpad(n, 6)).join('')}${lpad(all.length, 7)}`);
  const kinds: Record<string, number> = {};
  for (const { q } of all) {
    for (const g of q.goals ?? []) {
      const k = g.kind === 'bring' ? `bring:${g.via}` : g.kind;
      kinds[k] = (kinds[k] ?? 0) + 1;
    }
  }
  L.push(`  Goal lines by kind: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}. Group quests (Type 1): ${all.filter(({ q }) => q.group).length}; with a cost: ${all.filter(({ q }) => q.cost).length}; with a different ender: ${all.filter(({ q }) => q.ender).length}; giving an item at start: ${all.filter(({ q }) => q.give).length}.`);
  // Zones × side.
  L.push('', 'Quests per zone, for an Alliance hero and for a Horde hero (a quest of the other side is not counted; races aside):');
  L.push(`  ${pad('Zone', 26)}${lpad('Band', 8)}${lpad('Alliance', 10)}${lpad('Horde', 8)}${lpad('Both', 7)}${lpad('A only', 8)}${lpad('H only', 8)}`);
  for (const z of world.zones) {
    const a = z.quests.filter((q) => forSide(q, 'alliance')).length;
    const h = z.quests.filter((q) => forSide(q, 'horde')).length;
    const both = z.quests.filter((q) => !q.side).length;
    L.push(`  ${pad(z.name, 26)}${lpad(`${z.minLevel}-${z.maxLevel}`, 8)}${lpad(a, 10)}${lpad(h, 8)}${lpad(both, 7)}${lpad(a - both, 8)}${lpad(h - both, 8)}${a === 0 || h === 0 ? '   <- nothing for one side' : ''}`);
  }
  // Bands × side.
  L.push('', 'Quests per level band (QuestLevel) and side:');
  L.push(`  ${pad('Band', 8)}${lpad('Both sides', 12)}${lpad('Alliance hero', 15)}${lpad('Horde hero', 12)}${lpad('All', 7)}`);
  BANDS.forEach(([lo, hi], i) => {
    const inBand = all.filter(({ q }) => bandOf(q.level ?? 1) === i).map(({ q }) => q);
    L.push(`  ${pad(`${lo}-${hi}`, 8)}${lpad(inBand.filter((q) => !q.side).length, 12)}${lpad(inBand.filter((q) => forSide(q, 'alliance')).length, 15)}${lpad(inBand.filter((q) => forSide(q, 'horde')).length, 12)}${lpad(inBand.length, 7)}`);
  });
  const allQuests = all.map(({ q }) => q);
  L.push(`  ${pad('All', 8)}${lpad(allQuests.filter((q) => !q.side).length, 12)}${lpad(allQuests.filter((q) => forSide(q, 'alliance')).length, 15)}${lpad(allQuests.filter((q) => forSide(q, 'horde')).length, 12)}${lpad(allQuests.length, 7)}`);
  L.push(`  ${allQuests.filter((q) => q.side === 'alliance').length} are for the Alliance (${allQuests.filter((q) => q.side === 'alliance' && q.races).length} for some of its races), ${allQuests.filter((q) => q.side === 'horde').length} for the Horde (${allQuests.filter((q) => q.side === 'horde' && q.races).length} for some of its races), ${allQuests.filter((q) => q.races).length} with a race list in all.`);
  // Chains.
  const zoneOf = new Map(all.map(({ q, zone }) => [q.id!, zone.id]));
  let links = 0;
  let cross = 0;
  const inChain = new Set<string>();
  for (const { q } of all) {
    for (const p of [...(q.prev ?? []), ...(q.prevOne ?? [])]) {
      links++;
      inChain.add(q.id!);
      inChain.add(p);
      if (zoneOf.get(p) !== zoneOf.get(q.id!)) cross++;
    }
  }
  const lens = P.chains.chains;
  const dist = [2, 3, 4].map((n) => `${n}: ${lens.filter((l) => l === n).length}`).concat([`5 or more: ${lens.filter((l) => l >= 5).length}`]);
  L.push('', `Chains: ${lens.length} chains over ${inChain.size} quests (${links} prerequisite links, ${cross} across zones); longest path ${Math.max(0, ...lens)}. By longest path: ${dist.join(', ')}.`);
  L.push(`  ${allQuests.filter((q) => q.prevOne).length} quests wait for any one of a group, ${allQuests.filter((q) => q.exclusive).length} are in an exclusive group (${new Set(allQuests.flatMap((q) => (q.exclusive ? [q.exclusive] : []))).size} groups), ${allQuests.filter((q) => q.breadcrumbFor).length} are breadcrumbs.`);
  const s = P.chains;
  L.push(`  Prerequisites dropped: ${s.droppedLeftOut} point to a quest the planner left out, ${s.droppedOutside} to a quest in no zone of the config, ${s.droppedCycle} would loop, ${s.droppedStanding} to a quest that asks a standing in the same zone, ${s.droppedBreadcrumb} breadcrumb targets are gone. A quest stays when its prerequisite goes (the prerequisite is dropped): ${new Set(s.broken.map((b) => b.quest)).size} quests are in that case.`);
  // Left out.
  const reasons = new Map<string, number>();
  for (const q of P.leftOut) reasons.set(q.reason, (reasons.get(q.reason) ?? 0) + 1);
  L.push('', `Quests left out (local/import/quests-excluded.txt has each with its zone and reason): ${P.leftOut.length}`);
  for (const [why, n] of [...reasons].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) L.push(`  ${lpad(n, 5)}  ${why}`);
  const kept = allQuests.flatMap((q) => q.goals ?? []);
  const viaCount = (via: string) => kept.filter((g) => g.kind === 'bring' && g.via === via).length;
  const summonGoals = kept.filter((g) => ('summon' in g && g.summon) || (g.kind === 'loot' && g.from.some((f) => f.summon))).length;
  L.push(`  In the plan, by the chain and the summons: ${viaCount('chain')} items rewarded by a quest of the zone, ${viaCount('made')} made from another quest's item, ${summonGoals} goals on a summoned creature (${P.questMobs} quest monsters in all).`);
  const gates = r.zones.reduce((acc, z) => ({ reputation: acc.reputation + z.questRewards.gated.reputation, exchange: acc.exchange + z.questRewards.gated.exchange, waiting: acc.waiting + z.questRewards.gated.waiting }), { reputation: 0, exchange: 0, waiting: 0 });
  L.push(`  Besides: ${gates.reputation} left out for a faction the world doesn’t keep, ${gates.exchange} repeatable exchanges of gear; ${gates.waiting} kept that wait for a standing. Exclusive groups are kept whole (data).`);
  // What they added.
  const qm = world.zones.flatMap((z) => z.questMobs ?? []);
  const objs = Object.values(world.objects);
  const used = new Set(allQuests.flatMap((q) => q.goals ?? []).flatMap((g) => (g.kind === 'gather' ? g.from.map((f) => f.object) : g.kind === 'use' && g.object ? [g.object] : [])));
  const baseDisplays = new Set(world.zones.flatMap((z) => z.mobs.map((m) => m.display)));
  const newMobDisplays = [...new Set(qm.map((m) => m.display))].filter((d) => !baseDisplays.has(d)).sort((a, b) => a - b);
  const objDisplays = [...new Set([...used].map((id) => world.objects[id].display))];
  const nodeDisplays = new Set(world.zones.flatMap((z) => z.nodes.map((n) => n.display)));
  const newObj = objDisplays.filter((d) => !nodeDisplays.has(d)).sort((a, b) => a - b);
  L.push('', `New in the world: ${qm.length} quest monsters (${new Set(qm.map((m) => m.id.replace(/@.*/, ''))).size} creatures; ${newMobDisplays.length} displays no zone monster wears: ${newMobDisplays.join(', ') || 'none'}), ${objs.length} objects (${objDisplays.length} displays, ${newObj.length} not a node's: ${newObj.join(', ')}), ${P.newItems ?? 0} items (quest items and the parts they need), ${P.escortees} escort goals.`);
  L.push(`Hearthstone: ${world.hearthstone.item}, cooldown ${Math.round(world.hearthstone.cooldownMs / 60000)} min.`);
}

/** Each zone's flyer for each side (the client's TaxiNodes), with the models. */
function flyerReport(world: World, L: string[]): void {
  if (!world.flyers.length) return;
  const by = new Map(world.flyers.map((f) => [f.id, f]));
  const name = (id: string) => by.get(id)?.name ?? id;
  L.push('', `Flight masters' flyers: ${world.flyers.map((f) => `${f.id} ${f.name} (display ${f.display})`).join(', ')}.`);
  for (const z of world.zones) L.push(`  ${z.name}: Alliance ${name(z.flyers.alliance)}, Horde ${name(z.flyers.horde)}`);
}

/** Each zone's service NPCs by side and race (the client's faction and display tables), and what was left out. */
function peopleReport(r: BuildReport, world: World, L: string[]): void {
  if (!r.people) return;
  const side = (m: Record<string, number>) => Object.entries(m).map(([race, n]) => `${race} ${n}`).join(', ') || '—';
  const skipped = Object.entries(r.people.skipped).map(([k, n]) => `${n} ${k}`).join(', ');
  L.push('', `Zones' people (service NPCs by side and race): ${r.people.counted.total} counted (${r.people.counted.both} of neutral templates, for both sides); left out: ${skipped}.`);
  for (const z of world.zones) L.push(`  ${z.name}: Alliance ${side(z.townRaces.alliance)} · Horde ${side(z.townRaces.horde)}`);
}

/** Crafting, the factions' goods, the turn-ins, the enchants and the buffs: the counts and what was left out (the full exclusion list is crafting-excluded.txt). */
function craftingReport(r: BuildReport, world: World, L: string[]): void {
  const c = r.crafting;
  if (!c) return;
  L.push('', '== Crafting ==');
  for (const k of c.crafts) L.push(`  ${pad(k.id, 15)} ${lpad(k.kept, 4)} kept of ${lpad(k.candidates, 4)}${k.reasons.length ? `; left out: ${k.reasons.map(([why, n]) => `${n} (${why})`).join(', ')}` : ''}`);
  L.push(`Recipes by source: ${c.sources.trainer} trainer, ${c.sources.start} known at the start, ${c.sources.master} scripted teacher, ${c.sources.quest} quest reward, ${c.sources.item} recipe item (found by: ${Object.entries(c.itemVia).map(([v, n]) => `${v} ${n}`).join(', ')}). Fixed point in ${c.closureRounds} rounds.`);
  L.push(`Recipes whose client yellow band starts below the dump skill: ${c.skillDiffers.n} (up to ${c.skillDiffers.max} points; the band is then clamped to the skill). ${c.multiProduct} craft spells make more than one item (only the first is the product); ${c.cooldowns} recipes carry a cooldown.`);
  L.push(`Scripted teachers (master): ${c.masters.length ? '\n    ' + c.masters.join('\n    ') : 'none'}`);
  L.push(`Specializations: ${c.specs.map((s) => `${s.name} (${s.spell}, ${s.craft}): ${s.recipes} recipes`).join('; ') || 'none'}.`);
  L.push(`Reagents keeping recipes out (recipes blocked): ${c.blockers.slice(0, 25).map(([w, n]) => `${w} (${n})`).join(', ') || 'none'}.`);
  L.push(`The Town's vendor reagents and tools (unlimited stock): ${c.vendorReagents}; recipes the ordinary vendors sell: ${c.vendorRecipes}. Disenchantable items: ${c.disenchantItems}. Openables: ${c.openables.map((o) => `${o.name} (${o.item}) → ${o.reagents.join(', ')}`).join('; ') || 'none'}.`);
  L.push(`Instance skinning tables: ${c.skinTables}. Frozen Runes: ${c.runes.map((x) => `${x.boss} × ${x.n} objects`).join(', ') || 'none'}.`);
  L.push(`Kill reputation: ${c.repOnKill.rows} rows on ${c.repOnKill.creatures} creatures of the world.`);
  L.push('Faction goods:');
  for (const g of c.goods) L.push(`  ${pad(world.reputations[g.faction]?.name ?? g.faction, 24)} ${lpad(g.goods, 3)} goods (${g.recipes} recipes); by rank: ${g.byRank.map(([k, n]) => `${k} ${n}`).join(', ')}`);
  L.push(`  left out: ${c.goodsLeftOut.map(([w, n]) => `${n} ${w}`).join('; ') || 'none'}`);
  L.push(`Turn-ins: ${world.turnIns.length}`);
  for (const t of c.turnIns) L.push(`  ${pad(world.reputations[t.faction]?.name ?? t.faction, 24)} ${lpad(t.n, 3)} (${t.byQuestDrop} need quest-only drops)`);
  L.push(`  left out: ${c.turnInsLeftOut.map(([w, n]) => `${n} ${w}`).join('; ') || 'none'}`);
  L.push(`Token exchanges (the class quests of the exchange zones, tier 3): ${world.exchanges.length}; materials no source gives, bought at the dump's price: ${c.exchanges.priced.join(', ') || 'none'}; left out: ${c.exchanges.leftOut.map(([w, n]) => `${n} ${w}`).join('; ') || 'none'}`);
  L.push(`Enchantments: ${c.enchants.total} (${c.enchants.plain} plain, ${c.enchants.unsupported} unsupported: ${c.enchants.reasons.map(([w, n]) => `${n} ${w}`).join('; ')}).`);
  L.push(`Buffs: ${c.buffs.items} consumables lay a timed aura, ${c.buffs.playable} the engine plays, ${c.buffs.unplayable} not (aura kinds: ${c.buffs.kinds.map(([k, n]) => `${k} ${n}`).join(', ')}; unmodeled: ${c.buffs.unmodeled.map(([k, n]) => `${k} x${n}`).join(', ') || 'none'}).`);
}

/** Classic's PvP (pvp.ts): what the world holds of it and what was left out, with the reasons. */
function pvpReport(r: BuildReport, world: World, L: string[]): void {
  const p = r.pvp;
  const w = world.pvp;
  if (!p || !w) return;
  L.push('', '== PvP ==');
  for (const b of p.battlegrounds) L.push(`  ${pad(b.name, 16)} map ${b.map}, area ${b.area}: ${b.graveyards} graveyards, ${b.nodes} bases, ${b.flags} flags, ${b.buffs} buffs; mark ${b.marks}`);
  if (p.av) L.push(`  Alterac Valley's own parts: ${p.av.towers} towers and bunkers, ${p.av.graveyards} graveyards that change hands; the creatures the world takes for it (no ground troops, mines or quest givers): ${p.av.creatures.map((c) => `${c.name} (${c.entry}, ${c.role})`).join('; ')}.`);
  L.push(`Rank gear a quartermaster sells: ${w.rankGoods.length} (${p.rankByClass.map(([k, n]) => `${k} ${n}`).join(', ')}), by rank (Alliance / Horde): ${p.rankByRank.map((x) => `${x.rank}: ${x.alliance}/${x.horde}`).join(', ')}.`);
  L.push(`Battleground factions' goods: ${p.goods.map((g) => `${g.faction} (${g.side}, ${g.vendor}) ${g.goods}${g.byRank.length ? ` [${g.byRank.map(([k, n]) => `${k}: ${n}`).join(', ')}]` : ''}`).join('; ')}.`);
  L.push(`Mark of Honor turn-ins: ${w.turnIns.length} (${p.turnIns.map((t) => `${t.battleground} ${t.side} ${t.n}, ${t.repeatable} repeatable`).join('; ')}).`);
  L.push(`Vendors and quest enders: ${p.vendors}; each one's side (a faction template's group, else its spawn map's creatures): ${p.sideRule.map((s) => `${s.vendor} by ${s.by}`).join('; ')}.`);
  L.push('Left out:');
  for (const x of p.leftOut) L.push(`  ${lpad(x.n, 4)}  ${x.why}${x.sample.length ? ` (${x.sample.join(', ')}${x.n > x.sample.length ? ', …' : ''})` : ''}`);
}

/** The loot rows' conditions (loot-conditions.ts): what became of each row that carried one, and what the folding left without a source. */
function conditionsReport(r: BuildReport, world: World, L: string[]): void {
  const c = r.conditions;
  const by = (m: Record<string, number>) =>
    Object.entries(m)
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .map(([k, n]) => `${k}: ${n}`)
      .join('; ') || 'none';
  const sum = (m: Record<string, number>) => Object.values(m).reduce((x, y) => x + y, 0);
  L.push('', '== Loot conditions ==');
  L.push(`Loot rows with a condition: ${c.rows}. Seasonal (a holiday or a world event, type 12 or 26), left out: ${c.seasonal}.`);
  L.push(`Never met whatever the world keeps, left out as they are converted (so they add no item): ${sum(c.early)} (${by(c.early)}).`);
  L.push(`Folded once the world's items and kept quests are known: ${c.alwaysTrue} always true (no condition kept); ${sum(c.late)} never met, left out (${by(c.late)}); ${sum(c.kept)} kept with a condition, in ${c.conditions} distinct ones of the world's conditions.`);
  L.push(`Kept, by the kinds of leaf their condition is made of: ${by(c.kept)}.`);
  L.push(`Quests taken with a value2 other than 0 (read as taken whatever it says): ${c.takenWithValue2}.`);
  const unique = Object.values(world.items).filter((i) => i.unique).length;
  L.push(`Items with a Unique count (item_template.maxcount): ${unique}.`);
  const kept = c.lost.filter((x) => x.kept);
  L.push(`Items whose drop rows were all left out once the world was known: ${c.lost.length}; ${kept.length} stay because something else mentions them (${kept.slice(0, 20).map((x) => `${x.name} ${x.id}`).join(', ')}${kept.length > 20 ? ', …' : ''}), ${c.removed.length} nothing mentions and left the world (${c.removed.map((x) => `${x.name} ${x.id}`).join(', ') || 'none'}).`);
  const blocked = c.blocked.map((x) => `${x.quest} "${x.name}" asks ${x.item}: ${x.why}`).join('; ');
  L.push(`Quests the planner left out because their loot goal cannot drop (the world was built ${c.rounds} time${c.rounds === 1 ? '' : 's'} to settle them): ${c.blocked.length}${c.blocked.length ? `: ${blocked}` : ''}.`);
  const und = c.undroppable.map((x) => `${x.quest} "${x.name}" asks ${x.item}`).join('; ');
  L.push(`Kept quests whose loot or gather goal has no droppable row left: ${c.undroppable.length}${c.undroppable.length ? `: ${und}` : ''}.`);
}

export function formatReport(r: BuildReport, world: World): string {
  const L: string[] = [];
  L.push('Import CMaNGOS → the world', `Config: ${r.config}`, '');
  L.push(
    `Zone labels: ${r.labeled.creatureZone} spawns from creature_zone, ${r.labeled.neighbours} from anchors and neighbours, ${r.labeled.unlabeled} left out.`,
    `Anchors: ${r.anchors.questMarkers} quest map markers, ${r.anchors.graveyards} graveyards, ${r.anchors.teleports} teleport points, ${r.anchors.targets} quest creatures (${r.anchors.farTargets} too far from their quest's zone, ignored).`,
    `${world.zones.length} zones, ${r.tables} loot tables, ${r.items.total} items (${r.items.randomSuffix} with a random suffix, ${Object.keys(world.suffixes).length} distinct suffixes in ${Object.keys(world.suffixPools).length} pools; ${r.items.legendary} legendary shown as purple; ${r.items.durable} with durability).`,
    `Gear spells: ${r.items.withEffects} items with ${r.items.effectLines} effect lines; auras with no line of their own (named by their spell), by type: ${Object.entries(r.items.unmappedAuras).sort((a, b) => b[1] - a[1]).map(([a, n]) => `${a} × ${n}`).join(', ') || 'none'}.`,
    questSummary(r, world),
  );
  const S = world.supplies;
  const tiers = (k: 'food' | 'drink') => S[k].map((t) => `${t.name} (${t.level}${t.heal ? `, ${t.heal} ${k === 'food' ? 'life' : 'mana'} / ${t.seconds} s` : ''})`).join(', ');
  L.push(`The innkeeper's goods, from ${r.innkeepers} innkeepers: food ${tiers('food')}; drink ${tiers('drink')}.`);
  const potions = (k: 'potion' | 'mana') => S[k].map((t) => `${t.name} (${t.level}, ${t.heal}-${t.healMax} ${k === 'potion' ? 'life' : 'mana'}, ${t.price} cp, ${Math.round((t.cooldownMs ?? 0) / 1000)} s${t.sold ? ', sold' : ''})`).join(', ');
  L.push(`Healing potions (the config's healingPotions): ${potions('potion')}.`);
  L.push(`Mana potions (the config's manaPotions): ${potions('mana')}.`);
  L.push(`The Town merchant's bags (general bags sold without limit): ${world.merchant.bags.map((b) => `${world.items[b.item].name} (${world.items[b.item].slots} slots, ${b.price} cp)`).join(', ')}.`);
  const wm = r.worldMap;
  if (wm?.mode === 'art') {
    const fit = (f: (typeof wm.fits)[number]) => `map ${f.map} [${f.bounds.join(', ')}]${f.iou === null ? ' (pinned)' : ` (fit ${f.iou})`}`;
    L.push(`World map over the client's picture, frame bounds [left, right, top, bottom]: ${wm.fits.map(fit).join(', ')}.`);
  } else if (wm) L.push('World map: both continents side by side (no world map picture, see worldMapArt in the config).');
  if (r.missingZones.length) L.push(`Zones with no monster to fight, left out: ${r.missingZones.join(', ')}.`);
  L.push(`Friendly factions (left out; keepFactions in the config overrides): ${r.friendlyFactions.join(', ') || 'none'}.`);
  if (Object.keys(r.excluded).length) {
    L.push('', 'Creatures left out:');
    for (const [k, n] of Object.entries(r.excluded).sort((a, b) => b[1] - a[1])) L.push(`  ${lpad(n, 6)}  ${k}`);
  }
  if (Object.keys(r.skipped).length) {
    L.push('', 'Data skipped or adjusted:');
    for (const [k, n] of Object.entries(r.skipped).sort((a, b) => b[1] - a[1])) L.push(`  ${lpad(n, 6)}  ${k}`);
  }
  conditionsReport(r, world, L);
  pvpReport(r, world, L);
  flyerReport(world, L);
  peopleReport(r, world, L);
  factionReport(r, world, L);
  rareReport(world, L);
  professionReport(r, world, L);
  dungeonReport(r, world, L);
  setReport(r, world, L);
  spellReport(r, L);
  talentSection(r, L);
  racialSection(r, L);
  craftingReport(r, world, L);
  questReport(r, world, L);
  for (const z of r.zones) {
    const total = z.mobs.filter((m) => m.rank !== 'elite' && m.rank !== 'rareElite').reduce((s, m) => s + m.weight, 0);
    L.push('', `== ${z.name} (zone ${z.id}, levels ${z.band[0]}-${z.band[1]}): ${z.spawns} spawn points, ${z.mobs.length} monsters, ${z.quests} quests ==`);
    const named = (f: number) => world.reputations[`faction:${f}`]?.name ?? `faction ${f}`;
    const rewards = z.rewards.slice(0, 4).map((w) => `${named(w.faction)} ${w.quests} (avg ${Math.round(w.avg)})`).join(', ');
    const { alliance, horde } = z.factions;
    const held = alliance === horde ? (alliance !== null ? named(alliance) : 'no faction') : `Alliance ${alliance !== null ? named(alliance) : 'none'}, Horde ${horde !== null ? named(horde) : 'none'}`;
    L.push(`  Reputation: ${held}${rewards ? ` · quests rewarding: ${rewards}` : ''}`);
    L.push(`  ${questLine(z)}`);
    L.push(`  ${pad('entry', 7)} ${pad('name', 34)} ${pad('levels', 7)} ${pad('rank', 10)} ${lpad('points', 7)} ${lpad('weight', 8)} ${lpad('share', 8)}  loot`);
    for (const m of z.mobs) {
      const elite = m.rank === 'elite' || m.rank === 'rareElite';
      L.push(
        `  ${pad(m.entry, 7)} ${pad(m.name, 34)} ${pad(`${m.level[0]}-${m.level[1]}`, 7)} ${pad(m.rank, 10)} ${lpad(m.points.toFixed(1), 7)} ${lpad(m.weight.toFixed(2), 8)} ${lpad(elite ? 'quest' : pct(m.weight / total), 8)}  ${m.loot ?? ''}`,
      );
    }
    const zd = world.zones.find((x) => x.id === `zone:${z.id}`);
    if (zd) zoneRareLines(zd, L);
    zoneNodeLines(z, L);
    const d = zoneDrops(world, `zone:${z.id}`);
    const per = (q: keyof typeof d) => (d[q] * 100).toFixed(1);
    L.push(`  Per 100 kills: ${per('gray')} gray, ${per('white')} white, ${per('green')} green, ${per('blue')} blue, ${per('purple')} purple (${per('sold')} for the innkeeper, ≈ ${per('slots')} bag slots).`);
  }
  return L.join('\n') + '\n';
}
