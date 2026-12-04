// Everything is data (X16): ship types, paths, formations, the wave tables and the boss tables.
// Speeds in art pixels per step, timers in steps, wave times in seconds. No DOM.

import { T } from './tuning';

export type Species = 'kristang' | 'thuranin' | 'bosphuraq' | 'maxolhx';
export type FireKind = 'aimed' | 'burst' | 'fan' | 'ring' | 'missile' | 'beam' | 'darts';

export interface Fire {
  kind: FireKind | 'shed';
  every: number;
  n?: number;
  speed?: number;
  /** A beam pair stands this far either side of the muzzle. */
  dx?: number;
}

export interface ShipType {
  sprite: string;
  species: Species;
  /** Half the hit box, in art pixels. */
  r: number;
  hp: number;
  score: number;
  salvage: number;
  fire?: Fire;
  missile?: true; // a slow missile: point defense may shoot it down
  drone?: true; // a recorder drone: pays salvage when shot (X29)
  stealth?: true; // fades in and out
  runs?: true; // jumps away at a quarter health (X29)
  immune?: true; // the set piece: guns barely mark it
}

export const TYPES: Record<string, ShipType> = {
  // Kristang: many, crude, slow aimed shots and slow missiles
  k1: { sprite: 'k1', species: 'kristang', r: 6, hp: 3, score: 100, salvage: 2, fire: { kind: 'aimed', every: 210, speed: 1.3 } },
  k2: { sprite: 'k2', species: 'kristang', r: 10, hp: 14, score: 400, salvage: 8, fire: { kind: 'missile', every: 150 } },
  k3: { sprite: 'k3', species: 'kristang', r: 14, hp: 45, score: 1200, salvage: 20, fire: { kind: 'fan', every: 120, n: 3, speed: 1.4 } },
  kmis: { sprite: 'kmis', species: 'kristang', r: 3, hp: 2, score: 20, salvage: 0, missile: true },
  kboss: { sprite: 'kboss', species: 'kristang', r: 30, hp: 640, score: 8000, salvage: 100 },
  // Thuranin: fast and exact
  t1: { sprite: 't1', species: 'thuranin', r: 6, hp: 4, score: 150, salvage: 2, fire: { kind: 'aimed', every: 150, speed: 2.3 } },
  t2: { sprite: 't2', species: 'thuranin', r: 10, hp: 18, score: 500, salvage: 5, fire: { kind: 'burst', every: 130, n: 3, speed: 2.6 } },
  t3: { sprite: 't3', species: 'thuranin', r: 14, hp: 60, score: 1500, salvage: 9, fire: { kind: 'fan', every: 110, n: 5, speed: 2.2 } },
  drone: { sprite: 'drone', species: 'thuranin', r: 4, hp: 1, score: 50, salvage: 0, drone: true },
  tboss: { sprite: 'tboss', species: 'thuranin', r: 24, hp: 700, score: 12000, salvage: 60 },
  // Bosphuraq: fewer, heavier, particle cannons
  b1: { sprite: 'b1', species: 'bosphuraq', r: 6, hp: 10, score: 250, salvage: 5, fire: { kind: 'aimed', every: 140, speed: 2 } },
  b2: { sprite: 'b2', species: 'bosphuraq', r: 10, hp: 40, score: 800, salvage: 14, fire: { kind: 'beam', every: 200 } },
  b3: { sprite: 'b3', species: 'bosphuraq', r: 14, hp: 110, score: 2200, salvage: 35, fire: { kind: 'beam', every: 230, dx: 10 } },
  bboss: { sprite: 'bboss', species: 'bosphuraq', r: 34, hp: 3200, score: 16000, salvage: 200 },
  // Maxolhx: stealth, darts, heavies that run
  m1: { sprite: 'm1', species: 'maxolhx', r: 6, hp: 12, score: 350, salvage: 6, stealth: true, fire: { kind: 'aimed', every: 110, speed: 2.8 } },
  m2: { sprite: 'm2', species: 'maxolhx', r: 10, hp: 50, score: 1000, salvage: 16, stealth: true, fire: { kind: 'darts', every: 150, n: 4, speed: 2 } },
  m3: { sprite: 'm3', species: 'maxolhx', r: 14, hp: 150, score: 3000, salvage: 45, runs: true, fire: { kind: 'darts', every: 170, n: 8, speed: 2 } },
  mboss: { sprite: 'mboss', species: 'maxolhx', r: 36, hp: 2600, score: 24000, salvage: 300 },
  // the Bagel Slicer's three: Extinction-class battlecruisers and a heavy cruiser
  ext: { sprite: 'ext', species: 'maxolhx', r: 26, hp: 1, score: 0, salvage: 0, immune: true },
  cru: { sprite: 'm3', species: 'maxolhx', r: 14, hp: 1, score: 0, salvage: 0, immune: true },
};

