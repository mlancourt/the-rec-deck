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
  /** Every tone a card or an empty place is painted in, indexed as art.ts's T: spades and clubs, then hearts and diamonds. */
  card: [string[], string[]];
  face: string[]; // light edge, body, shadow edge (C1)
  black: string[]; // ink ramps, deepest to specular; [2] the body (C5)
  red: string[];
  steel: string[];
  table: string;
  accent: string; // the table's signal: the pulse, the marquee. Never on a card.
  rail: string;
  railHi: string;
  railLo: string;
  undo: [string, string, string]; // light edge, fill, dark edge
  undoOff: [string, string, string];
  label: string;
  value: string;
  faint: string;
  bg: string;
  fontPixel: string;
}

export function buildPalette(t: ThemeTokens): Palette {
  const body = mix(t.text, t.bg, 0.1); // the bone face, as chess's bone pieces
  const warm = mix(t.bgSink, t.accent, 0.2); // the face's shadow drifts warm; the accent itself never appears
  const face = [mix(t.text, t.bg, 0.03), body, mix(body, warm, 0.24)];
  const cool = (v: number) => mix(t.bgSink, t.info, v);
  const black = [t.bgSink, cool(0.03), cool(0.05), cool(0.32), cool(0.62)];
  const hot = (v: number) => mix(t.bad, t.bgSink, v);
  const red = [hot(0.72), hot(0.6), hot(0.45), hot(0.26), hot(0.08)];
  const sb = mix(t.info, t.bg, 0.35);
  const steel = [mix(sb, t.bgSink, 0.55), mix(sb, t.bgSink, 0.28), sb, mix(sb, t.text, 0.22), mix(sb, t.text, 0.45)];
  const tones = (ink: string[]): string[] => [
    '',
    t.bgSink,
    ...face,
    mix(ink[2] ?? '', body, 0.5),
    ...ink,
    ...steel,
    t.line,
    mix(t.line, t.textFaint, 0.45),
  ];
  return {
    card: [tones(black), tones(red)],
    face,
    black,
    red,
    steel,
    table: t.bgSink,
    accent: t.accent,
    rail: t.bgRaise,
    railHi: mix(t.bgRaise, t.text, 0.1),
    railLo: t.bgSink,
    undo: [mix(t.bgChip, t.text, 0.16), t.bgChip, t.bgSink],
    undoOff: [mix(t.bgRaise, t.text, 0.05), t.bgRaise, t.bgSink],
    label: t.textDim,
    value: t.text,
    faint: t.textFaint,
    bg: t.bg,
    fontPixel: t.fontPixel,
  };
}
