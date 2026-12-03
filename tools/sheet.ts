// The contact sheets (chess G17, Klondike C13, Ex Force X27): the art as the phone will show it, before anyone else sees it.
// Writes sheet/chess.png, sheet/klondike.png and sheet/ex-force.png (gitignored) and prints chess G6's four contrast
// numbers, Klondike C6's six, then Ex Force X22's; exits non-zero if one of them fails.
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

// ==== Klondike (C13) ====
const kart = await import('../src/cartridges/klondike/art.ts');
const kpal = (await import('../src/cartridges/klondike/palette.ts')).buildPalette(vars as unknown as Parameters<typeof buildPalette>[0]);
const { isRed } = await import('../src/cartridges/klondike/rules.ts');
type KTable = import('../src/cartridges/klondike/rules.ts').Table;

const KW = 2241;
const KH = 4000;
const kpx = Buffer.alloc(KW * KH * 3);
const krect = (x: number, y: number, w: number, h: number, c: string) => {
  const [r, g, b] = parse(c);
  for (let j = Math.max(0, y); j < Math.min(KH, y + h); j++)
    for (let i = Math.max(0, x); i < Math.min(KW, x + w); i++) {
      const o = (j * KW + i) * 3;
      kpx[o] = r;
      kpx[o + 1] = g;
      kpx[o + 2] = b;
    }
};
krect(0, 0, KW, KH, kpal.bg);

/** Tone indices on the sheet at k pixels per art pixel; tone 0 is left as it is. */
const tiles = (t: Uint8Array, A: number, tones: string[], x: number, y: number, k: number) => {
  for (let i = 0; i < t.length; i++) {
    const v = t[i] ?? 0;
    if (v) krect(x + (i % A) * k, y + Math.floor(i / A) * k, k, k, tones[v] ?? '');
  }
};
const flat = (g: readonly string[], x: number, y: number, k: number) =>
  g.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row.charAt(i) !== '.') krect(x + i * k, y + j * k, k, k, kpal.value);
  });
const inkOf = (c: number) => kpal.card[isRed(c) ? 1 : 0] as string[];
const cardAt = (c: number | null, A: number, B: number, x: number, y: number, k: number) =>
  c === null ? tiles(kart.paintBack(A, B), A, kpal.card[0], x, y, k) : tiles(kart.paintFace(c, A, B), A, inkOf(c), x, y, k);

let ky = M;
// (a) every grid as a flat one-tone silhouette, at 1x, then at 4x
const grids: string[][] = [
  ...Array.from({ length: 13 }, (_, i) => kart.RANKS[i + 1] ?? []),
  ...kart.PIPS,
  ...kart.BIG,
  kart.EMBLEMS[11],
  kart.EMBLEMS[12],
  kart.EMBLEMS[13],
];
let kx = M;
for (const g of grids) {
  flat(g, kx, ky, 1);
  kx += (g[0]?.length ?? 0) + 12;
}
ky += 23 + 24;
kx = M;
for (const g of grids) {
  flat(g, kx, ky + (23 - g.length) * 2, 4);
  kx += (g[0]?.length ?? 0) * 4 + 16;
}
ky += 23 * 4 + 48;

// (b) the strip test, 4x, A = 32: four fanned columns, king down to ace, 16 art pixels of each showing
{
  const k = 4;
  const A = 32;
  const B = Math.round(A * 1.4);
  const colW = A * k + 2 * kart.GAP * k;
  krect(M - 16, ky - 16, 4 * colW + 32, (12 * kart.FAN_UP + B) * k + 32, kpal.table);
  for (let s = 0; s < 4; s++)
    for (let r = 13; r >= 1; r--) cardAt(s * 13 + r - 1, A, B, M + s * colW, ky + (13 - r) * kart.FAN_UP * k, k);
  ky += (12 * kart.FAN_UP + B) * k + 64;
}

