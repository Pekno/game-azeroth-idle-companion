import { spellIconCanvas } from '../assets/index.ts';
import type { School } from '../assets/types.ts';
import type { Pose } from './body.ts';
import type { Area, Aura, Bolt, Fighter, FightFrame, Flash, Link } from './combat.ts';
import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import { H, W } from './stage.ts';
import { castPoint, HAND_POINTS, type HandTable } from './hand-points.ts';
import type { FxFrame, FxInstance, FxModule, FxOptions } from './pixelfx/api.ts';
import * as amplifyCurse from './pixelfx/fx/classic/amplify-curse.js';
import * as arcanePower from './pixelfx/fx/classic/arcane-power.js';
import * as arcanePowerLoop from './pixelfx/fx/classic/arcane-power-loop.js';
import * as amplifyMagic from './pixelfx/fx/classic/amplify-magic.js';
import * as arcaneExplosion from './pixelfx/fx/classic/arcane-explosion.js';
import * as arcaneHit from './pixelfx/fx/classic/arcane-hit.js';
import * as arrow from './pixelfx/fx/classic/arrow.js';
import * as aspect from './pixelfx/fx/classic/aspect.js';
// Hunter (shots): the client's arcane, Multi-Shot and Tranquilizing Shot missiles and impacts, Scatter Shot's fireball (the mage's, from the client's own model) and fire blast, the daze and the confusion, Volley.
import * as arcaneShot from './pixelfx/fx/classic/arcane-shot.js';
import * as blindingShot from './pixelfx/fx/classic/blinding-shot.js';
import * as blindingShotHit from './pixelfx/fx/classic/blinding-shot-hit.js';
import * as confusedLoop from './pixelfx/fx/classic/confused-loop.js';
import * as dazeLoop from './pixelfx/fx/classic/daze-loop.js';
import * as scatterBall from './pixelfx/fx/classic/fireball.js';
import * as fireblastHit from './pixelfx/fx/classic/fireblast-hit.js';
import * as multishot from './pixelfx/fx/classic/multishot.js';
import * as multishotHit from './pixelfx/fx/classic/multishot-hit.js';
import * as volley from './pixelfx/fx/classic/volley.js';
import * as backstabCast from './pixelfx/fx/classic/backstab-cast.js';
import * as backstabHit from './pixelfx/fx/classic/backstab-hit.js';
import * as befuddle from './pixelfx/fx/classic/befuddle.js';
import * as battleShout from './pixelfx/fx/classic/battle-shout.js';
import * as battleStance from './pixelfx/fx/classic/battle-stance.js';
import * as beastRage from './pixelfx/fx/classic/beast-rage.js';
import * as berserkerStance from './pixelfx/fx/classic/berserker-stance.js';
import * as blastHit from './pixelfx/fx/classic/blast-hit.js';
import * as blastWave from './pixelfx/fx/classic/blast-wave.js';
import * as bleed from './pixelfx/fx/classic/bleed.js';
import * as bleedLoop from './pixelfx/fx/classic/bleed-loop.js';
import * as blessingBubble from './pixelfx/fx/classic/blessing-bubble.js';
import * as blessingLogo from './pixelfx/fx/classic/blessing-logo.js';
import * as blessingRune from './pixelfx/fx/classic/blessing-rune.js';
import * as bloodlustHand from './pixelfx/fx/classic/bloodlust-hand.js';
import * as bloodyExplosion from './pixelfx/fx/classic/bloody-explosion.js';
import * as bloodlustHandLoop from './pixelfx/fx/classic/bloodlust-hand-loop.js';
import * as blizzard from './pixelfx/fx/classic/blizzard.js';
import * as blizzardHit from './pixelfx/fx/classic/blizzard-hit.js';
import * as boltImpact from './pixelfx/fx/classic/bolt-impact.js';
import * as buff from './pixelfx/fx/classic/buff.js';
import * as bullet from './pixelfx/fx/classic/bullet.js';
import * as castHand from './pixelfx/fx/classic/cast-hand.js';
import * as chainHeal from './pixelfx/fx/classic/chain-heal.js';
import * as chainHealBase from './pixelfx/fx/classic/chain-heal-base.js';
import * as chainLightning from './pixelfx/fx/classic/chain-lightning.js';
import * as channelBeam from './pixelfx/fx/classic/channel-beam.js';
import * as channelGlow from './pixelfx/fx/classic/channel-glow.js';
import * as cheapShotHit from './pixelfx/fx/classic/cheap-shot-hit.js';
import * as coldBlood from './pixelfx/fx/classic/cold-blood.js';
import * as coldBloodLoop from './pixelfx/fx/classic/cold-blood-loop.js';
import * as chargeTrail from './pixelfx/fx/classic/charge-trail.js';
import * as cleaveCast from './pixelfx/fx/classic/cleave-cast.js';
import * as cleaveHit from './pixelfx/fx/classic/cleave-hit.js';
import * as coldSnap from './pixelfx/fx/classic/cold-snap.js';
import * as combustion from './pixelfx/fx/classic/combustion.js';
import * as cone from './pixelfx/fx/classic/cone.js';
import * as consecration from './pixelfx/fx/classic/consecration.js';
import * as consecrationCast from './pixelfx/fx/classic/consecration-cast.js';
import * as corruption from './pixelfx/fx/classic/corruption.js';
import * as corruptionLoop from './pixelfx/fx/classic/corruption-loop.js';
import * as conjureFlash from './pixelfx/fx/classic/conjure-flash.js';
import * as conjureHand from './pixelfx/fx/classic/conjure-hand.js';
import * as counterspell from './pixelfx/fx/classic/counterspell.js';
import * as cyclone from './pixelfx/fx/classic/cyclone.js';
import * as curse from './pixelfx/fx/classic/curse.js';
import * as curseElements from './pixelfx/fx/classic/curse-elements.js';
import * as curseLoop from './pixelfx/fx/classic/curse-loop.js';
import * as curseSkull from './pixelfx/fx/classic/curse-skull.js';
import * as darkPact from './pixelfx/fx/classic/dark-pact.js';
import * as deathcoil from './pixelfx/fx/classic/deathcoil.js';
import * as deathcoilHit from './pixelfx/fx/classic/deathcoil-hit.js';
import * as demonSkin from './pixelfx/fx/classic/demon-skin.js';
import * as divineFavor from './pixelfx/fx/classic/divine-favor.js';
import * as divineFavorCast from './pixelfx/fx/classic/divine-favor-cast.js';
import * as divineFavorHand from './pixelfx/fx/classic/divine-favor-hand.js';
import * as divineSpirit from './pixelfx/fx/classic/divine-spirit.js';
import * as deathWishHand from './pixelfx/fx/classic/death-wish-hand.js';
import * as deathWishHandLoop from './pixelfx/fx/classic/death-wish-hand-loop.js';
import * as decisiveStrike from './pixelfx/fx/classic/decisive-strike.js';
import * as defensiveStance from './pixelfx/fx/classic/defensive-stance.js';
import * as demoShout from './pixelfx/fx/classic/demo-shout.js';
import * as demoShoutHead from './pixelfx/fx/classic/demo-shout-head.js';
import * as deterrence from './pixelfx/fx/classic/deterrence.js';
import * as deterrenceLoop from './pixelfx/fx/classic/deterrence-loop.js';
import * as disarmHit from './pixelfx/fx/classic/disarm-hit.js';
import * as dampenMagic from './pixelfx/fx/classic/dampen-magic.js';
import * as dot from './pixelfx/fx/classic/dot.js';
import * as dotLoop from './pixelfx/fx/classic/dot-loop.js';
import * as drain from './pixelfx/fx/classic/drain.js';
import * as fade from './pixelfx/fx/classic/fade.js';
import * as fear from './pixelfx/fx/classic/fear.js';
import * as fearLoop from './pixelfx/fx/classic/fear-loop.js';
import * as fireHand from './pixelfx/fx/classic/fire-hand.js';
import * as fireHandCast from './pixelfx/fx/classic/fire-hand-cast.js';
import * as fireImpact from './pixelfx/fx/classic/fire-impact.js';
import * as fortitude from './pixelfx/fx/classic/fortitude.js';
import * as funnel from './pixelfx/fx/classic/funnel.js';
import * as eviscerateHand from './pixelfx/fx/classic/eviscerate-hand.js';
import * as eviscerateHit from './pixelfx/fx/classic/eviscerate-hit.js';
import * as exposeArmor from './pixelfx/fx/classic/expose-armor.js';
import * as feint from './pixelfx/fx/classic/feint.js';
import * as ghostlyStrike from './pixelfx/fx/classic/ghostly-strike.js';
import * as gougeHand from './pixelfx/fx/classic/gouge-hand.js';
import * as fireNova from './pixelfx/fx/classic/fire-nova.js';
import * as fireNovaHit from './pixelfx/fx/classic/fire-nova-hit.js';
import * as immolateBurst from './pixelfx/fx/classic/immolate.js';
import * as earthShock from './pixelfx/fx/classic/earth-shock.js';
import * as flameShockHit from './pixelfx/fx/classic/flame-shock-hit.js';
import * as dustLand from './pixelfx/fx/classic/dust-land.js';
import * as flamestrike from './pixelfx/fx/classic/flamestrike.js';
import * as groundBurst from './pixelfx/fx/classic/ground-burst.js';
import * as hammerJusticeCast from './pixelfx/fx/classic/hammer-justice-cast.js';
import * as hammerJusticeHit from './pixelfx/fx/classic/hammer-justice-hit.js';
import * as hammerWrath from './pixelfx/fx/classic/hammer-wrath.js';
import * as hearthCast from './pixelfx/fx/classic/hearth-cast.js';
import * as hearthIn from './pixelfx/fx/classic/hearth-in.js';
import * as hearthOut from './pixelfx/fx/classic/hearth-out.js';
import * as holyHand from './pixelfx/fx/classic/holy-hand.js';
import * as holyFireHit from './pixelfx/fx/classic/holy-fire-hit.js';
import * as holyFirePillar from './pixelfx/fx/classic/holy-fire-pillar.js';
import * as holyHeal from './pixelfx/fx/classic/holy-heal.js';
import * as holyImpact from './pixelfx/fx/classic/holy-impact.js';
import * as holyLight from './pixelfx/fx/classic/holy-light.js';
import * as holyShield from './pixelfx/fx/classic/holy-shield.js';
import * as holyNova from './pixelfx/fx/classic/holy-nova.js';
import * as holyPrecastBase from './pixelfx/fx/classic/holy-precast-base.js';
import * as hot from './pixelfx/fx/classic/hot.js';
import * as hotLoop from './pixelfx/fx/classic/hot-loop.js';
import * as immolate from './pixelfx/fx/classic/immolate.js';
import * as immolateLoop from './pixelfx/fx/classic/immolate-loop.js';
import * as iceHand from './pixelfx/fx/classic/ice-hand.js';
import * as howlHead from './pixelfx/fx/classic/howl-head.js';
import * as intellect from './pixelfx/fx/classic/intellect.js';
import * as interrupt from './pixelfx/fx/classic/interrupt.js';
import * as judgement from './pixelfx/fx/classic/judgement.js';
import * as layOnHands from './pixelfx/fx/classic/lay-on-hands.js';
import * as kickBoot from './pixelfx/fx/classic/kick-boot.js';
import * as kidneyShotCast from './pixelfx/fx/classic/kidney-shot-cast.js';
import * as lastStand from './pixelfx/fx/classic/last-stand.js';
import * as lastStandLoop from './pixelfx/fx/classic/last-stand-loop.js';
import * as leech from './pixelfx/fx/classic/leech.js';
import * as levelUp from './pixelfx/fx/classic/level-up.js';
import * as intimidatingShout from './pixelfx/fx/classic/intimidating-shout.js';
import * as lifeTap from './pixelfx/fx/classic/life-tap.js';
import * as manaBurn from './pixelfx/fx/classic/mana-burn.js';
import * as lightningFlash from './pixelfx/fx/classic/lightning-flash.js';
import * as lightningHand from './pixelfx/fx/classic/lightning-hand.js';
import * as lightningHit from './pixelfx/fx/classic/lightning-hit.js';
import * as lightningMissile from './pixelfx/fx/classic/lightning-missile.js';
import * as lightningShield from './pixelfx/fx/classic/lightning-shield.js';
import * as lightningShieldLoop from './pixelfx/fx/classic/lightning-shield-loop.js';
import * as maimHit from './pixelfx/fx/classic/maim-hit.js';
import * as mark from './pixelfx/fx/classic/mark.js';
import * as markLoop from './pixelfx/fx/classic/mark-loop.js';
import * as missiles from './pixelfx/fx/classic/missiles.js';
import * as moonfire from './pixelfx/fx/classic/moonfire.js';
import * as natureHand from './pixelfx/fx/classic/nature-hand.js';
import * as natureRings from './pixelfx/fx/classic/nature-rings.js';
import * as nova from './pixelfx/fx/classic/nova.js';
import * as paladinAura from './pixelfx/fx/classic/paladin-aura.js';
import * as paladinAuraLoop from './pixelfx/fx/classic/paladin-aura-loop.js';
import * as partyHeal from './pixelfx/fx/classic/party-heal.js';
import * as powerWordShield from './pixelfx/fx/classic/power-word-shield.js';
import * as prayerOfHealing from './pixelfx/fx/classic/prayer-of-healing.js';
import * as prayerOfHealingHit from './pixelfx/fx/classic/prayer-of-healing-hit.js';
import * as priestHeal from './pixelfx/fx/classic/priest-heal.js';
import * as poisonCoat from './pixelfx/fx/classic/poison-coat.js';
import * as presenceOfMind from './pixelfx/fx/classic/presence-of-mind.js';
import * as presenceOfMindLoop from './pixelfx/fx/classic/presence-of-mind-loop.js';
import * as polymorph from './pixelfx/fx/classic/polymorph.js';
import * as rain from './pixelfx/fx/classic/rain.js';
import * as rainOfFire from './pixelfx/fx/classic/rain-of-fire.js';
import * as repentance from './pixelfx/fx/classic/repentance.js';
import * as repentanceLoop from './pixelfx/fx/classic/repentance-loop.js';
import * as renewChest from './pixelfx/fx/classic/renew-chest.js';
import * as renewLoop from './pixelfx/fx/classic/renew-loop.js';
import * as restoration from './pixelfx/fx/classic/restoration.js';
import * as rockbiterOrbit from './pixelfx/fx/classic/rockbiter-orbit.js';
import * as rez from './pixelfx/fx/classic/rez.js';
import * as scorchHit from './pixelfx/fx/classic/scorch-hit.js';
import * as sealCrown from './pixelfx/fx/classic/seal-crown.js';
import * as sealStrike from './pixelfx/fx/classic/seal-strike.js';
import * as shadowburn from './pixelfx/fx/classic/shadowburn.js';
import * as shadowHand from './pixelfx/fx/classic/shadow-hand.js';
import * as shadowWordPain from './pixelfx/fx/classic/shadow-word-pain.js';
import * as shadowformLoop from './pixelfx/fx/classic/shadowform-loop.js';
import * as riposte from './pixelfx/fx/classic/riposte.js';
import * as sapCast from './pixelfx/fx/classic/sap-cast.js';
import * as shield from './pixelfx/fx/classic/shield.js';
import * as shieldBashHit from './pixelfx/fx/classic/shield-bash-hit.js';
import * as shieldBlock from './pixelfx/fx/classic/shield-block.js';
import * as shieldWall from './pixelfx/fx/classic/shield-wall.js';
import * as shotHit from './pixelfx/fx/classic/shot-hit.js';
import * as silenceLoop from './pixelfx/fx/classic/silence-loop.js';
import * as sinisterStrike from './pixelfx/fx/classic/sinister-strike.js';
import * as slamHit from './pixelfx/fx/classic/slam-hit.js';
import * as slash from './pixelfx/fx/classic/slash.js';
import * as smiteHit from './pixelfx/fx/classic/smite-hit.js';
import * as soulfire from './pixelfx/fx/classic/soulfire.js';
import * as soulfireHit from './pixelfx/fx/classic/soulfire-hit.js';
import * as sliceAndDiceLoop from './pixelfx/fx/classic/slice-and-dice-loop.js';
import * as slowGround from './pixelfx/fx/classic/slow-ground.js';
import * as stun from './pixelfx/fx/classic/stun.js';
import * as stunLoop from './pixelfx/fx/classic/stun-loop.js';
import * as stunSwirl from './pixelfx/fx/classic/stun-swirl.js';
import * as vampiricEmbrace from './pixelfx/fx/classic/vampiric-embrace.js';
import * as totemAura from './pixelfx/fx/classic/totem-aura.js';
import * as ward from './pixelfx/fx/classic/ward.js';
import * as sunderHit from './pixelfx/fx/classic/sunder-hit.js';
import * as tauntHead from './pixelfx/fx/classic/taunt-head.js';
import * as thunderclap from './pixelfx/fx/classic/thunderclap.js';
import * as thunderclapSpark from './pixelfx/fx/classic/thunderclap-spark.js';
import * as weaponHit from './pixelfx/fx/classic/weapon-hit.js';
import * as whirlwind from './pixelfx/fx/classic/whirlwind.js';
import * as balanceCastHand from './pixelfx/fx/classic/balance-cast-hand.js';
import * as bloodyBurst from './pixelfx/fx/classic/bloody-burst.js';
import * as clawStrike from './pixelfx/fx/classic/claw-strike.js';
import * as enrage from './pixelfx/fx/classic/enrage.js';
import * as enrageLoop from './pixelfx/fx/classic/enrage-loop.js';
import * as faerieFire from './pixelfx/fx/classic/faerie-fire.js';
import * as faerieFireLoop from './pixelfx/fx/classic/faerie-fire-loop.js';
import * as ferociousBite from './pixelfx/fx/classic/ferocious-bite.js';
import * as growl from './pixelfx/fx/classic/growl.js';
import * as insectSwarmLoop from './pixelfx/fx/classic/insect-swarm-loop.js';
import * as markWild from './pixelfx/fx/classic/mark-wild.js';
import * as maul from './pixelfx/fx/classic/maul.js';
import * as moonbeam from './pixelfx/fx/classic/moonbeam.js';
import * as naturePrecast from './pixelfx/fx/classic/nature-precast.js';
import * as naturesSwiftness from './pixelfx/fx/classic/natures-swiftness.js';
import * as rake from './pixelfx/fx/classic/rake.js';
import * as rejuvenation from './pixelfx/fx/classic/rejuvenation.js';
import * as rejuvenationLoop from './pixelfx/fx/classic/rejuvenation-loop.js';
import * as roar from './pixelfx/fx/classic/roar.js';
import * as roarHit from './pixelfx/fx/classic/roar-hit.js';
import * as slowRoot from './pixelfx/fx/classic/slow-root.js';
import * as slowRootLoop from './pixelfx/fx/classic/slow-root-loop.js';
import * as webRoot from './pixelfx/fx/classic/web-root.js';
import * as schoolRoot from './pixelfx/fx/classic/school-root.js';
import * as starfall from './pixelfx/fx/classic/starfall.js';
import * as innervate from './pixelfx/fx/classic/innervate.js';
import * as swipe from './pixelfx/fx/classic/swipe.js';
import * as thorns from './pixelfx/fx/classic/thorns.js';
import * as thornsLoop from './pixelfx/fx/classic/thorns-loop.js';
import * as tigersFury from './pixelfx/fx/classic/tigers-fury.js';
import * as tigersFuryLoop from './pixelfx/fx/classic/tigers-fury-loop.js';
import * as tranquility from './pixelfx/fx/classic/tranquility.js';
import * as tranquilityHit from './pixelfx/fx/classic/tranquility-hit.js';
import * as wrath from './pixelfx/fx/classic/wrath.js';
import * as wrathHand from './pixelfx/fx/classic/wrath-hand.js';
import * as wrathHit from './pixelfx/fx/classic/wrath-hit.js';
import * as whirlwindSpin from './pixelfx/fx/classic/whirlwind-spin.js';
// Hunter (stings), each the client's own model: the poison and scorpid missiles, Serpent Sting's burst and held cloud, Scorpid Sting's violet gathering, Wyvern Sting's
// sleeping Zs, Hunter's Mark's sights and arrow, Counterattack's rings.
import * as bestowDisease from './pixelfx/fx/classic/bestow-disease.js';
import * as bestowDiseaseLoop from './pixelfx/fx/classic/bestow-disease-loop.js';
import * as corruptionBase from './pixelfx/fx/classic/corruption-base.js';
import * as huntersMark from './pixelfx/fx/classic/hunters-mark.js';
import * as huntersMarkLoop from './pixelfx/fx/classic/hunters-mark-loop.js';
import * as sleepLoop from './pixelfx/fx/classic/sleep-loop.js';
import * as slowingStrike from './pixelfx/fx/classic/slowing-strike.js';
import * as stingMissile from './pixelfx/fx/classic/sting-missile.js';
import { PHYS, RAGE, STEEL } from './pixelfx/fx/classic/_blows.js';
import { SCHOOL } from './pixelfx/fx/classic/_lib.js';
import * as fireball from './pixelfx/fx/fire/fireball.js';
import * as frostNova from './pixelfx/fx/classic/frost-nova.js';
import * as frozen from './pixelfx/fx/classic/frozen.js';
import * as iceBarrier from './pixelfx/fx/classic/ice-barrier.js';
import * as iceBlock from './pixelfx/fx/classic/ice-block.js';
import * as iceShatter from './pixelfx/fx/classic/ice-shatter.js';
import * as gather from './pixelfx/fx/classic/gather.js';
import * as frostArmor from './pixelfx/fx/classic/frost-armor.js';
import * as frostbolt from './pixelfx/fx/classic/frostbolt.js';
import * as frostHit from './pixelfx/fx/classic/frost-hit.js';
import * as mageArmor from './pixelfx/fx/classic/mage-armor.js';
import * as manaShield from './pixelfx/fx/classic/mana-shield.js';
import * as fireBlastHit from './pixelfx/fx/classic/fire-blast-hit.js';
import * as fireballHit from './pixelfx/fx/classic/fireball-hit.js';
import * as fireballMissile from './pixelfx/fx/classic/fireball.js';
import * as pyroblast from './pixelfx/fx/classic/pyroblast.js';
import { arcaneBurst, blastWave as blastBurst, BLESSING_LOOKS, heldBuff, heldShell, iceStorm, type Aspect, type BoltShape, type CastHand, type SpellFx, type Stance } from './spell-fx.ts';

