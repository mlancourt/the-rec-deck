import { describe, expect, it } from 'vitest';
import { bestOf, type ResultRecord } from '../../../worker/src/streaks';
import { DEALS } from './deals';
import { act, clockAt, GAP_CAP_MS, newDealResult, newGame, score, undo, winResult, type Game } from './game';
import { manifest } from './index';
import { apply, bestTo, deal, finishLine, finishing, shuffle, won, type Action, type Col, type Table } from './rules';
import { solve } from './solver';

const S = 0; // spades
const H = 1; // hearts
const D = 2; // diamonds
const C = 3; // clubs
const card = (rank: number, suit: number) => suit * 13 + rank - 1;

/** A table from parts; every card not placed is parked face down in column 6 so the deck stays whole. */
function table(p: { stock?: number[]; waste?: number[]; found?: number[]; cols?: Partial<Col>[] }): Table {
  const found = p.found ?? [0, 0, 0, 0];
  const cols: Col[] = Array.from({ length: 7 }, (_, i) => ({ down: [...(p.cols?.[i]?.down ?? [])], up: [...(p.cols?.[i]?.up ?? [])] }));
  const used = new Set([...(p.stock ?? []), ...(p.waste ?? []), ...cols.flatMap((c) => [...c.down, ...c.up])]);
  found.forEach((n, s) => {
    for (let r = 0; r < n; r++) used.add(s * 13 + r);
  });
  const park = cols[6] as Col;
  for (let c = 0; c < 52; c++) if (!used.has(c)) park.down.unshift(c);
  return { stock: p.stock ?? [], waste: p.waste ?? [], found, cols };
}

const game = (t: Table): Game => ({ ...newGame(1, 1), table: t });
const move = (from: Extract<Action, { a: 'move' }>['from'], to: Extract<Action, { a: 'move' }>['to']): Action => ({ a: 'move', from, to });

describe('the shuffle', () => {
  it('is deterministic: one seed, one deal', () => {
    expect(shuffle(1742)).toEqual(shuffle(1742));
    expect(deal(1742)).toEqual(deal(1742));
    expect([...shuffle(1742)].sort((a, b) => a - b)).toEqual(Array.from({ length: 52 }, (_, i) => i));
    expect(shuffle(1742)).not.toEqual(shuffle(1743));
  });

  it('deals seven columns, the last card of each face up, and 24 to the stock', () => {
    const t = deal(7);
    t.cols.forEach((c, i) => {
      expect(c.down.length).toBe(i);
      expect(c.up.length).toBe(1);
    });
    expect(t.stock.length).toBe(24);
    expect(t.waste).toEqual([]);
  });
});

