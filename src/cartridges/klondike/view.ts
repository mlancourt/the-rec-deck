// The table: one canvas in device pixels. Foundations across the top, seven columns, the rail along the bottom (K3).
// It knows how cards look and move (K10, K11). It does not know the rules: the game tells it what the table is.

import { glyph, PIPS, RANKS, RING } from './glyphs';
import { alpha, type Palette } from './palette';
import { isRed, rankOf, suitOf, type From, type Table, type To } from './rules';

export type Hit = { k: 'stock' } | { k: 'undo' } | { k: 'card'; from: From; cards: number[] };

export interface Hud {
  time: string;
  moves: number;
  canUndo: boolean;
}

export interface ViewHooks {
  hud(): Hud;
  canPlay(): boolean;
  onStock(): void;
  onUndo(): void;
  onTap(from: From, cards: number[]): void;
  /** A drag let go over `to` (null: over nothing). The game answers with show(). */
  onDrop(from: From, to: To | null): void;
  onLand(home: boolean): void;
}

export interface ShowOpts {
  deal?: boolean; // cards start in the stock, face down
  order?: number[]; // cards that move one after another …
  gap?: number; // … this many ms apart
  quiet?: boolean; // no landing sounds
}

interface Place {
  x: number;
  y: number;
  up: boolean;
  z: number;
}

interface Anim {
  sx: number;
  sy: number;
  sup: boolean;
  t0: number;
  dur: number;
  hold: number;
  settle: number;
  moved: boolean;
  flip: boolean;
  home: number; // the foundation it lands on, or -1
  batch: number;
  quiet: boolean;
  landed: boolean;
}

interface Sprite extends Place {
  a: Anim | null;
}

interface Drag {
  from: From;
  cards: number[];
  sx: number;
  sy: number;
  x: number;
  y: number;
  off: Map<number, [number, number]>;
  moved: boolean;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const MAX_W = 520;
const WORD = 'YOU WIN';

export class TableView {
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private table: Table | null = null;
  private places = new Map<number, Place>();
  private sprites = new Map<number, Sprite>();
  private faces = new Map<number, HTMLCanvasElement>();
  private backImg: HTMLCanvasElement | null = null;
  private drag: Drag | null = null;
  private batch = 0;
  private placeFired = 0;
  private shakeAt = -1e9;
  private shaking = new Set<number>();
  private pulse = [-1e9, -1e9, -1e9, -1e9];
  private bandAt = -1;
  private wordAt = -1;
  private busyUntil = 0;
  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private dead = false;
  private ro: ResizeObserver;
  // geometry, device pixels
  private W = 0;
  private H = 0;
  private cw = 40;
  private ch = 56;
  private gap = 4;
  private u = 2;
  private topY = 0;
  private tabY = 0;
  private railY = 0;

  constructor(
    private host: HTMLElement,
    private pal: Palette,
    private hooks: ViewHooks,
    private reduced: boolean,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;touch-action:none;margin:0 auto';
    const g = this.canvas.getContext('2d');
    if (!g) throw new Error('no canvas');
    this.g = g;
    host.append(this.canvas);
    this.canvas.addEventListener('pointerdown', this.down);
    this.canvas.addEventListener('pointermove', this.move);
    this.canvas.addEventListener('pointerup', this.up);
    this.canvas.addEventListener('pointercancel', this.cancel);
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(host);
    this.layout();
  }

  /** Width in CSS pixels, so the header can line up with the table. */
  get width(): number {
    return this.W / this.ratio();
  }

  /** True while a deal, the run home or the win is playing. */
  get busy(): boolean {
    return performance.now() < this.busyUntil;
  }