/*
 * The spells' drawings, all of them: pixelfx effects (src/render/pixelfx, vendored from the pixelfx library: tools/sync-pixelfx.ts).
 * The director reads a fight frame (render/combat.ts: who is casting at which hand, what flies, what links two bodies, what
 * pops on a body, what covers the ground) and starts effects that then live their own time: each is a one-shot, or a loop held
 * while its source is in the frame, that runs on whatever the choreography does next. Families × schools, as decided on
 * 2026-11-01 (one drawing per family, the school's ramp for its colors) and the skill's client icon pops where it always did.
 * Nothing else draws a spell: every family below has its effect, the old pixel drawings are gone.
 *
 *   - the precast at a caster's hand (cast-hand, a style by school; the shadow school's the client's own, shadow-hand; a paladin's and a
 *     priest's holy casts the client's gold ribbons, holy-hand, in the weight \`hand\` says, a priest's high one with a ring at the feet for
 *     the nova and Power Infusion, Holy Fire the fire hand, Divine Favor, Inner Focus and Fade the magic rings, the last released as the pose
 *     ends: \`SpellFx.hand\`), a loop held through the cast and heal poses;
 *   - slash: a swing's smear in front of the striker (slash: steel and short for the plain swing, edged in the school for an
 *     ability; a monster's faces left) and the blow on the struck body (weapon-hit, heavier on a crit or an ability), a bleed
 *     flowing on the target (bleed); shot: an arrow (trail for an ability), a bullet or Hammer of Wrath's lightning hammer (hammer-wrath)
 *     along the game's path, shot-hit where it lands (the hammer: the uber holy impact); a missile: the library's fireball in the school's 9-step ramp, its tail cut at the hand it left,
 *     a burst where it lands (bolt-impact), a frost one the client's own (frostbolt: a spinning ice shard trailing mist, streaks
 *     and snow; frost-hit where it lands), a fire one the client's molten ball (fireball, Pyroblast's the big one, pyroblast; a molten
 *     blast where it lands, fireball-hit; Soul Fire keeps the warlock's rock), the shaman's lightning ball with its ribbons winding round it
 *     (lightning-missile, lightning-hit where it lands), Arcane Missiles a volley of three each tick in the client's violet, the outer two
 *     bowing out and closing in on the middle one (missiles); a leech's life flying back to the hand (leech);
 *   - a direct strike: started on its target as the spell leaves the hand (the release flash carries the target), so the blow
 *     lands on the choreography's lag. A fire one with no burn is the client's scorch when cast (scorch-hit) or its fire hit when
 *     instant (fire-blast-hit: Fire Blast). A holy one strikes with its light (judgement, no hammer), Judgement itself (the \`judgement\`
 *     look of render/spell-fx.ts) with the client's low holy star on the target's chest and a smaller one on the paladin's
 *     (holy-impact), a taunt a red flash (taunt), the others burst like a missile's landing (the priest's: Smite's gold
 *     star, Mind Blast Shadowburn's head fire, Mana Burn's violet flames; Holy Fire's flames and holy star come from the sky link); an
 *     interrupt's star (interrupt; an arcane interrupt, Counterspell, is the client's green rune rings round the caster it cuts, counterspell); a seal's, an imbue's or a damage shield's proc a small burst (Seal of Command's own strike: seal-strike on both chests);
 *   - a debuff by its \`mark\` (render/spell-fx.ts): curse (the warlock's four, by line, the client's skull or little storm cloud
 *     over the head: curse-skull, curse-elements), stun (the client's stun swirl over the head for as long as it lasts, no landing
 *     of its own: stun-swirl; Hammer of Justice's cast at the feet and hit on the chest first), control (a sleep, a banish:
 *     the stars), a transform (Polymorph, Hex: the scene draws the creature it names, the client's smoke hides each change, polymorph; no mark), incapacitate (Repentance: repentance, repentance-loop), a fear (the client's skull and rune circle, a shout's too: fear,
 *     fear-loop), a silence (the held breath: silence-loop), a damage over time (dot: shadow, fire or poison; Corruption's and Siphon
 *     Life's plague by line, Shadow Word: Pain's burst), a sigil, a flicker (Vampiric Embrace's sunburst), cracks (mark); the column from the
 *     sky (moonfire); chain lightning one hop a body (chain-lightning);
 *   - the frost states that last on a body (held from an aura's gain to its fade): the caster in Ice Block's boulder (ice-block, the
 *     client's own mesh; when it ends the boulder bursts into its facets, ice-shatter) and a body rooted by frost in a crown of ice lumps
 *     at its feet (frozen: Frost Nova, Chains of Ice, Frostbite, a monster's Frost Nova);
 *   - heals: a direct one on the body, no beam (holy-heal; Holy Light's shower and Lay on Hands' orbs by line, the priest's four a tier
 *     of priest-heal each), a chain one hop a body (chain-heal), a party's on each member (party-heal; Prayer of Healing's sunburst on its
 *     caster and shower on each member); a heal over time (hot; Renew's ripples and held shimmer) and an absorb's bubble (shield; Power
 *     Word: Shield's held gold one; Ice Barrier's dome and Mana Shield's bubble held, a school's Ward the client's swirl, ward), a buff on its receiver (buff; the paladin's: a blessing's rune pillar, a seal's crown, an aura's runes
 *     at each member's feet and held under the bearer, Holy Shield's burst at the shield, Divine Favor's focusing; Blessing of Protection
 *     holds its bubble; the priest's own: Fortitude, Divine Spirit, Inner Fire's crown, Power Infusion's blue light held, Inner Focus's
 *     rings held at the hand, Fade, Shadowform's held flames; the mage's: Arcane Intellect's eye, intellect, Frost Armor's frosted shield,
 *     frost-armor, Mage Armor's violet rune shield, mage-armor, the utility lines), a held self channel (channel-glow; Evocation's is the
 *     client's water cyclone, cyclone);
 *   - channels: a drain (the client's funnel, from the target to the hand, green for life, blue for mana, violet for a soul), a flay
 *     (drain, to the target; the shadow school's, Mind Flay, the funnel's blue rope), a gift (channel-beam; the funnel again when it costs the giver's life: Health Funnel); an area
 *     channel (rain: shards, fire, arrows or motes by school; a fire one is Rain of Fire's meteors), a one-shot area (ground-burst: a column, a glow;
 *     a holy glow, Consecration's, is the client's cast at the feet and cracked floor; a fire one the client's Flamestrike, flamestrike);
 *   - novas: Frost Nova (the client's: three shockwave rings turning out over the floor, a few small crystals, frost-nova; the ice
 *     that stays on each body it roots is the lasting `frozen`, above), Blast Wave (blast-wave, blast-hit on each body), the Whirlwind (whirlwind), Psychic Scream's three rings on the floor
 *     (intimidating-shout), Holy Nova's dome (holy-nova, a holy-shield flash on each body struck), a shout (nova \`shout\`: the
 *     school's light rises off the caster), the arcane (Arcane Explosion's violet dome, arcane-explosion, and arcane-hit on each body), the shock (physical, storm and nature damage: Thunder Clap); a frontal
 *     cone of a school of magic (cone: Cone of Cold in the client's own colours with its flakes, a breath in its school's ramp),
 *     poured from the caster's hand toward the other side, reaching a little past the front body.
 *   - the druid's, the client's own (docs/ui/fx-and-scenes.md): the nature school's hand and its release, a nature heal's butterflies
 *     (restoration) and heal over time's helix (rejuvenation, held), Wrath's ball (by line), Moonfire's moonbeam and Starfire's falling stars, the
 *     buffs and debuffs by their \`look\` (render/spell-fx.ts: the paw, the thorns, Faerie Fire, the swarm, Tranquility's field…), the feral
 *     strokes and their blood, the stun's swirl, Growl, the Roar and its marks.
 *   - the rogue's lines (render/spell-fx.ts \`look\` by line, \`hold\`): each plays the client's own models, on its caster as it is cast (\`releasedBy\`:
 *     a hand or the feet), on the chest its blow strikes (\`hitBy\`, in place of weapon-hit), on the target as its aura lands when it has no blow
 *     (\`landedBy\`), on the caster as a buff lands (\`buffOn\`) and while its aura lasts (\`lastingLoop\`: the bleeds, Gouge's befuddle,
 *     Adrenaline Rush's ring, Cold Blood's hand; the stuns hold the swirl every stun holds); the poisons hold their flasks at the hand through the cast (\`precastFx\`);
 * The level-up (level-up on the hero, which turns white an instant after it starts), the hearthstone (hearth-cast looped while the
 * character casts, hearth-out at the jump, hearth-in on arrival, the body hiding a moment into them) and the rez glow on a body
 * lying down are the scenes' to ask for.
 *
 * Time: the effects live in real ms, like the level-up always did, at the game's speed up to ×2 (\`fxRate\`; 0 when the game
 * is frozen), and a hitstop holds them with the frame. The record the choreography skips on a long jump has no element in
 * the frame, so nothing starts for it. At most CAP effects live at once (the oldest one-shots go first).
 *
 * Drawing: each layer (\`back\`: behind the bodies, \`front\`: over them) is painted into a W×H (the scene's size) pixelfx frame, then
 * composited over the canvas's own pixels (color opaque, light added), through getImageData: the juice's shake (the transform
 * on the context) is read and the frame offset by it, so the effects shake with the scene.
 */

/** The most effects alive at once. */
const CAP = 48;
/** An effect started on a body that lasts longer than this (ms) is anchored to the body; a shorter one keeps the spot it started on. */
export const ANCHOR_MS = 600;
/** A point on a body (canvas px): what a flash's effects are placed on. */
type Anchor = readonly [number, number];
/** How long into hearth-out the character's body is hidden (real fx ms): the flash covers the jump. */
const GONE_MS = 120;
/** A scene not drawn for this long (real ms) starts afresh: nothing is left half played from before. */
const STALE_MS = 400;
/** A spawn this soon after another on the same target is the same blow (fx ms). */
const SAME_BLOW_MS = 800;
/** The plain swing's smear is gone by now (ms): the effect itself draws nothing after about 0.26 s. */
const PLAIN_SLASH_MS = 300;
/**
 * How far a cone runs from the hand (px), whatever stands there: the front monster and its melee clump at the game's own gap
 * (52 px from a caster's place), as the sim's cone reaches them (sim/combat/area.ts); a body farther off is left short of it.
 */
export const CONE_REACH = 84;
/**
 * The pixelfx default for where a hand is from the feet (px: ahead, then up as negative), for the effects that do not know the caster's
 * race (the road aspect, the auras held at the hand, the weapon releases). The precast reads each race's own point (hand-points.ts).
 */
const HAND: readonly [number, number] = [9, -12];
/** How long Blade Flurry's gathering hand (a loop in pixelfx) is held at its cast (fx ms). */
const FLURRY_HAND_MS = 700;

/** A Shadow Bolt is the Coil's missile and impact in the client's own violet: a smaller skull in a dark orb, the hit's flash and streaks pale violet. */
const SHADOW_BOLT: FxOptions = { look: 'bolt', palette: deathcoil.BOLT, accent: '#6a2be0', size: 0.7 };
// Shadow Bolt's hit wraps round the body (two ribbons winding up it) instead of bursting beside it, and lands on the body's middle (WRAP_REACH px past where the bolt stops).
const SHADOW_BOLT_HIT: FxOptions = { palette: deathcoil.BOLT, heat: '#d6c4fb', accent: '#6a2be0', wrap: 1, h: 28 };
const WRAP_REACH = 4;
/** The Fireball's scale: the Frostbolt shard's size (Pyroblast stays the big one, the owner, 2026-11-25). */
const FIREBALL_SIZE = 0.7;
/** How high Hammer of Wrath's hammer is lobbed over the straight line to its target (px). */
const HAMMER_LOB = 20;
/** Searing Totem's Attack (a fire missile by a totem) is under half a Fireball's size: a spark, way smaller (the owner, 2026-11-25). */
const TOTEM_BOLT_SIZE = 0.3;
/** The share of the client's stars a Healing Stream or a Mana Spring puts on each body (the client's fountain is a crowd at this scale: the owner, 2026-11-25, fewer particles). */
const TOTEM_AMOUNT = 0.4;

/** The feral druid's strokes that have a smear of their own in front of the striker (a bite is a chest impact alone). */
/** How far from the striker's feet a paw may land on the body it strikes (px): the effect's own default is 34. */
const PAW_REACH_MIN = 14;
const PAW_REACH_MAX = 80;
const STROKES: ReadonlySet<string | undefined> = new Set(['claw', 'shred', 'ravage', 'rake', 'rip', 'swipe', 'maul']);
/** How far Fire Nova Totem's outer ring runs from the totem's foot (px): to the pack at the game's gap and a little past it. */
export const TOTEM_NOVA_REACH = 56;
/** The radius of Arcane Explosion's dome on the floor (px): wide round the caster, short of the pack at the game's 52 px gap. */
export const ARCANE_REACH = 38;
/** The radius of Frost Nova's first ring on the floor (px): as far as the library's nova went, short of the pack at the game's 52 px gap. */
export const FROST_NOVA_REACH = 34;
/** The radius of Blast Wave's disc on the floor (px): the same wide round the caster as the dome's, short of the pack at the game's 52 px gap. */
export const BLAST_REACH = 38;

/** The effects' clock rate at a game speed: ×1 and ×2 as played, never faster, 0 when the game is frozen. */
export const fxRate = (speed: number): number => Math.max(0, Math.min(speed, 2));

/* ---------- the schools' ramps ---------- */

/** The bolt's and the impact's 9-step ramps by school, dark to bright (the fire one is the library fireball's own). */
const RAMP9: Readonly<Record<School, readonly string[]>> = {
  fire: ['#4a1712', '#8a1f17', '#c9281f', '#f2561d', '#ff8a2a', '#ffc23d', '#ffe26b', '#fff3a6', '#ffffff'],
  shadow: ['#06030c', '#160a28', '#2e1450', '#4e2084', '#7434b8', '#9c5ce4', '#c49cf8', '#e8d6ff', '#ffffff'],
  frost: ['#0c1430', '#162c5c', '#1f4f94', '#2f7fcc', '#58b4ec', '#9bdcff', '#c8ecff', '#e8f8ff', '#ffffff'],
  arcane: ['#140a26', '#2b1252', '#481c88', '#7a3ac8', '#b070f0', '#dca8ff', '#f0d0ff', '#faf0ff', '#ffffff'],
  nature: ['#08200c', '#103a14', '#1d5e1e', '#33882a', '#58b23a', '#94dc5a', '#c4f090', '#e8ffd0', '#ffffff'],
  holy: ['#2a1c08', '#5a3e10', '#9a6c18', '#d8a428', '#ffd84a', '#fff09a', '#fff6c8', '#fffbe6', '#ffffff'],
  storm: ['#0a0f2e', '#172a78', '#2550d0', '#3f8cff', '#7cc8ff', '#b8e4ff', '#d8f2ff', '#e8f8ff', '#ffffff'],
  physical: ['#14141a', '#2e2e38', '#4a4a56', '#6e6e7c', '#9aa0aa', '#c8ccd4', '#e8eaee', '#f4f6f8', '#ffffff'],
};