// (c) whole cards, 4x, A = 32: ace, 7, 10, J, Q, K of each suit, then the back, an empty place, an empty foundation
{
  const k = 4;
  const A = 32;
  const B = Math.round(A * 1.4);
  const step = A * k + 16;
  krect(M - 16, ky - 16, 8 * step + 16, 4 * (B * k + 16) + 16, kpal.table);
  [0, 1, 2, 3].forEach((s, row) =>
    [1, 7, 10, 11, 12, 13].forEach((r, i) => cardAt(s * 13 + r - 1, A, B, M + i * step, ky + row * (B * k + 16), k)),
  );
  const x = M + 6 * step + 64;
  krect(x - 16, ky - 16, 2 * step + 16, 4 * (B * k + 16) + 16, kpal.table);
  cardAt(null, A, B, x, ky, k);
  tiles(kart.paintEmpty(A, B), A, kpal.card[0], x + step, ky, k);
  tiles(kart.paintEmpty(A, B, 1), A, kpal.card[0], x, ky + B * k + 16, k);
  tiles(kart.paintEmpty(A, B, kart.MARK_RING), A, kpal.card[0], x + step, ky + B * k + 16, k);
  // a face-down strip beside a face-up one: a column of backs, then faces
  const by = ky + 2 * (B * k + 16);
  for (let i = 0; i < 4; i++) cardAt(null, A, B, x, by + i * kart.FAN_DOWN * k, k);
  cardAt(13 + 8, A, B, x, by + 4 * kart.FAN_DOWN * k, k);
  for (let i = 0; i < 4; i++) cardAt(i === 3 ? 39 + 4 : null, A, B, x + step, by + i * kart.FAN_DOWN * k, k);
  ky += 4 * (B * k + 16) + 48;
}

// (d) the phone view in device pixels: one mid-game table at W = 975 (the 375 iPhone) and W = 1170 (the 440)
const card = (rank: number, suit: number) => suit * 13 + rank - 1;
const mid: KTable = (() => {
  const found = [3, 0, 5, 0];
  const run = [card(13, 3), card(12, 1), card(11, 0), card(10, 1), card(9, 3), card(8, 1), card(7, 0), card(6, 1), card(5, 3), card(4, 1)];
  const used = new Set(run);
  found.forEach((n, s) => {
    for (let r = 0; r < n; r++) used.add(s * 13 + r);
  });
  const rest = Array.from({ length: 52 }, (_, c) => c).filter((c) => !used.has(c));
  const take = (n: number) => rest.splice(0, n);
  const ups = [1, 1, 2, 0, 1, 2, 1];
  const cols = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ down: take(i), up: i === 3 ? run : take(ups[i] ?? 0) }));
  const waste = take(3);
  return { stock: rest, waste, found, cols };
})();
const phone = (W: number, x: number, y: number) => {
  const H = Math.round(W * 1.25);
  const { k, A, B, x0 } = kart.fit(W);
  const cw = A * k;
  const ch = B * k;
  const gap = kart.GAP * k;
  krect(x, y, W, H, kpal.table);
  const topY = gap;
  const tabY = topY + ch + gap * 3;
  const railY = H - ch - gap * 3;
  const colX = (i: number) => x + x0 + i * (cw + gap);
  krect(x, y + railY, W, H - railY, kpal.rail);
  krect(x, y + railY, W, k, kpal.railHi);
  krect(x, y + railY + k, W, k, kpal.railLo);
  const empty = (ex: number, ey: number, mark = -1) => tiles(kart.paintEmpty(A, B, mark), A, kpal.card[0], ex, ey, k);
  const fx = (s: number) => x + Math.round((W - (4 * cw + 3 * gap)) / 2) + s * (cw + gap);
  for (let s = 0; s < 4; s++) {
    empty(fx(s), y + topY, s);
    const n = mid.found[s] ?? 0;
    if (n) cardAt(s * 13 + n - 1, A, B, fx(s), y + topY, k);
  }
  const ry = y + railY + gap * 2;
  empty(colX(0), ry);
  cardAt(null, A, B, colX(0), ry, k);
  empty(colX(1), ry);
  cardAt(mid.waste[mid.waste.length - 1] ?? 0, A, B, colX(1), ry, k);
  // UNDO, lit: lighter top and left, darker bottom and right, corners cut
  const ux = colX(5);
  const uw = colX(6) + cw - ux;
  const [hi, fill, lo] = kpal.undo;
  krect(ux + k, ry + k, uw - 2 * k, ch - 2 * k, fill);
  krect(ux + k, ry, uw - 2 * k, k, hi);
  krect(ux, ry + k, k, ch - 2 * k, hi);
  krect(ux + k, ry + ch - k, uw - 2 * k, k, lo);
  krect(ux + uw - k, ry + k, k, ch - 2 * k, lo);
  const room = railY - gap * 2 - tabY;
  mid.cols.forEach((col, i) => {
    empty(colX(i), y + tabY);
    let fd = kart.FAN_DOWN * k;
    let fu = kart.FAN_UP * k;
    const need = col.down.length * fd + Math.max(0, col.up.length - 1) * fu;
    if (ch + need > room && need > 0) {
      const q = (room - ch) / need;
      fd *= q;
      fu *= q;
    }
    let yy = tabY;
    for (const c of col.down) {
      cardAt(null, A, B, colX(i), y + Math.round(yy), k);
      yy += fd;
    }
    for (const c of col.up) {
      cardAt(c, A, B, colX(i), y + Math.round(yy), k);
      yy += fu;
    }
  });
  return H;
};
const h975 = phone(975, M, ky);
const h1170 = phone(1170, M + 975 + M, ky);
ky += Math.max(h975, h1170) + 48;