describe('the rules (K1)', () => {
  it('draws one from the stock, and turns the waste over only when the stock is empty', () => {
    const t = table({ stock: [card(2, S), card(3, S)] });
    const d = apply(t, { a: 'draw' }) as Table;
    expect(d.stock).toEqual([card(2, S)]);
    expect(d.waste).toEqual([card(3, S)]);
    expect(apply(d, { a: 'turn' })).toBeNull();
    const empty = apply(d, { a: 'draw' }) as Table;
    expect(apply(empty, { a: 'draw' })).toBeNull();
    expect((apply(empty, { a: 'turn' }) as Table).stock).toEqual([card(2, S), card(3, S)]);
    expect(apply(table({}), { a: 'turn' })).toBeNull();
  });

  it('builds the tableau down in alternating colour', () => {
    const t = table({ cols: [{ up: [card(8, S)] }, { up: [card(7, H)] }, { up: [card(7, C)] }, { up: [card(6, D)] }] });
    expect(apply(t, move({ t: 'col', i: 1, k: 0 }, { t: 'col', i: 0 }))).not.toBeNull(); // red 7 on black 8
    expect(apply(t, move({ t: 'col', i: 2, k: 0 }, { t: 'col', i: 0 }))).toBeNull(); // black on black
    expect(apply(t, move({ t: 'col', i: 3, k: 0 }, { t: 'col', i: 0 }))).toBeNull(); // wrong rank
    expect(apply(t, move({ t: 'col', i: 0, k: 0 }, { t: 'col', i: 1 }))).toBeNull(); // up, not down
    expect(apply(t, move({ t: 'col', i: 1, k: 0 }, { t: 'col', i: 1 }))).toBeNull(); // onto itself
  });

  it('moves a run, and flips the card it uncovers', () => {
    const t = table({ cols: [{ down: [card(2, D)], up: [card(9, H), card(8, S)] }, { up: [card(10, C)] }] });
    const n = apply(t, move({ t: 'col', i: 0, k: 0 }, { t: 'col', i: 1 })) as Table;
    expect(n.cols[1]?.up).toEqual([card(10, C), card(9, H), card(8, S)]);
    expect(n.cols[0]).toEqual({ down: [], up: [card(2, D)] });
  });

  it('fills an empty column with a king, or a run headed by one, only', () => {
    const t = table({ cols: [{}, { up: [card(13, H), card(12, S)] }, { up: [card(12, D)] }] });
    expect(apply(t, move({ t: 'col', i: 1, k: 0 }, { t: 'col', i: 0 }))).not.toBeNull();
    expect(apply(t, move({ t: 'col', i: 1, k: 1 }, { t: 'col', i: 0 }))).toBeNull();
    expect(apply(t, move({ t: 'col', i: 2, k: 0 }, { t: 'col', i: 0 }))).toBeNull();
  });

  it('builds foundations up by suit from the ace, one card at a time', () => {
    const t = table({
      waste: [card(1, H)],
      found: [1, 0, 0, 0],
      cols: [{ up: [card(2, S)] }, { up: [card(2, C)] }, { up: [card(3, D), card(2, S)] }],
    });
    expect(apply(t, move({ t: 'waste' }, { t: 'found' }))?.found).toEqual([1, 1, 0, 0]);
    expect(apply(t, move({ t: 'col', i: 0, k: 0 }, { t: 'found' }))?.found).toEqual([2, 0, 0, 0]);
    expect(apply(t, move({ t: 'col', i: 1, k: 0 }, { t: 'found' }))).toBeNull(); // no club ace home
    expect(apply(t, move({ t: 'col', i: 2, k: 0 }, { t: 'found' }))).toBeNull(); // a run never goes home
  });

  it('lets a foundation top come back to the tableau, but not to another foundation', () => {
    const t = table({ found: [0, 5, 0, 0], cols: [{ up: [card(6, S)] }, { up: [card(6, H)] }] });
    const n = apply(t, move({ t: 'found', s: H }, { t: 'col', i: 0 })) as Table;
    expect(n.found).toEqual([0, 4, 0, 0]);
    expect(n.cols[0]?.up).toEqual([card(6, S), card(5, H)]);
    expect(apply(t, move({ t: 'found', s: H }, { t: 'col', i: 1 }))).toBeNull();
    expect(apply(t, move({ t: 'found', s: H }, { t: 'found' }))).toBeNull();
    expect(apply(t, move({ t: 'found', s: S }, { t: 'col', i: 0 }))).toBeNull(); // empty pile
  });

  it('plays waste to tableau, and refuses an empty waste', () => {
    const t = table({ waste: [card(9, D)], cols: [{ up: [card(10, S)] }] });
    expect(apply(t, move({ t: 'waste' }, { t: 'col', i: 0 }))?.cols[0]?.up).toEqual([card(10, S), card(9, D)]);
    expect(apply(table({}), move({ t: 'waste' }, { t: 'col', i: 0 }))).toBeNull();
  });

  it('tap (K4): a foundation first, else the leftmost column that takes it; a king to the first empty column', () => {
    const t = table({
      found: [0, 0, 0, 0],
      cols: [{ up: [card(5, D)] }, { up: [card(10, H)] }, {}, { up: [card(10, D)] }, { up: [card(1, C)] }, { up: [card(13, S)] }, { up: [card(9, C)] }],
    });
    expect(bestTo(t, { t: 'col', i: 4, k: 0 })).toEqual({ t: 'found' });
    expect(bestTo(t, { t: 'col', i: 6, k: 0 })).toEqual({ t: 'col', i: 1 });
    expect(bestTo(t, { t: 'col', i: 5, k: 0 })).toEqual({ t: 'col', i: 2 });
    expect(bestTo(t, { t: 'col', i: 0, k: 0 })).toBeNull();
  });
});

