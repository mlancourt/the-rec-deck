// What a frame looks like, in art pixels, against anything that can fill a rectangle and place a sprite:
// the cartridge's canvas, or the contact sheet's pixel buffer (X27). No DOM, no allocation per frame.

import { cells } from './art';
import type { SectorId } from './data';
import type { Palette } from './palette';
import { beamLive } from './sim';
import type { Ship, Sortie } from './sim';
import { T } from './tuning';

export interface Target {
  rect(x: number, y: number, w: number, h: number, c: string, a?: number): void;
  /** x, y: the sprite's top-left corner. flat: one tone (the hit flash). k: drawn at this many times its size. */
  sprite(name: string, x: number, y: number, a?: number, flat?: boolean, k?: number): void;
}

export interface Fx {
  reduced: boolean;
  /** The Skippy trick's ring: its radius, or -1. */
  ring: number;
  ringX: number;
  ringY: number;
}

const W = T.fieldW;

/** A coordinate hash, 0..1. The stars and the debris come from here, never from Math.random (X23). */
export function hash(x: number, y: number, k: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const CELL = 32;
const STAR_SPEED = [0.25, 0.5, 1];

/** Three layers of stars at different speeds; one under reduced effects. t is the sortie's step count. */
export function drawStars(g: Target, pal: Palette, t: number, h: number, reduced: boolean): void {
  for (let layer = reduced ? 1 : 0; layer < (reduced ? 2 : 3); layer++) {
    const scroll = Math.floor(t * (STAR_SPEED[layer] as number));
    const c = pal.stars[layer] as string;
    for (let cy = Math.floor(-scroll / CELL); cy * CELL + scroll < h; cy++) {
      for (let cx = 0; cx < W / CELL; cx++) {
        const r = hash(cx, cy, layer);
        if (r > 0.6) continue;
        const x = cx * CELL + Math.floor(hash(cx, cy, layer + 7) * CELL);
        const y = cy * CELL + scroll + Math.floor(hash(cx, cy, layer + 13) * CELL);
        g.rect(x, y, 1, layer === 2 ? 2 : 1, c);
      }
    }
  }
}

function disc(g: Target, cx: number, cy: number, r: number, h: number, c: string): void {
  for (let y = Math.max(0, cy - r); y < Math.min(h, cy + r); y++) {
    const half = Math.floor(Math.sqrt(r * r - (y + 0.5 - cy) * (y + 0.5 - cy)));
    const x0 = Math.max(0, cx - half);
    const x1 = Math.min(W, cx + half);
    if (x1 > x0) g.rect(x0, y, x1 - x0, 1, c);
  }
}

/** A planet's limb in three stepped tones, lit from the upper left. */
function limb(g: Target, pal: Palette, cx: number, cy: number, r: number, h: number): void {
  disc(g, cx, cy, r, h, pal.back[0]);
  disc(g, cx - 5, cy - 5, r - 9, h, pal.back[1]);
  disc(g, cx - 13, cy - 13, r - 24, h, pal.back[2]);
}

function belt(g: Target, pal: Palette, y0: number, slope: number, k: number, h: number): void {
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(hash(i, k, 1) * W);
    const y = Math.floor(y0 + x * slope + (hash(i, k, 2) - 0.5) * 56);
    const size = 1 + Math.floor(hash(i, k, 3) * 3);
    if (y >= 0 && y + size <= h) g.rect(x, y, size, size > 1 ? size - 1 : 1, pal.back[Math.floor(hash(i, k, 4) * 3)] as string);
  }
}

/** One backdrop piece per sector (X23), placed from the top edge. */
export function drawBackdrop(g: Target, pal: Palette, sector: SectorId, h: number): void {
  if (sector === 'kristang') limb(g, pal, -30, 60, 110, h);
  else if (sector === 'thuranin') belt(g, pal, 70, 0.4, 5, h);
  else if (sector === 'slicer') limb(g, pal, 290, 150, 150, h);
  else if (sector === 'bosphuraq') {
    limb(g, pal, 230, 40, 80, h);
    belt(g, pal, 150, -0.25, 9, h);
  } else {
    limb(g, pal, 10, 250, 60, h);
    belt(g, pal, 40, 0.7, 12, h);
  }
}

const BURSTS = ['burst0', 'burst1', 'burst2', 'burst3', 'burst4', 'burst5'];
const RING = 72;
const COS = new Float32Array(RING);
const SIN = new Float32Array(RING);
for (let i = 0; i < RING; i++) {
  COS[i] = Math.cos((i / RING) * Math.PI * 2);
  SIN[i] = Math.sin((i / RING) * Math.PI * 2);
}

function ring(g: Target, x: number, y: number, r: number, every: number, c: string): void {
  for (let i = 0; i < RING; i += every) g.rect(Math.round(x + (COS[i] as number) * r) - 1, Math.round(y + (SIN[i] as number) * r) - 1, 2, 2, c);
}

function at(g: Target, name: string, x: number, y: number, a = 1, flat = false, k = 1): void {
  const c = cells(name);
  g.sprite(name, Math.round(x - (c.w * k) / 2), Math.round(y - (c.h * k) / 2), a, flat, k);
}

