// The deal checker (K2). A dev tool and a test, never shipped: nothing in mount()'s imports reaches this file.
// Depth-first search under a node cap. It returns a full winning line in real actions (draws, turns, moves,
// and the auto-finish), so a caller can replay it through the real rules. Null means "not proven", not "lost".

import { apply, finishLine, finishing, isRed, rankOf, suitOf, type Action, type From, type Table } from './rules';

/** With draw one and unlimited passes every stock or waste card can be reached: the draws (and turn) that make
 *  talon card `i` the waste top. The talon is the waste bottom-up, then the stock top-down; draws and turns keep it in order. */
function reach(t: Table, i: number): { t: Table; line: Action[] } {
  const talon = [...t.waste, ...[...t.stock].reverse()];
  const p = t.waste.length;
  const line: Action[] = [];
  if (i + 1 >= p) for (let k = p; k < i + 1; k++) line.push({ a: 'draw' });
  else {
    for (let k = p; k < talon.length; k++) line.push({ a: 'draw' });
    line.push({ a: 'turn' });
    for (let k = 0; k < i + 1; k++) line.push({ a: 'draw' });
  }
  const n: Table = { ...t, waste: talon.slice(0, i + 1), stock: talon.slice(i + 1).reverse() };
  return { t: n, line };
}

/** A card can go home without ever being wanted back: both opposite-colour piles are at least one below it. */
function safe(t: Table, c: number): boolean {
  const r = rankOf(c);
  if (r <= 2) return true;
  const red = isRed(c);
  return t.found.every((n, s) => (s === 1 || s === 2) === red || n >= r - 1);
}

function key(t: Table): string {
  let k = String.fromCharCode(...t.found.map((n) => 65 + n));
  for (const c of t.cols) k += '|' + String.fromCharCode(48 + c.down.length, ...c.up.map((x) => 100 + x));
  return k;
}

interface Step {
  line: Action[];
  t: Table;
}

function step(t: Table, line: Action[], act: Action): Step | null {
  const n = apply(t, act);
  return n ? { t: n, line: [...line, act] } : null;
}

/** Candidate moves, most useful first. Foundation-to-tableau and pointless shuffles are not tried. */
function candidates(t: Table): Step[] {
  const out: Step[] = [];
  const talon = [...t.waste, ...[...t.stock].reverse()];
  const push = (s: Step | null) => {
    if (s) out.push(s);
  };
  const tops = (fn: (from: From, c: number) => void) =>
    t.cols.forEach((col, i) => {
      const c = col.up[col.up.length - 1];
      if (c !== undefined) fn({ t: 'col', i, k: col.up.length - 1 }, c);
    });

  // 1. tableau to foundation
  tops((from) => push(step(t, [], { a: 'move', from, to: { t: 'found' } })));
  // 2. whole face-up runs that uncover a card or empty a column, deepest pile first
  const order = t.cols.map((_, i) => i).sort((a, b) => (t.cols[b]?.down.length ?? 0) - (t.cols[a]?.down.length ?? 0));
  for (const i of order) {
    const col = t.cols[i];
    const head = col?.up[0];
    if (!col || head === undefined || (!col.down.length && rankOf(head) === 13)) continue;
    for (let j = 0; j < 7; j++) push(step(t, [], { a: 'move', from: { t: 'col', i, k: 0 }, to: { t: 'col', i: j } }));
  }
  // 3. talon to foundation, then to tableau
  talon.forEach((c, i) => {
    if (t.found[suitOf(c)] !== rankOf(c) - 1) return;
    const r = reach(t, i);
    push(step(r.t, r.line, { a: 'move', from: { t: 'waste' }, to: { t: 'found' } }));
  });
  talon.forEach((_, i) => {
    const r = reach(t, i);
    for (let j = 0; j < 7; j++) push(step(r.t, r.line, { a: 'move', from: { t: 'waste' }, to: { t: 'col', i: j } }));
  });
  // 4. part of a run, when the card it leaves on top can then go home
  t.cols.forEach((col, i) => {
    for (let k = 1; k < col.up.length; k++) {
      const under = col.up[k - 1] as number;
      if (t.found[suitOf(under)] !== rankOf(under) - 1) continue;
      for (let j = 0; j < 7; j++) push(step(t, [], { a: 'move', from: { t: 'col', i, k }, to: { t: 'col', i: j } }));
    }
  });
  return out;
}

/** Send home every card that can never be wanted back. */
function settle(t: Table, line: Action[]): Step {
  let cur: Step = { t, line };
  for (let moved = true; moved; ) {
    moved = false;
    for (let i = 0; i < 7 && !moved; i++) {
      const col = cur.t.cols[i];
      const c = col?.up[col.up.length - 1];
      if (col && c !== undefined && cur.t.found[suitOf(c)] === rankOf(c) - 1 && safe(cur.t, c)) {
        const s = step(cur.t, cur.line, { a: 'move', from: { t: 'col', i, k: col.up.length - 1 }, to: { t: 'found' } });
        if (s) {
          cur = s;
          moved = true;
        }
      }
    }
  }
  return cur;
}

/** A full winning line from `start`, or null if none was found within `cap` positions. */
export function solve(start: Table, cap = 100_000): Action[] | null {
  const seen = new Set<string>();
  let nodes = 0;
  const dfs = (s: Step): Action[] | null => {
    const cur = settle(s.t, s.line);
    if (finishing(cur.t)) return [...cur.line, ...finishLine(cur.t)];
    const k = key(cur.t);
    if (seen.has(k) || ++nodes > cap) return null;
    seen.add(k);
    for (const c of candidates(cur.t)) {
      const found = dfs({ t: c.t, line: [...cur.line, ...c.line] });
      if (found) return found;
      if (nodes > cap) return null;
    }
    return null;
  };
  return dfs({ t: start, line: [] });
}
