import type { Content } from '../content/types.ts';
import { art, spellIcon } from '../assets/index.ts';
import { barSlots } from '../sim/bar.ts';
import { CONFIG } from '../sim/config.ts';
import { classTabs } from '../sim/talents.ts';
import type { TipId } from '../save/sanitize/tips.ts';
import { pc } from './help-text.ts';
import type { App } from './types.ts';

/*
 * The tutorial tips' texts (issue #161): what the modal (ui/tip-modal.ts), the chat line and the window hint (ui/tip-hints.ts) say, and what
 * Aide › « Conseils » lists again. Written like ui/help-text.ts: French, no digit typed (a figure is read from CONFIG or the world;
 * tests/unit/help.test.ts reads this source too), a window and its key named as the game writes them, Classic's names left in English.
 * A tip says what the hero does by himself, in a neutral tense: the moment may have passed during an absence.
 */

export interface TipText {
  title: string;
  body: string;
  /** The one key term of the body lit in gold (a modal's: it must occur in the body). */
  gold?: string;
  /** A modal's picture, the client's own (a URL the game already serves). */
  icon?: (app: App) => string;
}

/** Every tip's text (a hint's title is its window's name, its body what to do with one control). The content is read for the figures that come from the world. */
export function tipTexts(_c: Content): Record<TipId, TipText> {
  const G = CONFIG.guild;
  const max = CONFIG.levels.max;
  return {
    combat: {
      title: 'Le combat',
      gold: 'barre d’action',
      body: 'Ton héros se bat tout seul : il lance les sorts de sa barre d’action dans l’ordre, le premier qu’il peut lancer.\nLe butin attend ensuite dans sa fenêtre ; la règle « Ramassage » se règle dans Aventure (A).',
      icon: (app) => spellIcon(barSlots(app.game.content, app.game.player.cls, app.game.player.role, app.game.player.level)[0].spell),
    },
    death: {
      title: 'La mort',
      gold: 'usure',
      body: `« Libérer l’esprit » renvoie au corps, sauf rez d’un soigneur ; « Récapitulatif » : derniers coups.\nL’équipement s’use de ${pc(CONFIG.wear.death)} : c’est l’usure, réparée en ville.`,
      icon: () => art('durabilityFigure').url,
    },
    talents: {
      title: 'Les talents',
      gold: 'Talents (N)',
      body: 'Tes talents sont débloqués : à partir de ce niveau, chaque niveau te donne un point à placer.\nOuvre Talents (N), clique sur un talent pour y mettre un point, puis « Apprendre » pour valider.\nL’entraîneur de la ville te les fait reprendre contre de l’or.',
      icon: (app) => {
        const tab = classTabs(app.game.content, app.game.player.cls)[0];
        if (!tab) throw new Error(`The class "${app.game.player.cls}" has no talent tree`);
        return spellIcon({ icon: tab.icon });
      },
    },
    quests: {
      title: 'Les quêtes',
      body: 'Des donneurs de quête attendent le groupe sur la route. Le journal de quêtes (L) les range, et le suivi, à droite, montre l’objectif en cours.',
    },
    town: {
      title: 'La ville',
      body: 'Chaque nuit à l’auberge, ton héros refait son stock, répare et s’entraîne tout seul. La fenêtre de la ville ne s’ouvre que si quelque chose attend ton avis.',
    },
    group: {
      title: 'Les groupes',
      body: 'Un aventurier t’invite : ta règle d’invitation, dans Aventure (A), répond pour toi. Pour exclure quelqu’un, clic droit sur son cadre de groupe.',
    },
    bagFull: {
      title: 'Le sac plein',
      body: 'Ton sac est plein. Vends en clic droit pendant que l’aubergiste est ouvert, ou agrandis-le avec un sac des « Fournitures ». « Rentrer quand le sac est plein » (Aventure) renvoie le groupe en ville.',
    },
    profession: {
      title: 'Les métiers',
      body: 'Les gisements et les plantes sont des étapes de la route. Les recettes se fabriquent en ville, la nuit : Fabrication (T).',
    },
    dungeon: {
      title: 'Les donjons',
      body: 'Dans un donjon, un objet à jet se joue en Besoin, Cupidité ou Passer. Un Besoin sur un objet que ta classe ne peut pas porter coûte de la réputation de recherche de groupe.',
    },
    cap: {
      title: `Le niveau ${max}`,
      body: 'Le jeu continue : la Tenue de donjon se complète dans les donjons, chaque zone a sa faction, les rares se collectionnent, et la guilde peut tenter le raid de la semaine.',
    },
    'hint.wSpell': {
      title: 'Livre de sorts (K)',
      body: 'Fais glisser un sort sur la barre d’action pour le placer ; son numéro dit sa case. La barre se lance dans l’ordre.',
    },
    'hint.wGuild': {
      title: 'Guilde (O)',
      body: `Deux maîtrises : JcE et JcJ. « Évaluer » révèle la JcE, ${G.audit.slots} membres à la fois ; la JcJ, en combattant des joueurs avec eux.`,
    },
    'hint.wTalent': {
      title: 'Talents (N)',
      body: 'Clic gauche pour placer un point, clic droit pour le reprendre, puis « Apprendre » pour valider.',
    },
    'hint.wLfg': {
      title: 'Recherche de groupe (I)',
      body: `Un donjon s’ouvre ${CONFIG.queue.lockMargin} niveaux avant son minimum. Cherche un donjon au hasard, ou choisis les tiens.`,
    },
    'hint.wAdv': {
      title: 'Aventure (A)',
      body: 'Tes règles pour le butin, les invitations et la route. L’onglet « Butin » garde l’historique.',
    },
    'hint.wQuest': {
      title: 'Quêtes (L)',
      body: 'Les objectifs tombent aux étapes de la route. Le suivi, à droite, les suit pour toi.',
    },
    'hint.wMap': {
      title: 'Carte du monde (M)',
      body: 'Choisis une zone, puis clique un de ses maîtres de vol sur la carte pour y envoyer ton héros.',
    },
    'hint.wMap.auto': {
      title: 'Carte du monde (M)',
      body: 'Conseil : avec « Voyager automatiquement vers la meilleure zone », ton héros part de lui-même là où ses quêtes rapportent le plus.',
    },
    'hint.wTrade': {
      title: 'Fabrication (T)',
      body: 'Choisis une recette et fabrique-la ; les matériaux viennent des gisements et des plantes de la route.',
    },
    'hint.wPet': {
      title: 'Familier',
      body: 'Apprivoise une bête de la zone et gère tes familiers. Rouvre cette fenêtre d’un clic sur le cadre du familier.',
    },
  };
}
