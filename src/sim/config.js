// Approaches, in the order the fixed timer serves them.
export const DIRS = ['N', 'E', 'S', 'W'];

// Signal timings. The first block is the concept doc's "Starting values"
// table; the second was tuned in the sim (see docs/smart-controller.md).
export const SIGNAL = {
  minGreen: 10, // s, stops flip-flopping between lanes
  yellow: 3, // s
  allRed: 2, // s, clearance after yellow
  maxRed: 90, // s, fairness cap so quiet roads still get served
  waitWeight: 0.2, // score per second of waiting (10 s ≈ 2 extra cars)
  fixedGreen: 30, // s per direction for the fixed-timer baseline

  maxGreen: 40, // s, a busy lane can't hold the green longer than this
  fairnessMargin: 3, // s, plan to beat the cap by this much
  startupTime: 2, // s, a standing queue takes this long to get moving...
  perCarTime: 2, // s, ...then one car crosses about every 2 s (measured)
  walk: 8, // s, all-red pedestrian walk phase
  pedMaxWait: 60, // s, smart signal forces a walk phase after this long
  decisionInterval: 1, // s, controllers decide once per second
};

// Road geometry along one approach, in metres. Distance s runs from the
// spawn point (s = 0) through the stop line (s = approachLength) to the end
// of the exit road, where the car is removed.
export const ROAD = {
  approachLength: 160,
  boxLength: 20, // across the intersection box
  exitLength: 90,
  detectionRange: 90, // camera range back from the stop line
  ambulanceRange: 160, // ambulance counts as "near" anywhere on the approach
  spawnClearance: 10, // free road needed at s = 0 before a car can enter
};

// Intelligent Driver Model parameters (urban car, 50 km/h).
export const CAR = {
  length: 4.5,
  maxSpeed: 13.9, // m/s
  accel: 2.0, // m/s²
  comfortDecel: 3.0, // m/s²
  maxDecel: 9.0, // m/s², physical braking limit
  minGap: 2.0, // m, bumper gap when stopped
  timeHeadway: 1.2, // s
  stoppedSpeed: 1.0, // m/s, below this a car counts as waiting
};

// Arrival rates in vehicles per hour. North–south is the main road; east
// and west are the quiet side roads the fairness rule protects.
export const TRAFFIC = {
  rates: { N: 260, E: 120, S: 240, W: 140 },
  rushMultiplier: 2.0,
};

export const SIM = {
  dt: 0.1, // s, fixed time step
};

export const CLEARANCE = SIGNAL.yellow + SIGNAL.allRed;
