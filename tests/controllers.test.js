import { describe, expect, test } from 'vitest';
import { createFixedController } from '../src/sim/controllers/fixed.js';
import { createSmartController } from '../src/sim/controllers/smart.js';

// redTime defaults to the wait: the lane has been red as long as its
// longest-waiting car has been there.
const lane = (queue = 0, longestWait = 0, ambulance = null, redTime = longestWait) => ({
  queue,
  longestWait,
  ambulance,
  redTime,
});

function obs({ green = 'N', greenElapsed = 20, lanes = {}, ped = { pending: false, waited: 0 } } = {}) {
  return {
    green,
    greenElapsed,
    lanes: { N: lane(), E: lane(), S: lane(), W: lane(), ...lanes },
    ped,
  };
}

describe('fixed controller', () => {
  const fixed = createFixedController({ green: 30 });

  test('holds the green for its full 30 s', () => {
    expect(fixed.decide(obs({ greenElapsed: 29.9, lanes: { E: lane(40, 80) } }))).toBe(null);
  });

  test('moves to the next approach in N, E, S, W order after 30 s', () => {
    expect(fixed.decide(obs({ green: 'N', greenElapsed: 30 }))).toBe('E');
    expect(fixed.decide(obs({ green: 'S', greenElapsed: 30 }))).toBe('W');
    expect(fixed.decide(obs({ green: 'W', greenElapsed: 30 }))).toBe('N');
  });

  test('ignores ambulances, like a normal signal', () => {
    expect(fixed.decide(obs({ greenElapsed: 12, lanes: { S: lane(1, 0, 50) } }))).toBe(null);
  });
});

