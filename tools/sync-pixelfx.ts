/*
 * Copies the pixelfx effects the game plays (src/render/fx-director.ts) from a checkout of pixelfx (MIT,
 * plain dependency-free JS) into src/render/pixelfx/, so the effects keep being authored with
 * pixelfx's own tools (its gallery, `node tools/check.mjs`, its skill) in the checkout, and the game takes the result.
 *
 *   npm run fx:sync                         from ../pixelfx
 *   PIXELFX=D:/work/pixelfx npm run fx:sync from another checkout
 *
 * What is copied: the core the used effects need (the runtime, the painter, the particles, the stock actor `fx.js` imports;
 * not the acts, the rig, the scenes, the chains), trimmed in `core/index.js` of the exports of the files left out, the
 * effect files of FILES (same relative layout), pixelfx's LICENSE and NOTICE. Any other `.js` in the destination is removed;
 * the hand-written `.ts` and `.d.ts` beside them (the typed boundary: pixelfx/api.ts, pixelfx/types.d.ts) stay.
 * Adding an effect to the game: put it in FILES, declare it in pixelfx/types.d.ts, sync.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The core files the effects need (relative to `src/` of pixelfx). `core/index.js` is written trimmed. */
export const CORE = ['math', 'color', 'particles', 'shapes', 'sim', 'painter', 'font', 'fx', 'actor', 'poses'].map((n) => `core/${n}.js`);

