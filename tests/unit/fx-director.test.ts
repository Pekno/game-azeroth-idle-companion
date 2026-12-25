import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCHOOLS, type ClassLook, type School } from '../../src/assets/types.ts';
import type { ActorSpec } from '../../src/render/actor.ts';
import { Choreo, VEIL_ALPHA, VEIL_IN_MS, VEIL_OUT_MS, veilsAt, type Area, type Aura, type Bolt, type Flash, type FightFrame, type FightIn, type Fighter, type Link } from '../../src/render/combat.ts';
import { DING_MS, dingWhite } from '../../src/render/ding-fx.ts';
import { DEFAULT_HAND, HAND_POINTS, type HandTable } from '../../src/render/hand-points.ts';
import { ARCANE_REACH, BLAST_REACH, FROST_NOVA_REACH, dotKind, FxDirector, fxRate, handFx, handPalette, handStyle, lastingLoop, novaKind, rootLoop, precastFx, precastKey, rainKind, ramp8, ramp9, wardPalette } from '../../src/render/fx-director.ts';
import { createFrame, clearFrame, createFx } from '../../src/render/pixelfx/core/index.js';
import type { FxFrame, FxModule } from '../../src/render/pixelfx/api.ts';
import * as amplifyCurse from '../../src/render/pixelfx/fx/classic/amplify-curse.js';
import * as arcanePower from '../../src/render/pixelfx/fx/classic/arcane-power.js';
import * as arcanePowerLoop from '../../src/render/pixelfx/fx/classic/arcane-power-loop.js';
import * as amplifyMagic from '../../src/render/pixelfx/fx/classic/amplify-magic.js';
import * as arcaneExplosion from '../../src/render/pixelfx/fx/classic/arcane-explosion.js';
import * as arcaneHit from '../../src/render/pixelfx/fx/classic/arcane-hit.js';
import * as arrow from '../../src/render/pixelfx/fx/classic/arrow.js';
import * as arcaneShot from '../../src/render/pixelfx/fx/classic/arcane-shot.js';
import * as blindingShot from '../../src/render/pixelfx/fx/classic/blinding-shot.js';
import * as blindingShotHit from '../../src/render/pixelfx/fx/classic/blinding-shot-hit.js';
import * as confusedLoop from '../../src/render/pixelfx/fx/classic/confused-loop.js';
import * as dazeLoop from '../../src/render/pixelfx/fx/classic/daze-loop.js';
import * as scatterBall from '../../src/render/pixelfx/fx/classic/fireball.js';
import * as fireblastHit from '../../src/render/pixelfx/fx/classic/fireblast-hit.js';
import * as multishot from '../../src/render/pixelfx/fx/classic/multishot.js';
import * as multishotHit from '../../src/render/pixelfx/fx/classic/multishot-hit.js';
import * as volley from '../../src/render/pixelfx/fx/classic/volley.js';
import * as backstabCast from '../../src/render/pixelfx/fx/classic/backstab-cast.js';
import * as backstabHit from '../../src/render/pixelfx/fx/classic/backstab-hit.js';
import * as befuddle from '../../src/render/pixelfx/fx/classic/befuddle.js';
import * as bloodlustHand from '../../src/render/pixelfx/fx/classic/bloodlust-hand.js';
import * as bloodyExplosion from '../../src/render/pixelfx/fx/classic/bloody-explosion.js';
import * as cheapShotHit from '../../src/render/pixelfx/fx/classic/cheap-shot-hit.js';
import * as coldBlood from '../../src/render/pixelfx/fx/classic/cold-blood.js';
import * as coldBloodLoop from '../../src/render/pixelfx/fx/classic/cold-blood-loop.js';
import * as aspect from '../../src/render/pixelfx/fx/classic/aspect.js';
import * as deterrence from '../../src/render/pixelfx/fx/classic/deterrence.js';
import * as deterrenceLoop from '../../src/render/pixelfx/fx/classic/deterrence-loop.js';
import * as divineFavorCast from '../../src/render/pixelfx/fx/classic/divine-favor-cast.js';
import * as eviscerateHand from '../../src/render/pixelfx/fx/classic/eviscerate-hand.js';
import * as eviscerateHit from '../../src/render/pixelfx/fx/classic/eviscerate-hit.js';
import * as exposeArmor from '../../src/render/pixelfx/fx/classic/expose-armor.js';
import * as fade from '../../src/render/pixelfx/fx/classic/fade.js';
import * as feint from '../../src/render/pixelfx/fx/classic/feint.js';
import * as ghostlyStrike from '../../src/render/pixelfx/fx/classic/ghostly-strike.js';
import * as gougeHand from '../../src/render/pixelfx/fx/classic/gouge-hand.js';
import * as holyHand from '../../src/render/pixelfx/fx/classic/holy-hand.js';
import * as kickBoot from '../../src/render/pixelfx/fx/classic/kick-boot.js';
import * as holyFirePillar from '../../src/render/pixelfx/fx/classic/holy-fire-pillar.js';
import * as sliceAndDiceLoop from '../../src/render/pixelfx/fx/classic/slice-and-dice-loop.js';
import * as kidneyShotCast from '../../src/render/pixelfx/fx/classic/kidney-shot-cast.js';
import * as poisonCoat from '../../src/render/pixelfx/fx/classic/poison-coat.js';
import * as presenceOfMind from '../../src/render/pixelfx/fx/classic/presence-of-mind.js';
import * as presenceOfMindLoop from '../../src/render/pixelfx/fx/classic/presence-of-mind-loop.js';
import * as riposte from '../../src/render/pixelfx/fx/classic/riposte.js';
import * as sapCast from '../../src/render/pixelfx/fx/classic/sap-cast.js';
import * as sealCrown from '../../src/render/pixelfx/fx/classic/seal-crown.js';
import * as sinisterStrike from '../../src/render/pixelfx/fx/classic/sinister-strike.js';
import * as blastHit from '../../src/render/pixelfx/fx/classic/blast-hit.js';
import * as blastWave from '../../src/render/pixelfx/fx/classic/blast-wave.js';
import * as bleed from '../../src/render/pixelfx/fx/classic/bleed.js';
import * as blizzard from '../../src/render/pixelfx/fx/classic/blizzard.js';
import * as blizzardHit from '../../src/render/pixelfx/fx/classic/blizzard-hit.js';
import * as buff from '../../src/render/pixelfx/fx/classic/buff.js';
import * as bullet from '../../src/render/pixelfx/fx/classic/bullet.js';
import * as chainHeal from '../../src/render/pixelfx/fx/classic/chain-heal.js';
import * as chainLightning from '../../src/render/pixelfx/fx/classic/chain-lightning.js';
import * as channelBeam from '../../src/render/pixelfx/fx/classic/channel-beam.js';
import * as channelGlow from '../../src/render/pixelfx/fx/classic/channel-glow.js';
import * as corruption from '../../src/render/pixelfx/fx/classic/corruption.js';
import * as corruptionLoop from '../../src/render/pixelfx/fx/classic/corruption-loop.js';
import * as curseElements from '../../src/render/pixelfx/fx/classic/curse-elements.js';
import * as curseSkull from '../../src/render/pixelfx/fx/classic/curse-skull.js';
import * as darkPact from '../../src/render/pixelfx/fx/classic/dark-pact.js';
import * as deathcoil from '../../src/render/pixelfx/fx/classic/deathcoil.js';
import * as deathcoilHit from '../../src/render/pixelfx/fx/classic/deathcoil-hit.js';
import * as demonSkin from '../../src/render/pixelfx/fx/classic/demon-skin.js';
import * as divineFavor from '../../src/render/pixelfx/fx/classic/divine-favor.js';
import * as divineFavorHand from '../../src/render/pixelfx/fx/classic/divine-favor-hand.js';
import * as divineSpirit from '../../src/render/pixelfx/fx/classic/divine-spirit.js';
import * as coldSnap from '../../src/render/pixelfx/fx/classic/cold-snap.js';
import * as combustion from '../../src/render/pixelfx/fx/classic/combustion.js';
import * as conjureFlash from '../../src/render/pixelfx/fx/classic/conjure-flash.js';
import * as conjureHand from '../../src/render/pixelfx/fx/classic/conjure-hand.js';
import * as counterspell from '../../src/render/pixelfx/fx/classic/counterspell.js';
import * as cyclone from '../../src/render/pixelfx/fx/classic/cyclone.js';
import * as dampenMagic from '../../src/render/pixelfx/fx/classic/dampen-magic.js';
import * as dot from '../../src/render/pixelfx/fx/classic/dot.js';
import * as drain from '../../src/render/pixelfx/fx/classic/drain.js';
import * as fear from '../../src/render/pixelfx/fx/classic/fear.js';
import * as fearLoop from '../../src/render/pixelfx/fx/classic/fear-loop.js';
import * as fireHand from '../../src/render/pixelfx/fx/classic/fire-hand.js';
import * as fireHandCast from '../../src/render/pixelfx/fx/classic/fire-hand-cast.js';
import * as fireImpact from '../../src/render/pixelfx/fx/classic/fire-impact.js';
import * as fortitude from '../../src/render/pixelfx/fx/classic/fortitude.js';
import * as funnel from '../../src/render/pixelfx/fx/classic/funnel.js';
import * as flamestrike from '../../src/render/pixelfx/fx/classic/flamestrike.js';
import * as groundBurst from '../../src/render/pixelfx/fx/classic/ground-burst.js';
import * as hearthIn from '../../src/render/pixelfx/fx/classic/hearth-in.js';
import * as holyFireHit from '../../src/render/pixelfx/fx/classic/holy-fire-hit.js';
import * as holyImpact from '../../src/render/pixelfx/fx/classic/holy-impact.js';
import * as holyNova from '../../src/render/pixelfx/fx/classic/holy-nova.js';
import * as holyPrecastBase from '../../src/render/pixelfx/fx/classic/holy-precast-base.js';
import * as holyShield from '../../src/render/pixelfx/fx/classic/holy-shield.js';
import * as hot from '../../src/render/pixelfx/fx/classic/hot.js';
import * as immolate from '../../src/render/pixelfx/fx/classic/immolate.js';
import * as immolateLoop from '../../src/render/pixelfx/fx/classic/immolate-loop.js';
import * as intellect from '../../src/render/pixelfx/fx/classic/intellect.js';
import * as interrupt from '../../src/render/pixelfx/fx/classic/interrupt.js';
import * as intimidatingShout from '../../src/render/pixelfx/fx/classic/intimidating-shout.js';
import * as lifeTap from '../../src/render/pixelfx/fx/classic/life-tap.js';
import * as leech from '../../src/render/pixelfx/fx/classic/leech.js';
import * as manaBurn from '../../src/render/pixelfx/fx/classic/mana-burn.js';
import * as mark from '../../src/render/pixelfx/fx/classic/mark.js';
import * as missiles from '../../src/render/pixelfx/fx/classic/missiles.js';
import * as nova from '../../src/render/pixelfx/fx/classic/nova.js';
import * as cone from '../../src/render/pixelfx/fx/classic/cone.js';
import * as frostArmor from '../../src/render/pixelfx/fx/classic/frost-armor.js';
import * as mageArmor from '../../src/render/pixelfx/fx/classic/mage-armor.js';
import * as frostbolt from '../../src/render/pixelfx/fx/classic/frostbolt.js';
import * as frostHit from '../../src/render/pixelfx/fx/classic/frost-hit.js';
import * as flameShockHit from '../../src/render/pixelfx/fx/classic/flame-shock-hit.js';
import * as iceHand from '../../src/render/pixelfx/fx/classic/ice-hand.js';
import * as earthShock from '../../src/render/pixelfx/fx/classic/earth-shock.js';
import * as natureHand from '../../src/render/pixelfx/fx/classic/nature-hand.js';
import * as natureRings from '../../src/render/pixelfx/fx/classic/nature-rings.js';
import * as restoration from '../../src/render/pixelfx/fx/classic/restoration.js';
import * as ward from '../../src/render/pixelfx/fx/classic/ward.js';
import * as fireNova from '../../src/render/pixelfx/fx/classic/fire-nova.js';
import * as fireNovaHit from '../../src/render/pixelfx/fx/classic/fire-nova-hit.js';
import * as immolateBurst from '../../src/render/pixelfx/fx/classic/immolate.js';
import * as totemAura from '../../src/render/pixelfx/fx/classic/totem-aura.js';
import * as fireBlastHit from '../../src/render/pixelfx/fx/classic/fire-blast-hit.js';
import * as fireballHit from '../../src/render/pixelfx/fx/classic/fireball-hit.js';
import * as fireballMissile from '../../src/render/pixelfx/fx/classic/fireball.js';
import * as pyroblast from '../../src/render/pixelfx/fx/classic/pyroblast.js';
import * as scorchHit from '../../src/render/pixelfx/fx/classic/scorch-hit.js';
import * as partyHeal from '../../src/render/pixelfx/fx/classic/party-heal.js';
import * as powerWordShield from '../../src/render/pixelfx/fx/classic/power-word-shield.js';
import * as prayerOfHealing from '../../src/render/pixelfx/fx/classic/prayer-of-healing.js';
import * as prayerOfHealingHit from '../../src/render/pixelfx/fx/classic/prayer-of-healing-hit.js';
import * as priestHeal from '../../src/render/pixelfx/fx/classic/priest-heal.js';
import * as polymorph from '../../src/render/pixelfx/fx/classic/polymorph.js';
import * as rain from '../../src/render/pixelfx/fx/classic/rain.js';
import * as rainOfFire from '../../src/render/pixelfx/fx/classic/rain-of-fire.js';
import * as renewChest from '../../src/render/pixelfx/fx/classic/renew-chest.js';
import * as renewLoop from '../../src/render/pixelfx/fx/classic/renew-loop.js';
import * as rez from '../../src/render/pixelfx/fx/classic/rez.js';
import * as shadowburn from '../../src/render/pixelfx/fx/classic/shadowburn.js';
import * as shadowHand from '../../src/render/pixelfx/fx/classic/shadow-hand.js';
import * as shadowWordPain from '../../src/render/pixelfx/fx/classic/shadow-word-pain.js';
import * as shadowformLoop from '../../src/render/pixelfx/fx/classic/shadowform-loop.js';
import * as shield from '../../src/render/pixelfx/fx/classic/shield.js';
import * as shotHit from '../../src/render/pixelfx/fx/classic/shot-hit.js';
import * as silenceLoop from '../../src/render/pixelfx/fx/classic/silence-loop.js';
import * as slash from '../../src/render/pixelfx/fx/classic/slash.js';
import * as smiteHit from '../../src/render/pixelfx/fx/classic/smite-hit.js';
import * as soulfire from '../../src/render/pixelfx/fx/classic/soulfire.js';
import * as soulfireHit from '../../src/render/pixelfx/fx/classic/soulfire-hit.js';
import * as stun from '../../src/render/pixelfx/fx/classic/stun.js';
import * as vampiricEmbrace from '../../src/render/pixelfx/fx/classic/vampiric-embrace.js';
import * as battleShout from '../../src/render/pixelfx/fx/classic/battle-shout.js';
import * as battleStance from '../../src/render/pixelfx/fx/classic/battle-stance.js';
import * as beastRage from '../../src/render/pixelfx/fx/classic/beast-rage.js';
import * as berserkerStance from '../../src/render/pixelfx/fx/classic/berserker-stance.js';
import * as bloodlustHandLoop from '../../src/render/pixelfx/fx/classic/bloodlust-hand-loop.js';
import * as chargeTrail from '../../src/render/pixelfx/fx/classic/charge-trail.js';
import * as cleaveCast from '../../src/render/pixelfx/fx/classic/cleave-cast.js';
import * as cleaveHit from '../../src/render/pixelfx/fx/classic/cleave-hit.js';
import * as deathWishHand from '../../src/render/pixelfx/fx/classic/death-wish-hand.js';
import * as deathWishHandLoop from '../../src/render/pixelfx/fx/classic/death-wish-hand-loop.js';
import * as decisiveStrike from '../../src/render/pixelfx/fx/classic/decisive-strike.js';
import * as defensiveStance from '../../src/render/pixelfx/fx/classic/defensive-stance.js';
import * as demoShout from '../../src/render/pixelfx/fx/classic/demo-shout.js';
import * as demoShoutHead from '../../src/render/pixelfx/fx/classic/demo-shout-head.js';
import * as disarmHit from '../../src/render/pixelfx/fx/classic/disarm-hit.js';
import * as dustLand from '../../src/render/pixelfx/fx/classic/dust-land.js';
import * as howlHead from '../../src/render/pixelfx/fx/classic/howl-head.js';
import * as lastStand from '../../src/render/pixelfx/fx/classic/last-stand.js';
import * as lastStandLoop from '../../src/render/pixelfx/fx/classic/last-stand-loop.js';
import * as maimHit from '../../src/render/pixelfx/fx/classic/maim-hit.js';
import * as shieldBashHit from '../../src/render/pixelfx/fx/classic/shield-bash-hit.js';
import * as shieldBlock from '../../src/render/pixelfx/fx/classic/shield-block.js';
import * as shieldWall from '../../src/render/pixelfx/fx/classic/shield-wall.js';
import * as slamHit from '../../src/render/pixelfx/fx/classic/slam-hit.js';
import * as slowGround from '../../src/render/pixelfx/fx/classic/slow-ground.js';
import * as stunSwirl from '../../src/render/pixelfx/fx/classic/stun-swirl.js';
import * as sunderHit from '../../src/render/pixelfx/fx/classic/sunder-hit.js';
import * as tauntHead from '../../src/render/pixelfx/fx/classic/taunt-head.js';
import * as thunderclap from '../../src/render/pixelfx/fx/classic/thunderclap.js';
import * as thunderclapSpark from '../../src/render/pixelfx/fx/classic/thunderclap-spark.js';
import * as whirlwindSpin from '../../src/render/pixelfx/fx/classic/whirlwind-spin.js';
import * as weaponHit from '../../src/render/pixelfx/fx/classic/weapon-hit.js';
import * as whirlwind from '../../src/render/pixelfx/fx/classic/whirlwind.js';
import * as balanceCastHand from '../../src/render/pixelfx/fx/classic/balance-cast-hand.js';
import * as bloodyBurst from '../../src/render/pixelfx/fx/classic/bloody-burst.js';
import * as clawStrike from '../../src/render/pixelfx/fx/classic/claw-strike.js';
import * as enrage from '../../src/render/pixelfx/fx/classic/enrage.js';
import * as enrageLoop from '../../src/render/pixelfx/fx/classic/enrage-loop.js';
import * as faerieFire from '../../src/render/pixelfx/fx/classic/faerie-fire.js';
import * as faerieFireLoop from '../../src/render/pixelfx/fx/classic/faerie-fire-loop.js';
import * as ferociousBite from '../../src/render/pixelfx/fx/classic/ferocious-bite.js';
import * as growl from '../../src/render/pixelfx/fx/classic/growl.js';
import * as insectSwarmLoop from '../../src/render/pixelfx/fx/classic/insect-swarm-loop.js';
import * as markWild from '../../src/render/pixelfx/fx/classic/mark-wild.js';
import * as maul from '../../src/render/pixelfx/fx/classic/maul.js';
import * as moonbeam from '../../src/render/pixelfx/fx/classic/moonbeam.js';
import * as naturePrecast from '../../src/render/pixelfx/fx/classic/nature-precast.js';
import * as naturesSwiftness from '../../src/render/pixelfx/fx/classic/natures-swiftness.js';
import * as rake from '../../src/render/pixelfx/fx/classic/rake.js';
import * as rejuvenation from '../../src/render/pixelfx/fx/classic/rejuvenation.js';
import * as rejuvenationLoop from '../../src/render/pixelfx/fx/classic/rejuvenation-loop.js';
import * as roar from '../../src/render/pixelfx/fx/classic/roar.js';
import * as roarHit from '../../src/render/pixelfx/fx/classic/roar-hit.js';
import * as slowRoot from '../../src/render/pixelfx/fx/classic/slow-root.js';
import * as slowRootLoop from '../../src/render/pixelfx/fx/classic/slow-root-loop.js';
import * as webRoot from '../../src/render/pixelfx/fx/classic/web-root.js';
import * as schoolRoot from '../../src/render/pixelfx/fx/classic/school-root.js';
import * as starfall from '../../src/render/pixelfx/fx/classic/starfall.js';
import * as innervate from '../../src/render/pixelfx/fx/classic/innervate.js';
import * as swipe from '../../src/render/pixelfx/fx/classic/swipe.js';
import * as thorns from '../../src/render/pixelfx/fx/classic/thorns.js';
import * as thornsLoop from '../../src/render/pixelfx/fx/classic/thorns-loop.js';
import * as tigersFury from '../../src/render/pixelfx/fx/classic/tigers-fury.js';
import * as tigersFuryLoop from '../../src/render/pixelfx/fx/classic/tigers-fury-loop.js';
import * as tranquility from '../../src/render/pixelfx/fx/classic/tranquility.js';
import * as tranquilityHit from '../../src/render/pixelfx/fx/classic/tranquility-hit.js';
import * as wrath from '../../src/render/pixelfx/fx/classic/wrath.js';
import * as wrathHand from '../../src/render/pixelfx/fx/classic/wrath-hand.js';
import * as wrathHit from '../../src/render/pixelfx/fx/classic/wrath-hit.js';
import * as blessingBubble from '../../src/render/pixelfx/fx/classic/blessing-bubble.js';
import * as blessingLogo from '../../src/render/pixelfx/fx/classic/blessing-logo.js';
import * as rockbiterOrbit from '../../src/render/pixelfx/fx/classic/rockbiter-orbit.js';
import * as blessingRune from '../../src/render/pixelfx/fx/classic/blessing-rune.js';
import * as consecration from '../../src/render/pixelfx/fx/classic/consecration.js';
import * as consecrationCast from '../../src/render/pixelfx/fx/classic/consecration-cast.js';
import * as hammerJusticeCast from '../../src/render/pixelfx/fx/classic/hammer-justice-cast.js';
import * as hammerJusticeHit from '../../src/render/pixelfx/fx/classic/hammer-justice-hit.js';
import * as hammerWrath from '../../src/render/pixelfx/fx/classic/hammer-wrath.js';
import * as holyLight from '../../src/render/pixelfx/fx/classic/holy-light.js';
import * as layOnHands from '../../src/render/pixelfx/fx/classic/lay-on-hands.js';
import * as paladinAura from '../../src/render/pixelfx/fx/classic/paladin-aura.js';
import * as paladinAuraLoop from '../../src/render/pixelfx/fx/classic/paladin-aura-loop.js';
import * as repentance from '../../src/render/pixelfx/fx/classic/repentance.js';
import * as repentanceLoop from '../../src/render/pixelfx/fx/classic/repentance-loop.js';
import * as sealStrike from '../../src/render/pixelfx/fx/classic/seal-strike.js';
import * as stunLoop from '../../src/render/pixelfx/fx/classic/stun-loop.js';
import * as boltImpact from '../../src/render/pixelfx/fx/classic/bolt-impact.js';
import * as castHand from '../../src/render/pixelfx/fx/classic/cast-hand.js';
import * as curse from '../../src/render/pixelfx/fx/classic/curse.js';
import * as hearthCast from '../../src/render/pixelfx/fx/classic/hearth-cast.js';
import * as hearthOut from '../../src/render/pixelfx/fx/classic/hearth-out.js';
import * as holyHeal from '../../src/render/pixelfx/fx/classic/holy-heal.js';
import * as judgement from '../../src/render/pixelfx/fx/classic/judgement.js';
import * as levelUp from '../../src/render/pixelfx/fx/classic/level-up.js';
import * as chainHealBase from '../../src/render/pixelfx/fx/classic/chain-heal-base.js';
import * as lightningShield from '../../src/render/pixelfx/fx/classic/lightning-shield.js';
import * as lightningShieldLoop from '../../src/render/pixelfx/fx/classic/lightning-shield-loop.js';
import * as lightningFlash from '../../src/render/pixelfx/fx/classic/lightning-flash.js';
import * as lightningHand from '../../src/render/pixelfx/fx/classic/lightning-hand.js';
import * as lightningHit from '../../src/render/pixelfx/fx/classic/lightning-hit.js';
import * as lightningMissile from '../../src/render/pixelfx/fx/classic/lightning-missile.js';
import * as moonfire from '../../src/render/pixelfx/fx/classic/moonfire.js';
import { PHYS, RAGE } from '../../src/render/pixelfx/fx/classic/_blows.js';
import { SCHOOL } from '../../src/render/pixelfx/fx/classic/_lib.js';
import * as fireball from '../../src/render/pixelfx/fx/fire/fireball.js';
import * as frostNova from '../../src/render/pixelfx/fx/classic/frost-nova.js';
import * as frozen from '../../src/render/pixelfx/fx/classic/frozen.js';
import * as iceBarrier from '../../src/render/pixelfx/fx/classic/ice-barrier.js';
import * as iceBlock from '../../src/render/pixelfx/fx/classic/ice-block.js';
import * as manaShield from '../../src/render/pixelfx/fx/classic/mana-shield.js';
import * as iceShatter from '../../src/render/pixelfx/fx/classic/ice-shatter.js';
import { holds, holdsAura, spellFx, stuns, type FxCaster, type SpellFx } from '../../src/render/spell-fx.ts';
import { shadowShade } from '../../src/render/sheet.ts';
import type { CombatRecord } from '../../src/sim/combat/types.ts';
import type { Mate } from '../../src/sim/types.ts';
import { EFFECTS, FILES, trimIndex } from '../../tools/sync-pixelfx.ts';
import { CONTENT } from './helpers/content.ts';
// Hunter (stings)
import * as bestowDisease from '../../src/render/pixelfx/fx/classic/bestow-disease.js';
import * as bestowDiseaseLoop from '../../src/render/pixelfx/fx/classic/bestow-disease-loop.js';
import * as corruptionBase from '../../src/render/pixelfx/fx/classic/corruption-base.js';
import * as huntersMark from '../../src/render/pixelfx/fx/classic/hunters-mark.js';
import * as huntersMarkLoop from '../../src/render/pixelfx/fx/classic/hunters-mark-loop.js';
import * as sleepLoop from '../../src/render/pixelfx/fx/classic/sleep-loop.js';
import * as slowingStrike from '../../src/render/pixelfx/fx/classic/slowing-strike.js';
import * as stingMissile from '../../src/render/pixelfx/fx/classic/sting-missile.js';

/** Every entry at the defaults, so the places below don't follow the committed table's tuning. */
const DEFAULTS: HandTable = Object.fromEntries(Object.keys(HAND_POINTS).map((k) => [k, DEFAULT_HAND]));

/*
 * The pixelfx effects of the spells (render/fx-director.ts, the library vendored in render/pixelfx): the vendored files are
 * the sync's list and typed, every effect ends and stays inside the scene, the families × schools the director covers all
 * have their effect, and the director, given a scripted fight, flies a bolt, cuts it where it lands and bursts there. Pixelfx
 * is DOM-free, so all of it runs in node; the canvas is a stand-in that holds a 384×216 buffer.
 */

const W = 384;
const H = 216;

/* ---------- the vendored library ---------- */

describe('the vendored pixelfx', () => {
  const dir = 'src/render/pixelfx';

  it('holds exactly the files tools/sync-pixelfx.ts lists, with the license and the notice', () => {
    for (const f of [...FILES, 'core/index.js', 'LICENSE', 'NOTICE.md']) expect(existsSync(`${dir}/${f}`), f).toBe(true);
    expect(readFileSync(`${dir}/LICENSE`, 'utf8')).toMatch(/MIT License/);
    expect(readFileSync(`${dir}/NOTICE.md`, 'utf8')).toMatch(/Hugo Duprez/);
  });

  it('keeps no core file the effects do not need: the index exports only what is vendored', () => {
    const index = readFileSync(`${dir}/core/index.js`, 'utf8');
    const from = [...index.matchAll(/from\s+["']\.\/([^"']+)["']/g)].map((m) => `core/${m[1]}`);
    for (const f of from) expect(FILES, f).toContain(f);
    expect(index).not.toMatch(/act\.js|rig\.js|scene\.js|chain\.js/);
    // The sync trims the same way from pixelfx's own index.
    const full = 'export * from "./math.js";\nexport { createAct } from "./act.js";\nexport { backdrop } from "./scene.js";\nexport { READY } from "./poses.js";\n';
    expect(trimIndex(full)).toBe('export * from "./math.js";\nexport { READY } from "./poses.js";\n');
  });

  it('declares every effect the director imports (types.d.ts), the one place the library is typed', () => {
    const types = readFileSync(`${dir}/types.d.ts`, 'utf8');
    for (const f of EFFECTS) {
      if (f.split('/').pop()!.startsWith('_') && f !== 'fx/classic/_lib.js') continue;
      expect(types, f).toContain(`'*/pixelfx/${f}'`);
    }
    // Every effect file is imported by something the game ships (the director, the road's water, or an effect that is: Power Word: Shield is Mana Shield's
    // bubble, Prayer of Healing's hit wears Holy Light's ramp), none is dead weight.
    const director = readFileSync('src/render/fx-director.ts', 'utf8') + readFileSync('src/render/glue-ambient.ts', 'utf8') + readFileSync('src/render/water-fx.ts', 'utf8');
    // (An effect another vendored effect draws whole, as Chain Heal's hop draws the paladin's gold star flash, counts as imported.)
    const used = (f: string): boolean => director.includes(`pixelfx/${f}`) || EFFECTS.some((g) => g !== f && readFileSync(`${dir}/${g}`, 'utf8').includes(`"./${f.split('/').pop()}"`));
    for (const f of EFFECTS) if (!f.split('/').pop()!.startsWith('_')) expect(used(f), f).toBe(true);
  });
});

/* ---------- every effect ends and stays in the scene ---------- */

