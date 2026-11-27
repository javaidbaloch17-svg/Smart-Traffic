// Runs the side-by-side comparison headless over many seeds and prints the
// numbers for the slides. Usage: npm run measure [-- --seeds 30 --minutes 30]
import { createWorld } from '../src/sim/world.js';
import { SIM } from '../src/sim/config.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
};
const SEEDS = arg('seeds', 30);
const MINUTES = arg('minutes', 30);

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const pct = (x) => `${Math.round(x * 100)}%`;
const sec = (x) => `${Math.round(x)} s`;

function runScenario({ rush = null, ambulanceEvery = 0 }) {
  const rows = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const w = createWorld({ seed });
    if (rush) w.setRush(rush);
    const steps = Math.round((MINUTES * 60) / SIM.dt);
    for (let i = 0; i < steps; i++) {
      if (ambulanceEvery && i > 0 && i % Math.round(ambulanceEvery / SIM.dt) === 0) w.sendAmbulance();
      w.step(SIM.dt);
    }
    rows.push({
      fixed: w.fixed.stats.avgWait,
      smart: w.smart.stats.avgWait,
      cut: w.improvement,
      fixedMax: w.fixed.stats.maxWait,
      smartMax: w.smart.stats.maxWait,
      fixedThroughput: w.fixed.stats.cleared / MINUTES,
      smartThroughput: w.smart.stats.cleared / MINUTES,
      fixedAmb: w.fixed.stats.ambulanceWaits,
      smartAmb: w.smart.stats.ambulanceWaits,
    });
  }
  return rows;
}

function report(title, rows) {
  const cuts = rows.map((r) => r.cut);
  console.log(`\n${title}`);
  console.log(`  average wait      fixed ${sec(mean(rows.map((r) => r.fixed)))}   smart ${sec(mean(rows.map((r) => r.smart)))}`);
  console.log(`  wait cut          mean ${pct(mean(cuts))}   worst seed ${pct(Math.min(...cuts))}   best seed ${pct(Math.max(...cuts))}`);
  console.log(`  longest wait      fixed ${sec(Math.max(...rows.map((r) => r.fixedMax)))}   smart ${sec(Math.max(...rows.map((r) => r.smartMax)))}   (worst car over all seeds)`);
  console.log(`  cars through/min  fixed ${mean(rows.map((r) => r.fixedThroughput)).toFixed(1)}   smart ${mean(rows.map((r) => r.smartThroughput)).toFixed(1)}`);
  const fa = rows.flatMap((r) => r.fixedAmb);
  const sa = rows.flatMap((r) => r.smartAmb);
  if (sa.length) console.log(`  ambulance wait    fixed ${sec(mean(fa))}   smart ${sec(mean(sa))}   (${sa.length} ambulances)`);
}

console.log(`Smart Signal: ${SEEDS} seeds × ${MINUTES} sim minutes per scenario`);
report('Normal traffic', runScenario({}));
report('Rush hour from the north', runScenario({ rush: 'N' }));
report('Normal traffic, an ambulance every 2 minutes', runScenario({ ambulanceEvery: 120 }));