  /** Move every card from where it is drawn now to where `t` puts it. Returns ms until all is still. */
  show(t: Table, o: ShowOpts = {}): number {
    const now = performance.now();
    const starts = new Map<number, Place>();
    for (const c of this.sprites.keys()) starts.set(c, this.current(c, now));
    this.drag = null;
    clearTimeout(this.timer);
    this.bandAt = this.wordAt = -1;
    this.table = t;
    this.places = this.place(t);
    this.batch += 1;
    const stock = this.stockXY();
    const order = new Map((o.order ?? []).map((c, i) => [c, i] as const));
    const gap = o.gap ?? 0;
    let slideEnd = 0;
    const pending: [number, Anim][] = [];
    for (const [c, p] of this.places) {
      const s = o.deal ? { x: stock[0], y: stock[1], up: false, z: 0 } : (starts.get(c) ?? p);
      const moved = Math.round(s.x) !== p.x || Math.round(s.y) !== p.y;
      const flip = s.up !== p.up && !this.reduced;
      if (!moved && !flip) {
        this.sprites.set(c, { ...p, a: null });
        continue;
      }
      const dist = Math.hypot(p.x - s.x, p.y - s.y) / this.ch;
      const dur = moved ? (this.reduced ? 140 : o.deal ? 220 : Math.max(150, Math.min(260, 130 + dist * 30))) : 170;
      const home = this.pileOf(c);
      const a: Anim = {
        sx: s.x,
        sy: s.y,
        sup: s.up,
        t0: now + (order.get(c) ?? 0) * gap,
        dur,
        hold: moved && home >= 0 && !this.reduced ? 60 : 0,
        settle: moved && !this.reduced ? 90 : 0,
        moved,
        flip,
        home: moved ? home : -1,
        batch: this.batch,
        quiet: o.quiet === true || o.deal === true,
        landed: false,
      };
      if (moved) slideEnd = Math.max(slideEnd, a.t0 + dur - now);
      pending.push([c, a]);
      this.sprites.set(c, { ...p, a });
    }
    // an uncovered card turns over once the cards above it have gone
    let end = 0;
    for (const [, a] of pending) {
      if (!a.moved && !o.order?.length && !o.deal) a.t0 = now + slideEnd;
      end = Math.max(end, a.t0 - now + a.dur + a.hold + a.settle);
    }
    if (o.deal || o.order?.length) this.busyUntil = now + end;
    this.kick();
    return end;
  }

  /** Nowhere to go: a short shake. */
  shake(cards: number[]): void {
    if (this.reduced) return;
    this.shakeAt = performance.now();
    this.shaking = new Set(cards);
    this.kick();
  }

  /** K11 win: the four piles drain up into the marquee a card at a time, then the marquee fires. */
  drain(done: () => void): void {
    const t = this.table;
    if (!t) return done();
    const now = performance.now();
    const order: number[] = [];
    for (let r = 13; r >= 1; r--) for (let s = 0; s < 4; s++) if ((t.found[s] ?? 0) >= r) order.push(s * 13 + r - 1);
    const step = this.reduced ? 18 : 34;
    order.forEach((c, i) => {
      const sp = this.sprites.get(c);
      if (!sp) return;
      const a: Anim = {
        sx: sp.x,
        sy: sp.y,
        sup: true,
        t0: now + i * step,
        dur: this.reduced ? 160 : 240,
        hold: 0,
        settle: 0,
        moved: true,
        flip: false,
        home: -1,
        batch: 0,
        quiet: true,
        landed: false,
      };
      this.sprites.set(c, { x: sp.x, y: -this.ch * 1.5, up: true, z: sp.z, a });
    });
    const drained = order.length * step + (this.reduced ? 160 : 240);
    const typed = this.reduced ? 0 : WORD.length * 60;
    this.bandAt = now;
    this.wordAt = now + drained;
    this.busyUntil = now + drained + typed + 500;
    this.kick(drained + typed + 500);
    this.timer = setTimeout(done, drained + typed + 500);
  }

  /** Repaint the rail (the clock ticks). */
  redraw(): void {
    this.kick();
  }

  destroy(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.ro.disconnect();
    this.canvas.remove();
  }

  // ---- geometry ----

  private ratio(): number {
    return Math.min(3, Math.max(1, devicePixelRatio || 1));
  }