export interface Path {
  kind: 'line' | 'sine' | 'arc' | 'hold' | 'wait' | 'dive' | 'seek' | 'eject';
  vy: number;
  vx?: number;
  amp?: number;
  freq?: number;
  ax?: number;
  holdY?: number;
  holdT?: number;
}

export const PATHS: Record<string, Path> = {
  down: { kind: 'line', vy: 1 },
  fast: { kind: 'line', vy: 1.8 },
  diagL: { kind: 'line', vy: 1, vx: -0.8 },
  diagR: { kind: 'line', vy: 1, vx: 0.8 },
  sineL: { kind: 'sine', vy: 0.9, amp: -40, freq: 0.035 },
  sineR: { kind: 'sine', vy: 0.9, amp: 40, freq: 0.035 },
  wide: { kind: 'sine', vy: 0.7, amp: 80, freq: 0.02 },
  swoopL: { kind: 'arc', vy: 1.4, ax: -0.012 },
  swoopR: { kind: 'arc', vy: 1.4, ax: 0.012 },
  hold: { kind: 'hold', vy: 1.2, holdY: 70, holdT: 360, amp: 16, freq: 0.03 },
  holdLow: { kind: 'hold', vy: 1.2, holdY: 110, holdT: 300, amp: 24, freq: 0.03 },
  perch: { kind: 'hold', vy: 1, holdY: 54, holdT: 540, amp: 10, freq: 0.02 },
  muster: { kind: 'hold', vy: 1.6, holdY: 96, holdT: 360, amp: 20, freq: 0.03 }, // a marked formation: in fast, then six seconds to be shot (X4)
  hang: { kind: 'wait', vy: 1.2, holdT: 300 },
  dive: { kind: 'dive', vy: 2.2 },
  seek: { kind: 'seek', vy: 1.1 },
  eject: { kind: 'eject', vy: -2, vx: 1.8, holdT: T.droneSafe }, // a recorder drone: sideways first, then for the top (X29)
};

/** Offsets from the row's x and the top edge: [dx, dy]. A negative dy starts further above the field. */
export const FORMATIONS: Record<string, [number, number][]> = {
  solo: [[0, 0]],
  pair: [[-20, 0], [20, 0]],
  wide2: [[-52, 0], [52, 0]],
  wide3: [[-66, 0], [0, 0], [66, 0]],
  line3: [[-28, 0], [0, 0], [28, 0]],
  line5: [[-56, 0], [-28, 0], [0, 0], [28, 0], [56, 0]],
  wall4: [[-66, 0], [-22, 0], [22, 0], [66, 0]],
  vee3: [[0, 0], [-22, -16], [22, -16]],
  vee5: [[0, 0], [-22, -16], [22, -16], [-44, -32], [44, -32]],
  file4: [[0, 0], [0, -26], [0, -52], [0, -78]],
  file6: [[0, 0], [0, -26], [0, -52], [0, -78], [0, -104], [0, -130]],
};

/**
 * One wave row: time in seconds, formation, ship type, path, centre x, then flags and a y.
 * Flags: m marked (drops a pickup when all of it is dead) · d the first ship carries a damper (X28) ·
 * j it jumps in at y behind a flash instead of flying in from the top.
 */
export type Wave = [t: number, form: string, type: string, path: string, x: number, flags?: string, y?: number];

