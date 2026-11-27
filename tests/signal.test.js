import { describe, expect, test } from 'vitest';
import { createSignal } from '../src/sim/signal.js';

const timing = { yellow: 3, allRed: 2, walk: 8 };

function run(sig, seconds, dt = 0.1) {
  for (let i = 0; i < Math.round(seconds / dt); i++) sig.step(dt);
}

const aspects = (sig) => ['N', 'E', 'S', 'W'].map((d) => sig.aspect(d)).join('');

describe('createSignal', () => {
  test('starts green on the initial approach, red elsewhere', () => {
    const sig = createSignal({ initialGreen: 'N', timing });
    expect(aspects(sig)).toBe('GRRR');
    expect(sig.phase).toBe('green');
    expect(sig.green).toBe('N');
  });

  test('a switch runs yellow 3 s, then all-red 2 s, then the new green', () => {
    const sig = createSignal({ initialGreen: 'N', timing });
    expect(sig.request('E')).toBe(true);
    run(sig, 2.9);
    expect(aspects(sig)).toBe('YRRR');
    run(sig, 0.2); // t = 3.1
    expect(aspects(sig)).toBe('RRRR');
    expect(sig.phase).toBe('allRed');
    run(sig, 1.8); // t = 4.9
    expect(aspects(sig)).toBe('RRRR');
    run(sig, 0.2); // t = 5.1
    expect(aspects(sig)).toBe('RGRR');
    expect(sig.green).toBe('E');
    expect(sig.elapsed).toBeCloseTo(0.1, 5);
  });

  test('requests are ignored while a change is already under way', () => {
    const sig = createSignal({ initialGreen: 'N', timing });
    sig.request('E');
    run(sig, 1);
    expect(sig.request('S')).toBe(false);
    run(sig, 5);
    expect(sig.green).toBe('E');
  });

  test('requesting the current green does nothing when no walk is pending', () => {
    const sig = createSignal({ initialGreen: 'N', timing });
    expect(sig.request('N')).toBe(false);
    run(sig, 4);
    expect(aspects(sig)).toBe('GRRR');
  });

  test('a pending walk is slotted in between yellow/all-red and the next green', () => {
    const sig = createSignal({ initialGreen: 'N', timing });
    sig.requestWalk();
    sig.request('S');
    run(sig, 5.1); // yellow 3 + all-red 2
    expect(sig.phase).toBe('walk');
    expect(sig.walking).toBe(true);
    expect(aspects(sig)).toBe('RRRR');
    run(sig, 8); // t = 13.1, walk over
    expect(sig.walking).toBe(false);
    expect(sig.phase).toBe('allRed');
    run(sig, 2); // t = 15.1
    expect(sig.green).toBe('S');
    expect(sig.pedPending).toBe(false);
  });

  test('requesting the current green with a walk pending serves the walk and returns', () => {
    const sig = createSignal({ initialGreen: 'W', timing });
    sig.requestWalk();
    expect(sig.request('W')).toBe(true);
    run(sig, 15.1);
    expect(aspects(sig)).toBe('RRRG');
  });

  test('pedestrian waiting time grows until the walk starts', () => {
    const sig = createSignal({ initialGreen: 'N', timing });
    run(sig, 4);
    sig.requestWalk();
    run(sig, 20);
    expect(sig.pedWaited).toBeCloseTo(20, 5);
    sig.request('E');
    run(sig, 5.1);
    expect(sig.walking).toBe(true);
    expect(sig.pedWaited).toBe(0);
  });

  test('red time counts from the end of that approach\'s yellow', () => {
    const sig = createSignal({ initialGreen: 'N', timing });
    run(sig, 10);
    expect(sig.redTime('E')).toBeCloseTo(10, 5);
    expect(sig.redTime('N')).toBe(0);
    sig.request('E');
    run(sig, 3); // N yellow ends
    expect(sig.redTime('N')).toBeCloseTo(0, 5);
    run(sig, 7);
    expect(sig.redTime('N')).toBeCloseTo(7, 5);
    expect(sig.redTime('E')).toBe(0);
  });
});
