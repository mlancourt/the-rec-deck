import { describe, expect, it } from 'vitest';
import type { ThemeTokens } from '../../shell/contract';
import { GRIDS, KINDS, N, tones } from './art';
import { SCRAMBLE } from './board';
import { buildPalette } from './palette';

const rowsOf = (g: readonly string[]) => g.map((r, y) => (/[0-7]/.test(r) ? y : -1)).filter((y) => y >= 0);

describe('the 16-bit pieces', () => {
  it('are six full 32x32 grids of legal characters', () => {
    expect(N).toBe(32);
    expect(KINDS).toHaveLength(6);
    for (const k of KINDS) {
      expect(GRIDS[k]).toHaveLength(32);
      for (const row of GRIDS[k]) expect(row).toMatch(/^[.0-7]{32}$/);
    }
  });

  it('keep inside rows and columns 2-29, feet on row 29', () => {
    for (const k of KINDS) {
      const g = GRIDS[k];
      g.forEach((row, y) => {
        [...row].forEach((ch, x) => {
          if (ch !== '.') {
            expect(x).toBeGreaterThanOrEqual(2);
            expect(x).toBeLessThanOrEqual(29);
            expect(y).toBeGreaterThanOrEqual(2);
            expect(y).toBeLessThanOrEqual(29);
          }
        });
      });
      expect(Math.max(...rowsOf(g))).toBe(29);
    }
  });

  it('step up in height by rank: pawn, rook, knight, bishop, queen, king; the cross reaches row 2', () => {
    const tops = (['p', 'r', 'n', 'b', 'q', 'k'] as const).map((k) => Math.min(...rowsOf(GRIDS[k])));
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeLessThan(tops[i - 1] ?? 0);
    expect(tops[5]).toBe(2);
  });

  it('each uses at least six of the seven ramp tones, and has an outline', () => {
    for (const k of KINDS) {
      const used = new Set(tones(GRIDS[k]));
      expect([1, 2, 3, 4, 5, 6, 7].filter((t) => used.has(t)).length).toBeGreaterThanOrEqual(6);
      expect(used.has(0)).toBe(true);
    }
  });

  it('turns a grid into tone indices purely: same grid, same output', () => {
    for (const k of KINDS) {
      const before = [...GRIDS[k]];
      const a = tones(GRIDS[k]);
      const b = tones(GRIDS[k]);
      expect(a).toEqual(b);
      expect(a).toHaveLength(N * N);
      expect(GRIDS[k]).toEqual(before);
    }
  });
});

describe('the promotion morph', () => {
  it('scrambles all N*N cells with thresholds spread evenly over 0-1', () => {
    expect(SCRAMBLE).toHaveLength(N * N);
    for (const v of SCRAMBLE) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    const sorted = [...SCRAMBLE].sort((a, b) => a - b);
    sorted.forEach((v, i) => expect(v).toBeCloseTo(i / (N * N), 6));
  });
});

describe('the ramps', () => {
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

  it('resolve each material to eight distinct tones, none of them the accent', () => {
    const pal = buildPalette(theme);
    for (const ramp of [pal.bone, pal.steel]) {
      expect(ramp).toHaveLength(8);
      expect(new Set(ramp).size).toBe(8);
      expect(ramp).not.toContain(theme.accent);
    }
  });
});
