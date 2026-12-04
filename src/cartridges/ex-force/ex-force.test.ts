import { describe, expect, it } from 'vitest';
import { FORMATIONS, PATHS, SECTORS, TYPES, sectorOf } from './data';
import type { Sector, ShipType, Wave } from './data';
import { FORMAT, REFITS, bought, buy, canBuy, debrief, fresh, isOpen, load, loadout, price, shipOf } from './progress';
import type { Progress } from './progress';
import { E, newSortie, odds, step } from './sim';
import type { Loadout, Sortie } from './sim';
import { T } from './tuning';

const H = 400;
const base = loadout(fresh());
const all = (ship: 0 | 1): string[] => REFITS.filter((f) => f.ship <= ship).map((f) => f.id);
const valkyrie: Progress = { ...fresh(), refits: all(1), cleared: ['kristang', 'thuranin', 'slicer'] };

/** A sector with only these wave rows, and a boss that never comes. */
const quiet = (waves: Wave[] = []): Sector => ({ ...sectorOf('kristang'), waves: [...waves, [900, 'solo', 'k1', 'down', 120]] });
const sortie = (waves: Wave[] = [], l: Loadout = base, seed = 7): Sortie => newSortie(quiet(waves), l, seed, H);
const run = (s: Sortie, n: number, trick = false) => {
  for (let i = 0; i < n; i++) step(s, 0, 0, trick && i === 0);
};
/** Put a ship on the field by hand. */
const foe = (s: Sortie, i: number, type: string, x: number, y: number) =>
  Object.assign(s.ships[i] as object, { on: true, uid: 1000 + i, type: TYPES[type], path: PATHS.hang, x, y, x0: x, hp: (TYPES[type] as ShipType).hp, group: -1, fire: 9999, aux: -9999 });
/** Put one of our rounds on a spot, hard enough to kill anything small. */
const zap = (s: Sortie, i: number, x: number, y: number, dmg = 500) =>
  Object.assign(s.pshots[100 + i] as object, { on: true, x, y, vx: 0, vy: 0, dmg, kind: 0, hulls: 1, last: 0 });
const events = (s: Sortie): number[] => Array.from(s.ev.subarray(0, s.evN)).filter((_, i) => i % 2 === 0);
const drops = (s: Sortie) => s.picks.filter((p) => p.on && p.kind < 3).length;

