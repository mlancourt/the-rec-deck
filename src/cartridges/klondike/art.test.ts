import { describe, expect, it } from 'vitest';
import type { ThemeTokens } from '../../shell/contract';
import { BIG, EMBLEMS, fit, GAP, paintBack, paintEmpty, paintFace, PIPS, RANKS, T, TONES } from './art';
import { buildPalette, mix } from './palette';

const mask = (g: readonly string[]) => g.map((r) => r.replace(/[^.]/g, '#'));
const mirrored = (g: readonly string[]) => g.every((r) => r === [...r].reverse().join(''));
const diff = (a: readonly string[], b: readonly string[]) => {
  let n = 0;
  const w = Math.max(...a.map((r) => r.length), ...b.map((r) => r.length));
  for (let y = 0; y < 13; y++) for (let x = 0; x < w; x++) if ((a[y]?.charAt(x) || '.') !== (b[y]?.charAt(x) || '.')) n++;
  return n;
};
const used = (g: readonly string[]) => new Set(g.join('').replace(/\./g, '')).size;

describe('the grids (C2–C4)', () => {
  it('ranks: 13 rows of ink and in-between, equal widths, at most 9 wide (the 10 at most 14)', () => {
    for (let r = 1; r <= 13; r++) {
      const g = RANKS[r] ?? [];
      expect(g).toHaveLength(13);
      const w = g[0]?.length ?? 0;
      for (const row of g) {
        expect(row).toMatch(/^[.#+]+$/);
        expect(row).toHaveLength(w);
      }
      expect(w).toBeLessThanOrEqual(r === 10 ? 14 : 9);
    }
  });

  it('ranks are all different, and 6/8, 8/9, 6/9, 3/8 differ in at least six cells', () => {
    const all = Array.from({ length: 13 }, (_, i) => (RANKS[i + 1] ?? []).join('|'));
    expect(new Set(all).size).toBe(13);
    for (const [a, b] of [
      [6, 8],
      [8, 9],
      [6, 9],
      [3, 8],
    ] as const)
      expect(diff(RANKS[a] ?? [], RANKS[b] ?? [])).toBeGreaterThanOrEqual(6);
  });

  it('index pips are 11x11, big pips 19x19, emblems 23x23, every pip left-right symmetric', () => {
    for (const g of PIPS) {
      expect(g).toHaveLength(11);
      for (const row of g) expect(row).toMatch(/^[.#+]{11}$/);
      expect(mirrored(g)).toBe(true);
    }
    for (const g of BIG) {
      expect(g).toHaveLength(19);
      for (const row of g) expect(row).toMatch(/^[.1-5]{19}$/);
      expect(mirrored(mask(g))).toBe(true);
    }
    for (const g of Object.values(EMBLEMS)) {
      expect(g).toHaveLength(23);
      for (const row of g) expect(row).toMatch(/^[.1-5]{23}$/);
    }
  });

  it('every big pip and emblem uses at least four of its five ramp tones', () => {
    for (const g of [...BIG, ...Object.values(EMBLEMS)]) expect(used(g)).toBeGreaterThanOrEqual(4);
  });
});

describe('the fit (C8, C9)', () => {
  it('draws 4 device pixels per art pixel on any iPhone 375–440 wide, cards 32 to 39 wide', () => {
    const want: [number, number][] = [
      [975, 32],
      [1020, 34],
      [1140, 38],
      [1170, 39],
    ];
    for (const [W, A] of want) {
      const f = fit(W);
      expect(f.k).toBe(4);
      expect(f.A).toBe(A);
      expect(f.B).toBe(Math.round(A * 1.4));
      expect((7 * f.A + 6 * GAP) * f.k).toBeLessThanOrEqual(W);
      expect(f.x0).toBeGreaterThanOrEqual(0);
    }
  });

  it('fits the widest index row, the 10 and its pip, inside a card 32 wide', () => {
    const A = 32;
    const ten = RANKS[10]?.[0]?.length ?? 99;
    expect(2 + ten).toBeLessThan(A - 13); // the rank from column 2, the pip ending on column A - 3
  });
});

describe('the painter (C12)', () => {
  const closed = (t: Uint8Array, A: number, B: number) => {
    for (let y = 0; y < B; y++)
      for (let x = 0; x < A; x++) {
        const v = t[y * A + x];
        const ex = x === 0 || x === A - 1;
        const ey = y === 0 || y === B - 1;
        if (ex && ey) expect(v).toBe(T.NONE);
        else if (ex || ey) expect(v).toBe(T.OUT);
        else if ((x === 1 || x === A - 2) && (y === 1 || y === B - 2)) expect(v).toBe(T.OUT);
      }
  };

  it('is pure: the same card at the same size paints the same', () => {
    expect(paintFace(37, 32, 45)).toEqual(paintFace(37, 32, 45));
    expect(paintBack(39, 55)).toEqual(paintBack(39, 55));
    expect(paintEmpty(32, 45, 2)).toEqual(paintEmpty(32, 45, 2));
  });

  it('paints all 52 faces and the back with legal tones and a closed outline, at A = 32 and A = 39', () => {
    for (const A of [32, 39]) {
      const B = Math.round(A * 1.4);
      const all = [...Array.from({ length: 52 }, (_, c) => paintFace(c, A, B)), paintBack(A, B)];
      for (const t of all) {
        expect(t).toHaveLength(A * B);
        for (const v of t) expect(v).toBeLessThan(TONES);
        closed(t, A, B);
      }
    }
  });
});

describe('the ramps (C5)', () => {
  const theme: ThemeTokens = {
    bg: '#0a0a0b',
    bgRaise: '#121213',
    bgSink: '#050506',
    bgChip: '#1a1a1c',
    line: '#2a2a2e',
    lineSoft: '#1d1d20',
    text: '#dcd6c8',
    textDim: '#9d978b',
    textFaint: '#69645b',
    accent: '#ff8c1a',
    good: '#7dc98f',
    warn: '#e6c25a',
    bad: '#ef5a4e',
    info: '#9bb4c4',
    radius: '6px',
    fontPixel: 'mono',
    fontBody: 'sans',
  };

  it('resolve to distinct tones, and no card tone is the accent', () => {
    const pal = buildPalette(theme);
    for (const ramp of [pal.black, pal.red, pal.steel]) {
      expect(ramp).toHaveLength(5);
      expect(new Set(ramp).size).toBe(5);
    }
    expect(new Set(pal.face).size).toBe(3);
    for (const tones of pal.card) {
      expect(tones).toHaveLength(TONES);
      expect(tones).not.toContain(theme.accent);
      expect(tones).not.toContain(pal.accent);
      expect(tones).not.toContain(mix(theme.accent, theme.accent, 0)); // the accent as rgb()
    }
  });
});
