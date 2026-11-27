import { CAR, DIRS, ROAD, SIGNAL } from './config.js';
import { createSignal } from './signal.js';

// Hardest braking a driver will accept when the light turns yellow. Closer
// than v² / (2 × this) to the line, they go through instead of stopping.
const YELLOW_STOP_DECEL = 4.0;

// One four-way intersection: a signal head, its controller, the cars on the
// four approaches, and the waiting-time statistics.
//
// Each approach is one straight lane. A car's position s is the distance its
// front bumper has travelled from the spawn point; the stop line is at
// s = approachLength and the car is removed at the end of the exit road.
export function createIntersection({
  controller,
  initialGreen = 'N',
  timing = SIGNAL,
  road = ROAD,
  car: p = CAR,
} = {}) {
  const signal = createSignal({ initialGreen, timing });
  const stopLine = road.approachLength;
  const removeAt = road.approachLength + road.boxLength + road.exitLength + p.length;
  const idmRoot = 2 * Math.sqrt(p.accel * p.comfortDecel);

  const lanes = Object.fromEntries(DIRS.map((d) => [d, []])); // front car first
  const backlog = Object.fromEntries(DIRS.map((d) => [d, []]));
  const prevAspect = Object.fromEntries(DIRS.map((d) => [d, signal.aspect(d)]));
  const stats = {
    spawned: 0,
    cleared: 0,
    totalWait: 0,
    maxWait: 0,
    maxWaitByDir: Object.fromEntries(DIRS.map((d) => [d, 0])),
    ambulanceWaits: [],
    get avgWait() {
      return this.spawned ? this.totalWait / this.spawned : 0;
    },
  };
  let time = 0;
  let lastDecision = 0;

  function idmAccel(v, gap, dv) {
    const sStar = p.minGap + Math.max(0, v * p.timeHeadway + (v * dv) / idmRoot);
    const a = p.accel * (1 - (v / p.maxSpeed) ** 4 - (sStar / Math.max(gap, 0.01)) ** 2);
    return Math.max(a, -p.maxDecel);
  }

  function tryEnter(dir, c) {
    const lane = lanes[dir];
    const last = lane[lane.length - 1];
    let v = p.maxSpeed;
    if (last) {
      const gap = last.s - p.length;
      if (gap < road.spawnClearance) return false;
      // Enter no faster than lets the car stop comfortably behind the last one.
      v = Math.min(v, Math.sqrt(last.v ** 2 + 2 * p.comfortDecel * Math.max(0, gap - p.minGap)));
    }
    Object.assign(c, { s: 0, v, crossed: false, committed: false });
    lane.push(c);
    return true;
  }

  function observe(dir) {
    let queue = 0;
    let longestWait = 0;
    let ambulance = null;
    const near = (dist) => (ambulance = ambulance === null ? dist : Math.min(ambulance, dist));
    for (const c of lanes[dir]) {
      if (c.crossed) continue;
      const dist = stopLine - c.s;
      if (dist <= road.detectionRange) {
        queue++;
        longestWait = Math.max(longestWait, c.wait);
      }
      if (c.type === 'ambulance' && dist <= road.ambulanceRange) near(dist);
    }
    for (const c of backlog[dir]) if (c.type === 'ambulance') near(stopLine + road.spawnClearance);
    return { queue, longestWait, ambulance, redTime: signal.redTime(dir) };
  }

  function decide() {
    const lanesObs = Object.fromEntries(DIRS.map((d) => [d, observe(d)]));
    const target = controller.decide({
      green: signal.green,
      greenElapsed: Math.round(signal.elapsed * 1e6) / 1e6,
      lanes: lanesObs,
      ped: { pending: signal.pedPending, waited: signal.pedWaited },
    });
    if (target !== null) signal.request(target);
  }

  function addWait(c, dt) {
    c.wait += dt;
    stats.totalWait += dt;
    if (c.wait > stats.maxWait) stats.maxWait = c.wait;
    if (c.wait > stats.maxWaitByDir[c.dir]) stats.maxWaitByDir[c.dir] = c.wait;
  }

  function moveLane(dir, dt) {
    const lane = lanes[dir];
    const aspect = signal.aspect(dir);
    const yellowOnset = aspect === 'Y' && prevAspect[dir] !== 'Y';
    prevAspect[dir] = aspect;

    for (let i = 0; i < lane.length; i++) {
      const c = lane[i];
      const lead = lane[i - 1];

      // Dilemma zone: decided once, when the yellow comes on.
      if (yellowOnset && !c.crossed && stopLine - c.s < c.v ** 2 / (2 * YELLOW_STOP_DECEL)) c.committed = true;

      let gap = Infinity;
      let dv = 0;
      if (lead) {
        gap = lead.s - p.length - c.s;
        dv = c.v - lead.v;
      }
      const mustStop = !c.crossed && !c.committed && aspect !== 'G';
      // The stop line acts as a stopped car whose rear is minGap past it, so
      // the front bumper halts half a metre short of the line.
      const stopGap = stopLine - 0.5 + p.minGap - c.s;
      if (mustStop && stopGap < gap) {
        gap = stopGap;
        dv = c.v;
      }

      const v = Math.max(0, c.v + idmAccel(c.v, gap, dv) * dt);
      let s = c.s + ((c.v + v) / 2) * dt;
      if (lead) s = Math.min(s, lead.s - p.length - 0.1);
      if (mustStop) s = Math.min(s, stopLine - 0.01);
      c.s = Math.max(c.s, s);
      c.v = v;

      if (!c.crossed) {
        if (c.v < p.stoppedSpeed) addWait(c, dt);
        if (c.s >= stopLine) {
          c.crossed = true;
          stats.cleared++;
          if (c.type === 'ambulance') stats.ambulanceWaits.push(c.wait);
        }
      }
    }
    while (lane.length && lane[0].s >= removeAt) lane.shift();
  }

  return {
    signal,
    controller,
    stats,

    get time() {
      return time;
    },
    get cars() {
      return DIRS.flatMap((d) => lanes[d]);
    },
    get backlog() {
      return Object.fromEntries(DIRS.map((d) => [d, backlog[d].length]));
    },
    get lanes() {
      return Object.fromEntries(DIRS.map((d) => [d, observe(d)]));
    },

    // Cars waiting on an approach, including any queued beyond the road.
    waiting(dir) {
      return lanes[dir].filter((c) => !c.crossed && c.v < p.stoppedSpeed).length + backlog[dir].length;
    },

    spawn({ id, dir, type }) {
      stats.spawned++;
      const c = { id, dir, type, wait: 0 };
      if (backlog[dir].length || !tryEnter(dir, c)) backlog[dir].push(c);
    },

    requestWalk() {
      signal.requestWalk();
    },

    step(dt) {
      time += dt;
      signal.step(dt);
      if (Math.floor(time / timing.decisionInterval + 1e-9) > lastDecision) {
        lastDecision = Math.floor(time / timing.decisionInterval + 1e-9);
        if (signal.phase === 'green') decide();
      }
      for (const d of DIRS) {
        for (const c of backlog[d]) addWait(c, dt);
        if (backlog[d].length && tryEnter(d, backlog[d][0])) backlog[d].shift();
        moveLane(d, dt);
      }
    },
  };
}
