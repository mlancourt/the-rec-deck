import { describe, expect, it } from 'vitest';
import type { ThemeTokens } from '../../shell/contract';
import { SPRITES, cells } from './art';
import { TYPES } from './data';
import { BILBY, FAN_NOTICE, NAGATHA, SKIPPY, shorten } from './lines';
import { SECTORS } from './data';
import { buildPalette, contrast } from './palette';
import { playerSprite } from './render';

const names = Object.keys(SPRITES);
const size = (n: string) => [cells(n).w, cells(n).h] as const;

describe('the sprites', () => {
  it('are rectangular grids of legal characters', () => {
    for (const n of names) {
      const g = (SPRITES[n] as (typeof SPRITES)[string]).grid;
      expect(g.length, n).toBeGreaterThan(0);
      const w = (g[0] as string).length;
      for (const row of g) expect(row, n).toMatch(new RegExp(`^[.0-7]{${w}}$`));
    }
  });

  it('are outlined: no ramp tone touches empty space or the edge of its grid', () => {
    for (const n of names) {
      const c = cells(n);
      const at = (x: number, y: number) => (x < 0 || y < 0 || x >= c.w || y >= c.h ? -1 : (c.t[y * c.w + x] as number));
      for (let y = 0; y < c.h; y++)
        for (let x = 0; x < c.w; x++) {
          if (at(x, y) < 1) continue;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) expect(at(x + dx, y + dy), `${n} ${x},${y}`).toBeGreaterThanOrEqual(0);
        }
    }
  });

  it('keep to the sizes: small 16, gunship 24, heavy 32, the player 32 by 56, a boss 96 by 64', () => {
    for (const sp of ['k', 't', 'b', 'm']) {
      [16, 24, 32].forEach((max, i) => {
        const [w, h] = size(`${sp}${i + 1}`);
        expect(w).toBeLessThanOrEqual(max);
        expect(h).toBeLessThanOrEqual(max);
      });
    }
    for (const n of names.filter((x) => /^(dutch|valk)/.test(x))) {
      expect(size(n)[0]).toBeLessThanOrEqual(32);
      expect(size(n)[1]).toBeLessThanOrEqual(56);
    }
    for (const n of ['kboss', 'tboss', 'bboss', 'mboss', 'ext']) {
      expect(size(n)[0]).toBeLessThanOrEqual(96);
      expect(size(n)[1]).toBeLessThanOrEqual(64);
    }
  });

  it('only a boss is drawn as a half and mirrored', () => {
    expect(names.filter((n) => (SPRITES[n] as (typeof SPRITES)[string]).mirror).sort()).toEqual(['bboss', 'ext', 'kboss', 'mboss', 'tboss']);
    const c = cells('kboss');
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) expect(c.t[y * c.w + x]).toBe(c.t[y * c.w + (c.w - 1 - x)]);
  });

  it('the player has three distinct frames for each ship and each Dutchman stage, all one size', () => {
    for (const [ship, stage] of [[0, 0], [0, 1], [0, 2], [1, 2]] as const) {
      const frames = [-1, 0, 1].map((bank) => playerSprite(ship, stage, bank));
      expect(new Set(frames).size).toBe(3);
      const grids = frames.map((f) => (SPRITES[f] as (typeof SPRITES)[string]).grid.join('\n'));
      expect(new Set(grids).size).toBe(3);
      expect(new Set(frames.map((f) => size(f).join('x'))).size).toBe(1);
    }
    const stages = [0, 1, 2].map((st) => (SPRITES[playerSprite(0, st, 0)] as (typeof SPRITES)[string]).grid.join('\n'));
    expect(new Set(stages).size).toBe(3);
  });

  it('the Dutchman is long and thin and Valkyrie is heavy: they cannot be mistaken at 1x', () => {
    const filled = (n: string) => cells(n).t.filter((v) => v >= 0).length;
    const [dw, dh] = size('dutch0c');
    expect(dh / dw).toBeGreaterThan(2.5);
    expect(filled('valkc')).toBeGreaterThan(filled('dutch2c') * 1.4);
    expect(size('valkc')[0]).toBeGreaterThan(size('dutch2c')[0]);
  });

  it('every ship type, shot, pickup and burst has its sprite', () => {
    for (const ty of Object.values(TYPES)) expect(SPRITES[ty.sprite], ty.sprite).toBeTruthy();
    for (const n of ['maser', 'maser2', 'rail', 'missile', 'eshot', 'dart', 'capacitor', 'fluffernutter', 'beer', 'salvage', 'panther', 'insignia', 'burst0', 'burst5'])
      expect(SPRITES[n], n).toBeTruthy();
  });
});

