import { DIRS, SIGNAL } from '../config.js';

// The normal signal we measure against: each approach gets the same green in
// turn, whatever the traffic is doing.
export function createFixedController({ green = SIGNAL.fixedGreen, order = DIRS } = {}) {
  return {
    name: 'fixed',
    reason: 'timer',
    decide(obs) {
      if (obs.greenElapsed < green) return null;
      return order[(order.indexOf(obs.green) + 1) % order.length];
    },
  };
}