export interface Attack {
  kind: FireKind | 'shed';
  every: number;
  n?: number;
  speed?: number;
  dx?: number;
  /** Which of the boss's parts fires (default the first). */
  part?: number;
  /** For 'shed': the ship type that undocks, and its path. */
  shed?: string;
  path?: string;
}

export interface Phase {
  /** Starts at this share of the fight: damage dealt, or time gone for the set piece. */
  from: number;
  sway: number;
  rate: number;
  damper?: true;
  attacks: Attack[];
}

export interface Boss {
  /** The full name on the WARNING band, and the one word Skippy shortens it to. */
  name: string;
  short: string;
  parts: { type: string; dx: number; dy: number }[];
  y: number;
  /** The set piece: the parts jump in, cannot be hurt, and the fight is this many seconds. */
  timerS?: number;
  phases: Phase[];
}

export type SectorId = 'kristang' | 'thuranin' | 'slicer' | 'bosphuraq' | 'maxolhx';

export interface Sector {
  id: SectorId;
  title: string;
  /** The technology rank shown on the ladder. */
  tier: string;
  /** Which ship it needs: 0 Flying Dutchman, 1 Valkyrie. */
  ship: 0 | 1;
  bonus: number;
  waves: Wave[];
  boss: Boss;
}

const kristang: Wave[] = [
  [2, 'line3', 'k1', 'down', 120, 'm'],
  [6, 'file4', 'k1', 'sineL', 80],
  [9, 'file4', 'k1', 'sineR', 160],
  [13, 'vee5', 'k1', 'down', 120, 'm'],
  [17, 'pair', 'k1', 'diagR', 40],
  [18, 'pair', 'k1', 'diagL', 200],
  [21, 'solo', 'k2', 'hold', 120],
  [24, 'line3', 'k1', 'fast', 70],
  [26, 'line3', 'k1', 'fast', 170],
  [29, 'file4', 'k1', 'sineL', 150, 'm'],
  [32, 'file4', 'k1', 'swoopR', 90],
  [35, 'pair', 'k2', 'hold', 120],
  [38, 'line5', 'k1', 'down', 120],
  [42, 'file6', 'k1', 'wide', 120, 'm'],
  [46, 'solo', 'k3', 'perch', 120],
  [49, 'line3', 'k1', 'down', 60],
  [51, 'line3', 'k1', 'down', 180],
  [55, 'wide2', 'k2', 'holdLow', 120, 'm'],
  [58, 'file4', 'k1', 'sineL', 60],
  [60, 'file4', 'k1', 'sineR', 180],
  [64, 'vee5', 'k1', 'fast', 120],
  [67, 'solo', 'k2', 'hold', 60],
  [68, 'solo', 'k2', 'hold', 180],
  [72, 'wall4', 'k1', 'down', 120, 'm'],
  [75, 'file4', 'k1', 'dive', 40],
  [77, 'file4', 'k1', 'dive', 200],
  [80, 'solo', 'k3', 'perch', 80],
  [83, 'line5', 'k1', 'down', 120],
  [86, 'file6', 'k1', 'wide', 120, 'm'],
  [90, 'wide2', 'k2', 'hold', 120],
  [92, 'line3', 'k1', 'fast', 120],
  [95, 'vee3', 'k1', 'dive', 60],
  [96, 'vee3', 'k1', 'dive', 180],
  [100, 'solo', 'k3', 'perch', 160],
  [103, 'file4', 'k1', 'sineL', 170, 'm'],
  [105, 'file4', 'k1', 'swoopR', 70],
  [108, 'line5', 'k1', 'down', 120],
  [111, 'wide2', 'k2', 'holdLow', 120],
  [114, 'vee5', 'k1', 'muster', 120, 'm'],
  [118, 'file6', 'k1', 'sineL', 100],
  [120, 'file6', 'k1', 'sineR', 140],
  [124, 'wide2', 'k3', 'perch', 120],
  [128, 'wall4', 'k1', 'down', 120, 'm'],
  [131, 'line3', 'k1', 'dive', 120],
  [134, 'wide2', 'k2', 'hold', 120],
  [137, 'line5', 'k1', 'fast', 120],
  [140, 'vee5', 'k1', 'down', 120, 'm'],
  [144, 'file6', 'k1', 'wide', 120],
  [148, 'line5', 'k1', 'down', 120],
];