/** The 9-step ramp of a school (the bolt and its burst). */
export const ramp9 = (s: School): readonly string[] => RAMP9[s] ?? RAMP9.arcane;

/** The 8-step ramp of a school (the other effects): the druid's arcane is moonlight, the physical school's the weapons' warm one. */
export const ramp8 = (s: School): readonly string[] => (s === 'arcane' ? SCHOOL.moon : s === 'physical' ? PHYS : (SCHOOL as Readonly<Record<string, string[]>>)[s] ?? SCHOOL.arcane);

/**
 * What the precast at the hand looks like by school (cast-hand's `style`). The arcane school's is the client's own magic precast
 * (magic_precast_hand.m2, which the client gives Polymorph, Counterspell, Arcane Explosion, Mage Armor, Mana Shield and the druid's
 * Starfire alike): violet rings pulsing out of the hand.
 */
const HAND_STYLE: Readonly<Record<School, string>> = { shadow: 'smoke', fire: 'flame', frost: 'frost', holy: 'sparkle', arcane: 'magic', nature: 'motes', storm: 'crackle', physical: 'motes' };

/** The precast style of a school. */
export const handStyle = (s: School): string => HAND_STYLE[s] ?? 'motes';

/** Wrath (by line, so a monster's Wrath too; the spits and poison bolts of the nature school keep the school's orb) is the client's lightning ball. */
export const isWrath = (fx: SpellFx): boolean => fx.family === 'bolt' && fx.look === 'wrath';

/** The key a caster's precast is held under: another key (another look, a poison after a spell, Chain Heal's holy hands) starts the new one, back to back. */
export const precastKey = (s: School, fx?: SpellFx): string =>
  fx && isWrath(fx) ? 'wrath' : fx?.look === 'moonfire' || fx?.look === 'starfire' ? 'magic' : fx?.look === 'poison' ? 'poison' : fx?.look === 'chainheal' ? 'chainheal' : s;

/** The schools whose precast at the hand is the client's own model (its own pixelfx effect), the others being cast-hand's style: fire (fire_precast_hand), frost (ice_precast_med_hand), nature (nature_precast_low_hand), storm. */
const HAND_MODULE: Readonly<Partial<Record<School, FxModule>>> = { fire: fireHand, frost: iceHand, nature: naturePrecast, storm: lightningHand, shadow: shadowHand };

/**
 * The precast at the hand of a school, all of them the client's own where it has one: the shadow school's green smoke and rings, the
 * nature school's green ribbons whirling round the hand (the druid's; the shaman's and the hunter's nature spells share them), the fire
 * school's flames, the frost school's ice, the lightning's crackle; Wrath's crackling ball, the Balance's violet rings (Moonfire, Starfire),
 * the rogue's poisons the flasks held out (poison-coat), Chain Heal the client's high holy precast (the paladin's gold ribbons, its light
 * gathering at the feet: chainHealBase); the others cast-hand's style.
 */
export function precastFx(s: School, fx?: SpellFx): [FxModule, FxOptions] {
  if (fx?.look === 'poison') return [poisonCoat, { seed: 3 }];
  if (fx?.look === 'chainheal') return [holyHand, { tier: 'high', seed: 3 }];
  if (fx && isWrath(fx)) return [wrathHand, { seed: 3 }];
  if (fx?.look === 'moonfire' || fx?.look === 'starfire') return [castHand, { palette: ramp8(s), style: 'magic', seed: 3 }];
  const own = HAND_MODULE[s];
  return own ? [own, { seed: 3 }] : [castHand, { palette: handPalette(s), style: handStyle(s), seed: 3 }];
}

/**
 * A paladin's or a priest's precast, the client's own: the gold ribbons by weight (low, medium, high), the magic rings (Divine Favor,
 * Inner Focus, Fade), the fire school's flames (Holy Fire).
 */
export function handFx(h: CastHand): [FxModule, FxOptions] {
  switch (h) {
    case 'fire':
      return [fireHand, { seed: 3 }];
    case 'magic':
      return [divineFavorHand, { seed: 3 }];
    // The priest's shadow spells (Mind Blast, Shadow Word: Pain): the shadow hand in deep blue, not the warlock's green.
    case 'dark':
      return [shadowHand, { palette: shadowHand.HAND_BLUE, accent: '#6a3cff', shade: '#2a1c7c', seed: 3 }];
    default:
      return [holyHand, { tier: h, seed: 3 }];
  }
}
/** The ward swirl's colours: the client's own for Fire Ward and Frost Ward, the school's ramp for any other (Shadow Ward). */
export const wardPalette = (s: School): string[] => (s === 'fire' ? ward.WARD_FIRE : s === 'frost' ? ward.WARD_FROST : [...ramp8(s)]);

/** The precast's colours: the school's ramp, the arcane school's the client's violet (its other effects are drawn in the druid's moonlight). */
export const handPalette = (s: School): readonly string[] => (s === 'arcane' ? SCHOOL.arcane : ramp8(s));

/** What a rain falls as, by school (an area channel of the ranged class falls as arrows). */
export function rainKind(fx: SpellFx): 'shards' | 'fire' | 'arrows' | 'motes' {
  if (fx.heavy || fx.school === 'physical') return 'arrows';
  return fx.school === 'frost' ? 'shards' : fx.school === 'fire' ? 'fire' : 'motes';
}

/** The funnel's ramp and style by what a channel takes (the client's tints of one model). */
const FUNNELS: Readonly<Record<NonNullable<SpellFx['funnel']>, { palette: readonly string[]; style: string }>> = {
  life: { palette: funnel.FUNNEL_LIFE, style: 'life' },
  soul: { palette: funnel.FUNNEL_SOUL, style: 'soul' },
  mana: { palette: funnel.FUNNEL_MANA, style: 'mana' },
};

/** What a damage over time is drawn as, by school. */
export const dotKind = (s: School): 'shadow' | 'fire' | 'poison' => (s === 'fire' ? 'fire' : s === 'nature' ? 'poison' : 'shadow');

/** What a nova round the caster is drawn as: a shout (only auras), else by school (the arcane burst, the dusty shock; the holy dome has its own, `SpellFx.dome`). */
export function novaKind(fx: SpellFx): 'shout' | 'arcane' | 'shock' {
  if (fx.shout) return 'shout';
  return fx.school === 'physical' || fx.school === 'storm' || fx.school === 'nature' ? 'shock' : 'arcane';
}

/** The options of an effect that is sized to a body: its height, when the scene gave it. */
const tall = (th?: number): FxOptions => (th === undefined ? {} : { h: th });

/**
 * The loop a physical root holds on its body (a web or a net at the feet: web_state / net_state) or, for any other school the client has
 * no state model for, the school's shackle in its colours (shadow's by default). The lasting mark picks it by the root's kind (#246).
 */
export function rootLoop(kind: 'web' | 'school', school: School): [FxModule, FxOptions] {
  return kind === 'web' ? [webRoot, { seed: 17 }] : [schoolRoot, { palette: ramp8(school), seed: 18 }];
}

/**
 * The loop a lasting mark holds on its body (issue #113), with the options its landing's one-shot is started with (`marked`, the
 * ward's `hot`, the bleed): a heal over time's motes or leaves, a bleed's drops, then by the debuff's `mark` the stars of a stun,
 * a damage over time's smoke, flames or bubbles, Hunter's Mark's sigil, a flicker, cracks, a curse's smoke.
 */
export function lastingLoop(fx: SpellFx): [FxModule, FxOptions] {
  // A frost state of the body: the caster in Ice Block's boulder, a body rooted by frost in a crown of ice.
  if (fx.iceBlock) return [iceBlock, { seed: 7 }];
  // A mage's utility buff the client keeps on the caster: Arcane Power's blue glow, Presence of Mind's pulsing ring on the floor.
  if (heldBuff(fx)) return fx.utility === 'power' ? [arcanePowerLoop, { seed: 5 }] : [presenceOfMindLoop, { seed: 2 }];
  if (fx.frozen) return [frozen, { seed: 4 }];
  // A caster's absorb the client keeps on the body while it holds: Ice Barrier's dome of ice, Mana Shield's bubble.
  if (heldShell(fx)) return fx.shell === 'ice' ? [iceBarrier, { seed: 5 }] : [manaShield, { seed: 6 }];
  // The druid's, from the client's own models: Thorns' ring, Tiger's Fury's motes, Enrage's fire at the hand, the stun's swirl (Bash, Pounce),
  // Faerie Fire's butterflies, the Insect Swarm, Feral Charge's root.
  switch (fx.look) {
    // Hunter (aspects): Deterrence's rings, held a sequence after the cast's own (the model's Stand, then its Hold again and again).
    case 'deterrence':
      return [deterrenceLoop, { lead: 1.5, seed: 2 }];
    case 'thorns':
      return [thornsLoop, { seed: 13 }];
    case 'fury':
      return [tigersFuryLoop, { seed: 11 }];
    case 'enrage':
      return [enrageLoop, { seed: 8 }];
    case 'bash':
    case 'pounce':
      return [stunSwirl, { seed: 3 }];
    case 'faerie':
      return [faerieFireLoop, { seed: 5 }];
    case 'swarm':
      return [insectSwarmLoop, { seed: 13 }];
    case 'charge':
      return [slowRootLoop, { seed: 16 }];
    default:
      break;
  }
  // A root that is not frost's, from its gain to its fade: the roots round the legs (Entangling Roots), a web or a net, a school's shackle (#246).
  if (fx.root === 'roots') return [slowRootLoop, { seed: 16 }];
  if (fx.root) return rootLoop(fx.root === 'web' ? 'web' : 'school', fx.school);
  // The priest's: Power Word: Shield's gold bubble while the absorb lasts, Renew's shimmer, Power Infusion's blue glow, Inner Focus's rings at the hand
  // (the loop's origin is the hand: `lasting` places it there), Shadowform's flames round the feet.
  if (fx.look === 'pwshield') return [powerWordShield, { seed: 6 }];
  // Hunter (pet): Mend Pet holds the client's renew_base on the pet while it channels, Renew's own shimmer.
  if (fx.look === 'renew' || fx.look === 'mend') return [renewLoop, { seed: 6 }];
  if (fx.look === 'infusion') return [arcanePowerLoop, { seed: 5 }];
  if (fx.look === 'focus') return [divineFavorHand, { seed: 3 }];
  if (fx.veil === 'shadow') return [shadowformLoop, { seed: 14 }];
  // (The shaman's Lightning Shield: the client's orbs of lightning circling the body; Healing Stream's, a totem's: the client's gold stars of lesserheal_base, not the helix.)
  if (fx.look === 'lightningshield') return [lightningShieldLoop, { seed: 3 }];
  if (fx.family === 'ward' && fx.totem === 'gold') return [hotLoop, { palette: totemAura.TOTEM_GOLD, kind: 'mote', amount: TOTEM_AMOUNT, seed: 3 }];
  // A heal over time of the nature school is Rejuvenation's helix (the client's, held: its 3 s close on themselves); Regrowth's leaves drift as they did.
  if (fx.family === 'ward' && fx.school === 'nature') return [rejuvenationLoop, { seed: 4 }];
  if (fx.hot) return [hotLoop, { palette: ramp8(fx.school), kind: fx.school === 'nature' ? 'leaf' : 'mote', seed: 3 }];
  if (fx.family === 'ward') return [hotLoop, { palette: ramp8(fx.school), kind: fx.school === 'nature' ? 'leaf' : 'mote', seed: 3 }];
  // Hunter (stings): Serpent Sting's olive cloud on the chest, Wyvern Sting's sleeping Zs over the head (Hunter's Mark's arrow is the `sigil` mark's loop below).
  if (fx.sting === 'serpent') return [bestowDiseaseLoop, { seed: 23 }];
  if (fx.sting === 'wyvern') return [sleepLoop, { seed: 31 }];
  // The rogue's: Gouge's befuddled stars over the head, Adrenaline Rush's faint ring on the floor, Cold Blood's knot at the hand.
  if (fx.look === 'gouge') return [befuddle, { seed: 3 }];
  if (fx.look === 'adrenaline') return [presenceOfMindLoop, { seed: 2 }];
  if (fx.look === 'coldblood') return [coldBloodLoop, { seed: 4 }];
  // Slice and Dice: three yellow rings turning round the chest while the buff lasts (the cast has no separate one-shot).
  if (fx.look === 'slicedice') return [sliceAndDiceLoop, { seed: 5 }];
  // The warrior's: the slowed ground under each enemy, Last Stand's flush, the red hands of the rages and Death Wish (the client's own loops).
  if (fx.slows) return [slowGround, { seed: 41 }];
  if (fx.self === 'laststand') return [lastStandLoop, { seed: 12 }];
  if (fx.self === 'bloodrage') return [bloodlustHandLoop, { seed: 5 }];
  if (fx.self === 'deathwish') return [deathWishHandLoop, { seed: 6 }];
  if (fx.bleed) return [bleedLoop, { seed: 4 }];
  // A fire blow that sets its target aflame, or any fire damage over time: the burning body of the client's Immolate.
  if (fx.burn) return [immolateLoop, { seed: 32 }];
  // Blessing of Protection holds the client's bubble round its receiver; a paladin's aura pulses its runes under the one who bears it.
  if (fx.look === 'protection') return [blessingBubble, { seed: 4 }];
  if (fx.aura) return [paladinAuraLoop, { aura: fx.aura, seed: 1 }];
  const palette = ramp8(fx.school);
  switch (fx.mark ?? 'curse') {
    // Every hard stun wears the client's one swirl (school-neutral, its own cyan); a sleep or a transform keeps the stars, Repentance its ring.
    case 'stun':
      return [stunSwirl, { seed: 3 }];
    case 'control':
      return [stunLoop, { palette, seed: 3 }];
    // Hunter (shots): Concussive Shot's daze (cyan stars) and Scatter Shot's confusion (the glyphs @ # ? !), the client's own state models.
    case 'daze':
      return [dazeLoop, { seed: 3 }];
    case 'confused':
      return [confusedLoop, { seed: 3 }];
    case 'incapacitate':
      return [repentanceLoop, { seed: 8 }];
    case 'dot':
      return fx.school === 'fire' ? [immolateLoop, { seed: 32 }] : [dotLoop, { palette, kind: dotKind(fx.school), seed: 13 }];
    case 'plague':
      return [corruptionLoop, { seed: 22 }];
    case 'fear':
      return [fearLoop, { seed: 52 }];
    case 'silence':
      return [silenceLoop, { seed: 11 }];
    // Hunter (stings): Hunter's Mark's arrow dips over the head.
    case 'sigil':
      return [huntersMarkLoop, { seed: 12 }];
    case 'flicker':
      return [markLoop, { kind: 'flicker', palette, seed: 12 }];
    case 'crack':
      return [markLoop, { kind: 'crack', seed: 12 }];
    default:
      return [curseLoop, { palette, seed: 6 }];
  }
}

/** The stances' icons, popped over the head when one is taken (a fight's cast, the hero's own pick on the road). */
const STANCE_FX = { battle: battleStance, defensive: defensiveStance, berserker: berserkerStance } as const;

/** Where a body's two hands are, from its feet (the cast pose's: the weapon hand ahead at (9, −12), the other behind), mirrored when it faces left. */
export function handsOf(x: number, feet: number, left: boolean): [[number, number], [number, number]] {
  const s = left ? -1 : 1;
  return [[x + 9 * s, feet - 12], [x - 3 * s, feet - 12]];
}

/** How long after the blood burst a Rend's bleed opens (ms): the two don't fight over the same pixels. */
const BLEED_AFTER_MS = 300;

/* ---------- the director ---------- */

/** An effect alive: its instance, whether it has a back layer, whether the cap may drop it, and when (fx ms) it is dropped. */
interface Live {
  fx: FxInstance;
  back: boolean;
  one: boolean;
  until: number;
  /** Stopped softly (it fades out) at `until`, not cut: a loop given a length. */
  soft: boolean;
}

/** What flies: a bolt (the school's fireball, the shaman's lightning ball) or a shot (an arrow, a bullet, a hammer). */
interface Flight {
  kind: 'bolt' | 'shot';
  fx: FxInstance | null;
  /** Its tail is cut at the hand it left (it never trails behind the caster). */
  cut: boolean;
  x0: number;
  y0: number;
  /** Where it flies from the hand to where it lands. */
  ux: number;
  uy: number;
  x1: number;
  y1: number;
  school: School;
  look?: SpellFx['look'];
  shape?: BoltShape;
  heavy: boolean;
  /** Hunter (stings): a sting in flight lands its own burst. */
  sting?: SpellFx['sting'];
}

/** A heal beam that will land (its target's feet): the holy light starts near its end, or as it is gone. */
interface PendingHeal {
  x: number;
  y: number;
  school: School;
  look?: SpellFx['look'];
  th?: number;
  done: boolean;
}

/** The priest's direct heals, by their line's look: the tier of the one effect. */
const HEAL_TIER: Readonly<Partial<Record<NonNullable<SpellFx['look']>, string>>> = { lesserheal: 'lesser', heal: 'heal', greaterheal: 'greater', flashheal: 'flash' };

/** A precast loop held at a caster's hand: its school (or its hand), and what else gathers with it (the high holy cast's ring at the feet). */
interface Charge {
  fx: FxInstance;
  key: string;
  hand?: CastHand;
  feet?: FxInstance;
}


/** A client icon to pop this frame. */
interface Pop {
  fx: SpellFx;
  x: number;
  y: number;
  p: number;
}

/** The skill's client icon over (x, y): rising 3 px as it fades in and out. */
export function popIcon(g: CanvasRenderingContext2D, fx: SpellFx, x: number, y: number, p: number): void {
  if (!fx.icon) return;
  g.globalAlpha = Math.max(0, Math.min(1, p / 0.2, (1 - p) / 0.6));
  g.drawImage(spellIconCanvas({ icon: fx.icon }), Math.round(x - 6), Math.round(y - 6 - p * 3));
  g.globalAlpha = 1;
}

