import { describe, expect, test } from 'vitest';
import { createWorld } from '../src/sim/world.js';

function run(world, seconds, every) {
  const dt = 0.1;
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    every?.(world.time);
    world.step(dt);
  }
}

describe('side-by-side comparison', () => {
  test('both intersections receive exactly the same arrivals', () => {
    const w = createWorld({ seed: 3 });
    run(w, 600);
    expect(w.fixed.stats.spawned).toBe(w.smart.stats.spawned);
    expect(w.fixed.stats.spawned).toBeGreaterThan(100);
  });

  test('the same seed replays the same result', () => {
    const a = createWorld({ seed: 8 });
    const b = createWorld({ seed: 8 });
    run(a, 900);
    run(b, 900);
    expect(a.smart.stats.totalWait).toBe(b.smart.stats.totalWait);
    expect(a.fixed.stats.totalWait).toBe(b.fixed.stats.totalWait);
  });

  test('controls apply to both intersections', () => {
    const w = createWorld({ seed: 1 });
    w.requestWalk();
    expect(w.fixed.signal.pedPending && w.smart.signal.pedPending).toBe(true);
    w.setRush('N');
    expect(w.rush).toBe('N');
  });

  test('improvement is the fractional cut in average wait', () => {
    const w = createWorld({ seed: 2 });
    run(w, 600);
    const { avgWait: f } = w.fixed.stats;
    const { avgWait: s } = w.smart.stats;
    expect(w.improvement).toBeCloseTo((f - s) / f, 10);
  });
});

describe('the pitch, measured', () => {
  test.each([4, 17, 99])('normal traffic: the smart signal cuts average wait (seed %i)', (seed) => {
    const w = createWorld({ seed });
    run(w, 1800);
    expect(w.improvement).toBeGreaterThan(0.25);
  });

  test.each([4, 17, 99])('north rush hour: the gap opens wider (seed %i)', (seed) => {
    const normal = createWorld({ seed });
    const rush = createWorld({ seed });
    rush.setRush('N');
    run(normal, 1800);
    run(rush, 1800);
    expect(rush.improvement).toBeGreaterThan(normal.improvement);
  });

  test.each([4, 17, 99])('north rush hour: the quiet east road is still served within the 90 s cap (seed %i)', (seed) => {
    const w = createWorld({ seed });
    w.setRush('N');
    run(w, 1800);
    expect(w.smart.stats.maxWaitByDir.E).toBeGreaterThan(0);
    expect(w.smart.stats.maxWaitByDir.E).toBeLessThanOrEqual(90);
  });

  test.each([
    [5, false],
    [5, true],
    [31, false],
    [31, true],
  ])('no car on any approach waits past the 90 s cap (seed %i, rush %s)', (seed, rush) => {
    const w = createWorld({ seed });
    if (rush) w.setRush('N');
    run(w, 1800);
    expect(w.smart.stats.maxWait).toBeLessThanOrEqual(90);
    // The fixed timer makes no such promise: its quiet roads wait a full cycle.
    expect(w.fixed.stats.maxWait).toBeGreaterThan(90);
  });

  test('ambulances wait far less at the smart signal', () => {
    const w = createWorld({ seed: 12 });
    run(w, 3600, (t) => {
      if (Math.abs(t % 120 - 60) < 0.05) w.sendAmbulance();
    });
    const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(w.smart.stats.ambulanceWaits.length).toBeGreaterThanOrEqual(25);
    expect(mean(w.smart.stats.ambulanceWaits)).toBeLessThan(mean(w.fixed.stats.ambulanceWaits) * 0.5);
  });
});

describe('traffic modes', () => {
  test('toy-cars-only mode: every car comes from the model, and reaches both signals', () => {
    const w = createWorld({ seed: 3 });
    w.setTrafficMode('toy');
    expect(w.trafficMode).toBe('toy');
    run(w, 300, (t) => {
      if (Math.abs(t % 30 - 5) < 0.05) w.injectCar('E');
    });
    expect(w.fixed.stats.spawned).toBe(10);
    expect(w.smart.stats.spawned).toBe(10);
    expect(w.smart.stats.cleared).toBeGreaterThan(0);
  });

  test('switching back to simulated brings random traffic back', () => {
    const w = createWorld({ seed: 3 });
    w.setTrafficMode('toy');
    run(w, 60);
    w.setTrafficMode('simulated');
    run(w, 600);
    expect(w.trafficMode).toBe('simulated');
    expect(w.smart.stats.spawned).toBeGreaterThan(50);
  });

  test('unknown modes are rejected', () => {
    expect(() => createWorld().setTrafficMode('lego')).toThrow();
  });
});
