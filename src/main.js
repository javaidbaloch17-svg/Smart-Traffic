import './style.css';
import { encodeSignal } from './devices/protocol.js';
import { createSerialBridge } from './devices/serial.js';
import { DIRS, SIM, TRAFFIC } from './sim/config.js';
import { createWorld } from './sim/world.js';
import { createWaitChart } from './ui/chart.js';
import { formatClock, formatPct, formatWait } from './ui/format.js';
import { createIntersectionView } from './view/scene.js';
import { CAMERAS, createStage } from './view/stage.js';

const $ = (id) => document.getElementById(id);
const NAMES = { N: 'north', E: 'east', S: 'south', W: 'west' };
const REASONS = {
  demand: 'busiest lane',
  fairness: 'fairness cap',
  ambulance: 'ambulance first',
  walk: 'pedestrian walk',
  start: 'start',
};
const ASPECT_CSS = { G: 'var(--good)', Y: '#ffc400', R: 'var(--danger)' };
const CHART_EVERY = 5; // sim seconds between chart samples
const MAX_STEPS_PER_FRAME = 400;

// URL options, handy for recording: ?seed=4&speed=2&rush=N&side=left&traffic=toy
const params = new URLSearchParams(location.search);
const side = params.get('side') === 'left' ? 'left' : 'right';
let seed = Math.max(1, Math.floor(Number(params.get('seed')) || 1));
let speed = [1, 2, 4, 8].includes(Number(params.get('speed'))) ? Number(params.get('speed')) : 1;
let trafficMode = params.get('traffic') === 'toy' ? 'toy' : 'simulated';
let paused = false;

let world;
let switchReason; // why the smart signal picked its current green
let nextChartAt;
let acc = 0;

const chart = createWaitChart($('chart'));
const stage = createStage($('scene'));
const views = [
  { el: $('panel-fixed'), view: createIntersectionView({ side }), ix: () => world.fixed },
  { el: $('panel-smart'), view: createIntersectionView({ side, showDetection: true }), ix: () => world.smart },
];

function startWorld() {
  world = createWorld({ seed });
  switchReason = 'start';
  nextChartAt = CHART_EVERY;
  acc = 0;
  chart.reset();
  $('seed').textContent = seed;
  const rush = params.get('rush');
  setRush(DIRS.includes(rush) ? rush : null, { quiet: true });
  applyTrafficMode(); // the mode is kept across restarts
  device.forceSend();
}

// ---------- simulation loop ----------

function stepOnce() {
  const smart = world.smart;
  const before = smart.signal.phase;
  world.step(SIM.dt);
  if (before === 'green' && smart.signal.phase === 'yellow') switchReason = smart.controller.reason;
  if (world.time >= nextChartAt) {
    chart.push({ t: world.time, fixed: world.fixed.stats.avgWait, smart: world.smart.stats.avgWait });
    nextChartAt += CHART_EVERY;
  }
}

let last = performance.now();
let hudAt = 0;
function frame(now) {
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) {
    acc += realDt * speed;
    let n = 0;
    while (acc >= SIM.dt && n++ < MAX_STEPS_PER_FRAME) {
      stepOnce();
      acc -= SIM.dt;
    }
    if (n >= MAX_STEPS_PER_FRAME) acc = 0;
  }
  for (const v of views) v.view.update(v.ix(), paused ? 0 : acc, realDt);
  stage.render(views.map((v) => ({ scene: v.view.scene, el: v.el })), realDt);
  if (now - hudAt > 200) {
    hudAt = now;
    renderHud();
  }
  requestAnimationFrame(frame);
}

// ---------- HUD ----------

