// Every colour on the board is derived from the shell's theme tokens. No literals of our own.

import type { ThemeTokens } from '../../shell/contract';

type RGB = [number, number, number];

export function parse(c: string): RGB {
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

/** WCAG contrast ratio between two colours, 1..21. */
export function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = parse(c).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }) as RGB;
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Eight tones, indexed as the grids are: 0 the outline, 1..7 deepest shadow to specular, 4 the body. */
export type Material = string[];

export interface Palette {
  light: string;
  dark: string;
  /** The board texture's tones: [a step darker, a step lighter] for each square colour. */
  lightGrain: [string, string];
  darkGrain: [string, string];
  coord: string;
  select: string;
  dot: string;
  last: string;
  accent: string;
  text: string;
  dim: string;
  good: string;
  bad: string;
  bg: string;
  flash: string;
  bone: Material;
  steel: Material;
  fontPixel: string;
  fontBody: string;
}

export function buildPalette(t: ThemeTokens): Palette {
  const light = mix(t.bgChip, t.text, 0.2);
  const dark = mix(t.bgRaise, t.bgChip, 0.5);
  const bone = mix(t.text, t.bg, 0.1);
  const warm = mix(t.bgSink, t.accent, 0.2); // bone's shadows drift warm; the accent itself never appears
  const steel = mix(t.info, t.bg, 0.35);
  return {
    light,
    dark,
    lightGrain: [mix(light, t.bgSink, 0.1), mix(light, t.text, 0.04)],
    darkGrain: [mix(dark, t.bgSink, 0.3), mix(dark, t.text, 0.03)],
    coord: alpha(t.text, 0.3),
    select: alpha(t.text, 0.2),
    dot: alpha(t.text, 0.34),
    last: alpha(t.accent, 0.16),
    accent: t.accent,
    text: t.text,
    dim: t.textDim,
    good: t.good,
    bad: t.bad,
    bg: t.bg,
    flash: t.text,
    bone: [
      t.bgSink,
      mix(bone, warm, 0.62),
      mix(bone, warm, 0.44),
      mix(bone, warm, 0.24),
      bone,
      mix(t.text, t.bg, 0.065),
      mix(t.text, t.bg, 0.03),
      t.text,
    ],
    steel: [
      t.bgSink,
      mix(steel, t.bgSink, 0.62),
      mix(steel, t.bgSink, 0.42),
      mix(steel, t.bgSink, 0.22),
      steel,
      mix(steel, t.text, 0.2),
      mix(steel, t.text, 0.4),
      mix(steel, t.text, 0.62),
    ],
    fontPixel: t.fontPixel,
    fontBody: t.fontBody,
  };
}