/** The effect files the game plays, and the library helpers they import. */
export const EFFECTS = [
  'fx/classic/_lib.js',
  'fx/classic/_blows.js',
  'fx/classic/_areas.js',
  'fx/classic/_auras.js',
  'fx/classic/_curses.js',
  // The druid's helpers: the nature hands and heals (_nature, with _holy's ribbons), the buffs (_wild), Balance (_balance), the feral
  // strikes (_claws) and utility (_feral); the paladin's: the auras' runes (_paladin-auras), the seals and blessings (_seals), the holy strikes
  // (_strikes), which the priest's share; the priest's own: its heals, holy buffs, fear and shadow tongues.
  'fx/classic/_holy.js',
  'fx/classic/_nature.js',
  'fx/classic/_wild.js',
  'fx/classic/_balance.js',
  'fx/classic/_claws.js',
  'fx/classic/_feral.js',
  'fx/classic/_paladin-auras.js',
  'fx/classic/_seals.js',
  'fx/classic/_strikes.js',
  'fx/classic/_priest-fear.js',
  'fx/classic/_priest-heals.js',
  'fx/classic/_priest-holy-buffs.js',
  'fx/classic/_priest-shadow.js',
  // The rogue's helpers (its strikes, bleeds, control and buffs build on the shared strikes, the holy ribbons and the seals above).
  'fx/classic/_rogue-strikes.js',
  'fx/classic/_rogue-bleeds.js',
  'fx/classic/_rogue-control.js',
  'fx/classic/_rogue-buffs.js',
  // The paladin's holy hand and seals' crown (Sweeping Strikes plays them) and the warrior's own helpers.
  ...['area', 'shouts', 'stances', 'strikes'].map((n) => `fx/classic/_warrior-${n}.js`),
  'fx/classic/_orbits.js',
  ...[
    'cast-hand', 'bolt-impact', 'curse', 'judgement', 'holy-heal', 'moonfire', 'level-up', 'hearth-cast', 'hearth-out', 'hearth-in',
    'slash', 'weapon-hit', 'bleed', 'arrow', 'bullet', 'shot-hit', 'interrupt', 'stun', 'dot', 'mark',
    'chain-lightning', 'chain-heal', 'party-heal', 'drain', 'channel-beam', 'missiles', 'rain', 'ground-burst', 'flamestrike', 'nova', 'arcane-explosion', 'arcane-hit', 'cone', 'frostbolt', 'frost-hit', 'whirlwind',
    'hot', 'shield', 'buff', 'intellect', 'frost-armor', 'mage-armor', 'channel-glow', 'cyclone', 'leech', 'rez', 'gather',
    // The mage's areas: Blizzard's storm and its hit on a body, Blast Wave's ring and its hit (every fire nova).
    'blizzard', 'blizzard-hit', 'blast-wave', 'blast-hit',
    // The mage's fire: the Fireball's missile and burst, the Pyroblast's missile, Fire Blast's and Scorch's hits.
    'fireball', 'fireball-hit', 'pyroblast', 'fire-blast-hit', 'scorch-hit',
    // The mage's Polymorph (the smoke the body is swapped under) and Counterspell (the green rune rings).
    'polymorph', 'counterspell',
    // The mage's Frost Nova (the client's rings on the floor) and the ice it leaves on a rooted body, Ice Block's boulder and its shattering.
    'frost-nova', 'frozen', 'ice-block', 'ice-shatter',
    // The mage's absorbs: Ice Barrier's dome of ice and Mana Shield's bubble (held while the absorb lasts), the schools' ward swirl (Fire, Frost, Shadow Ward).
    'ice-barrier', 'mana-shield', 'ward',
    // The mage's utility lines: the conjurings' hand and flash, Amplify and Dampen Magic on their receiver, the cooldowns (Presence of Mind's ring, Arcane Power's zaps, Combustion's and Cold Snap's ribbons) and the two held ones' loops.
    'conjure-hand', 'conjure-flash', 'amplify-magic', 'dampen-magic', 'presence-of-mind', 'presence-of-mind-loop', 'arcane-power', 'arcane-power-loop', 'combustion', 'cold-snap',
    // The lasting marks' loops (issue #113), held on a body from an aura's gain to its fade.
    'dot-loop', 'hot-loop', 'mark-loop', 'curse-loop', 'stun-loop', 'bleed-loop',
    // The warlock's, from the client's own spell models (spell-fx skill): the curses' skulls and clouds, Amplify Curse, the Coil's and
    // Shadow Bolt's skull and its hit, Soul Fire, Searing Pain, Conflagrate, Shadowburn, Corruption's plague (landing and lasting),
    // Immolate (landing and burning body), Rain of Fire, the drains' funnel, Life Tap, Dark Pact, Demon Skin.
    'curse-skull', 'curse-elements', 'amplify-curse', 'deathcoil', 'deathcoil-hit', 'soulfire', 'soulfire-hit', 'fire-impact', 'shadowburn',
    'corruption', 'corruption-loop', 'immolate', 'immolate-loop', 'rain-of-fire', 'funnel', 'life-tap', 'dark-pact', 'demon-skin', 'shadow-hand',
    // The druid's, from the client's own models: the nature hands (precast, release), Healing Touch's butterflies, Rejuvenation's helix
    // (landing and held), Mark of the Wild's paw, Thorns (landing and held), Tranquility (held, and each ally's pulse), Nature's Swiftness;
    // Wrath (hand, missile, hit), Moonfire's flame cone, Starfire's ring, Faerie Fire (landing, held), Insect Swarm (held), the magic release hand;
    // the claw strokes, Swipe, Maul's bear, Rake's panther, the bloody burst, Ferocious Bite, the stun swirl;
    // Tiger's Fury (cast, held), Enrage (cast, held), Demoralizing Roar (cast, hit), Growl, Feral Charge's dust and root (landing, held).
    'nature-precast', 'nature-hand', 'restoration', 'rejuvenation', 'rejuvenation-loop', 'mark-wild', 'thorns', 'thorns-loop', 'tranquility', 'tranquility-hit', 'natures-swiftness',
    'wrath', 'wrath-hand', 'wrath-hit', 'moonbeam', 'starfall', 'innervate', 'faerie-fire', 'faerie-fire-loop', 'insect-swarm-loop', 'balance-cast-hand',
    'claw-strike', 'swipe', 'maul', 'rake', 'bloody-burst', 'ferocious-bite', 'stun-swirl',
    'tigers-fury', 'tigers-fury-loop', 'enrage', 'enrage-loop', 'roar', 'roar-hit', 'growl', 'dust-land', 'slow-root', 'slow-root-loop', 'web-root', 'school-root',
    // The paladin's: the holy precast hands (three tiers), Holy Light, Lay on Hands, Divine Favor (hand, release, impact), the blessings' rune pillar and
    // Protection's bubble, the seals' crown and Command's strike, the three auras and their held pulse, Consecration's cast and floor, Holy Shield,
    // the holy chest impact, Hammer of Wrath, Hammer of Justice's cast and hit, Repentance (landing and lasting); the stun swirl is listed with the druid's.
    'holy-hand', 'divine-favor-hand', 'divine-favor-cast', 'divine-favor', 'holy-light', 'lay-on-hands', 'blessing-rune', 'blessing-bubble', 'blessing-logo', 'seal-crown', 'seal-strike',
    'paladin-aura', 'paladin-aura-loop', 'consecration-cast', 'consecration', 'holy-shield', 'holy-impact', 'hammer-wrath', 'hammer-justice-cast', 'hammer-justice-hit',
    'repentance', 'repentance-loop',
    // The priest's, from the client's own spell models (the holy hands, Holy Light's, the holy impact and shield, the seal's crown and Divine
    // Favor's hands are listed with the paladin's): the high hand's gathering at the feet and the fire school's hand, Smite's and Holy Fire's hits,
    // Holy Nova's dome, the four direct heals and Renew, Prayer of Healing (cast and hit), Power Word: Shield (Mana Shield's bubble in gold),
    // Fortitude, Divine Spirit, Power Infusion (Arcane Power's glow), Shadow Word: Pain, Mana Burn, Silence, Vampiric Embrace, Shadowform,
    // Psychic Scream's rings and the fear, Fade.
    'smite-hit', 'fire-hand', 'fire-hand-cast', 'holy-fire-hit', 'holy-fire-pillar', 'holy-precast-base', 'holy-nova', 'priest-heal',
    'renew-chest', 'renew-loop', 'power-word-shield', 'fortitude', 'divine-spirit', 'prayer-of-healing', 'prayer-of-healing-hit', 'shadow-word-pain',
    'mana-burn', 'silence-loop', 'vampiric-embrace', 'shadowform-loop', 'intimidating-shout', 'fear', 'fear-loop', 'fade',
    // The rogue's, from the client's own spell models (spell-fx skill): the strikes' hits, Backstab's and Kidney Shot's whirls, the bloody explosion, the bloodlust hand,
    // Eviscerate, Expose Armor's crest, Gouge and its befuddle, Kick, Feint, Slice and Dice, Adrenaline Rush (Presence of Mind), Cold Blood (cast and held), the poison
    // flasks; Evasion (Divine Favor's release and Fade) and Blade Flurry (the holy hand and the seal's crown) wear effects listed above.
    'sinister-strike', 'backstab-cast', 'backstab-hit', 'ghostly-strike', 'riposte', 'bloody-explosion', 'eviscerate-hand', 'eviscerate-hit', 'bloodlust-hand',
    'expose-armor', 'kidney-shot-cast', 'cheap-shot-hit', 'sap-cast', 'gouge-hand', 'befuddle', 'kick-boot', 'feint', 'slice-and-dice-loop',
    'cold-blood', 'cold-blood-loop', 'poison-coat',
    // The warrior's, each from the client's own model of the spell (docs/ui/fx-and-scenes.md): the blows' impacts, the area spells,
    // the shouts and the rages, the stances and the self buffs; and the paladin's held pieces Sweeping Strikes and the stuns reuse.
    'decisive-strike', 'maim-hit', 'sunder-hit', 'disarm-hit',
    'charge-trail', 'thunderclap', 'thunderclap-spark', 'slow-ground', 'cleave-cast', 'cleave-hit', 'whirlwind-spin', 'shield-bash-hit', 'slam-hit',
    'battle-shout', 'demo-shout', 'demo-shout-head', 'howl-head', 'beast-rage', 'bloodlust-hand-loop', 'death-wish-hand', 'death-wish-hand-loop',
    'battle-stance', 'defensive-stance', 'berserker-stance', 'shield-wall', 'shield-block', 'taunt-head', 'last-stand', 'last-stand-loop',
    // The hunter's aspects (the animal's head over the caster's, three pictures of one model) and Deterrence (cast, held); Trueshot Aura plays Presence of Mind's ring,
    // Rapid Fire's and Quick Shots' hands the magic release (Divine Favor's).
    'aspect', 'deterrence', 'deterrence-loop',
    // The hunter's stings, from the client's own models: the poison and scorpid missiles, Serpent Sting's landing and lasting poison, Scorpid Sting's violet gathering at the
    // feet, Wyvern Sting's sleeping Zs, Hunter's Mark's sights and arrow, Counterattack's rings.
    'bestow-disease', 'bestow-disease-loop', 'corruption-base', 'hunters-mark', 'hunters-mark-loop', 'sleep-loop', 'slowing-strike', 'sting-missile',
  ].map((n) => `fx/classic/${n}.js`),
  // The shaman's, from the client's own spell models (spell-fx skill): the fire and frost precast hands, Flame Shock's impact, the school ward's swirl.
  ...['ice-hand', 'flame-shock-hit'].map((n) => `fx/classic/${n}.js`),
  // The nature ones: the nature precast and cast hands (the druid's too), Earth Shock's jolt, the restoration light of the nature heals, the crescent rings of Windfury Weapon; `_holy.js` is the ribbons' rig the nature hand shares with the paladin's.
  ...['earth-shock', 'nature-rings'].map((n) => `fx/classic/${n}.js`),
  // The shaman's lightning (group A): the crackle helper (_zap), the lightning precast hand and the flash when it is released, the missile and its hit, Lightning Shield's landing and its held orbs.
  ...['_zap', 'lightning-hand', 'lightning-flash', 'lightning-missile', 'lightning-hit', 'lightning-shield', 'lightning-shield-loop'].map((n) => `fx/classic/${n}.js`),
  // The shaman's Chain Heal (group A): the paladin's holy precast hand (high tier) and gold star flash (the hop's landing, drawn inside chain-heal), the star's helper (_strikes), and the light gathering at the caster's feet.
  ...['chain-heal-base'].map((n) => `fx/classic/${n}.js`),
  // The shaman's totems (group D): the totem auras on the party (gold, mana blue, Mana Tide's whirl), Fire Nova's rings and what they leave on a body, and Immolate's burst (Earthbind's slow is the warrior's slow-ground now) (the client's model Magma Totem's pulse shares).
  ...['totem-aura', 'fire-nova', 'fire-nova-hit', 'rockbiter-orbit'].map((n) => `fx/classic/${n}.js`),
  // The hunter's shots (hunter-shots lane), from the client's own missiles and impacts: the ammo's arrow wearing each shot's lights (arcane-shot:
  // Arcane, Concussive and Aimed Shot; multishot; blinding-shot: Tranquilizing Shot), their impacts (the arcane one is the mage's Arcane Explosion's
  // `arcane-hit`, the same chest model), Scatter Shot's fireball (the mage's, from the client's own) and fire blast, the daze and the confusion held
  // on a head, and Volley's arrows (_shots and _head-states are their helpers).
  ...['_shots', '_head-states', 'arcane-shot', 'multishot', 'blinding-shot', 'multishot-hit', 'blinding-shot-hit', 'fireblast-hit', 'daze-loop', 'confused-loop', 'volley'].map((n) => `fx/classic/${n}.js`),
  'fx/fire/_lib.js',
  'fx/fire/fireball.js',
  'fx/ice/_lib.js',
  'fx/lightning/_lib.js',
  // The login and the character select's backdrops (render/glue-ambient.ts).
  'fx/weather/_lib.js',
  ...['snow', 'fog', 'embers', 'motes'].map((n) => `fx/weather/${n}.js`),
  'fx/critters/_lib.js',
  ...['bird', 'bat'].map((n) => `fx/critters/${n}.js`),
  'fx/arcane/_lib.js',
  'fx/arcane/void-gate.js',
  'fx/arcane/spirit-wisp.js',
  'fx/fire/brazier.js',
  'fx/fire/campfire.js',
  // The dungeons' and raids' scenes (render/instance-ambient.ts).
  'fx/fire/torch.js',
  'fx/fire/candle.js',
  'fx/water/_lib.js',
  'fx/water/drip.js',
  // The road's water (render/water-fx.ts, #489): the surf at a shore, the wake along a ship's waterline, the lapping at a pier's posts.
  'fx/water/shore-surf.js',
  'fx/water/hull-wake.js',
  'fx/water/post-lap.js',
  'fx/nature/toxic-puddle.js',
];

