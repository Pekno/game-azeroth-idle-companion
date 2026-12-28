import { pl, tr } from '../i18n/index.ts';
import { dropdown, onPick } from './dropdown.ts';
import { foughtBosses } from '../sim/draws.ts';
import { art, im, type Art } from '../assets/index.ts';
import { zoneById } from '../content/index.ts';
import type { DungeonDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import { bandGs, bandMid, conOf, recommendedGs } from '../sim/levels.ts';
import { MAX_PLACES, queueable } from '../sim/guild.ts';
import { firstDungeonLevel, guildFloor, inQueue, isLocked, joins, type QueueDest, type QueueRequest } from '../sim/queue.ts';
import { fmtT, ROLE_NOUN } from '../sim/text.ts';
import { article } from '../sim/hero.ts';
import { specName } from '../sim/trainer.ts';
import { ROLES, type Role } from '../sim/types.ts';
import { uiSay } from './chat.ts';
import { frameClose, frameTitle, ringImg, scrollPart, wellButton } from './frame.ts';
import { $, artImg, at, cap, cbx, CON_COLOR, esc, imPx, FRAME_K, frameImg, gsColor, RL } from './kit.ts';
import { renderQueueIndicator } from './queue-indicator.ts';
import type { App } from './types.ts';
import { markMicro, renderWin } from './windows.ts';
import { capLine, starOf, wishLines } from './wishlist.ts';
import { raidList } from './raid.ts';
import { nightOn } from '../sim/bg/night.ts';
import { bgQueueBlock } from '../sim/bg/queue.ts';
import { bgBracketText, bgButton, bgGuildText, bgRows, type BgRow } from './bg-model.ts';

/*
 * "Donjons et raids" (I), on the client's « looking for more » frame (lfgFramed): roles, type, the random dungeon or the
 * dungeon list with level colors, who comes along, the search button; the raids on their own tab.
 */

export const queueRequest = (app: App): QueueRequest => ({
  roles: [...app.ui.roles],
  random: app.ui.type === 'random',
  dungeons: [...app.ui.sel],
});

/** Color of a dungeon line: the difficulty of its middle level for the hero, like zones on the world map. */
function levelColor(app: App, d: DungeonDef): string {
  if (isLocked(app.game, d)) return '#c84a3a';
  return CON_COLOR[conOf(app.game.player.level, bandMid(d))];
}

/** The seat the hero would take: their spec when it is ticked, else the first ticked role (tank, soigneur, DPS), else the spec (nothing ticked). */
function seatOf(app: App): Role {
  const g = app.game;
  const ticked = ROLES.filter((r) => app.ui.roles.has(r) && g.hero.roles.includes(r));
  return ticked.includes(g.hero.role) || !ticked.length ? g.hero.role : ticked[0];
}

/** The orange line over the panel when a ticked role is not the hero's spec: they will play it worse (seatGearScore, the run's off-spec rules). */
function offSpecNote(app: App): string {
  const g = app.game;
  const off = ROLES.filter((r) => app.ui.roles.has(r) && g.hero.roles.includes(r) && r !== g.hero.role);
  if (!off.length) return '';
  const tip = tr('Hors de ta spécialisation, ton équipement compte moins, le groupe meurt plus, et les inconnus peuvent t’inspecter, te blâmer et t’exclure.');
  return `<p class="foff" title="${esc(tip)}">${tr`Hors de ta spécialisation (${esc(specName(g, g.hero.role))}) : tu joueras moins bien en ${off.map((r) => ROLE_NOUN[r]).join(tr(' ou '))}.`}</p>`;
}

/** A dungeon's « Équipement conseillé » (a full green doll of its middle level), beside its levels. */
function gsTag(app: App, d: DungeonDef): string {
  const gs = app.game.seatGearScore(seatOf(app));
  const rec = bandGs(d);
  const tip = tr`Équipement conseillé : ${rec} (le tien : ${gs})${gs < CONFIG.gear.short * rec ? tr('. Loin en dessous : les inconnus refusent plus souvent, et le groupe meurt plus.') : gs < rec ? tr('. Un peu en dessous : le groupe meurt un peu plus.') : ''}`;
  return `<span class="dgs" style="color:${gsColor(gs, rec)}" title="${esc(tip)}">${rec}</span>`;
}

const reward = (ic: string, t: string) => `<div class="rw"><span class="ri">${im(ic, 16)}</span><span>${t}</span></div>`;

/** « à 20 ou 40 » : the raids' sizes. */
const raidSizes = (app: App): string => {
  const sizes = [...new Set(app.game.content.raids.map((r) => r.size))].sort((a, b) => a - b);
  return sizes.length ? sizes.join(tr(' ou ')) : '40';
};

/** A dungeon's or a raid's levels, « (17 - 26) » or « (60) ». */
const bandText = (d: { minLevel: number; maxLevel: number }): string => `(${d.minLevel}${d.maxLevel !== d.minLevel ? ` - ${d.maxLevel}` : ''})`;

/** Where its entrance is: the zone's name. */
const zoneName = (app: App, d: { zone?: string }): string | null => (d.zone ? (zoneById(app.game.content, d.zone)?.name ?? null) : null);

/** The battlegrounds' rows, the selected one lit, each with its bracket and its wait on a dimmed line. */
const bgSelected = (app: App, rows: BgRow[]): BgRow | undefined =>
  rows.find((r) => r.id === app.ui.bgSel) ?? rows.find((r) => bgQueueBlock(app.game, r.id) !== 'level') ?? rows[0];

function bgPanel(app: App): string {
  const rows = bgRows(app.game);
  const sel = bgSelected(app, rows);
  return rows
    .map((r) => `<div class="dr bgr${r === sel ? ' on' : ''}" data-bg="${esc(r.id)}" role="radio" aria-checked="${r === sel}"><span class="dnm">${esc(r.name)}<span class="dzn">${esc(r.sub)}</span></span><span class="bgl">${esc(r.levels)} · ${esc(r.teams)}</span></div>`)
    .join('');
}

function panel(app: App): string {
  const g = app.game;
  const ui = app.ui;
  // The weekly raids (ui/raid.ts): each playable one with its lock, its readiness and « Lancer le raid ».
  if (ui.cat === 'raid') return raidList(app);
  if (ui.cat === 'bg') return bgPanel(app);
  if (ui.type === 'random') {
    const gs = g.seatGearScore(seatOf(app));
    const rec = recommendedGs(g.player.level);
    return `${offSpecNote(app)}<div class="h" style="font-size:19px">${tr`Donjon aléatoire`}</div>${capLine(g)}<p style="margin:5px 0 4px;line-height:1.45">${tr`Un donjon adapté à ton niveau.${g.content.dungeons.every((d) => isLocked(g, d)) ? ` <span style="color:#ff9a7a">${tr`Ouvert au niveau ${firstDungeonLevel(g)}.`}</span>` : ''}`}</p><p class="fgs" title="${tr`Un équipement vert complet de ton niveau. Loin en dessous, les inconnus refusent plus souvent et le groupe meurt plus.`}">${tr`Équipement conseillé : ≈ ${rec} · le tien :`} <b style="color:${gsColor(gs, rec)}">${gs}</b></p>${wishFirst(app)}<div class="h" style="font-size:19px">${tr`Récompenses`}</div><p style="margin:4px 0 6px;font-size:13px">${tr`Pour chaque donjon aléatoire terminé :`}</p><div style="display:flex;gap:6px;flex-wrap:wrap">${reward('lootBag', tr('Butin des boss'))}</div>`;
  }
  const open = g.content.dungeons.filter((d) => !isLocked(g, d));
  const all = open.length > 0 && open.every((d) => ui.sel.has(d.id));
  const rows = ui.collapsed
    ? ''
    : g.content.dungeons
        .map((d, i) => {
          const lk = isLocked(g, d);
          const c = levelColor(app, d);
          // The instance's name, then its wing and its entrance zone on a small dimmed line; the tooltip says it all.
          const zn = zoneName(app, d);
          const wished = wishLines(g, d);
          const tip = tr`${d.name}${zn ? tr` · entrée : ${zn}` : ''} · ${foughtBosses(d)} boss${d.size && d.size !== 5 ? tr` · ${d.size} joueurs` : ''}${wished.length ? tr` · ta liste de souhaits : ${wished.join(' ; ')}` : ''}`;
          const base = d.wing && d.name.endsWith(` – ${d.wing}`) ? d.name.slice(0, -(d.wing.length + 3)) : d.name;
          // (A locked one says why there too: a lock alone left a tester asking.)
          const sub = [lk ? tr`Niveau ${d.minLevel - CONFIG.queue.lockMargin} requis` : '', d.wing, zn].filter(Boolean).join(' · ');
          return `<div class="dr${lk ? ' lk' : ''}" data-i="${i}" role="checkbox" aria-checked="${ui.sel.has(d.id)}" style="padding-left:24px" title="${esc(tip)}">${lk ? `<span class="cbx lk">${imPx('lfgLock')}</span>` : cbx(ui.sel.has(d.id))}<span style="width:12px">${starOf(g, d) ? imPx('raidStar') : ''}</span><span class="dnm" style="color:${c}">${esc(base)}${sub ? `<span class="dzn">${esc(sub)}</span>` : ''}</span><span style="color:${c};font-variant-numeric:tabular-nums">${bandText(d)}</span>${gsTag(app, d)}</div>`;
        })
        .join('');
  // The game's − / +.
  const foldBtn = `<button class="fold" id="wfcol" aria-label="${tr`Replier la liste`}">${artImg(art(ui.collapsed ? 'plusButton' : 'minusButton'))}</button>`;
  return `${offSpecNote(app)}${capLine(g)}<div class="dr" id="wfall" style="margin-bottom:3px">${foldBtn}${cbx(all)}<span style="color:var(--gold);font-weight:700">${tr`Donjons`}</span><span class="dgs dgsh" title="${tr`Équipement conseillé : un équipement vert complet du niveau du donjon`}">${tr`Équip.`}</span></div>${rows}<div style="font-size:12px;color:var(--muted);margin-top:6px">${tr`${imPx('raidStar')} objet de ta liste de souhaits · couleur selon ton niveau (${g.player.level}) · équipement conseillé à droite, le tien :`} <b style="color:var(--text)">${g.seatGearScore(seatOf(app))}</b></div>`;
}

/** The finder's role buttons: the client's 16-px role icons at 2×. */
function roleButtons(app: App): string {
  const g = app.game;
  const ui = app.ui;
  const who = esc(`${article(g.hero.gender)} ${g.hero.clsName.toLowerCase()}`);
  const rs = 32;
  return ROLES.map((r) => {
    if (!g.hero.roles.includes(r)) {
      return `<button class="role no" data-r="${r}" aria-label="${tr`${RL[r].n} (impossible pour ${who})`}" aria-disabled="true" title="${tr`${cap(who)} ne peut pas être ${RL[r].n.toLowerCase()}`}">${im(RL[r].off, rs)}</button>`;
    }
    const o = ui.roles.has(r);
    return `<button class="role${o ? ' on' : ''}" data-r="${r}" aria-label="${RL[r].n}" aria-pressed="${o}">${im(o ? RL[r].ic : RL[r].off, rs)}<span class="ck">${o ? imPx('lfgCheck') : ''}</span></button>`;
  }).join('');
}

const typeSelect = (app: App): string =>
  dropdown({ id: 'ftype', value: app.ui.type, ariaLabel: tr('Type'), options: [{ value: 'random', label: tr('Donjon aléatoire') }, { value: 'specific', label: tr('Donjons spécifiques') }] });

/**
 * Who comes along (Phase E): « Places de guilde : 2/4 », the companion, and the guild members who will take the other
 * places: those free now (online, not in a dungeon of their own) and of a level for the queue (queue.ts guildFloor) with a dungeon not under theirs (joins),
 * « dont 2 en donjon » for the members online but busy; before the guild, the recruits stay in the zone and the finder
 * fills every slot.
 */
function guildLine(app: App): string {
  const g = app.game;
  const p = g.player;
  if (!p.guild.founded) {
    const c = g.companion();
    return tr`${c ? tr`${esc(c.name)} reste en zone : une recrue ne vient pas en donjon avant la charte. ` : ''}Fonde ta guilde (au registre, en ville) pour emmener tes membres à la place des inconnus.`;
  }
  const places = p.guild.places;
  const req = queueRequest(app);
  const list = g.content.dungeons.filter((d) => req.dungeons.includes(d.id) && !isLocked(g, d));
  const dest: QueueDest = req.random ? { random: true } : { random: false, list };
  const floor = guildFloor(g, dest);
  const cm = g.companion() && g.member(p.companion!) ? g.companion() : null;
  const comp = cm && joins(g, cm, dest, floor) ? cm.name : null;
  const others = g.members.filter((m) => m.name !== p.companion);
  const on = others.filter((m) => m.online).length;
  const busy = others.filter((m) => m.online && m.busy).length;
  const ready = others.filter((m) => joins(g, m, dest, floor)).length;
  const n = Math.min(ready, places - (comp ? 1 : 0));
  const tip = tr`Les membres de « ${p.guild.name} » qui viennent avec toi en donjon, à la place des inconnus : le compagnon d’abord, puis ceux en ligne et libres, les plus proches de ton niveau d’abord (pas plus de ${CONFIG.guild.levelBehind} niveaux sous le tien en donjon aléatoire), selon les rôles. Plus haut que toi, ils partagent l’XP du donjon par niveau ; un donjon dont tous les monstres sont gris pour eux ne les intéresse pas. Plus de places au registre, en ville.`;
  const away = cm && !comp ? `${esc(cm.name)} ${cm.busy ? tr`est en donjon (${esc(cm.busy.what)})` : !cm.online ? tr('est hors ligne') : queueable(cm, floor) ? tr('n’a plus rien à gagner dans ta file : ses monstres sont gris à son niveau') : tr('n’a pas le niveau de ta file')}. ` : '';
  const busyText = busy ? tr`, dont ${busy} en donjon` : '';
  return (
    `<span title="${esc(tip)}">${tr`Places de guilde :`} <b>${places}/${MAX_PLACES}</b>.</span> ` +
    `${comp ? tr`${esc(comp)} vient avec toi. ` : away}` +
    (n > 0
      ? tr`Jusqu’à ${n} membre${pl(n)} de « ${esc(p.guild.name)} » rejoindr${n > 1 ? tr('ont') : 'a'} ta file, selon les rôles (${on} en ligne${busyText}).`
      : on
        ? ready
          ? tr('Plus de place pour les autres membres en ligne.')
          : tr`Aucun autre membre libre à ton niveau (${on} en ligne${busyText}).`
        : tr('Aucun autre membre de ta guilde en ligne.'))
  );
}

const autoAccept = (app: App): string => `<div class="dr" data-opt="auto">${cbx(app.game.settings.autoAccept)}<span>${tr`Accepter automatiquement les propositions`}</span></div>`;

/**
 * « Préférer ma liste de souhaits » (settings.wishFirst), for the random dungeon: among the dungeons of the hero's level,
 * one that drops a wished item, when there is one.
 */
function wishFirst(app: App): string {
  const g = app.game;
  const n = g.player.wishlist.length;
  const hits = g.content.dungeons.filter((d) => !isLocked(g, d) && g.player.level <= d.maxLevel + CONFIG.queue.randomMaxMargin && starOf(g, d)).length;
  const note = !n ? tr('Ta liste de souhaits est vide : marque un objet d’une étoile (fiche du personnage, sac, jets de butin).') : hits ? tr`${n} objet${pl(n)} sur ta liste : ${hits} donjon${pl(hits)} de ton niveau en font tomber.` : tr`${n} objet${pl(n)} sur ta liste, mais aucun donjon de ton niveau n’en fait tomber.`;
  return `<div class="dr" data-opt="wishFirst" title="${esc(tr('Le donjon aléatoire sera l’un de ceux qui font tomber un objet de ta liste de souhaits, quand il y en a un à ton niveau.'))}">${cbx(g.settings.wishFirst)}<span>${tr`Préférer ma liste de souhaits`}</span></div><p class="fwish">${esc(note)}</p>`;
}

const findLabel = (app: App): string => {
  const g = app.game;
  return inQueue(g) ? tr('Quitter la file') : g.player.deserterMs > 0 ? tr`Déserteur : ${fmtT(g.player.deserterMs)}` : tr('Rechercher un groupe');
};

/* ---------- the game's « looking for more » frame ---------- */

/**
 * The finder on the game's frame: the queue eye in the ring, the roles and the type on the band under the title, the
 * panel (random dungeon or the dungeon list) on the black, who comes along under it, « accepter automatiquement » on
 * the strip, the search and close buttons in the wells, and the two kinds of search as the game's tabs under the frame.
 */
export function lfgFramed(app: App, f: Art): string {
  const A = f.areas;
  const raid = app.ui.cat === 'raid';
  const bg = app.ui.cat === 'bg';
  const sel = bg ? bgSelected(app, bgRows(app.game)) : undefined;
  const bgBtn = sel ? bgButton(app.game, sel.id) : null;
  const eye = art('lfgPortrait');
  const tab = (c: 'dj' | 'raid' | 'bg', label: string) => `<button class="cat ftab${app.ui.cat === c ? ' on' : ''}" data-c="${c}">${label}</button>`;
  const head = bg
    ? `<div class="lhead raid"><div class="h" style="font-size:19px">${tr`Champs de bataille`}</div>${esc(bgBracketText(app.game, sel?.id))}</div>`
    : raid
    ? `<div class="lhead raid"><div class="h" style="font-size:19px">${tr`Recherche de raid`}</div>${tr`${raidSizes(app)} joueurs, au niveau 60`}</div>`
    : `<div class="lhead"><div class="roles" id="roles">${roleButtons(app)}</div><div class="row ltype"><label for="ftype">${tr`Type :`}</label>${typeSelect(app)}</div></div>`;
  return (
    ringImg(eye.url, A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr('Donjons et raids')) +
    frameClose('wLfg', A.close) +
    `<div class="lband" style="${at(A.head)}">${head}</div>` +
    scrollPart('lpanel', A.list, A.listBar, `<div id="fpanel">${panel(app)}</div>${raid ? '' : `<div class="lguild">${bg ? esc(bgGuildText(app.game)) : guildLine(app)}</div>`}`) +
    (raid ? '' : `<div class="lstrip" style="${at(A.strip)}">${autoAccept(app)}</div>`) +
    (raid ? '' : bg ? (bgBtn ? wellButton(A.button2, bgBtn.label, 'id="find"', bgBtn.disabled ? bgBtn.label : '') : '') : wellButton(A.button2, findLabel(app), 'id="find"')) +
    wellButton(A.button3, tr('Fermer'), 'data-close="wLfg"') +
    `<div class="ftabs" style="top:${f.height * FRAME_K - 9}px">${tab('dj', tr('Donjons'))}${tab('raid', tr('Raids'))}${tab('bg', tr('Champs de bataille'))}</div>`
  );
}

/** Starts the queue from the finder's current form. */
export function startQueueFromUi(app: App): void {
  const ok = app.send({ type: 'startQueue', ...queueRequest(app) });
  if (ok && app.ui.win === 'wLfg') {
    $('wLfg').hidden = true;
    app.ui.win = null;
    markMicro(app);
  }
  renderQueueIndicator(app);
}

export function bindLfg(app: App): void {
  const g = app.game;
  const ui = app.ui;
  const el = $('wLfg');
  const rerender = () => renderWin(app, 'wLfg');
  el.querySelectorAll<HTMLElement>('.cat').forEach((b) => {
    b.onclick = () => {
      ui.cat = b.dataset.c as 'dj' | 'raid' | 'bg';
      rerender();
    };
  });
  const roles = document.getElementById('roles');
  if (roles) {
    roles.onclick = (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-r]');
      if (!b) return;
      const r = b.dataset.r as (typeof ROLES)[number];
      if (!g.hero.roles.includes(r)) return uiSay(tr`${cap(article(g.hero.gender))} ${g.hero.clsName.toLowerCase()} ne peut pas être ${RL[r].n.toLowerCase()}.`);
      if (inQueue(g)) return uiSay(tr('Quitte la file pour changer de rôle.'));
      if (ui.roles.has(r)) ui.roles.delete(r);
      else ui.roles.add(r);
      rerender();
    };
  }
  const type = document.getElementById('ftype');
  if (type) {
    onPick(type, (v) => {
      if (inQueue(g)) {
        uiSay(tr('Quitte la file pour changer de type.'));
        return rerender();
      }
      ui.type = v as 'random' | 'specific';
      rerender();
    });
  }
  const find = document.getElementById('find');
  if (find && ui.cat === 'bg') {
    find.onclick = () => {
      const id = bgSelected(app, bgRows(g))?.id;
      if (!id) return;
      if (nightOn(g)) {
        app.send({ type: 'nightStop' });
        rerender();
        renderQueueIndicator(app);
      } else if (g.bgQueue) {
        app.send({ type: 'bgLeave' });
        rerender();
        renderQueueIndicator(app);
      } else if (app.send({ type: 'bgQueue', bg: id })) {
        $('wLfg').hidden = true;
        ui.win = null;
        markMicro(app);
        renderQueueIndicator(app);
      }
    };
  } else if (find) {
    find.onclick = () => {
      if (inQueue(g)) {
        app.send({ type: 'leaveQueue' });
        rerender();
        renderQueueIndicator(app);
      } else startQueueFromUi(app);
    };
  }
  el.querySelectorAll<HTMLElement>('[data-opt]').forEach((o) => {
    o.onclick = () => {
      if (o.dataset.opt === 'wishFirst') app.send({ type: 'setWishFirst', on: !g.settings.wishFirst });
      else app.send({ type: 'setAutoAccept', on: !g.settings.autoAccept });
      rerender();
    };
  });
  const fp = document.getElementById('fpanel');
  if (fp) {
    fp.onclick = (e) => {
      const t = e.target as Element;
      const bgRow = t.closest<HTMLElement>('.bgr[data-bg]');
      if (bgRow) {
        ui.bgSel = bgRow.dataset.bg!;
        return rerender();
      }
      if (t.closest('#wfcol')) {
        ui.collapsed = !ui.collapsed;
        return rerender();
      }
      if (t.closest('#wfall')) {
        const open = g.content.dungeons.filter((d) => !isLocked(g, d));
        const all = open.every((d) => ui.sel.has(d.id));
        open.forEach((d) => (all ? ui.sel.delete(d.id) : ui.sel.add(d.id)));
        return rerender();
      }
      const row = t.closest<HTMLElement>('.dr[data-i]');
      if (row) {
        const d = g.content.dungeons[Number(row.dataset.i)];
        if (isLocked(g, d)) return uiSay(tr`Niveau ${d.minLevel - CONFIG.queue.lockMargin} requis pour ${d.name}.`);
        if (ui.sel.has(d.id)) ui.sel.delete(d.id);
        else ui.sel.add(d.id);
        rerender();
      }
    };
  }
}