describe('undo (K5)', () => {
  const cases: [string, Table, Action][] = [
    ['a draw', table({ stock: [card(4, S)] }), { a: 'draw' }],
    ['a turn of the waste', table({ waste: [card(4, S), card(5, H)] }), { a: 'turn' }],
    ['a move and the flip it causes', table({ cols: [{ down: [card(2, D)], up: [card(9, H)] }, { up: [card(10, C)] }] }), move({ t: 'col', i: 0, k: 0 }, { t: 'col', i: 1 })],
    ['a card home', table({ waste: [card(1, H)] }), move({ t: 'waste' }, { t: 'found' })],
    ['a card back from home', table({ found: [0, 5, 0, 0], cols: [{ up: [card(6, S)] }] }), move({ t: 'found', s: H }, { t: 'col', i: 0 })],
  ];

  it.each(cases)('returns the exact prior table after %s, and counts it', (_name, t, a) => {
    const g0 = game(t);
    const g1 = act(g0, a, 1000) as Game;
    expect(g1.table).not.toEqual(t);
    const g2 = undo(g1, 2000) as Game;
    expect(g2.table).toEqual(t);
    expect(g2.undos).toBe(1);
    expect(g2.moves).toBe(1);
    expect(undo(g2, 3000)).toBeNull();
  });

  it('counts passes through the stock', () => {
    const g = act(game(table({ waste: [card(4, S)] })), { a: 'turn' }, 0) as Game;
    expect(g.passes).toBe(1);
  });
});

describe('the deal list (K2)', () => {
  it('ships 3,000 distinct seeds', () => {
    expect(DEALS.length).toBe(3000);
    expect(new Set(DEALS).size).toBe(3000);
  });

  it('solves a sample of the shipped seeds again and replays each line through the real rules to a win', () => {
    for (let i = 0; i < 25; i++) {
      const n = Math.floor((i * (DEALS.length - 1)) / 24) + 1;
      const seed = DEALS[n - 1] as number;
      const line = solve(deal(seed));
      expect(line, `deal #${n} (seed ${seed})`).not.toBeNull();
      let g: Game = newGame(n, seed);
      for (const a of line ?? []) g = act(g, a, 0) as Game;
      expect(won(g.table), `deal #${n}`).toBe(true);
    }
  }, 120_000);
});

describe('auto-finish (K6)', () => {
  // everything home but the queens and kings of spades and hearts, face up in two columns
  const done = (): Table => {
    const t: Table = { stock: [], waste: [], found: [11, 11, 13, 13], cols: Array.from({ length: 7 }, () => ({ down: [], up: [] })) };
    (t.cols[0] as Col).up = [card(13, H), card(12, S)];
    (t.cols[3] as Col).up = [card(13, S), card(12, H)];
    return t;
  };

  it('fires only when stock and waste are empty and every tableau card is face up', () => {
    expect(finishing(done())).toBe(true);
    const withStock = done();
    withStock.stock = [(withStock.cols[0] as Col).up.pop() as number];
    expect(finishing(withStock)).toBe(false);
    const withWaste = done();
    withWaste.waste = [(withWaste.cols[0] as Col).up.pop() as number];
    expect(finishing(withWaste)).toBe(false);
    const withDown = done();
    (withDown.cols[0] as Col).down = [(withDown.cols[0] as Col).up.shift() as number];
    expect(finishing(withDown)).toBe(false);
    expect(finishing(deal(1))).toBe(false);
  });

  it('runs every card home: a win is 52 cards home', () => {
    let t = done();
    expect(won(t)).toBe(false);
    for (const a of finishLine(t)) t = apply(t, a) as Table;
    expect(t.found).toEqual([13, 13, 13, 13]);
    expect(won(t)).toBe(true);
  });
});

describe('the clock (K7)', () => {
  it('starts on the first action and caps every gap at 30 seconds', () => {
    let g = newGame(1, 1);
    expect(clockAt(g, 5_000)).toBe(0);
    g = act(g, { a: 'draw' }, 10_000) as Game;
    expect(g.ms).toBe(0);
    g = act(g, { a: 'draw' }, 15_000) as Game;
    expect(g.ms).toBe(5_000);
    g = act(g, { a: 'draw' }, 15_000 + 10 * 60_000) as Game;
    expect(g.ms).toBe(5_000 + GAP_CAP_MS);
    g = undo(g, 15_000 + 10 * 60_000 + 2_000) as Game;
    expect(g.ms).toBe(7_000 + GAP_CAP_MS);
    expect(clockAt(g, g.last as number + 99_000)).toBe(g.ms + GAP_CAP_MS);
  });
});

