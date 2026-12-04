// The sortie (X15, X17): a pure fixed-step simulation. No DOM, no canvas, no clock: state in, input in, state out.
// Everything comes from fixed pools made once in newSortie; step() allocates nothing.
// Same seed, same field height and same inputs give the same sortie.

import { FORMATIONS, PATHS, TYPES } from './data';
import type { Attack, Path, Sector, ShipType, Wave } from './data';
import { T } from './tuning';

/** What the hangar hands the sortie: the ship and everything its refits gave (X9). */
export interface Loadout {
  ship: 0 | 1;
  stage: 0 | 1 | 2;
  shields: number;
  gunCap: number;
  /** Hulls a rail round goes through; 0 is no railguns. */
  railHulls: number;
  /** 0 none, 1 stops missiles, 2 also stops darts. */
  pd: 0 | 1 | 2;
  missiles: number;
  missileDmg: number;
  splash: number;
  fireEvery: number;
  pull: number;
  wide: boolean;
  elder: boolean;
}

/** What happened in a step, for the view's sound, shake and voices: pairs of [code, argument]. */
export const E = {
  hit: 1,
  lastShield: 2,
  shipLost: 3,
  killS: 4,
  killL: 5,
  pickup: 6, // arg: 0 capacitor, 1 Fluffernutter, 2 beer can, 3 salvage
  oddsUp: 7, // arg: the new odds
  chainDrop: 8,
  trick: 9,
  locked: 10, // the trick was asked for under a damper
  damperOn: 11,
  damperOff: 12,
  warning: 13,
  phase: 14,
  bossDead: 15,
  tick: 16, // arg: seconds left on the slicer
  slice: 17,
  charge: 18,
  drone: 19,
  ranOff: 20,
  bossIn: 21,
} as const;

export interface Ship {
  on: boolean;
  uid: number;
  type: ShipType;
  path: Path;
  x: number;
  y: number;
  x0: number;
  vx: number;
  age: number;
  aux: number;
  hp: number;
  group: number;
  damper: boolean;
  warp: number;
  flash: number;
  fire: number;
  beam: number;
  beamX: number;
  beamD: number;
  run: number;
  /** 0, or the boss part's index plus one. */
  part: number;
}

export interface Pshot {
  on: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  /** 0 maser, 1 heavy maser, 2 rail, 3 missile. */
  kind: number;
  hulls: number;
  last: number;
}

export interface Eshot {
  on: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dart: boolean;
  home: number;
}

export interface Part {
  on: boolean;
  x: number;
  y: number;
  age: number;
  life: number;
  /** 0 small burst, 1 large burst, 2 a jump's gamma-ray flash, 3 a faint one. */
  kind: number;
}

export interface Pick {
  on: boolean;
  x: number;
  y: number;
  /** 0 capacitor, 1 Fluffernutter, 2 beer can, 3 salvage. */
  kind: number;
  value: number;
}

export interface Sortie {
  sector: Sector;
  load: Loadout;
  seed: number;
  rng: number;
  h: number;
  t: number;
  /** 0 flying, 1 won, 2 lost. */
  outcome: 0 | 1 | 2;
  endIn: number;
  won: boolean;
  px: number;
  py: number;
  bank: number;
  bankT: number;
  dead: boolean;
  shields: number;
  gun: number;
  invuln: number;
  charges: number;
  fireT: number;
  volley: number;
  missT: number;
  pdT: number;
  chain: number;
  chainT: number;
  chainBest: number;
  oddsBest: number;
  score: number;
  salvage: number;
  hits: number;
  tricks: number;
  kills: number;
  elderPaid: boolean;
  dampers: number;
  bossDamp: boolean;
  locked: boolean;
  wave: number;
  bossAt: number;
  /** 0 not yet, 1 the WARNING band, 2 the fight, 3 over. */
  bossState: number;
  bossT: number;
  bossMax: number;
  bossPh: number;
  phase: number;
  atk: Int16Array;
  boss: Ship[];
  ships: Ship[];
  pshots: Pshot[];
  eshots: Eshot[];
  parts: Part[];
  picks: Pick[];
  groupLeft: Int16Array;
  groupLost: Uint8Array;
  uid: number;
  /** Spawns a full pool turned away. */
  refused: number;
  /** The result has been handed over (one report a sortie). */
  filed: boolean;
  ev: Int16Array;
  evN: number;
}

