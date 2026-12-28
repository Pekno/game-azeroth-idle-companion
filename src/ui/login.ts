import { tr } from '../i18n/index.ts';
import { GlueScene } from '../render/glue-scene.ts';
import { fxRng, H, W } from '../render/pixel.ts';
import { watchBoot } from './boot.ts';
import { glueLanguage } from './language.ts';
import { $, esc } from './kit.ts';
import { versionLine } from './version.ts';

/*
 * The client's front door, played on every page load: the Dark Portal's backdrop (the glue scene `mainmenu`, its fires and light
 * played by render/glue-ambient.ts), the logo, and, low over the portal's steps, the account fields (the client's tooltip
 * backdrop) in which the account name is typed letter by letter, then the password as stars, then « Connexion » pressed; then a
 * small dialog (« Connexion… », « Récupération de la liste des personnages », a thin bar) that is the boot's own progress, which
 * it replaces (ui/boot.ts watchBoot) until the world is in. Everything is the client's glue pictures (ui/skin.ts). A click or a
 * key jumps the typing to its end; the progress still waits for what is loading. A logout (ui/game-menu.ts) goes back to the character select without it.
 */

const reduced = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** The logo, the account form, the progress dialog and the small print, as HTML (the root's children). */
function markup(): string {
  return `<canvas id="loginScene" class="world" width="${W}" height="${H}"></canvas>
<div class="wlogo" aria-hidden="true"></div>
<div class="lform" id="loginFrame"><label class="llabel" for="loginUser">${tr`Nom du compte`}</label><div class="lfld" id="loginUser" aria-label="${tr`Nom du compte`}"></div><label class="llabel" for="loginPass">${tr`Mot de passe`}</label><div class="lfld" id="loginPass" aria-label="${tr`Mot de passe`}"></div></div>
<button class="gbtn lgo" id="loginGo" tabindex="-1">${tr`Connexion`}</button>
<div class="lremember"><span class="gcb on" id="loginRemember" role="checkbox" aria-checked="true" aria-label="${tr`Mémoriser le nom de compte`}"></span><span>${tr`Mémoriser le nom de compte`}</span></div>
<div class="lprog" id="loginProgress" hidden><p id="loginLine1"></p><p id="loginLine2"></p><div class="lpbar"><i id="loginBar"></i></div></div>
<div class="lversion" id="loginVersion">${esc(versionLine())}<br>${tr`Azeroth Idle Companion`}</div>`;
}

/**
 * Plays the login on the screen and resolves when it is over: the typing and the button first (skippable), then the progress
 * frame, which stays until `ready` resolves (the rest of the boot). A `ready` that rejects rejects this; the screen is gone either way.
 */
export async function playLogin(opts: { account: string; ready: Promise<unknown> }): Promise<void> {
  const root = document.createElement('div');
  root.className = 'glue login';
  root.id = 'login';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', tr('Connexion'));
  root.innerHTML = markup();
  glueLanguage(root);
  $('screen').appendChild(root);
  const go = $<HTMLButtonElement>('loginGo');
  const remember = $('loginRemember');
  remember.onclick = () => {
    const on = remember.classList.toggle('on');
    remember.setAttribute('aria-checked', String(on));
  };

  const scene = new GlueScene($<HTMLCanvasElement>('loginScene'));
  scene.show('mainmenu');
  scene.start();

  // A click or a key jumps the typing to its end.
  let skipped = reduced();
  const waiting = new Set<() => void>();
  const skip = () => {
    skipped = true;
    for (const w of waiting) w();
    waiting.clear();
  };
  const hold = (ms: number) =>
    new Promise<void>((resolve) => {
      if (skipped) return resolve();
      const t = setTimeout(() => {
        waiting.delete(done);
        resolve();
      }, ms);
      const done = () => {
        clearTimeout(t);
        resolve();
      };
      waiting.add(done);
    });
  root.addEventListener('pointerdown', skip);
  document.addEventListener('keydown', skip);

  const user = $('loginUser');
  const pass = $('loginPass');
  const type = async (box: HTMLElement, text: string, shown: (n: number) => string, ms: number) => {
    box.classList.add('cur');
    for (let i = 1; i <= text.length && !skipped; i++) {
      box.textContent = shown(i);
      // A hand's pace: now quick, now a pause, a longer one after a word.
      await hold(ms * (0.6 + fxRng.next() * 1.1) + (fxRng.next() < 0.12 ? ms * 2.5 : 0));
    }
    box.textContent = shown(text.length);
    box.classList.remove('cur');
  };
  const stars = '*'.repeat(8 + fxRng.int(3));
  try {
    user.classList.add('cur');
    await hold(700);
    await type(user, opts.account, (n) => opts.account.slice(0, n), 75);
    await hold(380);
    await type(pass, stars, (n) => stars.slice(0, n), 90);
    await hold(420);
    // « Connexion », pressed.
    go.classList.add('down');
    await hold(180);
    go.classList.remove('down');
    $('loginFrame').hidden = true;
    go.hidden = true;
    root.querySelector<HTMLElement>('.lremember')!.hidden = true;
    $('loginProgress').hidden = false;
    $('loginLine1').textContent = tr('Connexion…');
    const fill = $('loginBar');
    // The boot's bar is this one's now, over its 0.95 (the world and the heroes; the rest is the game's own).
    watchBoot((f) => (fill.style.width = `${Math.round(Math.min(1, f / 0.95) * 100)}%`));
    await hold(550);
    $('loginLine2').textContent = tr('Récupération de la liste des personnages');
    await opts.ready;
    fill.style.width = '100%';
    await hold(350);
  } finally {
    watchBoot(null);
    document.removeEventListener('keydown', skip);
    scene.stop();
    root.remove();
  }
}
