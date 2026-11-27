import { describe, expect, test } from 'vitest';
import { carPose, signalPose } from '../src/view/geometry.js';
import { formatClock, formatPct, formatWait, niceCeil } from '../src/ui/format.js';

// World axes: x = east, z = south (north is up the screen at the default camera).
// The stop line sits 10 m from the centre and cars spawn 160 m before it.

describe('carPose', () => {
  test('a northern car spawns 170 m north, in the west half of the road, facing south', () => {
    const p = carPose('N', 0);
    expect(p.x).toBeCloseTo(-1.75);
    expect(p.z).toBeCloseTo(-170);
    expect(p.heading).toBeCloseTo(0); // facing +z
  });

  test('it reaches the stop line 10 m from the centre', () => {
    expect(carPose('N', 160).z).toBeCloseTo(-10);
  });

  test('an eastern car drives west, keeping to the north half', () => {
    const p = carPose('E', 160);
    expect(p.x).toBeCloseTo(10);
    expect(p.z).toBeCloseTo(-1.75);
    expect(p.heading).toBeCloseTo(-Math.PI / 2);
  });

  test.each([
    ['S', { x: 1.75, z: 10 }],
    ['W', { x: -10, z: 1.75 }],
  ])('a %s car at the stop line keeps right', (dir, want) => {
    const p = carPose(dir, 160);
    expect(p.x).toBeCloseTo(want.x);
    expect(p.z).toBeCloseTo(want.z);
  });

  test('left-hand traffic mirrors the lane', () => {
    expect(carPose('N', 0, 'left').x).toBeCloseTo(1.75);
  });

  test('after the stop line the car carries straight on through the box', () => {
    expect(carPose('N', 190).z).toBeCloseTo(20);
    expect(carPose('N', 190).x).toBeCloseTo(-1.75);
  });
});

describe('signalPose', () => {
  test('each head stands at the kerb on the driver\'s side, at the stop line, facing the traffic', () => {
    const n = signalPose('N');
    expect(n.z).toBeCloseTo(-10);
    expect(n.x).toBeLessThan(-3.5); // beyond the 3.5 m half-width, on the west kerb
    expect(n.heading).toBeCloseTo(Math.PI); // faces north, towards oncoming cars
  });
});

describe('formatWait', () => {
  test.each([
    [0, '0 s'],
    [4.4, '4 s'],
    [59.6, '1 m 00 s'],
    [125, '2 m 05 s'],
  ])('%f s → %s', (s, want) => expect(formatWait(s)).toBe(want));
});

describe('formatPct', () => {
  test.each([
    [0.44, '−44%'],
    [-0.125, '+13%'],
    [0, '0%'],
    [null, '—'],
  ])('%s → %s', (f, want) => expect(formatPct(f)).toBe(want));
});

describe('formatClock', () => {
  test.each([
    [0, '0:00'],
    [754.9, '12:34'],
    [3723, '1:02:03'],
  ])('%f s → %s', (s, want) => expect(formatClock(s)).toBe(want));
});

describe('niceCeil (chart axis top, in seconds)', () => {
  test.each([
    [0, 30],
    [12, 30],
    [30, 30],
    [31, 60],
    [95, 120],
    [130, 180],
    [500, 600],
    [4000, 4200],
  ])('%f → %f', (v, want) => expect(niceCeil(v)).toBe(want));
});
