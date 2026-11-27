import { describe, expect, test } from 'vitest';
import { createIntersection } from '../src/sim/intersection.js';
import { createFixedController } from '../src/sim/controllers/fixed.js';
import { createTraffic } from '../src/sim/traffic.js';

// A controller that never changes the light: N stays green forever.
const holdN = () => ({ name: 'hold', reason: 'hold', decide: () => null });

const STOP_LINE = 160; // ROAD.approachLength

function run(ix, seconds, dt = 0.1, each) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    each?.();
    ix.step(dt);
  }
}

let nextId = 1;
const car = (dir, type = 'car') => ({ id: nextId++, dir, type });

describe('cars and the stop line', () => {
  test('a car on a red approach stops just behind the stop line and waits', () => {
    const ix = createIntersection({ controller: holdN() });
    ix.spawn(car('E'));
    run(ix, 60);
    const [c] = ix.cars;
    expect(c.s).toBeLessThanOrEqual(STOP_LINE);
    expect(c.s).toBeGreaterThan(STOP_LINE - 3);
    expect(c.v).toBeLessThan(0.1);
    // ~12 s to drive 160 m and brake, then stopped for the rest of the minute.
    expect(c.wait).toBeGreaterThan(40);
    expect(c.wait).toBeLessThan(50);
  });

  test('a car on a green approach drives through without waiting and leaves', () => {
    const ix = createIntersection({ controller: holdN() });
    ix.spawn(car('N'));
    run(ix, 30); // 270 m of road at 13.9 m/s ≈ 20 s
    expect(ix.cars).toEqual([]);
    expect(ix.stats.cleared).toBe(1);
    expect(ix.stats.maxWait).toBe(0);
  });

  test('queued cars stop one car length plus a small gap apart', () => {
    const ix = createIntersection({ controller: holdN() });
    for (let i = 0; i < 3; i++) {
      ix.spawn(car('W'));
      run(ix, 3);
    }
    run(ix, 60);
    const [a, b, c] = ix.cars;
    for (const [lead, follow] of [[a, b], [b, c]]) {
      const spacing = lead.s - follow.s; // front to front
      expect(spacing).toBeGreaterThan(6.0);
      expect(spacing).toBeLessThan(7.5);
    }
  });

  test('cars that do not fit on the road wait off-screen and their wait still counts', () => {
    const ix = createIntersection({ controller: holdN() });
    for (let i = 0; i < 30; i++) ix.spawn(car('E'));
    run(ix, 300);
    expect(ix.backlog.E).toBeGreaterThan(0);
    expect(ix.cars.length + ix.backlog.E).toBe(30);
    expect(ix.waiting('E')).toBe(30);
    // Every one of the 30 cars has been stuck for most of the 5 minutes.
    expect(ix.stats.avgWait).toBeGreaterThan(200);
  });
});

describe('signal control', () => {
  test('the controller drives the light: a fixed timer serves E after 30 s', () => {
    const ix = createIntersection({ controller: createFixedController({ green: 30 }) });
    ix.spawn(car('E'));
    run(ix, 25);
    expect(ix.signal.aspect('E')).toBe('R');
    run(ix, 35);
    expect(ix.stats.cleared).toBe(1);
    // Arrives ~12 s in, then waits until the E green at 35 s.
    expect(ix.stats.maxWait).toBeGreaterThan(15);
    expect(ix.stats.maxWait).toBeLessThan(30);
  });

  test('no car ever crosses the stop line on red', () => {
    const traffic = createTraffic({ seed: 21, rates: { N: 500, E: 400, S: 500, W: 400 } });
    const ix = createIntersection({ controller: createFixedController({ green: 30 }) });
    const crossedOnRed = [];
    run(ix, 1200, 0.1, () => {
      for (const ev of traffic.step(0.1)) ix.spawn(ev);
      const before = new Map(ix.cars.map((c) => [c.id, [c.crossed, ix.signal.aspect(c.dir)]]));
      ix.step(0.1);
      for (const c of ix.cars) {
        const [wasCrossed, aspect] = before.get(c.id) ?? [true, 'G'];
        if (!wasCrossed && c.crossed && aspect === 'R') crossedOnRed.push(c.id);
      }
    });
    expect(ix.stats.cleared).toBeGreaterThan(300);
    expect(crossedOnRed).toEqual([]);
  });

  test('at yellow, a car too close to stop goes through and a car further back stops', () => {
    const ix = createIntersection({ controller: createFixedController({ green: 30 }) });
    // Spawned at full speed: at t = 30 (yellow) the first is ~10 m from the
    // line, the second ~60 m back.
    run(ix, 19.3);
    ix.spawn(car('N'));
    run(ix, 3.6);
    ix.spawn(car('N'));
    run(ix, 7.1); // t = 30.0, yellow starts
    run(ix, 5); // t = 35, all-red is over
    expect(ix.stats.cleared).toBe(1);
    const waiting = ix.cars.find((c) => !c.crossed);
    expect(waiting.s).toBeLessThanOrEqual(STOP_LINE);
  });
});

describe('what the controller sees', () => {
  test('queue and longest wait count stopped cars within camera range', () => {
    const ix = createIntersection({ controller: holdN() });
    ix.spawn(car('S'));
    run(ix, 3);
    ix.spawn(car('S'));
    run(ix, 40);
    const lane = ix.lanes.S;
    expect(lane.queue).toBe(2);
    expect(lane.longestWait).toBeCloseTo(ix.cars[0].wait, 5);
    expect(lane.longestWait).toBeGreaterThan(ix.cars[1].wait);
    expect(lane.ambulance).toBe(null);
    expect(lane.redTime).toBeCloseTo(43, 5); // S has been red since t = 0
    expect(ix.lanes.N.redTime).toBe(0);
  });

  test('an ambulance reports its distance to the stop line', () => {
    const ix = createIntersection({ controller: holdN() });
    ix.spawn(car('E', 'ambulance'));
    run(ix, 5);
    // 5 s at 13.9 m/s ≈ 70 m in, so ≈ 90 m to go.
    expect(ix.lanes.E.ambulance).toBeGreaterThan(80);
    expect(ix.lanes.E.ambulance).toBeLessThan(100);
  });

  test('an ambulance that has crossed is no longer reported, and its wait is recorded', () => {
    const ix = createIntersection({ controller: holdN() });
    ix.spawn(car('N', 'ambulance'));
    run(ix, 15);
    expect(ix.lanes.N.ambulance).toBe(null);
    expect(ix.stats.ambulanceWaits).toEqual([0]);
  });
});

describe('statistics', () => {
  test('average wait is total waiting time over every car that has arrived', () => {
    const ix = createIntersection({ controller: holdN() });
    ix.spawn(car('N')); // green, never waits
    ix.spawn(car('E')); // red forever
    run(ix, 60);
    const eWait = ix.cars.find((c) => c.dir === 'E').wait;
    expect(ix.stats.spawned).toBe(2);
    expect(ix.stats.avgWait).toBeCloseTo(eWait / 2, 5);
  });

  test('a pedestrian request is served by the next change of green', () => {
    const ix = createIntersection({ controller: createFixedController({ green: 30 }) });
    ix.requestWalk();
    run(ix, 36);
    expect(ix.signal.walking).toBe(true);
  });
});
