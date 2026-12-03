// The piece set: six hand-placed 32x32 grids (art.ts), painted in each material's eight-tone ramp.

import type { Color, PieceSymbol } from 'chess.js';
import { GRIDS, KINDS, N, tones } from './art';
import type { Palette } from './palette';

export interface Pixel {
  x: number;
  y: number;
  c: string;
}

export interface SpriteSet {
  image(color: Color, type: PieceSymbol): HTMLCanvasElement;
  flash(type: PieceSymbol): HTMLCanvasElement;
  pixels(color: Color, type: PieceSymbol): Pixel[];
}

export function buildSprites(pal: Palette): SpriteSet {
  const images = new Map<string, HTMLCanvasElement>();
  const lists = new Map<string, Pixel[]>();

  const paint = (key: string, px: Pixel[]) => {
    const cv = document.createElement('canvas');
    cv.width = N;
    cv.height = N;
    const g = cv.getContext('2d');
    if (g) {
      for (const p of px) {
        g.fillStyle = p.c;
        g.fillRect(p.x, p.y, 1, 1);
      }
    }
    images.set(key, cv);
  };

  for (const type of KINDS) {
    const grid = tones(GRIDS[type]);
    for (const color of ['w', 'b'] as Color[]) {
      const ramp = color === 'w' ? pal.bone : pal.steel;
      const px: Pixel[] = [];
      grid.forEach((v, i) => {
        if (v >= 0) px.push({ x: i % N, y: Math.floor(i / N), c: ramp[v] ?? pal.text });
      });
      lists.set(color + type, px);
      paint(color + type, px);
    }
    const lit: Pixel[] = [];
    grid.forEach((v, i) => {
      if (v >= 0) lit.push({ x: i % N, y: Math.floor(i / N), c: pal.flash });
    });
    paint('f' + type, lit);
  }

  const need = (key: string): HTMLCanvasElement => {
    const cv = images.get(key);
    if (!cv) throw new Error(`no sprite ${key}`);
    return cv;
  };

  return {
    image: (color, type) => need(color + type),
    flash: (type) => need('f' + type),
    pixels: (color, type) => lists.get(color + type) ?? [],
  };
}
