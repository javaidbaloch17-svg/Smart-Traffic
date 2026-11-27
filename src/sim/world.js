import { createFixedController } from './controllers/fixed.js';
import { createSmartController } from './controllers/smart.js';
import { createIntersection } from './intersection.js';
import { createTraffic } from './traffic.js';

// 'simulated': random traffic, plus any cars from the model's sensors.
// 'toy': only cars from the model's sensors (or the Add car buttons).
export const TRAFFIC_MODES = ['simulated', 'toy'];

// The demo: a fixed-timer and a smart intersection fed by one traffic
// source, so every car arrives at both at the same moment.
export function createWorld({ seed = 1, rates } = {}) {
  const traffic = createTraffic({ seed, rates });
  const fixed = createIntersection({ controller: createFixedController() });
  const smart = createIntersection({ controller: createSmartController() });
  const both = [fixed, smart];
  let time = 0;

  return {
    seed,
    traffic,
    fixed,
    smart,

    get time() {
      return time;
    },
    get rush() {
      return traffic.rush;
    },
    get trafficMode() {
      return traffic.random ? 'simulated' : 'toy';
    },
    // Fractional cut in average wait, e.g. 0.44 for "−44%".
    get improvement() {
      const f = fixed.stats.avgWait;
      return f > 0 ? (f - smart.stats.avgWait) / f : 0;
    },

    setRush(dir) {
      traffic.setRush(dir);
    },
    setTrafficMode(mode) {
      if (!TRAFFIC_MODES.includes(mode)) throw new Error(`Unknown traffic mode: ${mode}`);
      traffic.setRandom(mode === 'simulated');
    },
    sendAmbulance(dir) {
      return traffic.sendAmbulance(dir);
    },
    injectCar(dir) {
      traffic.injectCar(dir);
    },
    requestWalk() {
      for (const ix of both) ix.requestWalk();
    },

    step(dt) {
      time += dt;
      const arrivals = traffic.step(dt);
      for (const ix of both) {
        for (const a of arrivals) ix.spawn(a);
        ix.step(dt);
      }
    },
  };
}
