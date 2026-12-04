// The cartridge's four screens (X12) and the sortie's loop, input and pause (X1, X11, X15, X18).
// Everything lives inside `host`; the only listeners are on our own elements.

import type { CartridgeContext } from '../../shell/contract';
import { SPRITES, cells } from './art';
import { SECTORS } from './data';
import type { Sector } from './data';
import { BILBY, FAN_NOTICE, MOTTO, NAGATHA, SKIPPY, shorten } from './lines';
import type { SkippyOn, Speaker, StatusOn } from './lines';
import { buildPalette } from './palette';
import { REFITS, SHIPS, bought, buy, canBuy, debrief, isOpen, load, loadout, price, shipOf } from './progress';
import type { Progress } from './progress';
import { drawBackdrop, drawStars, drawThings, hash, playerSprite } from './render';
import type { Fx, Target } from './render';
import { makeSfx } from './sfx';
import { E, newSortie, odds, step } from './sim';
import type { Sortie } from './sim';
import { T } from './tuning';

const CSS = `
.xf{position:relative;display:flex;flex-direction:column;align-items:center;min-height:60dvh;color:var(--t);
  font-family:var(--fb);font-size:14px;line-height:1.4;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.xf .px{font-family:var(--fp);letter-spacing:.04em}
.xf-pad{width:100%;display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px 12px 20px;box-sizing:border-box}
.xf-art{display:block;image-rendering:pixelated}
.xf-word{font-size:20px;color:var(--a);margin:4px 0 0}
.xf-motto{font-size:8px;color:var(--t)}
.xf-dim{color:var(--td);font-size:13px;text-align:center;margin:0}
.xf-fan{color:var(--tf);font-size:12px;text-align:center;margin:0;max-width:300px}
.xf-btn{font:inherit;font-size:12px;font-weight:600;letter-spacing:.06em;padding:10px 12px;border-radius:var(--r);
  border:1px solid var(--ln);background:var(--chip);color:var(--t);cursor:pointer}
.xf-btn.go{border-color:var(--a);color:var(--a)}
.xf-btn:disabled{opacity:.38;cursor:default}
.xf-head{width:100%;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.xf-name{font-size:11px}
.xf-salv{font-size:11px;color:var(--a)}
.xf-bay{width:100%;display:flex;align-items:center;gap:12px}
.xf-bay .xf-art{flex:none;margin:0 8px}
.xf-bay .xf-say{text-align:left}
.xf-list{width:100%;display:flex;flex-direction:column;gap:6px}
.xf-item{display:grid;grid-template-columns:1fr auto;gap:2px 10px;align-items:center;text-align:left;width:100%;padding:9px 11px;
  font:inherit;color:inherit;background:var(--raise);border:1px solid var(--ln);border-radius:var(--r);cursor:pointer;box-sizing:border-box}
.xf-item:disabled{cursor:default}
.xf-item.off{opacity:.45}
.xf-item.can{border-color:var(--a)}
.xf-item b{font-size:12px;letter-spacing:.05em}
.xf-item small{grid-column:1;color:var(--td);font-size:12px}
.xf-item i{grid-row:1/3;grid-column:2;font-style:normal;font-size:9px;color:var(--a);text-align:right}
.xf-item.has i{color:var(--tf)}
.xf-sub{align-self:flex-start;font-size:9px;color:var(--td);margin:6px 0 0}
.xf-say{min-height:2.9em;width:100%;text-align:center;font-size:13px;margin:0}
.xf-say b{font-weight:600;font-size:11px;letter-spacing:.08em;color:var(--td);margin-right:6px}
.xf-say b.sk{color:var(--a)}
.xf-band{width:100%;box-sizing:border-box;padding:6px 10px 4px;display:flex;flex-direction:column;gap:3px;background:var(--bg)}
.xf-row{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:18px}
.xf-pips{display:flex;gap:4px}
.xf-pip{width:10px;height:10px;background:var(--t);box-shadow:inset -2px -2px 0 rgba(0,0,0,.35)}
.xf-pip.gone{background:none;box-shadow:inset 0 0 0 1px var(--ln)}
.xf-score{font-size:11px}
.xf-odds{font-size:11px;color:var(--a)}
.xf-odds.cold{color:var(--tf)}
.xf-band .xf-say{min-height:1.4em;text-align:left;white-space:nowrap;overflow:hidden;font-size:12px}
.xf-stage{position:relative;width:100%;line-height:0}
.xf-field{display:block;width:100%;touch-action:none}
.xf-over{position:absolute;left:0;right:0;display:flex;flex-direction:column;align-items:center;gap:6px;line-height:1.3;
  text-align:center;pointer-events:none;padding:0 14px}
.xf-over[hidden]{display:none}
.xf-warn{top:calc(40% - 18px);color:var(--bad)}
.xf-warn b{font-size:13px}
.xf-warn span{font-size:11px;letter-spacing:.06em}
.xf-tap{top:46%;font-size:11px;color:var(--t)}
.xf-foot{width:100%;box-sizing:border-box;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;background:var(--bg)}
.xf-trick{min-width:112px;border-color:var(--a);color:var(--a)}
.xf-trick.locked{border-color:var(--ln);color:var(--tf)}
.xf-stat{font-size:8px;color:var(--td);white-space:nowrap}
.xf-card{width:100%;max-width:320px;display:grid;grid-template-columns:1fr auto;gap:8px 12px;padding:14px;box-sizing:border-box;
  background:var(--raise);border:1px solid var(--ln);border-radius:calc(var(--r)*2);box-shadow:0 10px 30px rgba(0,0,0,.55)}
.xf-card span{color:var(--td)}
.xf-card b{font-size:11px;text-align:right;font-weight:400}
.xf-big{font-size:15px;text-align:center}
.xf-win{color:var(--good)}.xf-loss{color:var(--bad)}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function start(host: HTMLElement, ctx: CartridgeContext, id: string): () => void {
  const t = ctx.theme;
  const pal = buildPalette(t);
  const reduced = ctx.settings.reducedEffects === true || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sfx = makeSfx(ctx.settings.sound === true);
  let progress: Progress = load(ctx.save.read<unknown>());

  const root = el('div', 'xf');
  const vars: Record<string, string> = {
    '--t': t.text, '--td': t.textDim, '--tf': t.textFaint, '--a': t.accent, '--bg': t.bg, '--raise': t.bgRaise,
    '--chip': t.bgChip, '--ln': t.line, '--good': t.good, '--bad': t.bad, '--r': t.radius, '--fp': t.fontPixel, '--fb': t.fontBody,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  const style = el('style');
  style.textContent = CSS;
  const view = el('div');
  view.style.width = '100%';
  root.append(style, view);
  host.append(root);

  // ---- sprites: each grid painted once to a canvas that is never attached (X17) ----
  const images = new Map<string, HTMLCanvasElement>();
  const flats = new Map<string, HTMLCanvasElement>();
  for (const name of Object.keys(SPRITES)) {
    const c = cells(name);
    const ramp = pal.ramps[(SPRITES[name] as (typeof SPRITES)[string]).ramp];
    for (const flat of [false, true]) {
      const cv = el('canvas');
      cv.width = c.w;
      cv.height = c.h;
      const g = cv.getContext('2d');
      if (g)
        for (let i = 0; i < c.t.length; i++) {
          const v = c.t[i] as number;
          if (v < 0) continue;
          g.fillStyle = flat ? pal.flash : (ramp[v] as string);
          g.fillRect(i % c.w, Math.floor(i / c.w), 1, 1);
        }
      (flat ? flats : images).set(name, cv);
    }
  }
  /** A sprite as an element, k CSS pixels per art pixel: for the title and the hangar. */
  const picture = (name: string, k: number): HTMLCanvasElement => {
    const src = images.get(name) as HTMLCanvasElement;
    const cv = el('canvas', 'xf-art');
    cv.width = src.width;
    cv.height = src.height;
    cv.getContext('2d')?.drawImage(src, 0, 0);
    cv.style.width = `${src.width * k}px`;
    cv.style.height = `${src.height * k}px`;
    return cv;
  };

  // ---- the voices: one line at a time, shown with the speaker's name ----
  const turn: Record<string, number> = {};
  const pickLine = (lines: string[], key: string): string => {
    turn[key] = (turn[key] ?? ctx.seed) + 1;
    return lines[(turn[key] as number) % lines.length] as string;
  };
  const speak = (into: HTMLElement, who: Speaker, text: string) => {
    const b = el('b', who === 'SKIPPY' ? 'sk' : '', who);
    into.replaceChildren(b, text);
  };
  const skippy = (into: HTMLElement, on: SkippyOn) => speak(into, 'SKIPPY', pickLine(SKIPPY[on], on));

  let stopSortie: () => void = () => {};

  // ---- title ----
  function title(): void {
    const pad = el('div', 'xf-pad');
    const go = el('button', 'xf-btn go', 'TO THE HANGAR');
    go.onclick = () => hangar();
    pad.append(picture('insignia', 4), el('div', 'px xf-motto', MOTTO), el('h2', 'px xf-word', 'EX FORCE'), el('p', 'xf-dim', 'The monkeys have a starship.'), go, el('p', 'xf-fan', FAN_NOTICE));
    view.replaceChildren(pad);
  }

  // ---- hangar ----
  function hangar(said?: SkippyOn): void {
    const ship = shipOf(progress);
    const L = loadout(progress);
    const pad = el('div', 'xf-pad');
    const head = el('div', 'xf-head');
    head.append(el('span', 'px xf-name', SHIPS[ship]), el('span', 'px xf-salv', `SALVAGE ${progress.salvage}`));
    const say = el('p', 'xf-say');
    if (said) skippy(say, said);
    const cost = price(progress);
    const refits = el('div', 'xf-list');
    for (const f of REFITS.filter((x) => x.ship === ship)) {
      const has = progress.refits.includes(f.id);
      const can = canBuy(progress, f.id);
      const b = el('button', `xf-item${has ? ' has' : can ? ' can' : ' off'}`);
      b.disabled = !can;
      b.append(el('b', '', f.name), el('i', 'px', has ? 'FITTED' : String(cost)), el('small', '', f.note));
      b.onclick = () => {
        progress = buy(progress, f.id);
        ctx.save.write(progress);
        sfx.play('pickup');
        hangar('refit');
      };
      refits.append(b);
    }
    const ladder = el('div', 'xf-list');
    for (const sec of SECTORS) {
      const open = isOpen(progress, sec.id);
      const done = progress.cleared.includes(sec.id);
      const b = el('button', `xf-item${open ? ' can' : done ? ' has' : ' off'}`);
      b.disabled = !open;
      const best = progress.best[sec.id];
      const need = sec.id === 'slicer' && !open && !done ? 'Needs all six refits and the Thuranin boss.' : '';
      const why = need || (sec.id === 'slicer' && done ? 'Flown. The hulls are yours.' : `${sec.tier}${best ? ` · BEST ${best}` : ''}`);
      b.append(el('b', '', sec.title), el('i', 'px', open ? 'FLY' : done ? 'DONE' : 'LOCKED'), el('small', '', sec.ship > ship ? `${why} · needs Valkyrie` : why));
      b.onclick = () => sortie(sec);
      ladder.append(b);
    }
    const berth = el('button', 'xf-item off');
    berth.disabled = true;
    berth.append(el('b', '', 'EXCALIBUR'), el('i', 'px', 'EMPTY'), el('small', '', 'NOTHING TO STEAL YET'));
    const bay = el('div', 'xf-bay');
    bay.append(picture(playerSprite(ship, L.stage, 0), 3), say);
    pad.append(
      head,
      bay,
      el('div', 'px xf-sub', 'SECTORS'),
      ladder,
      el('div', 'px xf-sub', `REFITS ${bought(progress, ship)}/6`),
      refits,
      el('div', 'px xf-sub', 'NEXT BERTH'),
      berth,
    );
    view.replaceChildren(pad);
  }

  // ---- sortie ----
  function sortie(sector: Sector): void {
    const L = loadout(progress);
    const band = el('div', 'xf-band');
    const row = el('div', 'xf-row');
    const pips = el('div', 'xf-pips');
    const score = el('span', 'px xf-score', '0');
    const oddsEl = el('span', 'px xf-odds cold', 'x1');
    row.append(pips, score, oddsEl);
    const say = el('p', 'xf-say');
    band.append(row, say);
    const stage = el('div', 'xf-stage');
    const canvas = el('canvas', 'xf-field');
    const warn = el('div', 'xf-over xf-warn');
    warn.append(el('b', 'px', 'WARNING'), el('span', '', sector.boss.name));
    warn.hidden = true;
    const tap = el('div', 'xf-over xf-tap px', 'TAP TO START');
    stage.append(canvas, warn, tap);
    const foot = el('div', 'xf-foot');
    const trickBtn = el('button', 'xf-btn xf-trick');
    const stat = el('span', 'px xf-stat');
    foot.append(trickBtn, stat);
    view.replaceChildren(band, stage, foot);

    // geometry (X18): 240 art pixels across at a whole number of device pixels each; the height is what fits
    const dpr = Math.min(3, Math.max(1, devicePixelRatio || 1));
    let k = 1;
    let ox = 0;
    const scaleFor = () => Math.max(1, Math.floor(((host.clientWidth || 320) * dpr) / T.fieldW));
    k = scaleFor();
    const room = innerHeight - canvas.getBoundingClientRect().top - foot.offsetHeight - 6;
    const h = Math.max(T.minH, Math.min(T.maxH, Math.floor((room * dpr) / k)));
    const g = canvas.getContext('2d') as CanvasRenderingContext2D;
    const layout = () => {
      k = scaleFor();
      canvas.width = Math.round((host.clientWidth || 320) * dpr);
      canvas.height = h * k;
      canvas.style.height = `${(h * k) / dpr}px`;
      ox = Math.floor((canvas.width - T.fieldW * k) / 2);
      g.imageSmoothingEnabled = false;
    };
    const ro = new ResizeObserver(() => {
      layout();
      draw();
    });

    const s: Sortie = newSortie(sector, L, (ctx.seed ^ Date.now()) >>> 0, h);
    const ai: Record<StatusOn, string[]> = L.ship ? BILBY : NAGATHA;
    const aiName: Speaker = L.ship ? 'BILBY' : 'NAGATHA';
    const status = (on: StatusOn) => line(aiName, pickLine(ai[on], aiName + on));
    let sayUntil = 0;
    const line = (who: Speaker, text: string) => {
      speak(say, who, text);
      sayUntil = performance.now() + 3000;
    };

    // the backdrop piece, painted once
    const back = el('canvas');
    back.width = T.fieldW;
    back.height = h;
    const bg = back.getContext('2d');
    if (bg)
      drawBackdrop({ rect: (x, y, w, hh, c) => ((bg.fillStyle = c), bg.fillRect(x, y, w, hh)), sprite: () => {} }, pal, sector.id, h);

    let sx = 0;
    let sy = 0;
    const target: Target = {
      rect(x, y, w, hh, c, a = 1) {
        g.globalAlpha = a;
        g.fillStyle = c;
        g.fillRect(ox + (x + sx) * k, (y + sy) * k, w * k, hh * k);
      },
      sprite(name, x, y, a = 1, flat = false, sk = 1) {
        const cv = (flat ? flats : images).get(name) as HTMLCanvasElement;
        g.globalAlpha = a;
        g.drawImage(cv, ox + (x + sx) * k, (y + sy) * k, cv.width * k * sk, cv.height * k * sk);
      },
    };
    const fx: Fx = { reduced, ring: -1, ringX: 0, ringY: 0 };
    let shake = 0;

    function draw(): void {
      g.globalAlpha = 1;
      g.fillStyle = t.bgSink;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.save();
      g.beginPath();
      g.rect(ox, 0, T.fieldW * k, h * k);
      g.clip();
      g.fillStyle = pal.field;
      g.fillRect(ox, 0, T.fieldW * k, h * k);
      sx = sy = 0;
      drawStars(target, pal, s.t, h, reduced);
      g.globalAlpha = 1;
      g.drawImage(back, ox, 0, T.fieldW * k, h * k);
      if (shake > 0) {
        sx = Math.round(hash(s.t, 1, 5) * 4 - 2);
        sy = Math.round(hash(s.t, 2, 5) * 4 - 2);
      }
      drawThings(target, pal, s, fx);
      g.restore();
    }

    // the top band and the foot change only when a number does
    let shown = '';
    function hud(): void {
      const o = odds(s.chain);
      const key = `${s.shields}|${s.score}|${s.chain}|${s.charges}|${s.locked}|${s.gun}|${s.salvage}`;
      if (key === shown) return;
      shown = key;
      if (pips.childElementCount !== L.shields) pips.replaceChildren(...Array.from({ length: L.shields }, () => el('i', 'xf-pip')));
      [...pips.children].forEach((p, i) => p.classList.toggle('gone', i >= s.shields));
      score.textContent = String(s.score);
      oddsEl.textContent = `x${o} · ${s.chain}`;
      oddsEl.classList.toggle('cold', s.chain === 0);
      trickBtn.textContent = s.locked ? 'DAMPED' : `SKIPPY x${s.charges}`;
      trickBtn.classList.toggle('locked', s.locked || s.charges === 0);
      stat.textContent = `GUN ${s.gun}/${L.gunCap} · SALVAGE ${s.salvage}`;
    }

    function hear(): void {
      let boomed = false;
      for (let i = 0; i < s.evN; i += 2) {
        const arg = s.ev[i + 1] as number;
        switch (s.ev[i]) {
          case E.hit:
          case E.lastShield:
            sfx.play('hit');
            if (!reduced) shake = 12;
            status(s.ev[i] === E.hit ? 'shield' : 'last');
            break;
          case E.shipLost:
            sfx.play('bigBoom');
            sfx.play('loss');
            if (!reduced) shake = 20;
            break;
          case E.killS:
          case E.killL:
            if (!boomed) sfx.play(s.ev[i] === E.killL ? 'bigBoom' : 'boom');
            boomed = true;
            break;
          case E.pickup:
            if (arg < 3) {
              sfx.play('pickup');
              status('pickup');
            }
            break;
          case E.charge:
          case E.drone:
            sfx.play('pickup');
            break;
          case E.oddsUp:
            sfx.play('odds');
            line('SKIPPY', pickLine(SKIPPY.odds, 'odds'));
            break;
          case E.chainDrop:
            line('SKIPPY', pickLine(SKIPPY.drop, 'drop'));
            break;
          case E.trick:
            sfx.play('trick');
            fx.ring = 4;
            fx.ringX = s.px;
            fx.ringY = s.py;
            line('SKIPPY', pickLine(SKIPPY.trick, 'trick'));
            break;
          case E.locked:
          case E.damperOn:
            status('damper');
            break;
          case E.warning:
            sfx.play('warn');
            warn.hidden = false;
            status('boss');
            break;
          case E.bossIn:
            warn.hidden = true;
            line('SKIPPY', sector.boss.timerS ? pickLine(SKIPPY.slicer, 'slicer') : shorten(sector.boss.short));
            break;
          case E.tick:
            line('SKIPPY', pickLine(SKIPPY.slicer, 'slicer'));
            break;
          case E.phase:
            if (!reduced) shake = 16;
            break;
          case E.bossDead:
          case E.slice:
            sfx.play(s.ev[i] === E.slice ? 'trick' : 'bigBoom');
            sfx.play('win');
            if (!reduced) shake = 20;
            break;
        }
      }
      s.evN = 0;
    }

    // input (X1): the ship moves by the thumb's movement, one to one; one button for the trick
    let down = false;
    let lastX = 0;
    let lastY = 0;
    let mx = 0;
    let my = 0;
    let wantTrick = false;
    let paused = true; // a sortie opens paused, under TAP TO START (X11)
    let raf = 0;
    let last = performance.now();
    let liftAt = last;
    let acc = 0;
    let over = false;

    const pause = () => {
      paused = true;
      tap.hidden = false;
    };
    const resume = () => {
      paused = false;
      tap.hidden = true;
      tap.textContent = 'TAP TO RESUME';
      last = liftAt = performance.now();
      acc = 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    };
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      down = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (paused && !over) resume();
    };
    canvas.onpointermove = (e) => {
      if (!down) return;
      mx += ((e.clientX - lastX) * dpr) / k;
      my += ((e.clientY - lastY) * dpr) / k;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      down = false;
      liftAt = performance.now();
    };
    trickBtn.onclick = () => {
      wantTrick = true;
      if (paused && !over) resume();
    };

    function frame(now: number): void {
      const dt = (now - last) / 1000;
      last = now;
      if (dt > T.frameGapS) pause(); // the app left the screen
      else {
        acc += dt;
        let n = Math.floor(acc * T.hz);
        acc -= n / T.hz;
        if (n > T.maxSteps) {
          n = T.maxSteps;
          acc = 0;
        }
        for (let i = 0; i < n; i++) {
          step(s, i === 0 ? mx : 0, i === 0 ? my : 0, i === 0 && wantTrick);
          if (shake > 0) shake--;
          if (fx.ring >= 0 && (fx.ring += 7) > h + T.fieldW) fx.ring = -1;
        }
        if (n > 0) {
          mx = my = 0;
          wantTrick = false;
        }
        hear();
        if (!down && now - liftAt > T.pauseDelayS * 1000) pause();
      }
      if (sayUntil && now > sayUntil) {
        say.replaceChildren();
        sayUntil = 0;
      }
      hud();
      draw();
      if (s.outcome) return finish();
      if (!paused) raf = requestAnimationFrame(frame);
    }

    function finish(): void {
      over = true;
      const d = debrief(s, progress);
      if (!d) return;
      const had = shipOf(progress);
      progress = d.progress;
      ctx.save.write(progress);
      ctx.report({ game: id, date: ctx.today, ...d.result });
      stopSortie();
      result(s, shipOf(progress) > had);
    }

    stopSortie = () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      stopSortie = () => {};
    };
    layout();
    ro.observe(host);
    hud();
    line('SKIPPY', pickLine(SKIPPY.start, 'start'));
    draw();
  }

  // ---- result card ----
  function result(s: Sortie, taken: boolean): void {
    const won = s.outcome === 1;
    const pad = el('div', 'xf-pad');
    const say = el('p', 'xf-say');
    skippy(say, taken ? 'valkyrie' : won ? 'win' : 'loss');
    const card = el('div', 'xf-card');
    const rows: [string, string][] = [
      ['Score', String(s.score)],
      ['Best chain', String(s.chainBest)],
      ['Best odds', `x${s.oddsBest}`],
      ['Salvage banked', String(s.salvage)],
    ];
    for (const [k, v] of rows) card.append(el('span', '', k), el('b', 'px', v));
    const back = el('button', 'xf-btn go', 'BACK TO THE HANGAR');
    back.onclick = () => hangar();
    pad.append(
      el('div', `px xf-big ${won ? 'xf-win' : 'xf-loss'}`, taken ? 'VALKYRIE TAKEN' : won ? 'SECTOR CLEARED' : 'SHIP LOST'),
      el('p', 'xf-dim', s.sector.title),
      card,
      say,
      back,
    );
    view.replaceChildren(pad);
  }

  title();
  return () => {
    stopSortie();
    sfx.close();
    root.remove();
  };
}
