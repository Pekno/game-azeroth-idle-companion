/*
 * Declarations of the vendored pixelfx modules (plain JS), the one place the library is typed: its core, the colors of
 * the classic school ramps and blows, and each effect file the game plays (tools/sync-pixelfx.ts EFFECTS). Add a block
 * here with a new effect. Ambient: this file has no imports of its own, the types come from ./api.ts.
 */

declare module '*/pixelfx/core/index.js' {
  export const createFrame: import('./api.ts').FxCore['createFrame'];
  export const clearFrame: import('./api.ts').FxCore['clearFrame'];
  export const createFx: import('./api.ts').FxCore['createFx'];
  export const composite: import('./api.ts').FxCore['composite'];
}

/** The schools' 8-step ramps, dark to bright (`moon` the druid's arcane, `hearth` the hearthstone's blue). */
declare module '*/pixelfx/fx/classic/_lib.js' {
  export const SCHOOL: Readonly<Record<'shadow' | 'fire' | 'frost' | 'holy' | 'nature' | 'arcane' | 'storm' | 'moon' | 'hearth', string[]>>;
}

/** The weapon blows' ramps: steel, the physical school's warm one, blood, anger. */
declare module '*/pixelfx/fx/classic/_blows.js' {
  export const STEEL: string[];
  export const PHYS: string[];
  export const BLOOD: string[];
  export const RAGE: string[];
}

declare module '*/pixelfx/fx/classic/amplify-curse.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/arcane-power.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/arcane-power-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/arrow.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/aspect.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

// The hunter's shots: the ammo's arrow in each shot's lights, their impacts, Scatter Shot's fireball and fire blast, the daze and confusion held on a head, Volley.
declare module '*/pixelfx/fx/classic/arcane-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const ARCANE_HIT: string[];
}

declare module '*/pixelfx/fx/classic/arcane-shot.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/blinding-shot.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/blinding-shot-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/confused-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/daze-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fireball.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fireblast-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/multishot.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/multishot-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/volley.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/battle-shout.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/battle-stance.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/beast-rage.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/berserker-stance.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/backstab-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/backstab-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/befuddle.js' {
  export const meta: import('./api.ts').FxMeta;
  export const BEFUDDLE: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/balance-cast-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/bleed.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/bleed-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/bloodlust-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/bloodlust-hand-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/bloody-explosion.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/blessing-bubble.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/rockbiter-orbit.js' {
  export const ROCK_GREEN: string[];
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/blessing-logo.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/blessing-rune.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/bloody-burst.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/bolt-impact.js' {
  export const meta: import('./api.ts').FxMeta;
  export const create: NonNullable<import('./api.ts').FxModule['create']>;
}

declare module '*/pixelfx/fx/classic/buff.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/bullet.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/cast-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/chain-heal.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/chain-heal-base.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/chain-lightning.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/channel-beam.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/channel-glow.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/charge-trail.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/cleave-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/cleave-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/cheap-shot-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/cold-blood.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/cold-blood-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/claw-strike.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/cone.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client's Cone of Cold colours, dark to bright (8 steps). */
  export const CONE_FROST: string[];
}

declare module '*/pixelfx/fx/classic/consecration.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/consecration-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/corruption.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client’s shadow impact, dark to bright. */
  export const SHADOW: string[];
  /** The client’s plague (Corruption’s cloud), dark to bright. */
  export const SICK: string[];
}

declare module '*/pixelfx/fx/classic/corruption-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/curse.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/curse-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/death-wish-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/death-wish-hand-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/decisive-strike.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/defensive-stance.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/demo-shout.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/demo-shout-head.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/deterrence.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/deterrence-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const create: NonNullable<import('./api.ts').FxModule['create']>;
}

declare module '*/pixelfx/fx/classic/disarm-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/curse-elements.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/curse-skull.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/dark-pact.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client’s burning spirit, dark to bright. */
  export const DARK_PACT: string[];
}

declare module '*/pixelfx/fx/classic/deathcoil.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The Death Coil’s green, dark to bright. */
  export const COIL: string[];
  /** Shadow Bolt’s violet, dark to bright. */
  export const BOLT: string[];
}

declare module '*/pixelfx/fx/classic/deathcoil-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/demon-skin.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/divine-favor.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client's blues of the focusing, dark to bright. */
  export const FAVOR_BLUE: string[];
}

declare module '*/pixelfx/fx/classic/divine-favor-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/divine-favor-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client's violet of the magic precast, dark to bright. */
  export const FAVOR_VIOLET: string[];
}

declare module '*/pixelfx/fx/classic/divine-spirit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/dot.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/dot-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/drain.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/earth-shock.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fire-nova.js' {
  export const FIRE_NOVA: string[];
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/fire-nova-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/eviscerate-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/eviscerate-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/expose-armor.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fade.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/feint.js' {
  export const meta: import('./api.ts').FxMeta;
  export const FEINT: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/ghostly-strike.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/gouge-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const GOUGE: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/fear.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fear-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/fire-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/flame-shock-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fire-hand-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/dust-land.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/enrage.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/enrage-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/faerie-fire.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/faerie-fire-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/ferocious-bite.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/ground-burst.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/hammer-justice-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/hammer-justice-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/hammer-wrath.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client's blue-white lightning round the hammer, dark to bright. */
  export const ZAP: string[];
}