export class FxDirector {
  /** The layers' frames, as wide as the view (made again when its width changes). */
  private frame = createFrame(W, H);
  private flown = createFrame(W, H);
  private live: Live[] = [];
  /** The precast loops, by caster, and the key (school, its look, or the hand) each was started under. */
  private charges = new Map<unknown, Charge>();
  private flights = new Map<string, Flight>();
  private heals = new Map<string, PendingHeal>();
  /** One-shots already started, by key, kept while their source is still in the frame. */
  private started = new Set<string>();
  private pops: Pop[] = [];
  /** The loops held while they are asked for each frame (a channel's stream, a rain, a rez, the hearthstone's cast). */
  private held = new Map<string, { fx: FxInstance; seen: boolean; end?: (o: FxOptions) => void }>();
  /** The hearthstone's jumps and arrivals by who, and the nodes picked, kept while they are asked for (the body's hiding follows their clock). */
  private jumps = new Map<string, { fx: FxInstance; seen: boolean }>();
  /** The level-up on the hero and the remaining time it was last asked for. */
  private ding: { fx: FxInstance | null; left: number } = { fx: null, left: 0 };
  /** When (fx ms) a strike or a mark last started on a target (kind|x): the blow's other records don't start it twice. */
  private marks = new Map<string, number>();
  /** Effects that start a little after the blow that asked for them (a bleed after the blood burst), by the effects' clock. */
  private later: Array<{ at: number; fn: () => void }> = [];
  /** The runs of a Charge on now (by key): where the hero was last asked for and which way they run, for the dust at the stop. */
  private runs = new Map<string, { x: number; feet: number; left: boolean; seen: boolean; ended: boolean }>();
  /** The effects' clock (fx ms) and the time fed for the next step (fx ms, rate applied). */
  private clock = 0;
  private fed = 0;
  /** The effects' clock rate of the last `feed` (the game's pace: ×1, ×2, 0 frozen): what the scene's own loops (the weather) follow. */
  private rate = 1;
  private lastNow = -Infinity;
  private tag = '';
  /** The effects anchored to a body (`follow`): each moves with it, and ends with it. */
  private followers: Array<{ fx: FxInstance; body: string; last: readonly [number, number] }> = [];
  /** Where each body stands this frame (`FightFrame.bodies`). */
  private bodies: FightFrame['bodies'];
  /** The effects started now, when a flash's or an area's start is being watched (`follow`). */
  private capture: FxInstance[] | null = null;
  /** The party and its acts this frame (a paladin's shield is placed on the one who raises it). */
  private party: readonly Fighter[] = [];
  /** Where each race × gender's hand is (hand-points.ts). */
  private readonly hands: HandTable;
  private acts: FightFrame['acts'] | null = null;
  /**
   * Called with each effect started (its name, anchor, and how many fx ms a one-shot lasts, 0 for a loop): the tests' and the
   * workshop's window on what the director does (the workshop plays a spell on until its last one-shot has ended).
   */
  onSpawn: ((name: string, x: number, y: number, ms: number) => void) | null = null;

  constructor(o: { hands?: HandTable } = {}) {
    this.hands = o.hands ?? HAND_POINTS;
  }

  /** How many effects are alive. */
  get size(): number {
    return this.live.length;
  }

  /** A new frame of a scene (`tag`: the zone's, the inn's…) at real time `now`: another scene, or one not drawn for a while, starts afresh. */
  begin(now: number, tag = 'zone'): void {
    if (now - this.lastNow > STALE_MS || tag !== this.tag) this.clear();
    this.lastNow = now;
    this.tag = tag;
  }

  /** The real ms a frame took, at the game's speed: what the next `step` ages the effects by. */
  feed(realMs: number, speed: number): void {
    this.rate = fxRate(speed);
    this.fed = realMs * this.rate;
  }

  /** The effects' clock rate now: 1 at ×1, 2 from ×2 up, 0 when the game is frozen. */
  get pace(): number {
    return this.rate;
  }

  /** The effects' clock (ms): real time at the game's pace, so what is drawn from it (the zone's weather) runs, quickens and holds with the game. */
  get time(): number {
    return this.clock;
  }

  /** Forgets everything alive (a scene change, a new fight). */
  clear(): void {
    this.live = [];
    this.charges.clear();
    this.flights.clear();
    this.heals.clear();
    this.started.clear();
    this.pops = [];
    this.held.clear();
    this.jumps.clear();
    // The level-up under way is gone with the rest, but not asked for again: it is not played afresh on coming back.
    this.ding.fx = null;
    this.marks.clear();
    this.later = [];
    this.runs.clear();
    this.followers = [];
  }

  /** Starts an effect (the oldest one-shot goes when too many are alive); `life` ms (fx time) after, it is dropped (`soft`: it is stopped, and fades). */
  spawn(mod: FxModule, o: FxOptions, one = true, life = Infinity, soft = false): FxInstance {
    const fx = createFx(mod, o);
    this.capture?.push(fx);
    if (this.live.length >= CAP) {
      const at = this.live.findIndex((l) => l.one && !this.isFlying(l.fx));
      if (at >= 0) this.live.splice(at, 1);
    }
    // A simulated effect (it has `create`) may have a back layer of its own; a drawn one says so by exporting it.
    this.live.push({ fx, back: !!mod.create || !!mod.drawBack, one, until: this.clock + life, soft });
    this.onSpawn?.(fx.meta.name, o.x ?? 0, o.y ?? 0, fx.meta.loop ? 0 : Math.min(life, fx.meta.duration * 1000));
    return fx;
  }

  /** Runs `fn`, and anchors what it started that lasts longer than `ANCHOR_MS` to the nearest of the bodies (`lasts`: where each stood when the flash began). */
  private anchor(fn: () => void, keys: Array<string | undefined>, anchors: Anchor[], lasts: Array<readonly [number, number] | undefined>): void {
    const started: FxInstance[] = [];
    const outer = this.capture;
    this.capture = started;
    try {
      fn();
    } finally {
      this.capture = outer;
    }
    for (const fx of started) {
      if (!fx.meta.loop && fx.meta.duration * 1000 <= ANCHOR_MS) continue;
      const x = fx.options.x ?? 0;
      const y = fx.options.y ?? 0;
      let at = -1;
      let best = Infinity;
      anchors.forEach((a, k) => {
        const d = Math.abs(a[0] - x) + Math.abs(a[1] - y);
        if (lasts[k] && d < best) [best, at] = [d, k];
      });
      if (at >= 0) this.followers.push({ fx, body: keys[at]!, last: lasts[at]! });
    }
  }

  /**
   * Wraps `once` for the one-shots of a flash: what it starts that lasts longer than `ANCHOR_MS` is anchored to the body it is on
   * (`bodies`, by key; the target's for the effects that start on the target), shifted each frame by what that body moved, until the
   * effect is done or the body has left the scene. A shorter one keeps the spot it started on.
   */
  private follow(once: (key: string, fn: () => void) => void, keys: Array<string | undefined>, anchors: Anchor[]): (key: string, fn: () => void) => void {
    return (key, fn) =>
      once(key, () => {
        const before = this.later.length;
        this.anchor(fn, keys, anchors, keys.map((k) => (k ? this.bodies?.get(k) : undefined)));
        // What the flash queues for later (a strike's bleed) is anchored when it starts, shifted by what the body moved since the flash.
        for (const l of this.later.slice(before)) {
          const lasts = keys.map((k) => (k ? this.bodies?.get(k) : undefined));
          const run = l.fn;
          l.fn = () => this.anchor(run, keys, anchors, lasts);
        }
      });
  }

  /** Moves the anchored effects with their bodies; one whose body has left the scene ends with it. */
  private moveFollowers(): void {
    if (!this.bodies) return;
    this.followers = this.followers.filter((i) => {
      if (i.fx.done() || !this.live.some((l) => l.fx === i.fx)) return false;
      const now = this.bodies?.get(i.body);
      if (!now) {
        this.live = this.live.filter((l) => l.fx !== i.fx);
        return false;
      }
      i.fx.options.x = (i.fx.options.x ?? 0) + now[0] - i.last[0];
      i.fx.options.y = (i.fx.options.y ?? 0) + now[1] - i.last[1];
      i.last = now;
      return true;
    });
  }

  /** Is this instance one the director steers each frame (a flying bolt)? */
  private isFlying(fx: FxInstance): boolean {
    for (const fl of this.flights.values()) if (fl.fx === fx) return true;
    return false;
  }

  /**
   * A loop held while it is asked for every frame: started the first time, moved by `at` each time, stopped when it is not asked for.
   * `end` (given when it starts) is called with its last options when it is let go while a fight is on screen: what its ending plays.
   */
  private keep(key: string, mod: FxModule, o: FxOptions, at: FxOptions, end?: (o: FxOptions) => void): FxInstance {
    let h = this.held.get(key);
    if (!h) this.held.set(key, (h = { fx: this.spawn(mod, { ...o, ...at }, false), seen: true, end }));
    h.seen = true;
    Object.assign(h.fx.options, at);
    return h.fx;
  }

  /** A strike or a mark on a target (to within a body's width): false if the same blow started one already. */
  private fresh(kind: string, x: number): boolean {
    const key = `${kind}|${Math.round(x / 24)}`;
    const at = this.marks.get(key);
    this.marks.set(key, this.clock);
    return at === undefined || this.clock - at > SAME_BLOW_MS;
  }

  /** A precast ends with its pose: its loops fade, and the fire and magic hands (a priest's, Divine Favor's) release what they gathered, where the hand was. */
  private letGo(c: Charge): void {
    c.fx.stop();
    c.feet?.stop();
    const at = { x: c.fx.options.x, y: c.fx.options.y };
    if (c.hand === 'fire') this.spawn(fireHandCast, { ...at, seed: 4 });
    else if (c.hand === 'magic') this.spawn(divineFavorCast, { ...at, seed: 3 });
  }

  /**
   * Where the precast is: at a caster beast's head in the cast pose, at a creature's fixed place, else at the point of the
   * character's race × gender for the pose, moved by their weapon (hand-points.ts).
   */
  private handOf(p: Fighter, x: number, pose: Pose): [number, number] {
    if (pose === 'cast' && p.hand) return [x + p.hand[0], p.feet + p.hand[1]];
    if (p.mate.creature) {
      if (pose === 'cast') return [x + (p.spec.weapon === 'staff' ? 9 : 11), p.feet - (p.spec.weapon === 'staff' ? 26 : 12)];
      return [p.spec.offhand === 'shield' ? x + 6 : x - 5, p.feet - (p.spec.offhand === 'shield' ? 30 : 21)];
    }
    const [dx, dy] = castPoint(p.spec, pose === 'heal' ? 'heal' : 'cast', this.hands);
    return [x + dx, p.feet + dy];
  }

  /**
   * Reads the frame (null: no fight), starts and moves what it says, and ages everything: by `dtMs` real ms at `speed` when
   * given, else by what `feed` gave. The frame's elements are read as the choreography placed them this frame.
   */
  step(f: FightFrame | null, party: readonly Fighter[], dtMs?: number, speed?: number): void {
    const ms = dtMs === undefined ? this.fed : dtMs * fxRate(speed ?? 1);
    this.fed = 0;
    this.clock += ms;
    if (this.later.length) {
      const due = this.later.filter((l) => l.at <= this.clock);
      this.later = this.later.filter((l) => l.at > this.clock);
      for (const l of due) l.fn();
    }
    const present = new Set<string>();
    const once = (key: string, fn: () => void): void => {
      present.add(key);
      if (this.started.has(key)) return;
      this.started.add(key);
      fn();
    };
    this.pops = [];
    this.party = party;
    this.acts = f?.acts ?? null;

    // The precast at each caster's hand, while the cast or heal pose holds; a channel has none (no cast time in Classic).
    for (const p of party) {
      const a = f?.acts.get(p.mate);
      // (A channel gathers nothing at the hand: it has no cast time in Classic.)
      // (A totem being planted keeps the cast pose and the icon, and no light at the hand: the client's summon plays the caster's animation alone.)
      // (A cast the client gathers nothing for, the hunter's self buffs: the cast pose and the icon, no light at the hand.)
      // Hunter (pet): a beast has no hand (a hunter's pet: the mate names no creature, a demon's does), so nothing gathers at it: the client's Growl plays
      // only the caster's animation as it is cast.
      // (Hunter (shots): Volley has no light at the hand in the client, the arrows are all it shows.)
      const handless = !!p.mate.pet && !p.mate.creature;
      const casting = !!a?.fx && !a.fx.channel && !a.fx.drop && !a.fx.bare && !handless && a.fx.look !== 'volley' && (a.pose === 'cast' || a.pose === 'heal');
      let held = this.charges.get(p.mate);
      if (casting) {
        const [hx, hy] = this.handOf(p, Math.round(a.x), a.pose);
        const school = a.fx!.school;
        const hand = a.fx!.hand;
        // A conjuring's hand is its own (the client's teal knot, conjure-hand), whatever the school.
        const key = a.fx!.utility === 'conjure' ? 'conjure' : hand ? `hand|${hand}` : precastKey(school, a.fx);
        // A paladin's or a priest's cast gathers the client's own at the hand; back to back casts of another school (or another look: Wrath's
        // ball, the Balance's rings; or another hand) start the new precast.
        if (held && held.key !== key) {
          this.letGo(held);
          held = undefined;
        }
        if (!held) {
          const [pre, o]: [FxModule, FxOptions] = key === 'conjure' ? [conjureHand, { seed: 4 }] : hand ? handFx(hand) : precastFx(school, a.fx);
          held = { fx: this.spawn(pre, { x: hx, y: hy, ...o }, false), key, hand };
          // The holy cast of the nova and of Power Infusion gathers at the feet as well, and Chain Heal's light while the cast lasts.
          if (hand === 'high') held.feet = this.spawn(holyPrecastBase, { x: Math.round(a.x), y: p.feet, seed: 8 }, false);
          else if (a.fx!.look === 'chainheal') held.feet = this.spawn(chainHealBase, { x: Math.round(a.x), y: p.feet, seed: 3 }, false);
          this.charges.set(p.mate, held);
        }
        held.fx.options.x = hx;
        held.fx.options.y = hy;
        if (held.feet) {
          held.feet.options.x = Math.round(a.x);
          held.feet.options.y = p.feet;
        }
      } else if (held) {
        this.letGo(held);
        this.charges.delete(p.mate);
        // A nature cast ends in the client's own release at the hand (nature_cast_hand): ragged rings thrown out as the spell leaves.
        if (f && held.key === 'nature') this.spawn(natureHand, { x: held.fx.options.x ?? 0, y: held.fx.options.y ?? 0, seed: 5 });
      }
    }
    // A charge whose caster is no longer in the party (a scene that drew its frame with another one: a battleground's lone hero) is let go too.
    for (const [mate, held] of this.charges) {
      if (party.some((p) => p.mate === mate)) continue;
      this.letGo(held);
      this.charges.delete(mate);
    }

    // What flies: the school's bolt, an arrow, a bullet, a hammer follow the game's path, their landing starts where they land.
    const flying = new Set<string>();
    for (const b of f?.bolts ?? []) this.fly(b, flying, once);
    for (const [key, fl] of this.flights) {
      if (flying.has(key)) continue;
      this.flights.delete(key);
      if (fl.fx) this.live = this.live.filter((l) => l.fx !== fl.fx);
      // It landed (a frame that is gone altogether, a fight cut short, lands nothing).
      if (!f) continue;
      if (fl.kind === 'bolt' && fl.school === 'frost') this.spawn(frostHit, { x: fl.x1, y: fl.y1, seed: 4 });
      else if (fl.kind === 'bolt' && fl.look === 'soulfire') this.spawn(soulfireHit, { x: fl.x1, y: fl.y1, seed: 6 });
      else if (fl.kind === 'bolt' && fl.look === 'wrath') this.spawn(wrathHit, { x: fl.x1, y: fl.y1, seed: 9 });
      else if (fl.kind === 'bolt' && fl.school === 'shadow') this.spawn(deathcoilHit, { x: fl.look === 'coil' ? fl.x1 : fl.x1 + fl.ux * WRAP_REACH, y: fl.y1, ...(fl.look === 'coil' ? {} : SHADOW_BOLT_HIT), seed: 4 });
      else if (fl.kind === 'bolt' && fl.school === 'storm') this.spawn(lightningHit, { x: fl.x1, y: fl.y1, kind: 'bolt', seed: 4 });
      // A fire missile, Fireball's or Pyroblast's, bursts as the client's molten blast (the Imp's Firebolt and the totems' fire too).
      else if (fl.kind === 'bolt' && fl.school === 'fire') this.spawn(fireballHit, { x: fl.x1, y: fl.y1, seed: 4 });
      else if (fl.kind === 'bolt') this.spawn(boltImpact, { x: fl.x1, y: fl.y1, palette: ramp9(fl.school), seed: 4 });
      // Hunter (stings): Serpent Sting's burst on the chest.
      else if (fl.kind === 'shot' && fl.sting) this.stingLands(fl);
      else if (fl.kind === 'shot' && fl.shape === 'hammer') this.spawn(holyImpact, { x: fl.x1, y: fl.y1 - 4, kind: 'uber', floor: 13, seed: 7 });
      // Hunter (shots): the arrow's thud, and the client's impact of the shot: the arcane rune circle on the chest, Multi-Shot's and Tranquilizing Shot's specks, Scatter Shot's fire blast.
      else if (fl.kind === 'shot' && fl.look === 'scatter') this.spawn(fireblastHit, { x: fl.x1, y: fl.y1, seed: 6 });
      else if (fl.kind === 'shot' && (fl.look === 'arcaneshot' || fl.look === 'multishot' || fl.look === 'blindingshot')) {
        this.spawn(shotHit, { x: fl.x1, y: fl.y1, burst: 0, flip: fl.ux < 0, seed: 6 });
        if (fl.look === 'arcaneshot') this.spawn(arcaneHit, { x: fl.x1, y: fl.y1 + 13, h: 28, seed: 5 });
        else this.spawn(fl.look === 'multishot' ? multishotHit : blindingShotHit, { x: fl.x1, y: fl.y1, seed: 5 });
      }
      else if (fl.kind === 'shot') this.spawn(shotHit, { x: fl.x1, y: fl.y1, burst: fl.heavy ? 1 : 0, palette: ramp8(fl.school), flip: fl.ux < 0, seed: 6 });
    }

    // What links two bodies: a column from the sky, a heal landing on the body (no beam: Classic's heals land on it), a chain's hops, a channel's stream.
    const seen = new Set<string>();
    for (const l of f?.links ?? []) this.link(l, seen, once);
    // A heal whose span ended between two frames lands now.
    for (const [key, h] of this.heals) {
      if (seen.has(key)) continue;
      this.heals.delete(key);
      if (!h.done && f) this.landHeal(h);
    }

    for (const r of this.runs.values()) r.seen = false;
    this.bodies = f?.bodies;
    for (const fl of f?.flashes ?? []) {
      const anchors: Anchor[] = [[fl.x, fl.y + 13]];
      const keys = [fl.body];
      if (fl.tx !== undefined && fl.tfeet !== undefined) {
        anchors.push([fl.tx, fl.tfeet]);
        keys.push(fl.tbody);
      }
      this.flash(fl, this.follow(once, keys, anchors));
    }
    this.moveFollowers();
    // A hero who has stopped (or whose fight is over) kicks up the dust at the stop, once.
    for (const r of this.runs.values()) {
      if (r.seen || r.ended) continue;
      r.ended = true;
      // (dust-land is the druid's file of the model: `bias` -1 shoves it all forward, the stop; 1 throws it back, the start.)
      this.spawn(dustLand, { x: r.x, y: r.feet, bias: -1, flip: r.left, seed: 52 });
    }

    // The areas.
    for (const a of f?.areas ?? []) this.area(a, once);

    // The marks that last on bodies, from an aura's gain to its fade: a loop held while the aura is in the frame.
    for (const a of f?.auras ?? []) this.lasting(a);

    for (const k of this.started) if (!present.has(k)) this.started.delete(k);
    // The marks of past blows go.
    for (const [k, at] of this.marks) if (this.clock - at > SAME_BLOW_MS * 4) this.marks.delete(k);

    const s = ms / 1000;
    for (const l of this.live) l.fx.update(s);
    for (const l of this.live) {
      if (l.soft && this.clock >= l.until) {
        l.fx.stop();
        l.soft = false;
        l.until = Infinity;
      }
    }
    this.live = this.live.filter((l) => !l.fx.done() && this.clock < l.until);
    // The loops and handles of what was not asked for this frame are let go.
    for (const [k, v] of this.held) {
      if (v.seen) v.seen = false;
      else {
        v.fx.stop();
        if (v.end && f) v.end(v.fx.options);
        this.held.delete(k);
      }
    }
    for (const [k, v] of this.jumps) {
      if (v.seen) v.seen = false;
      else this.jumps.delete(k);
    }
  }