const thuranin: Wave[] = [
  [2, 'line3', 't1', 'muster', 120, 'm'],
  [5, 'file4', 't1', 'swoopL', 160],
  [7, 'file4', 't1', 'swoopR', 80],
  [10, 'solo', 't2', 'hang', 120, 'j', 60],
  [13, 'vee5', 't1', 'muster', 120, 'm'],
  [16, 'pair', 't1', 'dive', 40],
  [17, 'pair', 't1', 'dive', 200],
  [20, 'wide2', 't2', 'hang', 120, 'j', 70],
  [24, 'file6', 't1', 'sineL', 90],
  [27, 'solo', 't2', 'perch', 120, 'd'],
  [28, 'line3', 't1', 'down', 120, 'm'],
  [32, 'file4', 't1', 'swoopR', 60],
  [34, 'file4', 't1', 'swoopL', 180],
  [37, 'solo', 't3', 'hang', 120, 'j', 56],
  [41, 'line5', 't1', 'muster', 120, 'm'],
  [44, 'wide2', 't2', 'hang', 120, 'j', 90],
  [47, 'file6', 't1', 'wide', 120],
  [50, 'vee3', 't1', 'dive', 70],
  [51, 'vee3', 't1', 'dive', 170],
  [54, 'solo', 't2', 'perch', 70, 'd'],
  [55, 'solo', 't3', 'hang', 170, 'j', 60],
  [59, 'wall4', 't1', 'muster', 120, 'm'],
  [62, 'file4', 't1', 'sineR', 150],
  [64, 'file4', 't1', 'sineL', 90],
  [67, 'wide3', 't2', 'hang', 120, 'j', 64],
  [71, 'vee5', 't1', 'muster', 120, 'm'],
  [74, 'pair', 't1', 'dive', 60],
  [75, 'pair', 't1', 'dive', 180],
  [78, 'solo', 't3', 'perch', 120, 'd'],
  [80, 'file6', 't1', 'wide', 120],
  [84, 'wide2', 't2', 'hang', 120, 'j', 50],
  [87, 'line5', 't1', 'muster', 120, 'm'],
  [90, 'file4', 't1', 'swoopL', 200],
  [91, 'file4', 't1', 'swoopR', 40],
  [94, 'wide2', 't3', 'hang', 120, 'j', 60],
  [98, 'vee5', 't1', 'down', 120],
  [101, 'solo', 't2', 'perch', 180, 'd'],
  [102, 'solo', 't2', 'hang', 60, 'j', 80],
  [105, 'wall4', 't1', 'muster', 120, 'm'],
  [108, 'file6', 't1', 'sineL', 120],
  [111, 'wide3', 't2', 'hang', 120, 'j', 60],
  [115, 'vee3', 't1', 'dive', 120],
  [118, 'line5', 't1', 'muster', 120, 'm'],
  [121, 'solo', 't3', 'hang', 120, 'j', 50],
  [122, 'wide2', 't2', 'perch', 120, 'd'],
  [126, 'file6', 't1', 'wide', 120],
  [129, 'file4', 't1', 'swoopL', 170],
  [130, 'file4', 't1', 'swoopR', 70],
  [133, 'wide2', 't3', 'hang', 120, 'j', 70],
  [137, 'wall4', 't1', 'muster', 120, 'm'],
  [140, 'wide3', 't2', 'hang', 120, 'j', 60],
  [144, 'vee5', 't1', 'muster', 120, 'm'],
  [147, 'line5', 't1', 'dive', 120],
];