const holy = { palette: ramp8('holy') };
/** [name, module, options]: every one-shot the director plays, in the options it plays it with. */
const EFFECT_LIST: Array<[string, FxModule, Record<string, unknown>]> = [
  ['bolt-impact', boltImpact, { palette: ramp9('fire'), seed: 4 }],
  ['bolt-impact (small)', boltImpact, { palette: ramp9('frost'), size: 0.5, seed: 4 }],
  ['curse', curse, { palette: ramp8('shadow'), seed: 6 }],
  ['judgement', judgement, { palette: SCHOOL.holy, hammer: true, seed: 5 }],
  ['judgement (no hammer)', judgement, { palette: SCHOOL.holy, hammer: false, seed: 5 }],
  ['lightning-flash', lightningFlash, { seed: 3 }],
  ['lightning-hit (bolt)', lightningHit, { kind: 'bolt', seed: 4 }],
  ['lightning-hit (chain)', lightningHit, { kind: 'chain', seed: 4 }],
  ['lightning-hit (shock)', lightningHit, { kind: 'shock', seed: 4 }],
  ['lightning-shield (taking hold)', lightningShield, { seed: 5 }],
  ['chain-lightning', chainLightning, { palette: SCHOOL.storm, dx: 30, dy: 4, seed: 3 }],
  ['holy-heal', holyHeal, { ...holy, seed: 2 }],
  ['chain-heal', chainHeal, { ...holy, dx: 30, dy: 4, seed: 4 }],
  ['party-heal', partyHeal, { ...holy, seed: 8 }],
  ['moonfire', moonfire, { palette: ramp8('arcane'), seed: 8 }],
  ['level-up', levelUp, { seed: 11 }],
  ['hearth-out', hearthOut, { seed: 6 }],
  ['hearth-in', hearthIn, { seed: 7 }],
  ['frost-nova', frostNova, { reach: FROST_NOVA_REACH, seed: 4 }],
  ['ice-shatter', iceShatter, { h: 28, seed: 7 }],
  ['arcane-explosion', arcaneExplosion, { reach: ARCANE_REACH, seed: 3 }],
  ['blast-wave', blastWave, { reach: BLAST_REACH, seed: 3 }],
  ['blast-hit', blastHit, { h: 28, seed: 5 }],
  ['blizzard-hit', blizzardHit, { h: 28, seed: 6 }],
  ['arcane-hit', arcaneHit, { seed: 5 }],
  ['slash (plain)', slash, { heavy: false, seed: 7 }],
  ['slash (ability)', slash, { heavy: true, palette: ramp8('fire'), seed: 7 }],
  ['slash (flipped)', slash, { heavy: true, flip: true, seed: 7 }],
  ['weapon-hit', weaponHit, { heavy: false, seed: 5 }],
  ['weapon-hit (heavy)', weaponHit, { heavy: true, palette: ramp8('frost'), seed: 5 }],
  ['bleed', bleed, { seed: 4 }],
  ['shot-hit', shotHit, { burst: 0, seed: 6 }],
  ['shot-hit (burst)', shotHit, { burst: 1, palette: ramp8('arcane'), seed: 6 }],
  ['interrupt', interrupt, { seed: 2 }],
  ['interrupt (school)', interrupt, { palette: ramp8('frost'), seed: 2 }],
  ['counterspell', counterspell, { seed: 2 }],
  ['counterspell (a tall body)', counterspell, { h: 44, seed: 2 }],
  ['polymorph', polymorph, { seed: 6 }],
  ['polymorph (a tall body)', polymorph, { h: 44, seed: 6 }],
  ['polymorph (a sheep)', polymorph, { h: 16, seed: 6 }],
  ['stun', stun, { palette: ramp8('holy'), seed: 3 }],
  ['dot (shadow)', dot, { palette: ramp8('shadow'), kind: 'shadow', seed: 13 }],
  ['dot (fire)', dot, { palette: ramp8('fire'), kind: 'fire', seed: 13 }],
  ['dot (poison)', dot, { palette: ramp8('nature'), kind: 'poison', seed: 13 }],
  ['mark (sigil)', mark, { kind: 'sigil', seed: 12 }],
  ['mark (flicker)', mark, { kind: 'flicker', palette: ramp8('nature'), seed: 12 }],
  ['mark (crack)', mark, { kind: 'crack', seed: 12 }],
  ['missiles', missiles, { palette: SCHOOL.arcane, dx: 30, dy: 4, spread: 11, seed: 2 }],
  ['ground-burst (column)', groundBurst, { palette: ramp8('fire'), w: 56, kind: 'column', seed: 7 }],
  ['ground-burst (glow)', groundBurst, { palette: ramp8('holy'), w: 56, kind: 'glow', seed: 7 }],
  ['flamestrike', flamestrike, { w: 56, seed: 7 }],
  ['nova (arcane)', nova, { palette: ramp8('arcane'), kind: 'arcane', reach: 30, seed: 3 }],
  ['nova (shock)', nova, { palette: ramp8('storm'), kind: 'shock', reach: 30, crackle: 1, seed: 3 }],
  ['nova (shout)', nova, { palette: RAGE, kind: 'shout', reach: 30, seed: 3 }],
  ['whirlwind', whirlwind, { seed: 8 }],
  ['cone', cone, { palette: cone.CONE_FROST, reach: 96, flakes: 1, seed: 6 }],
  ['cone (breath, flipped)', cone, { palette: ramp8('fire'), reach: 96, flakes: 0, flip: true, seed: 6 }],
  ['hot', hot, { palette: ramp8('holy'), kind: 'mote', seed: 3 }],
  ['hot (leaf)', hot, { palette: ramp8('nature'), kind: 'leaf', seed: 3 }],
  ['shield', shield, { palette: ramp8('holy'), seed: 7 }],
  ['buff', buff, { palette: ramp8('holy'), seed: 9 }],
  ['intellect', intellect, { seed: 7 }],
  ['frost-armor', frostArmor, { seed: 5 }],
  ['mage-armor', mageArmor, { seed: 9 }],
  ['conjure-flash', conjureFlash, { seed: 4 }],
  ['amplify-magic', amplifyMagic, { h: 28, seed: 4 }],
  ['dampen-magic', dampenMagic, { h: 28, seed: 6 }],
  ['presence-of-mind', presenceOfMind, { seed: 2 }],
  ['arcane-power', arcanePower, { h: 28, seed: 5 }],
  ['combustion', combustion, { h: 28, seed: 5 }],
  ['cold-snap', coldSnap, { h: 28, seed: 6 }],
  ['ward (fire)', ward, { palette: ward.WARD_FIRE, h: 28, seed: 7 }],
  ['ward (frost)', ward, { palette: ward.WARD_FROST, h: 28, snow: 1, seed: 7 }],
  ['leech', leech, { palette: ramp8('shadow'), dx: -30, dy: 4, seed: 6 }],
  ['frost-hit', frostHit, { seed: 4 }],
  // The warlock's, from the client's own models (the options the director plays them with).
  ['curse-skull (agony)', curseSkull, { kind: 'agony', seed: 6 }],
  ['curse-skull (weakness)', curseSkull, { kind: 'weakness', seed: 6 }],
  ['curse-skull (exhaustion)', curseSkull, { kind: 'exhaustion', seed: 6 }],
  ['curse-skull (a monster, 64 px tall)', curseSkull, { kind: 'agony', h: 64, seed: 6 }],
  ['curse-elements', curseElements, { seed: 7 }],
  ['amplify-curse', amplifyCurse, { seed: 8 }],
  ['corruption', corruption, { seed: 21 }],
  ['immolate', immolate, { seed: 31 }],
  ['deathcoil-hit (the Coil)', deathcoilHit, { seed: 4 }],
  ['deathcoil-hit (Shadow Bolt)', deathcoilHit, { palette: deathcoil.BOLT, heat: '#d6c4fb', accent: '#6a2be0', wrap: 1, h: 28, seed: 4 }],
  ['curse-skull (Shadow Word: Pain)', curseSkull, { kind: 'pain', seed: 6 }],
  ['holy-fire-pillar', holyFirePillar, { seed: 14 }],
  ['kick-boot', kickBoot, { reach: 34, seed: 4 }],
  ['kick-boot (flipped)', kickBoot, { reach: 34, flip: true, seed: 4 }],
  ['soulfire-hit', soulfireHit, { seed: 6 }],
  ['scorch-hit', scorchHit, { seed: 2 }],
  ['fire-impact', fireImpact, { seed: 5 }],
  ['shadowburn', shadowburn, { seed: 9 }],
  ['life-tap', lifeTap, { seed: 5 }],
  ['dark-pact', darkPact, { seed: 8 }],
  ['demon-skin', demonSkin, { seed: 6 }],
  // The druid's, from the client's own models: the nature hand's release and the healing and the buffs on a body (a monster's height too), Balance's
  // landings, the feral strokes and bursts, the roars and the utility one-shots.
  ['nature-hand', natureHand, { seed: 3 }],
  ['restoration', restoration, { seed: 5 }],
  ['restoration (a monster, 64 px tall)', restoration, { h: 64, seed: 5 }],
  ['rejuvenation', rejuvenation, { seed: 4 }],
  ['mark-wild', markWild, { seed: 11 }],
  ['thorns', thorns, { seed: 12 }],
  ['tranquility-hit', tranquilityHit, { seed: 17 }],
  ['natures-swiftness', naturesSwiftness, { seed: 18 }],
  ['wrath-hit', wrathHit, { seed: 9 }],
  ['moonbeam', moonbeam, { seed: 8 }],
  ['moonbeam (a monster, 64 px tall)', moonbeam, { h: 64, seed: 8 }],
  ['starfall', starfall, { seed: 11 }],
  ['innervate', innervate, { seed: 5 }],
  ['faerie-fire', faerieFire, { seed: 5 }],
  ['balance-cast-hand', balanceCastHand, { seed: 7 }],
  ['claw-strike', clawStrike, { passes: 1, seed: 5 }],
  ['claw-strike (two passes)', clawStrike, { passes: 2, flip: true, seed: 5 }],
  ['swipe (wide)', swipe, { wide: true, seed: 8 }],
  ['swipe (flipped)', swipe, { wide: false, flip: true, seed: 8 }],
  ['maul', maul, { seed: 3 }],
  ['rake', rake, { flip: true, seed: 6 }],
  ['bloody-burst', bloodyBurst, { heavy: false, aim: 0, seed: 11 }],
  ['bloody-burst (heavy, flung left)', bloodyBurst, { heavy: true, aim: Math.PI, seed: 11 }],
  ['ferocious-bite', ferociousBite, { heavy: false, seed: 9 }],
  ['tigers-fury', tigersFury, { seed: 4 }],
  ['enrage', enrage, { seed: 6 }],
  ['roar-hit', roarHit, { seed: 7 }],
  ['roar-hit (a monster, 64 px tall)', roarHit, { h: 64, seed: 7 }],
  ['growl', growl, { seed: 12 }],
  ['growl (a monster, 64 px tall)', growl, { h: 64, seed: 12 }],
  ['dust-land', dustLand, { seed: 9 }],
  ['slow-root', slowRoot, { seed: 14 }],
  ['roar', roar, { seed: 3 }],
  // The paladin's, from the client's own models (the options the director plays them with).
  ['repentance', repentance, { seed: 9 }],
  ['repentance (a monster, 64 px tall)', repentance, { h: 64, seed: 9 }],
  ['holy-impact (low, on a chest)', holyImpact, { kind: 'low', floor: 13, size: 1, seed: 7 }],
  ['holy-impact (low, the paladin’s, small)', holyImpact, { kind: 'low', floor: 13, size: 0.7, seed: 7 }],
  ['holy-impact (uber)', holyImpact, { kind: 'uber', floor: 13, seed: 7 }],
  ['holy-light', holyLight, { seed: 5 }],
  ['holy-light (a monster, 64 px tall)', holyLight, { h: 64, seed: 5 }],
  ['lay-on-hands', layOnHands, { seed: 7 }],
  ['divine-favor', divineFavor, { seed: 5 }],
  ['divine-favor-cast', divineFavorCast, { seed: 3 }],
  // Hunter (shots): the client's impacts of the shots (the arcane one is the chest model of Arcane Explosion's), Scatter Shot's fire blast.
  ['multishot-hit', multishotHit, { seed: 5 }],
  ['blinding-shot-hit', blindingShotHit, { seed: 5 }],
  ['arcane-hit (a shot)', arcaneHit, { h: 28, seed: 5 }],
  ['fireblast-hit', fireblastHit, { seed: 6 }],
  ['hammer-justice-hit', hammerJusticeHit, { seed: 11 }],
  ['hammer-justice-cast', hammerJusticeCast, { seed: 12 }],
  ['hammer-justice-cast (flipped)', hammerJusticeCast, { flip: true, seed: 12 }],
  ['seal-strike', sealStrike, { seed: 8 }],
  ['seal-crown', sealCrown, { seed: 6 }],
  ['blessing-logo (might)', blessingLogo, { look: 'might', emblem: 'might', seed: 4 }],
  ['blessing-logo (wisdom)', blessingLogo, { look: 'wisdom', emblem: 'wisdom', seed: 4 }],
  ['blessing-logo (kings)', blessingLogo, { look: 'wisdom', emblem: 'kings', seed: 4 }],
  ['blessing-logo (sanctuary)', blessingLogo, { look: 'sanctuary', emblem: 'sanctuary', seed: 4 }],
  ['blessing-logo (protection)', blessingLogo, { look: 'protection', emblem: 'protection', seed: 4 }],
  ['blessing-logo (righteous)', blessingLogo, { look: 'fury', emblem: 'righteous', seed: 4 }],
  ['rockbiter-orbit', rockbiterOrbit, { seed: 7 }],
  ['blessing-rune (might)', blessingRune, { look: 'might', seed: 4 }],
  ['blessing-rune (wisdom)', blessingRune, { look: 'wisdom', seed: 4 }],
  ['blessing-rune (sanctuary)', blessingRune, { look: 'sanctuary', seed: 4 }],
  ['blessing-rune (protection)', blessingRune, { look: 'protection', seed: 4 }],
  ['blessing-rune (fury)', blessingRune, { look: 'fury', seed: 4 }],
  ['paladin-aura (devotion)', paladinAura, { aura: 'devotion', seed: 1 }],
  ['paladin-aura (retribution)', paladinAura, { aura: 'retribution', seed: 1 }],
  ['paladin-aura (sanctity)', paladinAura, { aura: 'sanctity', seed: 1 }],
  ['consecration-cast', consecrationCast, { seed: 33 }],
  ['consecration', consecration, { w: 56, seed: 31 }],
  ['holy-shield', holyShield, { drop: 30, seed: 35 }],
  ['holy-shield (flipped)', holyShield, { drop: 30, flip: true, seed: 35 }],
  // The priest's (the options the director plays them with): the hits, the heals' four tiers, the buffs' one-shots, the fear and the scream's rings.
  ['smite-hit', smiteHit, { seed: 11 }],
  ['holy-fire-hit', holyFireHit, { seed: 14 }],
  ['holy-impact (uber)', holyImpact, { kind: 'uber', floor: 13, seed: 7 }],
  ['holy-nova', holyNova, { seed: 15 }],
  ['holy-shield (the nova’s flash, no bed)', holyShield, { bed: 0, seed: 35 }],
  ['fire-hand-cast', fireHandCast, { seed: 4 }],
  ['divine-favor-cast', divineFavorCast, { seed: 3 }],
  ...(['lesser', 'heal', 'greater', 'flash'] as const).map((tier): [string, FxModule, Record<string, unknown>] => [`priest-heal (${tier})`, priestHeal, { tier, seed: 5 }]),
  ['renew-chest', renewChest, { seed: 3 }],
  ['prayer-of-healing', prayerOfHealing, { seed: 5 }],
  ['prayer-of-healing-hit', prayerOfHealingHit, { seed: 8 }],
  ['fortitude', fortitude, { seed: 4 }],
  ['divine-spirit', divineSpirit, { seed: 6 }],
  ['seal-crown (Inner Fire)', sealCrown, { seed: 6 }],
  ['arcane-power (Power Infusion)', arcanePower, { seed: 5 }],
  ['divine-favor (Inner Focus)', divineFavor, { seed: 5 }],
  ['fade', fade, { seed: 4 }],
  ['shadow-word-pain', shadowWordPain, { seed: 41 }],
  ['mana-burn', manaBurn, { seed: 8 }],
  ['vampiric-embrace', vampiricEmbrace, { seed: 7 }],
  ['fear', fear, { seed: 53 }],
  ['intimidating-shout', intimidatingShout, { seed: 5 }],
  ['a monster’s heal (64 px tall)', priestHeal, { tier: 'greater', h: 64, seed: 5 }],
  // The rogue's, as the director plays them (render/fx-director.ts releasedBy, hitBy, landedBy, buffOn): a hand at (+9, −12) from the feet, a chest at the anchor.
  ['sinister-strike', sinisterStrike, { chest: -13, seed: 6 }],
  ['backstab-cast', backstabCast, { seed: 3 }],
  ['backstab-hit', backstabHit, { chest: -13, seed: 4 }],
  ['ghostly-strike', ghostlyStrike, { chest: -13, seed: 3 }],
  ['riposte', riposte, { chest: -13, seed: 8 }],
  ['bloody-explosion', bloodyExplosion, { seed: 7 }],
  ['eviscerate-hand', eviscerateHand, { seed: 5 }],
  ['eviscerate-hand (flipped)', eviscerateHand, { flip: true, seed: 5 }],
  ['eviscerate-hit', eviscerateHit, { seed: 6 }],
  ['bloodlust-hand', bloodlustHand, { seed: 3 }],
  ['expose-armor', exposeArmor, { h: 28, seed: 9 }],
  ['expose-armor (a big monster)', exposeArmor, { h: 64, seed: 9 }],
  ['kidney-shot-cast', kidneyShotCast, { seed: 5 }],
  ['cheap-shot-hit', cheapShotHit, { seed: 8 }],
  ['sap-cast', sapCast, { seed: 6 }],
  ['gouge-hand', gougeHand, { seed: 9 }],
  ['feint', feint, { seed: 12 }],
  ['divine-favor-cast', divineFavorCast, { seed: 3 }],
  ['fade', fade, { h: 28, seed: 4 }],
  ['presence-of-mind', presenceOfMind, { seed: 2 }],
  ['aspect (hawk)', aspect, { animal: 'hawk', h: 28, seed: 1 }],
  ['aspect (monkey)', aspect, { animal: 'monkey', h: 28, seed: 1 }],
  ['aspect (cheetah, a monster’s height)', aspect, { animal: 'cheetah', h: 64, seed: 1 }],
  ['deterrence', deterrence, { seed: 2 }],
  ['seal-crown', sealCrown, { h: 28, seed: 6 }],
  ['cold-blood', coldBlood, { seed: 3 }],
  ['flame-shock-hit', flameShockHit, { seed: 4 }],
  ['ward (fire)', ward, { palette: ward.WARD_FIRE, snow: 0, seed: 7 }],
  ['ward (frost)', ward, { palette: ward.WARD_FROST, snow: 1, seed: 7 }],
  // The shaman's totems: the auras on the party (gold, mana blue, Mana Tide's whirl), Fire Nova's rings and embers, Magma's burst, Earthbind's slow.
  ['totem-aura (gold)', totemAura, { palette: totemAura.TOTEM_GOLD, kind: 'gold', seed: 12 }],
  ['totem-aura (blue)', totemAura, { palette: totemAura.MANA_BLUE, kind: 'blue', seed: 12 }],
  ['totem-aura (tide)', totemAura, { palette: totemAura.MANA_BLUE, kind: 'tide', seed: 12 }],
  ['fire-nova', fireNova, { palette: fireNova.FIRE_NOVA, reach: 56, seed: 4 }],
  ['fire-nova-hit', fireNovaHit, { palette: SCHOOL.fire, seed: 21 }],
  ['immolate (Magma Totem)', immolateBurst, { palette: SCHOOL.fire, seed: 31 }],
  // The shaman's nature (the client's own models): the cast's release at the hand, Earth Shock's jolt, the restoring light of the nature heals, Windfury's rings.
  ['earth-shock', earthShock, { seed: 6 }],
  ['restoration', restoration, { seed: 4 }],
  ['nature-rings', natureRings, { seed: 7 }],
  // The warrior's, from the client's own models (render/fx-director.ts): the blows' impacts,
  ['decisive-strike', decisiveStrike, { seed: 6 }],
  ['decisive-strike (flipped, small)', decisiveStrike, { size: 0.9, flip: true, seed: 6 }],
  ['bloody-explosion', bloodyExplosion, { seed: 3 }],
  ['maim-hit', maimHit, { seed: 4 }],
  ['sunder-hit', sunderHit, { seed: 5 }],
  ['disarm-hit', disarmHit, { seed: 8 }],
  ['shield-bash-hit', shieldBashHit, { seed: 21 }],
  ['slam-hit', slamHit, { seed: 22 }],
  ['cleave-cast', cleaveCast, { seed: 61 }],
  ['cleave-hit', cleaveHit, { seed: 62 }],
  // Charge's dust, Thunder Clap's wave and sparks, the whirlwind's cloud,
  ['dust-land (kick-off)', dustLand, { skid: -1, seed: 52 }],
  ['dust-land (stop, flipped)', dustLand, { skid: 1, flip: true, seed: 52 }],
  ['thunderclap', thunderclap, { reach: 30, seed: 31 }],
  ['thunderclap-spark', thunderclapSpark, { seed: 33 }],
  ['whirlwind-spin', whirlwindSpin, { seed: 71 }],
  // the shouts' waves and marks, the rage's roar and red hands, Death Wish's hands,
  ['battle-shout', battleShout, { seed: 5 }],
  ['battle-shout (flipped)', battleShout, { flip: true, seed: 5 }],
  ['demo-shout', demoShout, { seed: 6 }],
  ['demo-shout-head', demoShoutHead, { h: 28, seed: 3 }],
  ['howl-head', howlHead, { h: 28, seed: 4 }],
  ['beast-rage', beastRage, { seed: 7 }],
  ['beast-rage (flipped)', beastRage, { flip: true, seed: 7 }],
  ['bloodlust-hand', bloodlustHand, { seed: 5 }],
  ['death-wish-hand', deathWishHand, { seed: 6 }],
  // the stances' icons, the shield and last stand self buffs, the taunt's spikes, the paladin's crown Sweeping Strikes plays.
  ['battle-stance', battleStance, { seed: 4 }],
  ['defensive-stance', defensiveStance, { seed: 5 }],
  ['berserker-stance', berserkerStance, { seed: 6 }],
  ['shield-wall', shieldWall, { seed: 7 }],
  ['shield-block', shieldBlock, { seed: 8 }],
  ['shield-block (flipped)', shieldBlock, { flip: true, seed: 8 }],
  ['last-stand', lastStand, { seed: 11 }],
  ['taunt-head', tauntHead, { seed: 9 }],
  ['taunt-head (a tall monster)', tauntHead, { h: 56, seed: 9 }],
  ['seal-crown', sealCrown, { seed: 6 }],
  // The hunter's stings: Serpent Sting's landing, Scorpid Sting's gathering at the feet, Hunter's Mark's sights, Counterattack's rings.
  ['bestow-disease', bestowDisease, { seed: 21 }],
  ['corruption-base', corruptionBase, { seed: 17 }],
  ['hunters-mark', huntersMark, { seed: 12 }],
  ['slowing-strike', slowingStrike, { seed: 19 }],
  ['fireball-hit', fireballHit, { seed: 4 }],
  ['fire-blast-hit', fireBlastHit, { seed: 3 }],
];
/** The loops: they end when they are stopped. */
const LOOP_LIST: Array<[string, FxModule, Record<string, unknown>]> = [
  ['cast-hand', castHand, { palette: ramp8('shadow'), style: 'smoke', seed: 3 }],
  ['shadow-hand', shadowHand, { seed: 3 }],
  ['fireball', fireball, { palette: ramp9('fire'), angle: 0.1, radius: 2.6, speed: 45, seed: 5 }],
  ['frostbolt', frostbolt, { angle: 0.1, speed: 60, seed: 5 }],
  // The hunter's stings: the poison and scorpid missiles, Serpent Sting's cloud, Wyvern Sting's Zs, Hunter's Mark's arrow.
  ['sting-missile (poison)', stingMissile, { angle: 0.1, seed: 4 }],
  ['sting-missile (scorpid)', stingMissile, { angle: 0.1, kind: 'scorpid', palette: stingMissile.SCORPID, seed: 4 }],
  ['bestow-disease-loop', bestowDiseaseLoop, { seed: 23 }],
  ['sleep-loop', sleepLoop, { seed: 31 }],
  ['hunters-mark-loop', huntersMarkLoop, { seed: 12 }],
  ['lightning-missile', lightningMissile, { angle: 0.1, speed: 120, seed: 5 }],
  ['lightning-hand', lightningHand, { seed: 3 }],
  ['lightning-shield-loop', lightningShieldLoop, { seed: 3 }],
  ['holy-hand (high, Chain Heal’s)', holyHand, { tier: 'high', seed: 3 }],
  ['chain-heal-base', chainHealBase, { seed: 3 }],
  ['fire-hand', fireHand, { seed: 3 }],
  ['ice-hand', iceHand, { seed: 3 }],
  ['fireball (client)', fireballMissile, { angle: 0.1, speed: 60, seed: 5 }],
  ['fireball (client, the game size)', fireballMissile, { angle: 0.1, speed: 60, size: 0.7, seed: 5 }],
  ['pyroblast', pyroblast, { angle: 0.1, speed: 60, seed: 6 }],
  ['hearth-cast', hearthCast, { seed: 4 }],
  ['arrow', arrow, { trail: 0, angle: 0.1, seed: 3 }],
  ['arrow (trail)', arrow, { trail: 1, palette: ramp8('arcane'), angle: 0.1, seed: 3 }],
  ['bullet', bullet, { angle: 0.1, seed: 4 }],
  // Hunter (shots): the ammo in the client's lights (an arrow, and a gun's slug), Scatter Shot's fireball, the daze and the confusion held on a head, Volley's arrows.
  ['arcane-shot', arcaneShot, { angle: 0.1, speed: 140, seed: 3 }],
  ['arcane-shot (bullet)', arcaneShot, { angle: 0.1, speed: 140, shape: 'bullet', seed: 3 }],
  ['multishot', multishot, { angle: 0.1, speed: 100, seed: 3 }],
  ['blinding-shot', blindingShot, { angle: 0.1, speed: 140, seed: 3 }],
  ['fireball (client)', scatterBall, { angle: 0.1, speed: 60, seed: 5 }],
  ['daze-loop', dazeLoop, { h: 28, seed: 3 }],
  ['confused-loop', confusedLoop, { h: 28, seed: 3 }],
  ['rain (volley)', volley, { w: 56, seed: 5 }],
  ['hammer-wrath', hammerWrath, { angle: 0.1, seed: 5 }],
  ['drain (to the hand)', drain, { palette: ramp8('shadow'), dx: 30, dy: 4, flow: -1, core: 0, seed: 4 }],
  ['drain (flay)', drain, { palette: ramp8('shadow'), dx: 30, dy: 4, flow: 1, core: 0.8, seed: 4 }],
  ['channel-beam', channelBeam, { palette: ramp8('nature'), dx: 30, dy: 4, flow: 1, seed: 6 }],
  ['channel-glow', channelGlow, { palette: ramp8('arcane'), seed: 5 }],
  ['cyclone', cyclone, { palette: cyclone.CYCLONE_WATER, h: 28, seed: 4 }],
  ['ice-block', iceBlock, { h: 28, seed: 7 }],
  ['frozen', frozen, { h: 28, seed: 4 }],
  ['ice-barrier', iceBarrier, { h: 28, seed: 5 }],
  ['mana-shield', manaShield, { h: 28, seed: 6 }],
  ['conjure-hand', conjureHand, { seed: 4 }],
  ['presence-of-mind-loop', presenceOfMindLoop, { seed: 2 }],
  ['arcane-power-loop', arcanePowerLoop, { h: 28, seed: 5 }],
  ['rain (shards)', rain, { palette: ramp8('frost'), kind: 'shards', w: 56, seed: 5 }],
  ['rain (fire)', rain, { palette: ramp8('fire'), kind: 'fire', w: 56, seed: 5 }],
  ['rain (arrows)', rain, { palette: ramp8('physical'), kind: 'arrows', w: 56, seed: 5 }],
  ['rain (motes)', rain, { palette: ramp8('nature'), kind: 'motes', w: 56, seed: 5 }],
  ['rain (blizzard)', blizzard, { w: 56, seed: 9 }],
  ['rez', rez, { seed: 14 }],
  ['deathcoil (the Coil)', deathcoil, { angle: 0.1, seed: 7 }],
  ['deathcoil (Shadow Bolt)', deathcoil, { angle: 0.1, look: 'bolt', palette: deathcoil.BOLT, accent: '#6a2be0', size: 0.7, seed: 7 }],
  ['soulfire', soulfire, { angle: 0.1, seed: 3 }],
  ['funnel (life, to the hand)', funnel, { palette: funnel.FUNNEL_LIFE, style: 'life', dx: 30, dy: 4, flow: -1, seed: 11 }],
  ['funnel (soul)', funnel, { palette: funnel.FUNNEL_SOUL, style: 'soul', dx: 30, dy: 4, flow: -1, seed: 11 }],
  ['funnel (mana)', funnel, { palette: funnel.FUNNEL_MANA, style: 'mana', dx: 30, dy: 4, flow: -1, seed: 11 }],
  ['funnel (health, to the pet)', funnel, { palette: funnel.FUNNEL_LIFE, style: 'life', dx: 30, dy: 4, flow: 1, seed: 11 }],
  ['corruption-loop', corruptionLoop, { seed: 22 }],
  ['immolate-loop', immolateLoop, { seed: 32 }],
  ['rain-of-fire', rainOfFire, { w: 56, seed: 41 }],
  // The druid's: the nature hand and Wrath's ball at the hand, Wrath flying, the held marks and auras, Tranquility's field round the druid.
  ['nature-precast', naturePrecast, { seed: 3 }],
  ['wrath-hand', wrathHand, { seed: 3 }],
  ['wrath', wrath, { angle: 0.1, speed: 200, seed: 6 }],
  ['rejuvenation-loop', rejuvenationLoop, { seed: 4 }],
  ['thorns-loop', thornsLoop, { seed: 13 }],
  ['faerie-fire-loop', faerieFireLoop, { seed: 5 }],
  ['insect-swarm-loop', insectSwarmLoop, { seed: 13 }],
  ['tigers-fury-loop', tigersFuryLoop, { seed: 11 }],
  ['enrage-loop', enrageLoop, { seed: 8 }],
  ['stun-swirl', stunSwirl, { seed: 3 }],
  ['slow-root-loop', slowRootLoop, { seed: 16 }],
  ['web-root', webRoot, { seed: 17 }],
  ['school-root', schoolRoot, { seed: 18 }],
  ['tranquility', tranquility, { seed: 16 }],
  ['holy-hand (low)', holyHand, { tier: 'low', seed: 3 }],
  ['holy-hand (med)', holyHand, { tier: 'med', seed: 3 }],
  ['holy-hand (high)', holyHand, { tier: 'high', seed: 3 }],
  ['divine-favor-hand', divineFavorHand, { seed: 3 }],
  ['stun-swirl', stunSwirl, { h: 28, seed: 3 }],
  ['stun-swirl (a monster, 64 px tall)', stunSwirl, { h: 64, seed: 3 }],
  ['stun-loop', stunLoop, { palette: ramp8('holy'), seed: 3 }],
  ['repentance-loop', repentanceLoop, { h: 28, seed: 8 }],
  ['blessing-bubble', blessingBubble, { seed: 4 }],
  ['paladin-aura-loop (devotion)', paladinAuraLoop, { aura: 'devotion', seed: 1 }],
  ['paladin-aura-loop (sanctity)', paladinAuraLoop, { aura: 'sanctity', seed: 1 }],
  // The priest's: the hands, the held auras, Mind Flay's rope.
  ['holy-hand (low)', holyHand, { tier: 'low', seed: 3 }],
  ['holy-hand (high)', holyHand, { tier: 'high', seed: 3 }],
  ['holy-precast-base', holyPrecastBase, { seed: 8 }],
  ['fire-hand', fireHand, { seed: 3 }],
  ['divine-favor-hand', divineFavorHand, { seed: 3 }],
  ['renew-loop', renewLoop, { seed: 6 }],
  ['power-word-shield', powerWordShield, { seed: 6 }],
  ['arcane-power-loop', arcanePowerLoop, { seed: 5 }],
  ['shadowform-loop', shadowformLoop, { seed: 14 }],
  ['silence-loop', silenceLoop, { seed: 11 }],
  ['fear-loop', fearLoop, { seed: 52 }],
  ['funnel (Mind Flay’s rope)', funnel, { palette: funnel.FUNNEL_MANA, style: 'flay', dx: 30, dy: 4, flow: 1, seed: 11 }],
  ['befuddle', befuddle, { h: 28, seed: 3 }],
  ['presence-of-mind-loop', presenceOfMindLoop, { seed: 2 }],
  ['deterrence-loop', deterrenceLoop, { seed: 2 }],
  ['cold-blood-loop', coldBloodLoop, { seed: 4 }],
  ['slice-and-dice-loop', sliceAndDiceLoop, { seed: 5 }],
  ['holy-hand (Blade Flurry)', holyHand, { tier: 'low', seed: 3 }],
  ['poison-coat', poisonCoat, { seed: 3 }],
  // The warrior's: Charge's trail, the slowed ground, the red hands of the rages and Death Wish, Last Stand's flush, the stun swirl, Sweeping Strikes' hand.
  ['charge-trail', chargeTrail, { seed: 51 }],
  ['charge-trail (flipped)', chargeTrail, { flip: true, seed: 51 }],
  ['slow-ground', slowGround, { seed: 41 }],
  ['bloodlust-hand-loop', bloodlustHandLoop, { seed: 5 }],
  ['death-wish-hand-loop', deathWishHandLoop, { seed: 6 }],
  ['last-stand-loop', lastStandLoop, { seed: 12 }],
  ['stun-swirl', stunSwirl, { seed: 3 }],
  ['holy-hand (low)', holyHand, { tier: 'low', seed: 3 }],
];
/** Where the scene plays them: the feet of bodies in the party's and the monsters' places, from the left of the group to the right of the pack. */
const ANCHORS: Array<[number, number]> = [[110, 140], [168, 140], [216, 144], [250, 150], [60, 146]];
/** Where a nova is cast from: the party's places (its crystals fly far to the sides). */
const PARTY_ANCHORS: Array<[number, number]> = [[150, 140], [168, 140], [190, 144]];

/** Where an area channel falls: over the pack (a rain is as wide as the pack). */
const PACK_ANCHORS: Array<[number, number]> = [[200, 144], [216, 144], [224, 140]];

/** A frame bigger than the scene, 24 px all round, to see what leaks out of it. */
function marginFrame(): FxFrame {
  const M = 24;
  return createFrame(W + 2 * M, H + 2 * M, -M, -M);
}

/** The count of lit pixels (color or light) outside the scene's rectangle, and inside it. */
function lit(f: FxFrame): { out: number; inside: number } {
  let out = 0;
  let inside = 0;
  for (let j = 0; j < f.h; j++) {
    for (let i = 0; i < f.w; i++) {
      const k = j * f.w + i;
      if (!f.color[k] && !(f.light[k] & 0xffffff)) continue;
      const x = i + f.ox;
      const y = j + f.oy;
      if (x < 0 || x >= W || y < 0 || y >= H) out++;
      else inside++;
    }
  }
  return { out, inside };
}

/**
 * The effects whose reach is wide (they spread over the pack or fly far): they are tried from the party's places. The strokes and the burst
 * flung leftward are a monster's: they go the other way from where the pack stands, as the cone's breath does.
 */
const WIDE = new Set(['frost-nova', 'arcane-explosion', 'blast-wave', 'fire-nova', 'nova (arcane)', 'nova (shock)', 'nova (shout)', 'whirlwind', 'cone', 'cone (breath, flipped)', 'roar', 'swipe (flipped)', 'rake', 'bloody-burst (heavy, flung left)', 'holy-nova', 'intimidating-shout', 'thunderclap', 'whirlwind-spin', 'cleave-cast', 'dust-land (stop, flipped)', 'battle-shout', 'battle-shout (flipped)', 'demo-shout']);

describe('every vendored effect ends and stays in the scene', () => {
  for (const [name, mod, opts] of EFFECT_LIST) {
    it(`${name}: draws, ends after its duration, never leaves the 384×216 scene`, () => {
      for (const [x, y] of WIDE.has(name) ? PARTY_ANCHORS : ANCHORS) {
        const fx = createFx(mod, { ...opts, x, y });
        const D = fx.meta.duration;
        expect(fx.meta.loop).toBe(false);
        const f = marginFrame();
        let drew = 0;
        let leaked = 0;
        const dt = 1 / 30;
        for (let t = 0; t < D - 1e-6; t += dt) {
          fx.update(dt);
          if (Math.round(t / dt) % 3) continue;
          clearFrame(f);
          fx.draw(f, 'back');
          fx.draw(f, 'front');
          const l = lit(f);
          drew += l.inside;
          leaked += l.out;
        }
        expect(drew, `${name} at ${x},${y} draws`).toBeGreaterThan(0);
        expect(leaked, `${name} at ${x},${y} outside the scene`).toBe(0);
        fx.update(0.5);
        expect(fx.done(), name).toBe(true);
      }
    });
  }

  for (const [name, mod, opts] of LOOP_LIST) {
    it(`${name}: a loop that draws, never leaves the scene, and ends once stopped`, () => {
      for (const [x, y] of name.startsWith('rain') ? PACK_ANCHORS : ANCHORS) {
        const fx = createFx(mod, { ...opts, x, y });
        expect(fx.meta.loop).toBe(true);
        const f = marginFrame();
        let drew = 0;
        for (let t = 0; t < fx.meta.duration * 2; t += 1 / 30) {
          fx.update(1 / 30);
          clearFrame(f);
          fx.draw(f, 'back');
          fx.draw(f, 'front');
          const l = lit(f);
          drew += l.inside;
          expect(l.out, `${name} at ${x},${y} outside the scene`).toBe(0);
        }
        expect(drew, name).toBeGreaterThan(0);
        expect(fx.done()).toBe(false);
        fx.stop();
        fx.update(0.5);
        expect(fx.done(), name).toBe(true);
      }
    });
  }

  it('the precast has a look for every school; the shadow, nature, fire, frost and lightning schools’ are the client’s own', () => {
    expect(precastFx('shadow')[0]).toBe(shadowHand);
    expect(precastFx('nature')[0]).toBe(naturePrecast);
    for (const s of SCHOOLS.filter((x) => !['shadow', 'nature', 'fire', 'frost', 'storm'].includes(x))) expect(precastFx(s)[0], s).toBe(castHand);
    // Wrath’s ball (any nature missile) and the Balance’s violet rings (Moonfire, Starfire) are theirs, whatever the school.
    expect(precastFx('nature', fxOf('bolt', 'nature', { look: 'wrath' }))[0]).toBe(wrathHand);
    expect(precastFx('nature', fxOf('bolt', 'nature'))[0]).toBe(naturePrecast);
    expect(precastFx('nature', fxOf('heal', 'nature'))[0]).toBe(naturePrecast);
    for (const look of ['moonfire', 'starfire'] as const) expect(precastFx('arcane', fxOf('sky', 'arcane', { look }))).toEqual([castHand, { palette: ramp8('arcane'), style: 'magic', seed: 3 }]);
    for (const s of SCHOOLS) {
      const [mod, o] = precastFx(s);
      const fx = createFx(mod, { x: 160, y: 100, ...o });
      const f = createFrame(W, H);
      fx.update(0.4);
      fx.draw(f, 'front');
      expect(lit(f).inside, s).toBeGreaterThan(0);
    }
  });

  it('the fire and frost schools’ precast is the client’s own hand, the schools with no model of their own cast-hand’s style', () => {
    expect(precastFx('fire')[0]).toBe(fireHand);
    expect(precastFx('frost')[0]).toBe(iceHand);
    expect(precastFx('storm')[0]).toBe(lightningHand);
    // Chain Heal (holy by line) has the client's high holy precast, the rest of the holy school cast-hand's style.
    expect(precastFx('holy', fxOf('heal', 'holy', { look: 'chainheal' }))[0]).toBe(holyHand);
    expect(precastFx('holy')[0]).toBe(castHand);
    expect(precastFx('nature')[0]).toBe(naturePrecast);
    expect(precastFx('physical')[0]).toBe(castHand);
    for (const s of SCHOOLS) {
      const [mod, o] = precastFx(s);
      const fx = createFx(mod, { x: 160, y: 100, ...o });
      const f = createFrame(W, H);
      fx.update(0.4);
      fx.draw(f, 'front');
      expect(lit(f).inside, s).toBeGreaterThan(0);
    }
  });

  it('judgement without its hammer draws less than with it, and still lands its light', () => {
    const at = (hammer: boolean): number => {
      const fx = createFx(judgement, { x: 216, y: 150, palette: SCHOOL.holy, hammer, seed: 5 });
      const f = createFrame(W, H);
      let n = 0;
      for (let t = 0; t < 1.3; t += 1 / 30) {
        fx.update(1 / 30);
        clearFrame(f);
        fx.draw(f, 'back');
        fx.draw(f, 'front');
        n += lit(f).inside;
      }
      return n;
    };
    const plain = at(false);
    expect(plain).toBeGreaterThan(300);
    expect(plain).toBeLessThan(at(true));
  });

  it('the plain swing’s smear is gone before the director drops it, and hearth-in hides the body until its flash', () => {
    const fx = createFx(slash, { heavy: false, x: 168, y: 140, seed: 7 });
    const f = createFrame(W, H);
    fx.update(0.3);
    fx.draw(f, 'front');
    expect(lit(f).inside).toBe(0);
    expect(hearthIn.actorAlpha(0.1)).toBe(0);
    expect(hearthIn.actorAlpha(0.3)).toBe(1);
  });
});

/* ---------- families × schools ---------- */