  /** One missile or shot of the frame: started the first time it is seen, moved along its path after. */
  private fly(b: Bolt, flying: Set<string>, once: (key: string, fn: () => void) => void): void {
    const fam = b.fx.family;
    const dx = b.x1 - b.x0;
    const dy = b.y1 - b.y0;
    // Arcane Missiles: each tick's missile is a one-shot volley of three, the middle one straight, the outer two bowing out
    // near the hand and closing in on it; an arcane one in the client's violet (ramp8's arcane is the druid's moonlight).
    if (fam === 'bolt' && b.fx.shape === 'missile') {
      const palette = b.fx.school === 'arcane' ? SCHOOL.arcane : ramp8(b.fx.school);
      once(`bolt|${b.id}`, () => this.spawn(missiles, { x: b.x0, y: b.y0, dx, dy, palette, spread: 11, seed: 2 + (b.id % 3) }));
      return;
    }
    if (fam !== 'bolt' && fam !== 'shot') return;
    const key = `bolt|${b.id}`;
    flying.add(key);
    const arrowShape = b.fx.shape === 'arrow';
    // An arrow arcs a little (5 px), the rest fly straight.
    // An arrow bows 5 px; Hammer of Wrath's hammer is lobbed high, 20 px over the line, so its flight reads even where the paladin stands against the monster.
    const bow = arrowShape ? 5 : b.fx.shape === 'hammer' ? HAMMER_LOB : 0;
    const lift = Math.sin(b.p * Math.PI) * bow;
    const x = b.x0 + dx * b.p;
    const y = b.y0 + dy * b.p - lift;
    const angle = bow ? Math.atan2(dy - Math.cos(b.p * Math.PI) * Math.PI * bow, dx) : Math.atan2(dy, dx);
    let fl = this.flights.get(key);
    if (!fl) {
      const L = Math.hypot(dx, dy) || 1;
      const heavy = !!b.fx.heavy;
      const school = b.fx.school;
      const zap = fam === 'bolt' && b.fx.shape === 'zap';
      let fx: FxInstance | null = null;
      let cut = true;
      if (zap) {
        // The client's Lightning Bolt: a flash at the hand as it is released, a ball of crackle with three ribbons winding round it in flight.
        this.spawn(lightningFlash, { x: b.x0, y: b.y0, seed: 3 });
        fx = this.spawn(lightningMissile, { x, y, angle, speed: 120, seed: 5 }, false);
      } else if (fam === 'bolt' && school === 'frost') fx = this.spawn(frostbolt, { x, y, angle, speed: 60, seed: 5 }, false);
      // The Coil is the client's green skull; any other shadow bolt (Shadow Bolt, a monster's) flies the same model in its violet.
      else if (fam === 'bolt' && school === 'shadow') fx = this.spawn(deathcoil, { x, y, angle, ...(b.fx.look === 'coil' ? {} : SHADOW_BOLT), seed: 7 }, false);
      else if (fam === 'bolt' && b.fx.look === 'soulfire') fx = this.spawn(soulfire, { x, y, angle, seed: 3 }, false);
      // Wrath is the client's own: a crackling yellow-green ball with lightning ribbons streaming back as fast as it flies.
      else if (isWrath(b.fx)) fx = this.spawn(wrath, { x, y, angle, speed: Math.round(L / Math.max(0.1, b.fx.flightMs / 1000)), seed: 6 }, false);
      // A fire missile is the client's molten ball: the Fireball's rolling lump, Pyroblast's blazing sun (`bigBolt`).
      else if (fam === 'bolt' && school === 'fire') fx = this.spawn(b.fx.bigBolt ? pyroblast : fireballMissile, { x, y, angle, speed: 60, ...(b.fx.bigBolt ? {} : { size: b.fx.totem ? TOTEM_BOLT_SIZE : FIREBALL_SIZE }), seed: b.fx.bigBolt ? 6 : 5 }, false);
      else if (fam === 'bolt') fx = this.spawn(fireball, { x, y, angle, radius: 2.6, speed: 45, palette: ramp9(school), seed: 5 }, false);
      // Hunter (stings): the poison missile of Serpent Sting, the scorpid one of the other two (the launch and the flight are the shot's own).
      else if (fam === 'shot' && b.fx.sting) fx = this.spawn(stingMissile, { x, y, angle, ...(b.fx.sting === 'serpent' ? {} : { kind: 'scorpid', palette: stingMissile.SCORPID }), seed: 4 }, false);
      // Hunter (shots): the ammo wearing the client's lights (the wake falls behind at the flight's own speed), or Scatter Shot's fireball.
      else if (fam === 'shot' && b.fx.look === 'scatter') fx = this.spawn(scatterBall, { x, y, angle, speed: Math.round(L / Math.max(0.1, b.fx.flightMs / 1000)), seed: 5 }, false);
      else if (fam === 'shot' && (b.fx.look === 'arcaneshot' || b.fx.look === 'multishot' || b.fx.look === 'blindingshot')) {
        const mod = b.fx.look === 'arcaneshot' ? arcaneShot : b.fx.look === 'multishot' ? multishot : blindingShot;
        fx = this.spawn(mod, { x, y, angle, speed: Math.round(L / Math.max(0.1, b.fx.flightMs / 1000)), shape: b.fx.shape === 'bullet' ? 'bullet' : 'arrow', seed: 3 }, false);
      } else if (arrowShape) {
        fx = this.spawn(arrow, { x, y, angle, trail: heavy ? 1 : 0, palette: ramp8(school), seed: 3 }, false);
        // The plain arrow's shaft lies behind its head: only a streaked one has a tail to cut.
        cut = heavy;
      } else if (b.fx.shape === 'hammer') {
        fx = this.spawn(hammerWrath, { x, y, angle, seed: 5 }, false);
        // (Not cut behind the hand: it is lobbed over the line, which the cut would take for behind.)
        cut = false;
      } else fx = this.spawn(bullet, { x, y, angle, seed: 4 }, false);
      fl = { kind: fam === 'bolt' ? 'bolt' : 'shot', fx, cut, x0: b.x0, y0: b.y0, ux: dx / L, uy: dy / L, x1: b.x1, y1: b.y1, school, look: b.fx.look, shape: b.fx.shape, heavy, sting: b.fx.sting };
      this.flights.set(key, fl);
    }
    // Where it lands is where its target stands now.
    fl.x1 = b.x1;
    fl.y1 = b.y1;
    if (fl.fx) {
      fl.fx.options.x = x;
      fl.fx.options.y = y;
      fl.fx.options.angle = angle;
    }
  }

  /** One link of the frame. */
  private link(l: Link, seen: Set<string>, once: (key: string, fn: () => void) => void): void {
    const fx = l.fx;
    const key = `link|${l.id}`;
    const dx = l.x1 - l.x0;
    const dy = l.y1 - l.y0;
    switch (fx.family) {
      case 'sky':
        // The Balance's own (the owner, 2026-11-25): Moonfire's moon, tall violet-white beam and pale ground glow on the target, Starfire's little stars falling in curves onto it (both after
        // a violet release at the hand, in `flash`); Holy Fire the client's flames rising at the body's feet and the holy star on its chest.
        if (fx.look === 'moonfire') once(key, () => this.spawn(moonbeam, { x: l.x1, y: l.y1 + 13, ...tall(l.th), seed: 8 }));
        else if (fx.look === 'starfire') once(key, () => this.spawn(starfall, { x: l.x1, y: l.y1 + 13, ...tall(l.th), seed: 11 }));
        else if (fx.look === 'holyfire') {
          once(key, () => {
            // The pillar drops from the sky in a blink, like thunder, and the flames take over at the feet.
            this.spawn(holyFirePillar, { x: l.x1, y: l.y1 + 13, seed: 14 });
            this.spawn(holyFireHit, { x: l.x1, y: l.y1 + 13, seed: 14 });
            this.spawn(holyImpact, { x: l.x1, y: l.y1, kind: 'uber', floor: 13, seed: 7 });
          });
        } else once(key, () => this.spawn(moonfire, { x: l.x1, y: l.y1 + 13, palette: ramp8(fx.school), ...tall(l.th), seed: 8 }));
        break;
      case 'heal':
        // A chain heal hops from body to body; a single heal lights the body it lands on (a nature one's hand lets go as its precast ends).
        if (fx.chain) once(key, () => this.spawn(chainHeal, { x: l.x0, y: l.y0, dx, dy, palette: ramp8(fx.school), seed: 4 }));
        else if (!fx.aoe) {
          seen.add(key);
          let h = this.heals.get(key);
          if (!h) this.heals.set(key, (h = { x: l.x1, y: l.y1 + 13, school: fx.school, look: fx.look, th: l.th, done: false }));
          if (!h.done && l.p >= 0.8) this.landHeal(h);
        }
        break;
      case 'lightning':
        once(key, () => {
          // The first hop leaves the hand in the lightning's flash; each hop strikes a body in the chain's own hit (the client's palette).
          if (l.hand) this.spawn(lightningFlash, { x: l.x0, y: l.y0, seed: 3 });
          this.spawn(chainLightning, { x: l.x0, y: l.y0, dx, dy, seed: 3 });
        });
        break;
      case 'drain':
        // The warlock's drains are the client's funnel in the colour of what they take; a drain with no ramp of its own keeps the school's stream.
        if (fx.funnel) this.keep(key, funnel, { ...FUNNELS[fx.funnel], flow: -1, seed: 11 }, { x: l.x0, y: l.y0, dx, dy });
        else this.keep(key, drain, { palette: ramp8(fx.school), flow: -1, core: 0, seed: 4 }, { x: l.x0, y: l.y0, dx, dy });
        break;
      case 'stream':
        // Arcane Missiles has no beam: its missiles fly as bolts.
        // (Mind Flay is the client's blue rope with black streaks at each end, the funnel's own flay style; another school's flay keeps the stream.)
        if (fx.stream === 'flay' && fx.school === 'shadow') this.keep(key, funnel, { palette: funnel.FUNNEL_MANA, style: 'flay', flow: 1, seed: 11 }, { x: l.x0, y: l.y0, dx, dy });
        else if (fx.stream === 'flay') this.keep(key, drain, { palette: ramp8(fx.school), flow: 1, core: 0.8, seed: 4 }, { x: l.x0, y: l.y0, dx, dy });
        else if (fx.stream === 'give' && fx.funnel) this.keep(key, funnel, { ...FUNNELS[fx.funnel], flow: 1, seed: 11 }, { x: l.x0, y: l.y0, dx, dy });
        else if (fx.stream === 'give') this.keep(key, channelBeam, { palette: ramp8(fx.school), flow: 1, seed: 6 }, { x: l.x0, y: l.y0, dx, dy });
        break;
      default:
        break;
    }
  }

