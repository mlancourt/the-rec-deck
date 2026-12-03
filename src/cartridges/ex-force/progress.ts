// The hangar's rules (X8, X9, X10, X13, X14): what is saved, what a refit does, what opens when, and what a
// finished sortie hands back. Pure: no DOM.

import type { GameResult } from '../../shell/contract';
import type { SectorId } from './data';
import type { Loadout, Sortie } from './sim';
import { T } from './tuning';

export const FORMAT = 1;

/** The whole save (X13): progress only, never a sortie in flight. */
export interface Progress {
  v: number;
  salvage: number;
  refits: string[];
  cleared: SectorId[];
  best: Partial<Record<SectorId, number>>;
}

export interface Refit {
  id: string;
  ship: 0 | 1;
  name: string;
  note: string;
}

export const SHIPS = ['FLYING DUTCHMAN', 'VALKYRIE'];

export const REFITS: Refit[] = [
  { id: 'rail', ship: 0, name: 'RAILGUNS', note: 'Four of them. Rounds pierce. Gun level goes to 4.' },
  { id: 'pdc', ship: 0, name: 'POINT-DEFENSE CANNONS', note: 'Two on the bow. They shoot down missiles that come close.' },
  { id: 'killer', ship: 0, name: 'SHIP-KILLERS', note: 'Missiles hit twice as hard, and splash.' },
  { id: 'shield', ship: 0, name: 'SHIELD GENERATOR', note: 'One more shield.' },
  { id: 'vpm', ship: 0, name: 'VACUUM POWER MODULES', note: 'Faster fire.' },
  { id: 'panther', ship: 0, name: 'PANTHERS', note: 'Two dropships haul salvage in from twice as far.' },
  { id: 'maser', ship: 1, name: 'MASER BATTERIES', note: 'A wider main battery.' },
  { id: 'railb', ship: 1, name: 'RAILGUN BATTERIES', note: 'Rounds pierce three hulls.' },
  { id: 'grid', ship: 1, name: 'POINT-DEFENSE GRID', note: 'Also stops darts.' },
  { id: 'tubes', ship: 1, name: 'MISSILE TUBES', note: 'Six of them. A bigger salvo.' },
  { id: 'reactor', ship: 1, name: 'REACTORS PAST THE RED LINE', note: 'Faster fire.' },
  { id: 'elder', ship: 1, name: 'ELDER WEAPON', note: 'The trick bites a boss. A chain of 50 earns a charge back.' },
];

export const fresh = (): Progress => ({ v: FORMAT, salvage: 0, refits: [], cleared: [], best: {} });

/** Read a save. Anything that is not this format is ignored, not crashed on. */
export function load(raw: unknown): Progress {
  const r = raw as Partial<Progress> | null;
  if (!r || typeof r !== 'object' || r.v !== FORMAT) return fresh();
  return {
    v: FORMAT,
    salvage: typeof r.salvage === 'number' ? r.salvage : 0,
    refits: Array.isArray(r.refits) ? r.refits.filter((id) => REFITS.some((f) => f.id === id)) : [],
    cleared: Array.isArray(r.cleared) ? [...r.cleared] : [],
    best: r.best && typeof r.best === 'object' ? { ...r.best } : {},
  };
}

/** You always fly the newest ship you have. Valkyrie comes only from winning the Bagel Slicer. */
export const shipOf = (p: Progress): 0 | 1 => (p.cleared.includes('slicer') ? 1 : 0);

export const bought = (p: Progress, ship: 0 | 1): number => REFITS.filter((f) => f.ship === ship && p.refits.includes(f.id)).length;

/** What the next refit for the ship in hand costs; null when all six are in. */
export function price(p: Progress): number | null {
  const ship = shipOf(p);
  return (T.prices[ship] as number[])[bought(p, ship)] ?? null;
}

export function canBuy(p: Progress, id: string): boolean {
  const f = REFITS.find((x) => x.id === id);
  const cost = price(p);
  return !!f && f.ship === shipOf(p) && !p.refits.includes(id) && cost !== null && p.salvage >= cost;
}

export function buy(p: Progress, id: string): Progress {
  if (!canBuy(p, id)) return p;
  return { ...p, salvage: p.salvage - (price(p) ?? 0), refits: [...p.refits, id] };
}

/** The ladder (X10): a sector opens when the one before it is cleared and the ship for it is in hand. */
export function isOpen(p: Progress, id: SectorId): boolean {
  const done = (s: SectorId) => p.cleared.includes(s);
  switch (id) {
    case 'kristang':
      return true;
    case 'thuranin':
      return done('kristang');
    case 'slicer':
      return done('thuranin') && bought(p, 0) === 6 && !done('slicer');
    case 'bosphuraq':
      return done('thuranin') && shipOf(p) === 1;
    case 'maxolhx':
      return done('bosphuraq') && shipOf(p) === 1;
  }
}

/** The ship and everything its refits gave. Valkyrie starts with all the Dutchman's gains. */
export function loadout(p: Progress): Loadout {
  const ship = shipOf(p);
  const own = (id: string) => p.refits.includes(id);
  const had = (id: string) => ship === 1 || own(id);
  const n = bought(p, 0);
  const faster = (had('vpm') ? 1 : 0) + (own('reactor') ? 1 : 0);
  return {
    ship,
    stage: ship === 1 || n >= 6 ? 2 : n >= 3 ? 1 : 0,
    shields: (T.baseShields[ship] as number) + (ship === 0 && own('shield') ? 1 : 0),
    gunCap: had('rail') ? T.gunMax : T.baseGunCap,
    railHulls: own('railb') ? 3 : had('rail') ? 2 : 0,
    pd: own('grid') ? 2 : had('pdc') ? 1 : 0,
    missiles: own('tubes') ? T.tubeMissiles : T.baseMissiles,
    missileDmg: T.missileDmg * (had('killer') ? T.killerMul : 1),
    splash: had('killer') ? T.splash : 0,
    fireEvery: Math.round(T.fireEvery * T.fireFaster ** faster),
    pull: T.pull * (had('panther') ? 2 : 1),
    wide: own('maser'),
    elder: own('elder'),
  };
}

export interface Debrief {
  progress: Progress;
  result: Pick<GameResult, 'outcome' | 'score' | 'duration_s' | 'meta'>;
}

/**
 * A finished sortie, once (X13, X14): the salvage banked win or lose, the sector cleared on a win, and the result
 * to report. A sortie still in flight, or one already handed over, gives null: leaving mid-sortie is not a result.
 */
export function debrief(s: Sortie, p: Progress): Debrief | null {
  if (!s.outcome || s.filed) return null;
  s.filed = true;
  const id = s.sector.id;
  const won = s.outcome === 1;
  return {
    progress: {
      ...p,
      salvage: p.salvage + s.salvage,
      cleared: won && !p.cleared.includes(id) ? [...p.cleared, id] : p.cleared,
      best: { ...p.best, [id]: Math.max(p.best[id] ?? 0, s.score) },
    },
    result: {
      outcome: won ? 'win' : 'loss',
      score: s.score,
      duration_s: Math.round(s.t / T.hz),
      meta: { sector: id, ship: SHIPS[s.load.ship], chain_best: s.chainBest, hits: s.hits, tricks: s.tricks, seed: s.seed },
    },
  };
}