describe('the palette', () => {
  const theme: ThemeTokens = {
    bg: '#0a0a0b', bgRaise: '#121213', bgSink: '#050506', bgChip: '#1a1a1c', line: '#2a2a2e', lineSoft: '#1d1d20',
    text: '#dcd6c8', textDim: '#9d978b', textFaint: '#69645b', accent: '#ff8c1a', good: '#7dc98f', warn: '#e6c25a',
    bad: '#ef5a4e', info: '#9bb4c4', radius: '6px', fontPixel: 'mono', fontBody: 'sans',
  };
  const pal = buildPalette(theme);
  const rgb = (c: string) => (c.startsWith('#') ? `rgb(${[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(',')})` : c);

  it('gives every ramp eight tones', () => {
    for (const ramp of Object.values(pal.ramps)) expect(ramp).toHaveLength(8);
  });

  it('keeps red for what hurts and orange for what you want: no other ramp uses either at full strength', () => {
    for (const [name, ramp] of Object.entries(pal.ramps)) {
      const tones = ramp.map(rgb);
      expect(tones.includes(rgb(theme.accent)), name).toBe(name === 'prize');
      expect(tones.includes(rgb(theme.bad)), name).toBe(name === 'threat');
    }
    expect((SPRITES.eshot as (typeof SPRITES)[string]).ramp).toBe('threat');
    expect((SPRITES.dart as (typeof SPRITES)[string]).ramp).toBe('threat');
    expect((SPRITES.kmis as (typeof SPRITES)[string]).ramp).toBe('threat');
    for (const n of ['capacitor', 'fluffernutter', 'beer', 'salvage']) expect((SPRITES[n] as (typeof SPRITES)[string]).ramp).toBe('prize');
    for (const n of ['maser', 'maser2', 'rail', 'missile']) expect((SPRITES[n] as (typeof SPRITES)[string]).ramp).toBe('bone');
  });

  it('meets the readability floors (X22)', () => {
    expect(contrast(pal.threat, pal.field)).toBeGreaterThanOrEqual(5);
    for (const name of ['bone', 'valk', 'kristang', 'thuranin', 'bosphuraq', 'maxolhx'] as const)
      expect(contrast(pal.ramps[name][4] as string, pal.field), name).toBeGreaterThanOrEqual(2.2);
    for (const c of [...pal.stars, ...pal.back]) expect(contrast(c, theme.bg)).toBeLessThanOrEqual(1.6);
  });
});

describe('the voices', () => {
  const sets: [string, Record<string, string[]>, number][] = [['SKIPPY', SKIPPY, 9], ['NAGATHA', NAGATHA, 5], ['BILBY', BILBY, 5]];

  it('have at least eight lines per event per voice, none over 48 characters, none repeated', () => {
    const all: string[] = [];
    for (const [who, set, events] of sets) {
      expect(Object.keys(set), who).toHaveLength(events);
      for (const [on, lines] of Object.entries(set)) {
        expect(lines.length, `${who} ${on}`).toBeGreaterThanOrEqual(8);
        for (const l of lines) expect(l.length, l).toBeLessThanOrEqual(48);
        all.push(...lines);
      }
    }
    expect(new Set(all).size).toBe(all.length);
  });

  it('never use the motto, and never say the Pirates built a ship', () => {
    for (const [, set] of sets) for (const lines of Object.values(set)) for (const l of lines) expect(l).not.toMatch(/trust the awesomeness|\bbuilt\b|\bbuild\b/i);
  });

  it("Skippy's short name for each boss fits the band", () => {
    for (const sec of SECTORS) expect(shorten(sec.boss.short).length).toBeLessThanOrEqual(48);
    expect(FAN_NOTICE).toBe("A fan game. Expeditionary Force is Craig Alanson's. Not affiliated, not for sale.");
  });
});
