import { tr } from '../i18n/index.ts';
import { racialRows } from './racial-rows.ts';
import { art, classIcon, crest, factionIcon, raceFace, im, spellIcon, uiIcon } from '../assets/index.ts';
import { glueSceneOf } from '../assets/sheets.ts';
import { classColor } from '../content/index.ts';
import { nameTaken } from '../save/roster.ts';
import type { RosterV5 } from '../save/schema.ts';
import type { Content, RaceDef } from '../content/types.ts';
import { heroSpec, starterEquipment } from '../render/actor.ts';
import { GlueScene } from '../render/glue-scene.ts';
import { GlueShowcase } from '../render/glue-showcase.ts';
import { H, W } from '../render/pixel.ts';
import { barSlots } from '../sim/bar.ts';
import { CONFIG } from '../sim/config.ts';
import {
  canPlay, className, classRoles, factionOf, playableClasses, raceById, raceName, racesFor, randomName, soloStyle, startOutfit, validName, type HeroChoice,
} from '../sim/hero.ts';
import type { ClassId, Gender, Role } from '../sim/types.ts';
import { GENDERS, ROLES } from '../sim/types.ts';
import { bindBars, frameArt, scrollPart, setFramed, syncBars } from './frame.ts';
import { glueLanguage } from './language.ts';
import { $, esc, frameImg, link, RL } from './kit.ts';

/*
 * The character creation screen (race, gender, class, name), laid out like the client's: a column of races per faction, the
 * gender and the classes below them. It stands on the character select's stage (GlueScene: the picked race's glue scene and
 * the hero in their starting outfit, the arrows turning them) and is all glue pictures too (ui/skin.ts): the info panel,
 * the glue tooltip's border, the edit box, the panel and big buttons. The first visit lands on it; later it opens from the
 * character select's « Créer un personnage », with a « Retour » (and Escape) back there. The hero is made once it resolves.
 */

const GENDER_LABEL: Record<Gender, string> = { m: tr('Homme'), f: tr('Femme') };
const GENDER_ICON: Record<Gender, string> = { m: 'male', f: 'female' };

const SOLO_TEXT: Record<Role, string> = {
  heal: tr('se soigne entre deux coups'),
  tank: tr('encaisse les coups sans broncher'),
  dps: tr('abat les monstres plus vite'),
};

const reduced = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** Most height a race banner may take in the left panel, above the gender buttons. */
const BANNER_MAX_H = 216;

/**
 * One column of races on the side's banner (the client's, a slot per race of the side): each face in its slot of the
 * banner and the name beside it.
 */
function raceColumn(races: readonly RaceDef[], bannerId: string): string {
  const button = (r: RaceDef, style: string) =>
    `<button class="crace" data-race="${esc(r.id)}" role="radio"${style}><i class="cface"><img alt=""></i><span>${esc(r.name)}</span></button>`;
  const banner = art(bannerId);
  if (banner.slots.length < races.length) throw new Error(`The banner "${bannerId}" has ${banner.slots.length} slots for ${races.length} races`);
  // About 3 screen pixels per banner pixel, like the rest of the pixel art.
  const k = Math.min(3, BANNER_MAX_H / banner.height);
  const rows = races.map((r, i) => {
    const [x, y, w, h] = banner.slots[i];
    return button(r, ` style="left:${x * k}px;top:${y * k}px;height:${h * k}px;--face:${w * k}px;--gap:${(banner.width - x - w) * k + 2}px"`);
  });
  return `<div class="craces" style="height:${banner.height * k}px"><img class="cbanner" src="${banner.url}" alt="" style="width:${banner.width * k}px;height:${banner.height * k}px">${rows.join('')}</div>`;
}

