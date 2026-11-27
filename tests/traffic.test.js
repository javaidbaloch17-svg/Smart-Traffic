import { describe, expect, test } from 'vitest';
import { createRng } from '../src/sim/rng.js';
import { createTraffic } from '../src/sim/traffic.js';

function collect(traffic, seconds, dt = 0.1) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) events.push(...traffic.step(dt));
  return events;
}

describe('createRng', () => {
  test('same seed gives the same sequence', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  test('different seeds give different sequences', () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(a()).not.toBe(b());
  });

  test('values stay in [0, 1)', () => {
    const r = createRng(7);
    for (let i = 0; i < 10000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('createTraffic', () => {
  test('same seed produces identical arrivals', () => {
    const a = collect(createTraffic({ seed: 9 }), 600);
    const b = collect(createTraffic({ seed: 9 }), 600);
    expect(a.length).toBeGreaterThan(50);
    expect(a).toEqual(b);
  });

  test('arrival counts follow the configured hourly rates', () => {
    const rates = { N: 600, E: 0, S: 0, W: 0 };
    const events = collect(createTraffic({ seed: 3, rates }), 3600);
    const north = events.filter((e) => e.dir === 'N').length;
    // Poisson with mean 600 per hour: ±4 standard deviations is ±98.
    expect(north).toBeGreaterThan(500);
    expect(north).toBeLessThan(700);
    expect(events.every((e) => e.dir === 'N')).toBe(true);
  });

  test('every arrival gets a unique id', () => {
    const events = collect(createTraffic({ seed: 5 }), 900);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });

  test('rush hour multiplies arrivals on that approach only', () => {
    const rates = { N: 300, E: 300, S: 0, W: 0 };
    const normal = createTraffic({ seed: 11, rates });
    const rush = createTraffic({ seed: 11, rates, rushMultiplier: 3 });
    rush.setRush('N');
    const n = collect(normal, 3600);
    const r = collect(rush, 3600);
    const count = (evs, d) => evs.filter((e) => e.dir === d).length;
    expect(count(r, 'N')).toBeGreaterThan(count(n, 'N') * 2.4);
    expect(count(r, 'E')).toBeGreaterThan(count(n, 'E') * 0.8);
    expect(count(r, 'E')).toBeLessThan(count(n, 'E') * 1.2);
    expect(rush.rush).toBe('N');
  });

  test('sendAmbulance emits exactly one ambulance on the next step', () => {
    const t = createTraffic({ seed: 1, rates: { N: 0, E: 0, S: 0, W: 0 } });
    t.sendAmbulance('E');
    expect(t.step(0.1)).toEqual([{ id: expect.any(Number), dir: 'E', type: 'ambulance' }]);
    expect(collect(t, 60)).toEqual([]);
  });

  test('sendAmbulance without a direction picks one from the seed', () => {
    const pick = (seed) => {
      const t = createTraffic({ seed, rates: { N: 0, E: 0, S: 0, W: 0 } });
      return t.sendAmbulance();
    };
    expect(['N', 'E', 'S', 'W']).toContain(pick(4));
    expect(pick(4)).toBe(pick(4));
  });

  test('injectCar adds a regular car on the given approach', () => {
    const t = createTraffic({ seed: 1, rates: { N: 0, E: 0, S: 0, W: 0 } });
    t.injectCar('W');
    expect(t.step(0.1)).toEqual([{ id: expect.any(Number), dir: 'W', type: 'car' }]);
  });
});

describe('random traffic on/off (toy-cars-only mode)', () => {
  test('with random traffic off, only injected cars and ambulances arrive', () => {
    const t = createTraffic({ seed: 2, rates: { N: 900, E: 900, S: 900, W: 900 } });
    t.setRandom(false);
    expect(collect(t, 600)).toEqual([]);
    t.injectCar('S');
    t.sendAmbulance('N');
    expect(t.step(0.1).map((e) => [e.dir, e.type])).toEqual([
      ['S', 'car'],
      ['N', 'ambulance'],
    ]);
    expect(t.random).toBe(false);
  });

  test('switching random traffic back on resumes the same stream, unshifted', () => {
    const rates = { N: 600, E: 300, S: 600, W: 300 };
    const always = createTraffic({ seed: 6, rates });
    const paused = createTraffic({ seed: 6, rates });
    const shape = (evs) => evs.map((e) => [e.t, e.dir]);
    const timed = (t, from, seconds) => {
      const out = [];
      for (let i = 0; i < seconds * 10; i++) for (const e of t.step(0.1)) out.push({ ...e, t: from + i });
      return out;
    };
    timed(always, 0, 120);
    paused.setRandom(false);
    timed(paused, 0, 120);
    paused.setRandom(true);
    expect(shape(timed(paused, 1200, 300))).toEqual(shape(timed(always, 1200, 300)));
  });
});
