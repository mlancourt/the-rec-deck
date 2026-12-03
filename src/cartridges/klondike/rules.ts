// Klondike, draw one, unlimited passes (K1). Pure: tables in, tables out. No DOM, no clock.
// A card is 0..51: suit = card / 13 (0 spades, 1 hearts, 2 diamonds, 3 clubs), rank = card % 13 + 1.

export const suitOf = (c: number): number => Math.floor(c / 13);
export const rankOf = (c: number): number => (c % 13) + 1;
export const isRed = (c: number): boolean => suitOf(c) === 1 || suitOf(c) === 2;

export interface Col {
  down: number[]; // face down, bottom first
  up: number[]; // face up, bottom first
}

export interface Table {
  stock: number[]; // top is last
  waste: number[]; // top is last
  found: number[]; // cards home per suit; the top of suit s is s * 13 + found[s] - 1
  cols: Col[];
}

export type From = { t: 'waste' } | { t: 'found'; s: number } | { t: 'col'; i: number; k: number };
export type To = { t: 'found' } | { t: 'col'; i: number };
export type Action = { a: 'draw' } | { a: 'turn' } | { a: 'move'; from: From; to: To };

/** The same 52 cards for the same seed, on every device (mulberry32 + Fisher–Yates). */
export function shuffle(seed: number): number[] {
  let s = seed >>> 0;
  const rnd = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const x = d[i] as number;
    d[i] = d[j] as number;
    d[j] = x;
  }
  return d;
}

/** Seven columns dealt row by row, the last card of each face up; the other 24 are the stock. */
export function deal(seed: number): Table {
  const d = shuffle(seed);
  const cols: Col[] = Array.from({ length: 7 }, () => ({ down: [], up: [] }));
  let n = 0;
  for (let row = 0; row < 7; row++) {
    for (let i = row; i < 7; i++) {
      const col = cols[i] as Col;
      (i === row ? col.up : col.down).push(d[n++] as number);
    }
  }
  return { stock: d.slice(n), waste: [], found: [0, 0, 0, 0], cols };
}

export function clone(t: Table): Table {
  return {
    stock: [...t.stock],
    waste: [...t.waste],
    found: [...t.found],
    cols: t.cols.map((c) => ({ down: [...c.down], up: [...c.up] })),
  };
}

/** The cards a pick would carry, or null if there is nothing to pick there. */
export function picked(t: Table, from: From): number[] | null {
  if (from.t === 'waste') {
    const c = t.waste[t.waste.length - 1];
    return c === undefined ? null : [c];
  }
  if (from.t === 'found') {
    const n = t.found[from.s] ?? 0;
    return n > 0 ? [from.s * 13 + n - 1] : null;
  }
  const col = t.cols[from.i];
  if (!col || from.k < 0 || from.k >= col.up.length) return null;
  return col.up.slice(from.k);
}

export function fits(t: Table, from: From, to: To): boolean {
  const cards = picked(t, from);
  const c = cards?.[0];
  if (!cards || c === undefined) return false;
  if (to.t === 'found') return from.t !== 'found' && cards.length === 1 && t.found[suitOf(c)] === rankOf(c) - 1;
  const col = t.cols[to.i];
  if (!col || (from.t === 'col' && from.i === to.i)) return false;
  const top = col.up[col.up.length - 1];
  if (top === undefined) return col.down.length === 0 && rankOf(c) === 13;
  return rankOf(top) === rankOf(c) + 1 && isRed(top) !== isRed(c);
}

/** The table after `act`, or null if it is not legal. Uncovering a face-down card flips it as part of the move. */
export function apply(t: Table, act: Action): Table | null {
  if (act.a === 'draw') {
    if (!t.stock.length) return null;
    const n = clone(t);
    n.waste.push(n.stock.pop() as number);
    return n;
  }
  if (act.a === 'turn') {
    if (t.stock.length || !t.waste.length) return null;
    const n = clone(t);
    n.stock = n.waste.reverse();
    n.waste = [];
    return n;
  }
  const { from, to } = act;
  if (!fits(t, from, to)) return null;
  const cards = picked(t, from) as number[];
  const n = clone(t);
  if (from.t === 'waste') n.waste.pop();
  else if (from.t === 'found') n.found[from.s] = (n.found[from.s] ?? 0) - 1;
  else {
    const col = n.cols[from.i] as Col;
    col.up.splice(from.k);
    if (!col.up.length && col.down.length) col.up.push(col.down.pop() as number);
  }
  if (to.t === 'found') {
    const s = suitOf(cards[0] as number);
    n.found[s] = (n.found[s] ?? 0) + 1;
  } else (n.cols[to.i] as Col).up.push(...cards);
  return n;
}

/** K4: a foundation if one takes it, else the leftmost column that does. */
export function bestTo(t: Table, from: From): To | null {
  if (fits(t, from, { t: 'found' })) return { t: 'found' };
  for (let i = 0; i < t.cols.length; i++) if (fits(t, from, { t: 'col', i })) return { t: 'col', i };
  return null;
}

export const won = (t: Table): boolean => t.found.every((n) => n === 13);

/** K6: stock and waste empty, every tableau card face up. */
export const finishing = (t: Table): boolean =>
  !t.stock.length && !t.waste.length && t.cols.every((c) => !c.down.length);

/** The cards running home, lowest first. Only meaningful when `finishing(t)`. */
export function finishLine(t: Table): Action[] {
  const line: Action[] = [];
  let cur = t;
  for (;;) {
    let best = -1;
    let rank = 99;
    cur.cols.forEach((c, i) => {
      const top = c.up[c.up.length - 1];
      if (top !== undefined && cur.found[suitOf(top)] === rankOf(top) - 1 && rankOf(top) < rank) {
        best = i;
        rank = rankOf(top);
      }
    });
    if (best < 0) return line;
    const col = cur.cols[best] as Col;
    const act: Action = { a: 'move', from: { t: 'col', i: best, k: col.up.length - 1 }, to: { t: 'found' } };
    line.push(act);
    cur = apply(cur, act) as Table;
  }
}
