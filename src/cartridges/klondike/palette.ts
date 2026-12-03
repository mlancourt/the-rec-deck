// Every colour on the table comes from the shell's theme tokens. No literals of our own.

import type { ThemeTokens } from '../../shell/contract';

type RGB = [number, number, number];

function parse(c: string): RGB {
  const s = c.trim();
  const six = /^#([0-9a-f]{6})$/i.exec(s);
  if (six) {
    const n = parseInt(six[1] ?? '0', 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const three = /^#([0-9a-f]{3})$/i.exec(s);
  if (three) {
    const h = three[1] ?? '000';
    return [0, 1, 2].map((i) => parseInt(h.charAt(i) + h.charAt(i), 16)) as RGB;
  }
  const n = s.match(/[\d.]+/g);
  if (n && n.length >= 3) return [Number(n[0]), Number(n[1]), Number(n[2])];
  return [128, 128, 128];
}

/** Blend a toward b by t (0..1). */
export function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  const ch = (i: 0 | 1 | 2) => Math.round(x[i] + (y[i] - x[i]) * t);
  return `rgb(${ch(0)},${ch(1)},${ch(2)})`;
}

export function alpha(c: string, a: number): string {
  const [r, g, b] = parse(c);
  return `rgba(${r},${g},${b},${a})`;
}

export interface Palette {
  face: string;
  faceLine: string;
  back: string;
  backLine: string;
  slot: string;
  slotPip: string;
  red: string; // hearts, diamonds: the accent
  black: string; // spades, clubs: bone
  rail: string;
  railLine: string;
  label: string;
  value: string;
  faint: string;
  bg: string;
  fontPixel: string;
}

export function buildPalette(t: ThemeTokens): Palette {
  return {
    face: mix(t.bgChip, t.text, 0.06),
    faceLine: mix(t.line, t.text, 0.18),
    back: t.bgChip,
    backLine: mix(t.line, t.textFaint, 0.35),
    slot: t.line,
    slotPip: alpha(t.textFaint, 0.35),
    red: t.accent,
    black: t.text,
    rail: t.bgRaise,
    railLine: t.line,
    label: t.textDim,
    value: t.text,
    faint: t.textFaint,
    bg: t.bg,
    fontPixel: t.fontPixel,
  };
}