const empty = (): FightFrame => ({ acts: new Map(), foes: [], bolts: [], links: [], flashes: [], areas: [], impacts: [], presses: [], rezzing: [] });
const fxOf = (family: SpellFx['family'], school: School, extra: Partial<SpellFx> = {}): SpellFx => ({ family, school, flightMs: 250, ...extra });
const bolt = (fx: SpellFx, p: number, id = 1): Bolt => ({ x0: 110, y0: 128, x1: 212, y1: 131, p, fx, id });
const flash = (kind: Flash['kind'], fx: SpellFx, p: number, over: Partial<Flash> = {}): Flash => ({ kind, x: 216, y: 131, p, fx, id: 9, ...over });
const link = (fx: SpellFx, p = 0.9, id = 4): Link => ({ x0: 120, y0: 128, x1: 168, y1: 128, p, fx, flow: 1, id });
const area = (fx: SpellFx, over: Partial<Area> = {}): Area => ({ x: 150, feet: 140, w: 56, p: 0.2, fx, held: false, id: 5, ...over });

/** Runs a director through frames and returns the names of the effects it started. */
function run(frames: FightFrame[], d = new FxDirector()): string[] {
  const names: string[] = [];
  d.onSpawn = (n) => names.push(n);
  for (const f of frames) d.step(f, [], 16, 1);
  return names;
}

/** What the director starts for one element of each family and flag, by the effect's name: every family of the choreography is here. */
interface Case {
  family: SpellFx['family'];
  label: string;
  /** The frames the director is given for a spell of the school. */
  frames: (school: School) => FightFrame[];
  /** The effects it starts for the school, in order. */
  names: (school: School) => string[];
}

const CASES: Case[] = [
  { family: 'slash', label: 'the plain swing: smear, hit', frames: (s) => [{ ...empty(), flashes: [flash('swing', fxOf('slash', s, { flightMs: 0 }), 0.2), flash('impact', fxOf('slash', s, { flightMs: 0 }), 0.1, { id: 10 })] }], names: () => ['Slash', 'Weapon hit'] },
  { family: 'slash', label: 'an ability with a bleed: smear, hit, wound', frames: (s) => [{ ...empty(), flashes: [flash('swing', fxOf('slash', s, { heavy: true, bleed: true }), 0.2), flash('impact', fxOf('slash', s, { heavy: true, bleed: true }), 0.1, { id: 10 })] }], names: () => ['Slash', 'Weapon hit', 'Bleed'] },
  { family: 'shot', label: 'an arrow flies and lands', frames: (s) => [{ ...empty(), bolts: [bolt(fxOf('shot', s, { shape: 'arrow', flightMs: 150 }), 0.3)] }, empty()], names: () => ['Arrow', 'Shot hit'] },
  { family: 'shot', label: 'a bullet flies and lands', frames: (s) => [{ ...empty(), bolts: [bolt(fxOf('shot', s, { shape: 'bullet', flightMs: 150 }), 0.3)] }, empty()], names: () => ['Bullet', 'Shot hit'] },
  { family: 'shot', label: 'a hammer is thrown and lands', frames: (s) => [{ ...empty(), bolts: [bolt(fxOf('shot', s, { shape: 'hammer', heavy: true, flightMs: 150 }), 0.3)] }, empty()], names: () => ['Hammer of Wrath', 'Holy impact'] },
  { family: 'bolt', label: 'a missile flies and bursts (the lightning snaps)', frames: (s) => [{ ...empty(), bolts: [bolt(fxOf('bolt', s, { shape: s === 'storm' ? 'zap' : 'orb' }), 0.1)] }, { ...empty(), bolts: [bolt(fxOf('bolt', s, { shape: s === 'storm' ? 'zap' : 'orb' }), 0.6)] }, empty()], names: (s) => (s === 'storm' ? ['Lightning flash (hand)', 'Lightning missile', 'Lightning hit'] : s === 'frost' ? ['Frostbolt', 'Frost hit'] : s === 'shadow' ? ['Death Coil (missile)', 'Death Coil (hit)'] : s === 'fire' ? ['Fireball (client)', 'Fireball hit'] : ['Fireball', 'Bolt impact']) },
  { family: 'bolt', label: 'a big fire missile (Pyroblast) flies as the big ball and bursts as a fireball', frames: (s) => [{ ...empty(), bolts: [bolt(fxOf('bolt', s, { shape: 'orb', bigBolt: s === 'fire' }), 0.1)] }, { ...empty(), bolts: [bolt(fxOf('bolt', s, { shape: 'orb', bigBolt: s === 'fire' }), 0.6)] }, empty()], names: (s) => (s === 'fire' ? ['Pyroblast (missile)', 'Fireball hit'] : s === 'frost' ? ['Frostbolt', 'Frost hit'] : s === 'shadow' ? ['Death Coil (missile)', 'Death Coil (hit)'] : s === 'storm' ? ['Fireball', 'Lightning hit'] : ['Fireball', 'Bolt impact']) },
  { family: 'strike', label: 'a fire blow lands as the client’s scorch when cast, its fire hit when instant', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('strike', s, { fireBlow: s === 'fire' ? 'scorch' : undefined }), 0.1), flash('impact', fxOf('strike', s, { fireBlow: s === 'fire' ? 'blast' : undefined }), 0.1, { id: 10, x: 250 })] }], names: (s) => (s === 'fire' ? ['Searing Pain (hit)', 'Fire Blast hit'] : s === 'holy' ? ['Judgement', 'Judgement'] : s === 'frost' ? ['Frost hit', 'Frost hit'] : ['Bolt impact', 'Bolt impact']) },
  { family: 'bolt', label: 'an arcane missile tick, a volley of three', frames: (s) => [{ ...empty(), bolts: [bolt(fxOf('bolt', s, { shape: 'missile', flightMs: 150 }), 0.1)] }], names: () => ['Missiles (arcane)'] },
  { family: 'strike', label: 'a direct strike bursts (a holy one slams the light)', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('strike', s), 0.1)] }], names: (s) => (s === 'holy' ? ['Judgement'] : s === 'frost' ? ['Frost hit'] : ['Bolt impact']) },
  { family: 'strike', label: 'Flame Shock’s own impact, whatever the school says', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('strike', s, { look: 'flameshock' }), 0.1)] }], names: () => ['Flame Shock hit'] },
  { family: 'strike', label: 'Earth Shock’s jolt, whatever the school says', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('strike', s, { look: 'earthshock' }), 0.1)] }], names: () => ['Earth Shock (impact)'] },
  { family: 'buff', label: 'the shaman’s nature on the receiver as the cast leaves the hand (Nature’s Swiftness, Rockbiter, Windfury)', frames: (s) => [{ ...empty(), flashes: (['earthshock', 'rockbiter', 'windfury'] as const).map((look, id) => flash('release', fxOf('buff', s, { look }), 0, { x: 120, y: 128, tx: 216, tfeet: 144, id })) }], names: () => ['Earth Shock (impact)', 'Rockbiter orbit', 'Nature rings'] },
  { family: 'buff', label: 'those nature looks have no landing of their own (an aura’s gain does not play a second buff)', frames: (s) => [{ ...empty(), flashes: (['earthshock', 'rockbiter', 'windfury'] as const).map((look, id) => flash('landing', fxOf('buff', s, { look }), 0.1, { id })) }], names: () => [] },
  { family: 'strike', label: 'a strike released on its target', frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('strike', s), 0, { x: 120, y: 128, tx: 216, tfeet: 144 })] }], names: (s) => (s === 'holy' ? ['Judgement'] : []) },
  { family: 'strike', label: 'a taunt', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('strike', s, { taunt: true }), 0.1)] }], names: () => ['Taunt (head)'] },
  { family: 'strike', label: 'an interrupt’s star', frames: (s) => [{ ...empty(), flashes: [flash('star', fxOf('strike', s), 0.1)] }], names: () => ['Interrupt'] },
  { family: 'strike', label: 'an arcane interrupt (Counterspell) is the rune rings round the caster it cuts, and draws nothing when it is cast', frames: (s) => [{ ...empty(), flashes: [flash('star', fxOf('strike', s, { counter: true }), 0.1), flash('impact', fxOf('strike', s, { counter: true }), 0.1, { id: 10 })] }], names: () => ['Counterspell'] },
  { family: 'lightning', label: 'a hop of chain lightning', frames: (s) => [{ ...empty(), links: [link(fxOf('lightning', s, { chain: true }))] }], names: () => ['Chain Lightning (hop)'] },
  { family: 'lightning', label: 'the first hop of chain lightning leaves the hand in the flash', frames: (s) => [{ ...empty(), links: [{ ...link(fxOf('lightning', s, { chain: true })), hand: true }] }], names: () => ['Lightning flash (hand)', 'Chain Lightning (hop)'] },
  { family: 'slash', label: 'Stormstrike: smear, hit, lightning on the body', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('slash', s, { heavy: true, look: 'stormstrike' }), 0.1, { id: 10 })] }], names: () => ['Weapon hit', 'Lightning hit'] },
  { family: 'buff', label: 'Lightning Shield leaves the hand in the flash and takes hold on the body', frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('buff', s, { look: 'lightningshield' }), 0.1, { x: 120, y: 128 }), flash('landing', fxOf('buff', s, { look: 'lightningshield' }), 0.1, { id: 10 })] }], names: () => ['Lightning flash (hand)', 'Lightning Shield (taking hold)'] },
  { family: 'sky', label: 'a column from the sky', frames: (s) => [{ ...empty(), links: [{ x0: 216, y0: 0, x1: 216, y1: 131, p: 0.3, fx: fxOf('sky', s), flow: 1, id: 3 }] }], names: () => ['Moonfire'] },
  ...(['curse', 'stun', 'dot', 'sigil', 'flicker', 'crack'] as const).map((mk): Case => ({
    family: 'afflict',
    label: `a ${mk} released on its target`,
    frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('afflict', s, { mark: mk }), 0, { x: 120, y: 128, tx: 216, tfeet: 144 })] }],
    names: () => [{ curse: 'Curse', stun: undefined, dot: 'Damage over time', sigil: 'Hunter\'s Mark (landing)', flicker: 'Mark', crack: 'Mark' }[mk]].filter((n): n is string => !!n),
  })),
  { family: 'afflict', label: 'a transform (Polymorph) is smoke where the body is swapped, none when the cast ends', frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('afflict', s, { mark: 'morph' }), 0, { x: 120, y: 128, tx: 216, tfeet: 144 }), flash('landing', fxOf('afflict', s, { mark: 'morph' }), 0.1, { id: 10 })] }], names: () => ['Polymorph'] },
  { family: 'afflict', label: 'a stun with no hold of its own is no landing: the swirl is held by the aura; the other holds keep their stars', frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('afflict', s, { mark: 'control' }), 0, { x: 120, y: 128, tx: 216, tfeet: 144 })] }], names: () => ['Stun'] },
  { family: 'afflict', label: 'Repentance takes hold of a head', frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('afflict', s, { mark: 'incapacitate' }), 0, { x: 120, y: 128, tx: 216, tfeet: 144 })] }], names: () => ['Repentance'] },
  { family: 'afflict', label: 'a bleed lands', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('afflict', s, { bleed: true }), 0.1)] }], names: () => ['Bleed'] },
  { family: 'afflict', label: 'a judgement’s debuff lights the target with the holy star', frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('afflict', s, { mark: 'flicker', look: 'judgement' }), 0, { x: 120, y: 128, tx: 216, tfeet: 144 })] }], names: () => ['Holy impact'] },
  { family: 'drain', label: 'a drain’s stream', frames: (s) => [{ ...empty(), links: [link(fxOf('drain', s), 0.5)] }], names: () => ['Drain (channel)'] },
  { family: 'stream', label: 'a flay’s stream (the shadow school’s is Mind Flay’s funnel)', frames: (s) => [{ ...empty(), links: [link(fxOf('stream', s, { stream: 'flay' }), 0.5)] }], names: (s) => (s === 'shadow' ? ['Funnel (drain / life / soul / mana)'] : ['Drain (channel)']) },
  { family: 'stream', label: 'a gift’s stream', frames: (s) => [{ ...empty(), links: [link(fxOf('stream', s, { stream: 'give' }), 0.5)] }], names: () => ['Channel stream'] },
  { family: 'stream', label: 'Arcane Missiles’ stream has no beam of its own', frames: (s) => [{ ...empty(), links: [link(fxOf('stream', s, { stream: 'missiles' }), 0.5)] }], names: () => [] },
  { family: 'rain', label: 'an area channel', frames: (s) => [{ ...empty(), areas: [area(fxOf('rain', s, { aoe: true }), { held: true })] }], names: (s) => (s === 'fire' ? ['Rain of Fire (meteors over a pack)'] : ['Rain (area channel)']) },
  { family: 'rain', label: 'a frost area channel is Blizzard’s ice storm', frames: (s) => [{ ...empty(), areas: [area(fxOf('rain', s, { aoe: true, channel: true }), { held: true })] }], names: (s) => (s === 'frost' ? ['Blizzard (ice storm over a pack)'] : s === 'fire' ? ['Rain of Fire (meteors over a pack)'] : ['Rain (area channel)']) },
  { family: 'rain', label: 'a tick of a frost area channel drops the ice on the body', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('rain', s, { aoe: true, channel: true }), 0.1)] }], names: (s) => (s === 'frost' ? ['Blizzard hit (ice on a body)'] : ['Bolt impact']) },
  { family: 'rain', label: 'a one-shot area (a column, a glow)', frames: (s) => [{ ...empty(), areas: [area(fxOf('rain', s, { aoe: true })), area(fxOf('rain', s, { aoe: true, ground: 'glow' }), { id: 6 })] }], names: (s) => [s === 'fire' ? 'Flamestrike (pillar from the ground)' : 'Ground burst (area one-shot)', s === 'holy' ? 'Consecration (holy ground)' : 'Ground burst (area one-shot)'] },
  { family: 'nova', label: 'a damage nova (an arcane one is Arcane Explosion)', frames: (s) => [{ ...empty(), areas: [area(fxOf('nova', s, { aoe: true }))] }], names: (s) => (s === 'frost' ? ['Frost Nova (client)'] : s === 'arcane' ? ['Arcane Explosion'] : ['Nova (caster burst)']) },
  { family: 'nova', label: 'a nova’s blow on a body (Arcane Explosion’s rune circle)', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('nova', s, { aoe: true }), 0.1)] }], names: (s) => (s === 'arcane' ? ['Arcane hit (Arcane Explosion)'] : ['Bolt impact']) },
  { family: 'nova', label: 'an instant fire burst of ten yards or more is Blast Wave’s disc, with embers on each body it strikes', frames: (s) => [{ ...empty(), areas: [area(fxOf('nova', s, { aoe: true, blast: true }))], flashes: [flash('impact', fxOf('nova', s, { aoe: true, blast: true }), 0.1)] }], names: (s) => (s === 'arcane' ? ['Arcane hit (Arcane Explosion)', 'Arcane Explosion'] : ['Blast hit (Blast Wave, Fire Nova)', 'Blast Wave (fire nova)']) },
  { family: 'nova', label: 'a shout', frames: (s) => [{ ...empty(), areas: [area(fxOf('nova', s, { aoe: true, shout: true }))] }], names: () => ['Nova (caster burst)'] },
  { family: 'nova', label: 'a cone from the hand, toward the foes or the party', frames: (s) => [{ ...empty(), areas: [area(fxOf('nova', s, { aoe: true, cone: true }), { hand: [160, 128], toward: 216 }), area(fxOf('nova', s, { aoe: true, cone: true }), { id: 6, hand: [212, 130], toward: 168 })] }], names: () => ['Cone (hand spray)', 'Cone (hand spray)'] },
  { family: 'nova', label: 'the whirlwind', frames: (s) => [{ ...empty(), areas: [area(fxOf('nova', s, { aoe: true, whirl: true }))] }], names: () => ['Whirlwind', 'Whirlwind cloud'] },
  { family: 'heal', label: 'a direct heal lands on the body', frames: (s) => [{ ...empty(), links: [link(fxOf('heal', s))] }], names: (s) => (s === 'nature' ? ['Restoration (heal)'] : ['Holy heal']) },
  { family: 'heal', label: 'a chain heal hops', frames: (s) => [{ ...empty(), links: [link(fxOf('heal', s, { chain: true }))] }], names: () => ['Chain heal'] },
  { family: 'heal', label: 'a party heal glows on each', frames: (s) => [{ ...empty(), flashes: [flash('glow', fxOf('heal', s, { aoe: true }), 0.1)] }], names: () => ['Party heal'] },
  { family: 'ward', label: 'a heal over time', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('ward', s), 0.1)] }], names: (s) => (s === 'nature' ? ['Rejuvenation (heal)'] : ['Heal over time']) },
  { family: 'ward', label: 'an absorb', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('ward', s, { absorb: true }), 0.1)] }], names: () => ['Ward bubble'] },
  { family: 'ward', label: 'a school’s ward swirls once on the cast', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('ward', s, { absorb: true, shell: 'ward' }), 0.1)] }], names: () => ['School ward (landing)'] },
  { family: 'ward', label: 'Ice Barrier’s dome and Mana Shield’s bubble are the lasting loop: the landing draws nothing', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('ward', s, { absorb: true, shell: 'ice' }), 0.1), flash('landing', fxOf('ward', s, { absorb: true, shell: 'mana' }), 0.1)] }], names: () => [] },
  { family: 'buff', label: 'a buff lands', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('buff', s), 0.1)] }], names: () => ['Buff'] },
  { family: 'buff', label: 'the fire or frost ward’s swirl on the caster (Elemental Mastery, an imbue)', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('buff', s, { look: 'fireward' }), 0.1), flash('landing', fxOf('buff', s, { look: 'frostward' }), 0.1, { id: 10 })] }], names: () => ['School ward (landing)', 'School ward (landing)'] },
  { family: 'buff', label: 'an Intellect buff opens the arcane eye', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('buff', s, { intellect: true }), 0.1)] }], names: () => ['Arcane Intellect'] },
  { family: 'buff', label: 'a frost armor raises the frosted shield', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('buff', s, { frostArmor: true }), 0.1)] }], names: () => ['Frost Armor'] },
  { family: 'buff', label: 'a mage armor raises the violet rune shield', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('buff', s, { mageArmor: true }), 0.1)] }], names: () => ['Mage Armor'] },
  { family: 'buff', label: 'the mage’s utility buffs land as the client’s own (a conjuring and Cold Snap play at the cast’s end, not on a gain)', frames: (s) => [{ ...empty(), flashes: [flash('landing', fxOf('buff', s, { utility: 'amplify' }), 0.1, { id: 20 }), flash('landing', fxOf('buff', s, { utility: 'dampen' }), 0.1, { id: 21 }), flash('landing', fxOf('buff', s, { utility: 'power' }), 0.1, { id: 22 }), flash('landing', fxOf('buff', s, { utility: 'combustion' }), 0.1, { id: 23 }), flash('landing', fxOf('buff', s, { utility: 'presence' }), 0.1, { id: 24 }), flash('landing', fxOf('buff', s, { utility: 'conjure' }), 0.1, { id: 25 }), flash('landing', fxOf('buff', s, { utility: 'coldSnap' }), 0.1, { id: 26 })] }], names: () => ['Amplify Magic', 'Dampen Magic', 'Arcane Power', 'Combustion', 'Presence of Mind'] },
  { family: 'buff', label: 'a conjuring ends in a flash at the hand, Cold Snap’s ice rises on the caster as the cast ends', frames: (s) => [{ ...empty(), flashes: [flash('release', fxOf('buff', s, { utility: 'conjure' }), 0.1, { id: 30, x: 120, y: 128 }), flash('release', fxOf('buff', s, { utility: 'coldSnap' }), 0.1, { id: 31, x: 120, y: 128, tx: 120, tfeet: 144 })] }], names: () => ['Conjure (flash)', 'Cold Snap'] },
  { family: 'buff', label: 'a held channel glows', frames: (s) => [{ ...empty(), flashes: [flash('glow', fxOf('buff', s), 0.1)] }], names: () => ['Channel glow'] },
  { family: 'bolt', label: 'a leech’s life flies back', frames: (s) => [{ ...empty(), flashes: [flash('return', fxOf('bolt', s, { leech: true }), 0.1, { x1: 177, y1: 128 })] }], names: () => ['Leech return'] },
  { family: 'proc', label: 'a seal’s proc', frames: (s) => [{ ...empty(), flashes: [flash('impact', fxOf('proc', s), 0.1)] }], names: () => ['Bolt impact'] },
];

describe('every family × school of the choreography has its effect: nothing is left to old drawings', () => {
  it('a ramp of the right length, a precast style, for every school', () => {
    for (const s of SCHOOLS) {
      expect(ramp9(s), s).toHaveLength(9);
      expect(ramp8(s), s).toHaveLength(8);
      expect(['smoke', 'flame', 'frost', 'sparkle', 'magic', 'crackle', 'motes'], s).toContain(handStyle(s));
      for (const c of [...ramp9(s), ...ramp8(s)]) expect(c, s).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(ramp8('arcane')).toEqual(SCHOOL.moon);
    expect(ramp8('physical')).toEqual(PHYS);
    expect(handStyle('shadow')).toBe('smoke');
    expect(handStyle('fire')).toBe('flame');
    expect(handStyle('frost')).toBe('frost');
    // The client's own magic precast (magic_precast_hand) is the arcane school's, in violet: the other arcane effects keep the moonlight.
    expect(handStyle('arcane')).toBe('magic');
    expect(handPalette('arcane')).toEqual(SCHOOL.arcane);
    expect(handPalette('fire')).toEqual(ramp8('fire'));
  });

  it('the cases cover every family of the choreography but none', () => {
    const all: Array<SpellFx['family']> = ['bolt', 'shot', 'strike', 'lightning', 'sky', 'afflict', 'drain', 'stream', 'rain', 'nova', 'heal', 'ward', 'buff', 'slash', 'proc'];
    expect(new Set(CASES.map((c) => c.family))).toEqual(new Set(all));
  });

  for (const c of CASES) {
    it(`${c.family}: ${c.label}, in every school`, () => {
      for (const school of SCHOOLS) expect(run(c.frames(school)), `${school}`).toEqual(c.names(school));
    });
  }

  it('what the kinds are, by school and flag', () => {
    expect(['frost', 'fire', 'physical', 'holy', 'nature'].map((s) => rainKind(fxOf('rain', s as School)))).toEqual(['shards', 'fire', 'arrows', 'motes', 'motes']);
    expect(rainKind(fxOf('rain', 'arcane', { heavy: true }))).toBe('arrows');
    expect(['fire', 'nature', 'shadow', 'holy'].map((s) => dotKind(s as School))).toEqual(['fire', 'poison', 'shadow', 'shadow']);
    expect(['physical', 'storm', 'nature', 'arcane', 'fire', 'holy'].map((s) => novaKind(fxOf('nova', s as School)))).toEqual(['shock', 'shock', 'shock', 'arcane', 'arcane', 'arcane']);
    expect(novaKind(fxOf('nova', 'physical', { shout: true }))).toBe('shout');
  });

  it('a loop is held while its element is in the frame and stops with it', () => {
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    const held: FightFrame = { ...empty(), links: [link(fxOf('drain', 'shadow'), 0.5)], areas: [area(fxOf('rain', 'frost', { aoe: true }), { held: true })], flashes: [flash('glow', fxOf('buff', 'arcane'), 0.1)] };
    for (let i = 0; i < 20; i++) d.step(held, [], 100, 1);
    expect(names).toEqual(['Drain (channel)', 'Channel glow', 'Rain (area channel)']);
    expect(d.size).toBe(3);
    for (let i = 0; i < 8; i++) d.step(empty(), [], 100, 1);
    expect(d.size).toBe(0);
  });

  it('a Blizzard channel is one held instance whose spot stays where it was cast', () => {
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    const fx = fxOf('rain', 'frost', { aoe: true, channel: true });
    const at = (x: number): FightFrame => ({ ...empty(), areas: [area(fx, { held: true, id: 9, x })] });
    d.step(at(150), [], 100, 1);
    d.step(at(150), [], 100, 1);
    expect(names).toEqual(['Blizzard (ice storm over a pack)']);
    expect(d.size).toBe(1);
  });

  it('an effect that lasts is anchored to its body until it ends, a short one keeps its spot', () => {
    const d = new FxDirector();
    const live = (): Array<{ fx: { meta: { name: string }; options: { x?: number; y?: number } } }> => (d as unknown as { live: never[] }).live;
    const xs = (): Record<string, number> => Object.fromEntries(live().map((l) => [l.fx.meta.name, l.fx.options.x ?? 0]));
    const bleedFx = fxOf('afflict', 'physical', { bleed: true });
    const frame = (x: number, flashes = true, bodies = true): FightFrame => ({
      ...empty(),
      flashes: flashes ? [flash('landing', bleedFx, 0.1, { x, body: 'f0' }), flash('star', fxOf('strike', 'physical'), 0.1, { id: 11, x, body: 'f0' })] : [],
      ...(bodies ? { bodies: new Map([['f0', [x, 144] as [number, number]]]) } : {}),
    });
    d.step(frame(200), [], 10, 1);
    const before = xs();
    expect(before['Bleed']).toBe(200);
    d.step(frame(230), [], 10, 1);
    const after = xs();
    expect(after['Bleed']).toBe(230);
    expect(after['Interrupt']).toBe(before['Interrupt']);
    // The flash gone from the frame, the effect still follows the body.
    d.step(frame(260, false), [], 10, 1);
    expect(xs()['Bleed']).toBe(260);
    // The body gone: the effect ends with it.
    d.step(frame(260, false, false), [], 10, 1);
    expect(xs()['Bleed']).toBe(260);
    d.step({ ...empty(), bodies: new Map() }, [], 10, 1);
    expect(xs()['Bleed']).toBeUndefined();
  });

  it('a bleed opened by a strike follows the body that walked off before it opened', () => {
    const d = new FxDirector();
    const live = (): Array<{ fx: { meta: { name: string }; options: { x?: number } } }> => (d as unknown as { live: never[] }).live;
    const fx = fxOf('slash', 'physical', { heavy: true, bleed: true });
    const frame = (x: number): FightFrame => ({ ...empty(), flashes: [flash('impact', fx, 0.1, { id: 10, x, body: 'f0' })], bodies: new Map([['f0', [x, 144]]]) });
    d.step(frame(200), [], 10, 1);
    const bleeds = (): number[] => live().filter((l) => l.fx.meta.name === 'Bleed').map((l) => l.fx.options.x ?? 0);
    d.step(frame(230), [], 400, 1);
    d.step(frame(260), [], 10, 1);
    // The one the strike opens later (after BLEED_AFTER_MS) stands on the body, not where it was when the strike landed.
    expect(bleeds().length).toBeGreaterThan(0);
    expect(bleeds().every((x) => x === 260)).toBe(true);
    d.step(frame(290), [], 10, 1);
    expect(bleeds().every((x) => x === 290)).toBe(true);
  });

  it('an effect on the target follows the target when it moves', () => {
    const d = new FxDirector();
    const live = (): Array<{ fx: { meta: { name: string }; options: { x?: number } } }> => (d as unknown as { live: never[] }).live;
    const fl = (x: number): Flash => flash('release', fxOf('afflict', 'shadow'), 0.1, { x: 100, tx: x, tfeet: 144, body: 'u1', tbody: 'f0' });
    const frame = (x: number): FightFrame => ({ ...empty(), flashes: [fl(x)], bodies: new Map([['u1', [100, 144]], ['f0', [x, 144]]]) });
    d.step(frame(216), [], 10, 1);
    const start = live().map((l) => l.fx.options.x ?? 0);
    d.step(frame(246), [], 10, 1);
    const moved = live().map((l) => l.fx.options.x ?? 0);
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.some((x, i) => x - start[i] === 30)).toBe(true);
  });

  it('target-side effects (Cold Snap’s ice, Earth Shock’s jolt, a mark) follow the target, not the caster', () => {
    for (const [label, fx] of [['coldSnap', fxOf('buff', 'frost', { utility: 'coldSnap' })], ['earthShock', fxOf('buff', 'nature', { look: 'earthshock' })], ['mark', fxOf('afflict', 'shadow')]] as const) {
      const d = new FxDirector();
      const live = (): Array<{ fx: { options: { x?: number; y?: number } } }> => (d as unknown as { live: never[] }).live;
      const frame = (tx: number): FightFrame => ({ ...empty(), flashes: [flash('release', fx, 0.1, { x: 100, tx, tfeet: 144, body: 'u1', tbody: 'f0' })], bodies: new Map([['u1', [100, 144]], ['f0', [tx, 144]]]) });
      d.step(frame(216), [], 10, 1);
      const start = live().map((l) => l.fx.options.x ?? 0);
      d.step(frame(246), [], 10, 1);
      const moved = live().map((l) => l.fx.options.x ?? 0);
      // Each moves by exactly the target's 30 px, while the caster (x = 100) stood still.
      expect(moved.length, label).toBeGreaterThan(0);
      moved.forEach((x, i) => expect(x - start[i]!, label).toBe(30));
    }
  });

  it('the plain swing’s smear is dropped at 0.3 s, an ability’s runs its course', () => {
    const d = new FxDirector();
    d.step({ ...empty(), flashes: [flash('swing', fxOf('slash', 'physical', { flightMs: 0 }), 0.1)] }, [], 0, 1);
    expect(d.size).toBe(1);
    d.step(empty(), [], 320, 1);
    expect(d.size).toBe(0);
    d.step({ ...empty(), flashes: [flash('swing', fxOf('slash', 'physical', { flightMs: 0, heavy: true }), 0.1, { id: 11 })] }, [], 0, 1);
    d.step(empty(), [], 320, 1);
    expect(d.size).toBe(1);
  });

  it('a body’s real height reaches the effects sized to it', () => {
    const d = new FxDirector();
    const seen: Array<unknown> = [];
    const orig = d.spawn.bind(d);
    d.spawn = (mod, o, one, life) => (seen.push(o.h), orig(mod, o, one, life));
    d.step({ ...empty(), flashes: [flash('release', fxOf('afflict', 'shadow', { mark: 'curse' }), 0, { x: 120, y: 128, tx: 216, tfeet: 144, th: 64 })] }, [], 0, 1);
    expect(seen).toEqual([64]);
  });

  it('every real spell of the world has what its family needs to be drawn', () => {
    const caster = { look: { armor: 'cloth', head: 'none', trim: '#888', attack: 'cast', school: 'frost' } as ClassLook };
    let n = 0;
    for (const s of Object.values(CONTENT.spells)) {
      const fx = spellFx(s, { kind: 'cast' }, caster, (id) => CONTENT.spells[id]);
      n++;
      if (fx.family === 'afflict') expect(fx.bleed || fx.mark, s.name).toBeTruthy();
      if (fx.family === 'stream') expect(fx.stream, s.name).toBeTruthy();
      if (fx.family === 'afflict' && fx.mark === 'curse') expect(s.line || s.name, s.name).toMatch(/^Curse of /);
    }
    expect(n).toBeGreaterThan(1000);
    const fxOfLine = (cls: string, line: string): SpellFx => {
      const l = CONTENT.classSpells[cls].lines.find((x) => x.line === line)!;
      return spellFx(CONTENT.spells[l.ranks[0].id], { kind: 'cast' }, caster, (id) => CONTENT.spells[id]);
    };
    expect(fxOfLine('Démoniste', 'Curse of Agony').mark).toBe('curse');
    expect(fxOfLine('Démoniste', 'Corruption').mark).toBe('plague');
    expect(fxOfLine('Démoniste', 'Siphon Life').mark).toBe('plague');
    expect(fxOfLine('Prêtre', 'Shadow Word: Pain').mark).toBe('dot');
    expect(fxOfLine('Paladin', 'Hammer of Justice').mark).toBe('stun');
    expect(fxOfLine('Chasseur', 'Hunter\'s Mark').mark).toBe('sigil');
    expect(fxOfLine('Druide', 'Faerie Fire').mark).toBe('flicker');
    expect(fxOfLine('Mage', 'Arcane Missiles').stream).toBe('missiles');
    expect(fxOfLine('Chasseur', 'Mend Pet').stream).toBe('give');
    expect(fxOfLine('Mage', 'Blizzard')).toMatchObject({ family: 'rain', school: 'frost' });
    expect(fxOfLine('Chasseur', 'Volley').heavy).toBe(true);
    expect(fxOfLine('Paladin', 'Consecration').ground).toBe('glow');
    expect(fxOfLine('Mage', 'Flamestrike').ground).toBeUndefined();
    expect(fxOfLine('Guerrier', 'Whirlwind').whirl).toBe(true);
    expect(fxOfLine('Guerrier', 'Demoralizing Shout').shout).toBe(true);
    expect(fxOfLine('Guerrier', 'Thunder Clap').shout).toBeUndefined();
    expect(fxOfLine('Guerrier', 'Taunt').taunt).toBe(true);
  });
});

/* ---------- the director on a scripted fight ---------- */

/** A canvas stand-in that holds a 384×216 buffer and the translation the shake sets. */
function fakeCanvas(shake: [number, number] = [0, 0]) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) data.set([20, 30, 20, 255], i * 4);
  const drawn: string[] = [];
  const g = {
    getTransform: () => ({ e: shake[0], f: shake[1] }),
    getImageData: () => ({ data: new Uint8ClampedArray(data), width: W, height: H }),
    putImageData: (img: { data: Uint8ClampedArray }) => data.set(img.data),
    drawImage: () => drawn.push('icon'),
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
  /** Pixels that are not the background. */
  const changed = (): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let i = 0; i < W * H; i++) if (data[i * 4] !== 20 || data[i * 4 + 1] !== 30 || data[i * 4 + 2] !== 20) out.push([i % W, Math.floor(i / W)]);
    return out;
  };
  return { g, data, drawn, changed };
}

