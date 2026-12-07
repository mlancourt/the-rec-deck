// The flow: deal, play, undo, auto-finish, win, new deal. Storage and the scoreboard belong to the shell;
// this file only asks ctx for them.

import type { CartridgeContext } from '../../shell/contract';
import { DEALS } from './deals';
import { act, clockAt, COST, fromSave, newDealResult, newGame, undo, winResult, type Game } from './game';
import { buildPalette } from './palette';
import { apply, bestTo, finishLine, finishing, type Action, type Table } from './rules';
import { makeSfx } from './sfx';
import { TableView, type ViewHooks } from './view';

const CSS = `
.kl{position:relative;display:flex;flex-direction:column;align-items:center;padding:10px 0 12px;
  color:var(--t);font-family:var(--fb);font-size:14px;line-height:1.4;-webkit-user-select:none;user-select:none}
.kl .px{font-family:var(--fp);letter-spacing:.04em}
.kl-head{width:100%;max-width:520px;padding:0 8px;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.kl-deal{font-size:10px;color:var(--td)}
.kl-btn{font:inherit;font-size:12px;font-weight:600;letter-spacing:.06em;padding:8px 11px;border-radius:var(--r);
  border:1px solid var(--ln);background:var(--chip);color:var(--t);cursor:pointer}
.kl-btn.go{border-color:var(--a);color:var(--a)}
.kl-stage{width:100%;line-height:0}
.kl-over{position:absolute;inset:0;z-index:3;display:flex;justify-content:center;align-items:flex-start;
  background:color-mix(in srgb,var(--bg) 80%,transparent)}
.kl-card{margin:30% 12px 12px;min-width:220px;padding:18px 16px;display:flex;flex-direction:column;gap:14px;align-items:center;
  text-align:center;background:var(--raise);border:1px solid var(--ln);border-radius:calc(var(--r)*2);box-shadow:0 10px 30px rgba(0,0,0,.55)}
.kl-win{font-size:16px;color:var(--a)}
.kl-score{font-size:24px}
.kl-stats{display:grid;grid-template-columns:auto auto auto;gap:6px 14px;font-size:10px}
.kl-stats span{text-align:right}
.kl-stats span:nth-child(3n+1){color:var(--td);text-align:left}
`;

const fmt = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function fresh(): Game {
  const i = Math.floor(Math.random() * DEALS.length);
  return newGame(i + 1, DEALS[i] as number);
}