  private layout(): void {
    const dpr = this.ratio();
    const wCss = Math.min(MAX_W, this.host.clientWidth || 320);
    const top = this.canvas.getBoundingClientRect().top + scrollY;
    const hCss = Math.max(wCss * 1.2, Math.min(wCss * 2.1, innerHeight - top - 32));
    const W = Math.floor(wCss * dpr);
    const H = Math.floor(hCss * dpr);
    if (W === this.W && H === this.H) return;
    this.W = W;
    this.H = H;
    this.gap = Math.max(2, Math.round(W / 110));
    this.cw = Math.floor((W - 8 * this.gap) / 7);
    this.ch = Math.round(this.cw * 1.4);
    this.u = Math.max(1, Math.floor(this.cw / 17));
    this.topY = this.gap;
    this.tabY = this.topY + this.ch + this.gap * 3;
    this.railY = H - this.ch - this.gap * 3;
    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.style.width = `${W / dpr}px`;
    this.canvas.style.height = `${H / dpr}px`;
    this.faces.clear();
    this.backImg = null;
    if (this.table) {
      // land everything where it belongs at the new size
      this.places = this.place(this.table);
      for (const [c, p] of this.places) this.sprites.set(c, { ...p, a: null });
    }
    this.draw(performance.now());
  }

  private colX(i: number): number {
    return this.gap + i * (this.cw + this.gap);
  }

  private foundXY(s: number): [number, number] {
    const span = 4 * this.cw + 3 * this.gap;
    return [Math.round((this.W - span) / 2) + s * (this.cw + this.gap), this.topY];
  }

  private stockXY(): [number, number] {
    return [this.colX(0), this.railY + this.gap * 2];
  }

  private wasteXY(): [number, number] {
    return [this.colX(1), this.railY + this.gap * 2];
  }

  private undoRect(): [number, number, number, number] {
    const x = this.colX(5);
    return [x, this.railY + this.gap * 2, this.colX(6) + this.cw - x, this.ch];
  }

  /** Which foundation a card sits on in the current table, or -1. */
  private pileOf(c: number): number {
    const t = this.table;
    const s = suitOf(c);
    return t && (t.found[s] ?? 0) >= rankOf(c) ? s : -1;
  }

  /** Where every card goes. Columns tighten their fan as they grow so nothing reaches the rail. */
  private place(t: Table): Map<number, Place> {
    const out = new Map<number, Place>();
    let z = 0;
    const [sx, sy] = this.stockXY();
    for (const c of t.stock) out.set(c, { x: sx, y: sy, up: false, z: z++ });
    const [wx, wy] = this.wasteXY();
    for (const c of t.waste) out.set(c, { x: wx, y: wy, up: true, z: z++ });
    t.found.forEach((n, s) => {
      const [fx, fy] = this.foundXY(s);
      for (let r = 0; r < n; r++) out.set(s * 13 + r, { x: fx, y: fy, up: true, z: z++ });
    });
    const room = this.railY - this.gap * 2 - this.tabY;
    t.cols.forEach((col, i) => {
      let fd = Math.round(this.ch * 0.1);
      let fu = this.u * 9;
      const need = col.down.length * fd + Math.max(0, col.up.length - 1) * fu;
      if (this.ch + need > room && need > 0) {
        const k = (room - this.ch) / need;
        fd *= k;
        fu *= k;
      }
      let y = this.tabY;
      const x = this.colX(i);
      for (const c of col.down) {
        out.set(c, { x, y: Math.round(y), up: false, z: z++ });
        y += fd;
      }
      for (const c of col.up) {
        out.set(c, { x, y: Math.round(y), up: true, z: z++ });
        y += fu;
      }
    });
    return out;
  }