const bosphuraq: Wave[] = [
  [3, 'line3', 'b1', 'down', 120, 'm'],
  [7, 'solo', 'b2', 'hold', 120],
  [11, 'pair', 'b1', 'sineL', 80],
  [12, 'pair', 'b1', 'sineR', 160],
  [15, 'wide2', 'b2', 'hold', 120, 'm'],
  [20, 'vee3', 'b1', 'fast', 120],
  [23, 'solo', 'b3', 'perch', 120],
  [27, 'file4', 'b1', 'sineL', 160, 'm'],
  [30, 'solo', 'b2', 'holdLow', 60],
  [31, 'solo', 'b2', 'holdLow', 180],
  [35, 'line3', 'b1', 'dive', 120],
  [38, 'solo', 'b2', 'perch', 120, 'd'],
  [40, 'vee5', 'b1', 'down', 120, 'm'],
  [45, 'wide2', 'b2', 'hold', 120],
  [48, 'file4', 'b1', 'wide', 120],
  [52, 'solo', 'b3', 'perch', 70],
  [54, 'solo', 'b3', 'perch', 170],
  [58, 'line5', 'b1', 'muster', 120, 'm'],
  [62, 'wide3', 'b2', 'hold', 120],
  [66, 'pair', 'b1', 'dive', 50],
  [67, 'pair', 'b1', 'dive', 190],
  [70, 'solo', 'b3', 'perch', 120, 'd'],
  [72, 'file4', 'b1', 'sineL', 70, 'm'],
  [74, 'file4', 'b1', 'sineR', 170],
  [78, 'wide2', 'b2', 'holdLow', 120],
  [82, 'vee5', 'b1', 'fast', 120],
  [85, 'solo', 'b3', 'hold', 120],
  [89, 'wall4', 'b1', 'down', 120, 'm'],
  [92, 'wide2', 'b2', 'hold', 120],
  [96, 'line3', 'b1', 'dive', 120],
  [99, 'wide2', 'b3', 'perch', 120],
  [103, 'file4', 'b1', 'sineR', 80, 'm'],
  [105, 'file4', 'b1', 'swoopL', 160],
  [108, 'solo', 'b2', 'perch', 120, 'd'],
  [110, 'wide2', 'b2', 'holdLow', 120],
  [114, 'vee5', 'b1', 'muster', 120, 'm'],
  [118, 'wide3', 'b2', 'hold', 120],
  [122, 'solo', 'b3', 'perch', 120],
  [124, 'line5', 'b1', 'down', 120],
  [128, 'wide2', 'b3', 'perch', 120, 'm'],
  [132, 'file4', 'b1', 'wide', 120],
  [135, 'wide3', 'b2', 'hold', 120],
  [139, 'vee5', 'b1', 'muster', 120, 'm'],
  [143, 'wide2', 'b2', 'holdLow', 120],
  [146, 'line5', 'b1', 'dive', 120],
];