const W = T.fieldW;
const COS = Math.cos(T.dartTurn);
const SIN = Math.sin(T.dartTurn);

const pool = <X>(n: number, make: () => X): X[] => Array.from({ length: n }, make);

export function newSortie(sector: Sector, load: Loadout, seed: number, h: number): Sortie {
  const blank = TYPES.k1 as ShipType;
  const path = PATHS.down as Path;
  const last = sector.waves[sector.waves.length - 1];
  const ships: Ship[] = pool(T.capShips, () => ({
    on: false, uid: 0, type: blank, path, x: 0, y: 0, x0: 0, vx: 0, age: 0, aux: 0, hp: 0, group: -1, damper: false,
    warp: 0, flash: 0, fire: 0, beam: 0, beamX: 0, beamD: 0, run: 0, part: 0,
  }));
  return {
    sector,
    load,
    seed,
    rng: seed | 0,
    h,
    t: 0,
    outcome: 0,
    endIn: 0,
    won: false,
    px: W / 2,
    py: h - T.shipBottom,
    bank: 0,
    bankT: 0,
    dead: false,
    shields: load.shields,
    gun: 1,
    invuln: 0,
    charges: T.startCharges,
    fireT: 0,
    volley: 0,
    missT: T.missileEvery,
    pdT: 0,
    chain: 0,
    chainT: 0,
    chainBest: 0,
    oddsBest: 1,
    score: 0,
    salvage: 0,
    hits: 0,
    tricks: 0,
    kills: 0,
    elderPaid: false,
    dampers: 0,
    bossDamp: false,
    locked: false,
    wave: 0,
    bossAt: Math.round((last ? last[0] + T.bossDelayS : 2) * T.hz),
    bossState: 0,
    bossT: 0,
    bossMax: 1,
    bossPh: 0,
    phase: -1,
    atk: new Int16Array(8),
    boss: sector.boss.parts.map(() => ships[0] as Ship),
    ships,
    pshots: pool(T.capPshots, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, dmg: 0, kind: 0, hulls: 0, last: 0 })),
    eshots: pool(T.capEshots, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, dart: false, home: 0 })),
    parts: pool(T.capParts, () => ({ on: false, x: 0, y: 0, age: 0, life: 0, kind: 0 })),
    picks: pool(T.capPicks, () => ({ on: false, x: 0, y: 0, kind: 0, value: 0 })),
    groupLeft: new Int16Array(Math.max(1, sector.waves.length)),
    groupLost: new Uint8Array(Math.max(1, sector.waves.length)),
    uid: 0,
    refused: 0,
    filed: false,
    ev: new Int16Array(64),
    evN: 0,
  };
}

/** The Jeraptha's odds for a chain (X6). */
export function odds(chain: number): number {
  let o = 1;
  for (let i = 0; i < T.oddsAt.length; i++) if (chain >= (T.oddsAt[i] as number)) o++;
  return o;
}

/** A stealthed ship (not drawn solid, cannot be hit, does not fire), or a recorder drone still ejecting. */
export const hidden = (sh: Ship): boolean =>
  sh.type.drone ? sh.age <= T.droneSafe : sh.type.stealth === true && sh.age % (T.stealthOn + T.stealthOff) >= T.stealthOn;

/** A beam in its firing steps (after the warning line). */
export const beamLive = (sh: Ship): boolean => sh.beam > 0 && sh.beam <= T.beamFire;

function emit(s: Sortie, code: number, arg = 0): void {
  if (s.evN + 1 < s.ev.length) {
    s.ev[s.evN++] = code;
    s.ev[s.evN++] = arg;
  }
}

