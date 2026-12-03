// Our own pixel ranks and pips (K10). 'o' is ink; drawn at whole-pixel scale on the canvas, never font text.

export const RANKS: Record<number, string[]> = {
  1: ['.ooo.', 'o...o', 'o...o', 'ooooo', 'o...o', 'o...o', 'o...o'],
  2: ['.ooo.', 'o...o', '....o', '..oo.', '.o...', 'o....', 'ooooo'],
  3: ['oooo.', '....o', '....o', '.ooo.', '....o', '....o', 'oooo.'],
  4: ['...o.', '..oo.', '.o.o.', 'o..o.', 'ooooo', '...o.', '...o.'],
  5: ['ooooo', 'o....', 'oooo.', '....o', '....o', 'o...o', '.ooo.'],
  6: ['..oo.', '.o...', 'o....', 'oooo.', 'o...o', 'o...o', '.ooo.'],
  7: ['ooooo', '....o', '...o.', '..o..', '.o...', '.o...', '.o...'],
  8: ['.ooo.', 'o...o', 'o...o', '.ooo.', 'o...o', 'o...o', '.ooo.'],
  9: ['.ooo.', 'o...o', 'o...o', '.oooo', '....o', '...o.', '.oo..'],
  10: ['.o..oo.', 'oo.o..o', '.o.o..o', '.o.o..o', '.o.o..o', '.o.o..o', 'ooo.oo.'],
  11: ['..ooo', '...o.', '...o.', '...o.', '...o.', 'o..o.', '.oo..'],
  12: ['.ooo.', 'o...o', 'o...o', 'o...o', 'o.o.o', 'o..o.', '.oo.o'],
  13: ['o...o', 'o..o.', 'o.o..', 'oo...', 'o.o..', 'o..o.', 'o...o'],
};

// spades, hearts, diamonds, clubs — the order of suitOf()
export const PIPS: string[][] = [
  ['...o...', '..ooo..', '.ooooo.', 'ooooooo', 'ooooooo', '...o...', '..ooo..'],
  ['.oo.oo.', 'ooooooo', 'ooooooo', 'ooooooo', '.ooooo.', '..ooo..', '...o...'],
  ['...o...', '..ooo..', '.ooooo.', 'ooooooo', '.ooooo.', '..ooo..', '...o...'],
  ['..ooo..', '..ooo..', 'ooooooo', 'ooooooo', 'oo.o.oo', '...o...', '..ooo..'],
];

/** The empty stock, when tapping it turns the waste over. */
export const RING: string[] = ['..ooo..', '.o...o.', 'o.....o', 'o.....o', 'o.....o', '.o...o.', '..ooo..'];

/** Paint a glyph with its top-left at (x, y), each cell `u` device pixels. */
export function glyph(g: CanvasRenderingContext2D, rows: readonly string[], x: number, y: number, u: number): void {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row.charAt(i) === 'o') g.fillRect(x + i * u, y + j * u, u, u);
  });
}