declare module '*/pixelfx/fx/classic/growl.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/hearth-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/hearth-in.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** How visible the body is at `t` seconds (0 hidden, 1 shown). */
  export const actorAlpha: (t: number) => number;
}

declare module '*/pixelfx/fx/classic/hearth-out.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** How visible the body is at `t` seconds (0 hidden, 1 shown). */
  export const actorAlpha: (t: number) => number;
}

declare module '*/pixelfx/fx/classic/holy-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/holy-hammer.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/holy-heal.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/holy-impact.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/holy-light.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client's gold of the falling light, dark to bright. */
  export const HOLY_LIGHT: string[];
}

declare module '*/pixelfx/fx/classic/holy-nova.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/holy-precast-base.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/holy-shield.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/intimidating-shout.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/hot.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/hot-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/howl-head.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/ice-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/immolate.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/immolate-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/insect-swarm-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/interrupt.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/judgement.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/fire-impact.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fortitude.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/funnel.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** Drain Life’s and Health Funnel’s green, dark to bright. */
  export const FUNNEL_LIFE: string[];
  /** Drain Soul’s violet, dark to bright. */
  export const FUNNEL_SOUL: string[];
  /** Drain Mana’s blue, dark to bright. */
  export const FUNNEL_MANA: string[];
}

declare module '*/pixelfx/fx/classic/frost-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/frostbolt.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/gather.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/last-stand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/last-stand-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/kick-boot.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/kidney-shot-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/holy-fire-pillar.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/holy-fire-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/lay-on-hands.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/leech.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/level-up.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/lightning-flash.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/lightning-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/lightning-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/lightning-missile.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/lightning-shield.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/lightning-shield-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/life-tap.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** Life Tap’s green clouds, dark to bright. */
  export const LIFE_TAP_GREEN: string[];
  /** Life Tap’s blue glow, dark to bright. */
  export const LIFE_TAP_BLUE: string[];
}

declare module '*/pixelfx/fx/classic/lightning-bolt.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/maim-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/innervate.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/mana-burn.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/mana-shield.js' {
  export const meta: import('./api.ts').FxMeta;
  export const create: NonNullable<import('./api.ts').FxModule['create']>;
  /** The client's Mana Shield rings' blue, dark to bright (8 steps). */
  export const MANA: string[];
}

declare module '*/pixelfx/fx/classic/mark.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/mark-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/mark-wild.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/maul.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/missiles.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/moonbeam.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/moonfire.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/moonfire-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/nature-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/nature-rings.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/nature-precast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/natures-swiftness.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/nova.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/paladin-aura.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/paladin-aura-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/party-heal.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/poison-coat.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/presence-of-mind.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/presence-of-mind-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/power-word-shield.js' {
  export const meta: import('./api.ts').FxMeta;
  export const create: NonNullable<import('./api.ts').FxModule['create']>;
}

declare module '*/pixelfx/fx/classic/prayer-of-healing.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/prayer-of-healing-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/priest-heal.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/rain.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/rain-of-fire.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/renew-chest.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/renew-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/repentance.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/repentance-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client's violet of the befuddle, dark to bright. */
  export const BEFUDDLE: string[];
}

declare module '*/pixelfx/fx/classic/rake.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/rejuvenation.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/rejuvenation-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/restoration.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/rez.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/riposte.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/sap-cast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/roar.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/roar-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/scorch-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/school-root.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/seal-crown.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/seal-strike.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/shadowburn.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/shadow-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client's green of the shadow precast, dark to bright. */
  export const HAND_GREEN: string[];
  /** The priest's deep blue of the same precast, dark to bright. */
  export const HAND_BLUE: string[];
}

declare module '*/pixelfx/fx/classic/shadow-word-pain.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/shadowform-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/shield.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/shield-bash-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/shield-block.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/shield-wall.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/shot-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/slam-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/sinister-strike.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/silence-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/slash.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/slow-ground.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/slice-and-dice-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** Slice and Dice’s gold, dark to bright. */
  export const SLICE_YELLOW: string[];
}

declare module '*/pixelfx/fx/classic/smite-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/slow-root.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/slow-root-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/soulfire.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/soulfire-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/starfire.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/starfall.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/stun.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/stun-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/stun-swirl.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client’s cyan, dark to bright. */
  export const SWIRL: string[];
}

declare module '*/pixelfx/fx/classic/sunder-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/taunt-head.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/thunderclap.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/thunderclap-spark.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/swipe.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/taunt.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