describe('the director on a scripted fight', () => {
  const look = (attack: ClassLook['attack'], school: ClassLook['school']): ClassLook => ({ armor: 'cloth', head: 'none', trim: '#888888', attack, school });
  const mate = (name: string, over: Partial<Mate> = {}): Mate => ({ name, cls: name, race: 'humain', gender: 'm', role: 'dps', traits: [], known: [], hp: 100, mana: 100, ...over }) as Mate;
  const spec = (id: string, l: ClassLook): ActorSpec => ({ id, race: 'humain', gender: 'm', col: '#888888', look: l });

  /** The hero (a mage) against one monster, the choreography fed the records the engine would write. */
  function scene() {
    const hero = mate('Toi', { me: true });
    const party: Fighter[] = [{ mate: hero, spec: spec('Mage', look('cast', 'frost')), home: 168, feet: 140, spells: [] }];
    const choreo = new Choreo();
    const id = {};
    const records: CombatRecord[] = [];
    let cursor = 0;
    const frame = (t: number): FightFrame => {
      const fresh = records.slice(cursor);
      cursor = records.length;
      const fi: FightIn = {
        id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor,
        units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      };
      return choreo.step(fi);
    };
    return { hero, party, records, frame };
  }
  const FIREBALL = 133;
  const CORRUPTION = 172;

  it('flies the bolt from the hand, cuts its tail there, and bursts where it lands', () => {
    const s = scene();
    s.records.push({ t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' } as CombatRecord);
    s.records.push({ t: 100 + CONTENT.spells[FIREBALL].castMs, kind: 'hit', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire', amount: 40 } as CombatRecord);
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n, x, y) => names.push(`${n}@${Math.round(x)},${Math.round(y)}`);
    let flew = 0;
    let sawCharge = false;
    let maxLive = 0;
    const canvas = fakeCanvas();
    // (The client's molten burst lasts 1.6 s, so the fight is played a little longer than the short bursts needed.)
    for (let t = 0; t < 4400; t += 16) {
      const f = s.frame(t);
      flew += f.bolts.length ? 1 : 0;
      d.step(f, s.party, 16, 1);
      sawCharge ||= names.some((n) => n.startsWith('Fire cast (hand)'));
      maxLive = Math.max(maxLive, d.size);
      d.draw(canvas.g, 'back');
      d.draw(canvas.g, 'front');
    }
    expect(flew).toBeGreaterThan(5);
    expect(sawCharge).toBe(true);
    // The precast, the bolt on the hand's side of the monster, and exactly one burst, on the monster's chest.
    expect(names.filter((n) => n.startsWith('Fireball (client)'))).toHaveLength(1);
    const impacts = names.filter((n) => n.startsWith('Fireball hit'));
    expect(impacts).toHaveLength(1);
    expect(impacts[0]).toMatch(/@212,135$/);
    const flight = names.find((n) => n.startsWith('Fireball (client)'))!;
    expect(Number(flight.split('@')[1].split(',')[0])).toBeLessThan(200);
    // It is all over a few seconds after: nothing stays alive, and the canvas was painted along the way.
    expect(d.size).toBe(0);
    expect(maxLive).toBeGreaterThan(1);
    expect(maxLive).toBeLessThanOrEqual(48);
  });

  it('plays a shaman’s totems from the client’s own spells: Fire Nova’s rings, Magma’s burst, the auras on the party, Earthbind’s slow, and nothing for what the client leaves bare', () => {
    // A shaman and the party's tank in front of one monster, a fire totem planted at their feet (what the engine's records say it does).
    const hero = mate('Toi', { me: true });
    const party: Fighter[] = [{ mate: hero, spec: spec('Chaman', look('cast', 'storm')), home: 168, feet: 140, spells: [] }];
    const run = (recs: Array<Partial<CombatRecord>>): string[] => {
      const choreo = new Choreo();
      const id = {};
      const d = new FxDirector();
      const names: string[] = [];
      d.onSpawn = (n, x, y) => names.push(`${n}@${Math.round(x)},${Math.round(y)}`);
      const records = recs.map((r) => ({ kind: 'hit', by: 'totem:hero:fire', to: 'foe0', school: 'fire', ...r }) as CombatRecord);
      let sent = false;
      for (let t = 0; t < 3000; t += 16) {
        const fi: FightIn = {
          id, t, after: 0, party, foes: [[216, 144]], records: sent ? [] : records, seq: records.length,
          units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
          hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
          totems: new Map([['totem:hero:fire', [190, 146] as const]]),
        };
        sent = true;
        d.step(choreo.step(fi), party, 16, 1);
      }
      return names;
    };
    const FIRE_NOVA = 11307;
    const MAGMA = 10581;
    // Fire Nova: the ring from the totem's foot (one for every blow of the pulse), the embers on each body it burns.
    const nova = run([{ t: 100, spell: FIRE_NOVA, amount: 30 }, { t: 100, spell: FIRE_NOVA, amount: 30, to: 'hero' }]);
    expect(nova.filter((n) => n.startsWith('Fire Nova (client)'))).toHaveLength(1);
    expect(nova.find((n) => n.startsWith('Fire Nova (client)'))).toMatch(/@190,146$/);
    expect(nova.filter((n) => n.startsWith('Fire Nova on a body'))).toHaveLength(2);
    // Magma: the burst on each foe it reaches, no ring.
    const magma = run([{ t: 100, spell: MAGMA, amount: 30 }]);
    expect(magma.filter((n) => n.startsWith('Immolate'))).toHaveLength(1);
    expect(magma.some((n) => n.startsWith('Fire Nova'))).toBe(false);
    // Healing Stream (gold, and its stars held while the heal over time lasts), Mana Spring and Mana Tide (blue) on the party's bodies.
    const stream = run([{ t: 100, kind: 'gain', by: 'totem:hero:water', to: 'hero', spell: 10461, school: 'nature' }]);
    expect(stream.filter((n) => n.startsWith('Totem aura'))).toHaveLength(1);
    expect(stream.some((n) => n.startsWith('Heal over time'))).toBe(true);
    for (const spell of [10494, 16191, 10405]) expect(run([{ t: 100, kind: 'gain', by: 'totem:hero:water', to: 'hero', spell, school: 'nature' }]).filter((n) => n.startsWith('Totem aura')), String(spell)).toHaveLength(1);
    // Earthbind: the warrior's slowed ground held under the monster (the one mechanism of Thunder Clap's slow), no landing of its own.
    const bind = run([{ t: 100, kind: 'gain', by: 'totem:hero:earth', to: 'foe0', spell: 3600, school: 'nature' }]);
    expect(bind.filter((n) => n.startsWith('Slow, on the feet'))).toHaveLength(1);
    expect(bind.some((n) => n.startsWith('Earthbind slow'))).toBe(false);
    // The client plays nothing for the magnet, the dispels, the weapon enchants and a threat pulse: nothing starts.
    for (const spell of [8178, 8168, 8171, 8146, 5729, 8514, 8230]) expect(run([{ t: 100, kind: 'gain', by: 'totem:hero:air', to: 'hero', spell, school: 'nature' }]), String(spell)).toEqual([]);
    // A totem being planted is a cast pose and an icon: no light gathers at the shaman's hand.
    const drop = run([{ t: 100, kind: 'cast', by: 'hero', to: 'hero', spell: 10587, school: 'fire' }]);
    expect(drop.filter((n) => /hand/i.test(n))).toEqual([]);
  });

  it('cuts the bolt behind its hand: no pixel of it lies behind where it left, a burst-free frame', () => {
    const d = new FxDirector();
    const orb: SpellFx = { family: 'bolt', school: 'fire', shape: 'orb', flightMs: 250 };
    const frames: FightFrame[] = [0.05, 0.3, 0.6, 0.9].map((p) => ({ acts: new Map(), foes: [], links: [], flashes: [], areas: [], impacts: [], presses: [], rezzing: [], bolts: [{ x0: 120, y0: 128, x1: 212, y1: 131, p, fx: orb, id: 1 }] }));
    const canvas = fakeCanvas();
    for (const f of frames) {
      for (let i = 0; i < 6; i++) d.step(f, [], 16, 1);
      d.draw(canvas.g, 'front');
    }
    const px = canvas.changed();
    expect(px.length).toBeGreaterThan(30);
    // Behind the hand (x < 120 - 1) the library's tail would show flame; the cut leaves at most a short falloff of light.
    const behind = px.filter(([x]) => x < 105);
    expect(behind.length).toBe(0);
  });

  it('follows the juice’s shake: the same effect is painted offset by the context’s translation', () => {
    const plain = new FxDirector();
    const shaken = new FxDirector();
    const f: FightFrame = { acts: new Map(), foes: [], links: [], areas: [], impacts: [], presses: [], rezzing: [], bolts: [], flashes: [{ kind: 'impact', x: 216, y: 131, p: 0.1, id: 2, fx: { family: 'strike', school: 'fire', flightMs: 250 } }] };
    const a = fakeCanvas();
    const b = fakeCanvas([3, -2]);
    for (let i = 0; i < 10; i++) {
      plain.step(i === 0 ? f : { ...f, flashes: [] }, [], 16, 1);
      shaken.step(i === 0 ? f : { ...f, flashes: [] }, [], 16, 1);
    }
    plain.draw(a.g, 'front');
    shaken.draw(b.g, 'front');
    const pa = a.changed();
    const pb = b.changed();
    expect(pa.length).toBeGreaterThan(10);
    expect(pb.length).toBe(pa.length);
    const set = new Set(pb.map(([x, y]) => `${x},${y}`));
    // The context's translation (3, -2) moves the scene: the canvas shows the effect there.
    expect(pa.every(([x, y]) => set.has(`${x + 3},${y - 2}`))).toBe(true);
  });

  it('starts the debuff and the strike on the real target (the release flash carries it), once each', () => {
    const s = scene();
    s.records.push({ t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: CORRUPTION, school: 'shadow' } as CombatRecord);
    s.records.push({ t: 100 + CONTENT.spells[CORRUPTION].castMs, kind: 'gain', by: 'hero', to: 'foe0', spell: CORRUPTION, school: 'shadow' } as CombatRecord);
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n, x, y) => names.push(`${n}@${Math.round(x)},${Math.round(y)}`);
    const releases: Flash[] = [];
    for (let t = 0; t < 2400; t += 16) {
      const f = s.frame(t);
      releases.push(...f.flashes.filter((x) => x.kind === 'release'));
      d.step(f, s.party, 16, 1);
    }
    expect(releases.length).toBeGreaterThan(0);
    for (const r of releases) expect(r).toMatchObject({ tx: 216, tfeet: 144 });
    // One damage over time (Corruption's), on the monster's feet, though the release lasts many frames and the landing follows it;
    // then the aura's loop held on the same body (issue #113).
    expect(names.filter((n) => n.startsWith('Corruption'))).toEqual(['Corruption (shadow burst and plague)@216,144', 'Corruption (plague cloud, lasting)@216,144']);
  });

  it('puts the caster’s precast at the hand and lets it go with the pose', () => {
    const s = scene();
    s.records.push({ t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' } as CombatRecord);
    s.records.push({ t: 100 + CONTENT.spells[FIREBALL].castMs, kind: 'hit', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire', amount: 40 } as CombatRecord);
    const d = new FxDirector({ hands: DEFAULTS });
    const at: Array<[number, number]> = [];
    d.onSpawn = (n, x, y) => n === 'Fire cast (hand)' && at.push([x, y]);
    let during = 0;
    for (let t = 0; t < 1200; t += 16) {
      d.step(s.frame(t), s.party, 16, 1);
      if (t === 800) during = d.size;
    }
    expect(at).toHaveLength(1);
    expect(at[0]).toEqual([168 + 11, 140 - 12]);
    expect(during).toBeGreaterThan(0);
  });
});

describe('the precast follows the school of the cast', () => {
  /** Where one frame's precast starts, for a caster standing at x 168 on feet 140. */
  const precastAt = (pose: 'cast' | 'heal', gear: Pick<ActorSpec, 'weapon' | 'offhand'>, d = new FxDirector({ hands: DEFAULTS }), over: Partial<Mate> = {}): Array<[number, number]> => {
    const hero = mate0('Toi', { me: true, ...over });
    const p: Fighter = { mate: hero, spec: { id: 'Mage', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'arcane' }, ...gear }, home: 168, feet: 140, spells: [] };
    const act = { pose, frame: 0, x: 168, tint: 'none' as const, school: 'holy' as const, fx: { family: 'bolt' as const, school: 'holy' as const, flightMs: 250 } };
    const at: Array<[number, number]> = [];
    d.onSpawn = (_n, x, y) => at.push([x, y]);
    d.step({ ...empty(), acts: new Map([[hero, act]]) }, [p], 16, 1);
    return at;
  };

  it('puts a character’s precast at the default table’s points, a staff’s and a shield’s their own', () => {
    expect(precastAt('cast', {})).toEqual([[168 + 11, 140 - 12]]);
    expect(precastAt('cast', { weapon: 'staff' })).toEqual([[168 + 9, 140 - 26]]);
    expect(precastAt('heal', {})).toEqual([[168 - 5, 140 - 21]]);
    expect(precastAt('heal', { offhand: 'shield' })).toEqual([[168 + 6, 140 - 30]]);
  });

  it('follows the table’s entry for the race and gender; a creature keeps its own rule', () => {
    const hands: HandTable = { ...DEFAULTS, 'humain.m': { cast: [3, -40], staff: [7, -44], heal: [-8, -33], shield: [4, -36] } };
    const d = () => new FxDirector({ hands });
    expect(precastAt('cast', {}, d())).toEqual([[171, 100]]);
    expect(precastAt('cast', { weapon: 'staff' }, d())).toEqual([[175, 96]]);
    expect(precastAt('heal', {}, d())).toEqual([[160, 107]]);
    expect(precastAt('heal', { offhand: 'shield' }, d())).toEqual([[172, 104]]);
    expect(precastAt('cast', {}, d(), { creature: 'npc:416' })).toEqual([[179, 128]]);
    expect(precastAt('heal', {}, d(), { creature: 'npc:416' })).toEqual([[163, 119]]);
  });

  it('starts afresh when back-to-back casts change school, and stops with the pose', () => {
    const hero = mate0('Toi', { me: true });
    const p: Fighter = { mate: hero, spec: { id: 'Mage', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'fire' } }, home: 168, feet: 140, spells: [] };
    const frame = (pose: 'cast' | 'heal' | 'ready', school: School): FightFrame => ({
      acts: new Map([[hero, pose === 'ready' ? { pose, frame: 0, x: 168, tint: 'none' as const } : { pose, frame: 0, x: 168, tint: 'none' as const, school, fx: { family: 'bolt' as const, school, flightMs: 250 } }]]),
      foes: [], bolts: [], links: [], flashes: [], areas: [], impacts: [], presses: [], rezzing: [],
    });
    const d = new FxDirector({ hands: DEFAULTS });
    const at: Array<[number, number]> = [];
    const hands: string[] = [];
    d.onSpawn = (n, x, y) => ['Cast (hand)', 'Fire cast (hand)', 'Ice hand'].includes(n) && (hands.push(n), at.push([x, y]));
    for (const [pose, school] of [['cast', 'fire'], ['cast', 'fire'], ['cast', 'frost'], ['heal', 'holy'], ['ready', 'holy']] as const) d.step(frame(pose, school), [p], 16, 1);
    // fire, frost, then the heal pose's own place (the offhand side), and nothing for the ready stance.
    expect(at).toEqual([[179, 128], [179, 128], [163, 119]]);
    // the fire school's hand and the frost school's are the client's own, the holy one cast-hand's sparkle
    expect(hands).toEqual(['Fire cast (hand)', 'Ice hand', 'Cast (hand)']);
    for (let i = 0; i < 30; i++) d.step(frame('ready', 'holy'), [p], 16, 1);
    expect(d.size).toBe(0);
  });

  it('lets go of a charge whose caster is no longer in the party the scene passes (a battleground’s lone hero)', () => {
    const a = mate0('Toi', { me: true });
    const b = mate0('Autre');
    const fighter = (m: typeof a): Fighter => ({ mate: m, spec: { id: 'Mage', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'fire' } }, home: 168, feet: 140, spells: [] });
    const act = { pose: 'cast' as const, frame: 0, x: 168, tint: 'none' as const, school: 'fire' as const, fx: { family: 'bolt' as const, school: 'fire' as const, flightMs: 250 } };
    const f: FightFrame = { ...empty(), acts: new Map([[b, act]]) };
    const d = new FxDirector();
    d.step(f, [fighter(a), fighter(b)], 16, 1);
    expect(d.size).toBe(1);
    // The fight is over: the scene draws with the hero alone, the other caster is gone from the party.
    for (let i = 0; i < 400; i++) d.step(null, [fighter(a)], 100, 1);
    expect(d.size).toBe(0);
  });

  it('a shadow cast holds the client’s shadow precast at the hand, a back-to-back fire one the flames', () => {
    const hero = mate0('Toi', { me: true });
    const p: Fighter = { mate: hero, spec: { id: 'Démoniste', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'shadow' } }, home: 168, feet: 140, spells: [] };
    const frame = (school: School): FightFrame => ({
      acts: new Map([[hero, { pose: 'cast' as const, frame: 0, x: 168, tint: 'none' as const, school, fx: { family: 'bolt' as const, school, flightMs: 250 } }]]),
      foes: [], bolts: [], links: [], flashes: [], areas: [], impacts: [], presses: [], rezzing: [],
    });
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    for (const school of ['shadow', 'shadow', 'fire'] as const) d.step(frame(school), [p], 16, 1);
    expect(names).toEqual(['Shadow cast (hand)', 'Fire cast (hand)']);
  });
  it('a nature cast gathers the client’s green ribbons and ends in its release at the hand, once; the others have no release', () => {
    const hero = mate0('Toi', { me: true });
    const p: Fighter = { mate: hero, spec: { id: 'Chaman', race: 'orc', gender: 'm', col: '#888888', look: { armor: 'mail', head: 'none', trim: '#888888', attack: 'cast', school: 'nature' } }, home: 168, feet: 140, spells: [] };
    const frame = (pose: 'cast' | 'ready', school: School): FightFrame => ({
      acts: new Map([[hero, pose === 'ready' ? { pose, frame: 0, x: 168, tint: 'none' as const } : { pose, frame: 0, x: 168, tint: 'none' as const, school, fx: { family: 'strike' as const, school, flightMs: 250 } }]]),
      foes: [], bolts: [], links: [], flashes: [], areas: [], impacts: [], presses: [], rezzing: [],
    });
    const run = (school: School): Array<[string, number, number]> => {
      const d = new FxDirector({ hands: DEFAULTS });
      const out: Array<[string, number, number]> = [];
      d.onSpawn = (n, x, y) => out.push([n, x, y]);
      for (let i = 0; i < 5; i++) d.step(frame('cast', school), [p], 16, 1);
      for (let i = 0; i < 100; i++) d.step(frame('ready', school), [p], 16, 1);
      expect(d.size).toBe(0);
      return out;
    };
    // the hand of a cast pose is at (+11, -12) of the caster's place (the staff-less default), the release leaves from where the hand was
    expect(run('nature')).toEqual([['Nature cast (hand)', 179, 128], ['Nature release (hand)', 179, 128]]);
    expect(run('fire').map(([n]) => n)).toEqual(['Fire cast (hand)']);
    expect(run('holy').map(([n]) => n)).toEqual(['Cast (hand)']);
  });

  it('gathers nothing at the hand of a channel (Arcane Missiles, a drain, a rain): Classic gives a channel no cast time', () => {
    const hero = mate0('Toi', { me: true });
    const p: Fighter = { mate: hero, spec: { id: 'Mage', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'arcane' } }, home: 168, feet: 140, spells: [] };
    const frame = (fx: SpellFx): FightFrame => ({
      acts: new Map([[hero, { pose: 'cast' as const, frame: 0, x: 168, tint: 'none' as const, school: fx.school, fx }]]),
      foes: [], bolts: [], links: [], flashes: [], areas: [], impacts: [], presses: [], rezzing: [],
    });
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    for (const fx of [fxOf('stream', 'arcane', { stream: 'missiles', channel: true }), fxOf('drain', 'shadow', { channel: true }), fxOf('rain', 'frost', { aoe: true, channel: true })]) {
      for (let i = 0; i < 5; i++) d.step(frame(fx), [p], 16, 1);
    }
    expect(names).not.toContain('Cast (hand)');
    // The same pose for a cast (no flag) still gathers it.
    d.step(frame(fxOf('bolt', 'arcane')), [p], 16, 1);
    expect(names).toContain('Cast (hand)');
  });
});

/* ---------- the clock, the cap, the level-up and the hearthstone ---------- */

describe('the director’s clock, its cap, the level-up and the hearthstone', () => {
  it('runs at the game’s speed up to ×2, and not at all when the game is frozen', () => {
    expect([0, 1, 2, 4, 8].map(fxRate)).toEqual([0, 1, 2, 2, 2]);
    // A level-up fed 100 ms a frame at ×1, ×4 and 0: how long it lives (ms of real time).
    const lifeAt = (speed: number): number => {
      const d = new FxDirector();
      d.levelUp(DING_MS, 160, 140);
      let steps = 0;
      while (d.size && steps < 100000) {
        d.feed(100, speed);
        d.levelUp(DING_MS - steps, 160, 140);
        d.step(null, []);
        steps++;
        if (speed === 0 && steps > 50) return Infinity;
      }
      return steps * 100;
    };
    expect(lifeAt(0)).toBe(Infinity);
    expect(lifeAt(1)).toBeGreaterThanOrEqual(2600);
    expect(lifeAt(1)).toBeLessThan(2800);
    expect(lifeAt(4)).toBeGreaterThanOrEqual(1300);
    expect(lifeAt(4)).toBeLessThan(1500);
  });

  it('keeps at most 48 effects alive, dropping the oldest one-shots', () => {
    const d = new FxDirector();
    const flash = (id: number): Flash => ({ kind: 'impact', x: 100 + id, y: 130, p: 0.1, id, fx: { family: 'strike', school: 'fire', flightMs: 250 } });
    const f: FightFrame = { acts: new Map(), foes: [], bolts: [], links: [], areas: [], impacts: [], presses: [], rezzing: [], flashes: Array.from({ length: 80 }, (_, i) => flash(i)) };
    d.step(f, [], 0, 1);
    expect(d.size).toBe(48);
  });

  it('starts the level-up when the remaining time rises, and the white flash comes an instant after', () => {
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    d.levelUp(0, 160, 140);
    d.levelUp(DING_MS, 160, 140);
    d.levelUp(DING_MS - 50, 160, 140);
    d.levelUp(DING_MS - 100, 160, 140);
    expect(names).toEqual(['Level up']);
    d.levelUp(0, 160, 140);
    d.levelUp(DING_MS, 160, 140);
    expect(names).toEqual(['Level up', 'Level up']);
    expect([dingWhite(DING_MS - 30), dingWhite(DING_MS - 100), dingWhite(DING_MS - 250), dingWhite(0)]).toEqual([false, true, false, false]);
  });

  it('loops the hearthstone while it is asked for, jumps at hearth-out and hides the body a moment into it', () => {
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    for (let i = 0; i < 10; i++) {
      d.hearthCast('Toi', 168, 140);
      d.step(null, [], 100, 1);
    }
    expect(names).toEqual(['Hearthstone (cast)']);
    expect(d.size).toBe(1);
    // The loop is not asked for any more: it fades and goes.
    for (let i = 0; i < 5; i++) d.step(null, [], 100, 1);
    expect(d.size).toBe(0);
    const hidden: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      hidden.push(d.hearthOut('Toi', 168, 140));
      d.step(null, [], 50, 1);
    }
    expect(names).toEqual(['Hearthstone (cast)', 'Hearthstone (away)']);
    // 0, 50, 100, 150 ms into it: gone from 120.
    expect(hidden).toEqual([false, false, false, true]);
  });

  it('a scene not drawn for a while starts afresh; a frame that is gone altogether lands nothing', () => {
    const d = new FxDirector();
    d.begin(0);
    d.hearthCast('a', 10, 10);
    expect(d.size).toBe(1);
    d.begin(100);
    expect(d.size).toBe(1);
    d.begin(1000);
    expect(d.size).toBe(0);
    // A bolt in flight whose fight is cut short does not burst.
    const orb: SpellFx = { family: 'bolt', school: 'fire', shape: 'orb', flightMs: 250 };
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    d.step({ acts: new Map(), foes: [], links: [], flashes: [], areas: [], impacts: [], presses: [], rezzing: [], bolts: [{ x0: 100, y0: 120, x1: 200, y1: 130, p: 0.4, fx: orb, id: 1 }] }, [], 16, 1);
    d.step(null, [], 16, 1);
    expect(names).toEqual(['Fireball (client)']);
  });
});

/* ---------- the release carries its target ---------- */

describe('the choreography gives a release the body it is bound for', () => {
  it('a debuff’s and a strike’s release carry the monster’s middle and feet', () => {
    const hero = mate0('Toi', { me: true });
    const party: Fighter[] = [{ mate: hero, spec: { id: 'Mage', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'frost' } }, home: 168, feet: 140, spells: [] }];
    const choreo = new Choreo();
    const id = {};
    const records: CombatRecord[] = [
      { t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: 172, school: 'shadow' } as CombatRecord,
      { t: 100 + CONTENT.spells[172].castMs, kind: 'gain', by: 'hero', to: 'foe0', spell: 172, school: 'shadow' } as CombatRecord,
      { t: 3000, kind: 'hit', by: 'hero', to: 'foe0', spell: 5676, school: 'fire', amount: 30 } as CombatRecord,
    ];
    let cursor = 0;
    const out: Flash[] = [];
    for (let t = 0; t < 4000; t += 16) {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      const f = choreo.step({
        id, t, after: 0, party, foes: [[230, 150]], records: fresh, seq: cursor, units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
      out.push(...f.flashes.filter((x) => x.kind === 'release'));
    }
    const ids = new Set(out.map((x) => x.id));
    expect(ids.size).toBe(2);
    for (const r of out) expect(r).toMatchObject({ tx: 230, tfeet: 150 });
    expect(out.map((r) => r.fx.family)).toContain('afflict');
    expect(out.map((r) => r.fx.family)).toContain('strike');
  });
});

function mate0(name: string, over: Partial<Mate> = {}): Mate {
  return { name, cls: name, race: 'humain', gender: 'm', role: 'dps', traits: [], known: [], hp: 100, mana: 100, ...over } as Mate;
}

describe('the lasting marks (issues #87, #113)', () => {
  const aura = (fx: SpellFx, id = 7, x = 216): Aura => ({ x, feet: 144, fx, id });
  const frameWith = (a: Aura[]): FightFrame => ({ ...empty(), auras: a });
  /** Runs `ms` of 16 ms frames with the same auras, and returns the effects started. */
  const lasting = (a: Aura[], ms: number, d = new FxDirector()): string[] => run(Array.from({ length: Math.round(ms / 16) }, () => frameWith(a)), d);
  const held = (d: FxDirector) => (d as unknown as { held: Map<string, { fx: { options: { x?: number }; meta: { name: string; loop?: boolean } } }> }).held;

  it('a damage over time holds one loop for as long as the aura is in the frame, and lets it go with it', () => {
    const dotFx = fxOf('afflict', 'shadow', { mark: 'dot' });
    const d = new FxDirector();
    expect(lasting([aura(dotFx)], 3000, d)).toEqual(['Damage over time, lasting']);
    expect(d.size).toBe(1);
    expect(held(d).get('aura|7')!.fx.meta.loop).toBe(true);
    // The aura fades: the loop fades out (0.3 s) and nothing starts again.
    expect(run(Array.from({ length: 60 }, () => empty()), d)).toEqual([]);
    expect(d.size).toBe(0);
  });

  it('every kind of mark holds its own loop: a heal over time, a bleed, a stun, a curse, Hunter’s Mark, a flicker, cracks', () => {
    const one = (fx: SpellFx): string[] => lasting([aura(fx)], 2500);
    expect(one(fxOf('ward', 'holy'))).toEqual(['Heal over time, lasting']);
    expect(one(fxOf('ward', 'nature'))).toEqual(['Rejuvenation (held)']);
    expect(one(fxOf('afflict', 'physical', { bleed: true }))).toEqual(['Bleed, lasting']);
    expect(one(fxOf('afflict', 'holy', { mark: 'stun' }))).toEqual(['Stun swirl']);
    expect(one(fxOf('afflict', 'holy', { mark: 'control' }))).toEqual(['Stun, lasting']);
    expect(one(fxOf('afflict', 'shadow', { mark: 'curse' }))).toEqual(['Curse, lasting']);
    expect(one(fxOf('afflict', 'physical', { mark: 'sigil' }))).toEqual(['Hunter\'s Mark (arrow, lasting)']);
    expect(one(fxOf('afflict', 'arcane', { mark: 'flicker' }))).toEqual(['Mark, lasting']);
    expect(one(fxOf('afflict', 'physical', { mark: 'crack' }))).toEqual(['Mark, lasting']);
    // A transform holds nothing over the head: the victim is the creature it names.
    expect(one(fxOf('afflict', 'arcane', { mark: 'morph' }))).toEqual([]);
    // A fire damage over time burns the body as the client's Immolate does; a burn on a blow too; the plague is Corruption's.
    expect(lastingLoop(fxOf('afflict', 'fire', { mark: 'dot' }))[0]).toBe(immolateLoop);
    expect(lastingLoop(fxOf('strike', 'fire', { burn: true }))[0]).toBe(immolateLoop);
    expect(lastingLoop(fxOf('afflict', 'shadow', { mark: 'plague' }))[0]).toBe(corruptionLoop);
    expect(lastingLoop(fxOf('afflict', 'shadow', { mark: 'dot' }))[1].kind).toBe('shadow');
    expect(lastingLoop(fxOf('afflict', 'nature', { mark: 'dot' }))[1].kind).toBe('poison');
    expect(lastingLoop(fxOf('ward', 'holy'))[1].kind).toBe('mote');
    // Lightning Shield (a buff by the rules) holds its orbs of lightning while the aura lasts.
    expect(one(fxOf('buff', 'storm', { look: 'lightningshield' }))).toEqual(['Lightning Shield (held)']);
  });

  it('follows its body, and two bodies hold two loops', () => {
    const dotFx = fxOf('afflict', 'shadow', { mark: 'dot' });
    const d = new FxDirector();
    lasting([aura(dotFx, 7, 200)], 200, d);
    lasting([aura(dotFx, 7, 240)], 32, d);
    expect(held(d).get('aura|7')!.fx.options.x).toBe(240);
    expect(lasting([aura(dotFx, 7, 240), aura(dotFx, 8, 300)], 200, d)).toEqual(['Damage over time, lasting']);
    expect(held(d).size).toBe(2);
  });

  it('Ice Block holds its boulder for as long as the aura lasts and bursts it into its facets when it ends', () => {
    const ib = fxOf('buff', 'frost', { iceBlock: true });
    const d = new FxDirector();
    expect(lasting([aura(ib, 9, 168)], 1500, d)).toEqual(['Ice Block']);
    expect(held(d).get('aura|9')!.fx.meta.loop).toBe(true);
    // The aura fades: the boulder is let go (it fades out) and bursts where it stood.
    expect(run([empty()], d)).toEqual(['Ice Block, shattering']);
    // A fight cut short (no frame at all) lets it go without a burst.
    const d2 = new FxDirector();
    lasting([aura(ib, 9, 168)], 500, d2);
    const names: string[] = [];
    d2.onSpawn = (n) => names.push(n);
    d2.step(null, [], 16, 1);
    expect(names).toEqual([]);
  });

  it('a web or net root and a school’s shackle are the two new loops, the shackle in the school’s colours (#246)', () => {
    expect(rootLoop('web', 'physical')).toEqual([webRoot, { seed: 17 }]);
    expect(rootLoop('school', 'shadow')[0]).toBe(schoolRoot);
    expect(rootLoop('school', 'shadow')[1].palette).toEqual(ramp8('shadow'));
    expect(rootLoop('school', 'fire')[1].palette).toEqual(ramp8('fire'));
  });

  it('Ice Barrier’s dome and Mana Shield’s bubble are held while the absorb lasts, the other absorbs keep their landing alone', () => {
    const ice = fxOf('ward', 'frost', { absorb: true, shell: 'ice' });
    const mana = fxOf('ward', 'arcane', { absorb: true, shell: 'mana' });
    expect(lastingLoop(ice)[0]).toBe(iceBarrier);
    expect(lastingLoop(mana)[0]).toBe(manaShield);
    expect(lasting([aura(ice, 4, 168)], 1500)).toEqual(['Ice Barrier (held)']);
    expect(lasting([aura(mana, 5, 168)], 1500)).toEqual(['Mana Shield (held)']);
    // The aura fades (the absorb is spent or runs out): the loop fades out.
    const d = new FxDirector();
    lasting([aura(ice, 4, 168)], 500, d);
    expect(held(d).get('aura|4')!.fx.meta.loop).toBe(true);
    run(Array.from({ length: 60 }, () => empty()), d);
    expect(d.size).toBe(0);
    // A school's Ward swirls once on the cast, in the client's colours for fire and frost, the school's ramp for another.
    expect(run([{ ...empty(), flashes: [flash('landing', fxOf('ward', 'fire', { absorb: true, shell: 'ward' }), 0.1)] }])).toEqual(['School ward (landing)']);
    expect(wardPalette('fire')).toEqual(ward.WARD_FIRE);
    expect(wardPalette('frost')).toEqual(ward.WARD_FROST);
    expect(wardPalette('shadow')).toEqual(ramp8('shadow'));
  });

  it('a body rooted by frost stands in a crown of ice, whatever family the root came from (a nova, a debuff)', () => {
    for (const fx of [fxOf('nova', 'frost', { aoe: true, frozen: true }), fxOf('afflict', 'frost', { mark: 'flicker', frozen: true })]) {
      expect(lastingLoop(fx)[0]).toBe(frozen);
      expect(lasting([aura(fx)], 1500)).toEqual(['Frozen, lasting']);
    }
    // The boulder is the caster's own: it asks for its end, the ice at a rooted body's feet melts away with the fade.
    const d = new FxDirector();
    lasting([aura(fxOf('nova', 'frost', { aoe: true, frozen: true }))], 500, d);
    expect(run([empty()], d)).toEqual([]);
  });

  it('a root that is not frost\'s holds its own loop from the gain to the fade (#246)', () => {
    expect(lastingLoop(fxOf('afflict', 'nature', { mark: 'dot', root: 'roots' }))).toEqual([slowRootLoop, { seed: 16 }]);
    expect(lastingLoop(fxOf('slash', 'physical', { root: 'web' }))).toEqual([webRoot, { seed: 17 }]);
    const shadow = lastingLoop(fxOf('afflict', 'shadow', { mark: 'flicker', root: 'school' }));
    expect(shadow[0]).toBe(schoolRoot);
    expect(shadow[1].palette).toEqual(ramp8('shadow'));
    // Feral Charge's own look keeps its root.
    expect(lastingLoop(fxOf('slash', 'physical', { look: 'charge', root: 'web' }))).toEqual([slowRootLoop, { seed: 16 }]);
    expect(lasting([aura(fxOf('shot', 'physical', { root: 'web' }))], 1500).length).toBe(1);
  });

  it('the landing’s own one-shot plays once, the loop beside it', () => {
    const dotFx = fxOf('afflict', 'shadow', { mark: 'dot' });
    const names = run([{ ...empty(), flashes: [flash('release', dotFx, 0.5, { tx: 216, tfeet: 144 })], auras: [aura(dotFx)] }]);
    expect(names.filter((n) => n === 'Damage over time')).toHaveLength(1);
    expect(names.filter((n) => n === 'Damage over time, lasting')).toHaveLength(1);
  });
});

/* ---------- the warlock's drawings, from the client's own models ---------- */

describe('the warlock’s spells play the client’s own drawings, by the data first and by line for the rest', () => {
  const lock = { look: { armor: 'cloth', head: 'none', trim: '#888', attack: 'cast', school: 'shadow' } as ClassLook };
  const lookup = (id: number) => CONTENT.spells[id];
  const lineFx = (cls: string, line: string): SpellFx => spellFx(CONTENT.spells[CONTENT.classSpells[cls].lines.find((x) => x.line === line)!.ranks[0].id], { kind: 'cast' }, lock, lookup);
  const spellNamed = (name: string): SpellFx => spellFx(Object.values(CONTENT.spells).find((s) => s.name === name)!, { kind: 'cast' }, lock, lookup);
  /** The names and options of what a director starts for the frames. */
  function started(frames: FightFrame[]): Array<{ name: string; o: Record<string, unknown> }> {
    const d = new FxDirector();
    const out: Array<{ name: string; o: Record<string, unknown> }> = [];
    const orig = d.spawn.bind(d);
    d.spawn = (mod, o, one, life) => (out.push({ name: mod.meta.name, o }), orig(mod, o, one, life));
    for (const f of frames) d.step(f, [], 16, 1);
    return out;
  }
  const released = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('release', fx, 0, { x: 120, y: 128, tx: 216, tfeet: 144, ...over })] });

  it('the four curses are a skull or a small cloud over the head; the monsters’ other curses stay the generic one', () => {
    expect(lineFx('Démoniste', 'Curse of Agony')).toMatchObject({ family: 'afflict', mark: 'curse', look: 'agony' });
    for (const [line, kind] of [['Curse of Agony', 'agony'], ['Curse of Weakness', 'weakness'], ['Curse of Exhaustion', 'exhaustion']] as const) {
      const [one] = started([released(lineFx('Démoniste', line))]);
      expect(one, line).toMatchObject({ name: 'Curse skull', o: { kind, x: 216, y: 144 } });
      expect(one.o.palette, 'the skull wears its kind’s own colours').toBeUndefined();
    }
    expect(started([released(lineFx('Démoniste', 'Curse of the Elements'))])[0]).toMatchObject({ name: 'Curse of the Elements', o: { x: 216, y: 144 } });
    // A monster’s curse of the same name has the same model; the others of its kind keep the shadow school’s ribbons.
    expect(spellNamed('Curse of Agony').look).toBe('agony');
    const others = Object.values(CONTENT.spells).filter((x) => /^Curse of (Thorns|Blood|Tongues)$/.test(x.name)).map((x) => spellFx(x, { kind: 'cast' }, lock, lookup)).filter((x) => x.mark === 'curse');
    expect(others.length).toBeGreaterThanOrEqual(2);
    for (const x of others) {
      expect(x.look).toBeUndefined();
      expect(started([released(x)])[0].name).toBe('Curse');
    }
    // A monster’s height reaches the skull, which sits over its head.
    expect(started([released(lineFx('Démoniste', 'Curse of Agony'), { th: 64 })])[0].o.h).toBe(64);
    // The lasting aura of every curse is the generic one: the client’s curses are one-shots.
    for (const l of ['Curse of Agony', 'Curse of Weakness', 'Curse of Exhaustion', 'Curse of the Elements']) expect(lastingLoop(lineFx('Démoniste', l))[0].meta.name, l).toBe('Curse, lasting');
  });

  it('Corruption and Siphon Life share the plague, landing and lasting; Shadow Word: Pain keeps the shadow smoke', () => {
    for (const l of ['Corruption', 'Siphon Life']) {
      expect(lineFx('Démoniste', l), l).toMatchObject({ family: 'afflict', mark: 'plague' });
      expect(started([released(lineFx('Démoniste', l))])[0], l).toMatchObject({ name: 'Corruption (shadow burst and plague)', o: { x: 216, y: 144 } });
      expect(lastingLoop(lineFx('Démoniste', l))[0].meta.name, l).toBe('Corruption (plague cloud, lasting)');
    }
    // (Shadow Word: Pain is a damage over time like them, with a landing of its own: the priest's, below.)
    expect(lineFx('Prêtre', 'Shadow Word: Pain').mark).toBe('dot');
    expect(started([released(lineFx('Prêtre', 'Shadow Word: Pain'))])[0].name).toBe('Shadow Word: Pain (hit)');
    // A damage over time of the shadow school with no line (a monster's Shadow Word: Pain aside) keeps the shadow smoke.
    expect(started([released(fxOf('afflict', 'shadow', { mark: 'dot' }))])[0].name).toBe('Damage over time');
  });

  it('a shadow bolt flies the Coil’s skull in violet, the Coil in green, Soul Fire the molten rock; each lands its own hit', () => {
    const fly = (fx: SpellFx): FightFrame[] => [{ ...empty(), bolts: [bolt(fx, 0.2)] }, { ...empty(), bolts: [bolt(fx, 0.7)] }, empty()];
    const bolted = lineFx('Démoniste', 'Shadow Bolt');
    expect(bolted).toMatchObject({ family: 'bolt', school: 'shadow' });
    expect(bolted.look).toBeUndefined();
    const [fly1, hit1] = started(fly(bolted));
    expect(fly1).toMatchObject({ name: 'Death Coil (missile)', o: { look: 'bolt' } });
    // Shadow Bolt's hit wraps round the body and lands on its middle (a few px past where the bolt stops).
    expect(hit1).toMatchObject({ name: 'Death Coil (hit)', o: { y: 131, heat: '#d6c4fb', wrap: 1 } });
    expect(Math.abs((hit1.o.x as number) - 212)).toBeCloseTo(4, 0);
    const coil = lineFx('Démoniste', 'Death Coil');
    expect(coil).toMatchObject({ family: 'bolt', look: 'coil', leech: true });
    const [fly2, hit2] = started(fly(coil));
    expect(fly2.o.look).toBeUndefined();
    expect(hit2.o.heat).toBeUndefined();
    const fire = lineFx('Démoniste', 'Soul Fire');
    expect(fire).toMatchObject({ family: 'bolt', school: 'fire', look: 'soulfire' });
    expect(started(fly(fire)).map((x) => x.name)).toEqual(['Soul Fire (missile)', 'Soul Fire (hit)']);
    // A monster’s shadow bolt is the same model; a fire bolt with no line (Fireball) is the mage’s molten ball and blast.
    expect(started(fly(spellNamed('Shadow Bolt'))).map((x) => x.name)).toEqual(['Death Coil (missile)', 'Death Coil (hit)']);
    expect(started(fly(lineFx('Mage', 'Fireball'))).map((x) => x.name)).toEqual(['Fireball (client)', 'Fireball hit']);
  });

  it('Searing Pain, Conflagrate, Shadowburn and Immolate land their own hit; a fire shock that burns holds Immolate’s burning body', () => {
    const impact = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('impact', fx, 0.1, over)] });
    expect(started([impact(lineFx('Démoniste', 'Searing Pain'))])[0]).toMatchObject({ name: 'Searing Pain (hit)', o: { x: 216, y: 131 } });
    expect(started([impact(lineFx('Démoniste', 'Conflagrate'))])[0]).toMatchObject({ name: 'Fire impact', o: { x: 216, y: 131 } });
    expect(started([impact(lineFx('Démoniste', 'Immolate'))])[0]).toMatchObject({ name: 'Immolate (fire burst on the chest)', o: { x: 216, y: 144 } });
    // Shadowburn burns the head: the middle of it, from the body’s own height.
    expect(started([impact(lineFx('Démoniste', 'Shadowburn'))])[0]).toMatchObject({ name: 'Shadowburn (hit)', o: { x: 216, y: 144 - 25 } });
    expect(started([impact(lineFx('Démoniste', 'Shadowburn'), { th: 64 })])[0].o.y).toBe(144 - 56);
    // Not by name alone: Fire Blast is the mage’s instant fire hit, not Conflagrate’s (Mind Blast, which wears Shadowburn’s model, is the priest’s, below).
    expect(started([impact(lineFx('Mage', 'Fire Blast'))])[0].name).toBe('Fire Blast hit');
    // The blow that sets its target aflame: Immolate and Flame Shock, and every fire strike of a monster with a damage over time with it.
    for (const fx of [lineFx('Démoniste', 'Immolate'), lineFx('Chaman', 'Flame Shock'), spellNamed('Searing Flames')]) {
      expect(fx, 'burns').toMatchObject({ family: 'strike', school: 'fire', burn: true });
      expect(lastingLoop(fx)[0].meta.name).toBe('Immolate (burning body, lasting)');
    }
    for (const fx of [lineFx('Démoniste', 'Searing Pain'), lineFx('Mage', 'Fire Blast'), lineFx('Mage', 'Fireball'), lineFx('Prêtre', 'Mind Blast'), lineFx('Prêtre', 'Holy Fire')]) expect(fx.burn).toBeUndefined();
    // A fire damage over time of an `afflict` burns the same.
    expect(lastingLoop(fxOf('afflict', 'fire', { mark: 'dot' }))[0].meta.name).toBe('Immolate (burning body, lasting)');
  });

  it('a drain is the funnel in the ramp of what it takes; the gift that costs life flows the other way', () => {
    const link2 = (fx: SpellFx): FightFrame => ({ ...empty(), links: [link(fx, 0.5)] });
    expect(lineFx('Démoniste', 'Drain Life')).toMatchObject({ family: 'drain', funnel: 'life' });
    expect(lineFx('Démoniste', 'Drain Mana')).toMatchObject({ family: 'drain', funnel: 'mana' });
    expect(lineFx('Démoniste', 'Drain Soul')).toMatchObject({ family: 'drain', funnel: 'soul' });
    expect(lineFx('Démoniste', 'Health Funnel')).toMatchObject({ family: 'stream', stream: 'give', funnel: 'life' });
    expect(lineFx('Chasseur', 'Mend Pet').funnel).toBeUndefined();
    expect(lineFx('Prêtre', 'Mind Flay').funnel).toBeUndefined();
    const ramps = { life: funnel.FUNNEL_LIFE, soul: funnel.FUNNEL_SOUL, mana: funnel.FUNNEL_MANA };
    for (const k of ['life', 'soul', 'mana'] as const) {
      const [one] = started([link2(fxOf('drain', 'shadow', { funnel: k }))]);
      expect(one, k).toMatchObject({ name: 'Funnel (drain / life / soul / mana)', o: { palette: ramps[k], style: k, flow: -1 } });
    }
    expect(started([link2(fxOf('stream', 'shadow', { stream: 'give', funnel: 'life' }))])[0].o).toMatchObject({ flow: 1, style: 'life' });
    // A drain with no funnel (none in the world today) keeps the school’s stream, a gift with none the school’s beam.
    expect(started([link2(fxOf('drain', 'shadow'))])[0].name).toBe('Drain (channel)');
    expect(started([link2(fxOf('stream', 'nature', { stream: 'give' }))])[0].name).toBe('Channel stream');
  });

  it('Life Tap, Dark Pact, Demon Skin and Amplify Curse land their own drawing; another shadow buff is a plain glow', () => {
    const landing = (fx: SpellFx): FightFrame => ({ ...empty(), flashes: [flash('landing', fx, 0.1)] });
    expect(lineFx('Démoniste', 'Life Tap')).toMatchObject({ family: 'buff', tap: 'life' });
    expect(lineFx('Démoniste', 'Dark Pact')).toMatchObject({ family: 'buff', tap: 'pact' });
    expect(lineFx('Démoniste', 'Demon Skin')).toMatchObject({ family: 'buff', skin: true });
    expect(lineFx('Démoniste', 'Amplify Curse')).toMatchObject({ family: 'buff', look: 'amplify' });
    expect(started([landing(lineFx('Démoniste', 'Life Tap'))])[0]).toMatchObject({ name: 'Life Tap (chest)', o: { x: 216, y: 144 } });
    expect(started([landing(lineFx('Démoniste', 'Dark Pact'))])[0].name).toBe('Dark Pact (burning spirit)');
    expect(started([landing(lineFx('Démoniste', 'Demon Skin'))])[0].name).toBe('Demon Skin');
    expect(started([landing(lineFx('Démoniste', 'Amplify Curse'))])[0].name).toBe('Amplify Curse');
    // A monster’s shadow armor wears it too; Create Soulstone and Shadowform do not (Fade has its own, the priest’s, below; Frost Armor the mage’s).
    expect(spellNamed('Demon Armor').skin).toBe(true);
    for (const [cls, l] of [['Démoniste', 'Create Soulstone'], ['Prêtre', 'Shadowform']] as const) {
      const fx = lineFx(cls, l);
      expect(fx.skin, l).toBeUndefined();
      expect(fx.tap, l).toBeUndefined();
      expect(started([landing(fx)])[0].name, l).toBe('Buff');
    }
  });

  it('Rain of Fire rains meteors; Blizzard and the one-shot Flamestrike are the mage’s own', () => {
    const pack = (fx: SpellFx, held: boolean): FightFrame => ({ ...empty(), areas: [area(fx, { held })] });
    const rainFx = lineFx('Démoniste', 'Rain of Fire');
    expect(rainFx).toMatchObject({ family: 'rain', school: 'fire', aoe: true });
    const [r] = started([pack(rainFx, true)]);
    expect(r.name).toBe('Rain of Fire (meteors over a pack)');
    expect(r.o).toMatchObject({ x: 150, y: 140, w: 56 });
    expect(started([pack(lineFx('Mage', 'Blizzard'), true)])[0].name).toBe('Blizzard (ice storm over a pack)');
    expect(started([pack(lineFx('Mage', 'Flamestrike'), false)])[0].name).toBe('Flamestrike (pillar from the ground)');
  });
});