// (e) swatches: face tones, both ink ramps, the steel ramp, the table, the rail
[kpal.face, kpal.black, kpal.red, kpal.steel, [kpal.table, kpal.rail, kpal.railHi]].forEach((row, r) =>
  row.forEach((c, i) => {
    krect(M + i * 72 - 4, ky + r * 72 - 4, 72, 72, kpal.table);
    krect(M + i * 72, ky + r * 72, 64, 64, c);
  }),
);
ky += 5 * 72 - 8 + M;

const kraw = Buffer.alloc((KW * 3 + 1) * ky);
for (let j = 0; j < ky; j++) kpx.copy(kraw, j * (KW * 3 + 1) + 1, j * KW * 3, (j + 1) * KW * 3);
writeFileSync(join(root, 'sheet/klondike.png'), png(KW, ky, kraw));
console.log(`wrote sheet/klondike.png (${KW}x${ky})`);

// ---- C6: the card floors ----
const kface = kpal.face[1] ?? '';
const blk = kpal.black[2] ?? '';
const red = kpal.red[2] ?? '';
const kback = kpal.steel[2] ?? '';
const kchecks: [string, number, number][] = [
  ['face vs table        ', contrast(kface, kpal.table), 8],
  ['black ink vs face    ', contrast(blk, kface), 8],
  ['red ink vs face      ', contrast(red, kface), 4.5],
  ['red ink vs black ink ', contrast(red, blk), 2.3],
  ['back vs face         ', contrast(kback, kface), 2.2],
  ['back vs table        ', contrast(kback, kpal.table), 3.5],
];
for (const [name, v, floor] of kchecks) {
  const pass = v >= floor;
  ok &&= pass;
  console.log(`${name} ${v.toFixed(2)} : 1  (floor ${floor})  ${pass ? 'ok' : 'FAIL'}`);
}
// ==== Ex Force (X27) ====
const xart = await import('../src/cartridges/ex-force/art.ts');
const xpal = (await import('../src/cartridges/ex-force/palette.ts')).buildPalette(vars as unknown as Parameters<typeof buildPalette>[0]);
const xr = await import('../src/cartridges/ex-force/render.ts');
const xsim = await import('../src/cartridges/ex-force/sim.ts');
const { sectorOf, TYPES: XTYPES } = await import('../src/cartridges/ex-force/data.ts');
const xprog = await import('../src/cartridges/ex-force/progress.ts');

const XW = 1600;
const XH = 12000;
const xpx = Buffer.alloc(XW * XH * 3);
/** A filled rectangle, clipped to [cx0, cx1) x [cy0, cy1), blended at alpha a. */
const xrect = (x: number, y: number, w: number, h: number, c: string, a = 1, cx0 = 0, cy0 = 0, cx1 = XW, cy1 = XH) => {
  const [r, g, b] = parse(c);
  for (let j = Math.max(cy0, y); j < Math.min(cy1, y + h); j++)
    for (let i = Math.max(cx0, x); i < Math.min(cx1, x + w); i++) {
      const o = (j * XW + i) * 3;
      xpx[o] = Math.round((xpx[o] ?? 0) * (1 - a) + r * a);
      xpx[o + 1] = Math.round((xpx[o + 1] ?? 0) * (1 - a) + g * a);
      xpx[o + 2] = Math.round((xpx[o + 2] ?? 0) * (1 - a) + b * a);
    }
};
xrect(0, 0, XW, XH, xpal.field);

