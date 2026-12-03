// Every colour is mixed from the shell's theme tokens (X21). No literals of our own.
// Two colours carry meaning: red (bad) is always something that will hurt you, orange (accent) is always
// something you want. Nothing else uses either at full strength.

import type { ThemeTokens } from '../../shell/contract';
import type { Ramp } from './art';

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
export type Tones = string[];

export interface Palette {
  field: string;
  /** Far, middle and near stars, dimmest first. */
  stars: [string, string, string];
  /** The backdrop piece's stepped tones, darkest first. */
  back: [string, string, string];
  ramps: Record<Ramp, Tones>;
  /** A hit ship's one-frame flash. */
  flash: string;
  threat: string;
  /** A beam's warning line: red, held back. */
  warn: string;
  prize: string;
  damper: string;
  gamma: string;
  bar: string;
}

/** Shadows toward `dark`, lights toward `light`, around a body tone. */
const ramp = (outline: string, body: string, dark: string, light: string): Tones => [
  outline,
  mix(body, dark, 0.66),
  mix(body, dark, 0.44),
  mix(body, dark, 0.22),
  body,
  mix(body, light, 0.25),
  mix(body, light, 0.5),
  mix(body, light, 0.78),
];

export function buildPalette(t: ThemeTokens): Palette {
  const bone = mix(t.text, t.bg, 0.1);
  const warm = mix(t.bgSink, t.accent, 0.2); // bone's shadows drift warm; the accent itself never appears
  const rust = mix(mix(t.bad, t.warn, 0.3), t.bgSink, 0.42); // Kristang: red, darkened and browned
  const steel = mix(t.info, t.bg, 0.3);
  const pale = mix(mix(t.text, t.info, 0.55), t.bg, 0.22);
  const cold = mix(t.info, t.bgSink, 0.58); // Maxolhx: as near the dark as the floor allows
  const fire = mix(t.warn, t.text, 0.35);
  return {
    field: t.bg,
    stars: [mix(t.bg, t.text, 0.1), mix(t.bg, t.text, 0.15), mix(t.bg, t.text, 0.2)],
    back: [mix(t.bg, t.info, 0.05), mix(t.bg, t.info, 0.1), mix(t.bg, t.info, 0.15)],
    ramps: {
      bone: [t.bgSink, mix(bone, warm, 0.62), mix(bone, warm, 0.44), mix(bone, warm, 0.24), bone, mix(t.text, t.bg, 0.065), mix(t.text, t.bg, 0.03), t.text],
      valk: ramp(t.bgSink, mix(t.text, t.bgSink, 0.58), warm, t.text),
      kristang: ramp(t.bgSink, rust, t.bgSink, mix(t.warn, t.text, 0.4)),
      thuranin: ramp(t.bgSink, steel, t.bgSink, t.text),
      bosphuraq: ramp(t.bgSink, pale, mix(t.bgSink, t.info, 0.25), t.text),
      maxolhx: [t.bgSink, mix(cold, t.bgSink, 0.5), mix(cold, t.bgSink, 0.32), mix(cold, t.bgSink, 0.16), cold, mix(cold, t.info, 0.4), mix(t.info, t.text, 0.4), mix(t.info, t.text, 0.85)],
      prize: [t.bgSink, mix(t.accent, t.bgSink, 0.7), mix(t.accent, t.bgSink, 0.5), mix(t.accent, t.bgSink, 0.3), mix(t.accent, t.bgSink, 0.12), t.accent, mix(t.accent, t.text, 0.4), mix(t.accent, t.text, 0.75)],
      threat: [t.bgSink, mix(t.bad, t.bgSink, 0.6), mix(t.bad, t.bgSink, 0.4), mix(t.bad, t.bgSink, 0.2), t.bad, t.bad, mix(t.bad, t.text, 0.35), mix(t.bad, t.text, 0.7)],
      burst: [mix(fire, t.bgSink, 0.8), mix(fire, t.bgSink, 0.7), mix(fire, t.bgSink, 0.55), mix(fire, t.bgSink, 0.4), mix(fire, t.bgSink, 0.22), fire, mix(fire, t.text, 0.5), t.text],
    },
    flash: t.text,
    threat: t.bad,
    warn: mix(t.bad, t.bg, 0.55),
    prize: t.accent,
    damper: mix(t.info, t.bg, 0.25),
    gamma: mix(t.info, t.text, 0.6),
    bar: t.line,
  };
}
