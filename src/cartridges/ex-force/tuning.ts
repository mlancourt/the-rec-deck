// Every number a tuning pass will touch (X16). Speeds are art pixels per step, times are steps (60 a second)
// unless the name says seconds. Nothing here has been played yet: these are first guesses.

export const T = {
  // the loop and the field (X11, X15, X18)
  hz: 60,
  maxSteps: 4,
  fieldW: 240,
  minH: 320,
  maxH: 480,
  pauseDelayS: 0.75,
  frameGapS: 0.25,

  // pools (X17)
  capShips: 64,
  capEshots: 256,
  capParts: 256,
  capPshots: 128,
  capPicks: 64,

  // the ship (X1, X3)
  shipBottom: 44, // the ship's start height above the bottom edge
  core: 3, // half the 6x6 hit box
  edge: 10, // how close the ship's centre may come to a side
  topLimit: 48,
  invuln: 90,

  // guns (X4, X9)
  gunMax: 4,
  fireEvery: 9,
  fireFaster: 0.8, // each fire-rate refit multiplies the interval by this
  maserSpeed: 6,
  railEvery: 4, // one rail volley every this many maser volleys
  railSpeed: 8,
  railDmg: 3,
  missileEvery: 80,
  missileSpeed: 3.4,
  missileDmg: 5,
  killerMul: 2, // ship-killers hit twice as hard
  splash: 22,
  pdEvery: 40,
  pdRange: 56,

  // the trick (X5, X9)
  startCharges: 2,
  maxCharges: 3,
  trickDmg: 14,
  elderBite: 0.08, // of a boss's full health
  elderChain: 50,

  // the chain (X6)
  chainWindow: 120,
  oddsAt: [10, 25, 50, 100],
  knife: 44,

  // salvage and pickups (X4, X7, X29)
  pull: 36,
  pullSpeed: 2.4,
  grab: 11,
  drift: 0.6,
  capSalvage: 10, // a capacitor at the gun cap
  droneBonus: 3,
  droneSafe: 20, // steps a drone spends ejecting sideways, when it cannot be hit
  dropWeights: [5, 3, 2], // capacitor, Fluffernutter, beer can

  // the enemy
  tell: 30, // steps of flash before a jump-in
  tellThuranin: 40,
  tellMaxolhx: 12,
  beamWarn: 50,
  beamFire: 22,
  beamHalf: 4,
  dartHome: 70,
  dartTurn: 0.035,
  stealthOn: 150,
  stealthOff: 90,
  runAt: 0.25, // a Maxolhx heavy starts its jump-out at this share of its health
  runSteps: 180,

  // the boss and the end
  bossDelayS: 6, // after the last wave row
  warning: 180,
  endDelay: 80, // steps between the last blow and the result
  slicerS: 90,
  noHitBonus: 5000,

  // the hangar (X9): the price of the nth refit bought for each ship
  prices: [
    [150, 250, 400, 550, 750, 1000],
    [800, 1100, 1500, 2000, 2600, 3300],
  ],
  baseShields: [3, 5],
  baseGunCap: 2,
  baseMissiles: 2,
  tubeMissiles: 6,
};
