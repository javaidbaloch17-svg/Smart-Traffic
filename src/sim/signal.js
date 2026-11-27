import { DIRS, SIGNAL } from './config.js';

const EPS = 1e-6;

// One signal head serving one approach at a time. Controllers only pick a
// target; every change of green goes through yellow and all-red here, so
// neither controller can skip the safe clearance.
export function createSignal({ initialGreen = 'N', timing = SIGNAL } = {}) {
  let now = 0;
  let phase = 'green';
  let green = initialGreen;
  let target = null;
  let elapsed = 0;
  let pedPending = false;
  let pedWaited = 0;
  let walkedThisChange = false;
  const redSince = Object.fromEntries(DIRS.map((d) => [d, 0]));

  function aspect(dir) {
    if (green !== dir) return 'R';
    return phase === 'green' ? 'G' : phase === 'yellow' ? 'Y' : 'R';
  }

  return {
    get phase() {
      return phase;
    },
    get green() {
      return green;
    },
    get target() {
      return target;
    },
    get elapsed() {
      return elapsed;
    },
    get walking() {
      return phase === 'walk';
    },
    get pedPending() {
      return pedPending;
    },
    get pedWaited() {
      return pedWaited;
    },

    aspect,

    redTime(dir) {
      return aspect(dir) === 'R' ? now - redSince[dir] : 0;
    },

    // Start a change of green. Only accepted from a settled green; asking
    // for the current green is how a controller serves a waiting walk.
    request(next) {
      if (phase !== 'green') return false;
      if (next === green && !pedPending) return false;
      target = next;
      phase = 'yellow';
      elapsed = 0;
      return true;
    },

    requestWalk() {
      pedPending = true;
    },

    step(dt) {
      now += dt;
      elapsed += dt;
      if (pedPending) pedWaited += dt;

      for (;;) {
        if (phase === 'yellow' && elapsed >= timing.yellow - EPS) {
          elapsed -= timing.yellow;
          redSince[green] = now - elapsed;
          phase = 'allRed';
          green = null;
        } else if (phase === 'allRed' && elapsed >= timing.allRed - EPS) {
          elapsed -= timing.allRed;
          if (pedPending && !walkedThisChange) {
            phase = 'walk';
            walkedThisChange = true;
            pedPending = false;
            pedWaited = 0;
          } else {
            phase = 'green';
            green = target;
            target = null;
            walkedThisChange = false;
          }
        } else if (phase === 'walk' && elapsed >= timing.walk - EPS) {
          elapsed -= timing.walk;
          phase = 'allRed';
        } else {
          break;
        }
      }
    },
  };
}
