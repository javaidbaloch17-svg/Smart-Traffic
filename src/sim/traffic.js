import { DIRS, TRAFFIC } from './config.js';
import { createRng } from './rng.js';

// The single source of arrivals. Its events are fed to both intersections,
// which is what makes the fixed-vs-smart comparison fair.
export function createTraffic({
  seed = 1,
  rates = TRAFFIC.rates,
  rushMultiplier = TRAFFIC.rushMultiplier,
} = {}) {
  const rng = createRng(seed);
  let nextId = 1;
  let rush = null;
  let random = true;
  const pending = [];

  return {
    get rush() {
      return rush;
    },
    get random() {
      return random;
    },

    setRush(dir) {
      rush = dir;
    },

    // Off = toy-cars-only mode: cars come only from injectCar (the model's
    // sensors). Ambulances still work.
    setRandom(on) {
      random = on;
    },

    sendAmbulance(dir) {
      const d = dir ?? DIRS[Math.floor(rng() * DIRS.length)];
      pending.push({ id: nextId++, dir: d, type: 'ambulance' });
      return d;
    },

    // A car from outside the random stream, e.g. a toy car passing a sensor.
    injectCar(dir) {
      pending.push({ id: nextId++, dir, type: 'car' });
    },

    step(dt) {
      const events = pending.splice(0);
      for (const dir of DIRS) {
        const perHour = rates[dir] * (dir === rush ? rushMultiplier : 1);
        // Draw for every approach every step, even with random traffic off,
        // so toggling rush hour or random traffic never shifts the stream.
        const arrives = rng() < (perHour / 3600) * dt;
        if (arrives && random) events.push({ id: nextId++, dir, type: 'car' });
      }
      return events;
    },
  };
}