  /** Where a card is drawn right now, mid-slide or mid-drag included. */
  private current(c: number, now: number): Place {
    const d = this.drag;
    const off = d?.moved ? d.off.get(c) : undefined;
    const sp = this.sprites.get(c) as Sprite;
    if (d && off) return { x: d.x + off[0], y: d.y + off[1], up: true, z: sp.z };
    const a = sp.a;
    if (!a) return sp;
    const p = easeInOut(clamp01((now - a.t0) / a.dur));
    return { x: a.sx + (sp.x - a.sx) * p, y: a.sy + (sp.y - a.sy) * p, up: p < 0.5 ? a.sup : sp.up, z: sp.z };
  }

  // ---- input ----

  private point(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const k = r.width ? this.canvas.width / r.width : 1;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  }

  private inside(x: number, y: number, rx: number, ry: number, rw: number, rh: number): boolean {
    return x >= rx && x < rx + rw && y >= ry && y < ry + rh;
  }

  private hit(x: number, y: number): Hit | null {
    const t = this.table;
    if (!t) return null;
    const { cw, ch } = this;
    const [sx, sy] = this.stockXY();
    if (this.inside(x, y, sx, sy, cw, ch)) return { k: 'stock' };
    const [ux, uy, uw, uh] = this.undoRect();
    if (this.inside(x, y, ux, uy, uw, uh)) return { k: 'undo' };
    const [wx, wy] = this.wasteXY();
    const w = t.waste[t.waste.length - 1];
    if (w !== undefined && this.inside(x, y, wx, wy, cw, ch)) return { k: 'card', from: { t: 'waste' }, cards: [w] };
    for (let s = 0; s < 4; s++) {
      const [fx, fy] = this.foundXY(s);
      const n = t.found[s] ?? 0;
      if (n && this.inside(x, y, fx, fy, cw, ch)) return { k: 'card', from: { t: 'found', s }, cards: [s * 13 + n - 1] };
    }
    for (let i = 0; i < 7; i++) {
      const col = t.cols[i];
      if (!col || x < this.colX(i) || x >= this.colX(i) + cw) continue;
      for (let k = col.up.length - 1; k >= 0; k--) {
        const p = this.places.get(col.up[k] as number);
        if (p && y >= p.y && y < p.y + ch) return { k: 'card', from: { t: 'col', i, k }, cards: col.up.slice(k) };
      }
    }
    return null;
  }

  private dropAt(x: number, y: number): To | null {
    if (y >= this.railY) return null;
    if (y < this.tabY - this.gap) {
      const [fx] = this.foundXY(0);
      const [lx] = this.foundXY(3);
      return x >= fx - this.gap && x < lx + this.cw + this.gap ? { t: 'found' } : null;
    }
    const i = Math.max(0, Math.min(6, Math.floor((x - this.gap / 2) / (this.cw + this.gap))));
    return { t: 'col', i };
  }

  private down = (e: PointerEvent): void => {
    if (!this.hooks.canPlay() || this.busy || this.drag) return;
    const [x, y] = this.point(e);
    const h = this.hit(x, y);
    if (!h) return;
    if (h.k === 'stock') return this.hooks.onStock();
    if (h.k === 'undo') return this.hooks.onUndo();
    const now = performance.now();
    const off = new Map<number, [number, number]>();
    for (const c of h.cards) {
      const p = this.current(c, now);
      off.set(c, [p.x - x, p.y - y]);
    }
    this.drag = { from: h.from, cards: h.cards, sx: x, sy: y, x, y, off, moved: false };
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety */
    }
  };