describe('results (K9)', () => {
  it('reports nothing for a deal with no action taken', () => {
    expect(newDealResult(newGame(12, DEALS[11] as number), 'klondike', '2026-01-02')).toBeNull();
  });

  it('reports a loss for a new deal after one action, without a score', () => {
    const g = act(newGame(12, DEALS[11] as number), { a: 'draw' }, 1) as Game;
    const r = newDealResult(g, 'klondike', '2026-01-02');
    expect(r).toEqual({
      game: 'klondike',
      date: '2026-01-02',
      outcome: 'loss',
      duration_s: 1,
      meta: { deal: 12, moves: 1, undos: 0, passes: 0 },
    });
    expect(r).not.toHaveProperty('score');
  });

  it('reports a win with the play time and its score (S2)', () => {
    const g: Game = { ...newGame(3, DEALS[2] as number), moves: 120, undos: 4, passes: 2, ms: 184_400, last: 1 };
    const r = winResult(g, 'klondike', '2026-01-02');
    expect(r).toEqual({
      game: 'klondike',
      date: '2026-01-02',
      outcome: 'win',
      score: score(184, 4, 2),
      duration_s: 184,
      meta: { deal: 3, moves: 120, undos: 4, passes: 2 },
    });
    expect(r.score).toBe(10_000 - 1_840 - 400 - 400);
  });
});

describe('the score (S1)', () => {
  it('scores the worked example: 3:30, 2 undos, 1 pass is 7,500', () => {
    expect(score(210, 2, 1)).toBe(7_500);
  });

  it('charges 10 a second, 100 an undo and 200 a pass, each alone', () => {
    expect(score(0, 0, 0)).toBe(10_000);
    expect(score(95, 0, 0)).toBe(9_050);
    expect(score(0, 3, 0)).toBe(9_700);
    expect(score(0, 0, 4)).toBe(9_200);
  });

  it('never goes under 1,000: a 20-minute win scores 1,000', () => {
    expect(score(1_200, 0, 0)).toBe(1_000);
    expect(score(900, 0, 0)).toBe(1_000);
    expect(score(1, 999, 999)).toBe(1_000);
  });

  it('is an integer every time, from the rounded seconds the win reports', () => {
    for (const ms of [999, 1_499, 1_500, 61_234, 209_600, 1_234_567]) {
      const g: Game = { ...newGame(1, 1), undos: 3, passes: 1, ms, last: 1 };
      const r = winResult(g, 'klondike', '2026-01-02');
      expect(Number.isInteger(r.score)).toBe(true);
      expect(r.score).toBe(score(r.duration_s, 3, 1));
    }
  });
});

describe('the manifest (S4)', () => {
  it('is SOLITAIRE to the player, klondike to the records, scored by score', () => {
    expect(manifest).toMatchObject({ id: 'klondike', title: 'SOLITAIRE', scoring: 'score', version: '1.3.0' });
  });
});

describe('the best (starting fresh)', () => {
  it('takes the highest score among scored wins and skips the old time-only wins', () => {
    const rec = (n: number, duration_s: number, s?: number): ResultRecord => ({
      game: 'klondike',
      date: '2026-01-02',
      outcome: 'win',
      duration_s,
      ...(s === undefined ? {} : { score: s }),
      result_id: `r${n}`,
      cartridge: { title: n < 3 ? 'KLONDIKE' : 'SOLITAIRE', kind: 'session', scoring: n < 3 ? 'time' : 'score' },
      received_at: `2026-01-02T00:00:0${n}Z`,
    });
    const records = [rec(1, 95), rec(2, 120), rec(3, 300, 7_000), rec(4, 210, 7_500), rec(5, 600, 4_000)];
    expect(bestOf(records, manifest.scoring)).toBe(7_500);
    expect(bestOf(records.slice(0, 2), manifest.scoring)).toBeNull();
  });
});
