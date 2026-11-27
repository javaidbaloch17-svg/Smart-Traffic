import { DIRS, SIGNAL } from '../config.js';

// The smart signal. Run once per second while a green is settled:
//   1. Emergency: an approaching ambulance gets its green.
//   2. Demand: keep the green while its lane still has cars coming (up to a
//      maximum); then go to the lane with the top score.
//   3. Fairness: before following that plan, check every waiting lane can
//      still get its green inside the 90 s cap. If one can't, serve the most
//      urgent lane first.
// Every change still waits out the minimum green and goes through yellow
// and all-red in the signal head.
export function createSmartController(timing = SIGNAL) {
  const controller = {
    name: 'smart',
    reason: 'hold',

    decide(obs) {
      const [target, why] = obs.greenElapsed < timing.minGreen ? [obs.green, 'hold'] : pickTarget(obs, timing);

      if (target === obs.green) {
        const walkDue = obs.ped.pending && obs.ped.waited >= timing.pedMaxWait;
        if (walkDue && obs.greenElapsed >= timing.minGreen) {
          controller.reason = 'walk';
          return obs.green; // the signal serves the walk and comes back
        }
        controller.reason = 'hold';
        return null;
      }
      controller.reason = why;
      return target;
    },
  };
  return controller;
}

function pickTarget(obs, timing) {
  const { green, lanes } = obs;

  const ambulances = DIRS.filter((d) => lanes[d].ambulance !== null);
  if (ambulances.length) {
    ambulances.sort((a, b) => lanes[a].ambulance - lanes[b].ambulance);
    return [ambulances[0], 'ambulance'];
  }

  const waiting = DIRS.filter((d) => d !== green && lanes[d].queue > 0);
  if (!waiting.length) return [green, 'hold'];

  const score = (d) => lanes[d].queue + timing.waitWeight * lanes[d].longestWait;
  const busy = lanes[green].queue > 0 && obs.greenElapsed < timing.maxGreen;
  const plan = busy ? green : [...waiting].sort((a, b) => score(b) - score(a))[0];

  if (meetsDeadlines(plan, obs, timing)) return [plan, plan === green ? 'hold' : 'demand'];
  const urgent = [...waiting].sort((a, b) => slack(a, lanes, timing) - slack(b, lanes, timing));
  return [urgent[0], 'fairness'];
}

// Seconds a lane has left before its waiting cars pass the cap. Red time
// guards a lane that was just served: its leftover cars waited long, but
// it is not starved.
function slack(d, lanes, timing) {
  const waited = Math.min(lanes[d].redTime, lanes[d].longestWait);
  return timing.maxRed - timing.fairnessMargin - waited;
}

// How long a lane's green will last: long enough to clear its queue.
function serviceTime(d, lanes, timing) {
  const t = timing.startupTime + timing.perCarTime * lanes[d].queue;
  return Math.min(timing.maxGreen, Math.max(timing.minGreen, t));
}

// Earliest-deadline-first check: if we follow `plan`, then serve the other
// waiting lanes most urgent first, does every one get its green in time?
function meetsDeadlines(plan, { green, lanes, ped }, timing) {
  const clearance = timing.yellow + timing.allRed;
  let t = plan === green ? timing.decisionInterval : clearance + serviceTime(plan, lanes, timing);
  if (ped.pending) t += timing.walk + timing.allRed;

  const rest = DIRS.filter((d) => d !== plan && d !== green && lanes[d].queue > 0);
  rest.sort((a, b) => slack(a, lanes, timing) - slack(b, lanes, timing));
  for (const d of rest) {
    if (t + clearance > slack(d, lanes, timing)) return false;
    t += clearance + serviceTime(d, lanes, timing);
  }
  return true;
}