describe('the choreography gives the warlock’s casts the bodies they play on', () => {
  const look: ClassLook = { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'shadow' };
  const spec = (id: string): ActorSpec => ({ id, race: 'humain', gender: 'm', col: '#888888', look });
  const LIFE_TAP = 1454;
  const DARK_PACT = 18220;
  const IMMOLATE = 348;

  /** The hero (a warlock) with his pet, against one monster. */
  function scene(records: CombatRecord[]) {
    const hero = mate0('Toi', { me: true });
    const pet = mate0('Imp', { pet: true, owner: 'Toi' });
    const party: Fighter[] = [
      { mate: hero, spec: spec('Démoniste'), home: 168, feet: 140, spells: [] },
      { mate: pet, spec: spec('Imp'), home: 130, feet: 146, spells: [] },
    ];
    const choreo = new Choreo();
    const id = {};
    let cursor = 0;
    return (t: number): FightFrame => {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      return choreo.step({
        id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero], ['pet', pet]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
    };
  }

  it('Dark Pact lands on the caster and on his pet, Life Tap on the caster alone', () => {
    const run2 = (spell: number): number[] => {
      const frame = scene([
        { t: 100, kind: 'cast', by: 'hero', to: 'hero', spell, school: 'shadow' } as CombatRecord,
        { t: 120, kind: 'gain', by: 'hero', to: 'hero', spell, school: 'shadow', amount: 40 } as CombatRecord,
      ]);
      const xs = new Set<number>();
      const landings = new Map<number, number>();
      for (let t = 0; t < 1500; t += 16) for (const f of frame(t).flashes) if (f.kind === 'landing') landings.set(f.id, f.x);
      for (const x of landings.values()) xs.add(Math.round(x));
      return [...xs].sort((a, b) => a - b);
    };
    expect(run2(DARK_PACT)).toEqual([130, 168]);
    expect(run2(LIFE_TAP)).toEqual([168]);
  });

  it('Immolate sets the monster aflame for as long as its aura lasts: the choreography holds the burning body', () => {
    const frame = scene([
      { t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: IMMOLATE, school: 'fire' } as CombatRecord,
      { t: 100 + CONTENT.spells[IMMOLATE].castMs, kind: 'hit', by: 'hero', to: 'foe0', spell: IMMOLATE, school: 'fire', amount: 20 } as CombatRecord,
      { t: 100 + CONTENT.spells[IMMOLATE].castMs, kind: 'gain', by: 'hero', to: 'foe0', spell: IMMOLATE, school: 'fire' } as CombatRecord,
    ]);
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    for (let t = 0; t < 4000; t += 16) d.step(frame(t), [], 16, 1);
    expect(names.filter((n) => n.startsWith('Immolate'))).toEqual(['Immolate (fire burst on the chest)', 'Immolate (burning body, lasting)']);
  });
});

/* ---------- the druid's drawings, from the client's own models ---------- */

describe('the druid’s spells play the client’s own drawings, by the data first and by line for the rest', () => {
  const caster = { look: { armor: 'leather', head: 'none', trim: '#888', attack: 'cast', school: 'nature' } as ClassLook };
  const lookup = (id: number) => CONTENT.spells[id];
  const lineFx = (cls: string, line: string, kind: 'cast' | 'hit' | 'heal' | 'gain' = 'cast'): SpellFx => spellFx(CONTENT.spells[CONTENT.classSpells[cls].lines.find((x) => x.line === line)!.ranks[0].id], { kind }, caster, lookup);
  const druid = (line: string, kind: 'cast' | 'hit' | 'heal' | 'gain' = 'cast'): SpellFx => lineFx('Druide', line, kind);
  const spellNamed = (name: string): SpellFx => spellFx(Object.values(CONTENT.spells).find((s) => s.name === name && !s.line)!, { kind: 'cast' }, caster, lookup);
  /** The names and options of what a director starts for the frames. */
  function started(frames: FightFrame[]): Array<{ name: string; o: Record<string, unknown> }> {
    const d = new FxDirector();
    const out: Array<{ name: string; o: Record<string, unknown> }> = [];
    const orig = d.spawn.bind(d);
    d.spawn = (mod, o, one, life) => (out.push({ name: mod.meta.name, o }), orig(mod, o, one, life));
    for (const f of frames) d.step(f, [], 16, 1);
    return out;
  }
  const names = (frames: FightFrame[]): string[] => started(frames).map((x) => x.name);
  const released = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('release', fx, 0, { x: 120, y: 128, tx: 216, tfeet: 144, ...over })] });
  const landing = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('landing', fx, 0.1, over)] });
  const impact = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('impact', fx, 0.1, over)] });
  const swing = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('swing', fx, 0.2, { x: 168, y: 127, ...over })] });

  it('a heal of the nature school is the nature hand then the butterflies on the body, by the data: the shaman’s Healing Wave too, a holy one not', () => {
    for (const [cls, l] of [['Druide', 'Healing Touch'], ['Druide', 'Regrowth'], ['Druide', 'Swiftmend'], ['Chaman', 'Healing Wave'], ['Chaman', 'Lesser Healing Wave']] as const) {
      expect(lineFx(cls, l), l).toMatchObject({ family: 'heal', school: 'nature' });
      // (The nature hand's release is the end of the caster's precast, nature_cast_hand: the precast's tests; a link alone lands the butterflies.)
      expect(names([{ ...empty(), links: [link(lineFx(cls, l))] }]), l).toEqual(['Restoration (heal)']);
    }
    // The chain hops as ever, a holy heal is the holy light; the butterflies stand as tall as the body.
    expect(names([{ ...empty(), links: [link(lineFx('Chaman', 'Chain Heal'))] }])).toEqual(['Chain heal']);
    expect(names([{ ...empty(), links: [link(lineFx('Paladin', 'Flash of Light'))] }])).toEqual(['Holy heal']);
    expect(started([{ ...empty(), links: [{ ...link(druid('Healing Touch')), th: 64 }] }])[0].o).toMatchObject({ x: 168, y: 141, h: 64 });
  });

  it('a heal over time of the nature school is Rejuvenation’s helix, landing and held; Regrowth’s leaves are held too', () => {
    expect(druid('Rejuvenation')).toMatchObject({ family: 'ward', school: 'nature' });
    expect(names([landing(druid('Rejuvenation'))])).toEqual(['Rejuvenation (heal)']);
    expect(lastingLoop(druid('Rejuvenation'))[0]).toBe(rejuvenationLoop);
    expect(names([landing(fxOf('ward', 'holy'))])).toEqual(['Heal over time']);
    const regrowth = druid('Regrowth');
    expect(regrowth.hot).toBe(true);
    expect(lastingLoop(regrowth)[0].meta.name).toBe('Heal over time, lasting');
    expect(lastingLoop(regrowth)[1]).toMatchObject({ kind: 'leaf' });
    for (const l of ['Healing Touch', 'Swiftmend']) expect(druid(l).hot, l).toBeUndefined();
  });

  it('the nature hand is the precast of the nature school; Wrath’s ball and the Balance’s violet rings are by line', () => {
    expect(precastFx('nature', druid('Healing Touch'))[0]).toBe(naturePrecast);
    expect(druid('Wrath')).toMatchObject({ family: 'bolt', school: 'nature', look: 'wrath' });
    expect(precastFx('nature', druid('Wrath'))[0]).toBe(wrathHand);
    expect(precastKey('nature', druid('Wrath'))).not.toBe(precastKey('nature', druid('Healing Touch')));
    for (const l of ['Moonfire', 'Starfire']) {
      expect(druid(l)).toMatchObject({ family: 'sky', school: 'arcane' });
      expect(precastFx('arcane', druid(l))[1]).toMatchObject({ style: 'magic' });
    }
    // Every arcane cast gathers the client’s magic rings (the mage’s, in the client’s violet); the shaman’s nature spells share the druid’s hand.
    expect(precastFx('arcane', lineFx('Mage', 'Arcane Explosion'))[1]).toMatchObject({ style: 'magic' });
    expect(precastFx('nature', lineFx('Chaman', 'Healing Wave'))[0]).toBe(naturePrecast);
  });

  it('Wrath flies the client’s lightning ball at its own speed and lands its hit; a spit of the nature school keeps the orb', () => {
    const fly = (fx: SpellFx): FightFrame[] => [{ ...empty(), bolts: [bolt(fx, 0.2)] }, { ...empty(), bolts: [bolt(fx, 0.7)] }, empty()];
    const wrathy = { ...druid('Wrath'), flightMs: 500 };
    const [flight, hit] = started(fly(wrathy));
    expect(flight).toMatchObject({ name: 'Wrath', o: { speed: 204 } });
    expect(hit).toMatchObject({ name: 'Wrath hit', o: { x: 212, y: 131 } });
    expect(spellNamed('Wrath').look).toBe('wrath');
    for (const n of ['Venom Spit', 'Poison Bolt']) {
      expect(spellNamed(n)).toMatchObject({ family: 'bolt', school: 'nature' });
      expect(spellNamed(n).look, n).toBeUndefined();
      expect(names(fly(spellNamed(n))), n).toEqual(['Fireball', 'Bolt impact']);
    }
  });

  it('Moonfire and Starfire release at the hand and land on the target: the moonbeam, the falling stars; Holy Fire is not the Balance’s', () => {
    for (const [l, hit] of [['Moonfire', 'Moonbeam'], ['Starfire', 'Starfall']] as const) {
      const fx = druid(l);
      expect(names([released(fx)]), l).toEqual(['Magic release (hand)']);
      expect(started([{ ...empty(), links: [{ x0: 216, y0: 0, x1: 216, y1: 131, p: 0.3, fx, flow: 1, id: 3, th: 64 }] }])[0], l).toMatchObject({ name: hit, o: { x: 216, y: 144, h: 64 } });
    }
    expect(names([{ ...empty(), links: [{ x0: 216, y0: 0, x1: 216, y1: 131, p: 0.3, fx: lineFx('Prêtre', 'Holy Fire'), flow: 1, id: 3 }] }])).not.toContain('Moonfire hit');
    // A monster’s Moonfire is the same spell.
    expect(spellNamed('Moonfire').look).toBe('moonfire');
  });

  it('the druid’s gifts land their own drawing: the green paw, the thorns, Innervate’s blue light, the chest burst', () => {
    const gifts: Array<[string, string, string]> = [['Mark of the Wild', 'wild', 'Mark of the Wild'], ["Nature's Grasp", 'wild', 'Mark of the Wild'], ['Thorns', 'thorns', 'Thorns'], ['Innervate', 'touch', 'Innervate'], ['Omen of Clarity', 'swiftness', "Nature's Swiftness"]];
    for (const [l, look, drawn] of gifts) {
      const fx = druid(l);
      expect(fx, l).toMatchObject({ family: 'buff', look });
      // (Their release at the hand is the end of the precast, as every nature cast's: the precast's tests.)
      expect(names([released(fx)]), l).toEqual([]);
      expect(started([landing(fx, { th: 64 })])[0], l).toMatchObject({ name: drawn, o: { x: 216, y: 144, h: 64 } });
    }
    // Nature’s Swiftness is a physical-school gift in the data, a nature spell in the client (by line, the shaman's lane); the shaman’s of the same name is the same drawing.
    expect(druid("Nature's Swiftness")).toMatchObject({ school: 'nature', look: 'swiftness' });
    expect(names([released(druid("Nature's Swiftness"))])).toEqual([]);
    expect(lineFx('Chaman', "Nature's Swiftness").look).toBe('swiftness');
    // A shaman’s totem of the same school plays no druid drawing (Rockbiter is the shaman's small green stone circling, its own lane's); Thorns holds its ring.
    expect(names([released(lineFx('Chaman', 'Strength of Earth Totem')), landing(lineFx('Chaman', 'Strength of Earth Totem'))])).toEqual(['Buff']);
    expect(names([released(lineFx('Chaman', 'Rockbiter Weapon')), landing(lineFx('Chaman', 'Rockbiter Weapon'))])).toEqual(['Rockbiter orbit']);
    expect(druid('Thorns').hold).toBe(true);
    expect(lastingLoop(druid('Thorns'))[0]).toBe(thornsLoop);
  });

  it('Tiger’s Fury and Enrage land their own drawing and hold a loop (the Enrage at the hand); a boss’s Enrage is not the druid’s', () => {
    expect(started([landing(druid("Tiger's Fury"), { th: 64 })])[0]).toMatchObject({ name: "Tiger's Fury (cast)", o: { x: 216, y: 144, h: 64 } });
    expect(started([landing(druid('Enrage'))])[0]).toMatchObject({ name: 'Enrage (cast)', o: { x: 225, y: 132 } });
    expect(lastingLoop(druid("Tiger's Fury"))[0]).toBe(tigersFuryLoop);
    expect(lastingLoop(druid('Enrage'))[0]).toBe(enrageLoop);
    const held = (fx: SpellFx): Array<{ name: string; o: Record<string, unknown> }> => started([{ ...empty(), auras: [{ x: 216, feet: 144, fx, id: 7 }] }]);
    expect(held(druid('Enrage'))[0].o).toMatchObject({ x: 225, y: 132 });
    expect(held(druid("Tiger's Fury"))[0].o).toMatchObject({ x: 216, y: 144 });
    const boss = spellNamed('Enrage');
    expect(boss.look).toBeUndefined();
    expect(boss.hold).toBeUndefined();
  });

  it('Tranquility holds the calm field round the druid and glints on each ally it heals, and its landing draws nothing', () => {
    const tranq = druid('Tranquility');
    expect(tranq).toMatchObject({ family: 'buff', look: 'tranquility' });
    expect(names([{ ...empty(), flashes: [flash('glow', tranq, 0.1)] }])).toEqual(['Tranquility']);
    expect(names([landing(tranq)])).toEqual([]);
    expect(started([impact(tranq, { th: 64 })])[0]).toMatchObject({ name: 'Tranquility (pulse)', o: { x: 216, y: 144, h: 64 } });
    // Any other held channel is the plain glow.
    expect(names([{ ...empty(), flashes: [flash('glow', fxOf('buff', 'arcane'), 0.1)] }])).toEqual(['Channel glow']);
  });

  it('Faerie Fire, the Insect Swarm and Feral Charge’s root are the druid’s debuffs: a landing and a held loop, the swarm its loop alone', () => {
    for (const l of ['Faerie Fire', 'Faerie Fire (Feral)']) {
      expect(druid(l), l).toMatchObject({ family: 'afflict', mark: 'flicker', look: 'faerie' });
      expect(names([released(druid(l))]), l).toEqual(['Faerie Fire']);
      expect(lastingLoop(druid(l))[0].meta.name, l).toBe('Faerie Fire, lasting');
    }
    expect(druid('Insect Swarm')).toMatchObject({ family: 'afflict', mark: 'dot', look: 'swarm' });
    expect(names([released(druid('Insect Swarm'))])).toEqual([]);
    expect(lastingLoop(druid('Insect Swarm'))[0].meta.name).toBe('Insect Swarm, lasting');
    // Other flickers and damages over time of the nature school keep the generic marks.
    expect(names([released(fxOf('afflict', 'nature', { mark: 'flicker' }))])).toEqual(['Mark']);
    expect(names([released(fxOf('afflict', 'nature', { mark: 'dot' }))])).toEqual(['Damage over time']);
    const charge = druid('Feral Charge');
    expect(charge).toMatchObject({ family: 'afflict', look: 'charge' });
    expect(names([released(charge)])).toEqual(['Dust cloud (kick-up)', 'Slow root (impact)']);
    expect(lastingLoop(charge)[0].meta.name).toBe('Slow root (held)');
  });

  it('the feral strokes smear the client’s own in front of the striker and burst in blood on the target; a bite is a chest impact alone', () => {
    const strokes: Array<[string, string, Record<string, unknown>]> = [
      ['Claw', 'Claw strike', { passes: 1 }], ['Shred', 'Claw strike', { passes: 2 }], ['Ravage', 'Claw strike', { passes: 2 }], ['Rip', 'Swipe', { wide: false }],
      ['Swipe', 'Swipe', { wide: true }], ['Maul', 'Maul', {}], ['Rake', 'Rake', {}],
    ];
    for (const [l, drawn, o] of strokes) {
      const fx = druid(l);
      expect(fx.family, l).toBe('slash');
      expect(started([swing(fx)])[0], l).toMatchObject({ name: drawn, o: { x: 168, y: 140, flip: false, ...o } });
      expect(started([impact(fx)])[0].name, l).toBe('Bloody burst');
    }
    // The paws land ON the body they strike (the owner, 2026-11-25): the reach is the distance to it, at its feet's depth, not the effect's fixed 34 px.
    for (const l of ['Maul', 'Rake']) {
      const on = started([swing(druid(l), { tx: 216, tfeet: 144 })])[0];
      expect(on.o, l).toMatchObject({ x: 168, y: 144, reach: 46 });
    }
    // The rogue's Kick lands its boot the same way, on the body at its distance.
    expect(started([swing(lineFx('Voleur', 'Kick'), { tx: 216, tfeet: 144 })])[0]).toMatchObject({ name: 'Kick (boot)', o: { x: 168, y: 144, reach: 46 } });
    // A far body is reached up to the paw's own limit; a swing with no target keeps the default reach.
    expect(started([swing(druid('Maul'), { tx: 400, tfeet: 144 })])[0].o.reach).toBe(80);
    expect(started([swing(druid('Maul'))])[0].o.reach).toBeUndefined();
    // A monster’s stroke goes leftward, its blood flung the same way; the plain swing is not caught.
    expect(started([swing(druid('Claw'), { left: true })])[0].o.flip).toBe(true);
    expect(started([impact(druid('Claw'), { left: true })])[0].o.aim).toBe(Math.PI);
    expect(names([swing(fxOf('slash', 'physical', { flightMs: 0 }))])).toEqual(['Slash']);
    // Ravage and a crit hit harder; the Swipe’s sweep is one for all the bodies it hits.
    expect(started([impact(druid('Ravage'))])[0].o.heavy).toBe(true);
    expect(started([impact(druid('Claw'))])[0].o.heavy).toBe(false);
    expect(started([impact(druid('Claw'), { crit: true })])[0].o.heavy).toBe(true);
    expect(names([{ ...empty(), flashes: [flash('swing', druid('Swipe'), 0.2, { x: 168, y: 127, id: 1 }), flash('swing', druid('Swipe'), 0.2, { x: 168, y: 127, id: 2 })] }])).toEqual(['Swipe']);
    // The bite: no smear, its own chest impact; a bleed still opens (Rake’s).
    expect(names([swing(druid('Ferocious Bite'))])).toEqual([]);
    expect(started([impact(druid('Ferocious Bite'))])[0]).toMatchObject({ name: 'Ferocious bite', o: { x: 216, y: 131 } });
    expect(names([impact(druid('Rake'))])).toEqual(['Bloody burst', 'Bleed']);
  });

  it('Bash and Pounce stun in a heavy burst of blood and hold the stun’s swirl; Growl is a red cone over the head, the Roar a wave of crescents and a mark on each monster', () => {
    for (const l of ['Bash', 'Pounce']) {
      expect(started([impact(druid(l, 'hit'))])[0], l).toMatchObject({ name: 'Bloody burst', o: { heavy: true } });
      expect(lastingLoop(druid(l))[0], l).toBe(stunSwirl);
    }
    expect(started([impact(druid('Growl'), { th: 64 })])[0]).toMatchObject({ name: 'Growl (taunt arrow)', o: { x: 216, y: 144, h: 64 } });
    expect(names([impact(lineFx('Guerrier', 'Taunt'))])).toEqual(['Taunt (head)']);
    const roarFx = druid('Demoralizing Roar');
    expect(roarFx).toMatchObject({ family: 'nova', look: 'roar' });
    expect(started([{ ...empty(), areas: [area(roarFx)] }])[0]).toMatchObject({ name: 'Roar (cast)', o: { x: 150, y: 140 } });
    expect(started([landing(roarFx, { th: 64 })])[0]).toMatchObject({ name: 'Roar (hit)', o: { x: 216, y: 144, h: 64 } });
    // The Warrior’s shout is the client’s own crescents (the warrior’s lane).
    expect(names([{ ...empty(), areas: [area(lineFx('Guerrier', 'Demoralizing Shout'))] }])).toEqual(['Demoralizing Shout']);
  });
});