function rnd(s: Sortie): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function spawn(s: Sortie, type: ShipType, path: Path, x: number, y: number, group: number): Ship | null {
  for (let i = 0; i < s.ships.length; i++) {
    const sh = s.ships[i] as Ship;
    if (sh.on) continue;
    sh.on = true;
    sh.uid = ++s.uid;
    sh.type = type;
    sh.path = path;
    sh.x = sh.x0 = x;
    sh.y = y;
    sh.vx = path.vx ?? 0;
    if (path.kind === 'dive') {
      const steps = Math.max(1, (s.py - y) / path.vy);
      sh.vx = Math.max(-1.2, Math.min(1.2, (s.px - x) / steps));
    }
    sh.age = sh.aux = 0;
    sh.hp = type.hp;
    sh.group = group;
    sh.damper = false;
    sh.warp = sh.flash = sh.beam = sh.run = sh.part = 0;
    sh.fire = type.fire ? (type.fire.every >> 1) + ((i * 13) % 40) : 0;
    return sh;
  }
  s.refused++;
  return null;
}

function eshot(s: Sortie, x: number, y: number, vx: number, vy: number, dart: boolean): void {
  for (let i = 0; i < s.eshots.length; i++) {
    const e = s.eshots[i] as Eshot;
    if (e.on) continue;
    e.on = true;
    e.x = x;
    e.y = y;
    e.vx = vx;
    e.vy = vy;
    e.dart = dart;
    e.home = dart ? T.dartHome : 0;
    return;
  }
  s.refused++;
}

function pshot(s: Sortie, x: number, vx: number, vy: number, dmg: number, kind: number, hulls: number): void {
  for (let i = 0; i < s.pshots.length; i++) {
    const p = s.pshots[i] as Pshot;
    if (p.on) continue;
    p.on = true;
    p.x = x;
    p.y = s.py - 10;
    p.vx = vx;
    p.vy = vy;
    p.dmg = dmg;
    p.kind = kind;
    p.hulls = hulls;
    p.last = 0;
    return;
  }
  s.refused++;
}

function part(s: Sortie, x: number, y: number, kind: number, life: number): void {
  for (let i = 0; i < s.parts.length; i++) {
    const p = s.parts[i] as Part;
    if (p.on) continue;
    p.on = true;
    p.x = x;
    p.y = y;
    p.age = 0;
    p.life = life;
    p.kind = kind;
    return;
  }
  s.refused++;
}

function pick(s: Sortie, x: number, y: number, kind: number, value: number): void {
  for (let i = 0; i < s.picks.length; i++) {
    const p = s.picks[i] as Pick;
    if (p.on) continue;
    p.on = true;
    p.x = Math.max(8, Math.min(W - 8, x));
    p.y = y;
    p.kind = kind;
    p.value = value;
    return;
  }
  s.refused++;
}

const BURST = 24; // six frames, four steps each

/** Take a ship off the field. A marked formation pays its pickup when the last one dies and none got away. */
function release(s: Sortie, sh: Ship, escaped: boolean): void {
  sh.on = false;
  if (sh.damper) s.dampers--;
  const g = sh.group;
  if (g < 0) return;
  if (escaped) s.groupLost[g] = 1;
  s.groupLeft[g] = (s.groupLeft[g] as number) - 1;
  if (s.groupLeft[g] === 0 && !s.groupLost[g] && (s.sector.waves[g]?.[5] ?? '').includes('m')) {
    const total = (T.dropWeights[0] as number) + (T.dropWeights[1] as number) + (T.dropWeights[2] as number);
    const r = rnd(s) * total;
    pick(s, sh.x, sh.y, r < (T.dropWeights[0] as number) ? 0 : r < (T.dropWeights[0] as number) + (T.dropWeights[1] as number) ? 1 : 2, 0);
  }
}

function win(s: Sortie, code: number): void {
  s.bossState = 3;
  s.bossDamp = false;
  s.score += s.sector.bonus + (s.hits === 0 ? T.noHitBonus : 0);
  s.endIn = T.endDelay;
  s.won = true;
  for (let i = 0; i < s.eshots.length; i++) (s.eshots[i] as Eshot).on = false;
  emit(s, code);
}

