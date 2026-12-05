import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
const save = { v: 4, name: 'Raideuse', race: 'humain', gender: 'f', cls: 'Guerrier', level: 25, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };
const VARIANT = process.env.V ?? 'A';
for (const w of [1152, 1512]) {
  test(`bgmap ${VARIANT} ${w}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: w, height: 648 });
    await page.addInitScript((s) => { if (sessionStorage.getItem('e2e-seeded')) return; localStorage.clear(); localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(s)); sessionStorage.setItem('e2e-seeded', '1'); }, save);
    await page.goto('/?seed=42');
    await expect(async () => {
      if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
      await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
    }).toPass({ timeout: 90_000, intervals: [100] });
    if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
    // a real match: queue, run the clock to the start, then past the gates into the middle of the fight
    const ok = await page.evaluate(() => {
      const g = (window as any).__ga.game;
      const r = g.dispatch({ type: 'bgQueue', bg: 'bg:3' });
      g.bgQueue.left = 1000;
      return [r, !!g.bgQueue];
    });
    console.log('queued', ok);
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await expect.poll(() => page.evaluate(() => (window as any).__ga.game.mode), { timeout: 120_000 }).toBe('bg');
    // gates open (120 s prep) + ~4 min of play
    await expect.poll(() => page.evaluate(() => (window as any).__ga.game.match?.time ?? 0), { timeout: 200_000 }).toBeGreaterThan(300_000);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    const res = await page.evaluate(async ({ variant, picUrl }) => {
      const ga = (window as any).__ga; const g = ga.game; const m = g.match;
      const def = g.content.pvp.battlegrounds.find((b: any) => b.id === 'bg:3');
      const frac: Record<string, [number, number]> = {};
      for (const n of def.nodes) frac[n.name] = n.map;
      for (const k of ['alliance', 'horde']) frac[k === 'alliance' ? 'Trollbane Hall' : "Defiler's Den"] = def.start[k].map;
      const nameOf: Record<string, string> = {};
      for (const pl of m.places) nameOf[pl.id] = pl.name;
      const fr = (id: string): [number, number] => frac[nameOf[id]] ?? frac[id] ?? [0.5, 0.5];
      const screen = document.getElementById('screen')!;
      const W = 400, H = 370, TOP = 48;
      // the picture's crop: A = whole picture, B/C = the playable part
      const crop = variant === 'A' ? { x0: 0, y0: 0, w: 1, h: 1 } : { x0: 0.22, y0: 0.1, w: 0.56, h: 0.61 };
      const picW = 384, picH = variant === 'A' ? Math.round(384 * 600 / 900) : H - 22 - 62 - 8;
      const win = document.createElement('div');
      win.id = 'spikeWin';
      win.style.cssText = `position:absolute;z-index:40;left:calc(50% - 36px);top:${TOP}px;width:${W}px;height:${H}px;background:#14110a;border:3px solid #8a6d2b;box-sizing:border-box;color:#e8dcc0;font-size:11px;line-height:12px`;
      win.innerHTML = `<div style="height:22px;line-height:22px;padding:0 6px;color:#ffd24a;font-size:13px">Arathi Basin · ${Math.floor(m.time / 60000)}:${String(Math.floor(m.time / 1000) % 60).padStart(2, '0')}<span style="float:right">×</span></div>`
        + `<div id="spikePic" style="position:relative;margin:0 auto;width:${picW}px;height:${picH}px;overflow:hidden;background:url('${picUrl}') no-repeat;background-size:${picW / crop.w}px ${picH / crop.h}px;background-position:${-crop.x0 * picW / crop.w}px ${-crop.y0 * picH / crop.h}px"></div>`
        + `<div style="padding:2px 8px;height:62px;box-sizing:border-box">Ordre : attaquer Blacksmith<br>En route vers Blacksmith<div style="margin-top:6px"><span style="border:1px solid #8a6d2b;padding:3px 8px">Annuler l’ordre</span> <span style="border:1px solid #8a6d2b;padding:3px 8px">Scores</span> <span style="border:1px solid #8a6d2b;padding:3px 8px">Quitter le champ de bataille</span></div></div>`;
      screen.appendChild(win);
      const pic = win.querySelector('#spikePic') as HTMLElement;
      const at = (f: [number, number]) => ({ x: (f[0] - crop.x0) / crop.w * picW, y: (f[1] - crop.y0) / crop.h * picH });
      const col = (t: string | null) => t === 'alliance' ? '#4a8cff' : t === 'horde' ? '#ff4a3a' : '#9a9a9a';
      const hero = m.hero as string;
      const labs: { id: string; el: HTMLElement; kind: string }[] = [];
      const icons: { id: string; el: HTMLElement }[] = [];
      const sides: Record<string, string> = { Stables: 'L', 'Gold Mine': 'R', 'Lumber Mill': 'L', Blacksmith: 'R', Farm: 'R' };
      // dots (one per living player)
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const counts: Record<string, [number, number]> = {};
      for (const p of m.players) {
        if (p.state === 'dead') continue;
        let f = fr(p.place);
        if (p.state === 'walk' && p.to) { const t = fr(p.to); f = [(f[0] + t[0]) / 2, (f[1] + t[1]) / 2]; }
        const c = at(f);
        const a = rnd() * 6.28, r = 7 + rnd() * 9;
        const d = document.createElement('i');
        const sz = p.me ? 8 : 4;
        d.style.cssText = `position:absolute;border-radius:50%;width:${sz}px;height:${sz}px;left:${c.x + Math.cos(a) * r - sz / 2}px;top:${c.y + Math.sin(a) * r - sz / 2}px;background:${p.me ? '#ffd24a' : col(p.team)}`;
        pic.appendChild(d);
        if (p.state !== 'walk') { const k = counts[p.place] ??= [0, 0]; k[p.team === hero ? 0 : 1]++; }
      }
      const ids = Object.keys(frac).filter((k) => def.nodes.some((n: any) => n.name === k));
      for (const b of m.places.filter((pl: any) => pl.kind === 'base')) {
        const st = { ...m.bases[b.id] }; if (b.id === 'node:3') { st.assault = 'alliance'; st.left = 42000; } if (b.id === 'node:1') { st.assault = 'horde'; st.left = 25000; }
        const c = at(fr(b.id));
        const [own, foe] = counts[b.id] ?? [0, 0];
        const ic = document.createElement('i');
        ic.style.cssText = `position:absolute;width:16px;height:16px;border-radius:50%;border:2px solid #fff;box-sizing:border-box;left:${c.x - 8}px;top:${c.y - 8}px;background:${col(st.holder)}`;
        pic.appendChild(ic); icons.push({ id: b.name, el: ic });
        const lab = document.createElement('div');
        const bar = st.assault ? `<div style="height:6px;border:1px solid #000;background:#222;margin-top:1px;position:relative"><i style="position:absolute;left:0;top:0;bottom:0;width:${Math.round(100 * (1 - st.left / 60000))}%;background:${col(st.assault)}"></i></div>` : '';
        const time = st.assault ? ` <span style="color:#ddd">${Math.floor(st.left / 1000 / 60)}:${String(Math.floor(st.left / 1000) % 60).padStart(2, '0')}</span>` : '';
        lab.innerHTML = `<div style="font-weight:700;text-shadow:0 0 3px #000,0 0 3px #000">${b.name}</div><div style="text-shadow:0 0 3px #000"><span style="color:${col(hero)}">${own}</span> – <span style="color:${col(hero === 'alliance' ? 'horde' : 'alliance')}">${foe}</span>${time}</div>${bar}`;
        const side = variant === 'C' ? sides[b.name] : 'B';
        const w = 80;
        let css = `position:absolute;width:${w}px;text-align:center;`;
        if (side === 'B') css += `left:${c.x - w / 2}px;top:${c.y + 10}px;`;
        if (side === 'L') css += `left:${c.x - 12 - w}px;top:${c.y - 14}px;text-align:right;`;
        if (side === 'R') css += `left:${c.x + 12}px;top:${c.y - 14}px;text-align:left;`;
        lab.style.cssText = css;
        pic.appendChild(lab); labs.push({ id: b.name, el: lab, kind: 'base' });
      }
      // graveyards with someone waiting (the spec's picture: two of them) and, as the worst case, all seven
      const gys = def.graveyards as any[];
      const show = variant === 'W' ? gys : gys.filter((x) => ['Farm', 'Stables', 'Blacksmith'].includes(x.name));
      for (const gy of gys.filter((x) => show.includes(x))) {
        const c = at(gy.map);
        const el = document.createElement('div');
        el.textContent = `✝ ${2 + (gy.id % 3)} · 0:${10 + (gy.id % 20)}`;
        el.style.cssText = `position:absolute;left:${c.x - 6}px;top:${c.y - 6}px;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;white-space:nowrap`;
        pic.appendChild(el); labs.push({ id: 'gy ' + gy.name, el, kind: 'gy' });
      }
      const R = (e: Element) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const inter = (a: any, b: any) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
      const out: string[] = [];
      for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) { const a = inter(R(labs[i].el), R(labs[j].el)); if (a > 0) out.push(`label ${labs[i].id} × label ${labs[j].id}: ${Math.round(a)} px²`); }
      for (const l of labs) for (const ic of icons) if (l.kind === 'base' && l.id !== ic.id) { const a = inter(R(l.el), R(ic.el)); if (a > 0) out.push(`label ${l.id} × icon ${ic.id}: ${Math.round(a)} px²`); }
      const pr = R(pic);
      for (const l of labs) { const r = R(l.el); if (r.l < pr.l || r.r > pr.r || r.t < pr.t || r.b > pr.b) out.push(`label ${l.id} leaves the map (${Math.round(Math.max(pr.l - r.l, r.r - pr.r, 0))}px side, ${Math.round(Math.max(pr.t - r.t, r.b - pr.b, 0))}px vertical)`); }
      // the window against the HUD
      const wr = R(win); const hud: string[] = [];
      const sel = ['#party', '#petf', '#chatbox', '.mini', '#tracker', '#qpill', '#trip', '#bbar', '#stancebar', '#castbar', '#unit', '#target', '#buffs', '.speedbar', '#dura', '#purse', '#zone', '.zone'];
      for (const s of sel) for (const e of Array.from(document.querySelectorAll(s))) { const r = R(e); if ((e as HTMLElement).offsetParent === null || r.r - r.l < 2) continue; const a = inter(wr, r); if (a > 0) hud.push(`${s} overlaps ${Math.round(a)} px²`); }
      const box = { l: Math.round(wr.l), t: Math.round(wr.t), r: Math.round(wr.r), b: Math.round(wr.b) };
      const hudBoxes = sel.map((s) => { const e = document.querySelector(s) as HTMLElement | null; if (!e || e.offsetParent === null) return null; const r = R(e); return `${s} ${Math.round(r.l)},${Math.round(r.t)}-${Math.round(r.r)},${Math.round(r.b)}`; }).filter(Boolean);
      return { variant, out, hud, box, hudBoxes, screenW: screen.offsetWidth, nodeScale: pr.right - pr.left, counts, bases: m.bases };
    }, { variant: VARIANT, picUrl: 'data:image/png;base64,' + readFileSync('src/assets/zone-maps/3358.png').toString('base64') });
    console.log('RESULT', JSON.stringify({ v: res.variant, out: res.out, hud: res.hud, box: res.box }));
    await page.locator('#spikePic').evaluate((e) => { const u = getComputedStyle(e).backgroundImage; (window as any).__bgu = u; });
    const wb = (await page.locator('#spikeWin').boundingBox())!;
    await page.screenshot({ path: `.pipeline/spike/shots/${VARIANT}-${w}-map.png`, clip: { x: wb.x - 6, y: wb.y - 6, width: wb.width + 12, height: wb.height + 12 } });
    await page.screenshot({ path: `.pipeline/spike/shots/${VARIANT}-${w}-full.png` });
  });
}
