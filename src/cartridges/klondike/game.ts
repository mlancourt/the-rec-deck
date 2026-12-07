// One game of Klondike as a plain value: the table, every earlier table (undo), the counters and the clock.
// Pure. This is what goes into ctx.save after every action (K8).

import type { GameResult } from '../../shell/contract';
import { apply, deal, type Action, type Table } from './rules';

/** K7: no gap between two actions counts for more than this. */
export const GAP_CAP_MS = 30_000;

export interface Game {
  v: 1;
  deal: number; // 1..3000, the list number
  table: Table;
  past: Table[]; // undo: every earlier table, oldest first
  moves: number;
  undos: number;
  passes: number;
  ms: number; // play time so far
  last: number | null; // epoch ms of the last action; null until the first
}

export function newGame(dealNo: number, seed: number): Game {
  return { v: 1, deal: dealNo, table: deal(seed), past: [], moves: 0, undos: 0, passes: 0, ms: 0, last: null };
}

/** K7: the clock starts on the first action; each later action adds the gap since the last, capped. */
function clock(g: Game, now: number): Pick<Game, 'ms' | 'last'> {
  return { ms: g.last === null ? 0 : g.ms + Math.min(GAP_CAP_MS, Math.max(0, now - g.last)), last: now };
}

/** What the clock reads at `now` between actions. */
export function clockAt(g: Game, now: number): number {
  return g.last === null ? 0 : g.ms + Math.min(GAP_CAP_MS, Math.max(0, now - g.last));
}

export function act(g: Game, a: Action, now: number): Game | null {
  const table = apply(g.table, a);
  if (!table) return null;
  return {
    ...g,
    ...clock(g, now),
    table,
    past: [...g.past, g.table],
    moves: g.moves + 1,
    passes: g.passes + (a.a === 'turn' ? 1 : 0),
  };
}

/** K5: back to the exact table before the last action. Counted. */
export function undo(g: Game, now: number): Game | null {
  const prev = g.past[g.past.length - 1];
  if (!prev) return null;
  return { ...g, ...clock(g, now), table: prev, past: g.past.slice(0, -1), undos: g.undos + 1 };
}

const meta = (g: Game) => ({ deal: g.deal, moves: g.moves, undos: g.undos, passes: g.passes });
const seconds = (g: Game) => Math.max(1, Math.round(g.ms / 1000));

/** S1: 10,000 less 10 a second, 100 an undo, 200 a pass (each turn of the waste); never under 1,000. */
export const COST = { second: 10, undo: 100, pass: 200 } as const;
export function score(s: number, undos: number, passes: number): number {
  return Math.max(1000, 10_000 - COST.second * s - COST.undo * undos - COST.pass * passes);
}

/** K9 + S2: a win, with its score (S1) from the same rounded seconds it reports. */
export function winResult(g: Game, game: string, date: string): GameResult {
  const s = seconds(g);
  return { game, date, outcome: 'win', score: score(s, g.undos, g.passes), duration_s: s, meta: meta(g) };
}

/** K9: leaving a deal for a new one. A loss after any action; nothing if none was taken. */
export function newDealResult(g: Game, game: string, date: string): GameResult | null {
  if (g.last === null) return null;
  return { game, date, outcome: 'loss', duration_s: seconds(g), meta: meta(g) };
}

const isCards = (a: unknown): a is number[] =>
  Array.isArray(a) && a.every((c) => Number.isInteger(c) && c >= 0 && c < 52);

function isTable(t: unknown): t is Table {
  const x = t as Table | null;
  if (!x || !isCards(x.stock) || !isCards(x.waste) || !Array.isArray(x.found) || !Array.isArray(x.cols)) return false;
  if (x.found.length !== 4 || !x.found.every((n) => Number.isInteger(n) && n >= 0 && n <= 13)) return false;
  if (x.cols.length !== 7 || !x.cols.every((c) => c && isCards(c.down) && isCards(c.up))) return false;
  const all = [...x.stock, ...x.waste, ...x.cols.flatMap((c) => [...c.down, ...c.up])];
  x.found.forEach((n, s) => {
    for (let r = 0; r < n; r++) all.push(s * 13 + r);
  });
  return all.length === 52 && new Set(all).size === 52;
}

/** A saved game we can trust, or null. */
export function fromSave(raw: unknown): Game | null {
  const g = raw as Game | null;
  if (!g || g.v !== 1 || !Number.isInteger(g.deal) || !isTable(g.table) || !Array.isArray(g.past)) return null;
  if (!g.past.every(isTable)) return null;
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!n(g.moves) || !n(g.undos) || !n(g.passes) || !n(g.ms) || !(g.last === null || n(g.last))) return null;
  return g;
}