function kill(s: Sortie, sh: Ship): void {
  const ty = sh.type;
  const big = ty.r >= 10;
  part(s, sh.x, sh.y, big ? 1 : 0, BURST);
  emit(s, big ? E.killL : E.killS);
  const dx = sh.x - s.px;
  const dy = sh.y - s.py;
  const before = odds(s.chain);
  s.chain += dx * dx + dy * dy < T.knife * T.knife ? 2 : 1;
  s.chainT = T.chainWindow;
  if (s.chain > s.chainBest) s.chainBest = s.chain;
  const o = odds(s.chain);
  if (o > before) emit(s, E.oddsUp, o);
  if (o > s.oddsBest) s.oddsBest = o;
  s.score += ty.score * o;
  s.kills++;
  if (s.load.elder && !s.elderPaid && s.chain >= T.elderChain) {
    s.elderPaid = true;
    if (s.charges < T.maxCharges) {
      s.charges++;
      emit(s, E.charge);
    }
  }
  if (ty.salvage) pick(s, sh.x, sh.y, 3, ty.salvage);
  if (ty.drone) {
    s.salvage += T.droneBonus;
    emit(s, E.drone);
  } else if (ty.species === 'thuranin' && !ty.missile) {
    // the drone ejects sideways, out of the column our fire is coming up (and back in if that is off the field)
    const d = spawn(s, TYPES.drone as ShipType, PATHS.eject as Path, sh.x, sh.y, -1);
    if (d) {
      const away = sh.x >= s.px ? 1 : -1;
      const reach = d.vx * T.droneSafe;
      d.vx *= sh.x + away * reach < T.edge || sh.x + away * reach > W - T.edge ? -away : away;
    }
  }
  release(s, sh, false); // after the drone is out: a freed slot must not be handed to it
  if (sh.part) {
    part(s, sh.x - 14, sh.y + 8, 1, BURST + 8);
    part(s, sh.x + 16, sh.y - 6, 1, BURST + 16);
    win(s, E.bossDead);
  }
}

function damage(s: Sortie, sh: Ship, dmg: number): void {
  sh.flash = 2;
  if (sh.type.immune || (sh.type.drone && hidden(sh))) return;
  sh.hp -= dmg;
  if (sh.hp <= 0) kill(s, sh);
  else if (sh.type.runs && sh.run === 0 && sh.hp <= sh.type.hp * T.runAt) sh.run = T.runSteps;
}

function hurt(s: Sortie): void {
  if (s.invuln > 0 || s.dead || s.endIn > 0) return;
  s.hits++;
  if (s.chain >= (T.oddsAt[0] as number)) emit(s, E.chainDrop);
  s.chain = 0;
  s.chainT = 0;
  if (s.shields > 0) {
    s.shields--;
    if (s.gun > 1) s.gun--;
    s.invuln = T.invuln;
    emit(s, s.shields === 0 ? E.lastShield : E.hit);
  } else {
    s.dead = true;
    s.won = false;
    s.endIn = T.endDelay;
    part(s, s.px, s.py, 1, BURST);
    emit(s, E.shipLost);
  }
}

function fire(s: Sortie, sh: Ship, f: Attack): void {
  const x = sh.x;
  const y = sh.y + sh.type.r * 0.6;
  const n = f.n ?? 1;
  const v = f.speed ?? 1.5;
  const dx = s.px - x;
  const dy = s.py - y;
  const d = Math.max(1, Math.hypot(dx, dy));
  switch (f.kind) {
    case 'aimed':
      eshot(s, x, y, (dx / d) * v, (dy / d) * v, false);
      break;
    case 'burst':
      for (let i = 0; i < n; i++) eshot(s, x, y, (dx / d) * (v + i * 0.22), (dy / d) * (v + i * 0.22), false);
      break;
    case 'fan':
      for (let i = 0; i < n; i++) {
        const a = Math.PI / 2 + (i - (n - 1) / 2) * 0.2;
        eshot(s, x, y, Math.cos(a) * v, Math.sin(a) * v, false);
      }
      break;
    case 'ring':
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + s.t * 0.013;
        eshot(s, x, y, Math.cos(a) * v, Math.sin(a) * v, false);
      }
      break;
    case 'darts':
      for (let i = 0; i < n; i++) {
        const a = Math.PI / 2 + (i - (n - 1) / 2) * 0.28;
        eshot(s, x, y, Math.cos(a) * v, Math.sin(a) * v, true);
      }
      break;
    case 'missile':
      for (let i = 0; i < n; i++) spawn(s, TYPES.kmis as ShipType, PATHS.seek as Path, x + (i * 2 - (n - 1)) * 8, y, -1);
      break;
    case 'beam':
      sh.beam = T.beamWarn + T.beamFire;
      sh.beamX = x;
      sh.beamD = f.dx ?? 0;
      break;
    case 'shed':
      for (let i = 0; i < n; i++) spawn(s, TYPES[f.shed ?? ''] as ShipType, PATHS[f.path ?? ''] as Path, x + (i * 2 - (n - 1)) * 14, sh.y, -1);
      break;
  }
}