/** How solid a ship is drawn: stealth fades over ten steps each way. */
function fade(sh: Ship): number {
  if (!sh.type.stealth) return 1;
  const cycle = T.stealthOn + T.stealthOff;
  const p = sh.age % cycle;
  if (p < T.stealthOn - 10) return 1;
  if (p < T.stealthOn) return 1 - 0.08 * (p - (T.stealthOn - 10));
  if (p < cycle - 10) return 0.2;
  return 0.2 + 0.08 * (p - (cycle - 10));
}

export const playerSprite = (ship: number, stage: number, bank: number): string =>
  (ship ? 'valk' : `dutch${stage}`) + (bank < 0 ? 'l' : bank > 0 ? 'r' : 'c');

/** Everything on the field, back to front. Enemy shots go last, over everything (X22). */
export function drawThings(g: Target, pal: Palette, s: Sortie, fx: Fx): void {
  for (let i = 0; i < s.picks.length; i++) {
    const p = s.picks[i] as (typeof s.picks)[number];
    if (p.on) at(g, p.kind === 0 ? 'capacitor' : p.kind === 1 ? 'fluffernutter' : p.kind === 2 ? 'beer' : 'salvage', p.x, p.y);
  }

  for (let i = 0; i < s.ships.length; i++) {
    const sh = s.ships[i] as Ship;
    if (!sh.on || sh.warp > 0) continue;
    const running = sh.run > 0;
    const lit = !fx.reduced && (sh.flash > 0 || (running && ((sh.run >> 2) & 1) === 1));
    at(g, sh.type.sprite, sh.x, sh.y, running && fx.reduced ? 0.55 : fade(sh), lit);
    if (sh.damper || (sh.part === 1 && s.bossDamp)) ring(g, sh.x, sh.y, sh.type.r + 6 + (fx.reduced ? 2 : (s.t >> 3) % 5), 4, pal.damper);
    if (sh.beam > 0 && !beamLive(sh)) {
      g.rect(Math.round(sh.beamX - sh.beamD), sh.y, 1, s.h - sh.y, pal.warn);
      if (sh.beamD) g.rect(Math.round(sh.beamX + sh.beamD), sh.y, 1, s.h - sh.y, pal.warn);
    }
  }

  if (!s.dead && ((s.invuln >> 2) & 1) === 0) {
    if (s.load.pull > T.pull) {
      const bob = fx.reduced ? 0 : Math.round(Math.sin(s.t / 20) * 3);
      at(g, 'panther', s.px - 20, s.py + 6 + bob);
      at(g, 'panther', s.px + 20, s.py + 6 - bob);
    }
    at(g, playerSprite(s.load.ship, s.load.stage, s.bank), s.px, s.py);
  }

  for (let i = 0; i < s.pshots.length; i++) {
    const p = s.pshots[i] as (typeof s.pshots)[number];
    if (p.on) at(g, p.kind === 0 ? 'maser' : p.kind === 1 ? 'maser2' : p.kind === 2 ? 'rail' : 'missile', p.x, p.y);
  }

  for (let i = 0; i < s.parts.length; i++) {
    const p = s.parts[i] as (typeof s.parts)[number];
    if (!p.on) continue;
    if (p.kind < 2) {
      const f = Math.min(5, Math.floor((p.age * 6) / p.life));
      at(g, BURSTS[fx.reduced ? f & 6 : f] as string, p.x, p.y, 1, false, p.kind + 1);
    } else {
      const a = p.kind === 3 ? 0.35 : 1;
      const len = 6 + Math.round((p.age / p.life) * 14);
      g.rect(Math.round(p.x) - 1, Math.round(p.y) - len, 2, len * 2, pal.gamma, a);
      g.rect(Math.round(p.x) - len, Math.round(p.y) - 1, len * 2, 2, pal.gamma, a);
    }
  }

  if (s.bossState === 2) {
    const total = (s.sector.boss.timerS ?? 0) * T.hz;
    const lead = s.boss[0] as Ship;
    const share = total ? 1 - s.bossT / total : Math.max(0, lead.hp) / s.bossMax;
    g.rect(20, 4, W - 40, 3, pal.bar);
    g.rect(20, 4, Math.round((W - 40) * share), 3, total ? pal.prize : pal.threat);
  } else if (s.bossState === 1 && (fx.reduced || ((s.bossT >> 4) & 1) === 0)) {
    const mid = Math.round(s.h * 0.4);
    g.rect(0, mid - 16, W, 2, pal.threat);
    g.rect(0, mid + 14, W, 2, pal.threat);
  }

  if (fx.ring >= 0) ring(g, fx.ringX, fx.ringY, fx.ring, 1, pal.prize);

  for (let i = 0; i < s.ships.length; i++) {
    const sh = s.ships[i] as Ship;
    if (!sh.on || !beamLive(sh)) continue;
    for (let side = -1; side <= 1; side += 2) {
      const x = Math.round(sh.beamX + side * sh.beamD);
      g.rect(x - T.beamHalf, sh.y, T.beamHalf * 2, s.h - sh.y, pal.threat);
      g.rect(x - 1, sh.y, 2, s.h - sh.y, pal.ramps.threat[7] as string);
      if (!sh.beamD) break;
    }
  }
  for (let i = 0; i < s.eshots.length; i++) {
    const e = s.eshots[i] as (typeof s.eshots)[number];
    if (e.on) at(g, e.dart ? 'dart' : 'eshot', e.x, e.y);
  }
}