describe('the choreography plays the druid’s casts on the bodies they are for', () => {
  const look: ClassLook = { armor: 'leather', head: 'none', trim: '#888888', attack: 'cast', school: 'nature' };
  const spec = (id: string): ActorSpec => ({ id, race: 'tauren', gender: 'm', col: '#888888', look });
  const byLine = (line: string): number => CONTENT.classSpells.Druide.lines.find((l) => l.line === line)!.ranks[0].id;

  /** The hero (a druid) and an ally, against one monster. */
  function scene(records: CombatRecord[]) {
    const hero = mate0('Toi', { me: true });
    const ally = mate0('Bouclidur');
    const party: Fighter[] = [
      { mate: hero, spec: spec('Druide'), home: 168, feet: 140, spells: [] },
      { mate: ally, spec: spec('Guerrier'), home: 130, feet: 146, spells: [] },
    ];
    const choreo = new Choreo();
    const id = {};
    let cursor = 0;
    return (t: number): FightFrame => {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      return choreo.step({
        id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero], ['ally', ally]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
    };
  }
  const play = (records: CombatRecord[], ms: number): string[] => {
    const frame = scene(records);
    const d = new FxDirector();
    const out: string[] = [];
    d.onSpawn = (n) => out.push(n);
    for (let t = 0; t < ms; t += 16) d.step(frame(t), [], 16, 1);
    return out;
  };

  it('Regrowth draws the heal that lands with the cast, not its ticks', () => {
    const id = byLine('Regrowth');
    const at = 100 + CONTENT.spells[id].castMs;
    const names = play([
      { t: 100, kind: 'cast', by: 'hero', to: 'ally', spell: id, school: 'nature' },
      { t: at, kind: 'heal', by: 'hero', to: 'ally', spell: id, school: 'nature', amount: 60 },
      { t: at + 3000, kind: 'heal', by: 'hero', to: 'ally', spell: id, school: 'nature', amount: 20 },
      { t: at + 6000, kind: 'heal', by: 'hero', to: 'ally', spell: id, school: 'nature', amount: 20 },
    ] as CombatRecord[], at + 8000);
    expect(names.filter((n) => n === 'Restoration (heal)')).toHaveLength(1);
  });

  it('Tranquility glints on each ally it heals at every pulse, and holds its field for the channel', () => {
    const id = byLine('Tranquility');
    const names = play([
      { t: 100, kind: 'cast', by: 'hero', to: 'hero', spell: id, school: 'nature' },
      { t: 120, kind: 'gain', by: 'hero', to: 'hero', spell: id, school: 'nature' },
      { t: 2100, kind: 'heal', by: 'hero', to: 'hero', spell: id, school: 'nature', amount: 30 },
      { t: 2100, kind: 'heal', by: 'hero', to: 'ally', spell: id, school: 'nature', amount: 30 },
    ] as CombatRecord[], 3500);
    expect(names.filter((n) => n === 'Tranquility (pulse)')).toHaveLength(2);
    expect(names.filter((n) => n === 'Tranquility')).toHaveLength(1);
  });

  it('Demoralizing Roar marks each monster it weakens, Moonfire releases at the hand as its moonbeam lands', () => {
    const roarId = byLine('Demoralizing Roar');
    const roared = play([
      { t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: roarId, school: 'physical' },
      { t: 120, kind: 'gain', by: 'hero', to: 'foe0', spell: roarId, school: 'physical' },
    ] as CombatRecord[], 1500);
    expect(roared.filter((n) => n.startsWith('Roar'))).toEqual(['Roar (cast)', 'Roar (hit)']);
    const moon = byLine('Moonfire');
    const burned = play([
      { t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: moon, school: 'arcane' },
      { t: 100 + CONTENT.spells[moon].castMs, kind: 'hit', by: 'hero', to: 'foe0', spell: moon, school: 'arcane', amount: 20 },
    ] as CombatRecord[], 2500);
    expect(burned.filter((n) => n === 'Magic release (hand)' || n === 'Moonbeam').sort()).toEqual(['Magic release (hand)', 'Moonbeam']);
  });

  it('Thorns hold their loop from the aura’s gain to its fade', () => {
    const thornsId = byLine('Thorns');
    const frame = scene([
      { t: 100, kind: 'cast', by: 'hero', to: 'hero', spell: thornsId, school: 'nature' },
      { t: 120, kind: 'gain', by: 'hero', to: 'hero', spell: thornsId, school: 'nature' },
      { t: 3000, kind: 'fade', by: 'hero', to: 'hero', spell: thornsId, school: 'nature' },
    ] as CombatRecord[]);
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    for (let t = 0; t < 2500; t += 16) d.step(frame(t), [], 16, 1);
    expect(names.filter((n) => n === 'Thorns (held)')).toHaveLength(1);
  });
});

/* ---------- the paladin's drawings, from the client's own models ---------- */

describe('the paladin’s spells play the client’s own drawings, by the data first and by line for the rest', () => {
  const paladin = { id: 'Paladin', look: { armor: 'plate', head: 'helm', trim: '#888', attack: 'melee', school: 'holy' } as ClassLook, weapon: 'sword' as const };
  const priest = { id: 'Prêtre', look: { armor: 'cloth', head: 'none', trim: '#888', attack: 'cast', school: 'holy' } as ClassLook };
  const lookup = (id: number) => CONTENT.spells[id];
  const lineSpell = (cls: string, line: string) => CONTENT.spells[CONTENT.classSpells[cls].lines.find((x) => x.line === line)!.ranks[0].id];
  const lineFx = (cls: string, line: string, c: FxCaster = paladin): SpellFx => spellFx(lineSpell(cls, line), { kind: 'cast' }, c, lookup);
  const spellsNamed = (name: string) => Object.values(CONTENT.spells).filter((s) => s.name === name);
  /** The names and options of what a director starts for the frames (its party given). */
  function started(frames: FightFrame[], party: Fighter[] = []): Array<{ name: string; o: Record<string, unknown> }> {
    const d = new FxDirector();
    const out: Array<{ name: string; o: Record<string, unknown> }> = [];
    const orig = d.spawn.bind(d);
    d.spawn = (mod, o, one, life) => (out.push({ name: mod.meta.name, o }), orig(mod, o, one, life));
    for (const f of frames) d.step(f, party, 16, 1);
    return out;
  }
  const released = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('release', fx, 0, { x: 120, y: 128, tx: 216, tfeet: 144, ...over })] });
  const landing = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('landing', fx, 0.1, over)] });

  it('Judgement is the low holy star on the target’s chest and a smaller one on the paladin’s; the other holy strikes keep the light alone', () => {
    const j = lineFx('Paladin', 'Judgement');
    expect(j).toMatchObject({ family: 'strike', school: 'holy', look: 'judgement' });
    expect('hammer' in j).toBe(false);
    // The blow: the target's chest (feet 144, 13 up), the star the client's low one.
    const [hit, ...more] = started([{ ...empty(), flashes: [flash('impact', j, 0.1)] }]);
    expect(more).toEqual([]);
    expect(hit).toMatchObject({ name: 'Holy impact', o: { x: 216, y: 131, kind: 'low', floor: 13, size: 1 } });
    // A body of 64 px takes it at its own chest.
    expect(started([{ ...empty(), flashes: [flash('impact', j, 0.1, { th: 64 })] }])[0].o).toMatchObject({ y: 144 - 30, floor: 30 });
    // The release: a small one on the paladin's own chest (the hand 9 px to the side the spell goes), no strike on the target.
    const rel = started([released(j)]);
    expect(rel).toHaveLength(1);
    expect(rel[0]).toMatchObject({ name: 'Holy impact', o: { x: 111, y: 128 + 12 - 13, kind: 'low', size: 0.7 } });
    // The judgement's debuff, which lands with it, and the blow are one star on the target.
    const crusader = spellFx(spellsNamed('Judgement of the Crusader')[0], { kind: 'gain' }, paladin, lookup);
    expect(crusader).toMatchObject({ family: 'afflict', look: 'judgement' });
    expect(started([landing(crusader), { ...empty(), flashes: [flash('impact', j, 0.1, { id: 10 })] }]).filter((x) => x.name === 'Holy impact')).toHaveLength(1);
    // Every judgement spell of the world has the look; Holy Shock, Exorcism and a monster's holy strikes do not, and strike with the light alone (Smite is the priest's own star).
    for (const s of Object.values(CONTENT.spells).filter((x) => /^Judgement\b/.test(x.name))) expect(spellFx(s, { kind: 'hit' }, paladin, lookup).look, s.name).toBe('judgement');
    for (const [cls, line] of [['Paladin', 'Holy Shock']] as const) {
      const fx = lineFx(cls, line, priest);
      expect(fx.look, line).toBeUndefined();
      expect(started([{ ...empty(), flashes: [flash('impact', fx, 0.1)] }])[0].name, line).toBe('Judgement');
    }
    const light = started([released(lineFx('Paladin', 'Holy Shock'))]);
    expect(light.map((x) => x.name)).toEqual(['Judgement']);
    expect(light[0].o.hammer).toBe(false);
  });

  it('a judgement’s debuff holds no loop, a stun does, wherever it comes from', () => {
    const hero = mate0('Toi', { me: true });
    const party: Fighter[] = [{ mate: hero, spec: { id: 'Paladin', race: 'humain', gender: 'm', col: '#888', look: paladin.look }, home: 168, feet: 140, spells: [] }];
    const choreo = new Choreo();
    const id = {};
    const records: CombatRecord[] = [];
    let cursor = 0;
    const frame = (t: number): FightFrame => {
      const fresh = records.slice(cursor);
      cursor = records.length;
      const fi: FightIn = {
        id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      };
      return choreo.step(fi);
    };
    const gain = (t: number, spell: number): CombatRecord => ({ t, kind: 'gain', by: 'hero', to: 'foe0', spell, school: 'holy', amount: 0 }) as CombatRecord;
    const id_ = (name: string, which = 0) => spellsNamed(name)[which].id;
    // Hammer of Justice and a blow that stuns (Cheap Shot) hold the swirl; the Crusader's judgement holds nothing.
    records.push(gain(100, id_('Hammer of Justice')), gain(100, id_('Cheap Shot')), gain(100, id_('Judgement of the Crusader')));
    frame(0);
    const f = frame(700);
    expect((f.auras ?? []).map((a) => [a.fx.family, a.fx.mark])).toEqual([['afflict', 'stun'], ['afflict', 'stun']]);
    // Both fade together at the aura's end.
    records.push({ t: 900, kind: 'fade', by: 'hero', to: 'foe0', spell: id_('Hammer of Justice'), school: 'holy' } as CombatRecord, { t: 900, kind: 'fade', by: 'hero', to: 'foe0', spell: id_('Cheap Shot'), school: 'holy' } as CombatRecord);
    frame(1000);
    expect((frame(1400).auras ?? []).length).toBe(0);
  });

  it('Hammer of Wrath throws the client’s lightning hammer and lands the uber star on the chest', () => {
    const how = lineFx('Paladin', 'Hammer of Wrath');
    expect(how).toMatchObject({ family: 'shot', shape: 'hammer' });
    expect(how.flightMs, 'it flies long enough to read between two bodies').toBe(450);
    const fly = (fx: SpellFx): FightFrame[] => [{ ...empty(), bolts: [bolt(fx, 0.2)] }, { ...empty(), bolts: [bolt(fx, 0.7)] }, empty()];
    const [flight, hit] = started(fly(how));
    expect(flight).toMatchObject({ name: 'Hammer of Wrath' });
    expect(flight.o.palette, 'the client’s blue and white, not the holy ramp').toBeUndefined();
    expect(hit).toMatchObject({ name: 'Holy impact', o: { x: 212, y: 127, kind: 'uber', floor: 13 } });
    // A bow's arrow still lands its own hit.
    expect(started(fly(fxOf('shot', 'physical', { shape: 'arrow', heavy: true, flightMs: 150 }))).map((x) => x.name)).toEqual(['Arrow', 'Shot hit']);
  });

  it('every stun wears the client’s swirl for as long as it lasts; a sleep and the rest keep their stars, a transform its smoke, Repentance its ring', () => {
    expect(lineFx('Paladin', 'Hammer of Justice')).toMatchObject({ family: 'afflict', mark: 'stun', look: 'justice' });
    expect(lineFx('Paladin', 'Repentance').mark).toBe('incapacitate');
    expect(lineFx('Mage', 'Polymorph').mark).toBe('morph');
    expect(spellFx(spellsNamed('Sleep')[0], { kind: 'cast' }, undefined, lookup).mark).toBe('control');
    for (const n of ['Banish', 'Shackle Undead', 'Hex', 'Intimidating Shout']) {
      const fx = spellFx(spellsNamed(n)[0], { kind: 'cast' }, undefined, lookup);
      if (fx.family === 'afflict') expect(fx.mark, n).toBe(n === 'Hex' ? 'morph' : 'control');
    }
    // A hard stun (mech 12, or none: a root, a web, a charge's) is the swirl, whoever casts it; the loop passes the body's height.
    for (const [n, mech] of [['Hammer of Justice', 12], ['Charge Stun', 12], ['Entangle', undefined], ['Knockdown', 12], ['Psychic Scream', 12]] as const) {
      const s = spellsNamed(n).find((x) => x.mech === mech)!;
      expect(s, n).toBeTruthy();
      const fx = spellFx(s, { kind: 'cast' }, undefined, lookup);
      expect(fx.mark, n).toBe('stun');
      expect(lastingLoop(fx)[0].meta.name, n).toBe('Stun swirl');
      expect(lastingLoop(fx)[1].palette, 'its own cyan, school-neutral').toBeUndefined();
    }
    expect(stuns(lineSpell('Voleur', 'Cheap Shot'))).toBe(true);
    expect(stuns(lineSpell('Paladin', 'Repentance'))).toBe(false);
    expect(stuns(lineSpell('Mage', 'Polymorph'))).toBe(false);
    expect(lastingLoop(lineFx('Paladin', 'Repentance'))[0].meta.name).toBe('Repentance, lasting');
    // A transform holds nothing over the head (the mage's: the victim is the creature, its smoke plays at each change).
    expect(holds(lineFx('Mage', 'Polymorph'))).toBe(false);
    // The stun has no landing pop of its own (the client has none): Hammer of Justice's cast on the floor at release, its hit on the chest at landing, the swirl held by the aura.
    const hoj = lineFx('Paladin', 'Hammer of Justice');
    expect(started([released(hoj)]).map((x) => x.name)).toEqual(['Hammer of Justice cast']);
    expect(started([released(hoj)])[0].o).toMatchObject({ x: 111, y: 140, flip: false });
    expect(started([released(hoj, { x: 216, tx: 120 })])[0].o).toMatchObject({ flip: true });
    expect(started([landing(hoj)]).map((x) => x.name)).toEqual(['Hammer of Justice hit']);
    expect(started([{ ...empty(), auras: [{ x: 216, feet: 144, fx: hoj, id: 3 }] }]).map((x) => x.name)).toEqual(['Stun swirl']);
    // A monster's Hammer of Justice is drawn the same; a sleep still pops its stars, Repentance its flash and ring.
    expect(spellFx(spellsNamed('Hammer of Justice')[1], { kind: 'cast' }, undefined, lookup).look).toBe('justice');
    expect(started([landing(fxOf('afflict', 'holy', { mark: 'control' }))].concat([released(fxOf('afflict', 'holy', { mark: 'control' }), { id: 2 })])).map((x) => x.name)).toContain('Stun');
    const rep = lineFx('Paladin', 'Repentance');
    expect(started([released(rep, { th: 64 })])[0]).toMatchObject({ name: 'Repentance', o: { x: 216, y: 144, h: 64 } });
    expect(started([{ ...empty(), auras: [{ x: 216, feet: 144, fx: rep, id: 3, th: 64 }] }])[0]).toMatchObject({ name: 'Repentance, lasting', o: { h: 64 } });
  });

  it('a paladin’s holy casts gather the client’s gold ribbons in the tier of the cast; a monster’s keep the sparkle', () => {
    const tier = (cls: string, line: string): SpellFx['hand'] => lineFx(cls, line).hand;
    expect(tier('Paladin', 'Flash of Light')).toBe('low');
    expect(tier('Paladin', 'Holy Light')).toBe('low');
    expect(tier('Paladin', 'Hammer of Justice')).toBe('low');
    expect(tier('Paladin', 'Judgement')).toBe('low');
    for (const l of ['Blessing of Might', 'Blessing of Wisdom', 'Blessing of Kings', 'Blessing of Sanctuary', 'Blessing of Protection', 'Righteous Fury', 'Seal of Righteousness', 'Seal of the Crusader', 'Seal of Command']) expect(tier('Paladin', l), l).toBe('med');
    expect(tier('Paladin', 'Consecration')).toBe('high');
    expect(tier('Paladin', 'Divine Favor')).toBe('magic');
    // The caster decides: a monster's spell of the same school has none; a priest's is the priest's own (the low ribbons for Smite).
    expect(lineFx('Prêtre', 'Smite', priest).hand).toBe('low');
    expect(spellFx(lineSpell('Paladin', 'Holy Light'), { kind: 'cast' }, undefined, lookup).hand).toBeUndefined();
    expect(handFx('low')).toEqual([holyHand, { tier: 'low', seed: 3 }]);
    expect(handFx('high')[1]).toMatchObject({ tier: 'high' });
    expect(handFx('magic')[0]).toBe(divineFavorHand);
    // The director holds it at the hand through the pose, and starts the next tier's when back-to-back casts weigh differently.
    const hero = mate0('Toi', { me: true });
    const p: Fighter = { mate: hero, spec: { id: 'Paladin', race: 'humain', gender: 'm', col: '#888', look: paladin.look }, home: 168, feet: 140, spells: [] };
    const frame = (hand?: SpellFx['hand'], school: School = 'holy'): FightFrame => ({ ...empty(), acts: new Map([[hero, { pose: 'cast' as const, frame: 0, x: 168, tint: 'none' as const, school, fx: { family: 'buff' as const, school, flightMs: 250, ...(hand ? { hand } : {}) } }]]) });
    const names = started([frame('low'), frame('low'), frame('med'), frame('magic'), frame(undefined)], [p]).map((x) => `${x.name}${x.o.tier ? `:${x.o.tier}` : ''}`);
    expect(names).toEqual(['Holy cast (hand):low', 'Holy cast (hand):med', 'Magic cast (hand)', 'Magic release (hand)', 'Cast (hand)']);
  });

  it('Holy Light and Lay on Hands land their own light on the healed; Flash of Light keeps the glow; a priest’s heal is its own tier', () => {
    expect(lineFx('Paladin', 'Holy Light').look).toBe('holylight');
    expect(lineFx('Paladin', 'Lay on Hands').look).toBe('layonhands');
    const lands = (fx: SpellFx, th?: number): string[] => started([{ ...empty(), links: [{ ...link(fx, 0.9), ...(th ? { th } : {}) }] }]).map((x) => x.name);
    expect(lands(lineFx('Paladin', 'Holy Light'))).toEqual(['Holy Light']);
    expect(lands(lineFx('Paladin', 'Lay on Hands'))).toEqual(['Lay on Hands']);
    expect(lands(lineFx('Paladin', 'Flash of Light'))).toEqual(['Holy heal']);
    expect(lands(lineFx('Prêtre', 'Flash Heal', priest))).toEqual(['Priest heal']);
    expect(started([{ ...empty(), links: [{ ...link(lineFx('Paladin', 'Holy Light'), 0.9), th: 64 }] }])[0].o).toMatchObject({ x: 168, y: 141, h: 64 });
    // The monsters’ Holy Light and Lay on Hands of the same name are drawn the same (they are the same spells' models).
    expect(spellsNamed('Holy Light').every((s) => spellFx(s, { kind: 'heal' }, undefined, lookup).look === 'holylight')).toBe(true);
  });

  it('Divine Favor focuses: its own hand, its release at the hand as the pose ends, its impact on the chest', () => {
    const favor = lineFx('Paladin', 'Divine Favor');
    expect(favor).toMatchObject({ family: 'buff', look: 'favor', hand: 'magic' });
    // Its release at the hand is the magic hand's, let go as the pose ends (one rule with a priest's Inner Focus and Fade), not the release flash's.
    expect(started([released(favor)]).map((x) => x.name)).toEqual([]);
    expect(started([landing(favor)]).map((x) => x.name)).toEqual(['Divine Favor']);
  });

  it('the blessings land a rune pillar in their colours; Protection holds its bubble; Righteous Fury has its own', () => {
    const looks: Record<string, string> = { 'Blessing of Might': 'might', 'Blessing of Wisdom': 'wisdom', 'Blessing of Kings': 'wisdom', 'Blessing of Sanctuary': 'sanctuary', 'Blessing of Protection': 'protection', 'Righteous Fury': 'righteous' };
    for (const [line, look] of Object.entries(looks)) {
      const fx = lineFx('Paladin', line);
      expect(fx, line).toMatchObject({ family: 'buff', look });
      expect(started([landing(fx, { x: 216, y: 131 })])[0], line).toMatchObject({ name: 'Blessing (rune circle)', o: { look: look === 'righteous' ? 'fury' : look, x: 216, y: 144 } });
      // And its emblem over the head, drawn by pixelfx (as a warrior's stance's icon): Kings its own helm over Wisdom's light; no raw icon is drawn.
      expect(started([landing(fx, { x: 216, y: 131 })])[1], line).toMatchObject({ name: 'Blessing logo', o: { look: look === 'righteous' ? 'fury' : look, emblem: line === 'Blessing of Kings' ? 'kings' : look, x: 216, y: 144 } });
    }
    const prot = lineFx('Paladin', 'Blessing of Protection');
    expect(lastingLoop(prot)[0].meta.name).toBe('Blessing of Protection (held)');
    expect(started([{ ...empty(), auras: [{ x: 216, feet: 144, fx: prot, id: 3 }] }]).map((x) => x.name)).toEqual(['Blessing of Protection (held)']);
    expect(spellFx(spellsNamed('Seal of Protection')[0], { kind: 'cast' }, undefined, lookup).look).toBe('protection');
    // The other buffs of the class and of the world keep the generic glow; a warlock's blessing-less buff too.
    for (const [cls, l] of [['Paladin', 'Devotion Aura'], ['Démoniste', 'Create Soulstone']] as const) {
      const fx = lineFx(cls, l);
      expect(fx.look, l).toBeUndefined();
      if (!fx.aura) expect(started([landing(fx)])[0].name, l).toBe('Buff');
    }
  });

  it('the seals rise their rune crown on the paladin, by the data; Seal of Command’s own strike rings both chests', () => {
    // The data's rule: a self buff with a melee seal or a judgement spell (Righteousness, the Crusader, Command), nothing else.
    const sealed = Object.values(CONTENT.spells).filter((s) => spellFx(s, { kind: 'cast' }, undefined, lookup).seal);
    expect(new Set(sealed.map((s) => s.name))).toEqual(new Set(['Seal of Righteousness', 'Seal of the Crusader', 'Seal of Command']));
    for (const l of ['Seal of Righteousness', 'Seal of the Crusader', 'Seal of Command']) {
      expect(started([landing(lineFx('Paladin', l))])[0], l).toMatchObject({ name: 'Seal (rising rune circle)', o: { x: 216, y: 144 } });
    }
    for (const l of ['Holy Shield', 'Righteous Fury', 'Blessing of Kings']) expect(lineFx('Paladin', l).seal, l).toBeUndefined();
    // The strike (spell 20424, the melee proc of the seal's name): a weapon blow, with the seal-strike on the struck chest and on the striker's.
    const strike = spellFx(CONTENT.spells[20424], { kind: 'hit' }, paladin, lookup);
    expect(strike).toMatchObject({ family: 'slash', look: 'command' });
    expect(started([{ ...empty(), flashes: [flash('impact', strike, 0.1, { tx: 168, tfeet: 140 })] }]).map((x) => [x.name, x.o.x, x.o.y])).toEqual([['Weapon hit', 216, 131], ['Seal of Command (strike)', 216, 144], ['Seal of Command (strike)', 168, 140]]);
    // Righteousness and the Crusader's procs ride the swing as a small burst, as every seal's did.
    expect(started([{ ...empty(), flashes: [flash('impact', fxOf('proc', 'holy'), 0.1)] }]).map((x) => x.name)).toEqual(['Bolt impact']);
  });

  it('the auras put their runes at the feet of each member they reach and hold a pulse under the bearer', () => {
    const rule = Object.values(CONTENT.spells).filter((s) => spellFx(s, { kind: 'cast' }, undefined, lookup).aura);
    // A permanent party aura of holy magic: the paladin’s three (every rank) and the monsters’ of the same names, nothing of another school.
    expect(new Set(rule.map((s) => s.name))).toEqual(new Set(['Devotion Aura', 'Retribution Aura', 'Sanctity Aura', 'Resistance Aura', 'zzOLDWisdom Aura', 'Fire Resistance Aura', 'Frost Resistance Aura']));
    for (const s of rule) expect(s.school, s.name).toBe('holy');
    for (const [line, aura] of [['Devotion Aura', 'devotion'], ['Retribution Aura', 'retribution'], ['Sanctity Aura', 'sanctity']] as const) {
      const fx = lineFx('Paladin', line);
      expect(fx.aura, line).toBe(aura);
      expect(started([landing(fx)])[0], line).toMatchObject({ name: 'Paladin aura (runes on the ground)', o: { aura, x: 216, y: 144 } });
      expect(lastingLoop(fx)[0].meta.name).toBe('Paladin aura, held (a rune pulse every 9 s)');
      expect(lastingLoop(fx)[1].aura).toBe(aura);
    }
    // Trueshot Aura (arcane) and the monsters' non-holy auras keep the generic glow.
    expect(lineFx('Chasseur', 'Trueshot Aura').aura).toBeUndefined();
    // The pulse is held by the bearer’s own gain only; the others of the party get the one-shot.
    const hero = mate0('Toi', { me: true });
    const ally = mate0('Lui');
    const party: Fighter[] = [hero, ally].map((m, i) => ({ mate: m, spec: { id: 'Paladin', race: 'humain', gender: 'm', col: '#888', look: paladin.look }, home: 168 - i * 40, feet: 140, spells: [] }));
    const choreo = new Choreo();
    const id = {};
    const records: CombatRecord[] = [];
    let cursor = 0;
    const frame = (t: number): FightFrame => {
      const fresh = records.slice(cursor);
      cursor = records.length;
      const fi: FightIn = { id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero], ['ally', ally]]), foeUnits: new Map([['foe0', 0]]), hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false };
      return choreo.step(fi);
    };
    const devotion = lineSpell('Paladin', 'Devotion Aura').id;
    records.push({ t: 100, kind: 'cast', by: 'hero', to: 'hero', spell: devotion, school: 'holy' } as CombatRecord, { t: 100, kind: 'gain', by: 'hero', to: 'hero', spell: devotion, school: 'holy', amount: 0 } as CombatRecord, { t: 100, kind: 'gain', by: 'hero', to: 'ally', spell: devotion, school: 'holy', amount: 0 } as CombatRecord);
    frame(0);
    const f = frame(600);
    expect(f.flashes.filter((x) => x.kind === 'landing')).toHaveLength(2);
    expect((f.auras ?? []).map((a) => a.fx.aura)).toEqual(['devotion']);
  });

  it('Holy Shield bursts at the shield hand of the one who raises it, by the data; the physical shield spells keep the glow', () => {
    expect(lineFx('Paladin', 'Holy Shield')).toMatchObject({ family: 'buff', bulwark: true });
    const flat = Object.values(CONTENT.spells).filter((s) => spellFx(s, { kind: 'cast' }, undefined, lookup).bulwark).map((s) => s.name);
    expect(new Set(flat)).toEqual(new Set(['Holy Shield']));
    for (const l of ['Shield Block', 'Shield Wall']) expect(lineFx('Guerrier', l).bulwark, l).toBeUndefined();
    const hero = mate0('Toi', { me: true });
    const p: Fighter = { mate: hero, spec: { id: 'Paladin', race: 'humain', gender: 'm', col: '#888', look: paladin.look, offhand: 'shield' }, home: 168, feet: 140, spells: [] };
    const act = (left: boolean) => new Map([[hero, { pose: 'ready' as const, frame: 0, x: 216, tint: 'none' as const, ...(left ? { left: true } : {}) }]]);
    const fx = lineFx('Paladin', 'Holy Shield');
    const one = started([{ ...landing(fx, { x: 216, y: 131 }), acts: act(false) }], [p])[0];
    expect(one).toMatchObject({ name: expect.stringMatching(/^Holy Shield/), o: { x: 222, y: 114, drop: 30, flip: false } });
    expect(started([{ ...landing(fx, { x: 216, y: 131 }), acts: act(true) }], [p])[0].o).toMatchObject({ x: 210, flip: true });
  });

  it('Consecration gathers at the caster’s feet and cracks the floor over the pack; another school’s ground glow stays the library’s', () => {
    const cons = lineFx('Paladin', 'Consecration');
    expect(cons).toMatchObject({ family: 'rain', school: 'holy', ground: 'glow' });
    // A rule: every holy ground area of damage over time (Consecration's five ranks in the world, no monster's).
    const holyGround = Object.values(CONTENT.spells).filter((s) => { const fx = spellFx(s, { kind: 'cast' }, undefined, lookup); return fx.family === 'rain' && fx.ground === 'glow' && fx.school === 'holy'; });
    expect(new Set(holyGround.map((s) => s.name))).toEqual(new Set(['Consecration']));
    expect(started([released(cons)])[0]).toMatchObject({ name: expect.stringMatching(/^Consecration cast/), o: { x: 111, y: 140 } });
    const floor = started([{ ...empty(), areas: [area(cons)] }]);
    expect(floor).toHaveLength(1);
    expect(floor[0]).toMatchObject({ name: 'Consecration (holy ground)', o: { x: 150, y: 140, w: 56 } });
    expect(started([{ ...empty(), areas: [area(lineFx('Mage', 'Blizzard'), { held: false })] }])[0].name).toBe('Ground burst (area one-shot)');
    expect(started([{ ...empty(), areas: [area(fxOf('rain', 'nature', { aoe: true, ground: 'glow' }))] }])[0].name).toBe('Ground burst (area one-shot)');
  });
});

/* ---------- the priest's drawings, from the client's own models ---------- */

describe('the priest’s spells play the client’s own drawings, by the data first and by line for the rest', () => {
  const holyCaster = { look: { armor: 'cloth', head: 'none', trim: '#888', attack: 'cast', school: 'holy' } as ClassLook, id: 'Prêtre' };
  const lookup = (id: number) => CONTENT.spells[id];
  const lineFx = (line: string): SpellFx => spellFx(CONTENT.spells[CONTENT.classSpells['Prêtre'].lines.find((x) => x.line === line)!.ranks[0].id], { kind: 'cast' }, holyCaster, lookup);
  const spellNamed = (name: string): SpellFx => spellFx(Object.values(CONTENT.spells).find((s) => s.name === name)!, { kind: 'cast' }, holyCaster, lookup);
  /** The names and options of what a director starts for the frames. */
  function started(frames: FightFrame[], party: Fighter[] = []): Array<{ name: string; o: Record<string, unknown> }> {
    const d = new FxDirector();
    const out: Array<{ name: string; o: Record<string, unknown> }> = [];
    const orig = d.spawn.bind(d);
    d.spawn = (mod, o, one, life) => (out.push({ name: mod.meta.name, o }), orig(mod, o, one, life));
    for (const f of frames) d.step(f, party, 16, 1);
    return out;
  }
  const names = (frames: FightFrame[]): string[] => started(frames).map((x) => x.name);
  const released = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('release', fx, 0, { x: 120, y: 128, tx: 216, tfeet: 144, ...over })] });
  const impact = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('impact', fx, 0.1, over)] });
  const landing = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('landing', fx, 0.1, over)] });
  const skyLink = (fx: SpellFx): FightFrame => ({ ...empty(), links: [{ x0: 216, y0: 0, x1: 216, y1: 131, p: 0.3, fx, flow: 1, id: 3 }] });

  it('Smite lands a gold star on the chest and no judgement; Exorcism and Holy Shock keep the light', () => {
    const smite = lineFx('Smite');
    expect(names([released(smite)])).toEqual([]);
    expect(started([impact(smite)])[0]).toMatchObject({ name: 'Smite (a gold star on the chest)', o: { x: 216, y: 131 } });
    for (const n of ['Exorcism', 'Holy Shock']) {
      expect(names([released(spellNamed(n))]), n).toEqual(['Judgement']);
      expect(names([impact(spellNamed(n))]), n).toEqual(['Judgement']);
    }
    // The monsters' Smite and Holy Smite are the same star.
    expect(started([impact(spellNamed('Holy Smite'))])[0].name).toBe('Smite (a gold star on the chest)');
  });

  it('Holy Fire raises the client’s flames at the feet and the holy star on the chest; the druid’s columns from the sky are unchanged', () => {
    const fire = lineFx('Holy Fire');
    expect(fire).toMatchObject({ family: 'sky', look: 'holyfire' });
    // The pillar drops from the sky first, then the flames take over at the feet.
    const [pillar, flames, star] = started([skyLink(fire)]);
    expect(pillar).toMatchObject({ name: 'Holy Fire (pillar from the sky)', o: { x: 216, y: 144 } });
    expect(flames).toMatchObject({ name: 'Holy Fire (flames at the feet)', o: { x: 216, y: 144 } });
    expect(star).toMatchObject({ name: 'Holy impact', o: { x: 216, y: 131, kind: 'uber', floor: 13 } });
    expect(names([skyLink(fxOf('sky', 'arcane'))])).toEqual(['Moonfire']);
    // The one flash a dead-center sky link makes lasts: a second frame of the same link starts nothing.
    expect(names([skyLink(fire), skyLink(fire)])).toHaveLength(3);
  });

  it('Holy Nova opens the client’s dome round its caster and flashes each body it strikes; a shout’s ring is Psychic Scream’s alone', () => {
    const dome = lineFx('Holy Nova');
    expect(started([{ ...empty(), areas: [area(dome)] }])[0]).toMatchObject({ name: 'Holy Nova (a gold dome and stars)', o: { x: 150, y: 140 } });
    expect(started([impact(dome)])[0]).toMatchObject({ name: 'Holy Shield (a flash on the shield, sparkles at the feet)', o: { x: 216, y: 131, bed: 0 } });
    // Another nova's bodies still burst in their school's colours; the cone, the frost nova and the shouts are theirs.
    expect(names([impact(fxOf('nova', 'holy', { aoe: true }))])).toEqual(['Bolt impact']);
    expect(names([{ ...empty(), areas: [area(fxOf('nova', 'holy', { aoe: true }))] }])).toEqual(['Nova (caster burst)']);
    const scream = lineFx('Psychic Scream');
    expect(scream).toMatchObject({ look: 'scream', shout: true });
    expect(started([{ ...empty(), areas: [area(scream)] }])[0]).toMatchObject({ name: 'Intimidating Shout / Psychic Scream (cast)', o: { x: 150, y: 140 } });
    expect(names([{ ...empty(), areas: [area(fxOf('nova', 'shadow', { aoe: true, shout: true }))] }])).toEqual(['Nova (caster burst)']);
  });

  it('the four direct heals are one effect in four tiers, a monster’s Heal the same; another holy heal keeps the glow', () => {
    for (const [line, tier] of [['Lesser Heal', 'lesser'], ['Heal', 'heal'], ['Greater Heal', 'greater'], ['Flash Heal', 'flash']] as const) {
      const fx = lineFx(line);
      expect(fx.family, line).toBe('heal');
      expect(started([{ ...empty(), links: [link(fx)] }])[0], line).toMatchObject({ name: 'Priest heal', o: { tier, x: 168, y: 141 } });
    }
    expect(started([{ ...empty(), links: [link(spellNamed('Flash Heal'))] }])[0].o.tier).toBe('flash');
    // Its default gold: the school's ramp is not handed to it.
    expect(started([{ ...empty(), links: [link(lineFx('Heal'))] }])[0].o.palette).toBeUndefined();
    expect(names([{ ...empty(), links: [link(fxOf('heal', 'holy'))] }])).toEqual(['Holy heal']);
    expect(names([{ ...empty(), links: [link(spellNamed('Holy Light'))] }])).toEqual(['Holy Light']);
  });

  it('Prayer of Healing opens a sunburst round the caster and rains on each member; a potion’s party glow is the old one', () => {
    const prayer = lineFx('Prayer of Healing');
    expect(prayer).toMatchObject({ family: 'heal', aoe: true, mass: true });
    expect(started([landing(prayer, { y: 131 })])[0]).toMatchObject({ name: 'Prayer of Healing (cast)', o: { x: 216, y: 144 } });
    expect(started([{ ...empty(), flashes: [flash('glow', prayer, 0.1)] }])[0]).toMatchObject({ name: 'Prayer of Healing (hit)', o: { x: 216, y: 144 } });
    expect(names([{ ...empty(), flashes: [flash('glow', fxOf('heal', 'holy', { aoe: true }), 0.1)] }])).toEqual(['Party heal']);
  });

  it('Renew lands the client’s ripples on the chest and shimmers while it lasts; Power Word: Shield is a held bubble with no burst; other wards are unchanged', () => {
    const renew = lineFx('Renew');
    expect(renew).toMatchObject({ family: 'ward', look: 'renew' });
    expect(started([landing(renew)])[0]).toMatchObject({ name: 'Renew landing', o: { x: 216, y: 131 } });
    expect(lastingLoop(renew)[0].meta.name).toBe('Renew, lasting');
    const shieldFx = lineFx('Power Word: Shield');
    expect(shieldFx).toMatchObject({ family: 'ward', absorb: true, look: 'pwshield' });
    expect(names([landing(shieldFx)])).toEqual([]);
    expect(lastingLoop(shieldFx)[0].meta.name).toBe('Power Word: Shield (held)');
    expect(holds(shieldFx)).toBe(true);
    // A potion's hour-long absorb, a mage's Mana Shield and a plain heal over time keep the old bubble and motes.
    expect(names([landing(fxOf('ward', 'holy', { absorb: true }))])).toEqual(['Ward bubble']);
    expect(holds(fxOf('ward', 'holy', { absorb: true }))).toBe(false);
    expect(names([landing(fxOf('ward', 'holy'))])).toEqual(['Heal over time']);
  });

  it('the priest’s buffs land their own drawing: Fortitude, Divine Spirit, Inner Fire, Power Infusion, Inner Focus, Fade; and hold what the client holds', () => {
    for (const [line, name] of [
      ['Power Word: Fortitude', 'Power Word: Fortitude'], ['Divine Spirit', 'Divine Spirit'], ['Inner Fire', 'Seal (rising rune circle)'],
      ['Power Infusion', 'Arcane Power'], ['Inner Focus', 'Divine Favor'], ['Fade', 'Fade'],
    ] as const) {
      expect(started([landing(lineFx(line))])[0], line).toMatchObject({ name, o: { x: 216, y: 144 } });
    }
    // The monsters' Fade (a fear), Shadowform and the other holy buffs are the plain glow.
    for (const fx of [spellNamed('Shadowform'), lineFx('Shadowform'), fxOf('buff', 'holy')]) expect(names([landing(fx)])).toEqual(['Buff']);
    // Held while the aura lasts: Power Infusion's glow, Inner Focus's rings (at the hand), Shadowform's flames; Fade and the others hold nothing.
    const hold = (fx: SpellFx): Array<{ name: string; o: Record<string, unknown> }> => started([{ ...empty(), auras: [{ x: 216, feet: 144, fx, id: 7 }] }]);
    expect(hold(lineFx('Power Infusion'))[0]).toMatchObject({ name: 'Arcane Power (held)', o: { x: 216, y: 144 } });
    expect(hold(lineFx('Inner Focus'))[0]).toMatchObject({ name: 'Magic cast (hand)', o: { x: 225, y: 132 } });
    expect(hold(lineFx('Shadowform'))[0]).toMatchObject({ name: 'Shadowform, lasting', o: { x: 216, y: 144 } });
    for (const l of ['Fade', 'Inner Fire', 'Power Word: Fortitude', 'Divine Spirit']) expect(holds(lineFx(l)), l).toBe(false);
    for (const l of ['Power Infusion', 'Inner Focus', 'Shadowform', 'Renew', 'Shadow Word: Pain', 'Silence', 'Vampiric Embrace']) expect(holds(lineFx(l)), l).toBe(true);
  });

  it('the priest’s debuffs: Shadow Word: Pain’s burst, Vampiric Embrace’s sunburst on the chest, the silence’s breath, the fear’s skull; the rest keep their marks', () => {
    expect(started([released(lineFx('Shadow Word: Pain'))])[0]).toMatchObject({ name: 'Shadow Word: Pain (hit)', o: { x: 216, y: 144 } });
    expect(lastingLoop(lineFx('Shadow Word: Pain'))[0].meta.name).toBe('Damage over time, lasting');
    expect(started([released(lineFx('Vampiric Embrace'))])[0]).toMatchObject({ name: 'Vampiric Embrace (landing)', o: { x: 216, y: 130 } });
    expect(started([released(lineFx('Vampiric Embrace'), { th: 64 })])[0].o.y).toBe(144 - 32);
    expect(lastingLoop(lineFx('Vampiric Embrace'))[0].meta.name).toBe('Mark, lasting');
    // A silence has no burst: only the breath held on the head.
    const silence = lineFx('Silence');
    expect(names([released(silence), landing(silence)])).toEqual([]);
    expect(lastingLoop(silence)[0].meta.name).toBe('Silence, lasting');
    // A fear: the landing on the body and the skull held, from a cast (the warlock's) or a shout (a landing on each body).
    const scream = lineFx('Psychic Scream');
    expect(started([landing(scream)])[0]).toMatchObject({ name: 'Fear (landing)', o: { x: 216, y: 144 } });
    expect(names([released(fxOf('afflict', 'shadow', { mark: 'fear' }))])).toEqual(['Fear (landing)']);
    expect(lastingLoop(scream)[0].meta.name).toBe('Fear, lasting');
    expect(holds(scream)).toBe(true);
    // The other schools' silences and the plain flicker are as they were.
    expect(names([released(fxOf('afflict', 'nature', { mark: 'flicker' }))])).toEqual(['Mark']);
  });

  it('Mind Blast burns the head as Shadowburn does, Mana Burn flames the chest, Mind Flay is the funnel’s blue rope; the other flays keep the stream', () => {
    expect(started([impact(lineFx('Mind Blast'))])[0]).toMatchObject({ name: 'Shadowburn (hit)', o: { x: 216, y: 144 - 25 } });
    expect(started([impact(lineFx('Mana Burn'))])[0]).toMatchObject({ name: 'Mana Burn (hit)', o: { x: 216, y: 131 } });
    const flay = lineFx('Mind Flay');
    expect(started([{ ...empty(), links: [link(flay, 0.5)] }])[0]).toMatchObject({ name: 'Funnel (drain / life / soul / mana)', o: { palette: funnel.FUNNEL_MANA, style: 'flay', flow: 1 } });
    expect(names([{ ...empty(), links: [link(fxOf('stream', 'arcane', { stream: 'flay' }), 0.5)] }])).toEqual(['Drain (channel)']);
  });

  it('a priest’s precast is the client’s own: holy ribbons (and the feet’s ring for the nova), the fire hand with its release, the magic rings with theirs', () => {
    expect(handFx('low')[0]).toBe(holyHand);
    expect(handFx('high')[1]).toMatchObject({ tier: 'high' });
    expect(handFx('fire')[0]).toBe(fireHand);
    expect(handFx('magic')[0]).toBe(divineFavorHand);
    const hero = mate0('Toi', { me: true });
    const p: Fighter = { mate: hero, spec: { id: 'Prêtre', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'holy' } }, home: 168, feet: 140, spells: [] };
    const frame = (pose: 'cast' | 'ready', fx?: SpellFx): FightFrame => ({
      ...empty(),
      acts: new Map([[hero, pose === 'ready' ? { pose, frame: 0, x: 168, tint: 'none' as const } : { pose, frame: 0, x: 168, tint: 'none' as const, school: fx!.school, fx }]]),
    });
    const cast = (hand: SpellFx['hand'], school: School = 'holy'): FightFrame => frame('cast', { family: 'heal', school, flightMs: 250, hand });
    const play = (frames: FightFrame[]): string[] => started(frames, [p]).map((x) => x.name);
    expect(play([cast('low'), cast('low'), frame('ready')])).toEqual(['Holy cast (hand)']);
    // The nova's gathers at the feet too (it is held and let go with the pose); the fire hand and the magic rings release what they gathered.
    const high = started([cast('high'), cast('high'), frame('ready')], [p]);
    expect(high.map((x) => x.name)).toEqual(['Holy cast (hand)', 'Holy cast (feet)']);
    expect(high[1].o).toMatchObject({ x: 168, y: 140 });
    expect(play([cast('fire', 'fire'), frame('ready')])).toEqual(['Fire cast (hand)', 'Fire release (hand)']);
    expect(play([cast('magic', 'shadow'), frame('ready')])).toEqual(['Magic cast (hand)', 'Magic release (hand)']);
    // Back to back casts of another hand start afresh; a cast with no hand is the school's, as it always was.
    expect(play([cast('low'), cast('high')])).toEqual(['Holy cast (hand)', 'Holy cast (hand)', 'Holy cast (feet)']);
    expect(play([cast(undefined, 'shadow'), frame('ready')])).toEqual(['Shadow cast (hand)']);
    const d = new FxDirector();
    for (const f of [cast('high'), frame('ready')]) d.step(f, [p], 16, 1);
    for (let i = 0; i < 30; i++) d.step(frame('ready'), [p], 16, 1);
    expect(d.size).toBe(0);
  });
});