function spawnWave(s: Sortie, g: number): void {
  const w = s.sector.waves[g] as Wave;
  const form = FORMATIONS[w[1]] as [number, number][];
  const type = TYPES[w[2]] as ShipType;
  const path = PATHS[w[3]] as Path;
  const flags = w[5] ?? '';
  const jump = flags.includes('j');
  s.groupLeft[g] = form.length;
  s.groupLost[g] = 0;
  for (let i = 0; i < form.length; i++) {
    const o = form[i] as [number, number];
    const sh = spawn(s, type, path, w[4] + o[0], (jump ? (w[6] ?? 60) : -type.r) + o[1], g);
    if (!sh) {
      s.groupLeft[g] = (s.groupLeft[g] as number) - 1;
      s.groupLost[g] = 1;
      continue;
    }
    if (jump) {
      sh.warp = type.species === 'thuranin' ? T.tellThuranin : type.species === 'maxolhx' ? T.tellMaxolhx : T.tell;
      part(s, sh.x, sh.y, type.species === 'maxolhx' ? 3 : 2, sh.warp);
    }
    if (i === 0 && flags.includes('d')) {
      sh.damper = true;
      s.dampers++;
    }
  }
}

function move(s: Sortie, sh: Ship): void {
  const p = sh.path;
  switch (p.kind) {
    case 'line':
    case 'dive':
      sh.x += sh.vx;
      sh.y += p.vy;
      break;
    case 'sine':
      sh.y += p.vy;
      sh.x = sh.x0 + (p.amp ?? 0) * Math.sin(sh.age * (p.freq ?? 0));
      break;
    case 'arc':
      sh.vx += p.ax ?? 0;
      sh.x += sh.vx;
      sh.y += p.vy;
      break;
    case 'hold':
      if (sh.y < (p.holdY ?? 0) || sh.aux > (p.holdT ?? 0)) sh.y += p.vy;
      else {
        sh.aux++;
        sh.x = sh.x0 + (p.amp ?? 0) * Math.sin(sh.aux * (p.freq ?? 0));
      }
      break;
    case 'wait':
      if (sh.aux++ > (p.holdT ?? 0)) sh.y += p.vy;
      break;
    case 'eject':
      if (sh.age <= (p.holdT ?? 0)) sh.x += sh.vx;
      else sh.y += p.vy;
      break;
    case 'seek':
      sh.vx = Math.max(-0.9, Math.min(0.9, sh.vx + (s.px > sh.x ? 0.03 : -0.03)));
      sh.x += sh.vx;
      sh.y += p.vy;
      break;
  }
}

