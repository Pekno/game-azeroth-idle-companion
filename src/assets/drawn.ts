import type { Drawn, ZoneScene } from './types.ts';

/*
 * The game's own drawn art: what the client's pictures (client.ts) don't cover. The characters' looks (the sprites'
 * only source: render/body.ts paints them from these), the class outfits, the schools' tones, the NPCs, the dungeon
 * themes, and the glyphs base.json's class and rest icons still name (shown nowhere: issue #153). Every mark a window or
 * a scene shows is the client's (client.json's `ui`). Everything is ASCII bitmaps drawn in code ('.' is transparent).
 */

/** The forest: the zone scene of a zone without one (every zone has the client's; a gap fails the asset tests). */
export const DEFAULT_SCENE: ZoneScene = {
  sky: ['#0f1a12', '#0f1a12'],
  far: '#122016',
  props: 'trees',
  leaf: ['#16301a', '#1d3a1f', '#24472a', '#2e5a33'],
  trunk: '#2a1d12',
  ground: ['#2f4a2a', '#3a5a33', '#253d22'],
  path: ['#4a3e2c', '#54472f'],
  dots: ['#ffd36b', '#f0a8d0', '#ffffff'],
};

export const DRAWN: Drawn = {
  heroes: {
    humain: { skin: '#e8c39e', hair: '#5a3a2a', eye: '#1a1410', feature: 'none' },
    nain: { skin: '#e0a888', hair: '#c8642a', eye: '#1a1410', feature: 'beard', short: true },
    'elfe-de-la-nuit': { skin: '#a08cc8', hair: '#4fb0a0', eye: '#e8f4ff', feature: 'ears' },
    gnome: { skin: '#f0c0a8', hair: '#e870b0', eye: '#1a1410', feature: 'bigEars', short: true },
    orc: { skin: '#6f9a4a', hair: '#1a1a14', eye: '#1a1410', feature: 'tusks', accent: '#efe6d6' },
    'mort-vivant': { skin: '#a0aca4', hair: '#2a2a30', eye: '#ffd36b', feature: 'gaunt', accent: '#5f6f68' },
    tauren: { skin: '#8a6440', hair: '#3a2818', eye: '#1a1410', feature: 'horns', accent: '#e8dcc0' },
    troll: { skin: '#5fa0b8', hair: '#d0503a', eye: '#ffd36b', feature: 'tusks', accent: '#efe6d6' },
  },
  // By class id (base.json): armor and head gear over the class color, how each one fights.
  outfits: {
    Guerrier: { armor: 'plate', head: 'helm', trim: '#5a3a24', cape: '#8a2a24', shield: 'tank', attack: 'melee', school: 'physical' },
    Paladin: { armor: 'plate', head: 'helm', trim: '#e8b84a', shield: 'always', attack: 'melee', school: 'holy' },
    Chasseur: { armor: 'mail', head: 'none', trim: '#5a4a2a', ranged: 'bow', attack: 'shoot', school: 'physical' },
    Voleur: { armor: 'leather', head: 'mask', headColor: '#2a2433', trim: '#3a2a1e', dual: true, attack: 'melee', school: 'physical' },
    Prêtre: { armor: 'cloth', head: 'hood', headColor: '#e8e4dc', trim: '#e8b84a', attack: 'cast', school: 'holy' },
    Mage: { armor: 'cloth', head: 'hat', headColor: '#2a5a9a', trim: '#e8e4dc', attack: 'cast', school: 'frost' },
    Démoniste: { armor: 'cloth', head: 'hood', headColor: '#2e2440', trim: '#7ad04a', spikes: true, attack: 'cast', school: 'shadow' },
    Chaman: { armor: 'mail', head: 'none', trim: '#8a5a2a', shield: 'always', attack: 'cast', school: 'storm' },
    Druide: { armor: 'leather', head: 'circlet', trim: '#4a7a2a', attack: 'cast', school: 'nature', forms: { tank: 'bear', dps: 'cat' } },
  },
  schools: {
    physical: ['#3a3a40', '#6a6a74', '#9aa0aa', '#c8ccd4', '#e8eaee', '#ffffff'],
    holy: ['#6a4a10', '#a8781a', '#e8b84a', '#ffd36b', '#fff0b0', '#ffffff'],
    frost: ['#123a5a', '#1e6a9a', '#3fa0d8', '#7cd0f0', '#c0ecff', '#ffffff'],
    fire: ['#5a1a0a', '#a8301a', '#e8641e', '#ffa030', '#ffd870', '#fff8d0'],
    shadow: ['#1a0a2a', '#3a1a5a', '#6a3aa0', '#9a6ad8', '#c8a8f0', '#f0e0ff'],
    nature: ['#0e3a14', '#1e6a24', '#3aa03a', '#7ad04a', '#bdf08a', '#f0ffd8'],
    arcane: ['#3a0a4a', '#7a1a8a', '#c84cff', '#e08aff', '#f4c8ff', '#ffffff'],
    // Lightning (the shaman's bolts): the genre files it under Nature, but it flashes blue and white.
    storm: ['#0a1640', '#1a3a8a', '#2f6ad8', '#6aa8ff', '#bcdcff', '#ffffff'],
  },
  /*
   * The glyphs base.json's class `hero.icon` and `restAbility.icon` name, which nothing shows any more (the classes
   * show the client's class icons, the rest its spell icon): kept while base.json names them (issue #153). Every mark a
   * window shows is the client's, client.json's `ui` (the roles, the coins, the finder's lock and eye, the stars…).
   */
  ui: {
    palette: { W: '#ffffff', M: '#d8dde6', g: '#e8b84a', h: '#7a4f2a', Y: '#ffd36b', y: '#c99a2e', R: '#e0564a', L: '#7ad06a' },
    bitmaps: {
      sword: ['.....MM', '....MMM', '...MMM.', 'g.MMM..', '.gMM...', '.hg.g..', 'h......'],
      hammer: ['.MMMMM.', '.MWMMM.', '.MMMMM.', '...h...', '...h...', '...h...', '..hhh..'],
      arrow: ['....MMM', '.....MM', '....h.M', '...h...', '..h....', 'gh.....', 'gg.....'],
      dagger: ['.......', '.....M.', '....MM.', '.g.MM..', '..gM...', '.hg.g..', 'h......'],
      sun: ['Y..Y..Y', '.Y.Y.Y.', '..YYY..', 'YYYWYYY', '..YYY..', '.Y.Y.Y.', 'Y..Y..Y'],
      bolt: ['....Y..', '...Y...', '..YY...', '.YYYYY.', '...YY..', '...Y...', '..Y....'],
      flame: ['...R...', '..RR...', '..RYR..', '.RYYR..', '.RYYYR.', 'RYYWYYR', '.RRRRR.'],
      leaf: ['....LL.', '...LLL.', '..LLLL.', '.LLLL..', 'LLLL...', '.h.....', 'h......'],
      coin: ['..YYY..', '.YyyyY.', 'YyYYYyY', 'YyYyYyY', 'YyYYYyY', '.YyyyY.', '..YYY..'],
    },
  },
  // The roles' dimmed variants (an unchecked or impossible role): the client's role picture, greyed (assets/index.ts).
  // The dungeon map's cleared boss: its skull, greyed.
  uiOff: { tankOff: 'tank', healOff: 'heal', dpsOff: 'dps', mapSkullOff: 'mapSkull' },
  // By dungeon theme id (world.json's `theme`, picked by the importer from what its elites are).
  themes: {
    braise: { rock: ['#140c0a', '#1c110d', '#0d0807'], wall: '#6a3a24', floor: ['#3a2a22', '#45322a', '#2f221b'], acc: '#ff7a2a', decor: 'embers' },
    ronces: { rock: ['#0d120b', '#141b10', '#090d08'], wall: '#4d5a34', floor: ['#2f3a26', '#38452d', '#28321f'], acc: '#8ab04a' },
    galeries: { rock: ['#120f0d', '#18140f', '#0c0a08'], wall: '#5c4c3c', floor: ['#3a3027', '#463a2e', '#30271f'], acc: '#ffd36b', decor: 'lamps' },
    abysses: { rock: ['#0a1114', '#0e181c', '#070c0e'], wall: '#2f5560', floor: ['#22343a', '#2a4048', '#1c2b30'], acc: '#4bb0d0', decor: 'water' },
    bastion: { rock: ['#0f1013', '#15161a', '#0a0b0d'], wall: '#5a5e68', floor: ['#34363c', '#3e4048', '#2c2e33'], acc: '#c8d0e0' },
    usine: { rock: ['#100e0c', '#171410', '#0b0a08'], wall: '#6a5a40', floor: ['#3a3530', '#454038', '#2f2b27'], acc: '#e8b84a', decor: 'lamps' },
    terriers: { rock: ['#100c08', '#16110b', '#0b0806'], wall: '#5a4a30', floor: ['#3a2f22', '#45382a', '#30261b'], acc: '#9b7b4a' },
  },
};