  /** One one-shot on a body. */
  private flash(fl: Flash, once: (key: string, fn: () => void) => void): void {
    const fx = fl.fx;
    const fam = fx.family;
    const school = fx.school;
    const key = `flash|${fl.id}`;
    const feet = fl.y + 13;
    switch (fl.kind) {
      case 'swing':
        // The striker's smear: short and steel for the plain swing, edged in the school for an ability (the feral druid's: the client's own strokes).
        if (STROKES.has(fx.look)) {
          once(key, () => this.stroke(fx, fl.x, feet, !!fl.left, fl.tx, fl.tfeet));
          break;
        }
        // (Ferocious Bite is a chest impact alone: no smear.)
        if (fx.look === 'bite') break;
        // (Kick is a boot swung down onto the target, the paw strikes' own motion: no steel smear, the owner, 2026-11-25.)
        if (fx.look === 'kick') {
          once(key, () => this.stroke(fx, fl.x, feet, !!fl.left, fl.tx, fl.tfeet));
          break;
        }
        once(key, () => {
          // Cleave turns a crescent of light round its striker, the other blows swing the school's smear.
          if (fx.blow === 'cleave') this.spawn(cleaveCast, { x: fl.x, y: feet, flip: !!fl.left, seed: 61 });
          else {
            const o: FxOptions = { x: fl.x, y: feet, heavy: !!fx.heavy, flip: !!fl.left, seed: 7 };
            if (fx.heavy) o.palette = ramp8(school);
            this.spawn(slash, o, true, fx.heavy ? Infinity : PLAIN_SLASH_MS);
          }
          // Execute: both hands burn red as the blow falls.
          if (fx.hands) for (const [hx, hy] of handsOf(fl.x, feet, !!fl.left)) this.spawn(bloodlustHand, { x: hx, y: hy, seed: 5 });
        });
        break;
      case 'release':
        // The client icon pops over the hand, whatever the spell is (a weapon ability's release is only for its caster's own effects: no icon).
        if (fam !== 'slash') this.pops.push({ fx, x: fl.x, y: fl.y - 4, p: fl.p });
        // A line's own release on its caster (the rogue's hands and feet, its buffs' casts).
        if (fx.look) once(`${key}|look`, () => this.releasedBy(fx, fl));
        // (A nature cast's release at the hand is the end of its precast: nature_cast_hand, as the pose ends.) The Balance's violet release; Feral Charge's kicked-up dust.
        if (fx.look === 'moonfire' || fx.look === 'starfire') once(`${key}|hand`, () => this.spawn(balanceCastHand, { x: fl.x, y: fl.y, seed: 7 }));
        else if (fx.look === 'charge') once(`${key}|dust`, () => this.spawn(dustLand, { x: fl.x, y: fl.y + 12, seed: 9 }));
        // The shaman's Lightning Shield leaves the hand in the lightning's flash (the bolt's and the chain's start in the missile and the hop).
        if (fam === 'buff' && fx.look === 'lightningshield') once(key, () => this.spawn(lightningFlash, { x: fl.x, y: fl.y, seed: 3 }));
        // The paladin's own, from the hand or the feet it leaves: Divine Favor's release, the judgement's small star on the paladin's chest,
        // Consecration's gathering and Hammer of Justice's swirl on the floor (the hand is 9 px to the side the spell is cast toward, 12 over the feet).
        {
          const to = fl.tx === undefined ? 1 : fl.tx >= fl.x ? 1 : -1;
          const cx = fl.x - 9 * to;
          const feetY = fl.y + 12;
          if (fam === 'strike' && fx.look === 'judgement') once(`${key}|self`, () => this.chestStar(cx, feetY, 0.7));
          if (fam === 'rain' && fx.ground === 'glow' && school === 'holy') once(`${key}|ground`, () => this.spawn(consecrationCast, { x: cx, y: feetY, seed: 33 }));
          if (fx.look === 'justice') once(`${key}|cast`, () => this.spawn(hammerJusticeCast, { x: cx, y: feetY, flip: to < 0, seed: 12 }));
        }
        // Sweeping Strikes: the holy ribbons whirl round the hand for a second (the client's precast, played once).
        if (fx.self === 'sweeping') once(key, () => this.spawn(holyHand, { x: fl.x, y: fl.y, tier: 'low', seed: 3 }, true, 1000));
        // A conjuring ends in a flash at the hand; Cold Snap, which gains no aura, plays its ice on the caster as the cast ends.
        if (fx.utility === 'conjure') once(key, () => this.spawn(conjureFlash, { x: fl.x, y: fl.y, seed: 4 }));
        if (fl.tx === undefined || fl.tfeet === undefined) break;
        if (fam === 'strike' && fx.look === 'judgement') break;
        // (Smite's own light is the star its blow lands in: no strike's light at the release.)
        if (fx.utility === 'coldSnap') once(key, () => this.spawn(coldSnap, { x: fl.tx!, y: fl.tfeet!, ...tall(fl.th), seed: 6 }));
        else if (fam === 'strike' && school === 'holy' && fx.look !== 'smite') once(key, () => this.strike(fl.tx!, fl.tfeet!, fx, 0, fl.th));
        // (A transform's smoke is the landing's, where the body is swapped: not when the cast ends, a moment before.)
        else if (fam === 'afflict' && fx.mark !== 'morph') once(key, () => this.marked(fx, fl.tx!, fl.tfeet!, fl.th, 0));
        // The shaman's nature on the receiver as the cast leaves the hand (an imbue has no aura to land): Nature's Swiftness' jolt on the chest, Rockbiter's restoring light and Windfury's rings at the feet.
        else if (fam === 'buff' && fx.look === 'earthshock') once(key, () => this.spawn(earthShock, { x: fl.tx!, y: fl.tfeet! - 13, seed: 6 }));
        else if (fam === 'buff' && fx.look === 'rockbiter') once(key, () => this.spawn(rockbiterOrbit, { x: fl.tx!, y: fl.tfeet!, ...tall(fl.th), seed: 7 }));
        else if (fam === 'buff' && fx.look === 'windfury') once(key, () => this.spawn(natureRings, { x: fl.tx!, y: fl.tfeet!, ...tall(fl.th), seed: 7 }));
        break;
      case 'landing':
        // A totem's aura on the party, or its slow on a foe's feet: the client's own state models, not the family's.
        if (fx.totem) {
          once(key, () => this.totemLanding(fx, fl.x, feet, fl.th));
          break;
        }
        if (fx.stance) {
          // A stance taken in the fight: its icon over the head.
          once(key, () => this.stance(fx.stance!, fl.x, feet));
        } else if (fx.taunt && fx.look !== 'growl') {
          // A taunt: the fan of red spikes over the taunter's own head (the target's is its impact; Growl's cone is the druid's own).
          once(key, () => this.spawn(tauntHead, { x: fl.x, y: feet, ...tall(fl.th), seed: 9 }));
        } else if (fx.rally) {
          // Battle Shout: the waves roll out from the caster's feet, nothing on the allies.
          once(key, () => this.spawn(battleShout, { x: fl.x, y: feet, flip: !!fl.left, seed: 5 }));
        } else if (fx.look === 'trueshot') {
          // Hunter (aspects): Trueshot Aura's ring (Presence of Mind's model) rises round the caster's feet as the cast ends, nothing on the party.
          once(key, () => this.spawn(presenceOfMind, { x: fl.x, y: feet, seed: 2 }));
        } else if (fx.shoutMark && fx.look !== 'roar') {
          // A shout that weakens: its mark pops over the head of each enemy it reached (the druid's Roar has its own, below).
          once(key, () => this.spawn(fx.shoutMark === 'demo' ? demoShoutHead : howlHead, { x: fl.x, y: feet, ...tall(fl.th), seed: fx.shoutMark === 'demo' ? 3 : 4 }));
        } else if (fx.sting === 'scorpid') {
          // Hunter (stings): Scorpid Sting's violet gathering on the feet (the client's corruption_impactdot_med_base, on the target's base).
          once(key, () => this.spawn(corruptionBase, { x: fl.x, y: feet, seed: 17 }));
        } else if (fx.blow && fam === 'slash') {
          // An aura-only blow (Sunder Armor, Disarm, Concussion Blow) lands its impact with its aura.
          once(key, () => this.blowHit(fx, fl.x, fl.y, feet, fl.th, !!fl.left));
        } else if (fam === 'afflict' || fx.mark === 'fear') {
          if (fam === 'afflict') this.pops.push({ fx, x: fl.x, y: fl.y - 20, p: fl.p });
          // A bleed flows from its landing; a debuff that came with no cast of its own (a judgement's) starts as it lands; a shout's fear on each body it frightens.
          if (fx.bleed) once(key, () => this.spawn(bleed, { x: fl.x, y: feet, ...tall(fl.th), seed: 4 }));
          else {
            // Hammer of Justice's own hit on the chest, before the swirl of the stun it leaves.
            if (fx.look === 'justice') once(`${key}|hit`, () => this.spawn(hammerJusticeHit, { x: fl.x, y: fl.y, seed: 11 }));
            once(key, () => this.marked(fx, fl.x, feet, fl.th, 0.25));
          }
        } else if (fam === 'ward') {
          // Power Word: Shield's bubble, Ice Barrier's dome and Mana Shield's bubble are held (a loop) from their gain, no burst before; a school's Ward
          // swirls once, on the cast; Renew's landing is the client's ripples at the chest.
          if (fx.look === 'pwshield' || heldShell(fx)) break;
          if (fx.shell === 'ward') once(key, () => this.spawn(ward, { x: fl.x, y: feet, palette: wardPalette(school), snow: school === 'frost' ? 1 : 0, ...tall(fl.th), seed: 7 }));
          else if (fx.absorb) once(key, () => this.spawn(shield, { x: fl.x, y: feet, palette: ramp8(school), seed: 7 }));
          // A heal over time of the nature school is Rejuvenation's: five green ribbons in a double helix round the body.
          else if (school === 'nature') once(key, () => this.spawn(rejuvenation, { x: fl.x, y: feet, ...tall(fl.th), seed: 4 }));
          else if (fx.look === 'renew') once(key, () => this.spawn(renewChest, { x: fl.x, y: fl.y, seed: 3 }));
          else once(key, () => this.spawn(hot, { x: fl.x, y: feet, palette: ramp8(school), kind: 'mote', seed: 3 }));
        } else if (fam === 'buff' && (fx.look === 'fireward' || fx.look === 'frostward')) {
          // The client's fireward / frostward impact on the caster's chest: Elemental Mastery, Flametongue Weapon, Frostbrand Weapon.
          const fire = fx.look === 'fireward';
          once(key, () => this.spawn(ward, { x: fl.x, y: feet, palette: fire ? ward.WARD_FIRE : ward.WARD_FROST, snow: fire ? 0 : 1, ...tall(fl.th), seed: 7 }));
        } else if (fam === 'buff' && (fx.look === 'earthshock' || fx.look === 'rockbiter' || fx.look === 'windfury')) {
          // (the shaman's nature looks play at the release, above)
        } else if (fam === 'buff' && fx.look === 'lightningshield') once(key, () => this.spawn(lightningShield, { x: fl.x, y: feet, ...tall(fl.th), seed: 5 }));
        else if (fam === 'buff' && fx.utility) this.utilityLanding(fx, key, fl.x, feet, fl.th, once);
        else if (fam === 'buff' && fx.intellect) once(key, () => this.spawn(intellect, { x: fl.x, y: feet, ...tall(fl.th), seed: 7 }));
        else if (fam === 'buff' && fx.frostArmor) once(key, () => this.spawn(frostArmor, { x: fl.x, y: feet, ...tall(fl.th), seed: 5 }));
        else if (fam === 'buff' && fx.mageArmor) once(key, () => this.spawn(mageArmor, { x: fl.x, y: feet, ...tall(fl.th), seed: 9 }));
        else if (fam === 'buff' && fx.self) once(key, () => this.selfBuff(fx, fl, feet));
        // Ice Block forms in its own flash (ice-block), not in the buff's glow.
        else if (fam === 'buff' && !fx.iceBlock) once(key, () => this.buffOn(fx, fl.x, feet, fl.th));
        // The Roar's mark over the head of each monster it weakens.
        else if (fx.look === 'roar') once(key, () => this.spawn(roarHit, { x: fl.x, y: feet, ...tall(fl.th), seed: 7 }));
        // Prayer of Healing opens its sunburst round its caster as the cast ends.
        else if (fam === 'heal' && fx.mass) once(key, () => this.spawn(prayerOfHealing, { x: fl.x, y: feet, ...tall(fl.th), seed: 5 }));
        // A rogue's ability that lands with its aura, having no blow of its own (Kidney Shot, Rupture): the client's own on the target.
        else if (fam === 'slash' && fx.look) once(key, () => this.landedBy(fx, fl.x, feet, fl.th));
        break;
      case 'impact':
        this.impact(fl, key, feet, once);
        break;
      case 'glow':
        // A party's heal lights each member; a held channel glows round its caster as long as it lasts (Evocation: a cyclone).
        if (fam === 'heal' && fx.mass) once(key, () => this.spawn(prayerOfHealingHit, { x: fl.x, y: feet, ...tall(fl.th), seed: 8 }));
        else if (fam === 'heal') once(key, () => this.spawn(partyHeal, { x: fl.x, y: feet, palette: ramp8(school), seed: 8 }));
        // Tranquility's calm field of glints through the area round the druid (the client's 28 yd, 46 px here: the party's width).
        else if (fx.look === 'tranquility') this.keep(key, tranquility, { seed: 16 }, { x: fl.x, y: feet });
        else if (fx.charge) this.run(fl, key);
        else if (fx.cyclone) this.keep(key, cyclone, { palette: cyclone.CYCLONE_WATER, ...tall(fl.th), seed: 4 }, { x: fl.x, y: feet });
        else this.keep(key, channelGlow, { palette: ramp8(school), seed: 5 }, { x: fl.x, y: feet });
        break;
      case 'star':
        // An arcane interrupt (Counterspell): the client's green rune rings round the caster it cuts.
        if (fx.counter) once(key, () => this.spawn(counterspell, { x: fl.x, y: fl.y + 22, ...tall(fl.th), seed: 2 }));
        // An interrupt: steel white, its rim in the school's tones when it has one.
        else once(key, () => this.spawn(interrupt,{ x: fl.x, y: fl.y + 22, ...(school === 'physical' ? {} : { palette: ramp8(school) }), ...tall(fl.th), seed: 2 }));
        break;
      case 'return':
        once(key, () => this.spawn(leech, { x: fl.x, y: fl.y, dx: (fl.x1 ?? fl.x) - fl.x, dy: (fl.y1 ?? fl.y) - fl.y, palette: ramp8(school), seed: 6 }));
        break;
    }
  }

  /**
   * One of the mage's utility buffs landing on its receiver (render/spell-fx.ts `utility`): Amplify Magic's red rune rings, Dampen Magic's
   * violet haze, Arcane Power's zaps, Combustion's flame ribbons, Presence of Mind's ring on the floor. A conjuring and Cold Snap play at
   * the cast's end (`release`), not on an aura's gain: a conjuring has none, Cold Snap lays none.
   */
  private utilityLanding(fx: SpellFx, key: string, x: number, feet: number, th: number | undefined, once: (key: string, fn: () => void) => void): void {
    const at = { x, y: feet, ...tall(th) };
    switch (fx.utility) {
      case 'amplify':
        once(key, () => this.spawn(amplifyMagic, { ...at, seed: 4 }));
        break;
      case 'dampen':
        once(key, () => this.spawn(dampenMagic, { ...at, seed: 6 }));
        break;
      case 'power':
        once(key, () => this.spawn(arcanePower, { ...at, seed: 5 }));
        break;
      case 'combustion':
        once(key, () => this.spawn(combustion, { ...at, seed: 5 }));
        break;
      case 'presence':
        once(key, () => this.spawn(presenceOfMind, { x, y: feet, seed: 2 }));
        break;
    }
  }

  /** A blow landing on a body, by the family that struck. */
  private impact(fl: Flash, key: string, feet: number, once: (key: string, fn: () => void) => void): void {
    const fx = fl.fx;
    const school = fx.school;
    // Each body the holy dome strikes flashes with the client's high holy star (the chest's flash, no bed of sparkles at the feet).
    if (fx.dome) return once(key, () => void this.spawn(holyShield, { x: fl.x, y: fl.y, bed: 0, seed: 35 }));
    // A totem's burn on a foe: Fire Nova's embers and the client's immolate burst Magma Totem pulses on each foe it reaches.
    if (fx.totem === 'nova') return once(key, () => void this.spawn(fireNovaHit, { x: fl.x, y: feet, palette: SCHOOL.fire, ...tall(fl.th), seed: 21 }));
    if (fx.totem === 'magma') return once(key, () => void this.spawn(immolateBurst, { x: fl.x, y: feet, palette: SCHOOL.fire, ...tall(fl.th), seed: 31 }));
    // Hunter (pet): Mend Pet lands the client's heal_low_base (the priest's Heal tier) on the pet.
    if (fx.look === 'mend') return once(key, () => void this.spawn(priestHeal, { x: fl.x, y: fl.y, tier: 'heal', ...tall(fl.th), seed: 5 }));
    switch (fx.family) {
      case 'slash':
        once(key, () => {
          // The rogue's blows are the client's own models of each spell, on the chest, where the generic one would be (a line's look before
          // a rule's blow: Riposte disarms, but is the rogue's own).
          if (fx.look && this.hitBy(fx, fl.x, fl.y, !!fl.left, fl.th)) return;
          // A warrior's ability lands the client's own impact instead of the steel one.
          if (fx.blow) return this.blowHit(fx, fl.x, fl.y, feet, fl.th, !!fl.left);
          // The feral druid's strokes land as the client's blood: Ferocious Bite's fire-red sparks, a burst of drops for the others (heavier for Ravage,
          // Bash, Pounce and a crit), flung away from the striker.
          if (STROKES.has(fx.look) || fx.look === 'bite' || fx.look === 'bash' || fx.look === 'pounce') {
            if (fx.look === 'bite') this.spawn(ferociousBite, { x: fl.x, y: fl.y, heavy: !!fl.crit, seed: 9 });
            else this.spawn(bloodyBurst, { x: fl.x, y: fl.y, heavy: !!(fl.crit || fx.look === 'ravage' || fx.look === 'bash' || fx.look === 'pounce'), aim: fl.left ? Math.PI : 0, seed: 11 });
          } else {
            const o: FxOptions = { x: fl.x, y: fl.y, heavy: !!(fl.crit || fx.heavy), flip: !!fl.left, seed: 5 };
            if (fx.heavy) o.palette = ramp8(school);
            this.spawn(weaponHit, o);
          }
          // Stormstrike's lightning on the body it struck (the client's shock impact).
          if (fx.look === 'stormstrike') this.spawn(lightningHit, { x: fl.x, y: fl.y, kind: 'shock', seed: 4 });
          // A bleed opens on the body the ability struck; Seal of Command's strike rings both the struck chest and the striker's (the client's impact is on each).
          if (fx.bleed) this.spawn(bleed, { x: fl.x, y: feet, ...tall(fl.th), seed: 4 });
          if (fx.look === 'command') {
            this.spawn(sealStrike, { x: fl.x, y: feet, seed: 8 });
            if (fl.tx !== undefined && fl.tfeet !== undefined) this.spawn(sealStrike, { x: fl.tx, y: fl.tfeet, seed: 9 });
          }
        });
        break;
      case 'strike':
        // Growl is the client's own: a red cone over the head, pointing down at it.
        if (fx.look === 'growl') once(key, () => this.spawn(growl, { x: fl.x, y: feet, ...tall(fl.th), seed: 12 }));
        else if (fx.taunt) once(key, () => this.spawn(tauntHead, { x: fl.x, y: feet, ...tall(fl.th), seed: 9 }));
        // An arcane interrupt draws on the caster it cuts, when its record comes (the `star`), and on no one else.
        else if (fx.counter) break;
        // The warlock's blows with a hit of their own: Searing Pain's scorch and Conflagrate's fire on the chest, Shadowburn's violet fire on the head, Immolate's burst.
        else if (fx.look === 'searing') once(key, () => this.spawn(scorchHit, { x: fl.x, y: fl.y, seed: 2 }));
        else if (fx.look === 'conflagrate') once(key, () => this.spawn(fireImpact, { x: fl.x, y: fl.y, seed: 5 }));
        else if (fx.look === 'shadowburn') once(key, () => this.spawn(shadowburn, { x: fl.x, y: feet - Math.round((fl.th ?? 28) * 0.88), seed: 9 }));
        else if (fx.look === 'immolate') once(key, () => this.spawn(immolate, { x: fl.x, y: feet, ...tall(fl.th), seed: 31 }));
        // Judgement: the client's low holy star on the target's chest (the paladin's own is drawn at the release).
        else if (fx.look === 'judgement') once(key, () => this.judge(fl.x, feet, fl.th));
        // The priest's: Smite's gold star on the chest, Mana Burn's violet flames on the chest (Mind Blast is Shadowburn's, above).
        else if (fx.look === 'smite') once(key, () => this.spawn(smiteHit, { x: fl.x, y: fl.y, seed: 11 }));
        else if (fx.look === 'manaburn') once(key, () => this.spawn(manaBurn, { x: fl.x, y: fl.y, seed: 8 }));
        // Flame Shock's own impact, and Earth Shock's jolt on the chest.
        else if (fx.look === 'flameshock') once(key, () => this.spawn(flameShockHit, { x: fl.x, y: fl.y, seed: 4 }));
        else if (fx.look === 'earthshock') once(key, () => this.spawn(earthShock, { x: fl.x, y: fl.y, seed: 6 }));
        else if (school === 'holy') once(key, () => this.strike(fl.x, feet, fx, 0.22, fl.th));
        else if (school === 'frost') once(key, () => this.spawn(frostHit, { x: fl.x, y: fl.y, seed: 4 }));
        // A direct fire blow (render/spell-fx.ts `fireBlow`): the client's scorch for a cast one, its fire hit for an instant one.
        else if (fx.fireBlow === 'scorch') once(key, () => this.spawn(scorchHit, { x: fl.x, y: fl.y, seed: 2 }));
        else if (fx.fireBlow === 'blast') once(key, () => this.spawn(fireBlastHit, { x: fl.x, y: fl.y, seed: 3 }));
        else once(key, () => this.spawn(boltImpact, { x: fl.x, y: fl.y, palette: ramp9(school), size: 0.6, seed: 4 }));
        break;
      case 'nova':
        // Arcane Explosion's rune circle on each body it strikes; the fire nova's embers (Blast Wave, Fire Nova); the Whirlwind's blow on each
        // body is Decisive Strike's ring (the client's own), Thunder Clap's a spark of lightning; another nova's (a monster's) a burst of its school.
        if (arcaneBurst(fx)) once(key, () => this.spawn(arcaneHit, { x: fl.x, y: feet, ...tall(fl.th), seed: 5 }));
        else if (blastBurst(fx)) once(key, () => this.spawn(blastHit, { x: fl.x, y: feet, ...tall(fl.th), seed: 5 }));
        else if (fx.whirl) once(key, () => this.spawn(decisiveStrike, { x: fl.x, y: fl.y, size: 0.9, seed: 6 }));
        else if (fx.thunder) once(key, () => this.spawn(thunderclapSpark, { x: fl.x, y: fl.y, seed: 33 }));
        else once(key, () => this.spawn(boltImpact, { x: fl.x, y: fl.y, palette: ramp9(school), size: 0.6, seed: 4 }));
        break;
      // A frost channel's tick (Blizzard) drops the client's ice on the body it strikes.
      case 'rain':
        if (iceStorm(fx)) once(key, () => this.spawn(blizzardHit, { x: fl.x, y: feet, ...tall(fl.th), seed: 6 }));
        else once(key, () => this.spawn(boltImpact, { x: fl.x, y: fl.y, palette: ramp9(school), size: 0.6, seed: 4 }));
        break;
      // The column and the arc have their own landing.
      case 'sky':
      case 'lightning':
        break;
      case 'buff':
        // Tranquility's pulse, on the druid and each ally it heals.
        if (fx.look === 'tranquility') once(key, () => this.spawn(tranquilityHit, { x: fl.x, y: feet, ...tall(fl.th), seed: 17 }));
        else once(key, () => this.spawn(boltImpact, { x: fl.x, y: fl.y, palette: ramp9(school), size: 0.6, seed: 4 }));
        break;
      case 'proc':
        // A seal's, an imbue's or a damage shield's blow rides the swing: a small burst of the school on the body.
        // (Bash and Pounce deal nothing, the blow that stuns is a heavy burst of blood and its stun's swirl is held on the head.)
        if (fx.look === 'bash' || fx.look === 'pounce') once(key, () => this.spawn(bloodyBurst, { x: fl.x, y: fl.y, heavy: true, aim: fl.left ? Math.PI : 0, seed: 11 }));
        else once(key, () => this.spawn(boltImpact, { x: fl.x, y: fl.y, palette: ramp9(school), size: 0.5, seed: 4 }));
        break;
      default:
        // A monster's spell of any other family lands as a burst of its school.
        once(key, () => this.spawn(boltImpact, { x: fl.x, y: fl.y, palette: ramp9(school), size: 0.6, seed: 4 }));
    }
  }