describe('the choreography gives the priest’s casts the bodies they play on', () => {
  const look: ClassLook = { armor: 'cloth', head: 'none', trim: '#888888', attack: 'cast', school: 'holy' };
  const spec = (id: string): ActorSpec => ({ id, race: 'humain', gender: 'm', col: '#888888', look });
  const PSYCHIC_SCREAM = 8122;
  const HOLY_NOVA = 15237;
  const PRAYER = 596;
  const FADE = 586;
  const SHADOWFORM = 15473;
  const SILENCE = 15487;

  /** The hero (a priest) against one monster, the choreography fed the records at their time. */
  function scene(records: CombatRecord[]) {
    const hero = mate0('Toi', { me: true });
    const party: Fighter[] = [{ mate: hero, spec: spec('Prêtre'), home: 168, feet: 140, spells: [] }];
    const choreo = new Choreo();
    const id = {};
    let cursor = 0;
    const frame = (t: number): FightFrame => {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      return choreo.step({
        id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
    };
    return { hero, party, frame };
  }
  const rec = (t: number, kind: CombatRecord['kind'], to: string, spell: number, school: string, amount?: number): CombatRecord => ({ t, kind, by: 'hero', to, spell, school, ...(amount === undefined ? {} : { amount }) }) as CombatRecord;

  it('Psychic Scream rings the floor and frightens the pack: a skull on each body held until the fear fades', () => {
    const frame = scene([rec(100, 'cast', 'foe0', PSYCHIC_SCREAM, 'shadow'), rec(100, 'gain', 'foe0', PSYCHIC_SCREAM, 'shadow'), rec(2100, 'fade', 'foe0', PSYCHIC_SCREAM, 'shadow')]).frame;
    const d = new FxDirector();
    const got: string[] = [];
    d.onSpawn = (n) => got.push(n);
    for (let t = 0; t < 1500; t += 16) d.step(frame(t), [], 16, 1);
    expect(got).toEqual(['Intimidating Shout / Psychic Scream (cast)', 'Fear (landing)', 'Fear, lasting']);
    const live = d.size;
    expect(live).toBeGreaterThan(0);
    // The fade lets the loop go: it fades out with the aura, and nothing starts again.
    for (let t = 1500; t < 3200; t += 16) d.step(frame(t), [], 16, 1);
    expect(got).toHaveLength(3);
    expect(d.size).toBe(0);
  });

  it('Holy Nova opens its dome once and flashes the body it strikes', () => {
    const frame = scene([rec(100, 'cast', 'foe0', HOLY_NOVA, 'holy'), rec(100, 'hit', 'foe0', HOLY_NOVA, 'holy', 30)]).frame;
    const d = new FxDirector();
    const got: string[] = [];
    d.onSpawn = (n) => got.push(n);
    for (let t = 0; t < 1200; t += 16) d.step(frame(t), [], 16, 1);
    expect(got).toEqual(['Holy Nova (a gold dome and stars)', 'Holy Shield (a flash on the shield, sparkles at the feet)']);
  });

  it('Prayer of Healing opens round its caster as the cast ends and showers on the member it heals, with the holy hand held through the cast', () => {
    const s = scene([rec(100, 'cast', 'hero', PRAYER, 'holy'), rec(3100, 'heal', 'hero', PRAYER, 'holy', 80)]);
    const d = new FxDirector();
    const got: string[] = [];
    d.onSpawn = (n) => got.push(n);
    for (let t = 0; t < 4600; t += 16) d.step(s.frame(t), s.party, 16, 1);
    expect(got.filter((n) => n.startsWith('Prayer'))).toEqual(['Prayer of Healing (cast)', 'Prayer of Healing (hit)']);
    expect(got.filter((n) => n.startsWith('Holy cast'))).toEqual(['Holy cast (hand)']);
  });

  it('a silence on the monster holds the breath at its head until it fades', () => {
    const frame = scene([rec(100, 'cast', 'foe0', SILENCE, 'shadow'), rec(100, 'gain', 'foe0', SILENCE, 'shadow'), rec(5100, 'fade', 'foe0', SILENCE, 'shadow')]).frame;
    const d = new FxDirector();
    const got: string[] = [];
    d.onSpawn = (n) => got.push(n);
    for (let t = 0; t < 2000; t += 16) d.step(frame(t), [], 16, 1);
    expect(got).toEqual(['Silence, lasting']);
  });

  it('Fade makes the body see-through while it lasts, eased in and out, and a blow does not end it; Shadowform tints it violet', () => {
    const s = scene([rec(100, 'cast', 'hero', FADE, 'shadow'), rec(100, 'gain', 'hero', FADE, 'shadow'), rec(4100, 'fade', 'hero', FADE, 'shadow'), rec(5000, 'gain', 'hero', SHADOWFORM, 'shadow')]);
    const veil = (t: number) => s.frame(t).veils?.get(s.hero);
    expect(veil(0)).toBeUndefined();
    // The gain lands LAG_MS after its record (350): half in by 600, all the way by 850, and held (a blow in between changes nothing).
    expect(veil(700)!.alpha).toBeGreaterThan(VEIL_ALPHA.fade);
    expect(veil(700)!.alpha).toBeLessThan(1);
    expect(veil(1000)).toEqual({ alpha: VEIL_ALPHA.fade, shadow: false });
    expect(veil(3000)).toEqual({ alpha: VEIL_ALPHA.fade, shadow: false });
    // The fade lifts it over VEIL_OUT_MS.
    expect(veil(4500)!.alpha).toBeGreaterThan(VEIL_ALPHA.fade);
    expect(veil(4800)).toBeUndefined();
    // Shadowform: violet, two thirds opaque, for as long as the form lasts.
    expect(veil(6000)).toEqual({ alpha: VEIL_ALPHA.shadow, shadow: true });
    expect(veil(20000)).toEqual({ alpha: VEIL_ALPHA.shadow, shadow: true });
  });

  it('a veil eases in and out, the weaker alpha wins and the tint comes once the form is half in', () => {
    const m = mate0('Toi');
    const fadeRec = { kind: 'fade' as const, mate: m, from: 1000, until: Infinity };
    const form = { kind: 'shadow' as const, mate: m, from: 1000, until: Infinity };
    expect(veilsAt([fadeRec], 999).size).toBe(0);
    expect(veilsAt([fadeRec], 1000 + VEIL_IN_MS / 2).get(m)!.alpha).toBeCloseTo(0.75, 5);
    expect(veilsAt([fadeRec], 1000 + VEIL_IN_MS).get(m)).toEqual({ alpha: 0.5, shadow: false });
    expect(veilsAt([{ ...fadeRec, until: 5000 }], 5000 + VEIL_OUT_MS / 2).get(m)!.alpha).toBeCloseTo(0.75, 5);
    expect(veilsAt([{ ...fadeRec, until: 5000 }], 5000 + VEIL_OUT_MS).size).toBe(0);
    expect(veilsAt([form], 1000 + VEIL_IN_MS * 0.2).get(m)!.shadow).toBe(false);
    expect(veilsAt([form], 1000 + VEIL_IN_MS * 0.6).get(m)!.shadow).toBe(true);
    expect(veilsAt([form, fadeRec], 9000).get(m)).toEqual({ alpha: 0.5, shadow: true });
    // Another member is untouched.
    expect(veilsAt([fadeRec], 9000).get(mate0('Autre'))).toBeUndefined();
  });

  it('Shadowform’s body colour is the client’s #270042 mixed into the body’s own, light stays light', () => {
    expect(shadowShade(0, 0, 0)).toEqual([23, 0, 40]);
    const [r, g, b] = shadowShade(255, 255, 255);
    expect(b).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(g);
    // A brighter pixel stays brighter after the tint, and the tint is bluer than the pixel was.
    const dim = shadowShade(80, 80, 80);
    expect(r + g + b).toBeGreaterThan(dim[0] + dim[1] + dim[2]);
    const [r2, g2, b2] = shadowShade(200, 160, 120);
    expect(b2 - r2).toBeGreaterThan(120 - 200);
    expect(g2).toBeLessThan(160);
  });
});

/* ---------- the rogue's spells, from the client's models ---------- */

describe('the rogue’s lines play the client’s own models, by their records', () => {
  const rogue = (): { hero: Mate; party: Fighter[] } => {
    const hero = mate0('Toi', { me: true });
    return { hero, party: [{ mate: hero, spec: { id: 'Voleur', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'leather', head: 'none', trim: '#888888', attack: 'melee', school: 'physical' } }, home: 168, feet: 140, spells: [] }] };
  };
  const lineId = (line: string): number => CONTENT.classSpells['Voleur'].lines.find((l) => l.line === line)!.ranks[0].id;

  /** The rogue's records for `line` played through the choreography and the director for `ms`: the effects started, in order, as `name@x,y`. */
  function play(line: string, recs: (id: number) => CombatRecord[], ms = 2500) {
    const { hero, party } = rogue();
    const records = recs(lineId(line));
    const choreo = new Choreo();
    const fight = {};
    const d = new FxDirector();
    let cursor = 0;
    let t = 0;
    const names: string[] = [];
    d.onSpawn = (n, x, y) => names.push(`${n}@${x},${y}`);
    const step = (upTo: number): void => {
      for (; t < upTo; t += 16) {
        const fresh = records.slice(cursor).filter((r) => r.t <= t);
        cursor += fresh.length;
        const fi: FightIn = {
          id: fight, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor,
          units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
          hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
        };
        d.step(choreo.step(fi), party, 16, 1);
      }
    };
    step(ms);
    return { names, d, end: (more: number) => step(t + more) };
  }
  const rec = (t: number, kind: CombatRecord['kind'], spell: number, to = 'foe0', amount?: number): CombatRecord => ({ t, kind, by: 'hero', to, spell, school: 'physical', ...(amount === undefined ? {} : { amount }) }) as CombatRecord;
  const base = (names: string[]): string[] => names.map((n) => n.split('@')[0]);
  const held = (d: FxDirector) => (d as unknown as { held: Map<string, unknown> }).held;

  it('the blows land the client’s hit instead of the generic one, the swing’s smear stays', () => {
    const blow = (line: string): string[] => base(play(line, (id) => [rec(100, 'cast', id), rec(100, 'hit', id, 'foe0', 40)]).names);
    expect(blow('Sinister Strike')).toEqual(['Slash', 'Sinister Strike']);
    expect(blow('Backstab')).toEqual(['Backstab cast', 'Slash', 'Backstab hit']);
    expect(blow('Ambush')).toEqual(['Backstab cast', 'Slash', 'Backstab hit']);
    expect(blow('Ghostly Strike')).toEqual(['Slash', 'Ghostly Strike']);
    expect(blow('Hemorrhage')).toEqual(['Slash', 'Bloody explosion']);
    expect(blow('Riposte')).toEqual(['Slash', 'Riposte']);
    expect(blow('Eviscerate')).toEqual(['Eviscerate hand', 'Slash', 'Eviscerate hit']);
    // Kick is a boot swung down onto the target (the paw strikes' motion) and nothing else: no leg, no steel smear, no starburst (the owner, 2026-11-25).
    expect(blow('Kick')).toEqual(['Kick (boot)']);
  });

  it('Backstab’s whirl is at the feet, Eviscerate’s hand at the hand, its hit on the monster’s chest, never beside a generic hit', () => {
    const at = play('Eviscerate', (id) => [rec(100, 'cast', id), rec(100, 'hit', id, 'foe0', 40)]).names;
    // The hand is 12 px up from the feet (the hero runs in to the monster, so its x is not its home's), ahead of the body that Backstab's whirl is under.
    const [hx, hy] = at.find((n) => n.startsWith('Eviscerate hand'))!.split('@')[1].split(',').map(Number);
    expect(hy).toBe(140 - 12);
    expect(hx).toBeGreaterThan(168);
    // The monster is at 216, 144: its chest 13 up.
    expect(at.find((n) => n.startsWith('Eviscerate hit'))).toBe('Eviscerate hit@216,131');
    expect(at.some((n) => n.startsWith('Weapon hit'))).toBe(false);
    const back = play('Backstab', (id) => [rec(100, 'cast', id), rec(100, 'hit', id, 'foe0', 40)]).names;
    expect(back.find((n) => n.startsWith('Backstab cast'))?.startsWith('Backstab cast@')).toBe(true);
    expect(back.find((n) => n.startsWith('Backstab cast'))?.endsWith(',140')).toBe(true);
  });

  it('the abilities that only put an aura on the monster land with the aura: Kidney Shot and Cheap Shot, Rupture, Garrote, Expose Armor', () => {
    // (Kidney Shot's two auras, the stun and the damage taken, gain together: one burst.)
    // (The stun holds the client's swirl, as every stun does: the `:stun` mark of a blow that stuns.)
    const STUN_SWIRL = stunSwirl.meta.name;
    const ks = play('Kidney Shot', (id) => [rec(100, 'cast', id), rec(100, 'gain', id), rec(100, 'gain', id), rec(4100, 'fade', id)], 3000).names;
    expect(base(ks)).toEqual(['Kidney Shot cast', 'Cheap Shot hit', STUN_SWIRL]);
    expect(ks.find((n) => n.startsWith('Cheap Shot hit'))).toBe('Cheap Shot hit@216,131');
    expect(base(play('Cheap Shot', (id) => [rec(100, 'cast', id), rec(100, 'gain', id)], 3000).names)).toEqual(['Sap cast', 'Cheap Shot hit', STUN_SWIRL]);
    expect(base(play('Rupture', (id) => [rec(100, 'cast', id), rec(100, 'gain', id)], 3000).names)).toEqual(['Bloodlust hand', 'Bloody explosion', 'Bleed, lasting']);
    expect(base(play('Garrote', (id) => [rec(100, 'cast', id), rec(100, 'gain', id)], 3000).names)).toEqual(['Bloody explosion', 'Bleed, lasting']);
    const ea = play('Expose Armor', (id) => [rec(100, 'cast', id), rec(100, 'gain', id)], 3000).names;
    expect(base(ea)).toEqual(['Bloodlust hand', 'Expose armor']);
    // The crest is over the monster's head, from its feet.
    expect(ea.find((n) => n.startsWith('Expose armor'))).toBe('Expose armor@216,144');
  });

  it('the stun’s stars are let go when the aura fades', () => {
    const s = play('Kidney Shot', (id) => [rec(100, 'cast', id), rec(100, 'gain', id), rec(1000, 'fade', id)], 700);
    expect(held(s.d).size).toBe(1);
    s.end(1500);
    expect(held(s.d).size).toBe(0);
  });

  it('Gouge: the hand, the hit and the befuddle held over the head; Feint, which has no blow, lands as a blow would', () => {
    expect(base(play('Gouge', (id) => [rec(100, 'cast', id), rec(100, 'hit', id, 'foe0', 20), rec(100, 'gain', id)], 2000).names)).toEqual(['Gouge hand', 'Slash', 'Backstab hit', 'Befuddle, lasting']);
    expect(base(play('Feint', (id) => [rec(100, 'cast', id)]).names)).toEqual(['Feint']);
  });

  it('the buffs: Slice and Dice, Evasion, Adrenaline Rush, Blade Flurry, Cold Blood', () => {
    const self = (line: string, ms = 2500) => play(line, (id) => [rec(100, 'cast', id, 'hero'), rec(100, 'gain', id, 'hero')], ms).names.filter((n) => !n.startsWith('Cast (hand)'));
    // Held round the rogue while the buff lasts (the cast has no one-shot of its own).
    expect(base(self('Slice and Dice'))).toEqual(['Slice and Dice (held)']);
    expect(base(self('Evasion'))).toEqual(['Magic release (hand)', 'Fade']);
    expect(base(self('Adrenaline Rush'))).toEqual(['Presence of Mind', 'Presence of Mind (held)']);
    expect(base(self('Blade Flurry'))).toEqual(['Holy cast (hand)', 'Seal (rising rune circle)']);
    expect(base(self('Cold Blood'))).toEqual(['Cold Blood (cast)', 'Cold Blood (held)']);
    // Cold Blood's knot is held at the hand (9 ahead, 12 up), Adrenaline Rush's ring at the feet of the same body.
    const xy = (n: string | undefined): number[] => n!.split('@')[1].split(',').map(Number);
    const knot = xy(self('Cold Blood', 800).find((n) => n.startsWith('Cold Blood (held)')));
    const ring = xy(self('Adrenaline Rush', 800).find((n) => n.startsWith('Presence of Mind (held)')));
    expect(ring[1]).toBe(140);
    expect(knot).toEqual([ring[0] + 9, 140 - 12]);
  });

  it('Blade Flurry’s gathering hand (a loop in pixelfx) is held for 0.7 s and stopped, not cut', () => {
    const s = play('Blade Flurry', (id) => [rec(100, 'cast', id, 'hero'), rec(100, 'gain', id, 'hero')], 600);
    const hands = (): number => (s.d as unknown as { live: Array<{ fx: { meta: { name: string } } }> }).live.filter((l) => l.fx.meta.name === 'Holy cast (hand)').length;
    expect(hands()).toBe(1);
    s.end(1500);
    expect(hands()).toBe(0);
  });

  it('a poison’s cast holds the flasks at the hand; the other casts keep their school’s precast', () => {
    expect(base(play('Instant Poison', (id) => [rec(100, 'cast', id, 'hero'), rec(3100, 'gain', id, 'hero')], 1500).names)).toEqual(['Poison coat']);
    expect(base(play('Slice and Dice', (id) => [rec(100, 'cast', id, 'hero')], 500).names)).not.toContain('Poison coat');
  });

  it('a monster’s spell of the same name is drawn the same', () => {
    // (Kick lands no hit of its own: the leg and boot are all of it, the owner, 2026-11-25.)
    for (const [name, want] of [['Sinister Strike', 'Sinister Strike']] as const) {
      const foe = Object.values(CONTENT.spells).find((s) => s.name === name && !CONTENT.classSpells['Voleur'].lines.some((l) => l.ranks.some((r) => r.id === s.id)));
      if (!foe) continue;
      const fx = spellFx(foe, { kind: 'hit' }, undefined, (id) => CONTENT.spells[id]);
      expect(fx.look, name).toBeDefined();
      expect(base(run([{ ...empty(), flashes: [flash('impact', fx, 0.1)] }])), name).toContain(want);
    }
  });
});

/* ---------- the warrior's spells, from the client's own models ---------- */

describe('the warrior’s spells play the client’s own effects', () => {
  const phys = (family: SpellFx['family'], extra: Partial<SpellFx> = {}): SpellFx => fxOf(family, 'physical', extra);
  const slashFx = (extra: Partial<SpellFx>): SpellFx => phys('slash', { flightMs: 0, heavy: true, ...extra });
  const landing = (fx: SpellFx, over: Partial<Flash> = {}): FightFrame => ({ ...empty(), flashes: [flash('landing', fx, 0.1, over)] });
  /** Plays `first` and then `ms` of empty (or `then`) 16 ms frames on `d`, and returns the names of what started. */
  const play = (d: FxDirector, first: FightFrame, ms: number, then: FightFrame = empty()): string[] => {
    const names: string[] = [];
    d.onSpawn = (n) => names.push(n);
    d.step(first, [], 16, 1);
    for (let t = 16; t < ms; t += 16) d.step(then, [], 16, 1);
    return names;
  };

  it('a blow of an ability lands its own impact instead of the steel one: the ring, the blood, the maim, the pops', () => {
    for (const [blow, name] of [['decisive', 'Decisive strike'], ['blood', 'Bloody explosion'], ['thirst', 'Bloody explosion'], ['maim', 'Maim hit'], ['sunder', 'Sunder hit'], ['disarm', 'Disarm hit'], ['bash', 'Shield Bash hit'], ['slam', 'Slam hit'], ['cleave', 'Cleave hit']] as const) {
      expect(run([{ ...empty(), flashes: [flash('impact', slashFx({ blow }), 0.1)] }]), blow).toEqual([name]);
    }
    // A blow with no `blow` keeps its steel hit.
    expect(run([{ ...empty(), flashes: [flash('impact', slashFx({}), 0.1)] }])).toEqual(['Weapon hit']);
  });

  it('Cleave swings its crescent in place of the smear, Execute’s two hands burn as the blow falls', () => {
    expect(run([{ ...empty(), flashes: [flash('swing', slashFx({ blow: 'cleave' }), 0.1)] }])).toEqual(['Cleave swing']);
    expect(run([{ ...empty(), flashes: [flash('swing', slashFx({ blow: 'blood', hands: true }), 0.1)] }])).toEqual(['Slash', 'Bloodlust hand', 'Bloodlust hand']);
    expect(run([{ ...empty(), flashes: [flash('swing', slashFx({ blow: 'decisive' }), 0.1)] }])).toEqual(['Slash']);
  });

  it('Rend’s bleed opens after the burst, not with it', () => {
    const d = new FxDirector();
    const names = play(d, { ...empty(), flashes: [flash('impact', slashFx({ blow: 'blood', bleed: true }), 0.1)] }, 200);
    expect(names).toEqual(['Bloody explosion']);
    for (let t = 0; t < 200; t += 16) d.step(empty(), [], 16, 1);
    expect(names).toEqual(['Bloody explosion', 'Bleed']);
  });

  it('Rend and Execute spit a share of the client’s blood, Bloodthirst less (the owner, 2026-11-25); the rogue’s bleeds keep every jet', () => {
    const amountOf = (blow: 'blood' | 'thirst'): unknown => {
      const d = new FxDirector();
      const o: Array<Record<string, unknown>> = [];
      const orig = d.spawn.bind(d);
      d.spawn = (mod, opts, one, life) => (mod.meta.name === 'Bloody explosion' && o.push(opts), orig(mod, opts, one, life));
      d.step({ ...empty(), flashes: [flash('impact', slashFx({ blow }), 0.1)] }, [], 16, 1);
      return o[0].amount;
    };
    expect(amountOf('blood')).toBe(0.55);
    expect(amountOf('thirst')).toBe(0.3);
    expect(bloodyExplosion.meta.options?.amount).toBe(1);
  });

  it('a blow that is only an aura (Sunder Armor, Disarm, Concussion Blow) lands its impact with the aura, and Sunder’s cracks last', () => {
    expect(run([landing(slashFx({ blow: 'sunder', mark: 'crack' }))])).toEqual(['Sunder hit']);
    expect(run([landing(slashFx({ blow: 'disarm' }))])).toEqual(['Disarm hit']);
    expect(run([landing(slashFx({ blow: 'slam' }))])).toEqual(['Slam hit']);
    expect(lastingLoop(slashFx({ blow: 'sunder', mark: 'crack' }))[1].kind).toBe('crack');
    // (Concussion Blow's stun is held as every stun is, the `:stun` mark render/combat.ts gives a blow that stuns: the client's swirl.)
    expect(lastingLoop(phys('afflict', { mark: 'stun' }))[0]).toBe(stunSwirl);
  });

  it('Thunder Clap is its shockwave with a flash at the caster and a spark on each body; the Whirlwind’s blow on each body a decisive ring', () => {
    const clap = phys('nova', { aoe: true, thunder: true, slows: true });
    expect(run([{ ...empty(), areas: [area(clap)] }])).toEqual(['Thunder Clap', 'Thunder Clap spark']);
    expect(run([{ ...empty(), flashes: [flash('impact', clap, 0.1)] }])).toEqual(['Thunder Clap spark']);
    expect(run([{ ...empty(), flashes: [flash('impact', phys('nova', { aoe: true, whirl: true }), 0.1)] }])).toEqual(['Decisive strike']);
    // Another nova’s blow on a body is still a burst of its school.
    expect(run([{ ...empty(), flashes: [flash('impact', phys('nova', { aoe: true }), 0.1)] }])).toEqual(['Bolt impact']);
    // The slow is the ground under each enemy for as long as the aura holds.
    expect(lastingLoop(clap)[0]).toBe(slowGround);
    expect(run([{ ...empty(), auras: [{ x: 216, feet: 144, fx: clap, id: 3 }] }])).toEqual(['Slow, on the feet']);
  });

  it('a shout that weakens is the blue crescents and a mark over each enemy; Battle Shout the red waves round its caster alone', () => {
    const demo = phys('nova', { aoe: true, shout: true, shoutMark: 'demo' });
    const howl = phys('nova', { aoe: true, shout: true, shoutMark: 'howl', slows: true });
    expect(run([{ ...empty(), areas: [area(demo)] }])).toEqual(['Demoralizing Shout']);
    expect(run([landing(demo, { th: 40 })])).toEqual(['Demoralizing Shout (mark)']);
    expect(run([landing(howl)])).toEqual(['Piercing Howl (mark)']);
    // A shout that only frightens keeps the old red burst of the school.
    expect(run([{ ...empty(), areas: [area(phys('nova', { aoe: true, shout: true }))] }])).toEqual(['Nova (caster burst)']);
    expect(run([landing(phys('buff', { rally: true }))])).toEqual(['Battle Shout']);
  });

  it('a taunt puts its spikes over both heads; a stance taken in the fight its icon', () => {
    expect(run([landing(phys('strike', { taunt: true }))])).toEqual(['Taunt (head)']);
    for (const [form, name] of [['battle', 'Battle Stance'], ['defensive', 'Defensive Stance'], ['berserker', 'Berserker Stance']] as const) {
      expect(run([landing(phys('none', { stance: form }))]), form).toEqual([name]);
    }
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n, x, y) => names.push(`${n}@${x},${y}`);
    d.stance('berserker', 168, 140);
    expect(names).toEqual(['Berserker Stance@168,140']);
  });

  it('the self buffs: the wall, the shell, the last stand, the crown, the rage’s roar and Death Wish’s two hands; the rest the school’s glow', () => {
    const one = (self: SpellFx['self']): string[] => run([landing(phys('buff', self ? { self } : {}))]);
    expect(one('wall')).toEqual(['Shield Wall']);
    expect(one('block')).toEqual(['Shield Block']);
    expect(one('laststand')).toEqual(['Last Stand']);
    expect(one('sweeping')).toEqual(['Seal (rising rune circle)']);
    expect(one('bloodrage')).toEqual(['Beast Rage']);
    expect(one('deathwish')).toEqual(['Death Wish hand (flash)', 'Death Wish hand (flash)']);
    expect(one(undefined)).toEqual(['Buff']);
    // Sweeping Strikes' hand: the holy ribbons for a second.
    const d = new FxDirector();
    const names = play(d, { ...empty(), flashes: [flash('release', phys('buff', { self: 'sweeping' }), 0, { x: 177, y: 128 })] }, 100);
    expect(names).toEqual(['Holy cast (hand)']);
    for (let t = 0; t < 1200; t += 16) d.step(empty(), [], 16, 1);
    expect(d.size).toBe(0);
  });

  it('Last Stand and the rages hold their loop as long as the aura: one on the body, two red hands, mirrored when they face left', () => {
    expect(lastingLoop(phys('buff', { self: 'laststand' }))[0]).toBe(lastStandLoop);
    expect(lastingLoop(phys('buff', { self: 'bloodrage' }))[0]).toBe(bloodlustHandLoop);
    expect(lastingLoop(phys('buff', { self: 'deathwish' }))[0]).toBe(deathWishHandLoop);
    const at: Array<[string, number, number]> = [];
    const d = new FxDirector();
    d.onSpawn = (n, x, y) => at.push([n, x, y]);
    d.step({ ...empty(), auras: [{ x: 168, feet: 140, fx: phys('buff', { self: 'bloodrage' }), id: 5 }, { x: 100, feet: 140, fx: phys('buff', { self: 'deathwish' }), id: 6, left: true }] }, [], 16, 1);
    expect(at).toEqual([['Bloodlust hand, held', 177, 128], ['Bloodlust hand, held', 165, 128], ['Death Wish hand (held)', 91, 128], ['Death Wish hand (held)', 103, 128]]);
  });

  it('a Charge’s trail is held on the hero’s chest while they run, with dust at both ends', () => {
    const run1 = (): FightFrame => ({ ...empty(), flashes: [flash('glow', phys('afflict', { charge: true }), 0.2, { x: 130, y: 127, id: 21 })] });
    const d = new FxDirector();
    const names = play(d, run1(), 120, run1());
    expect(names).toEqual(['Dust cloud (kick-up)', 'Charge trail']);
    // The flash is gone (the hero stands at the monster): the trail is let go, the dust rises once where they stopped.
    for (let t = 0; t < 1600; t += 16) d.step(empty(), [], 16, 1);
    expect(names).toEqual(['Dust cloud (kick-up)', 'Charge trail', 'Dust cloud (kick-up)']);
    expect(d.size).toBe(0);
  });
});