/** A school's ward landing on its caster (the client's fireward and frostward impacts): the two ramps, fire and frost. */
declare module '*/pixelfx/fx/classic/ward.js' {
  export const WARD_FIRE: string[];
  export const WARD_FROST: string[];
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

/** A totem's aura landing on a receiver (the client's lesserheal_base, manainfuse_base, manatideinfuse_base): the gold and the mana blue. */
declare module '*/pixelfx/fx/classic/totem-aura.js' {
  export const TOTEM_GOLD: string[];
  export const MANA_BLUE: string[];
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/vampiric-embrace.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/thorns.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/thorns-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/tigers-fury.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/tigers-fury-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/tranquility.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/tranquility-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/web-root.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/weapon-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/whirlwind.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/whirlwind-spin.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/wrath.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/wrath-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/wrath-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

// The hunter's stings.
declare module '*/pixelfx/fx/classic/bestow-disease.js' {
  export const meta: import('./api.ts').FxMeta;
  /** The disease's tones, dark to bright. */
  export const DISEASE: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/bestow-disease-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/corruption-base.js' {
  export const meta: import('./api.ts').FxMeta;
  /** The violet of the gathering, dark to bright. */
  export const VIOLET: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/hunters-mark.js' {
  export const meta: import('./api.ts').FxMeta;
  /** The mark's reds, dark to bright. */
  export const MARK_RED: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/hunters-mark-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/sleep-loop.js' {
  export const meta: import('./api.ts').FxMeta;
  /** The sleep's greens, dark to bright. */
  export const SLEEP: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/slowing-strike.js' {
  export const meta: import('./api.ts').FxMeta;
  /** The binding rings' greys, dark to bright. */
  export const BINDING: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/sting-missile.js' {
  export const meta: import('./api.ts').FxMeta;
  /** The poison's and the scorpid's tones, dark to bright. */
  export const POISON: string[];
  export const SCORPID: string[];
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/fire/fireball.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}


/** The login and the character select's ambient loops (render/glue-ambient.ts). */
declare module '*/pixelfx/fx/arcane/void-gate.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/critters/bat.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/critters/bird.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/arcane/spirit-wisp.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/fire/brazier.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/fire/campfire.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/weather/embers.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/weather/fog.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/weather/motes.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/weather/snow.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/fire/torch.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/fire/candle.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/nature/toxic-puddle.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/water/shore-surf.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/water/hull-wake.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/water/post-lap.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/water/drip.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/amplify-magic.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/arcane-explosion.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  export const ARCANE_EXPLOSION: string[];
}

declare module '*/pixelfx/fx/classic/blast-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/blast-wave.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client's fire nova colours, dark to bright (8 steps). */
  export const BLAST_FIRE: string[];
}

declare module '*/pixelfx/fx/classic/blizzard.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client's Blizzard colours, dark to bright (8 steps). */
  export const BLIZZARD: string[];
}

declare module '*/pixelfx/fx/classic/blizzard-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/cold-snap.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/combustion.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
}

declare module '*/pixelfx/fx/classic/conjure-flash.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/conjure-hand.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/counterspell.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client's Counterspell rune rings' green, dark to bright (8 steps). */
  export const COUNTER_GREEN: string[];
}

declare module '*/pixelfx/fx/classic/cyclone.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client's Evocation cyclone colours, dark to bright (8 steps). */
  export const CYCLONE_WATER: string[];
}

declare module '*/pixelfx/fx/classic/dampen-magic.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/flamestrike.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  export const FLAME: string[];
}

declare module '*/pixelfx/fx/classic/intellect.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/frost-armor.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fire-blast-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/fireball-hit.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/pyroblast.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/frost-nova.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  export const drawBack: NonNullable<import('./api.ts').FxModule['drawBack']>;
  /** The client's Frost Nova colours, dark to bright (8 steps). */
  export const FROST_NOVA: string[];
}

declare module '*/pixelfx/fx/classic/frozen.js' {
  export const meta: import('./api.ts').FxMeta;
  export const create: NonNullable<import('./api.ts').FxModule['create']>;
  /** The client's frost on a rooted body, dark to bright (8 steps). */
  export const FROZEN: string[];
}

declare module '*/pixelfx/fx/classic/ice-barrier.js' {
  export const meta: import('./api.ts').FxMeta;
  export const create: NonNullable<import('./api.ts').FxModule['create']>;
  /** The client's Ice Barrier shell colours, dark to bright (8 steps). */
  export const ICE: string[];
}

declare module '*/pixelfx/fx/classic/ice-block.js' {
  export const meta: import('./api.ts').FxMeta;
  export const create: NonNullable<import('./api.ts').FxModule['create']>;
  /** The client's Ice Block colours, dark to bright (8 steps). */
  export const ICE_BLOCK: string[];
}

declare module '*/pixelfx/fx/classic/ice-shatter.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/mage-armor.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
}

declare module '*/pixelfx/fx/classic/polymorph.js' {
  export const meta: import('./api.ts').FxMeta;
  export const draw: NonNullable<import('./api.ts').FxModule['draw']>;
  /** The client's Polymorph smoke (dark to bright, 6 steps) and violet stars (8 steps). */
  export const POLY_SMOKE: string[];
  export const POLY_STAR: string[];
}
