import { table, type Hero } from './characters.ts';

/*
 * The default-look rules of the bake: which customization choices a model must not start from. A look with no choices
 * leaves wow.export on each option's first choice, and for some models that first choice is not presentable. The rules
 * fill an unedited look (no choices at all) with the first acceptable choice, or, for the NPCs, a varied one picked by
 * a hash of the sheet's key; an edited look is left alone, with a warning when it breaks a rule.
 */

type Rows = Array<Record<string, string>>;
export interface Choice {
  id: number;
  name: string;
  swatch: string;
}
export interface Option {
  id: number;
  name: string;
  /** ChrCustomizationOption.Flags: wow.export leaves an option with 0x20 off its defaults. */
  flags: number;
  choices: Choice[];
}

const optionsCache = new Map<number, Option[]>();
/** A model's customization options and their choices (ChrCustomizationOption / Choice), names labelled « Choix n » (1-based, by OrderIndex) when empty. */
export function optionsOf(modelId: number): Option[] {
  const hit = optionsCache.get(modelId);
  if (hit) return hit;
  const choices = table('ChrCustomizationChoice').rows as Rows;
  const out = (table('ChrCustomizationOption').rows as Rows)
    .filter((o) => Number(o.ChrModelID) === modelId)
    .sort((a, b) => Number(a.OrderIndex) - Number(b.OrderIndex))
    .map((o): Option => ({
      id: Number(o.ID),
      name: o.Name_lang || `Option ${o.ID}`,
      flags: Number(o.Flags),
      choices: choices
        .filter((c) => Number(c.ChrCustomizationOptionID) === Number(o.ID))
        .sort((a, b) => Number(a.OrderIndex) - Number(b.OrderIndex))
        .map((c, n) => ({ id: Number(c.ID), name: c.Name_lang || `Choix ${n + 1}`, swatch: c.SwatchColor })),
    }));
  optionsCache.set(modelId, out);
  return out;
}

/**
 * ChrModel id → customization option id → the minimum « Choix » (1-based, the workshop's numbering). The owner's rule: for
 * trolls, the Hair Style's first choice renders the model without the top of its head, and the tusks only start at
 * choice 6. Male model 15: Hair Style option 92 (choices 17829..17834), Tusks option 94 (17845..17855). Female model 16:
 * Hair Style option 97 (17877..17881), Tusks option 99 (17892..17897). The female thresholds are provisional, to check in
 * the workshop.
 */
export const LOOK_RULES: Record<number, Record<number, number>> = {
  15: { 92: 2, 94: 6 },
  16: { 97: 2, 99: 2 },
};

/** FNV-1a, 32 bits. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/**
 * The choices a model starts from: for each ruled option, the choice at the minimum, or, with a `seed`, one at or above
 * it picked by a hash of the seed (so the NPC keys get varied faces). `[]` for a model without rules.
 */
export function defaultChoices(modelId: number, seed?: string): Hero['choices'] {
  const rules = LOOK_RULES[modelId];
  if (!rules) return [];
  const out: Hero['choices'] = [];
  for (const option of optionsOf(modelId)) {
    const min = rules[option.id];
    if (min === undefined) continue;
    const from = option.choices.slice(min - 1);
    if (!from.length) throw new Error(`model ${modelId}: option ${option.id} has no choice from Choix ${min}`);
    const pick = seed === undefined ? from[0] : from[fnv1a(`${seed}|${option.id}`) % from.length];
    out.push({ optionID: option.id, choiceID: pick.id });
  }
  return out;
}

/**
 * A look's choices with each option it leaves out on that option's first choice, as wow.export's own defaults (the
 * options without flag 0x20). wow.export takes a non-empty list as the whole look, defaults dropped: a troll's ruled
 * hair and tusks alone left it with no skin colour and no face, a body texture without its skin (all black).
 */
export function completeChoices(modelId: number, choices: Hero['choices']): Hero['choices'] {
  if (!choices.length) return choices;
  const out = [...choices];
  for (const option of optionsOf(modelId)) {
    if (option.flags & 0x20 || !option.choices.length || choices.some((c) => c.optionID === option.id)) continue;
    out.push({ optionID: option.id, choiceID: option.choices[0].id });
  }
  return out;
}

/**
 * Fills the unedited looks (no choices) of `looks` with `defaultChoices` and warns about an edited look under a rule.
 * Returns how many looks changed.
 */
export function applyRules(looks: Record<string, Hero>, label: string): number {
  let changed = 0;
  for (const [key, look] of Object.entries(looks)) {
    if (!LOOK_RULES[look.model_id]) continue;
    if (look.choices.length === 0) {
      look.choices = defaultChoices(look.model_id, key);
      changed++;
      continue;
    }
    for (const option of optionsOf(look.model_id)) {
      const min = LOOK_RULES[look.model_id][option.id];
      const chosen = look.choices.find((c) => c.optionID === option.id);
      if (min === undefined || !chosen) continue;
      const n = option.choices.findIndex((c) => c.id === chosen.choiceID) + 1;
      if (n < min) console.warn(`warning: ${label} ${key}: ${option.name} is Choix ${n} (choice ${chosen.choiceID}), the rule wants Choix ${min} or more`);
    }
  }
  return changed;
}