const maxolhx: Wave[] = [
  [3, 'line3', 'm1', 'down', 120, 'm'],
  [6, 'file4', 'm1', 'sineL', 80],
  [8, 'file4', 'm1', 'sineR', 160],
  [11, 'solo', 'm2', 'hang', 120, 'j', 60],
  [14, 'vee5', 'm1', 'muster', 120, 'm'],
  [18, 'wide2', 'm2', 'hang', 120, 'j', 70],
  [21, 'pair', 'm1', 'dive', 50],
  [22, 'pair', 'm1', 'dive', 190],
  [25, 'solo', 'm3', 'hang', 120, 'j', 50],
  [29, 'line5', 'm1', 'down', 120, 'm'],
  [32, 'solo', 'm2', 'perch', 120, 'd'],
  [34, 'file4', 'm1', 'swoopL', 170],
  [35, 'file4', 'm1', 'swoopR', 70],
  [38, 'wide2', 'm2', 'hang', 120, 'j', 90],
  [42, 'vee5', 'm1', 'muster', 120, 'm'],
  [45, 'solo', 'm3', 'hang', 70, 'j', 60],
  [47, 'file6', 'm1', 'wide', 120],
  [51, 'wide3', 'm2', 'hang', 120, 'j', 60],
  [55, 'wall4', 'm1', 'down', 120, 'm'],
  [58, 'solo', 'm3', 'hang', 170, 'j', 56],
  [60, 'vee3', 'm1', 'dive', 120],
  [63, 'solo', 'm2', 'perch', 60, 'd'],
  [64, 'wide2', 'm2', 'hang', 150, 'j', 80],
  [68, 'line5', 'm1', 'muster', 120, 'm'],
  [71, 'file4', 'm1', 'sineL', 100],
  [73, 'file4', 'm1', 'sineR', 140],
  [76, 'wide2', 'm3', 'hang', 120, 'j', 56],
  [80, 'vee5', 'm1', 'down', 120],
  [83, 'wide3', 'm2', 'hang', 120, 'j', 70],
  [87, 'wall4', 'm1', 'muster', 120, 'm'],
  [90, 'solo', 'm3', 'perch', 120, 'd'],
  [92, 'file6', 'm1', 'wide', 120],
  [96, 'wide2', 'm2', 'hang', 120, 'j', 60],
  [99, 'pair', 'm1', 'dive', 60],
  [100, 'pair', 'm1', 'dive', 180],
  [103, 'wide2', 'm3', 'hang', 120, 'j', 64],
  [107, 'line5', 'm1', 'muster', 120, 'm'],
  [110, 'wide3', 'm2', 'hang', 120, 'j', 56],
  [114, 'vee5', 'm1', 'fast', 120],
  [117, 'solo', 'm2', 'perch', 180, 'd'],
  [118, 'solo', 'm3', 'hang', 80, 'j', 60],
  [122, 'wall4', 'm1', 'down', 120, 'm'],
  [125, 'file4', 'm1', 'swoopL', 180],
  [126, 'file4', 'm1', 'swoopR', 60],
  [129, 'wide2', 'm3', 'hang', 120, 'j', 60],
  [133, 'wide3', 'm2', 'hang', 120, 'j', 80],
  [137, 'vee5', 'm1', 'muster', 120, 'm'],
  [140, 'wide2', 'm3', 'hang', 120, 'j', 50],
  [144, 'line5', 'm1', 'dive', 120],
  [148, 'wall4', 'm1', 'muster', 120, 'm'],
];