  /** One area of the frame. */
  private area(a: Area, once: (key: string, fn: () => void) => void): void {
    const fx = a.fx;
    const school = fx.school;
    const key = `area|${a.id}`;
    if (fx.family === 'nova') {
      once(key, () => {
        if (fx.totem === 'nova') this.spawn(fireNova, { x: a.x, y: a.feet, palette: fireNova.FIRE_NOVA, reach: TOTEM_NOVA_REACH, seed: 4 });
        else if (fx.whirl) {
          // The blade's steel ring and the client's own red cloud carried round the body, from the same moment.
          this.spawn(whirlwind, { x: a.x, y: a.feet, seed: 8 });
          this.spawn(whirlwindSpin, { x: a.x, y: a.feet, seed: 71 });
        } else if (fx.thunder) {
          // Thunder Clap: the shockwave over the floor to the area's own reach, a flash at the caster's chest (each target's is its blow).
          this.spawn(thunderclap, { x: a.x, y: a.feet, reach: 30, seed: 31 });
          this.spawn(thunderclapSpark, { x: a.x, y: a.feet - 13, seed: 33 });
        }
        // Demoralizing Roar: three waves of white crescents run out along the ground both ways (each monster it weakens gets its mark: `flash`).
        else if (fx.look === 'roar') this.spawn(roar, { x: a.x, y: a.feet, seed: 3 });
        // Psychic Scream: the client's three grey rings opening on the floor round the caster.
        else if (fx.look === 'scream') this.spawn(intimidatingShout, { x: a.x, y: a.feet, seed: 5 });
        // Holy Nova: the client's dome of gold light swelling out of the ground, its stars flung over the floor.
        else if (fx.dome) this.spawn(holyNova, { x: a.x, y: a.feet, seed: 15 });
        // Demoralizing Shout's crescents (a physical shout that weakens).
        else if (fx.shoutMark && school === 'physical') this.spawn(demoShout, { x: a.x, y: a.feet, seed: 6 });
        else if (fx.cone && a.hand && a.toward !== undefined) {
          // From the hand toward the other side, its own length (CONE_REACH): it doesn't stretch to a body standing farther off.
          const [hx, hy] = a.hand;
          const dx = a.toward - hx;
          const frost = school === 'frost';
          this.spawn(cone, { x: hx, y: hy, flip: dx < 0, reach: CONE_REACH, palette: frost ? cone.CONE_FROST : ramp8(school), flakes: frost ? 1 : 0, seed: 6 });
        } else if (arcaneBurst(fx)) {
          this.spawn(arcaneExplosion, { x: a.x, y: a.feet, reach: ARCANE_REACH, seed: 3 });
        } else if (blastBurst(fx)) {
          this.spawn(blastWave, { x: a.x, y: a.feet, reach: BLAST_REACH, seed: 3 });
        } else if (school === 'frost' && !fx.shout) {
          // The client's Frost Nova: shockwave rings turning out over the floor, no icicles (the ice that stays is on the rooted bodies, frozen).
          this.spawn(frostNova, { x: a.x, y: a.feet, reach: FROST_NOVA_REACH, seed: 4 });
        } else {
          const kind = novaKind(fx);
          // A physical shout reads in anger's red, a physical blow's shock in the weapons' warm tones.
          const palette = kind === 'shout' && school === 'physical' ? RAGE : ramp8(school);
          this.spawn(nova, { x: a.x, y: a.feet, kind, palette, reach: 30, crackle: school === 'storm' ? 1 : 0, seed: 3 });
        }
      });
    } else if (fx.family === 'rain') {
      // A fire channel is Rain of Fire's meteors on lava; the other schools' (and the ranged class's arrows) keep the library's rain.
      if (a.held && fx.look === 'volley') this.keep(key, volley, { seed: 5 }, { x: a.x, y: a.feet, w: a.w });
      // A frost channel is the client's Blizzard: glowing ice falling at an angle over the pack, a frosty cloud circling low on the floor.
      else if (a.held && iceStorm(fx)) this.keep(key, blizzard, { seed: 9 }, { x: a.x, y: a.feet, w: a.w });
      else if (a.held && rainKind(fx) === 'fire') this.keep(key, rainOfFire, { seed: 41 }, { x: a.x, y: a.feet, w: a.w });
      else if (a.held) this.keep(key, rain, { palette: ramp8(school), kind: rainKind(fx), seed: 5 }, { x: a.x, y: a.feet, w: a.w });
      // A holy ground that burns (Consecration, and any holy area of the kind) is the client's cracked floor of gold, its gathering at the caster's feet is the release's.
      else if (fx.ground === 'glow' && school === 'holy') once(key, () => this.spawn(consecration, { x: a.x, y: a.feet, w: a.w, seed: 31 }));
      // A one-shot fire area erupts in the client's Flamestrike pillar, in its own colours (every Flamestrike, Fire Storm, Flame Spike).
      else if (school === 'fire' && fx.ground !== 'glow') once(key, () => this.spawn(flamestrike, { x: a.x, y: a.feet, w: a.w, seed: 7 }));
      else once(key, () => this.spawn(groundBurst, { x: a.x, y: a.feet, palette: ramp8(school), w: a.w, kind: fx.ground === 'glow' ? 'glow' : 'column', seed: 7 }));
    }
  }

  /**
   * A feral stroke's smear in front of the striker (feet at x, `feet`; `left`: facing left, a monster's), the client's own: Claw's blood streaks, Shred's
   * and Ravage's two passes, Rip's two broad arcs, Swipe's wide sweep (once for all the bodies it hits), Maul's ghost bear head, Rake's panther's.
   */
  private stroke(fx: SpellFx, x: number, feet: number, left: boolean, tx?: number, tfeet?: number): void {
    const o: FxOptions = { x, y: feet, flip: left };
    // The paws (Maul, Rake) land ON the body they strike: the paw comes down where it stands, at its feet's depth, over its body (the strokes are on the front layer,
    // drawn after the bodies), not at the fixed reach that falls short of a monster standing farther off (the owner, 2026-11-25).
    const paw: FxOptions = tx === undefined ? o : { ...o, y: tfeet ?? feet, reach: Math.min(PAW_REACH_MAX, Math.max(PAW_REACH_MIN, Math.round(Math.abs(tx - x)) - 2)) };
    switch (fx.look) {
      case 'claw':
        this.spawn(clawStrike, { ...o, passes: 1, seed: 5 });
        break;
      case 'shred':
      case 'ravage':
        this.spawn(clawStrike, { ...o, passes: 2, seed: 5 });
        break;
      case 'rip':
        this.spawn(swipe, { ...o, wide: false, seed: 8 });
        break;
      case 'swipe':
        if (this.fresh('swipe', x)) this.spawn(swipe, { ...o, wide: true, seed: 8 });
        break;
      case 'maul':
        this.spawn(maul, { ...paw, seed: 3 });
        break;
      case 'rake':
        this.spawn(rake, { ...paw, seed: 6 });
        break;
      case 'kick':
        this.spawn(kickBoot, { ...paw, seed: 4 });
        break;
      default:
        break;
    }
  }

  /**
   * A totem's aura or slow landing on a body whose feet are at (x, feet) (render/spell-fx.ts totemFx): gold stars climbing the body
   * (the client's lesserheal_base: the buffs, Healing Stream), mana-blue ones (manainfuse_base: Mana Spring), Mana Tide's whirl closing
   * in on the feet, Earthbind's violet dust on a foe's.
   */
  private totemLanding(fx: SpellFx, x: number, feet: number, th?: number): void {
    switch (fx.totem) {
      // (Earthbind's slow is the held slowed ground, `lastingLoop` of `slows`: no landing of its own.)
      case 'bind':
        break;
      case 'blue':
      case 'tide':
        this.spawn(totemAura, { x, y: feet, palette: totemAura.MANA_BLUE, kind: fx.totem, amount: fx.totem === 'blue' ? TOTEM_AMOUNT : 1, ...tall(th), seed: 12 });
        break;
      default:
        this.spawn(totemAura, { x, y: feet, palette: totemAura.TOTEM_GOLD, kind: 'gold', amount: TOTEM_AMOUNT, ...tall(th), seed: 12 });
    }
  }

  /** A warrior's ability on its target's chest at (x, y), its feet at `feet`: the client's own impact of the spell, then a bleed's drops. */
  private blowHit(fx: SpellFx, x: number, y: number, feet: number, th: number | undefined, left: boolean): void {
    const at = { x, y, flip: left };
    switch (fx.blow) {
      case 'decisive':
        this.spawn(decisiveStrike, { ...at, seed: 6 });
        break;
      // (the owner, 2026-11-25: Rend and Execute a little too bloody, Bloodthirst less: a share of the client's twelve jets, a smaller flash.)
      case 'blood':
        this.spawn(bloodyExplosion, { ...at, amount: 0.55, size: 0.85, seed: 3 });
        break;
      case 'thirst':
        this.spawn(bloodyExplosion, { ...at, amount: 0.3, size: 0.7, seed: 3 });
        break;
      case 'maim':
        this.spawn(maimHit, { ...at, seed: 4 });
        break;
      case 'sunder':
        this.spawn(sunderHit, { ...at, seed: 5 });
        break;
      case 'disarm':
        this.spawn(disarmHit, { ...at, seed: 8 });
        break;
      case 'bash':
        this.spawn(shieldBashHit, { ...at, seed: 21 });
        break;
      case 'slam':
        this.spawn(slamHit, { ...at, seed: 22 });
        break;
      case 'cleave':
        this.spawn(cleaveHit, { ...at, seed: 62 });
        break;
      // Hunter (stings): Counterattack's rings close on the feet.
      case 'counter':
        this.spawn(slowingStrike, { x, y: feet, seed: 19 });
        break;
    }
    // A bleed opens on the body the ability struck (Rend), after the burst.
    if (fx.bleed) this.later.push({ at: this.clock + BLEED_AFTER_MS, fn: () => void this.spawn(bleed, { x, y: feet, ...tall(th), seed: 4 }) });
  }

  /** A self buff of the warrior's on its caster at (fl.x, feet): the client's own picture of it, else the school's glow. */
  private selfBuff(fx: SpellFx, fl: Flash, feet: number): void {
    const at = { x: fl.x, y: feet };
    const left = !!fl.left;
    switch (fx.self) {
      case 'wall':
        this.spawn(shieldWall, { ...at, seed: 7 });
        break;
      case 'block':
        this.spawn(shieldBlock, { ...at, flip: left, seed: 8 });
        break;
      case 'laststand':
        this.spawn(lastStand, { ...at, seed: 11 });
        break;
      case 'sweeping':
        this.spawn(sealCrown, { ...at, seed: 6 });
        break;
      case 'bloodrage':
        this.spawn(beastRage, { ...at, flip: left, seed: 7 });
        break;
      case 'deathwish':
        for (const [hx, hy] of handsOf(fl.x, feet, left)) this.spawn(deathWishHand, { x: hx, y: hy, seed: 6 });
        break;
      default:
        this.spawn(buff, { ...at, palette: ramp8(fx.school), seed: 9 });
    }
  }

  /** A hero's run at their target (Charge), asked for each frame it lasts: the dust where they set off, the red trail kept on their chest, the dust where they stop (`step`). */
  private run(fl: Flash, key: string): void {
    const feet = fl.y + 13;
    const left = !!fl.left;
    let r = this.runs.get(key);
    if (r?.ended) return;
    if (!r) {
      this.runs.set(key, (r = { x: fl.x, feet, left, seen: true, ended: false }));
      this.spawn(dustLand, { x: fl.x, y: feet, bias: 1, flip: left, seed: 52 });
    }
    [r.x, r.feet, r.seen] = [fl.x, feet, true];
    this.keep(key, chargeTrail, { flip: left, seed: 51 }, { x: fl.x, y: fl.y });
  }

  /** A stance's icon over the head of a warrior standing at (x, feet): taken in a fight (a cast of the form), or by the hero's own pick on the road (`ZoneView.stance`). */
  stance(form: Stance, x: number, feet: number): void {
    this.spawn(STANCE_FX[form], { x, y: feet, seed: form === 'battle' ? 4 : form === 'defensive' ? 5 : 6 });
  }

  /** A hunter's aspect taken by the hero on the road (the posture event): the nature release at both hands and the animal over the head, as a fight's cast plays them (Hunter, aspects lane). */
  takeAspect(look: Aspect, x: number, feet: number): void {
    if (!this.fresh('aspect', x)) return;
    for (const hx of [x + HAND[0], x + HAND[0] - 12]) this.spawn(natureHand, { x: hx, y: feet + HAND[1], seed: 5 });
    this.spawn(aspect, { x, y: feet, animal: look, seed: 1 });
  }

  /** A holy strike on a target (feet at x, feet): the light alone (Smite, Holy Shock, Exorcism, a monster's), no hammer. */
  private strike(x: number, feet: number, _fx: SpellFx, ahead: number, th?: number): void {
    if (!this.fresh('strike', x)) return;
    const inst = this.spawn(judgement, { x, y: feet, palette: SCHOOL.holy, hammer: false, ...tall(th), seed: 5 });
    if (ahead) inst.update(ahead);
  }

  /** A judgement on a target (feet at x, feet, `th` tall): the client's low holy star on its chest; the blow's records and its debuff's landing are one. */
  private judge(x: number, feet: number, th?: number): void {
    if (!this.fresh('strike', x)) return;
    this.chestStar(x, feet, 1, th);
  }

  /** The client's low holy star flaring on a chest (`feet` the body's ground line): `size` its scale (the paladin's own is smaller), `th` the body's height. */
  private chestStar(x: number, feet: number, size: number, th = 28): void {
    const up = Math.round(th * 0.47);
    this.spawn(holyImpact, { x, y: feet - up, kind: 'low', floor: up, size, seed: 7 });
  }

  /**
   * A mark that lasts on a body (issues #87, #113): the landing's one-shot plays on its own (the `landing` flash), and this holds the
   * mark's loop from the aura's gain to its fade, moved with the body each frame and let go (fading) when the aura leaves the frame:
   * a damage over time keeps seeping, a heal over time keeps drifting, a Hunter's Mark keeps its sigil over the head, a stun its stars.
   */
  private lasting(a: Aura): void {
    // A transform keeps no mark over the head: the victim is the creature it names (render/combat.ts), and its change was a puff of smoke.
    if (a.fx.mark === 'morph') return;
    const [mod, o] = lastingLoop(a.fx);
    // The rages' and Death Wish's hands burn red on both hands of the warrior while the aura lasts.
    if (a.fx.self === 'bloodrage' || a.fx.self === 'deathwish') {
      const [r, l] = handsOf(a.x, a.feet, !!a.left);
      this.keep(`aura|${a.id}|r`, mod, o, { x: r[0], y: r[1] });
      this.keep(`aura|${a.id}|l`, mod, o, { x: l[0], y: l[1] });
      return;
    }
    // Enrage burns in the hand, Inner Focus holds the client's rings there (its loop's anchor) and Cold Blood its knot (the feet of a body that
    // faces its foes, 9 px ahead and 12 up); the others are on the body's feet.
    // Ice Block ends in its facets bursting where the boulder stood (the aura is let go: it ran out, or was broken).
    const end = a.fx.iceBlock ? (last: FxOptions) => this.spawn(iceShatter, { ...o, ...tall(a.th), x: last.x, y: last.y }) : undefined;
    const hand = a.fx.look === 'enrage' || a.fx.look === 'focus' || a.fx.look === 'coldblood';
    this.keep(`aura|${a.id}`, mod, { ...o, ...tall(a.th) }, hand ? { x: a.x + HAND[0], y: a.feet + HAND[1] } : { x: a.x, y: a.feet }, end);
  }

  /**
   * A weapon ability's caster, or a buff's, at its cast: what the client draws on the caster's hand or feet. A weapon ability's release is
   * on the chest (x, feet − 13) of a caster who faces `left` or right; a buff's on the hand (the pixelfx hand: 9 ahead, 12 up).
   */
  private releasedBy(fx: SpellFx, fl: Flash): void {
    const flip = !!fl.left;
    if (fx.family === 'slash') {
      const feet = fl.y + 13;
      const [hx, hy] = [fl.x + (flip ? -HAND[0] : HAND[0]), feet + HAND[1]];
      switch (fx.look) {
        case 'backstab':
          this.spawn(backstabCast, { x: fl.x, y: feet, seed: 3 });
          break;
        case 'eviscerate':
          this.spawn(eviscerateHand, { x: hx, y: hy, flip, seed: 5 });
          break;
        case 'rupture':
        case 'expose':
          this.spawn(bloodlustHand, { x: hx, y: hy, flip, seed: 3 });
          break;
        case 'kidney':
          this.spawn(kidneyShotCast, { x: fl.x, y: feet, seed: 5 });
          break;
        case 'cheapshot':
          this.spawn(sapCast, { x: fl.x, y: feet, seed: 6 });
          break;
        case 'gouge':
          this.spawn(gougeHand, { x: hx, y: hy, flip, seed: 9 });
          break;
        default:
          break;
      }
      return;
    }
    // A buff: its release is on the hand already.
    switch (fx.look) {
      // Hunter (aspects): an aspect's nature release, Rapid Fire's and Quick Shots' magic release, at both hands (the weapon hand ahead, the other 12 px behind it).
      case 'hawk':
      case 'monkey':
      case 'cheetah':
      case 'rapidfire':
      case 'quickshots': {
        const nature = fx.look === 'hawk' || fx.look === 'monkey' || fx.look === 'cheetah';
        for (const hx of [fl.x, fl.x - (flip ? -12 : 12)]) this.spawn(nature ? natureHand : divineFavorCast, { x: hx, y: fl.y, seed: nature ? 5 : 3 });
        break;
      }
      case 'evasion':
      // Hunter (pet): Bestial Wrath's cast is the client's magic_cast_hand at both hands, as Evasion's.
      case 'bestial':
        this.spawn(divineFavorCast, { x: fl.x, y: fl.y, flip, seed: 3 });
        break;
      case 'coldblood':
        this.spawn(coldBlood, { x: fl.x, y: fl.y, flip, seed: 3 });
        break;
      case 'flurry':
        this.spawn(holyHand, { x: fl.x, y: fl.y, flip, tier: 'low', seed: 3 }, true, FLURRY_HAND_MS, true);
        break;
      default:
        break;
    }
  }

  /** The client's own blow on a body (feet at (x, y + 13), chest at y) for a rogue's weapon ability: false when the line has none (the generic blow plays). */
  private hitBy(fx: SpellFx, x: number, y: number, flip: boolean, th?: number): boolean {
    const chest = th === undefined ? {} : { chest: -Math.max(10, Math.round(th * 0.46)) };
    switch (fx.look) {
      case 'sinister':
        this.spawn(sinisterStrike, { x, y: y + 13, ...chest, seed: 6 });
        return true;
      case 'backstab':
      case 'gouge':
        this.spawn(backstabHit, { x, y: y + 13, ...chest, seed: 4 });
        return true;
      case 'ghostly':
        this.spawn(ghostlyStrike, { x, y: y + 13, ...chest, seed: 3 });
        return true;
      case 'riposte':
        this.spawn(riposte, { x, y: y + 13, ...chest, seed: 8 });
        return true;
      case 'hemorrhage':
        this.spawn(bloodyExplosion, { x, y, seed: 7 });
        return true;
      case 'eviscerate':
        this.spawn(eviscerateHit, { x, y, flip, seed: 6 });
        return true;
      case 'kick':
        // Only the boot (the swing's kick-boot): no starburst on the chest (the owner, 2026-11-25).
        return true;
      case 'feint':
        this.spawn(feint, { x, y, seed: 12 });
        return true;
      default:
        return false;
    }
  }