describe('smart controller', () => {
  const timing = {
    minGreen: 10,
    maxGreen: 40,
    maxRed: 90,
    fairnessMargin: 3,
    waitWeight: 0.2,
    yellow: 3,
    allRed: 2,
    walk: 8,
    pedMaxWait: 60,
    startupTime: 2,
    perCarTime: 2,
    decisionInterval: 1,
  };
  const smart = createSmartController(timing);

  describe('demand', () => {
    test('holds the current green until its 10 s minimum has run', () => {
      expect(smart.decide(obs({ greenElapsed: 9.9, lanes: { E: lane(20, 40) } }))).toBe(null);
    });

    test('keeps the green while its lane still has cars coming, even if another lane scores higher', () => {
      expect(smart.decide(obs({ greenElapsed: 15, lanes: { N: lane(3), E: lane(10, 20) } }))).toBe(null);
    });

    test('once its lane is empty, switches to the top-scoring lane, counting waiting time', () => {
      // Scores: E 5 + 0.2×10 = 7, S 6 + 0 = 6. E wins on waiting time.
      const o = obs({ greenElapsed: 12, lanes: { N: lane(0), E: lane(5, 10), S: lane(6, 0) } });
      expect(smart.decide(o)).toBe('E');
    });

    test('ends a busy green at the 40 s maximum', () => {
      expect(smart.decide(obs({ greenElapsed: 39.9, lanes: { N: lane(8), E: lane(3) } }))).toBe(null);
      expect(smart.decide(obs({ greenElapsed: 40, lanes: { N: lane(8), E: lane(3) } }))).toBe('E');
    });

    test('keeps the green when nobody else is waiting', () => {
      expect(smart.decide(obs({ greenElapsed: 60, lanes: { N: lane(0) } }))).toBe(null);
      expect(smart.decide(obs({ greenElapsed: 60, lanes: { N: lane(9) } }))).toBe(null);
    });
  });

  describe('fairness: the 90 s deadline check', () => {
    // Deadline = 90 s cap − 3 s margin = 87 s of waiting. Holding the green
    // means the next decision is 1 s away, then 5 s of yellow and all-red.

    test('interrupts a busy green when a waiting car would otherwise pass the cap', () => {
      // E has waited 82 s: 1 + 5 = 6 s to green > 87 − 82 = 5 s left.
      expect(smart.decide(obs({ lanes: { N: lane(15), E: lane(1, 82) } }))).toBe('E');
    });

    test('does not interrupt while there is still time', () => {
      // E has waited 81 s: 6 s to green fits in the 6 s left.
      expect(smart.decide(obs({ lanes: { N: lane(15), E: lane(1, 81) } }))).toBe(null);
    });

    test('accounts for every waiting lane, serving the most urgent first', () => {
      // Hold, then W (17 s left) then E: W gets green at 1 + 5 = 6 s, holds
      // its 10 s minimum, so E gets green at 6 + 10 + 5 = 21 s.
      const fits = obs({ lanes: { N: lane(15), W: lane(4, 70), E: lane(1, 66) } }); // E has 21 s left
      const late = obs({ lanes: { N: lane(15), W: lane(4, 70), E: lane(1, 67) } }); // E has 20 s left
      expect(smart.decide(fits)).toBe(null);
      expect(smart.decide(late)).toBe('W');
    });

    test('a long queue needs a long green, so it is counted in the deadline check', () => {
      // W is empty, so demand would pick N (20 cars, score 28). N would need
      // ~2 + 2×20 = 42 s, capped at 40, so E (15 s left) would miss its deadline.
      const o = obs({ green: 'W', lanes: { W: lane(0), N: lane(20, 40), E: lane(1, 72) } });
      expect(smart.decide(o)).toBe('E');
    });

    test('a lane that was just served is judged by its red time, not its oldest car', () => {
      // E's front car has waited 85 s in total but E went red only 10 s ago.
      expect(smart.decide(obs({ lanes: { N: lane(15), E: lane(2, 85, null, 10) } }))).toBe(null);
    });
  });

  describe('emergencies', () => {
    test('an approaching ambulance beats a lane at its deadline', () => {
      expect(smart.decide(obs({ lanes: { E: lane(0, 0, 120), W: lane(1, 86) } }))).toBe('E');
    });

    test('with two ambulances, the nearer one is served first', () => {
      expect(smart.decide(obs({ lanes: { E: lane(0, 0, 120), S: lane(0, 0, 40) } }))).toBe('S');
    });

    test('an ambulance on the current green keeps it green', () => {
      const o = obs({ green: 'E', lanes: { E: lane(0, 0, 60), W: lane(2, 86), N: lane(30) } });
      expect(smart.decide(o)).toBe(null);
    });

    test('an ambulance still waits out the 10 s minimum green', () => {
      expect(smart.decide(obs({ greenElapsed: 4, lanes: { E: lane(0, 0, 60) } }))).toBe(null);
    });
  });

  describe('pedestrians', () => {
    test('a pedestrian waiting 60 s forces a walk even while the lane is busy', () => {
      const o = obs({ lanes: { N: lane(12) }, ped: { pending: true, waited: 60 } });
      expect(smart.decide(o)).toBe('N');
    });

    test('a pedestrian under 60 s waits for the next change', () => {
      const o = obs({ lanes: { N: lane(12) }, ped: { pending: true, waited: 59 } });
      expect(smart.decide(o)).toBe(null);
    });

    test('a pending walk adds its 10 s to the deadline check', () => {
      // Without the walk E would get green in 6 s, within its 10 s; with the
      // walk slotted in first it would take 16 s.
      const lanes = { N: lane(15), E: lane(1, 77) };
      expect(smart.decide(obs({ lanes }))).toBe(null);
      expect(smart.decide(obs({ lanes, ped: { pending: true, waited: 5 } }))).toBe('E');
    });
  });

  describe('reason shown on screen', () => {
    test.each([
      ['ambulance', { lanes: { E: lane(0, 0, 120), W: lane(1, 95) } }],
      ['fairness', { lanes: { N: lane(15), E: lane(1, 82) } }],
      ['demand', { greenElapsed: 12, lanes: { N: lane(0), E: lane(5, 10) } }],
      ['walk', { lanes: { N: lane(12) }, ped: { pending: true, waited: 60 } }],
      ['hold', { lanes: { N: lane(8), E: lane(3) } }],
    ])('reports %s', (reason, o) => {
      smart.decide(obs(o));
      expect(smart.reason).toBe(reason);
    });
  });
});