export const SECTORS: Sector[] = [
  {
    id: 'kristang',
    title: 'KRISTANG',
    tier: 'THIRD TIER',
    ship: 0,
    bonus: 5000,
    waves: kristang,
    boss: {
      name: 'WE WHO STAND UNBROKEN UPON THE BONES OF LESSER CLANS',
      short: 'Bones',
      parts: [{ type: 'kboss', dx: 0, dy: 0 }],
      y: 64,
      phases: [
        { from: 0, sway: 60, rate: 0.012, attacks: [{ kind: 'fan', every: 90, n: 5, speed: 1.5 }, { kind: 'missile', every: 200, n: 2 }] },
        {
          from: 0.5,
          sway: 80,
          rate: 0.018,
          attacks: [{ kind: 'fan', every: 80, n: 7, speed: 1.6 }, { kind: 'aimed', every: 40, speed: 1.8 }, { kind: 'missile', every: 140, n: 2 }],
        },
      ],
    },
  },
  {
    id: 'thuranin',
    title: 'THURANIN',
    tier: 'SECOND TIER',
    ship: 0,
    bonus: 10000,
    waves: thuranin,
    boss: {
      name: 'STAR CARRIER 7714-KETH',
      short: 'Keth',
      parts: [{ type: 'tboss', dx: 0, dy: 0 }],
      y: 70,
      phases: [
        { from: 0, sway: 40, rate: 0.014, attacks: [{ kind: 'burst', every: 70, n: 3, speed: 2.6 }, { kind: 'shed', every: 240, shed: 't1', path: 'dive', n: 2 }] },
        {
          from: 0.35,
          sway: 40,
          rate: 0.014,
          damper: true,
          attacks: [{ kind: 'fan', every: 90, n: 7, speed: 2 }, { kind: 'shed', every: 160, shed: 't1', path: 'dive', n: 2 }],
        },
        { from: 0.7, sway: 70, rate: 0.02, attacks: [{ kind: 'ring', every: 110, n: 14, speed: 1.8 }, { kind: 'burst', every: 60, n: 5, speed: 2.6 }] },
      ],
    },
  },
  {
    id: 'slicer',
    title: 'THE BAGEL SLICER',
    tier: 'FIRST TIER',
    ship: 0,
    bonus: 20000,
    waves: [],
    boss: {
      name: 'TWO EXTINCTION-CLASS BATTLECRUISERS AND A HEAVY CRUISER',
      short: 'kitties',
      parts: [
        { type: 'ext', dx: -66, dy: 0 },
        { type: 'ext', dx: 66, dy: 0 },
        { type: 'cru', dx: 0, dy: 44 },
      ],
      y: 60,
      timerS: T.slicerS,
      phases: [
        {
          from: 0,
          sway: 0,
          rate: 0,
          damper: true,
          attacks: [
            { kind: 'darts', every: 170, n: 5, speed: 1.8, part: 0 },
            { kind: 'darts', every: 170, n: 5, speed: 1.8, part: 1 },
            { kind: 'aimed', every: 55, speed: 2.4, part: 2 },
          ],
        },
        {
          from: 0.4,
          sway: 0,
          rate: 0,
          damper: true,
          attacks: [
            { kind: 'fan', every: 100, n: 5, speed: 1.9, part: 0 },
            { kind: 'fan', every: 100, n: 5, speed: 1.9, part: 1 },
            { kind: 'darts', every: 130, n: 8, speed: 2, part: 2 },
          ],
        },
        {
          from: 0.75,
          sway: 0,
          rate: 0,
          damper: true,
          attacks: [
            { kind: 'darts', every: 110, n: 6, speed: 2, part: 0 },
            { kind: 'darts', every: 110, n: 6, speed: 2, part: 1 },
            { kind: 'ring', every: 100, n: 16, speed: 1.7, part: 2 },
          ],
        },
      ],
    },
  },
  {
    id: 'bosphuraq',
    title: 'BOSPHURAQ',
    tier: 'SECOND TIER',
    ship: 1,
    bonus: 15000,
    waves: bosphuraq,
    boss: {
      name: 'IMPERIAL BATTLESHIP TALON OF THE NINTH SKY',
      short: 'Talon',
      parts: [{ type: 'bboss', dx: 0, dy: 0 }],
      y: 68,
      phases: [
        { from: 0, sway: 50, rate: 0.012, attacks: [{ kind: 'beam', every: 220, dx: 26 }, { kind: 'fan', every: 100, n: 5, speed: 2 }] },
        { from: 0.4, sway: 50, rate: 0.012, damper: true, attacks: [{ kind: 'beam', every: 160 }, { kind: 'aimed', every: 30, speed: 2.4 }] },
        { from: 0.75, sway: 70, rate: 0.018, attacks: [{ kind: 'beam', every: 130, dx: 14 }, { kind: 'ring', every: 120, n: 16, speed: 1.9 }] },
      ],
    },
  },
  {
    id: 'maxolhx',
    title: 'MAXOLHX: THE EIGHTH FLEET',
    tier: 'FIRST TIER',
    ship: 1,
    bonus: 30000,
    waves: maxolhx,
    boss: {
      name: 'VENGEANCE-CLASS BATTLECRUISER SERENE CONTEMPT',
      short: 'Contempt',
      parts: [{ type: 'mboss', dx: 0, dy: 0 }],
      y: 70,
      phases: [
        { from: 0, sway: 50, rate: 0.014, attacks: [{ kind: 'darts', every: 140, n: 8, speed: 2 }, { kind: 'aimed', every: 45, speed: 3 }] },
        { from: 0.33, sway: 50, rate: 0.014, damper: true, attacks: [{ kind: 'darts', every: 120, n: 12, speed: 2 }, { kind: 'fan', every: 80, n: 7, speed: 2.2 }] },
        {
          from: 0.66,
          sway: 80,
          rate: 0.02,
          attacks: [
            { kind: 'ring', every: 100, n: 18, speed: 2 },
            { kind: 'darts', every: 110, n: 10, speed: 2.2 },
            { kind: 'shed', every: 300, shed: 'm1', path: 'dive', n: 2 },
          ],
        },
      ],
    },
  },
];

export const sectorOf = (id: SectorId): Sector => SECTORS.find((s) => s.id === id) as Sector;