function bossStep(s: Sortie): void {
  const b = s.sector.boss;
  const lead = s.boss[0] as Ship;
  s.bossT++;
  const total = (b.timerS ?? 0) * T.hz;
  const prog = total ? s.bossT / total : 1 - lead.hp / s.bossMax;
  let ph = Math.max(0, s.phase);
  while (ph + 1 < b.phases.length && prog >= (b.phases[ph + 1] as (typeof b.phases)[number]).from) ph++;
  const P = b.phases[ph] as (typeof b.phases)[number];
  if (ph !== s.phase) {
    if (s.phase >= 0) emit(s, E.phase);
    s.phase = ph;
    for (let i = 0; i < s.atk.length; i++) s.atk[i] = 40 + i * 23;
    s.bossDamp = P.damper === true;
  }
  if (lead.beam === 0) s.bossPh += P.rate;
  for (let i = 0; i < s.boss.length; i++) {
    const sh = s.boss[i] as Ship;
    const at = b.parts[i] as (typeof b.parts)[number];
    if (!sh.on || sh.warp > 0) continue;
    if (sh.y < b.y + at.dy) sh.y = Math.min(b.y + at.dy, sh.y + 0.8);
    sh.x = W / 2 + at.dx + P.sway * Math.sin(s.bossPh);
  }
  if (lead.warp === 0 && lead.y >= b.y - 1) {
    for (let i = 0; i < P.attacks.length; i++) {
      s.atk[i] = (s.atk[i] as number) - 1;
      if ((s.atk[i] as number) > 0) continue;
      const a = P.attacks[i] as Attack;
      s.atk[i] = a.every;
      fire(s, s.boss[a.part ?? 0] as Ship, a);
    }
  }
  if (total) {
    const left = total - s.bossT;
    if (left > 0 && left % (15 * T.hz) === 0) emit(s, E.tick, left / T.hz);
    if (left <= 0) {
      for (let i = 0; i < s.boss.length; i++) {
        const sh = s.boss[i] as Ship;
        sh.on = false;
        part(s, sh.x, sh.y, 1, BURST);
        part(s, sh.x - 12, sh.y + 10, 1, BURST + 10);
        part(s, sh.x + 12, sh.y - 10, 0, BURST + 18);
      }
      win(s, E.slice);
    }
  }
}

function trick(s: Sortie): void {
  if (s.dead || s.endIn > 0) return;
  if (s.dampers > 0 || s.bossDamp) return emit(s, E.locked);
  if (s.charges <= 0) return;
  s.charges--;
  s.tricks++;
  emit(s, E.trick);
  for (let i = 0; i < s.eshots.length; i++) (s.eshots[i] as Eshot).on = false;
  for (let i = 0; i < s.ships.length; i++) {
    const sh = s.ships[i] as Ship;
    if (!sh.on || sh.warp > 0) continue;
    damage(s, sh, sh.part && s.load.elder ? Math.max(T.trickDmg, T.elderBite * s.bossMax) : T.trickDmg);
  }
}

function volley(s: Sortie): void {
  const g = s.gun;
  const v = -T.maserSpeed;
  const heavy = g >= 2 ? 1 : 0;
  pshot(s, s.px - 4, 0, v, 1 + heavy, heavy, 1);
  pshot(s, s.px + 4, 0, v, 1 + heavy, heavy, 1);
  if (g >= 3) {
    const k = g >= 4 ? 1 : 0;
    pshot(s, s.px - 10, 0, v, 1 + k, k, 1);
    pshot(s, s.px + 10, 0, v, 1 + k, k, 1);
  }
  if (g >= 4) {
    pshot(s, s.px - 12, -1.1, v, 1, 0, 1);
    pshot(s, s.px + 12, 1.1, v, 1, 0, 1);
  }
  if (s.load.wide) {
    pshot(s, s.px - 16, 0, v, 2, 1, 1);
    pshot(s, s.px + 16, 0, v, 2, 1, 1);
  }
  if (s.load.railHulls && ++s.volley % T.railEvery === 0) {
    pshot(s, s.px - 7, 0, -T.railSpeed, T.railDmg, 2, s.load.railHulls);
    pshot(s, s.px + 7, 0, -T.railSpeed, T.railDmg, 2, s.load.railHulls);
  }
}

/** Point defense: one missile (or, with the grid, one dart) inside its range, at a limited rate. */
function pointDefense(s: Sortie): void {
  const r2 = T.pdRange * T.pdRange;
  for (let i = 0; i < s.ships.length; i++) {
    const sh = s.ships[i] as Ship;
    if (!sh.on || !sh.type.missile) continue;
    if ((sh.x - s.px) ** 2 + (sh.y - s.py) ** 2 > r2) continue;
    kill(s, sh);
    s.pdT = T.pdEvery;
    return;
  }
  if (s.load.pd < 2) return;
  for (let i = 0; i < s.eshots.length; i++) {
    const e = s.eshots[i] as Eshot;
    if (!e.on || !e.dart || (e.x - s.px) ** 2 + (e.y - s.py) ** 2 > r2) continue;
    e.on = false;
    part(s, e.x, e.y, 0, BURST >> 1);
    s.pdT = T.pdEvery;
    return;
  }
}