/** Everything copied as it is, relative to pixelfx's `src/`. */
export const FILES = [...CORE, ...EFFECTS];

/** `core/index.js` without the exports of the core files that are not copied. */
export function trimIndex(source: string): string {
  const kept = new Set(CORE.map((f) => `./${f.slice('core/'.length)}`));
  const out: string[] = [];
  for (const line of source.split(/\r?\n/)) {
    const from = /\bfrom\s+["'](\.\/[^"']+)["']/.exec(line);
    if (from && !kept.has(from[1])) continue;
    out.push(line);
  }
  return out.join('\n').replace(/\n+$/, '\n').replace(/^(\/\/[^\n]*\n)/, `$1// Trimmed by tools/sync-pixelfx.ts: only the core files the game's effects need are vendored.\n`);
}

/** The `.js` files under `dir`, relative to it with forward slashes. */
function jsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\\/g, '/'));
}

/** Runs the sync from `from` (a pixelfx checkout) into `to`; returns the files written. */
export function sync(from: string, to: string): string[] {
  const src = join(from, 'src');
  if (!existsSync(join(src, 'core', 'fx.js'))) throw new Error(`${from} is not a pixelfx checkout (no src/core/fx.js): set PIXELFX`);
  const written: string[] = [];
  const put = (rel: string, text: string): void => {
    const file = join(to, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    written.push(rel);
  };
  for (const f of FILES) {
    const file = join(src, f);
    if (!existsSync(file)) throw new Error(`pixelfx has no src/${f}`);
    put(f, readFileSync(file, 'utf8'));
  }
  put('core/index.js', trimIndex(readFileSync(join(src, 'core', 'index.js'), 'utf8')));
  for (const f of ['LICENSE', 'NOTICE.md']) put(f, readFileSync(join(from, f), 'utf8'));
  // A file the list no longer names goes away.
  const have = new Set(written);
  for (const f of jsFiles(to)) if (!have.has(f)) rmSync(join(to, f));
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const from = resolve(process.env.PIXELFX ?? join(here, '..', '..', 'pixelfx'));
  const to = join(here, '..', 'src', 'render', 'pixelfx');
  const files = sync(from, to);
  console.log(`pixelfx: ${files.length} files from ${from} to ${relative(process.cwd(), to) || '.'}`);
}