/** A render target: art pixels at k device pixels each, origin (ox, oy), clipped to w x h art pixels. */
const xtarget = (ox: number, oy: number, k: number, w: number, h: number) => ({
  rect: (x: number, y: number, rw: number, rh: number, c: string, a = 1) =>
    xrect(ox + x * k, oy + y * k, rw * k, rh * k, c, a, ox, oy, ox + w * k, oy + h * k),
  sprite(name: string, x: number, y: number, a = 1, flat = false, sk = 1) {
    const c = xart.cells(name);
    const ramp = xpal.ramps[(xart.SPRITES[name] as { ramp: keyof typeof xpal.ramps }).ramp];
    for (let i = 0; i < c.t.length; i++) {
      const v = c.t[i] ?? -1;
      if (v < 0) continue;
      const px0 = ox + (x + (i % c.w) * sk) * k;
      const py0 = oy + (y + Math.floor(i / c.w) * sk) * k;
      xrect(px0, py0, k * sk, k * sk, flat ? xpal.flash : (ramp[v] ?? ''), a, ox, oy, ox + w * k, oy + h * k);
    }
  },
});
const whole = (k: number) => xtarget(0, 0, k, XW, XH);
const names = Object.keys(xart.SPRITES);

let xy = M;
// (a) every sprite as a flat silhouette at 1x, then shaded at 4x on the field colour
{
  let x = M;
  let rowH = 0;
  for (const n of names) {
    const c = xart.cells(n);
    if (x + c.w > XW - M) {
      x = M;
      xy += rowH + 8;
      rowH = 0;
    }
    for (let i = 0; i < c.t.length; i++) if ((c.t[i] ?? -1) >= 0) xrect(x + (i % c.w), xy + Math.floor(i / c.w), 1, 1, vars.text ?? '');
    x += c.w + 10;
    rowH = Math.max(rowH, c.h);
  }
  xy += rowH + 32;
  x = M;
  rowH = 0;
  for (const n of names) {
    const c = xart.cells(n);
    if (x + c.w * 4 > XW - M) {
      x = M;
      xy += rowH + 16;
      rowH = 0;
    }
    whole(1).sprite(n, x, xy, 1, false, 4);
    x += c.w * 4 + 16;
    rowH = Math.max(rowH, c.h * 4);
  }
  xy += rowH + 48;
}

// (b) every shot, pickup and burst frame over the star field at phone scale (4x)
{
  const g = xtarget(M, xy, 4, 240, 76);
  xr.drawStars(g, xpal, 0, 76, false);
  const small = ['maser', 'maser2', 'rail', 'missile', 'eshot', 'dart', 'kmis', 'capacitor', 'fluffernutter', 'beer', 'salvage', 'drone', 'panther'];
  let x = 6;
  for (const n of small) {
    const c = xart.cells(n);
    g.sprite(n, x, 4);
    x += c.w + 5;
  }
  for (let f = 0; f < 6; f++) {
    g.sprite(`burst${f}`, 4 + f * 18, 22);
    g.sprite(`burst${f}`, 4 + f * 36, 42, 1, false, 2);
  }
  // a shot on a burst: enemy shots are drawn last, so they are never lost against one
  g.sprite('eshot', 4 + 2 * 36 + 13, 42 + 13);
  g.sprite('dart', 4 + 3 * 36 + 13, 42 + 13);
  g.sprite('eshot', 4 + 2 * 18 + 5, 22 + 5);
  xy += 76 * 4 + 48;
}

// (c) one staged frame of sector 1 at phone size: 240 x 400 art pixels at 4x, under its top band.
// The sortie is the real simulation, flown for fifteen seconds on a fixed tape.
{
  const h = 400;
  const s = xsim.newSortie(sectorOf('kristang'), xprog.loadout(xprog.fresh()), 1942, h);
  s.gun = 2;
  s.px = 44; // flown off to one side, so the formation coming down the middle is whole
  for (let i = 0; i < 885; i++) {
    s.invuln = 2;
    xsim.step(s, i > 840 ? 0.8 : 0, i > 600 && i < 660 ? -1 : 0, false);
  }
  // the top band (its words are text in the game; no text is drawn here): shields, charges, the chain
  const band = 26;
  xrect(M, xy, 960, band * 4, vars.bgSink ?? '');
  for (let i = 0; i < s.load.shields; i++) xrect(M + 24 + i * 40, xy + 28, 28, 28, i < s.shields ? xpal.ramps.bone[4] ?? '' : xpal.bar);
  for (let i = 0; i < 3; i++) xrect(M + 960 - 52 - i * 40, xy + 28, 28, 28, i < s.charges ? xpal.prize : xpal.bar);
  xrect(M + 24, xy + 76, 912, 8, xpal.bar);
  xrect(M + 24, xy + 76, Math.round((912 * s.chainT) / 120), 8, xpal.prize);
  const g = xtarget(M, xy + band * 4, 4, 240, h);
  xr.drawStars(g, xpal, s.t, h, false);
  xr.drawBackdrop(g, xpal, 'kristang', h);
  xr.drawThings(g, xpal, s, { reduced: false, ring: -1, ringX: 0, ringY: 0 });
  // the other backdrops, small, beside it
  (['thuranin', 'slicer', 'bosphuraq', 'maxolhx'] as const).forEach((id, i) => {
    const b = xtarget(M + 960 + 32 + (i % 2) * 272, xy + Math.floor(i / 2) * 432, 1, 240, h);
    xr.drawStars(b, xpal, 0, h, false);
    xr.drawBackdrop(b, xpal, id, h);
  });
  xy += (band + h) * 4 + 48;
}