describe('the choreography gives the warrior’s casts their flashes', () => {
  const hero = mate0('Toi', { me: true });
  const melee = (): Fighter => ({ mate: hero, spec: { id: 'Guerrier', race: 'humain', gender: 'm', col: '#888888', look: { armor: 'plate', head: 'helm', trim: '#888888', attack: 'melee', school: 'physical' } }, home: 168, feet: 140, spells: [] });
  const spellId = (name: string): number => CONTENT.classSpells.Guerrier.lines.find((l) => l.line === name)!.ranks[0].id;
  /** The flashes (all frames) a hero’s records make, with the frame's time. */
  function flashesOf(records: CombatRecord[], until = 2000): Array<{ t: number; fl: Flash }> {
    const choreo = new Choreo();
    const id = {};
    const party = [melee()];
    let cursor = 0;
    const out: Array<{ t: number; fl: Flash }> = [];
    for (let t = 0; t < until; t += 16) {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      const f = choreo.step({
        id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
      for (const fl of f.flashes) out.push({ t, fl });
    }
    return out;
  }
  const rec = (t: number, kind: CombatRecord['kind'], spell: number, to = 'foe0', by = 'hero'): CombatRecord => ({ t, kind, by, to, spell, school: 'physical', amount: kind === 'hit' ? 40 : undefined }) as CombatRecord;

  it('a stance taken in the fight lands its icon on the caster; Battle Shout’s waves one flash on the caster, none on each ally', () => {
    const stance = flashesOf([rec(100, 'cast', spellId('Battle Stance'), 'hero')]).filter((x) => x.fl.kind === 'landing');
    expect(stance.length).toBeGreaterThan(0);
    expect(new Set(stance.map((x) => x.fl.fx.stance))).toEqual(new Set(['battle']));
    const shout = flashesOf([rec(100, 'cast', spellId('Battle Shout'), 'hero'), rec(100, 'gain', spellId('Battle Shout'), 'hero')]).filter((x) => x.fl.kind === 'landing');
    expect(new Set(shout.map((x) => x.fl.id)).size).toBe(1);
    expect(shout[0].fl.fx.rally).toBe(true);
  });

  it('a taunt puts a flash on the taunter too, Charge a glow only while the hero is on their run', () => {
    const taunt = flashesOf([rec(100, 'cast', spellId('Taunt'), 'foe0')]);
    expect(new Set(taunt.filter((x) => x.fl.kind === 'impact').map((x) => x.fl.id)).size).toBe(1);
    expect(new Set(taunt.filter((x) => x.fl.kind === 'landing').map((x) => x.fl.id)).size).toBe(1);
    const charge = flashesOf([rec(100, 'cast', spellId('Charge'), 'foe0')]).filter((x) => x.fl.kind === 'glow');
    expect(charge.length).toBeGreaterThan(0);
    // The charge rushes them in 140 ms (a walk takes 350): no trail once they stand at the monster.
    expect(Math.max(...charge.map((x) => x.t))).toBeLessThan(300);
    expect(charge.every((x) => !x.fl.left)).toBe(true);
  });

  /** The hero's act at each 16 ms frame of the records (their x, pose), for the body's own choreography. */
  function actsOf(records: CombatRecord[], until: number, who: Fighter = melee()): Array<{ t: number; x: number; pose: string }> {
    const choreo = new Choreo();
    const id = {};
    const party = [who];
    let cursor = 0;
    const out: Array<{ t: number; x: number; pose: string }> = [];
    for (let t = 0; t < until; t += 16) {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      const f = choreo.step({
        id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', who.mate]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
      const a = f.acts.get(who.mate);
      if (a) out.push({ t, x: a.x, pose: a.pose });
    }
    return out;
  }

  it('a charge rushes the body itself in 140 ms, where a walk takes 350 (Charge here, Feral Charge shares it)', () => {
    const at = (acts: ReturnType<typeof actsOf>, t: number): number => acts.find((a) => a.t >= t)!.x;
    const walk = actsOf([rec(100, 'cast', spellId('Heroic Strike'))], 600);
    const rush = actsOf([rec(0, 'cast', spellId('Charge'))], 600);
    // Halfway through the usual 350 ms the walker is half way; the charger has long arrived at the spot the walker reaches at the end.
    expect(at(rush, 160)).toBe(at(walk, 592));
    expect(at(walk, 160)).toBeLessThan(at(rush, 160));
    const feral = CONTENT.classSpells.Druide.lines.find((l) => l.line === 'Feral Charge')!.ranks[0].id;
    const beast: Fighter = { ...melee(), spec: { ...melee().spec, id: 'Druide' } };
    expect(at(actsOf([rec(0, 'cast', feral)], 600, beast), 160)).toBe(at(walk, 592));
  });

  it('a hunter feigning death lies down (their death animation) from the cast, and gets up with their next action or after three seconds', () => {
    const feign = CONTENT.classSpells.Chasseur.lines.find((l) => l.line === 'Feign Death')!.ranks[0].id;
    const shot = CONTENT.classSpells.Chasseur.lines.find((l) => l.line === 'Arcane Shot')!.ranks[0].id;
    const hunter: Fighter = { ...melee(), spec: { ...melee().spec, id: 'Chasseur', look: { ...melee().spec.look, attack: 'shoot' } } };
    const poses = (acts: ReturnType<typeof actsOf>, from: number, to: number): string[] => [...new Set(acts.filter((a) => a.t >= from && a.t < to).map((a) => a.pose))];
    const lone = actsOf([rec(100, 'cast', feign, 'hero')], 4200, hunter);
    expect(poses(lone, 0, 100)).not.toContain('lying');
    expect(poses(lone, 400, 3000)).toEqual(['lying']);
    expect(poses(lone, 3800, 4200)).not.toContain('lying');
    // Their next blow gets them up.
    const cut = actsOf([rec(100, 'cast', feign, 'hero'), rec(1000, 'cast', shot, 'foe0')], 2000, hunter);
    expect(poses(cut, 400, 900)).toEqual(['lying']);
    expect(poses(cut, 1200, 2000)).not.toContain('lying');
  });

  it('a shout’s mark pops over each enemy after the waves, Thunder Clap’s and the Whirlwind’s blows each land on a body', () => {
    const shout = flashesOf([rec(100, 'cast', spellId('Demoralizing Shout'), 'foe0'), rec(100, 'gain', spellId('Demoralizing Shout'), 'foe0')]).filter((x) => x.fl.kind === 'landing');
    expect(shout.length).toBeGreaterThan(0);
    expect(shout[0].fl.fx.shoutMark).toBe('demo');
    const clap = flashesOf([rec(100, 'cast', spellId('Thunder Clap'), 'foe0'), rec(100, 'hit', spellId('Thunder Clap'), 'foe0')]);
    expect(clap.some((x) => x.fl.kind === 'impact' && x.fl.fx.thunder)).toBe(true);
    const whirl = flashesOf([rec(100, 'cast', spellId('Whirlwind'), 'foe0'), rec(100, 'hit', spellId('Whirlwind'), 'foe0')]);
    expect(whirl.some((x) => x.fl.kind === 'impact' && x.fl.fx.whirl)).toBe(true);
  });

  it('an aura-only blow lands with its aura (Sunder Armor), a blow with damage with its hit (Heroic Strike, once)', () => {
    const sunder = flashesOf([rec(100, 'cast', spellId('Sunder Armor'), 'foe0'), rec(100, 'gain', spellId('Sunder Armor'), 'foe0')]).filter((x) => x.fl.kind === 'landing');
    expect(sunder.length).toBeGreaterThan(0);
    expect(sunder[0].fl.fx.blow).toBe('sunder');
    const strike = flashesOf([rec(100, 'cast', spellId('Heroic Strike'), 'foe0'), rec(100, 'hit', spellId('Heroic Strike'), 'foe0')]);
    expect(new Set(strike.filter((x) => x.fl.kind === 'impact').map((x) => x.fl.id)).size).toBe(1);
    expect(strike.filter((x) => x.fl.kind === 'landing')).toHaveLength(0);
  });
});

/* ---------- the hunter's self buffs (the aspects lane) ---------- */

describe('the hunter’s aspects, Rapid Fire, Trueshot Aura, Deterrence and Feign Death play the client’s own models, by their records', () => {
  const hero = mate0('Toi', { me: true });
  const party: Fighter[] = [{ mate: hero, spec: { id: 'Chasseur', race: 'nain', gender: 'm', col: '#888888', look: { armor: 'mail', head: 'none', trim: '#888888', attack: 'shoot', school: 'physical' }, weapon: 'bow' }, home: 168, feet: 140, spells: [] }];
  const lineId = (line: string): number => CONTENT.classSpells['Chasseur'].lines.find((l) => l.line === line)!.ranks[0].id;
  const quickShots = Object.values(CONTENT.spells).find((s) => s.name === 'Quick Shots')!.id;
  const rec = (t: number, kind: CombatRecord['kind'], spell: number, to = 'hero'): CombatRecord => ({ t, kind, by: 'hero', to, spell, school: 'nature' }) as CombatRecord;
  const base = (names: string[]): string[] => names.map((n) => n.split('@')[0]);
  const held = (d: FxDirector) => (d as unknown as { held: Map<string, unknown> }).held;

  /** The hunter's records for a spell played through the choreography and the director for `ms`: the effects started, in order, as `name@x,y`. */
  function play(recs: CombatRecord[], ms = 2500) {
    const choreo = new Choreo();
    const fight = {};
    const d = new FxDirector();
    let cursor = 0;
    let t = 0;
    const names: string[] = [];
    d.onSpawn = (n, x, y) => names.push(`${n}@${x},${y}`);
    const step = (upTo: number): void => {
      for (; t < upTo; t += 16) {
        const fresh = recs.slice(cursor).filter((r) => r.t <= t);
        cursor += fresh.length;
        const fi: FightIn = {
          id: fight, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor,
          units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
          hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
        };
        d.step(choreo.step(fi), party, 16, 1);
      }
    };
    step(ms);
    return { names, d, end: (more: number) => step(t + more) };
  }
  /** A self buff cast and gained (an aspect's two auras gain together). */
  const self = (line: string, ms = 2500, gains = 2) => play([rec(100, 'cast', lineId(line)), ...Array.from({ length: gains }, () => rec(100, 'gain', lineId(line)))], ms).names;
  const xy = (n: string | undefined): number[] => n!.split('@')[1].split(',').map(Number);

  it('an aspect: the nature release at both hands and the animal over the head, once for its two gains, no precast gathered', () => {
    for (const line of ['Aspect of the Hawk', 'Aspect of the Monkey', 'Aspect of the Cheetah']) {
      const names = self(line);
      expect(base(names), line).toEqual([natureHand.meta.name, natureHand.meta.name, aspect.meta.name]);
      // The hands are the cast pose's: the weapon hand ahead, the other 12 px behind it, at 12 px up.
      const [a, b] = names.filter((n) => n.startsWith(natureHand.meta.name)).map(xy);
      expect(a[1]).toBe(b[1]);
      expect(Math.abs(a[0] - b[0])).toBe(12);
      // The animal is drawn from the body's feet (its head is placed by the effect).
      expect(xy(names.find((n) => n.startsWith(aspect.meta.name)))[1]).toBe(140);
    }
  });

  it('the aspect is not held while it lasts: nothing stays in the held loops', () => {
    const s = play([rec(100, 'cast', lineId('Aspect of the Hawk')), rec(100, 'gain', lineId('Aspect of the Hawk'))], 1500);
    expect(held(s.d).size).toBe(0);
  });

  it('Rapid Fire: the magic release at both hands and nothing on the body', () => {
    expect(base(self('Rapid Fire', 2500, 1))).toEqual([divineFavorCast.meta.name, divineFavorCast.meta.name]);
  });

  it('Quick Shots, the Hawk’s proc, has no cast: the magic release leaves both hands as it is gained', () => {
    const names = play([rec(100, 'gain', quickShots)], 1200).names;
    expect(base(names)).toEqual([divineFavorCast.meta.name, divineFavorCast.meta.name]);
  });

  it('Trueshot Aura: one ring at the caster’s feet, nothing on the other members it reaches', () => {
    const names = play([rec(100, 'cast', lineId('Trueshot Aura')), rec(100, 'gain', lineId('Trueshot Aura')), rec(100, 'gain', lineId('Trueshot Aura'), 'ally'), rec(100, 'gain', lineId('Trueshot Aura'))], 2500).names;
    expect(base(names)).toEqual([presenceOfMind.meta.name]);
    expect(xy(names[0])[1]).toBe(140);
  });

  it('Deterrence: the cast’s ring, then the held rings (a sequence later) until the aura fades', () => {
    const line = lineId('Deterrence');
    const s = play([rec(100, 'cast', line), rec(100, 'gain', line), rec(100, 'gain', line), rec(6100, 'fade', line)], 1200);
    expect(base(s.names)).toEqual([deterrence.meta.name, deterrenceLoop.meta.name]);
    expect(held(s.d).size).toBe(1);
    s.end(7000);
    expect(held(s.d).size).toBe(0);
  });

  it('an aspect the hero takes on the road: the release at both hands and the animal over the head, once', () => {
    const d = new FxDirector();
    const names: string[] = [];
    d.onSpawn = (n, x, y) => names.push(`${n}@${x},${y}`);
    d.takeAspect('monkey', 168, 140);
    d.takeAspect('monkey', 168, 140);
    expect(base(names)).toEqual([natureHand.meta.name, natureHand.meta.name, aspect.meta.name]);
  });

  it('Feign Death draws nothing but the cast pose and the icon: the client’s is an effect on the body', () => {
    expect(self('Feign Death', 2500, 0)).toEqual([]);
  });
});

/* ---------- the hunter's pet: the beast's Growl, Bite and Claw, from the client's own models ---------- */

describe('the hunter’s pet plays the client’s own drawings: the Bite’s ring, the druid’s Claw and Growl', () => {
  const hunter = { id: 'Chasseur', look: { armor: 'mail', head: 'none', trim: '#888', attack: 'melee', school: 'physical' } as ClassLook };
  const lookup = (id: number) => CONTENT.spells[id];
  /** Rank 1 of a beast's line, by creature (every hunter race's beast has the same three spells). */
  const beastFx = (creature: string, name: string, kind: 'cast' | 'hit' | 'gain' = 'cast'): SpellFx =>
    spellFx(CONTENT.spells[CONTENT.petSpells[creature].lines.find((l) => l.line === name)!.ranks[0].id], { kind }, hunter, lookup);
  const BEASTS = ['npc:1196', 'npc:2043', 'npc:2956', 'npc:2958', 'npc:3123'];
  function started(frames: FightFrame[], party: Fighter[] = []): Array<{ name: string; o: Record<string, unknown> }> {
    const d = new FxDirector();
    const out: Array<{ name: string; o: Record<string, unknown> }> = [];
    const orig = d.spawn.bind(d);
    d.spawn = (mod, o, one, life) => (out.push({ name: mod.meta.name, o }), orig(mod, o, one, life));
    for (const f of frames) d.step(f, party, 16, 1);
    return out;
  }

  it('every beast’s Bite lands the client’s Decisive Strike ring on the chest, with no smear before it', () => {
    for (const c of BEASTS) {
      const bite = beastFx(c, 'Bite', 'hit');
      expect(bite, c).toMatchObject({ family: 'slash', look: 'bite', blow: 'decisive' });
      expect(started([{ ...empty(), flashes: [flash('swing', bite, 0.2)] }]), c).toEqual([]);
      expect(started([{ ...empty(), flashes: [flash('impact', bite, 0.1)] }])[0], c).toMatchObject({ name: 'Decisive strike', o: { x: 216, y: 131 } });
    }
  });

  it('its Claw is the druid’s claw (maulcasterbase and the blood), its Growl the red cone over the head: one file per client model', () => {
    for (const c of BEASTS.filter((x) => CONTENT.petSpells[x].lines.some((l) => l.line === 'Claw'))) {
      const claw = beastFx(c, 'Claw', 'hit');
      expect(started([{ ...empty(), flashes: [flash('swing', claw, 0.2)] }])[0].name, c).toBe('Claw strike');
      expect(started([{ ...empty(), flashes: [flash('impact', claw, 0.1)] }])[0].name, c).toBe('Bloody burst');
    }
    for (const c of BEASTS) expect(started([{ ...empty(), flashes: [flash('impact', beastFx(c, 'Growl'), 0.1, { th: 40 })] }])[0], c).toMatchObject({ name: 'Growl (taunt arrow)', o: { h: 40 } });
  });

  it('a beast has no hand, so nothing gathers at it as it growls; a demon casting at its head still does', () => {
    const growlFx = beastFx('npc:1196', 'Growl');
    const frameOf = (m: Mate, fx: SpellFx): FightFrame => ({ ...empty(), acts: new Map([[m, { pose: 'cast' as const, frame: 0, x: 168, tint: 'none' as const, school: fx.school, fx }]]) });
    const spec: ActorSpec = { id: 'Chasseur', race: 'nain', gender: 'm', col: '#888888', look: { armor: 'mail', head: 'none', trim: '#888888', attack: 'melee', school: 'physical' } };
    const beast = mate0('Familier de Toi', { cls: 'Chasseur', pet: true, owner: 'Toi' });
    expect(started([frameOf(beast, growlFx)], [{ mate: beast, spec, home: 168, feet: 140, spells: [] }])).toEqual([]);
    const imp = mate0('Diablotin de Toi', { cls: 'Démoniste', pet: true, owner: 'Toi', creature: 'npc:416' });
    const firebolt = spellFx(CONTENT.spells[CONTENT.petSpells['npc:416'].lines.find((l) => l.line === 'Firebolt')!.ranks[0].id], { kind: 'cast' }, hunter, lookup);
    const hand = started([frameOf(imp, firebolt)], [{ mate: imp, spec: { ...spec, id: 'Démoniste', look: { ...spec.look, attack: 'cast', school: 'fire' } }, home: 168, feet: 140, spells: [], hand: [8, -14] }]);
    expect(hand.map((x) => x.name)).toEqual(['Fire cast (hand)']);
  });
});

describe('the hunter’s spells on its pet play the client’s own effects', () => {
  const hunter = { id: 'Chasseur', look: { armor: 'mail', head: 'none', trim: '#888', attack: 'shoot', school: 'physical' } as ClassLook };
  const lookup = (id: number) => CONTENT.spells[id];
  const spellOf = (line: string) => CONTENT.spells[CONTENT.classSpells.Chasseur.lines.find((l) => l.line === line)!.ranks[0].id];
  const lineFx = (line: string, kind: 'cast' | 'hit' | 'gain' = 'cast'): SpellFx => spellFx(spellOf(line), { kind }, hunter, lookup);
  const names = (frames: FightFrame[]): string[] => {
    const d = new FxDirector();
    const out: string[] = [];
    d.onSpawn = (n) => out.push(n);
    for (const f of frames) d.step(f, [], 16, 1);
    return out;
  };
  const you = mate0('Toi', { me: true, cls: 'Chasseur' });
  const beast = mate0('Familier de Toi', { cls: 'Chasseur', pet: true, owner: 'Toi' });
  const party = (): Fighter[] => [
    { mate: beast, spec: { id: 'Chasseur', race: 'nain', gender: 'm', col: '#888888', look: { ...hunter.look, attack: 'melee' } }, home: 181, feet: 145, spells: [] },
    { mate: you, spec: { id: 'Chasseur', race: 'nain', gender: 'm', col: '#888888', look: hunter.look }, home: 168, feet: 140, spells: [] },
  ];
  /** What the choreography makes of a hunter's records (the pet is `pet:Toi`): every frame's flashes and links. */
  function play(records: CombatRecord[], until = 2000): { flashes: Flash[]; links: Link[] } {
    const choreo = new Choreo();
    const id = {};
    const p = party();
    let cursor = 0;
    const out = { flashes: [] as Flash[], links: [] as Link[] };
    for (let t = 0; t < until; t += 16) {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      const f = choreo.step({
        id, t, after: 0, party: p, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', you], ['pet:Toi', beast]]), foeUnits: new Map([['foe0', 0]]),
        hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
      });
      out.flashes.push(...f.flashes);
      out.links.push(...f.links);
    }
    return out;
  }
  const rec = (t: number, kind: CombatRecord['kind'], spell: number, to: string): CombatRecord => ({ t, kind, by: 'hero', to, spell, school: CONTENT.spells[spell].school }) as CombatRecord;

  it('Mend Pet has no beam: the Heal’s gold lands on the pet as the channel opens, and Renew’s shimmer is held on it', () => {
    const mend = lineFx('Mend Pet');
    expect(mend).toMatchObject({ family: 'stream', look: 'mend', hold: true });
    expect(names([{ ...empty(), flashes: [flash('impact', mend, 0.1, { th: 30 })] }])).toEqual([priestHeal.meta.name]);
    expect(lastingLoop(mend)[0]).toBe(renewLoop);
    const id = spellOf('Mend Pet').id;
    const made = play([rec(100, 'cast', id, 'pet:Toi'), rec(100, 'gain', id, 'pet:Toi'), rec(5100, 'fade', id, 'pet:Toi')]);
    expect(made.links).toEqual([]);
    expect(made.flashes.filter((f) => f.kind === 'impact' && f.fx.look === 'mend')).not.toHaveLength(0);
  });

  it('Bestial Wrath’s red skull is the pet’s alone, the magic release at the hands as it is cast', () => {
    const wrath = lineFx('Bestial Wrath');
    expect(wrath).toMatchObject({ family: 'buff', look: 'bestial' });
    expect(names([{ ...empty(), flashes: [flash('landing', wrath, 0.1, { th: 40 })] }])).toEqual([beastRage.meta.name]);
    expect(names([{ ...empty(), flashes: [flash('release', wrath, 0, { x: 120, y: 128 })] }])).toEqual([divineFavorCast.meta.name]);
    // The choreography lands one on the pet with the aura and none on the caster (the owner, 2026-11-25: played only on the pet).
    const id = spellOf('Bestial Wrath').id;
    const landings = play([rec(100, 'cast', id, 'pet:Toi'), rec(100, 'gain', id, 'pet:Toi')]).flashes.filter((f) => f.kind === 'landing' && f.fx.look === 'bestial');
    expect(new Set(landings.map((f) => f.id)).size).toBe(1);
  });

  it('Intimidation gathers the medium holy hands and lands the blessing of Might’s rune on the pet; its stun is the swirl every stun is, and the triggered spell keeps no look of its own', () => {
    const intimidation = lineFx('Intimidation');
    expect(intimidation).toMatchObject({ family: 'buff', look: 'might', hand: 'med' });
    expect(names([{ ...empty(), flashes: [flash('landing', intimidation, 0.1)] }])).toEqual([blessingRune.meta.name]);
    const triggered = spellFx(CONTENT.spells[24394], { kind: 'gain' }, hunter, lookup);
    expect(triggered.look).toBeUndefined();
    expect(triggered.hand).toBeUndefined();
    expect(lastingLoop(triggered)[0]).toBe(stunSwirl);
  });
});

describe('the hunter’s stings and marks play the client’s own effects', () => {
  const sting = (kind: 'serpent' | 'scorpid' | 'wyvern', school: School = 'nature'): SpellFx => fxOf('shot', school, { flightMs: 150, heavy: true, shape: 'arrow', sting: kind });
  const hunters = (id: string, mate: Mate): Fighter => ({ mate, spec: { id, race: 'orc', gender: 'm', col: '#888888', look: { armor: 'mail', head: 'none', trim: '#888888', attack: 'shoot', school: 'physical' }, weapon: 'bow' }, home: 168, feet: 140, spells: [] });

  it('a sting flies its own missile and lands its own burst: the poison one and Serpent Sting’s cloud, the scorpid one for the other two, which land nothing at the chest', () => {
    for (const [kind, missile, landing] of [['serpent', 'Sting (missile)', ['Bestow disease (landing)']], ['scorpid', 'Sting (missile)', []], ['wyvern', 'Sting (missile)', []]] as const) {
      const names = run([{ ...empty(), bolts: [bolt(sting(kind), 0.3)] }, empty()]);
      expect(names, kind).toEqual([missile, ...landing]);
    }
    // The scorpid one flies in its own tones: not the poison's lime.
    const d = new FxDirector();
    d.onSpawn = () => {};
    d.step({ ...empty(), bolts: [bolt(sting('scorpid'), 0.3)] }, [], 16, 1);
    const flying = [...(d as unknown as { flights: Map<string, { fx: { options: Record<string, unknown> } }> }).flights.values()][0];
    expect(flying.fx.options.kind).toBe('scorpid');
    // A plain arrow of an ability is untouched.
    expect(run([{ ...empty(), bolts: [bolt(fxOf('shot', 'physical', { shape: 'arrow', heavy: true, flightMs: 150 }), 0.3)] }, empty()])).toEqual(['Arrow', 'Shot hit']);
  });

  it('Serpent Sting’s poison holds its cloud and Wyvern Sting’s sleep its Zs while the auras last; Scorpid Sting holds nothing', () => {
    const lasting = (fx: SpellFx): string[] => run(Array.from({ length: 20 }, () => ({ ...empty(), auras: [{ x: 216, feet: 144, fx, id: 7 }] })));
    expect(lasting(sting('serpent'))).toEqual(['Bestow disease (lasting)']);
    expect(lasting(sting('wyvern'))).toEqual(['Sleep, lasting']);
    expect(holdsAura(sting('serpent')) && holdsAura(sting('wyvern'))).toBe(true);
    expect(holdsAura(sting('scorpid'))).toBe(false);
  });

  it('Scorpid Sting gathers violet on the feet as its aura lands; Counterattack closes its rings on the feet and holds the slowed ground', () => {
    expect(run([{ ...empty(), flashes: [flash('landing', sting('scorpid'), 0.1)] }])).toEqual(['Corruption (violet gathering at the feet)']);
    const counter = fxOf('slash', 'physical', { flightMs: 0, heavy: true, blow: 'counter', slows: true });
    expect(run([{ ...empty(), flashes: [flash('impact', counter, 0.1)] }])).toEqual(['Slowing strike (rings at the feet)']);
    expect(lastingLoop(counter)[0]).toBe(slowGround);
    expect(holdsAura(counter)).toBe(true);
  });

  it('Hunter’s Mark closes three sights on the chest, then holds the arrow over the head', () => {
    const mark = fxOf('afflict', 'arcane', { mark: 'sigil' });
    expect(run([{ ...empty(), flashes: [flash('release', mark, 0, { x: 120, y: 128, tx: 216, tfeet: 144 })] }])).toEqual(['Hunter\'s Mark (landing)']);
    expect(lastingLoop(mark)[0]).toBe(huntersMarkLoop);
  });

  it('the choreography flies a sting from its cast (the shots’ rule for a shot that deals nothing), and only one missile for it', () => {
    const spellId = (name: string): number => CONTENT.classSpells.Chasseur.lines.find((l) => l.line === name)!.ranks[0].id;
    for (const [name, kind] of [['Serpent Sting', 'serpent'], ['Scorpid Sting', 'scorpid'], ['Wyvern Sting', 'wyvern']] as const) {
      const choreo = new Choreo();
      const id = {};
      const hero = mate0('Toi', { me: true });
      const records = [{ t: 100, kind: 'cast', by: 'hero', to: 'foe0', spell: spellId(name), school: 'nature' }, { t: 100, kind: 'gain', by: 'hero', to: 'foe0', spell: spellId(name), school: 'nature' }] as CombatRecord[];
      const seen = new Set<number>();
      let sting: string | undefined;
      let cursor = 0;
      for (let t = 0; t < 1200; t += 16) {
        const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
        cursor += fresh.length;
        const f = choreo.step({
          id, t, after: 0, party: [hunters('Chasseur', hero)], foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
          hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
        });
        for (const b of f.bolts) {
          seen.add(b.id);
          sting = b.fx.sting;
        }
      }
      expect(seen.size, name).toBe(1);
      expect(sting, name).toBe(kind);
    }
  });
});

/* ---------- the hunter's shots, from the client's own missiles and impacts ---------- */

describe('the hunter’s shots play the client’s own missiles and impacts', () => {
  const hunter = { look: { armor: 'mail', head: 'none', trim: '#888', attack: 'shoot', school: 'physical' } as ClassLook, id: 'Chasseur' };
  const lookup = (id: number) => CONTENT.spells[id];
  const lineId = (line: string): number => CONTENT.classSpells.Chasseur.lines.find((l) => l.line === line)!.ranks[0].id;
  const lineFx = (line: string): SpellFx => spellFx(CONTENT.spells[lineId(line)], { kind: 'cast' }, hunter, lookup);
  /** The names and options of what a director starts for the frames. */
  function started(frames: FightFrame[]): Array<{ name: string; o: Record<string, unknown> }> {
    const d = new FxDirector();
    const out: Array<{ name: string; o: Record<string, unknown> }> = [];
    const orig = d.spawn.bind(d);
    d.spawn = (mod, o, one, life) => (out.push({ name: mod.meta.name, o }), orig(mod, o, one, life));
    for (const f of frames) d.step(f, [], 16, 1);
    return out;
  }
  const fly = (fx: SpellFx): FightFrame[] => [{ ...empty(), bolts: [bolt(fx, 0.2)] }, { ...empty(), bolts: [bolt(fx, 0.7)] }, empty()];

  it('the lines say their look: the arcane lights for every arcane shot and Aimed Shot, Multi-Shot’s gold, the pale blue, Scatter Shot’s fireball, Volley’s arrows', () => {
    for (const line of ['Arcane Shot', 'Concussive Shot', 'Aimed Shot']) expect(lineFx(line), line).toMatchObject({ family: 'shot', look: 'arcaneshot' });
    expect(lineFx('Multi-Shot')).toMatchObject({ family: 'shot', look: 'multishot' });
    expect(lineFx('Tranquilizing Shot')).toMatchObject({ family: 'shot', look: 'blindingshot' });
    expect(lineFx('Scatter Shot')).toMatchObject({ family: 'shot', look: 'scatter', hold: true, mark: 'confused' });
    expect(lineFx('Volley')).toMatchObject({ family: 'rain', look: 'volley', heavy: true });
    // The slow of Concussive Shot holds the daze; Arcane Shot and Aimed Shot hold nothing.
    expect(lineFx('Concussive Shot')).toMatchObject({ hold: true, mark: 'daze' });
    for (const line of ['Arcane Shot', 'Aimed Shot', 'Multi-Shot']) expect(lineFx(line).hold, line).toBeUndefined();
    // Every rank, and the monsters' arcane Multi-Shot (by name), say the same; the white shot, a sting and a monster's Shoot keep the arrow trailing their school.
    for (const s of Object.values(CONTENT.spells).filter((x) => x.name === 'Multi-Shot' && x.dmgClass === 'ranged')) expect(spellFx(s, { kind: 'hit' }, hunter, lookup).look, String(s.id)).toBe('multishot');
    for (const s of Object.values(CONTENT.spells).filter((x) => x.name === 'Arcane Shot')) expect(spellFx(s, { kind: 'hit' }, hunter, lookup).look, String(s.id)).toBe('arcaneshot');
    expect(spellFx(undefined, { kind: 'hit' }, hunter, lookup).look).toBeUndefined();
    expect(lineFx('Serpent Sting').look).toBeUndefined();
    // Only an arcane shot that slows daze: the monsters' Concussive Shots do too, a frost shot's slow or a poison's keeps nothing held.
    for (const s of Object.values(CONTENT.spells).filter((x) => x.name === 'Concussive Shot')) expect(spellFx(s, { kind: 'cast' }, hunter, lookup).mark, String(s.id)).toBe('daze');
    for (const n of ['Frost Shot', 'Slowing Poison']) expect(spellFx(Object.values(CONTENT.spells).find((x) => x.name === n && x.dmgClass === 'ranged')!, { kind: 'cast' }, undefined, lookup).mark, n).toBeUndefined();
    const shoot = Object.values(CONTENT.spells).find((s) => s.name === 'Shoot' && s.dmgClass === 'ranged')!;
    expect(spellFx(shoot, { kind: 'hit' }, undefined, lookup).look).toBeUndefined();
  });

  it('a shot flies the ammo in its lights at its own speed and lands its own impact after the arrow’s thud', () => {
    for (const [look, flies, lands] of [
      ['arcaneshot', 'Arcane shot (client)', 'Arcane hit (Arcane Explosion)'],
      ['multishot', 'Multi-Shot (client)', 'Multi-Shot hit (client)'],
      ['blindingshot', 'Tranquilizing Shot (client)', 'Tranquilizing Shot hit (client)'],
    ] as const) {
      const [flight, thud, hit] = started(fly(fxOf('shot', 'arcane', { shape: 'arrow', heavy: true, flightMs: 400, look })));
      expect(flight, look).toMatchObject({ name: flies, o: { shape: 'arrow' } });
      expect(typeof flight.o.speed, 'the wake falls behind at the flight’s own speed').toBe('number');
      expect(thud.name).toBe('Shot hit');
      expect(thud.o.burst, 'the client has no school burst of its own on the arrow').toBe(0);
      expect(hit.name, look).toBe(lands);
    }
    // The arcane circle lands on the chest as a body-high effect; a gun's slug carries the same lights.
    expect(started(fly(fxOf('shot', 'arcane', { shape: 'arrow', flightMs: 400, look: 'arcaneshot' })))[2].o).toMatchObject({ x: 212, y: 144, h: 28 });
    expect(started(fly(fxOf('shot', 'arcane', { shape: 'bullet', flightMs: 400, look: 'arcaneshot' })))[0].o.shape).toBe('bullet');
    // A shot with no look still flies the arrow of its school.
    expect(started(fly(fxOf('shot', 'physical', { shape: 'arrow', heavy: true, flightMs: 150 }))).map((x) => x.name)).toEqual(['Arrow', 'Shot hit']);
  });

  it('Scatter Shot throws the client’s fireball and lands its fire blast, with no arrow’s thud', () => {
    expect(started(fly(lineFx('Scatter Shot'))).map((x) => x.name)).toEqual(['Fireball (client)', 'Fire blast impact (client)']);
  });

  it('the daze and the confusion are the client’s head states, held from the aura’s gain to its fade', () => {
    expect(lastingLoop(lineFx('Concussive Shot'))[0]).toBe(dazeLoop);
    expect(lastingLoop(lineFx('Scatter Shot'))[0]).toBe(confusedLoop);
  });

  it('Volley is a channel of arrows over the area; another heavy rain keeps the library’s', () => {
    expect(started([{ ...empty(), areas: [area(lineFx('Volley'), { held: true })] }])[0].name).toBe('Volley (client)');
    expect(started([{ ...empty(), areas: [area(fxOf('rain', 'physical', { heavy: true }), { held: true })] }])[0].name).toBe('Rain (area channel)');
  });
});

describe('the choreography flies the hunter’s shots at their speed', () => {
  const hero = mate0('Toi', { me: true });
  const hunter = (): Fighter => ({ mate: hero, spec: { id: 'Chasseur', race: 'orc', gender: 'm', col: '#888888', look: { armor: 'mail', head: 'none', trim: '#888888', attack: 'shoot', school: 'physical' } }, home: 168, feet: 140, spells: [] });
  const spellId = (line: string): number => CONTENT.classSpells.Chasseur.lines.find((l) => l.line === line)!.ranks[0].id;
  /** The frames (every 16 ms) the records make, with their time. */
  function framesOf(records: CombatRecord[], until = 3000): Array<{ t: number; f: FightFrame }> {
    const choreo = new Choreo();
    const id = {};
    const party = [hunter()];
    let cursor = 0;
    const out: Array<{ t: number; f: FightFrame }> = [];
    for (let t = 0; t < until; t += 16) {
      const fresh = records.filter((r, i) => i >= cursor && r.t <= t);
      cursor += fresh.length;
      out.push({
        t,
        f: choreo.step({
          id, t, after: 0, party, foes: [[216, 144]], records: fresh, seq: cursor, units: new Map([['hero', hero]]), foeUnits: new Map([['foe0', 0]]),
          hp: () => ({ hp: 100, max: 100 }), spell: (n) => CONTENT.spells[n], slotOf: () => null, leeroy: null, afk: null, big: false,
        }),
      });
    }
    return out;
  }
  const rec = (t: number, kind: CombatRecord['kind'], spell: number, school: string): CombatRecord => ({ t, kind, by: 'hero', to: 'foe0', spell, school, amount: kind === 'hit' ? 40 : undefined }) as CombatRecord;
  /** The fight time a missile is first and last seen. */
  const seen = (frames: ReturnType<typeof framesOf>): [number, number] => {
    const ts = frames.filter((x) => x.f.bolts.length).map((x) => x.t);
    return [ts[0], ts[ts.length - 1]];
  };

  it('Arcane Shot flies its distance at 40 yd/s, longer than the white shot’s lag; Multi-Shot at 30', () => {
    const arcane = seen(framesOf([rec(100, 'cast', spellId('Arcane Shot'), 'arcane'), rec(100, 'hit', spellId('Arcane Shot'), 'arcane')]));
    const multi = seen(framesOf([rec(100, 'cast', spellId('Multi-Shot'), 'physical'), rec(100, 'hit', spellId('Multi-Shot'), 'physical')]));
    const white = seen(framesOf([{ t: 100, kind: 'hit', by: 'hero', to: 'foe0', spell: 0, school: 'physical', amount: 20 } as CombatRecord]));
    expect(arcane[1] - arcane[0]).toBeGreaterThan(white[1] - white[0]);
    expect(multi[1] - multi[0]).toBeGreaterThan(arcane[1] - arcane[0]);
  });

  it('a shot that deals nothing (Concussive Shot, Tranquilizing Shot) still flies, and what it holds begins as it lands', () => {
    for (const line of ['Concussive Shot', 'Tranquilizing Shot']) {
      const id = spellId(line);
      const frames = framesOf([rec(100, 'cast', id, 'arcane'), rec(100, 'gain', id, 'arcane')], 2500);
      const [from, to] = seen(frames);
      expect(to - from, line).toBeGreaterThan(200);
      if (line === 'Concussive Shot') {
        const daze = frames.find((x) => (x.f.auras ?? []).length)!;
        expect(daze.t, 'the stars wait for the arrow').toBeGreaterThanOrEqual(to - 60);
      }
    }
  });
});