  /** What an ability that lands with its aura (no blow of its own) draws on its target at (x, feet): the bleeds' explosion, the crest over the head, the stuns' burst. */
  private landedBy(fx: SpellFx, x: number, feet: number, th?: number): void {
    // (Several auras of one ability gain together: Kidney Shot's stun and its damage taken.)
    if (!this.fresh(`land-${fx.look}`, x)) return;
    switch (fx.look) {
      case 'rupture':
      case 'garrote':
        this.spawn(bloodyExplosion, { x, y: feet - 13, seed: 7 });
        break;
      case 'expose':
        this.spawn(exposeArmor, { x, y: feet, ...tall(th), seed: 9 });
        break;
      case 'kidney':
      case 'cheapshot':
        this.spawn(cheapShotHit, { x, y: feet - 13, seed: 8 });
        break;
      default:
        break;
    }
  }

  /** Hunter (stings): a sting lands where it flew to (the target's chest at (x1, y1)): Serpent Sting's burst (Scorpid Sting's gathering lands on the feet with its aura, Wyvern Sting's Zs are held). */
  private stingLands(fl: Flight): void {
    if (fl.sting === 'serpent') this.spawn(bestowDisease, { x: fl.x1, y: fl.y1, seed: 21 });
  }

  /** A debuff on a target, drawn as its `mark` says (a judgement's lights the target as the judgement does). `dedupe`: the same blow's other records don't start it twice. */
  private marked(fx: SpellFx, x: number, feet: number, th: number | undefined, ahead: number, dedupe = true): void {
    if (fx.look === 'judgement') return this.judge(x, feet, th);
    // A hard stun has no landing of its own: the client's swirl is held over the head from the aura's gain (lasting).
    if (fx.mark === 'stun') return;
    // A transform's smoke, where the body is swapped (the change and its undoing each play it, however close together): from its first instant.
    if (fx.mark === 'morph') {
      this.spawn(polymorph, { x, y: feet, ...tall(th), seed: 6 });
      return;
    }
    if (dedupe && !this.fresh('mark', x)) return;
    const school = fx.school;
    const palette = ramp8(school);
    const h = tall(th);
    // The druid's debuffs, the client's own: the swarm is its held loop alone, Faerie Fire's butterflies land gold on the head, Feral Charge roots at the feet.
    if (fx.look === 'swarm') return;
    let inst: FxInstance;
    if (fx.look === 'faerie') inst = this.spawn(faerieFire, { x, y: feet, ...h, seed: 5 });
    else if (fx.look === 'charge') inst = this.spawn(slowRoot, { x, y: feet, seed: 14 });
    else switch (fx.mark ?? 'curse') {
      case 'control':
        inst = this.spawn(stun, { x, y: feet, palette, ...h, seed: 3 });
        break;
      case 'incapacitate':
        inst = this.spawn(repentance, { x, y: feet, ...h, seed: 9 });
        break;
      case 'dot':
        // Shadow Word: Pain's landing is the client's chest burst of violet streaks, ink and smoke (its lasting mark stays the shadow loop).
        if (fx.look === 'pain') {
          inst = this.spawn(shadowWordPain, { x, y: feet, ...h, seed: 41 });
          // A skull of dark energy over the head, the warlock's curse skull in the priest's blue-violet.
          this.spawn(curseSkull, { x, y: feet, kind: 'pain', ...h, seed: 6 });
        }
        else inst = this.spawn(dot, { x, y: feet, palette, kind: dotKind(school), ...h, seed: 13 });
        break;
      case 'fear':
        inst = this.spawn(fear, { x, y: feet, ...h, seed: 53 });
        break;
      // The breath of a silence is held (lastingLoop): nothing lands before it.
      case 'silence':
        return;
      // Hunter (stings): Hunter's Mark's three sights close on the chest (its arrow over the head is the held loop).
      case 'sigil':
        inst = this.spawn(huntersMark, { x, y: feet - Math.round((th ?? 28) * 0.47), seed: 12 });
        break;
      case 'flicker':
        // Vampiric Embrace's landing is the client's sunburst of violet streaks on the chest (its lasting mark stays the faint flicker).
        if (fx.embrace) inst = this.spawn(vampiricEmbrace, { x, y: feet - Math.round((th ?? 28) * 0.5), seed: 7 });
        else inst = this.spawn(mark, { x, y: feet, kind: 'flicker', palette, ...h, seed: 12 });
        break;
      case 'crack':
        inst = this.spawn(mark, { x, y: feet, kind: 'crack', ...h, seed: 12 });
        break;
      case 'plague':
        inst = this.spawn(corruption, { x, y: feet, ...h, seed: 21 });
        break;
      default:
        // The warlock's curses are the client's own: a skull (agony red with horns, weakness purple on its bones, exhaustion green) or a small storm cloud over the head.
        if (fx.look === 'agony' || fx.look === 'weakness' || fx.look === 'exhaustion') inst = this.spawn(curseSkull, { x, y: feet, kind: fx.look, ...h, seed: 6 });
        else if (fx.look === 'elements') inst = this.spawn(curseElements, { x, y: feet, ...h, seed: 7 });
        else inst = this.spawn(curse, { x, y: feet, palette, ...h, seed: 6 });
    }
    if (ahead) inst.update(ahead);
  }

  /** A buff landing on its receiver at (x, feet): Life Tap's and Dark Pact's, Demon Skin's plate and Amplify Curse's ring are the client's own, the others glow in their school. */
  private buffOn(fx: SpellFx, x: number, feet: number, th?: number): void {
    // The priest's, each its client model: Fortitude's column and rune, Divine Spirit's gathering, Inner Fire's crown, Power Infusion's blue light,
    // Inner Focus's pinwheel of ribbons, Fade's rings and pixies (the body's own half transparency is drawn by the scene: render/combat.ts `Veil`).
    if (fx.look === 'fortitude') this.spawn(fortitude, { x, y: feet, ...tall(th), seed: 4 });
    else if (fx.look === 'spirit') this.spawn(divineSpirit, { x, y: feet, ...tall(th), seed: 6 });
    else if (fx.look === 'innerfire') this.spawn(sealCrown, { x, y: feet, ...tall(th), seed: 6 });
    else if (fx.look === 'infusion') this.spawn(arcanePower, { x, y: feet, ...tall(th), seed: 5 });
    else if (fx.look === 'focus') this.spawn(divineFavor, { x, y: feet, ...tall(th), seed: 5 });
    else if (fx.veil === 'fade') this.spawn(fade, { x, y: feet, ...tall(th), seed: 4 });
    else if (fx.tap === 'life') this.spawn(lifeTap, { x, y: feet, seed: 5 });
    else if (fx.tap === 'pact') this.spawn(darkPact, { x, y: feet, ...tall(th), seed: 8 });
    else if (fx.skin) this.spawn(demonSkin, { x, y: feet, ...tall(th), seed: 6 });
    else if (fx.look === 'amplify') this.spawn(amplifyCurse, { x, y: feet, ...tall(th), size: 0.7, seed: 8 });
    // The druid's: the Mark of the Wild's paw (and Nature's Grasp's), Thorns' streaks, Innervate's blue light, the chest burst of Nature's Swiftness and Omen of
    // Clarity, Tiger's Fury's blot over the head, Enrage's fire in the hand; Tranquility's channel is its held field alone.
    else if (fx.look === 'wild') this.spawn(markWild, { x, y: feet, ...tall(th), seed: 11 });
    else if (fx.look === 'thorns') this.spawn(thorns, { x, y: feet, ...tall(th), seed: 12 });
    else if (fx.look === 'touch') this.spawn(innervate, { x, y: feet, ...tall(th), seed: 5 });
    else if (fx.look === 'swiftness') this.spawn(naturesSwiftness, { x, y: feet, ...tall(th), seed: 18 });
    else if (fx.look === 'fury') this.spawn(tigersFury, { x, y: feet, ...tall(th), seed: 4 });
    else if (fx.look === 'enrage') this.spawn(enrage, { x: x + 9, y: feet - 12, seed: 6 });
    else if (fx.look === 'tranquility') return;
    // Hunter (pet): Bestial Wrath's red skull (the warrior's rages') over the pet's head alone: it lands with the aura, on the pet.
    else if (fx.look === 'bestial') this.spawn(beastRage, { x, y: feet, ...tall(th), seed: 7 });
    // The paladin's: Divine Favor's focusing on the chest, a seal's rising crown, an aura's runes on the floor, Holy Shield's burst at the shield, a blessing's pillar
    // (Righteous Fury's look is `righteous` here, the library's `fury`).
    else if (fx.look === 'favor') this.spawn(divineFavor, { x, y: feet, ...tall(th), seed: 5 });
    else if (fx.seal) this.spawn(sealCrown, { x, y: feet, ...tall(th), seed: 6 });
    else if (fx.aura) this.spawn(paladinAura, { x, y: feet, aura: fx.aura, seed: 1 });
    else if (fx.bulwark) this.shieldUp(x, feet);
    else if (fx.look && BLESSING_LOOKS.has(fx.look)) {
      const look = fx.look === 'righteous' ? 'fury' : fx.look;
      this.spawn(blessingRune, { x, y: feet, look, ...tall(th), seed: 4 });
      // And its emblem over the head, as a stance's icon, drawn by pixelfx (the fist, the cross, the helm, the shield, the crown, the winged sword).
      if (fx.emblem) this.spawn(blessingLogo, { x, y: feet, look, emblem: fx.emblem, ...tall(th), seed: 4 });
    }
    // The rogue's: Slice and Dice (held, below), Evasion (the Fade veil is the scene's), Adrenaline Rush's, Blade Flurry's crown; Cold Blood's cast is on the hand at the release, its knot held by the aura.
    else if (fx.look === 'evasion') this.spawn(fade, { x, y: feet, ...tall(th), seed: 4 });
    else if (fx.look === 'adrenaline') this.spawn(presenceOfMind, { x, y: feet, seed: 2 });
    else if (fx.look === 'flurry') this.spawn(sealCrown, { x, y: feet, ...tall(th), seed: 6 });
    else if (fx.look === 'coldblood') return;
    else if (fx.look === 'slicedice') return;
    // Hunter (aspects): an aspect's animal over the head (its two gains land together: one), Deterrence's ring; the others (Rapid Fire, Quick Shots, Feign Death, Trueshot's party) have nothing on the body.
    else if (fx.look === 'hawk' || fx.look === 'monkey' || fx.look === 'cheetah') {
      if (this.fresh('aspect', x)) this.spawn(aspect, { x, y: feet, animal: fx.look, ...tall(th), seed: 1 });
    } else if (fx.look === 'deterrence') {
      if (this.fresh('deterrence', x)) this.spawn(deterrence, { x, y: feet, seed: 2 });
    } else if (fx.look === 'rapidfire' || fx.look === 'quickshots' || fx.look === 'trueshot' || fx.look === 'feign') return;
    else this.spawn(buff, { x, y: feet, palette: ramp8(fx.school), seed: 9 });
  }

  /** Holy Shield going up on the one who raises it (standing at x): the burst is at their shield hand, turned with them, the way the precast finds a hand. */
  private shieldUp(x: number, feet: number): void {
    const p = this.party.find((q) => Math.abs((this.acts?.get(q.mate)?.x ?? q.home) - x) < 1.5);
    const left = !!(p && this.acts?.get(p.mate)?.left);
    const drop = 30;
    this.spawn(holyShield, { x: x + (left ? -6 : 6), y: feet - drop, drop, flip: left, seed: 35 });
  }

  private landHeal(h: PendingHeal): void {
    h.done = true;
    // The paladin's two have the client's own: Holy Light's shower of light, Lay on Hands' orbs and ribbons (by line); the priest's four direct heals
    // a tier each of one effect (its default gold: the school's ramp is not passed); a nature heal (Healing Touch, Regrowth, Swiftmend; the shaman's
    // Healing Wave) is the client's butterflies spiralling up the body; any other heal the school's glow.
    const tier = h.look ? HEAL_TIER[h.look] : undefined;
    if (h.look === 'holylight') this.spawn(holyLight, { x: h.x, y: h.y, ...tall(h.th), seed: 5 });
    else if (h.look === 'layonhands') this.spawn(layOnHands, { x: h.x, y: h.y, ...tall(h.th), seed: 7 });
    else if (tier) this.spawn(priestHeal, { x: h.x, y: h.y, tier, ...tall(h.th), seed: 5 });
    else if (h.school === 'nature') this.spawn(restoration, { x: h.x, y: h.y, ...tall(h.th), seed: 5 });
    else this.spawn(holyHeal, { x: h.x, y: h.y, palette: ramp8(h.school), ...tall(h.th), seed: 2 });
  }

  /* ---------- what the scenes ask for ---------- */

  /**
   * The level-up on the hero at (x, feet), while `left` (ms) of it remains: it starts when `left` rises (a new level) and
   * follows the hero. The scenes pass the view's `ding`.
   */
  levelUp(left: number, x: number, feet: number): void {
    if (left > this.ding.left) this.ding.fx = this.spawn(levelUp, { x, y: feet, seed: 11 }, false);
    this.ding.left = left;
    if (left <= 0) this.ding.fx = null;
    else if (this.ding.fx) {
      this.ding.fx.options.x = x;
      this.ding.fx.options.y = feet;
    }
  }

  /** The hearthstone being cast by `key` standing at (x, feet): a loop that goes on while it is asked for each frame. */
  hearthCast(key: string, x: number, feet: number): void {
    this.keep(`hearth|${key}`, hearthCast, { seed: 4 }, { x, y: feet });
  }

  /**
   * The hearthstone's jump of `key` standing at (x, feet): starts hearth-out the first time it is asked for. True once the
   * body should be hidden (the flash covers it), `GONE_MS` into the effect.
   */
  hearthOut(key: string, x: number, feet: number): boolean {
    const cast = this.held.get(`hearth|${key}`);
    cast?.fx.stop();
    this.held.delete(`hearth|${key}`);
    return this.jump(`out|${key}`, hearthOut, { x, y: feet, seed: 6 }).t * 1000 >= GONE_MS;
  }

  /**
   * An arrival by hearthstone of `key` standing at (x, feet): starts hearth-in the first time it is asked for. True once the
   * body shows (the effect says when: it flashes in from white).
   */
  hearthIn(key: string, x: number, feet: number): boolean {
    const inst = this.jump(`in|${key}`, hearthIn, { x, y: feet, seed: 7 });
    return hearthIn.actorAlpha(inst.t) >= 1;
  }

  private jump(key: string, mod: FxModule, opts: FxOptions): FxInstance {
    let o = this.jumps.get(key);
    if (!o) this.jumps.set(key, (o = { fx: this.spawn(mod, opts), seen: true }));
    o.seen = true;
    return o.fx;
  }

  /**
   * A node `h` px tall picked at (x, feet) (a gathering quest's, `key` its own): pixelfx's gather, leaflets off an herb or
   * chips off a vein (`ore`), started the first time it is asked for.
   */
  pick(key: string, x: number, feet: number, h: number, ore: boolean): void {
    this.jump(`pick|${key}`, gather, { x, y: feet, h, chips: ore, palette: ore ? STEEL : SCHOOL.nature, seed: 5 });
  }

  /** The resurrection's light on a body lying at (x, feet): a loop that goes on while it is asked for each frame. */
  rez(key: string, x: number, feet: number): void {
    this.keep(`rez|${key}`, rez, { seed: 14 }, { x, y: feet });
  }

  /* ---------- drawing ---------- */

  /**
   * Composites one layer over what the canvas holds (the scene's W×H pixels): `back` before the bodies, `front` over
   * them, with the client icons popping last. The context's translation (the juice's shake) is read and followed.
   */
  draw(g: CanvasRenderingContext2D, layer: 'back' | 'front'): void {
    const lives = this.live.filter((l) => layer === 'front' || l.back);
    if (lives.length) this.composite(g, layer, lives);
    if (layer === 'front') for (const p of this.pops) popIcon(g, p.fx, p.x, p.y, p.p);
  }


  private composite(g: CanvasRenderingContext2D, layer: 'back' | 'front', lives: readonly Live[]): void {
    if (this.frame.w !== W) {
      this.frame = createFrame(W, H);
      this.flown = createFrame(W, H);
    }
    const m = g.getTransform();
    const ox = -Math.round(m.e);
    const oy = -Math.round(m.f);
    const flights = [...this.flights.values()].filter((fl) => fl.fx && fl.cut);
    const flying = new Set(flights.map((fl) => fl.fx));
    this.place(this.frame, ox, oy);
    for (const l of lives) if (!flying.has(l.fx)) l.fx.draw(this.frame, layer);
    const img = g.getImageData(0, 0, W, H);
    const bg = new Uint32Array(img.data.buffer);
    composite(this.frame, img.data, bg);
    if (flights.length && layer === 'front') {
      // The bolts on their own layer, cut behind the hand they left.
      this.place(this.flown, ox, oy);
      for (const fl of flights) fl.fx!.draw(this.flown, layer);
      this.cut(this.flown, flights);
      composite(this.flown, img.data, bg);
    }
    g.putImageData(img, 0, 0);
  }

  /** Clears a frame and puts its top-left at the world position (ox, oy). */
  private place(f: FxFrame, ox: number, oy: number): void {
    clearFrame(f);
    f.ox = ox;
    f.oy = oy;
  }

  /** Behind its hand a bolt has no flame or smoke, and its light falls off over 10 px instead of stopping dead. */
  private cut(F: FxFrame, flights: readonly Flight[]): void {
    for (const fl of flights) {
      // The fireball's tail runs 60 px behind its head and its glow spreads 40 px either side of its line.
      const y0 = Math.max(0, Math.floor(fl.y0 - 44 - F.oy));
      const y1 = Math.min(H, Math.ceil(fl.y0 + 44 - F.oy));
      const x0 = Math.max(0, Math.floor(fl.x0 - 72 - F.ox));
      const x1 = Math.min(W, Math.ceil(fl.x0 + 72 - F.ox));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const d = -((x + F.ox - fl.x0) * fl.ux + (y + F.oy - fl.y0) * fl.uy) - 1;
          if (d <= 0) continue;
          const i = y * W + x;
          const l = F.light[i];
          const k = Math.max(0, 1 - d / 10);
          F.color[i] = 0;
          F.light[i] = l && k > 0 ? (255 << 24) | ((((l >>> 16) & 255) * k) << 16) | ((((l >>> 8) & 255) * k) << 8) | ((l & 255) * k) : 0;
        }
      }
    }
  }
}