function renderHud() {
  const { fixed, smart } = world;
  $('clock').textContent = formatClock(world.time);
  $('fixed-avg').textContent = formatWait(fixed.stats.avgWait);
  $('smart-avg').textContent = formatWait(smart.stats.avgWait);
  $('improvement').textContent = fixed.stats.spawned > 20 ? formatPct(world.improvement) : '—';

  $('fixed-state').innerHTML = stateChip(fixed, `${Math.floor(fixed.signal.elapsed)} s`);
  $('smart-state').innerHTML = stateChip(smart, REASONS[switchReason] ?? switchReason);
  for (const [name, ix] of [['fixed', fixed], ['smart', smart]]) {
    $(`${name}-queues`).innerHTML =
      '<span class="q-label">Waiting</span>' +
      DIRS.map((d) => `<span class="q${world.rush === d ? ' rush' : ''}">${d} <b>${ix.waiting(d)}</b></span>`).join('');
    const mins = world.time / 60;
    const amb = ix.stats.ambulanceWaits.at(-1);
    $(`${name}-stats`).textContent = [
      `Longest wait ${formatWait(ix.stats.maxWait)}`,
      `${mins > 0.5 ? (ix.stats.cleared / mins).toFixed(1) : '—'} cars/min`,
      amb !== undefined ? `last ambulance waited ${formatWait(amb)}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
}

function stateChip(ix, detail) {
  const s = ix.signal;
  const lamp = (a) => `<span class="lamp" style="background:${ASPECT_CSS[a]}"></span>`;
  if (s.walking) return `${lamp('R')}Walk phase`;
  if (s.phase === 'yellow') return `${lamp('Y')}${cap(NAMES[s.green])} → ${s.pedPending ? 'walk' : NAMES[s.target]}`;
  if (s.phase === 'allRed') return `${lamp('R')}All red`;
  return `${lamp('G')}${cap(NAMES[s.green])} green · ${detail}`;
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  $('toasts').append(t);
  setTimeout(() => t.remove(), 3200);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
}

// ---------- controls ----------

function segmented(id, onPick) {
  const root = $(id);
  const set = (value) => {
    for (const b of root.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === String(value)));
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) onPick(b.dataset.v);
  });
  return set;
}

const setTrafficButtons = segmented('traffic', (v) => switchTrafficMode(v));

// Switching starts a fresh run (same seed): toy mode begins on empty roads,
// and the numbers on screen always belong to one mode. The device stays
// connected.
function switchTrafficMode(mode) {
  if (mode === trafficMode) return;
  trafficMode = mode;
  startWorld();
  toast(mode === 'toy' ? "Toy cars only: cars come from the model's sensors or Add car" : 'Simulated traffic: random cars are back');
}

function applyTrafficMode() {
  const toy = trafficMode === 'toy';
  world.setTrafficMode(trafficMode);
  setTrafficButtons(trafficMode);
  $('rush-group').hidden = toy;
  $('addcar-group').hidden = !toy;
  $('traffic-label').textContent = toy ? 'toy cars only' : 'simulated traffic';
}

function addCar(dir) {
  world.injectCar(dir);
  if (trafficMode === 'toy') toast(`Car from the ${NAMES[dir]}`);
}
$('addcar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) addCar(b.dataset.v);
});

const setRushButtons = segmented('rush', (v) => setRush(v || null));
function setRush(dir, { quiet = false } = {}) {
  // Rush hour scales random traffic, so it means nothing with toy cars only.
  const blocked = dir && trafficMode === 'toy';
  if (blocked) dir = null;
  world.setRush(dir);
  setRushButtons(dir ?? '');
  if (quiet) return;
  if (blocked) toast('Rush hour needs simulated traffic');
  else toast(dir ? `Rush hour: ${TRAFFIC.rushMultiplier}× the traffic from the ${NAMES[dir]}` : 'Rush hour over');
}

const setSpeedButtons = segmented('speed', (v) => setSpeed(Number(v)));
function setSpeed(v) {
  speed = v;
  setSpeedButtons(v);
}
setSpeed(speed);

$('camera').innerHTML = Object.entries(CAMERAS)
  .map(([k, c], i) => `<button data-v="${k}" aria-pressed="${i === 0}">${c.label}</button>`)
  .join('');
let cameraName = 'overview';
const setCameraButtons = segmented('camera', (v) => setCamera(v));
function setCamera(name) {
  cameraName = name;
  stage.setCamera(name);
  setCameraButtons(name);
}

function sendAmbulance(dir) {
  const from = world.sendAmbulance(dir ?? undefined);
  toast(`Ambulance coming from the ${NAMES[from]}`);
}
function requestWalk() {
  world.requestWalk();
  toast('Pedestrian button pressed at both crossings');
}
function togglePause() {
  paused = !paused;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
}

$('ambulance').addEventListener('click', () => sendAmbulance());
$('walk').addEventListener('click', requestWalk);
$('pause').addEventListener('click', togglePause);
$('restart').addEventListener('click', () => {
  startWorld();
  toast(`Restarted: same traffic (seed ${seed})`);
});
$('reseed').addEventListener('click', () => {
  seed = 1 + Math.floor(Math.random() * 9999);
  startWorld();
  toast(`New traffic (seed ${seed})`);
});

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' && !e.target.closest?.('button')) {
    e.preventDefault();
    togglePause();
  } else if (k === 'a') sendAmbulance();
  else if (k === 'p') requestWalk();
  else if (k === 'r') setRush(world.rush ? null : 'N');
  else if (k === 't') switchTrafficMode(trafficMode === 'toy' ? 'simulated' : 'toy');
  else if (['n', 'e', 's', 'w'].includes(k)) addCar(k.toUpperCase());
  else if (k === 'c') {
    const names = Object.keys(CAMERAS);
    setCamera(names[(names.indexOf(cameraName) + 1) % names.length]);
  } else if (['1', '2', '3', '4'].includes(k)) setSpeed([1, 2, 4, 8][Number(k) - 1]);
});

// ---------- physical device ----------

const device = (() => {
  let mirror = 'smart';
  let lastLine = '';
  let lastAt = 0;
  const log = $('device-log');

  const bridge = createSerialBridge({
    onCommand(cmd) {
      if (cmd.type === 'ambulance') sendAmbulance(cmd.dir);
      else if (cmd.type === 'walk') requestWalk();
      else if (cmd.type === 'rush') setRush(cmd.dir);
      else if (cmd.type === 'car') addCar(cmd.dir);
      else if (cmd.type === 'hello') $('device-status').textContent = `Connected: ${cmd.name} ${cmd.version}`.trim();
    },
    onStatus({ connected, message }) {
      $('device-status').textContent = message;
      $('device-dot').classList.toggle('on', connected);
      $('device-connect').textContent = connected ? 'Disconnect' : 'Connect device';
      if (connected) lastLine = '';
      toast(`Device: ${message.toLowerCase()}`);
    },
    onLog(kind, line) {
      const li = document.createElement('li');
      li.className = kind;
      li.textContent = `${kind === 'tx' ? '→' : kind === 'rx' ? '←' : '!'} ${line}`;
      log.append(li);
      while (log.children.length > 200) log.firstChild.remove();
      log.scrollTop = log.scrollHeight;
    },
  });

  if (!bridge.supported) {
    $('device-support').textContent =
      'Connecting a model needs Chrome or Edge on a computer (Web Serial). The simulation works everywhere.';
    $('device-connect').disabled = true;
  } else {
    $('device-support').textContent = 'Plug the model in by USB, then connect. Its LEDs follow the signal you mirror.';
  }

  $('device-btn').addEventListener('click', () => {
    const panel = $('device-panel');
    panel.hidden = !panel.hidden;
    $('device-btn').setAttribute('aria-expanded', String(!panel.hidden));
  });
  $('device-connect').addEventListener('click', async () => {
    try {
      if (bridge.connected) await bridge.disconnect();
      else await bridge.connect();
    } catch (err) {
      // Closing the port picker without choosing is not an error worth showing.
      if (err.name !== 'NotFoundError') toast(`Could not connect: ${err.message}`);
    }
  });
  const setMirrorButtons = segmented('mirror', (v) => {
    mirror = v;
    setMirrorButtons(v);
    lastLine = '';
  });

  // A timer rather than the render loop, so the heartbeat keeps going in a
  // background tab. The model falls back to flashing yellow if it stops.
  setInterval(() => {
    if (!bridge.connected || !world) return;
    const line = encodeSignal(world[mirror].signal);
    const now = performance.now();
    if (line !== lastLine) {
      bridge.send(line);
      lastLine = line;
      lastAt = now;
    } else if (now - lastAt >= 1000) {
      bridge.send(line, { quiet: true });
      lastAt = now;
    }
  }, 100);

  return {
    forceSend() {
      lastLine = '';
    },
  };
})();

startWorld();
requestAnimationFrame(frame);