  private move = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d) return;
    const [x, y] = this.point(e);
    d.x = x;
    d.y = y;
    if (!d.moved && Math.hypot(x - d.sx, y - d.sy) > this.cw * 0.18) d.moved = true;
    if (d.moved) this.kick();
  };

  private up = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d) return;
    if (!d.moved) {
      this.drag = null;
      this.hooks.onTap(d.from, d.cards);
      return;
    }
    const [x, y] = this.point(e);
    d.x = x;
    d.y = y;
    this.hooks.onDrop(d.from, this.dropAt(x, y));
    if (this.drag && this.table) this.show(this.table); // nobody answered: slide home
  };

  private cancel = (): void => {
    if (this.drag?.moved && this.table) this.show(this.table);
    this.drag = null;
  };

  // ---- the frame loop: runs only while something is moving ----

  private kick(ms = 0): void {
    if (ms) this.busyUntil = Math.max(this.busyUntil, performance.now() + ms);
    if (this.raf || this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    this.raf = 0;
    if (this.dead) return;
    let moving = false;
    for (const sp of this.sprites.values()) {
      const a = sp.a;
      if (!a) continue;
      moving = true;
      if (!a.landed && now >= a.t0 + a.dur) {
        a.landed = true;
        if (a.home >= 0 && !this.reduced) this.pulse[a.home] = now + a.hold;
        if (!a.quiet && a.moved) {
          if (a.home >= 0) this.hooks.onLand(true);
          else if (this.placeFired !== a.batch) {
            this.placeFired = a.batch;
            this.hooks.onLand(false);
          }
        }
      }
      if (now >= a.t0 + a.dur + a.hold + a.settle) sp.a = null;
    }
    this.draw(now);
    const pulsing = this.pulse.some((p) => now - p < 300);
    if (moving || pulsing || this.drag?.moved || now < this.busyUntil || now - this.shakeAt < 240) this.kick();
  };

  // ---- drawing ----

  private shape(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    g.fillRect(x + r, y, w - 2 * r, h);
    g.fillRect(x, y + r, w, h - 2 * r);
  }

  private face(c: number): HTMLCanvasElement {
    const got = this.faces.get(c);
    if (got) return got;
    const { cw, ch, u } = this;
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const g = cv.getContext('2d');
    if (g) {
      const b = Math.max(1, Math.round(u / 2));
      g.fillStyle = this.pal.faceLine;
      this.shape(g, 0, 0, cw, ch, u);
      g.fillStyle = this.pal.face;
      this.shape(g, b, b, cw - 2 * b, ch - 2 * b, u);
      g.fillStyle = isRed(c) ? this.pal.red : this.pal.black;
      glyph(g, RANKS[rankOf(c)] ?? [], u + b, u + b, u);
      const pip = PIPS[suitOf(c)] ?? [];
      glyph(g, pip, cw - b - u - 7 * u, u + b, u);
      const strip = 9 * u + b;
      const big = Math.max(u, Math.floor(Math.min(cw - 4 * u, ch - strip - 3 * u) / 7));
      glyph(g, pip, Math.round((cw - 7 * big) / 2), Math.round(strip + (ch - strip - b - 7 * big) / 2), big);
    }
    this.faces.set(c, cv);
    return cv;
  }

  private back(): HTMLCanvasElement {
    if (this.backImg) return this.backImg;
    const { cw, ch, u } = this;
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const g = cv.getContext('2d');
    if (g) {
      const b = Math.max(1, Math.round(u / 2));
      g.fillStyle = this.pal.faceLine;
      this.shape(g, 0, 0, cw, ch, u);
      g.fillStyle = this.pal.back;
      this.shape(g, b, b, cw - 2 * b, ch - 2 * b, u);
      // the matte hairline pattern: a fine diagonal lattice inside a margin
      const m = u * 2;
      const step = u * 3;
      const lw = Math.max(1, Math.floor(u / 3));
      g.fillStyle = this.pal.backLine;
      for (let y = m; y < ch - m; y += lw) {
        for (let x = m; x < cw - m; x += lw) {
          const i = x - m + (y - m);
          const j = x - m - (y - m) + ch * 4;
          if (i % step < lw || j % step < lw) g.fillRect(x, y, lw, lw);
        }
      }
    }
    this.backImg = cv;
    return cv;
  }

  private outline(x: number, y: number, w: number, h: number, c: string): void {
    const g = this.g;
    const b = Math.max(1, Math.round(this.u / 2));
    g.fillStyle = c;
    g.fillRect(x + this.u, y, w - 2 * this.u, b);
    g.fillRect(x + this.u, y + h - b, w - 2 * this.u, b);
    g.fillRect(x, y + this.u, b, h - 2 * this.u);
    g.fillRect(x + w - b, y + this.u, b, h - 2 * this.u);
  }

  private drawCard(c: number, p: Place, o: { sx?: number; sy?: number; lift?: number; dx?: number } = {}): void {
    const g = this.g;
    const w = Math.max(1, Math.round(this.cw * (o.sx ?? 1)));
    const h = Math.round(this.ch * (o.sy ?? 1));
    const x = Math.round(p.x + (this.cw - w) / 2 + (o.dx ?? 0));
    const y = Math.round(p.y + (this.ch - h) / 2 - (o.lift ?? 0));
    if ((o.lift ?? 0) > 0) {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x + this.u, y + this.u * 3, w, h);
    }
    g.drawImage(p.up ? this.face(c) : this.back(), x, y, w, h);
  }

  private draw(now: number): void {
    const g = this.g;
    const pal = this.pal;
    const t = this.table;
    const { cw, ch, u, W, H } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);

    // the rail
    g.fillStyle = pal.rail;
    g.fillRect(0, this.railY, W, H - this.railY);
    g.fillStyle = pal.railLine;
    g.fillRect(0, this.railY, W, Math.max(1, Math.round(u / 2)));

    // empty places
    for (let s = 0; s < 4; s++) {
      const [fx, fy] = this.foundXY(s);
      this.outline(fx, fy, cw, ch, pal.slot);
      g.fillStyle = pal.slotPip;
      const k = Math.max(u, Math.floor(cw / 14));
      glyph(g, PIPS[s] ?? [], Math.round(fx + (cw - 7 * k) / 2), Math.round(fy + (ch - 7 * k) / 2), k);
    }
    for (let i = 0; i < 7; i++) this.outline(this.colX(i), this.tabY, cw, ch, pal.slot);
    const [sx, sy] = this.stockXY();
    this.outline(sx, sy, cw, ch, pal.slot);
    if (t && !t.stock.length && t.waste.length) {
      g.fillStyle = pal.faint;
      const k = Math.max(u, Math.floor(cw / 12));
      glyph(g, RING, Math.round(sx + (cw - 7 * k) / 2), Math.round(sy + (ch - 7 * k) / 2), k);
    }
    const [wx, wy] = this.wasteXY();
    this.outline(wx, wy, cw, ch, pal.slot);
    this.drawHud();

    // cards: still ones by depth, then moving ones, then the drag
    const d = this.drag?.moved ? this.drag : null;
    const still: [number, Sprite][] = [];
    const moving: [number, Sprite][] = [];
    for (const e of this.sprites) {
      if (d?.off.has(e[0])) continue;
      (e[1].a && now >= e[1].a.t0 - 1 ? moving : still).push(e);
    }
    still.sort((a, b) => a[1].z - b[1].z);
    moving.sort((a, b) => (a[1].a?.t0 ?? 0) - (b[1].a?.t0 ?? 0) || a[1].z - b[1].z);
    const sh = now - this.shakeAt;
    const shake = (c: number) => (sh < 220 && this.shaking.has(c) ? Math.sin(sh * 0.09) * u * 2 * (1 - sh / 220) : 0);
    for (const [c, sp] of still) {
      const a = sp.a;
      this.drawCard(c, a ? { x: a.sx, y: a.sy, up: a.sup, z: 0 } : sp, { dx: shake(c) });
    }
    for (const [c, sp] of moving) this.drawMoving(c, sp, now);
    if (d) for (const c of d.cards) this.drawCard(c, this.current(c, now), { sx: 1.04, sy: 1.04, lift: u * 2 });

    // a pile that just took a card: its pip pulses in the accent, once
    for (let s = 0; s < 4; s++) {
      const q = (now - (this.pulse[s] ?? -1e9)) / 280;
      if (q < 0 || q >= 1) continue;
      const [fx, fy] = this.foundXY(s);
      const strip = 9 * u;
      const big = Math.max(u, Math.floor(Math.min(cw - 4 * u, ch - strip - 3 * u) / 7));
      const k = Math.max(1, Math.round(big * (1 + 0.25 * Math.sin(Math.PI * q))));
      g.fillStyle = alpha(pal.red, 1 - q * 0.6);
      glyph(g, PIPS[s] ?? [], Math.round(fx + (cw - 7 * k) / 2), Math.round(fy + strip + (ch - strip - 7 * k) / 2), k);
    }

    if (this.bandAt >= 0) this.marquee(now);
  }

  private drawMoving(c: number, sp: Sprite, now: number): void {
    const a = sp.a as Anim;
    const t = now - a.t0;
    if (t < a.dur) {
      const p = easeInOut(clamp01(t / a.dur));
      const pos = { x: a.sx + (sp.x - a.sx) * p, y: a.sy + (sp.y - a.sy) * p, up: a.flip && p < 0.5 ? a.sup : sp.up, z: 0 };
      const lift = a.moved && !this.reduced ? Math.sin(Math.PI * p) : 0;
      this.drawCard(c, pos, {
        sx: (a.flip ? Math.max(0.06, Math.abs(Math.cos(Math.PI * p))) : 1) * (1 + 0.05 * lift),
        sy: 1 + 0.05 * lift,
        lift: lift * this.u * 2,
      });
      return;
    }
    if (t < a.dur + a.hold) return this.drawCard(c, sp, { sx: 1.08, sy: 1.08 }); // hit-stop
    const q = 1 - (t - a.dur - a.hold) / Math.max(1, a.settle);
    this.drawCard(c, sp, { sx: 1 + 0.06 * q, sy: 1 - 0.06 * q });
  }

  private drawHud(): void {
    const g = this.g;
    const pal = this.pal;
    const hud = this.hooks.hud();
    const { cw, ch, u } = this;
    const y = this.railY + this.gap * 2;
    const fs = Math.max(6, Math.round(cw * 0.15));
    g.font = `${fs}px ${pal.fontPixel}`;
    g.textBaseline = 'middle';
    const x0 = this.colX(2) + u;
    const x1 = this.colX(5) - this.gap - u;
    const row = (label: string, value: string, yy: number) => {
      g.textAlign = 'left';
      g.fillStyle = pal.label;
      g.fillText(label, x0, yy);
      g.textAlign = 'right';
      g.fillStyle = pal.value;
      g.fillText(value, x1, yy);
    };
    row('TIME', hud.time, Math.round(y + ch * 0.32));
    row('MOVES', String(hud.moves), Math.round(y + ch * 0.68));
    const [ux, uy, uw, uh] = this.undoRect();
    this.outline(ux, uy, uw, uh, hud.canUndo ? pal.label : pal.slot);
    g.textAlign = 'center';
    g.fillStyle = hud.canUndo ? pal.value : pal.faint;
    g.font = `${Math.max(6, Math.round(cw * 0.2))}px ${pal.fontPixel}`;
    g.fillText('UNDO', Math.round(ux + uw / 2), Math.round(uy + uh / 2));
  }

  /** The cartridge's own marquee along the top edge: the piles drain into it, then it fires. */
  private marquee(now: number): void {
    const g = this.g;
    const { W, u, ch } = this;
    const h = Math.round(ch * 0.62);
    const b = Math.max(1, Math.round(u / 2));
    g.fillStyle = this.pal.bg;
    g.fillRect(0, 0, W, h);
    g.fillStyle = this.pal.red;
    g.fillRect(0, h - b, W, b);
    if (this.wordAt < 0 || now < this.wordAt) return;
    g.fillRect(0, 0, W, b);
    const shown = this.reduced ? WORD.length : Math.min(WORD.length, Math.floor((now - this.wordAt) / 60) + 1);
    const px = Math.floor(Math.min(h * 0.5, (W * 0.8) / WORD.length));
    g.font = `${px}px ${this.pal.fontPixel}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const full = g.measureText(WORD).width;
    g.fillText(WORD.slice(0, shown), Math.round((W - full) / 2), Math.round(h / 2));
  }
}
