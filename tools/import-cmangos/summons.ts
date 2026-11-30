import type { Cols } from './cols.ts';
import type { Value } from './sql.ts';

/*
 * Who summons a creature, read from the dump (the creatures a quest names that have no spawn point: the importer asks what brings
 * each one). Four sources, each a kind of summoner:
 *  - the quest's own start script (dbscripts_on_quest_start, command 10): `quest`;
 *  - a game object's use script (dbscripts_on_go_use by guid, dbscripts_on_go_template_use by entry, command 10), and a goober whose
 *    event (gameobject_template type 10, data2) a dbscripts_on_event row answers: `object`;
 *  - EventAI actions SUMMON (12) and SUMMON_ID (32): `mob`, the creature whose script it is. Both are read as naming the creature in param1.
 *    UNVERIFIED: the dump was not in hand when this was written; SUMMON_ID's param3 is assumed to point at a creature_ai_summons row (a spawn
 *    position, no creature), so that table is not read. Step 10 must check it against the dump before the spot-check (a release condition);
 *  - spells with a summon effect (28 SUMMON, 41 SUMMON_WILD, 42 SUMMON_GUARDIAN) and EffectMiscValue the creature, or whose script
 *    (dbscripts_on_spell, a SEND_EVENT's dbscripts_on_event) summons it: `item` for every item whose use spell it is.
 * Pure: a table the dump lacks reads as no rows.
 */

export type Summoner =
  | { by: 'quest'; quest: number }
  | { by: 'item'; item: number }
  | { by: 'object'; object: number }
  | { by: 'mob'; creature: number };

const SCRIPT_TEMP_SUMMON_CREATURE = 10;
const AI_SUMMON = 12;
const AI_SUMMON_ID = 32;
const SUMMON_EFFECTS = [28, 41, 42];
const SEND_EVENT = 61;
const GOOBER = 10;

export function summonersOf(T: (name: string) => Cols, itemRows: ReadonlyMap<number, Value[]>, creatureEntries: ReadonlySet<number>): Map<number, Summoner[]> {
  const out = new Map<number, Summoner[]>();
  const seen = new Set<string>();
  const add = (creature: number, s: Summoner): void => {
    if (!creatureEntries.has(creature)) return;
    const key = `${creature}:${JSON.stringify(s)}`;
    if (seen.has(key)) return;
    seen.add(key);
    (out.get(creature) ?? out.set(creature, []).get(creature)!).push(s);
  };
  const summons = (table: string): { id: number; creature: number }[] => {
    const t = T(table);
    return t.rows.filter((r) => t.num(r, 'command') === SCRIPT_TEMP_SUMMON_CREATURE).map((r) => ({ id: t.num(r, 'id'), creature: t.num(r, 'datalong') }));
  };

  // Items by the use spell they cast.
  const itemsBySpell = new Map<number, number[]>();
  const it = T('item_template');
  for (const [entry, row] of itemRows) {
    for (let k = 1; k <= 5; k++) {
      const spell = it.num(row, `spellid_${k}`);
      if (spell > 0 && it.num(row, `spelltrigger_${k}`) === 0) (itemsBySpell.get(spell) ?? itemsBySpell.set(spell, []).get(spell)!).push(entry);
    }
  }
  const byItems = (spell: number, creature: number): void => {
    for (const item of itemsBySpell.get(spell) ?? []) add(creature, { by: 'item', item });
  };

  // Objects by the event a goober sends, and by guid.
  const objectsByEvent = new Map<number, number[]>();
  const got = T('gameobject_template');
  for (const r of got.rows) {
    if (got.num(r, 'type') !== GOOBER || got.num(r, 'data2') <= 0) continue;
    const ev = got.num(r, 'data2');
    (objectsByEvent.get(ev) ?? objectsByEvent.set(ev, []).get(ev)!).push(got.num(r, 'entry'));
  }
  const guidEntry = new Map<number, number>();
  const go = T('gameobject');
  for (const r of go.rows) guidEntry.set(go.num(r, 'guid'), go.num(r, 'id'));

  for (const s of summons('dbscripts_on_quest_start')) add(s.creature, { by: 'quest', quest: s.id });
  for (const s of summons('dbscripts_on_go_template_use')) add(s.creature, { by: 'object', object: s.id });
  for (const s of summons('dbscripts_on_go_use')) {
    const object = guidEntry.get(s.id);
    if (object !== undefined) add(s.creature, { by: 'object', object });
  }
  for (const s of summons('dbscripts_on_spell')) byItems(s.id, s.creature);
  for (const s of summons('dbscripts_on_event')) for (const object of objectsByEvent.get(s.id) ?? []) add(s.creature, { by: 'object', object });

  const ai = T('creature_ai_scripts');
  for (const r of ai.rows) {
    for (let k = 1; k <= 3; k++) {
      const type = ai.num(r, `action${k}_type`);
      if (type === AI_SUMMON || type === AI_SUMMON_ID) add(ai.num(r, `action${k}_param1`), { by: 'mob', creature: ai.num(r, 'creature_id') });
    }
  }

  const st = T('spell_template');
  const eventSummons = summons('dbscripts_on_event');
  for (const r of st.rows) {
    const spell = st.num(r, 'Id');
    for (let j = 1; j <= 3; j++) {
      const effect = st.num(r, `Effect${j}`);
      const misc = st.num(r, `EffectMiscValue${j}`);
      if (SUMMON_EFFECTS.includes(effect)) byItems(spell, misc);
      else if (effect === SEND_EVENT) for (const s of eventSummons) if (s.id === misc) byItems(spell, s.creature);
    }
  }
  return out;
}

/**
 * The spawn stand-in of a summoned creature (no spawn point anywhere): one point, the smallest weight a monster may carry, no respawn
 * timer. A quest asks for it by name, so the weight never decides a pull; `mobDefOf` reads only these three numbers.
 */
export function summonedStandIn(): { points: number; weight: number; respawn: number } {
  return { points: 1, weight: 0.001, respawn: 0 };
}