export function start(host: HTMLElement, ctx: CartridgeContext, id: string): () => void {
  const t = ctx.theme;
  const pal = buildPalette(t);
  const reduced = ctx.settings.reducedEffects === true || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sfx = makeSfx(ctx.settings.sound === true);

  const root = document.createElement('div');
  root.className = 'kl';
  const vars: Record<string, string> = {
    '--t': t.text, '--td': t.textDim, '--a': t.accent, '--bg': t.bg, '--raise': t.bgRaise,
    '--chip': t.bgChip, '--ln': t.line, '--r': t.radius, '--fp': t.fontPixel, '--fb': t.fontBody,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  const style = document.createElement('style');
  style.textContent = CSS;
  const head = document.createElement('div');
  head.className = 'kl-head';
  const label = document.createElement('span');
  label.className = 'kl-deal px';
  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'kl-btn';
  newBtn.textContent = 'NEW DEAL';
  newBtn.addEventListener('click', () => (!over && newDealResult(g, id, ctx.today) ? confirmDeal() : newDeal()));
  head.append(label, newBtn);
  const stage = document.createElement('div');
  stage.className = 'kl-stage';
  root.append(style, head, stage);
  host.append(root);

  const saved = fromSave(ctx.save.read());
  let g: Game = saved ?? fresh();
  let over = false; // the win is reported; the table is only playing it out
  let card: HTMLElement | null = null;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    const h = setTimeout(() => {
      timers.delete(h);
      fn();
    }, ms);
    timers.add(h);
  };

  const persist = () => ctx.save.write(g);

  /** One action through the rules. False if it is not legal. */
  function run(a: Action): boolean {
    const n = act(g, a, Date.now());
    if (!n) return false;
    g = n;
    if (a.a !== 'move') sfx.play('draw');
    if (finishing(g.table)) {
      win();
      return true;
    }
    persist();
    view.show(g.table, { quiet: a.a !== 'move' });
    return true;
  }

  /** K6 + K11: the clock has stopped; the cards run home, the piles drain, the marquee fires, the result card. */
  function win(): void {
    over = true;
    ctx.save.clear();
    ctx.report(winResult(g, id, ctx.today));
    const order: number[] = [];
    let end: Table = g.table;
    for (const a of finishLine(g.table)) {
      if (a.a === 'move' && a.from.t === 'col') order.push(end.cols[a.from.i]?.up[a.from.k] as number);
      end = apply(end, a) as Table;
    }
    const landed = view.show(g.table);
    later(() => {
      const ran = order.length ? view.show(end, { order, gap: reduced ? 40 : 70 }) : 0;
      later(() => {
        sfx.play('win');
        view.drain(result);
      }, ran + 150);
    }, landed);
  }

  function result(): void {
    card?.remove();
    const wrap = document.createElement('div');
    wrap.className = 'kl-over';
    const box = document.createElement('div');
    box.className = 'kl-card';
    const title = document.createElement('div');
    title.className = 'kl-win px';
    title.textContent = 'YOU WIN';
    const r = winResult(g, id, ctx.today);
    const s = r.duration_s;
    const pts = (n: number) => n.toLocaleString('en-US');
    const total = document.createElement('div');
    total.className = 'kl-score px';
    total.textContent = pts(r.score ?? 0);
    const stats = document.createElement('div');
    stats.className = 'kl-stats px';
    const rows: [string, string, number][] = [
      ['TIME', fmt(s * 1000), COST.second * s],
      ['UNDOS', String(g.undos), COST.undo * g.undos],
      ['PASSES', String(g.passes), COST.pass * g.passes],
    ];
    for (const [k, v, cost] of rows) {
      for (const text of [k, v, cost ? `-${pts(cost)}` : '0']) {
        const c = document.createElement('span');
        c.textContent = text;
        stats.append(c);
      }
    }
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'kl-btn go';
    again.textContent = 'NEW DEAL';
    again.addEventListener('click', () => newDeal());
    box.append(title, total, stats, again);
    wrap.append(box);
    root.append(wrap);
    card = wrap;
  }

  /** K9 as amended: the header's NEW DEAL asks first when leaving this deal would count as a loss. */
  function confirmDeal(): void {
    card?.remove();
    const wrap = document.createElement('div');
    wrap.className = 'kl-over';
    const box = document.createElement('div');
    box.className = 'kl-card';
    const ask = document.createElement('div');
    ask.className = 'kl-win px';
    ask.textContent = 'NEW DEAL? THIS ONE COUNTS AS A LOSS.';
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'kl-btn';
    yes.textContent = 'NEW DEAL';
    yes.addEventListener('click', () => newDeal());
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'kl-btn go';
    no.textContent = 'KEEP PLAYING';
    no.addEventListener('click', () => {
      wrap.remove();
      card = null;
    });
    box.append(ask, yes, no);
    wrap.append(box);
    root.append(wrap);
    card = wrap;
  }

  /** K9: a loss if any action was taken on this deal; nothing if none was. */
  function newDeal(): void {
    if (!over) {
      const r = newDealResult(g, id, ctx.today);
      if (r) ctx.report(r);
    }
    for (const h of timers) clearTimeout(h);
    timers.clear();
    card?.remove();
    card = null;
    over = false;
    ctx.save.clear();
    g = fresh();
    label.textContent = `DEAL #${g.deal}`;
    view.show(g.table, { deal: true });
  }

  const hooks: ViewHooks = {
    hud: () => ({ time: fmt(over ? g.ms : clockAt(g, Date.now())), moves: g.moves, canUndo: !over && g.past.length > 0 }),
    canPlay: () => !over,
    onStock: () => {
      run(g.table.stock.length ? { a: 'draw' } : { a: 'turn' });
    },
    onUndo: () => {
      const n = undo(g, Date.now());
      if (!n) return;
      g = n;
      persist();
      view.show(g.table);
    },
    onTap: (from, cards) => {
      const to = bestTo(g.table, from);
      if (!to || !run({ a: 'move', from, to })) view.shake(cards);
    },
    onDrop: (from, to) => {
      if (!to || !run({ a: 'move', from, to })) view.show(g.table);
    },
    onLand: (home) => sfx.play(home ? 'home' : 'place'),
  };

  const view = new TableView(stage, pal, hooks, reduced);
  label.textContent = `DEAL #${g.deal}`;
  view.show(g.table, { deal: !saved });
  const tick = setInterval(() => view.redraw(), 1000);

  return () => {
    clearInterval(tick);
    for (const h of timers) clearTimeout(h);
    timers.clear();
    view.destroy();
    sfx.close();
    root.remove();
  };
}