/** The races: one column per side under its medallion. */
function raceList(content: Content): string {
  const columns = content.factions.map((f) => {
    const head = `<div class="cfh" title="${esc(f.name)}"><img src="${factionIcon(f.id)}" alt=""><span>${esc(f.name)}</span></div>`;
    return `<div class="cfac" data-faction="${esc(f.id)}">${head}${raceColumn(content.races.filter((r) => r.faction === f.id), `banner:${f.id}`)}</div>`;
  });
  return `<div class="cfacs" id="craces" role="radiogroup" aria-label="${tr`Race`}">${columns.join('')}</div>`;
}

/** A medallion: the client's picture filling it. */
const fill = (url: string) => `<img class="cico" src="${url}" alt="">`;

const medallion = (cls: ClassId): string => fill(classIcon(cls));

const genderMedallion = (g: Gender): string => fill(uiIcon(GENDER_ICON[g]));

/**
 * The creation screen: resolves with the hero chosen, or null for « Retour » (offered when `roster` has heroes: the select is
 * behind it). A name a hero of the roster already has is refused, as a realm's names are unique.
 */
export function showCreation(content: Content, roster: RosterV5): Promise<HeroChoice | null> {
  const classes = playableClasses(content);
  /** The class, or the race's first one when the race can't play it (the genre's pairs: no tauren mage). */
  const fit = (race: string, cls: ClassId): ClassId => (canPlay(content, race, cls) ? cls : (classes.find((c) => canPlay(content, race, c)) ?? cls));
  /** The class's default spec: what a class starts on (the first one, and each time the pick changes the class). */
  const defaultRole = (cls: ClassId): Role => soloStyle(classRoles(content, cls));
  const cls0 = fit(content.hero.defaultRace, content.hero.defaultClass);
  const state: { race: string; gender: Gender; cls: ClassId; role: Role } = { race: content.hero.defaultRace, gender: 'm', cls: cls0, role: defaultRole(cls0) };
  const root = document.createElement('div');
  root.className = 'glue create';
  root.id = 'create';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', tr('Création du personnage'));
  root.innerHTML = `<canvas id="cc" class="world" width="${W}" height="${H}"></canvas>
<div class="ctitle">${tr`Création du personnage`}</div>
<div class="cleft">${raceList(content)}<div class="mdiv"></div><div class="cgenders" role="radiogroup" aria-label="${tr`Sexe`}">${GENDERS.map(
    (g) => `<button class="ccls cgen" data-gender="${g}" role="radio" aria-label="${GENDER_LABEL[g]}"><span class="cmed">${genderMedallion(g)}</span><span class="cn">${GENDER_LABEL[g]}</span></button>`,
  ).join('')}</div><div class="mdiv"></div><div class="cclasses" id="cclasses" role="radiogroup" aria-label="${tr`Classe`}">${classes
    .map((c) => `<button class="ccls" data-cls="${esc(c)}" role="radio"><span class="cmed">${medallion(c)}</span><span class="cn">${esc(tr(c))}</span></button>`)
    .join('')}</div></div>
<div class="cspanel" id="ccPanel"></div>
<div class="cnamef"><div class="cnamer"><label class="llabel" for="cname">${tr`Nom`}</label><input class="geb" id="cname" maxlength="${CONFIG.heroName.max}" autocomplete="off" spellcheck="false" placeholder="${tr`${CONFIG.heroName.min} à ${CONFIG.heroName.max} lettres`}"><button class="cdice" id="cdice" title="${tr`Un nom au hasard`}" aria-label="${tr`Un nom au hasard`}">${im('need', 32)}</button></div><div class="cerr" id="cerr"></div></div>
${roster.chars.length ? '<button class="gbtn" id="cback">' + tr('Retour') + '</button>' : ''}<button class="gbig" id="cgo">${tr`Entrer dans le monde`}</button>
<button class="csrot l" id="ccRotL" aria-label="${tr`Tourner le personnage vers la gauche`}"></button>
<button class="csrot" id="ccRotR" aria-label="${tr`Tourner le personnage vers la droite`}"></button>`;
  glueLanguage(root);
  $('screen').appendChild(root);

  const sheet = frameArt('infoPanel');
  const panel = $('ccPanel');
  setFramed(panel, sheet, 'cspanel');
  panel.innerHTML = frameImg(sheet) + scrollPart('ccinfo', sheet.areas.inner, sheet.areas.bar, '<div id="cinfo" aria-live="polite"></div>');
  bindBars(panel);

  const scene = new GlueScene($<HTMLCanvasElement>('cc'));
  scene.setShowcase(new GlueShowcase());
  const input = $<HTMLInputElement>('cname');
  const heroLook = () => heroSpec(content, { cls: state.cls, race: state.race, gender: state.gender, equipment: starterEquipment(content, state.cls, state.race) });

  function info(): string {
    const race = raceById(content, state.race)!;
    const def = content.classes[state.cls].hero!;
    const col = classColor(content, state.cls);
    const roles = classRoles(content, state.cls);
    const specOf = (r: Role) => `${RL[r].n} (${def.specs[r]?.name ?? RL[r].n})`;
    // A role of the class is a choice (radio-like, a button); one it can't play stays greyed.
    const medal = (r: Role) =>
      roles.includes(r)
        ? `<button class="crole${r === state.role ? ' on' : ''}" data-role="${r}" role="radio" aria-checked="${r === state.role}" aria-label="${esc(specOf(r))}" title="${esc(specOf(r))}">${im(r === state.role ? RL[r].ic : RL[r].off, 32)}</button>`
        : `<span class="crole off" title="${tr`${RL[r].n} : impossible pour cette classe`}">${im(RL[r].off, 32)}</span>`;
    const fac = factionOf(content, race);
    const facIc = fac && crest(fac.id);
    const facLine = fac ? `<div class="cfacline">${facIc ? `<img src="${facIc}" alt="">` : ''}${esc(fac.name)}</div>` : '';
    const racials = racialRows(content, state.race);
    const racialLines = racials.length
      ? racials.map((r) => `<div class="cracial"><img class="px" src="${spellIcon(r)}" width="16" height="16" alt=""><span><b>${esc(r.name)}</b> · ${esc(r.text)}</span></div>`).join('')
      : '';
    return `<div class="cin">${esc(raceName(race, state.gender))}</div>${facLine}<div class="cdesc">${esc(race.desc)}</div>${racialLines}

<div class="mdiv"></div>
<div class="cin" style="color:${col}">${esc(className(content, state.cls, state.gender))}</div><div class="cdesc">${esc(def.desc)}</div>
<div class="crow"><span class="ck">${tr`Rôle`}</span><span class="croles" role="radiogroup" aria-label="${tr`Rôle`}">${ROLES.map(medal).join('')}</span></div>
<div class="crow"><span class="ck">${tr`Spé`}</span>${esc(specOf(state.role))}</div>
<div class="crow"><span class="ck">${tr`Armure`}</span>${esc(tr(def.armor))}</div>
<div class="crow"><span class="ck">${tr`En solo`}</span>${SOLO_TEXT[state.role]}</div>
<div class="crow" style="align-items:flex-start"><span class="ck">${tr`Départ`}</span><span>${startOutfit(content, state.cls, state.race).map(link).join('<br>')}</span></div>
<div class="crow"><span class="ck">${tr`Sorts`}</span>${barSlots(content, state.cls, state.role, 1).slice(0, 6).map((b) => `<span class="cab" title="${esc(b.line.fr)}"><img class="px" src="${spellIcon(b.spell)}" width="24" height="24" alt=""></span>`).join('')}</div>`;
  }

  function render(): void {
    root.querySelectorAll<HTMLElement>('.crace').forEach((b) => {
      const on = b.dataset.race === state.race;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
      b.querySelector<HTMLImageElement>('img')!.src = raceFace(b.dataset.race!, state.gender);
      b.querySelector('span')!.textContent = raceName(raceById(content, b.dataset.race!)!, state.gender);
    });
    root.querySelectorAll<HTMLElement>('.ccls[data-cls]').forEach((b) => {
      const c = b.dataset.cls!;
      const on = c === state.cls;
      const ok = canPlay(content, state.race, c);
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
      // A class the race can't play stays greyed, its tooltip naming the races that can.
      b.classList.toggle('no', !ok);
      b.setAttribute('aria-disabled', String(!ok));
      if (ok) b.removeAttribute('title');
      else b.title = tr`${className(content, c, state.gender)} : ${racesFor(content, c).map((r) => raceName(r, state.gender)).join(', ')} seulement`;
      b.style.setProperty('--cc', classColor(content, c));
      b.querySelector('.cn')!.textContent = className(content, c, state.gender);
    });
    root.querySelectorAll<HTMLElement>('.cgen').forEach((b) => {
      const on = b.dataset.gender === state.gender;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    $('cinfo').innerHTML = info();
    syncBars(panel);
    scene.show(glueSceneOf(state.race));
    scene.setHero(heroLook(), true);
  }

  function pick(change: () => void): void {
    const cls = state.cls;
    change();
    if (state.cls !== cls) state.role = defaultRole(state.cls);
    render();
    scene.pulse(classColor(content, state.cls), state.cls !== cls ? state.cls : undefined);
  }

  root.querySelectorAll<HTMLElement>('.crace').forEach(
    (b) =>
      (b.onclick = () =>
        pick(() => {
          state.race = b.dataset.race!;
          state.cls = fit(state.race, state.cls);
        })),
  );
  root.querySelectorAll<HTMLElement>('.ccls[data-cls]').forEach((b) => {
    b.onclick = () => {
      if (canPlay(content, state.race, b.dataset.cls!)) pick(() => (state.cls = b.dataset.cls!));
    };
  });
  // The role buttons are rebuilt with the info panel: one handler on the panel.
  $('cinfo').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.crole[data-role]');
    if (b) pick(() => (state.role = b.dataset.role as Role));
  });
  root.querySelectorAll<HTMLElement>('.cgen').forEach((b) => (b.onclick = () => pick(() => (state.gender = b.dataset.gender as Gender))));
  $('cdice').onclick = () => {
    input.value = randomName(content, Math.random);
    $('cerr').textContent = '';
  };
  input.addEventListener('input', () => ($('cerr').textContent = ''));
  $('ccRotL').onclick = () => scene.turn(-1);
  $('ccRotR').onclick = () => scene.turn(1);
  render();
  scene.start();

  return new Promise((resolve) => {
    let closing = false;
    const submit = () => {
      if (closing) return;
      const name = validName(input.value);
      if (!name) {
        $('cerr').textContent = input.value.trim()
          ? tr`Le nom doit faire ${CONFIG.heroName.min} à ${CONFIG.heroName.max} lettres, sans espace ni chiffre.`
          : tr('Donne un nom à ton personnage.');
        input.focus();
        return;
      }
      if (nameTaken(roster, name)) {
        $('cerr').textContent = tr('Un de tes personnages porte déjà ce nom.');
        input.focus();
        return;
      }
      input.value = name;
      closing = true;
      $<HTMLButtonElement>('cgo').disabled = true;
      const done = () => {
        scene.stop();
        document.removeEventListener('keydown', onKey);
        root.remove();
        resolve({ name, race: state.race, gender: state.gender, cls: state.cls, role: state.role });
      };
      if (reduced()) done();
      else root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-in' }).finished.then(done, done);
    };
    // « Retour »: back to the character select, nothing made.
    const back = () => {
      if (closing) return;
      closing = true;
      scene.stop();
      document.removeEventListener('keydown', onKey);
      root.remove();
      resolve(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && roster.chars.length) back();
    };
    document.addEventListener('keydown', onKey);
    if (roster.chars.length) $('cback').onclick = back;
    $('cgo').onclick = submit;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
  });
}