// (d) both hangar ships large (8x): the Dutchman at none, three and six refits, then Valkyrie
{
  let x = M;
  for (const n of ['dutch0c', 'dutch1c', 'dutch2c', 'valkc', 'insignia']) {
    whole(1).sprite(n, x, xy, 1, false, n === 'insignia' ? 6 : 8);
    x += xart.cells(n).w * 8 + 48;
  }
  xy += 44 * 8 + 48;
  // the three frames of each at 4x: banking left, level, banking right
  x = M;
  for (const n of ['dutch0', 'dutch1', 'dutch2', 'valk'])
    for (const f of ['l', 'c', 'r']) {
      whole(1).sprite(n + f, x, xy, 1, false, 4);
      x += xart.cells(n + f).w * 4 + 16;
    }
  xy += 44 * 4 + 48;
}

// (e) the ramps as swatches
Object.values(xpal.ramps).forEach((ramp, r) => ramp.forEach((c, i) => xrect(M + i * 56, xy + r * 56, 48, 48, c)));
[...xpal.stars, ...xpal.back].forEach((c, i) => xrect(M + 9 * 56 + i * 56, xy, 48, 48, c));
xy += 9 * 56 + M;

const xraw = Buffer.alloc((XW * 3 + 1) * xy);
for (let j = 0; j < xy; j++) xpx.copy(xraw, j * (XW * 3 + 1) + 1, j * XW * 3, (j + 1) * XW * 3);
writeFileSync(join(root, 'sheet/ex-force.png'), png(XW, xy, xraw));
console.log(`wrote sheet/ex-force.png (${XW}x${xy})`);

// ---- X22: the readability floors ----
const body = (n: string): string => {
  const c = xart.cells(n);
  const count = Array<number>(8).fill(0);
  for (const v of c.t) if (v >= 1) count[v] = (count[v] ?? 0) + 1;
  return xpal.ramps[(xart.SPRITES[n] as { ramp: keyof typeof xpal.ramps }).ramp][count.indexOf(Math.max(...count))] ?? '';
};
const shipNames = [...new Set(Object.values(XTYPES).map((t) => t.sprite)), ...names.filter((n) => /^(dutch|valk)/.test(n))];
const worst = (list: string[]) => list.map((n) => [n, contrast(body(n), xpal.field)] as const).sort((a, b) => a[1] - b[1])[0] ?? ['', 0];
const shot = worst(['eshot', 'dart']);
const hull = worst(shipNames.filter((n) => !['kmis', 'drone'].includes(n)));
const sky = Math.max(...[...xpal.stars, ...xpal.back].map((c) => contrast(c, vars.bg ?? '')));
const xchecks: [string, number, number, boolean][] = [
  [`enemy shot vs field (${shot[0]})`.padEnd(34), shot[1], 5, shot[1] >= 5],
  [`ship body vs field (${hull[0]})`.padEnd(34), hull[1], 2.2, hull[1] >= 2.2],
  ['brightest star or backdrop vs bg'.padEnd(34), sky, 1.6, sky <= 1.6],
];
for (const [name, v, floor, pass] of xchecks) {
  ok &&= pass;
  console.log(`${name} ${v.toFixed(2)} : 1  (${floor === 1.6 ? 'ceiling' : 'floor'} ${floor})  ${pass ? 'ok' : 'FAIL'}`);
}
for (const rampName of ['bone', 'valk', 'kristang', 'thuranin', 'bosphuraq', 'maxolhx'] as const) {
  const w = worst(shipNames.filter((n) => (xart.SPRITES[n] as { ramp: string }).ramp === rampName));
  console.log(`  ${rampName.padEnd(10)} body ${w[1].toFixed(2)} : 1 (${w[0]})`);
}
if (!ok) process.exit(1);
