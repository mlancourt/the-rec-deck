// The chess contact sheet (G17): the art as the phone will show it, before anyone else sees it.
// Writes sheet/chess.png (gitignored) and prints G6's four contrast numbers; exits non-zero if one fails.
// Pure Node: token values are read from the :root block of src/shell/styles.css. Run: npm run sheet

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// The cartridge imports without extensions (Vite style); let Node find the .ts files.
register(
  'data:text/javascript,' +
    encodeURIComponent(
      `export async function resolve(s, c, next) {
        try { return await next(s, c); }
        catch (e) { if (/^\\.\\.?\\//.test(s) && !/\\.ts$/.test(s)) return next(s + '.ts', c); throw e; }
      }`,
    ),
);

const { N, KINDS, GRIDS, tones, texture } = await import('../src/cartridges/chess/art.ts');
const { buildPalette, contrast, parse } = await import('../src/cartridges/chess/palette.ts');

const root = join(import.meta.dirname, '..');
const css = readFileSync(join(root, 'src/shell/styles.css'), 'utf8');
const block = /:root\s*{([^}]*)}/.exec(css)?.[1] ?? '';
const vars: Record<string, string> = {};
for (const m of block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) vars[(m[1] ?? '').replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = (m[2] ?? '').trim();
const pal = buildPalette(vars as unknown as Parameters<typeof buildPalette>[0]);

// ---- a plain RGB canvas ----
const W = 1088;
const M = 32;
const H = 3000;
const px = Buffer.alloc(W * H * 3);
const rect = (x: number, y: number, w: number, h: number, c: string) => {
  const [r, g, b] = parse(c);
  for (let j = Math.max(0, y); j < Math.min(H, y + h); j++)
    for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) {
      const o = (j * W + i) * 3;
      px[o] = r;
      px[o + 1] = g;
      px[o + 2] = b;
    }
};
rect(0, 0, W, H, pal.bg);

type K = (typeof KINDS)[number];
const piece = (kind: K, ramp: string[] | null, x: number, y: number, k: number) => {
  const t = tones(GRIDS[kind]);
  for (let i = 0; i < N * N; i++) {
    const v = t[i] ?? -1;
    if (ramp ? v >= 0 : v >= 1) rect(x + (i % N) * k, y + Math.floor(i / N) * k, k, k, ramp ? (ramp[v] ?? pal.bg) : pal.text);
  }
};
const square = (x: number, y: number, sq: number, k: number, col: number, row: number) => {
  const isLight = (row + col) % 2 === 0;
  rect(x, y, sq, sq, isLight ? pal.light : pal.dark);
  const [down, up] = isLight ? pal.lightGrain : pal.darkGrain;
  for (const m of texture(sq, k, col, row)) rect(x + m.x, y + m.y, m.w, m.h, m.t > 0 ? up : down);
};

let y = M;
// (a) silhouettes, one flat tone, at 1x and at 4x
KINDS.forEach((kd, i) => piece(kd, null, M + i * 48, y, 1));
y += N + 24;
KINDS.forEach((kd, i) => piece(kd, null, M + i * 136, y, 4));
y += N * 4 + 48;
// (b) every piece in both materials on a light and on a dark textured square, 128-pixel squares at 4x
const rows: [string[], number][] = [
  [pal.bone, 0],
  [pal.bone, 1],
  [pal.steel, 0],
  [pal.steel, 1],
];
rows.forEach(([ramp, parity], r) => {
  KINDS.forEach((kd, i) => {
    const x = M + i * 136;
    const yy = y + r * 136;
    square(x, yy, 128, 4, i * 2 + parity, r * 2);
    piece(kd, ramp, x, yy, 4);
  });
});
y += 4 * 136 + 40;
// (c) the twelve pieces at tray size, 2x
[pal.bone, pal.steel].forEach((ramp, r) => KINDS.forEach((kd, i) => piece(kd, ramp, M + (r * 6 + i) * 72, y, 2)));
y += N * 2 + 48;
// (d) the start position on the full textured board, 128-pixel squares at 4x: the iPhone view in device pixels
const back: K[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
for (let row = 0; row < 8; row++)
  for (let col = 0; col < 8; col++) {
    const x = M + col * 128;
    const yy = y + row * 128;
    square(x, yy, 128, 4, col, row);
    const kind = row === 0 || row === 7 ? back[col] : row === 1 || row === 6 ? 'p' : null;
    if (kind) piece(kind, row < 2 ? pal.steel : pal.bone, x, yy, 4);
  }
y += 8 * 128 + 48;
// (e) the two ramps as swatches beside the two square colours
[pal.bone, pal.steel].forEach((ramp, r) => ramp.forEach((c, i) => rect(M + i * 72, y + r * 72, 64, 64, c)));
rect(M + 8 * 72 + 32, y, 64, 64, pal.light);
rect(M + 8 * 72 + 32, y + 72, 64, 64, pal.dark);
y += 2 * 72 - 8 + M;

// ---- write it ----
function png(w: number, h: number, raw: Buffer): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = (crcTable[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const raw = Buffer.alloc((W * 3 + 1) * y);
for (let j = 0; j < y; j++) px.copy(raw, j * (W * 3 + 1) + 1, j * W * 3, (j + 1) * W * 3);
mkdirSync(join(root, 'sheet'), { recursive: true });
writeFileSync(join(root, 'sheet/chess.png'), png(W, y, raw));
console.log(`wrote sheet/chess.png (${W}x${y})`);

// ---- G6: each material's most-used ramp tone (1..7; the outline is bgSink on both) against the squares and each other ----
const used = Array<number>(8).fill(0);
for (const kd of KINDS) for (const v of tones(GRIDS[kd])) if (v >= 1) used[v] = (used[v] ?? 0) + 1;
const top = used.indexOf(Math.max(...used));
const bone = pal.bone[top] ?? '';
const steel = pal.steel[top] ?? '';
const checks: [string, number, number][] = [
  ['steel vs light square', contrast(steel, pal.light), 2.2],
  ['steel vs dark square ', contrast(steel, pal.dark), 3.5],
  ['bone vs steel        ', contrast(bone, steel), 2.4],
  ['bone vs light square ', contrast(bone, pal.light), 4.5],
];
console.log(`most-used tone: ${top}`);
let ok = true;
for (const [name, v, floor] of checks) {
  const pass = v >= floor;
  ok &&= pass;
  console.log(`${name} ${v.toFixed(2)} : 1  (floor ${floor})  ${pass ? 'ok' : 'FAIL'}`);
}
if (!ok) process.exit(1);