/** One step, a sixtieth of a second. dx, dy: how far the thumb moved, in art pixels. */
export function step(s: Sortie, dx: number, dy: number, useTrick: boolean): void {
  if (s.outcome) return;
  s.t++;
  const L = s.load;

  // the ship
  if (!s.dead) {
    s.px = Math.max(T.edge, Math.min(W - T.edge, s.px + dx));
    s.py = Math.max(T.topLimit, Math.min(s.h - 12, s.py + dy));
    if (dx < -0.4 || dx > 0.4) {
      s.bank = dx < 0 ? -1 : 1;
      s.bankT = 8;
    } else if (s.bankT > 0 && --s.bankT === 0) s.bank = 0;
    if (s.invuln > 0) s.invuln--;
    if (useTrick) trick(s);
    if (--s.fireT <= 0) {
      s.fireT = L.fireEvery;
      volley(s);
    }
    if (--s.missT <= 0) {
      s.missT = T.missileEvery;
      for (let i = 0; i < L.missiles; i++) {
        const o = i - (L.missiles - 1) / 2;
        pshot(s, s.px + o * 6, o * 0.35, -T.missileSpeed, L.missileDmg, 3, 1);
      }
    }
    if (L.pd && --s.pdT <= 0) pointDefense(s);
  }

  // the script
  const waves = s.sector.waves;
  while (s.wave < waves.length && s.t >= (waves[s.wave] as Wave)[0] * T.hz) spawnWave(s, s.wave++);
  if (s.bossState === 0 && s.t >= s.bossAt) {
    s.bossState = 1;
    s.bossT = T.warning;
    emit(s, E.warning);
  } else if (s.bossState === 1 && --s.bossT <= 0) {
    const b = s.sector.boss;
    for (let i = 0; i < b.parts.length; i++) {
      const at = b.parts[i] as (typeof b.parts)[number];
      const type = TYPES[at.type] as ShipType;
      const sh = spawn(s, type, PATHS.down as Path, W / 2 + at.dx, b.timerS ? b.y + at.dy : -type.r - 8, -1);
      if (!sh) continue;
      sh.part = i + 1;
      if (b.timerS) {
        sh.warp = T.tell;
        part(s, sh.x, sh.y, 3, sh.warp);
      }
      s.boss[i] = sh;
    }
    s.bossMax = (s.boss[0] as Ship).hp;
    s.bossState = 2;
    s.bossT = 0;
    s.phase = -1;
    s.bossDamp = (b.phases[0] as (typeof b.phases)[number]).damper === true;
    emit(s, E.bossIn);
  } else if (s.bossState === 2) bossStep(s);

  // the enemy
  for (let i = 0; i < s.ships.length; i++) {
    const sh = s.ships[i] as Ship;
    if (!sh.on) continue;
    if (sh.flash > 0) sh.flash--;
    if (sh.warp > 0) {
      sh.warp--;
      continue;
    }
    sh.age++;
    if (!sh.part) {
      if (sh.beam === 0) move(s, sh);
      if (sh.y > s.h + 40 || sh.y < -200 || sh.x < -60 || sh.x > W + 60) {
        release(s, sh, true);
        continue;
      }
    }
    if (sh.run > 0 && --sh.run === 0) {
      part(s, sh.x, sh.y, 3, T.tellMaxolhx);
      emit(s, E.ranOff);
      release(s, sh, true);
      continue;
    }
    const dark = hidden(sh);
    if (sh.beam > 0) {
      sh.beam--;
      if (beamLive(sh) && s.py > sh.y) {
        const reach = T.beamHalf + T.core;
        if (Math.abs(s.px - sh.beamX - sh.beamD) <= reach || Math.abs(s.px - sh.beamX + sh.beamD) <= reach) hurt(s);
      }
    }
    const f = sh.type.fire;
    if (f && !sh.part && !dark && sh.run === 0 && sh.beam === 0 && sh.y > 0 && sh.y < s.h * 0.72 && --sh.fire <= 0) {
      sh.fire = f.every;
      fire(s, sh, f);
    }
    const reach = sh.type.r + T.core - 2;
    if (!dark && !s.dead && Math.abs(sh.x - s.px) <= reach && Math.abs(sh.y - s.py) <= reach) {
      hurt(s);
      if (sh.type.missile) kill(s, sh);
    }
  }

  // our fire
  for (let i = 0; i < s.pshots.length; i++) {
    const p = s.pshots[i] as Pshot;
    if (!p.on) continue;
    p.x += p.vx;
    p.y += p.vy;
    if (p.y < -8 || p.x < -4 || p.x > W + 4) {
      p.on = false;
      continue;
    }
    for (let j = 0; j < s.ships.length; j++) {
      const sh = s.ships[j] as Ship;
      if (!sh.on || sh.warp > 0 || sh.uid === p.last || hidden(sh)) continue;
      const r = sh.type.r + 1;
      if (Math.abs(sh.x - p.x) > r || Math.abs(sh.y - p.y) > r + 3) continue;
      p.last = sh.uid;
      if (--p.hulls <= 0) p.on = false;
      if (p.kind === 3 && L.splash) {
        for (let k = 0; k < s.ships.length; k++) {
          const o = s.ships[k] as Ship;
          if (o.on && o !== sh && o.warp === 0 && (o.x - p.x) ** 2 + (o.y - p.y) ** 2 < L.splash * L.splash) damage(s, o, p.dmg / 2);
        }
        part(s, p.x, p.y, 0, BURST);
      }
      damage(s, sh, p.dmg);
      break;
    }
  }

  // their fire
  for (let i = 0; i < s.eshots.length; i++) {
    const e = s.eshots[i] as Eshot;
    if (!e.on) continue;
    if (e.home > 0) {
      e.home--;
      const side = e.vx * (s.py - e.y) - e.vy * (s.px - e.x) > 0 ? 1 : -1;
      const vx = e.vx * COS - e.vy * SIN * side;
      e.vy = e.vy * COS + e.vx * SIN * side;
      e.vx = vx;
    }
    e.x += e.vx;
    e.y += e.vy;
    if (e.y > s.h + 6 || e.y < -6 || e.x < -6 || e.x > W + 6) e.on = false;
    else if (s.invuln === 0 && !s.dead && s.endIn === 0 && Math.abs(e.x - s.px) <= T.core + 1 && Math.abs(e.y - s.py) <= T.core + 1) {
      e.on = false;
      hurt(s);
    }
  }

  // pickups and salvage
  for (let i = 0; i < s.picks.length; i++) {
    const p = s.picks[i] as Pick;
    if (!p.on) continue;
    p.y += T.drift;
    const ox = s.px - p.x;
    const oy = s.py - p.y;
    const d = Math.hypot(ox, oy);
    if (!s.dead && d < L.pull && d > 0.01) {
      p.x += (ox / d) * T.pullSpeed;
      p.y += (oy / d) * T.pullSpeed;
    }
    if (!s.dead && d < T.grab) {
      p.on = false;
      if (p.kind === 0) {
        if (s.gun < L.gunCap) s.gun++;
        else s.salvage += T.capSalvage;
      } else if (p.kind === 1) {
        if (s.shields < L.shields) s.shields++;
      } else if (p.kind === 2) {
        if (s.charges < T.maxCharges) s.charges++;
      } else s.salvage += p.value;
      emit(s, E.pickup, p.kind);
    } else if (p.y > s.h + 10) p.on = false;
  }

  for (let i = 0; i < s.parts.length; i++) {
    const p = s.parts[i] as Part;
    if (p.on && ++p.age >= p.life) p.on = false;
  }

  if (s.chain > 0 && --s.chainT <= 0) {
    if (s.chain >= (T.oddsAt[0] as number)) emit(s, E.chainDrop);
    s.chain = 0;
  }
  const locked = s.dampers > 0 || s.bossDamp;
  if (locked !== s.locked) {
    s.locked = locked;
    emit(s, locked ? E.damperOn : E.damperOff);
  }
  if (s.endIn > 0 && --s.endIn === 0) s.outcome = s.won ? 1 : 2;
}