describe('the simulation', () => {
  it('gives the same sortie for the same seed and the same input tape', () => {
    const fly = () => {
      const s = newSortie(sectorOf('kristang'), base, 1234, H);
      for (let i = 0; i < 4000; i++) step(s, Math.sin(i / 37) * 2.2, Math.cos(i / 53) * 0.8, i === 1500 || i === 3000);
      return JSON.stringify({ ...s, sector: 0 });
    };
    const a = fly();
    expect(fly()).toBe(a);
    const other = newSortie(sectorOf('kristang'), base, 99, H);
    expect(other.rng).not.toBe(newSortie(sectorOf('kristang'), base, 1234, H).rng);
  });

  it('a hit costs one shield and one gun level, breaks the chain and starts the invulnerable window', () => {
    const s = sortie();
    s.gun = 2;
    s.chain = 12;
    s.chainT = 100;
    Object.assign(s.eshots[0] as object, { on: true, x: s.px, y: s.py, vx: 0, vy: 0 });
    step(s, 0, 0, false);
    expect(s.shields).toBe(base.shields - 1);
    expect(s.gun).toBe(1);
    expect(s.chain).toBe(0);
    expect(s.invuln).toBe(T.invuln);
    expect(s.hits).toBe(1);
    // a second shot inside the window passes through
    Object.assign(s.eshots[0] as object, { on: true, x: s.px, y: s.py, vx: 0, vy: 0 });
    step(s, 0, 0, false);
    expect(s.shields).toBe(base.shields - 1);
  });

  it('a hit with no shield left ends the sortie as a loss', () => {
    const s = sortie();
    s.shields = 0;
    Object.assign(s.eshots[0] as object, { on: true, x: s.px, y: s.py, vx: 0, vy: 0 });
    step(s, 0, 0, false);
    expect(s.dead).toBe(true);
    expect(events(s)).toContain(E.shipLost);
    run(s, T.endDelay);
    expect(s.outcome).toBe(2);
  });

  it('the chain sets the odds at 10, 25, 50 and 100', () => {
    expect([0, 9, 10, 24, 25, 49, 50, 99, 100, 400].map(odds)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });

  it('a kill adds one to the chain, and score uses the odds at that moment', () => {
    const s = sortie();
    s.chain = 9;
    s.chainT = 100;
    foe(s, 0, 'k1', 120, 60);
    zap(s, 0, 120, 60);
    step(s, 0, 0, false);
    expect(s.chain).toBe(10);
    expect(s.score).toBe((TYPES.k1 as ShipType).score * 2);
    expect(s.oddsBest).toBe(2);
    expect(events(s)).toContain(E.oddsUp);
  });

  it('the chain runs out two seconds after the last kill', () => {
    const s = sortie();
    foe(s, 0, 'k1', 120, 60);
    zap(s, 0, 120, 60);
    step(s, 0, 0, false);
    expect(s.chain).toBe(1);
    run(s, T.chainWindow - 2);
    expect(s.chain).toBe(1);
    step(s, 0, 0, false);
    expect(s.chain).toBe(0);
  });

  it('a kill at knife-fighting range adds two', () => {
    const s = sortie();
    foe(s, 0, 'k1', s.px, s.py - 30);
    zap(s, 0, s.px, s.py - 30);
    step(s, 0, 0, false);
    expect(s.chain).toBe(2);
  });

  it('a marked formation drops exactly one pickup, and only when every ship in it is dead', () => {
    const s = sortie([[0, 'line3', 'k1', 'down', 120, 'm']]);
    step(s, 0, 0, false);
    const ships = s.ships.filter((sh) => sh.on);
    expect(ships).toHaveLength(3);
    ships.slice(0, 2).forEach((sh, i) => zap(s, i, sh.x, sh.y));
    step(s, 0, 0, false);
    expect(drops(s)).toBe(0);
    zap(s, 2, (ships[2] as (typeof ships)[number]).x, (ships[2] as (typeof ships)[number]).y);
    step(s, 0, 0, false);
    expect(drops(s)).toBe(1);
  });

  it('a marked formation that lets one get away drops nothing; an unmarked one never does', () => {
    const s = sortie([[0, 'line3', 'k1', 'down', 120, 'm'], [0, 'pair', 'k1', 'down', 60]]);
    step(s, 0, 0, false);
    const ships = s.ships.filter((sh) => sh.on);
    (ships[0] as (typeof ships)[number]).y = H + 100;
    step(s, 0, 0, false);
    ships.slice(1).forEach((sh, i) => zap(s, i, sh.x, sh.y));
    step(s, 0, 0, false);
    expect(s.ships.filter((sh) => sh.on)).toHaveLength(0);
    expect(drops(s)).toBe(0);
  });

  it('pickups: a capacitor lifts the gun to the cap and then pays salvage; a Fluffernutter and a beer can stop at their caps', () => {
    const s = sortie();
    const give = (kind: number) => {
      Object.assign(s.picks[0] as object, { on: true, x: s.px, y: s.py, kind, value: 0 });
      step(s, 0, 0, false);
    };
    give(0);
    expect(s.gun).toBe(2);
    give(0);
    expect(s.gun).toBe(base.gunCap);
    expect(s.salvage).toBe(T.capSalvage);
    s.shields = 1;
    give(1);
    expect(s.shields).toBe(2);
    s.shields = base.shields;
    give(1);
    expect(s.shields).toBe(base.shields);
    give(2);
    give(2);
    expect(s.charges).toBe(T.maxCharges);
  });

  it('the trick hits every ship, wipes every shot in flight, and spends a charge', () => {
    const s = sortie();
    foe(s, 0, 'k1', 40, 60);
    foe(s, 1, 'k1', 200, 90);
    foe(s, 2, 'k3', 120, 60);
    Object.assign(s.eshots[0] as object, { on: true, x: 20, y: 20, vx: 0, vy: 0 });
    step(s, 0, 0, true);
    expect(s.tricks).toBe(1);
    expect(s.charges).toBe(T.startCharges - 1);
    expect(s.kills).toBe(2);
    expect((s.ships[2] as (typeof s.ships)[number]).hp).toBe((TYPES.k3 as ShipType).hp - T.trickDmg);
    expect(s.eshots.some((e) => e.on)).toBe(false);
    s.charges = 0;
    step(s, 0, 0, true);
    expect(s.tricks).toBe(1);
  });

  it('a live damper blocks the trick and its death restores it', () => {
    const s = sortie([[0, 'solo', 't2', 'perch', 120, 'd']]);
    step(s, 0, 0, false);
    expect(s.locked).toBe(true);
    expect(events(s)).toContain(E.damperOn);
    s.evN = 0;
    step(s, 0, 0, true);
    expect(s.tricks).toBe(0);
    expect(s.charges).toBe(T.startCharges);
    expect(events(s)).toContain(E.locked);
    const d = s.ships.find((sh) => sh.on && sh.damper) as (typeof s.ships)[number];
    zap(s, 0, d.x, d.y);
    step(s, 0, 0, false);
    expect(s.locked).toBe(false);
    expect(events(s)).toContain(E.damperOff);
    step(s, 0, 0, true);
    expect(s.tricks).toBe(1);
  });

  it('a recorder drone ejects sideways out of our fire, cannot be hit while it does, and pays only when shot', () => {
    const eject = () => {
      const s = sortie();
      foe(s, 0, 't1', 120, 80);
      zap(s, 0, 120, 80);
      step(s, 0, 0, false);
      return s;
    };
    const s = eject();
    const drone = s.ships.find((sh) => sh.on && sh.type.drone) as (typeof s.ships)[number];
    expect(drone).toBeTruthy();
    for (let i = 0; i < T.droneSafe; i++) {
      zap(s, 1, drone.x, drone.y);
      step(s, 0, 0, false);
    }
    (s.pshots[101] as (typeof s.pshots)[number]).on = false;
    expect(drone.on).toBe(true);
    expect(drone.y).toBe(80);
    expect(Math.abs(drone.x - 120)).toBeGreaterThanOrEqual(30); // clear of the column the kill came up
    run(s, 160);
    expect(s.ships.some((sh) => sh.on)).toBe(false);
    expect(s.salvage).toBe(0);

    const s2 = eject();
    const d2 = s2.ships.find((sh) => sh.on && sh.type.drone) as (typeof s.ships)[number];
    run(s2, T.droneSafe);
    zap(s2, 1, d2.x, d2.y + (PATHS.eject as { vy: number }).vy);
    step(s2, 0, 0, false);
    expect(s2.salvage).toBe(T.droneBonus);
    expect(events(s2)).toContain(E.drone);

    // near a side it ejects back into the field
    const s3 = sortie();
    s3.px = 20;
    foe(s3, 0, 't1', 226, 80);
    zap(s3, 0, 226, 80);
    step(s3, 0, 0, false);
    const d3 = s3.ships.find((sh) => sh.on && sh.type.drone) as (typeof s.ships)[number];
    run(s3, T.droneSafe);
    expect(d3.x).toBeLessThan(226);
  });

  it('a Maxolhx heavy at a quarter health jumps out in three seconds and pays nothing; killed first, it pays', () => {
    const m3 = TYPES.m3 as ShipType;
    const s = sortie([], loadout(valkyrie));
    const sh = foe(s, 0, 'm3', 40, 60) as (typeof s.ships)[number];
    zap(s, 0, 40, 60, m3.hp * (1 - T.runAt));
    step(s, 0, 0, false);
    expect(sh.run).toBe(T.runSteps);
    run(s, T.runSteps - 1);
    expect(sh.on).toBe(true);
    step(s, 0, 0, false);
    expect(sh.on).toBe(false);
    expect(s.score).toBe(0);
    expect(s.kills).toBe(0);
    expect(T.runSteps).toBe(3 * T.hz);

    const s2 = sortie([], loadout(valkyrie));
    foe(s2, 0, 'm3', 40, 60);
    zap(s2, 0, 40, 60, m3.hp * (1 - T.runAt));
    step(s2, 0, 0, false);
    zap(s2, 1, 40, 60);
    step(s2, 0, 0, false);
    expect(s2.score).toBe(m3.score);
  });

  it('a stealthed ship cannot be hit; a ship still in its jump flash cannot either', () => {
    const s = sortie();
    const sh = foe(s, 0, 'm1', 120, 60) as (typeof s.ships)[number];
    sh.age = T.stealthOn + 5;
    zap(s, 0, 120, 60);
    step(s, 0, 0, false);
    expect(sh.on).toBe(true);
    const j = sortie([[0, 'solo', 't2', 'hang', 120, 'j', 60]]);
    step(j, 0, 0, false);
    const t2 = j.ships.find((x) => x.on) as (typeof s.ships)[number];
    expect(t2.warp).toBeGreaterThan(0);
    expect(t2.y).toBe(60);
    zap(j, 0, 120, 60);
    step(j, 0, 0, false);
    expect(t2.on).toBe(true);
  });
});

describe('the refits in flight', () => {
  const two = (l: Loadout) => {
    const s = sortie([], l);
    foe(s, 0, 'k3', 120, 100);
    foe(s, 1, 'k3', 120, 60);
    return s;
  };
  const hp = (s: Sortie, i: number) => (s.ships[i] as (typeof s.ships)[number]).hp;
  const k3 = (TYPES.k3 as ShipType).hp;

  it('a rail round goes through as many hulls as the ship has batteries for', () => {
    for (const [hulls, second] of [[1, k3], [2, k3 - 3]] as const) {
      const s = two(base);
      Object.assign(s.pshots[100] as object, { on: true, x: 120, y: 120, vx: 0, vy: -8, dmg: 3, kind: 2, hulls, last: 0 });
      run(s, 12);
      expect(hp(s, 0)).toBe(k3 - 3);
      expect(hp(s, 1)).toBe(second);
    }
  });

  it('ship-killers hit twice as hard and splash; plain missiles do neither', () => {
    const killer = loadout({ ...fresh(), refits: ['killer'] });
    for (const l of [base, killer]) {
      const s = sortie([], l);
      foe(s, 0, 'k3', 120, 100);
      foe(s, 1, 'k3', 128, 90);
      Object.assign(s.pshots[100] as object, { on: true, x: 110, y: 100, vx: 0, vy: 0, dmg: l.missileDmg, kind: 3, hulls: 1, last: 0 });
      step(s, 0, 0, false);
      expect(hp(s, 0)).toBe(k3 - l.missileDmg);
      expect(hp(s, 1)).toBe(l.splash ? k3 - l.missileDmg / 2 : k3);
    }
    expect(killer.missileDmg).toBe(base.missileDmg * 2);
  });

  it('point defense shoots down a missile that comes close; the grid also stops a dart', () => {
    const pdc = loadout({ ...fresh(), refits: ['pdc'] });
    for (const l of [base, pdc]) {
      const s = sortie([], l);
      foe(s, 0, 'kmis', s.px + 30, s.py - 30);
      step(s, 0, 0, false);
      expect((s.ships[0] as (typeof s.ships)[number]).on).toBe(l.pd === 0);
    }
    const grid = loadout({ ...valkyrie, refits: [...all(0), 'grid'] });
    for (const l of [pdc, grid]) {
      const s = sortie([], l);
      Object.assign(s.eshots[0] as object, { on: true, x: s.px + 30, y: s.py - 30, vx: 0, vy: 0, dart: true, home: 0 });
      step(s, 0, 0, false);
      expect((s.eshots[0] as (typeof s.eshots)[number]).on).toBe(l.pd < 2);
    }
  });

  it('the Elder weapon takes a set bite out of a boss, and a chain of 50 earns one charge back, once', () => {
    const elder = loadout(valkyrie);
    const plain = loadout({ ...valkyrie, refits: all(0) });
    for (const l of [plain, elder]) {
      const s = sortie([], l);
      const b = foe(s, 0, 'bboss', 120, 60) as (typeof s.ships)[number];
      b.part = 1;
      s.boss[0] = b;
      s.bossMax = b.hp;
      step(s, 0, 0, true);
      expect(b.type.hp - b.hp).toBe(l.elder ? T.elderBite * b.type.hp : T.trickDmg);
    }
    const s = sortie([], elder);
    s.charges = 1;
    s.chain = T.elderChain - 1;
    s.chainT = 100;
    foe(s, 0, 'k1', 120, 60);
    zap(s, 0, 120, 60);
    step(s, 0, 0, false);
    expect(s.charges).toBe(2);
    s.chain = T.elderChain - 1;
    foe(s, 0, 'k1', 120, 60);
    zap(s, 0, 120, 60);
    step(s, 0, 0, false);
    expect(s.charges).toBe(2);
  });

  it('vacuum power modules and the reactors each quicken the fire; Panthers double the reach; maser batteries widen the volley', () => {
    const vpm = loadout({ ...fresh(), refits: ['vpm'] });
    expect(vpm.fireEvery).toBeLessThan(base.fireEvery);
    expect(loadout(valkyrie).fireEvery).toBeLessThan(vpm.fireEvery);
    expect(loadout({ ...fresh(), refits: ['panther'] }).pull).toBe(base.pull * 2);
    const count = (l: Loadout) => {
      const s = sortie([], l);
      step(s, 0, 0, false);
      return s.pshots.filter((p) => p.on).length;
    };
    expect(count(loadout(valkyrie))).toBe(count(loadout({ ...valkyrie, refits: all(0) })) + 2);
  });
});

describe('the tables', () => {
  it('every wave row names a formation, a ship type and a path that exist, with only known flags', () => {
    for (const sec of SECTORS)
      for (const w of sec.waves) {
        expect(FORMATIONS[w[1]], `${sec.id} ${w[0]}s formation ${w[1]}`).toBeTruthy();
        expect(TYPES[w[2]], `${sec.id} ${w[0]}s type ${w[2]}`).toBeTruthy();
        expect(PATHS[w[3]], `${sec.id} ${w[0]}s path ${w[3]}`).toBeTruthy();
        expect(w[5] ?? '').toMatch(/^[mdj]*$/);
        if ((w[5] ?? '').includes('j')) expect(w[6]).toBeTypeOf('number');
      }
  });

  it('wave rows are in time order, and each sector\'s waves end between 140 and 170 seconds', () => {
    for (const sec of SECTORS) {
      const times = sec.waves.map((w) => w[0]);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      if (sec.id === 'slicer') {
        expect(sec.waves).toHaveLength(0);
        expect(sec.boss.timerS).toBe(T.slicerS);
      } else {
        expect(times[times.length - 1]).toBeGreaterThanOrEqual(140);
        expect(times[times.length - 1]).toBeLessThanOrEqual(170);
      }
    }
  });

  it('every boss table names parts, shed types and paths that exist, has two or three phases, and no more attacks than timers', () => {
    for (const sec of SECTORS) {
      const b = sec.boss;
      for (const p of b.parts) expect(TYPES[p.type]).toBeTruthy();
      expect(b.phases.length).toBeGreaterThanOrEqual(2);
      expect(b.phases.length).toBeLessThanOrEqual(3);
      expect((b.phases[0] as (typeof b.phases)[number]).from).toBe(0);
      for (const ph of b.phases) {
        expect(ph.attacks.length).toBeLessThanOrEqual(8);
        for (const a of ph.attacks) {
          expect(a.part ?? 0).toBeLessThan(b.parts.length);
          if (a.kind === 'shed') {
            expect(TYPES[a.shed ?? '']).toBeTruthy();
            expect(PATHS[a.path ?? '']).toBeTruthy();
          }
        }
      }
    }
  });

  it('every sector has six or more marked formations, and steady fire at gun level 1 clears each one for its pickup', () => {
    for (const sec0 of SECTORS.filter((x) => x.waves.length)) {
      const marked = sec0.waves.filter((w) => (w[5] ?? '').includes('m'));
      expect(marked.length, sec0.id).toBeGreaterThanOrEqual(6);
      const l = loadout(sec0.ship ? { ...fresh(), cleared: ['slicer'] } : fresh());
      for (const w of marked) {
        const row: Wave = [1, w[1], w[2], w[3], w[4], w[5], w[6]];
        const s = newSortie({ ...sec0, waves: [row, [900, 'solo', 'k1', 'down', 120]] }, l, 1, 480);
        let paid = false;
        for (let i = 0; i < 1500 && !paid; i++) {
          s.gun = 1;
          s.invuln = 2;
          const low = s.ships.filter((sh) => sh.on && sh.warp === 0 && sh.y > 0 && !sh.type.drone).sort((p, q) => q.y - p.y)[0];
          step(s, low ? Math.max(-3, Math.min(3, low.x - s.px)) : 0, 0, false);
          paid = drops(s) > 0;
        }
        expect(paid, `${sec0.id} ${w[0]}s ${w[1]} ${w[3]}`).toBe(true);
      }
    }
  });

  it('from sector 2 up some waves carry a damper and each boss raises a damping field in one phase', () => {
    for (const sec of SECTORS.filter((x) => x.id !== 'kristang' && x.id !== 'slicer')) {
      expect(sec.waves.some((w) => (w[5] ?? '').includes('d'))).toBe(true);
      expect(sec.boss.phases.filter((p) => p.damper)).toHaveLength(1);
    }
    expect(sectorOf('kristang').waves.some((w) => (w[5] ?? '').includes('d'))).toBe(false);
  });

  it('each species has three ship types: a small one, a gunship and a heavy', () => {
    for (const k of ['k', 't', 'b', 'm']) expect([1, 2, 3].map((n) => (TYPES[k + n] as ShipType).r)).toEqual([6, 10, 14]);
  });
});

describe('a full scripted sortie of each sector, with a still ship', () => {
  it.each(SECTORS.map((s) => [s.id, s] as const))('%s never turns a spawn away from a full pool', (_id, sec) => {
    const s = newSortie(sec, loadout(sec.ship ? valkyrie : fresh()), 5, H);
    const limit = (170 + 150) * T.hz;
    let boss = false;
    while (!s.outcome && s.t < limit) {
      s.invuln = 10; // a still ship would not last; this one cannot be hurt
      s.evN = 0;
      step(s, 0, 0, false);
      boss ||= s.bossState === 2;
    }
    expect(s.refused).toBe(0);
    expect(boss).toBe(true);
    expect(s.wave).toBe(sec.waves.length);
  });
});

describe('the Bagel Slicer', () => {
  const slicer = sectorOf('slicer');
  const ready: Progress = { ...fresh(), refits: all(0), cleared: ['kristang', 'thuranin'] };

  it('ends in a win at its timer, however hard the three are hit, and the trick stays locked', () => {
    const s = newSortie(slicer, loadout(ready), 3, H);
    let ticks = 0;
    while (!s.outcome && s.t < 200 * T.hz) {
      s.invuln = 10;
      s.evN = 0;
      step(s, 0, 0, s.bossState === 2 && s.t % 60 === 0);
      if (s.bossState === 2) for (const b of s.boss) zap(s, 0, b.x, b.y);
      ticks += events(s).filter((e) => e === E.tick).length;
    }
    expect(s.outcome).toBe(1);
    expect(s.tricks).toBe(0);
    expect(ticks).toBe(5);
    expect(s.t).toBe(s.bossAt + T.warning + T.slicerS * T.hz + T.endDelay - 1);
    expect(s.score).toBe(slicer.bonus + T.noHitBonus);
  });

  it('is lost only by losing the ship', () => {
    const s = newSortie(slicer, loadout(ready), 3, H);
    while (!s.outcome && s.t < 200 * T.hz) step(s, 0, 0, false);
    expect(s.outcome).toBe(2);
    expect(s.hits).toBe(loadout(ready).shields + 1);
  });
});

describe('the hangar', () => {
  it('each refit changes what it says it changes', () => {
    const one = (id: string) => loadout({ ...fresh(), refits: [id] });
    expect(base).toMatchObject({ ship: 0, stage: 0, shields: 3, gunCap: 2, railHulls: 0, pd: 0, missiles: 2, splash: 0, wide: false, elder: false });
    expect(one('rail')).toMatchObject({ gunCap: 4, railHulls: 2 });
    expect(one('pdc').pd).toBe(1);
    expect(one('killer')).toMatchObject({ missileDmg: T.missileDmg * 2, splash: T.splash });
    expect(one('shield').shields).toBe(4);
    expect(one('vpm').fireEvery).toBeLessThan(base.fireEvery);
    expect(one('panther').pull).toBe(T.pull * 2);
    const v = (id?: string) => loadout({ ...valkyrie, refits: id ? [...all(0), id] : all(0) });
    expect(v('maser').wide).toBe(true);
    expect(v('railb').railHulls).toBe(3);
    expect(v('grid').pd).toBe(2);
    expect(v('tubes').missiles).toBe(6);
    expect(v('reactor').fireEvery).toBeLessThan(v().fireEvery);
    expect(v('elder').elder).toBe(true);
  });

  it('the Dutchman changes at three and at six refits', () => {
    const n = (k: number) => loadout({ ...fresh(), refits: all(0).slice(0, k) }).stage;
    expect([0, 2, 3, 5, 6].map(n)).toEqual([0, 0, 1, 1, 2]);
  });

  it('prices rise with each refit bought, and buying needs the salvage', () => {
    let p: Progress = { ...fresh(), salvage: 100 };
    expect(canBuy(p, 'rail')).toBe(false);
    expect(buy(p, 'rail')).toBe(p);
    p = { ...p, salvage: 100000 };
    const paid: number[] = [];
    for (const id of all(0)) {
      paid.push(price(p) ?? -1);
      const before = p.salvage;
      p = buy(p, id);
      expect(before - p.salvage).toBe(paid[paid.length - 1]);
    }
    expect(paid).toEqual(T.prices[0]);
    expect([...paid].sort((a, b) => a - b)).toEqual(paid);
    expect(new Set(paid).size).toBe(6);
    expect(price(p)).toBeNull();
    expect(buy(p, 'rail')).toBe(p); // never twice
    expect(canBuy(p, 'maser')).toBe(false); // not her ship yet
    expect(REFITS.filter((f) => f.ship === 0)).toHaveLength(6);
    expect(REFITS.filter((f) => f.ship === 1)).toHaveLength(6);
  });

  it('Valkyrie comes only from winning the Bagel Slicer, and starts with everything the Dutchman gained', () => {
    const p: Progress = { ...fresh(), refits: all(0), cleared: ['kristang', 'thuranin', 'bosphuraq', 'maxolhx'] };
    expect(shipOf(p)).toBe(0);
    const s = newSortie(sectorOf('slicer'), loadout(p), 1, H);
    s.outcome = 2;
    expect(shipOf((debrief(s, p) as NonNullable<ReturnType<typeof debrief>>).progress)).toBe(0);
    const w = newSortie(sectorOf('slicer'), loadout(p), 1, H);
    w.outcome = 1;
    const after = (debrief(w, p) as NonNullable<ReturnType<typeof debrief>>).progress;
    expect(shipOf(after)).toBe(1);
    const d = loadout(p);
    expect(loadout(after)).toMatchObject({ ship: 1, shields: 5, gunCap: d.gunCap, railHulls: d.railHulls, pd: d.pd, missileDmg: d.missileDmg, splash: d.splash, fireEvery: d.fireEvery, pull: d.pull });
    expect(price(after)).toBe((T.prices[1] as number[])[0]);
    expect(bought(after, 1)).toBe(0);
  });

  it('sectors open by cleared sector and by ship', () => {
    const p = (cleared: Progress['cleared'], refits: string[] = []): Progress => ({ ...fresh(), cleared, refits });
    const open = (x: Progress) => SECTORS.filter((s) => isOpen(x, s.id)).map((s) => s.id);
    expect(open(p([]))).toEqual(['kristang']);
    expect(open(p(['kristang']))).toEqual(['kristang', 'thuranin']);
    expect(open(p(['kristang', 'thuranin']))).toEqual(['kristang', 'thuranin']);
    expect(open(p(['kristang'], all(0)))).toEqual(['kristang', 'thuranin']); // six refits, no sector-2 boss
    expect(open(p(['kristang', 'thuranin'], all(0).slice(1)))).toEqual(['kristang', 'thuranin']); // the boss, five refits
    expect(open(p(['kristang', 'thuranin'], all(0)))).toEqual(['kristang', 'thuranin', 'slicer']);
    // the set piece cannot be flown again; cleared sectors can
    expect(open(p(['kristang', 'thuranin', 'slicer'], all(0)))).toEqual(['kristang', 'thuranin', 'bosphuraq']);
    expect(open(p(['kristang', 'thuranin', 'slicer', 'bosphuraq'], all(0)))).toEqual(['kristang', 'thuranin', 'bosphuraq', 'maxolhx']);
    expect(SECTORS.map((s) => s.ship)).toEqual([0, 0, 0, 1, 1]);
  });
});

describe('save and results', () => {
  it('writes and reads back the same progress', () => {
    const p: Progress = { v: FORMAT, salvage: 412, refits: ['rail', 'vpm'], cleared: ['kristang'], best: { kristang: 51200 } };
    expect(load(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('ignores an unknown format number, and anything that is not a save', () => {
    for (const raw of [null, undefined, 3, 'x', [], { v: 2, salvage: 9 }, { salvage: 9 }]) expect(load(raw)).toEqual(fresh());
    expect(load({ v: FORMAT, salvage: 'lots', refits: ['rail', 'warp-core'], cleared: 7 })).toEqual({ ...fresh(), refits: ['rail'] });
  });

  it('a finished sortie gives one result, with the score; the salvage is banked win or lose', () => {
    const s = sortie();
    s.score = 4200;
    s.salvage = 37;
    s.chainBest = 12;
    s.hits = 2;
    s.tricks = 1;
    s.t = 91 * T.hz;
    s.outcome = 2;
    const d = debrief(s, { ...fresh(), salvage: 3 }) as NonNullable<ReturnType<typeof debrief>>;
    expect(d.result).toEqual({
      outcome: 'loss',
      score: 4200,
      duration_s: 91,
      meta: { sector: 'kristang', ship: 'FLYING DUTCHMAN', chain_best: 12, hits: 2, tricks: 1, seed: 7 },
    });
    expect(d.progress).toMatchObject({ salvage: 40, cleared: [], best: { kristang: 4200 } });
    expect(debrief(s, d.progress)).toBeNull(); // one report per sortie
  });

  it('a win clears the sector and keeps the better score', () => {
    const s = sortie();
    s.score = 100;
    s.outcome = 1;
    const d = debrief(s, { ...fresh(), best: { kristang: 900 } }) as NonNullable<ReturnType<typeof debrief>>;
    expect(d.result.outcome).toBe('win');
    expect(d.progress.cleared).toEqual(['kristang']);
    expect(d.progress.best.kristang).toBe(900);
  });

  it('leaving mid-sortie reports nothing', () => {
    const s = sortie();
    run(s, 300);
    expect(debrief(s, fresh())).toBeNull();
    expect(s.filed).toBe(false);
  });

  it('a boss kill wins the sortie and pays the sector bonus, plus the no-hit bonus on a clean run', () => {
    const sec: Sector = { ...sectorOf('kristang'), waves: [] };
    const s = newSortie(sec, base, 1, H);
    while (s.bossState !== 2) step(s, 0, 0, false);
    const b = s.boss[0] as (typeof s.ships)[number];
    while (b.y < sec.boss.y) step(s, 0, 0, false);
    s.evN = 0;
    zap(s, 0, b.x, b.y, 5000);
    step(s, 0, 0, false);
    expect(events(s)).toContain(E.bossDead);
    expect(s.score).toBe(b.type.score + sec.bonus + T.noHitBonus);
    run(s, T.endDelay);
    expect(s.outcome).toBe(1);
  });

  it("every sector's boss can be killed, and its death wins: a Thuranin boss's drone never takes its place", () => {
    for (const sec0 of SECTORS.filter((x) => !x.boss.timerS)) {
      const s = newSortie({ ...sec0, waves: [] }, base, 1, H);
      while (s.bossState !== 2) step(s, 0, 0, false);
      const b = s.boss[0] as (typeof s.ships)[number];
      while (b.y < sec0.boss.y) step(s, 0, 0, false);
      b.hp = 1;
      s.bossDamp = false;
      s.evN = 0;
      for (let i = 0; i < 600 && !s.outcome; i++) {
        s.px = b.x;
        s.invuln = 2;
        step(s, 0, 0, false);
      }
      expect(s.outcome, sec0.id).toBe(1);
    }
  });
});
