export function formatWait(seconds) {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} m ${String(s % 60).padStart(2, '0')} s`;
}

// Fractional cut in waiting time as a signed percentage: 0.44 → "−44%".
export function formatPct(fraction) {
  if (fraction === null || fraction === undefined || Number.isNaN(fraction)) return '—';
  const pct = Math.round(Math.abs(fraction) * 100);
  if (pct === 0) return '0%';
  return `${fraction > 0 ? '−' : '+'}${pct}%`;
}

export function formatClock(seconds) {
  const t = Math.floor(seconds);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// Top of a waiting-time axis: a round number of seconds at or above v.
const AXIS_STEPS = [30, 60, 90, 120, 180, 240, 300, 600, 900, 1200, 1800, 2400, 3000, 3600];
export function niceCeil(v) {
  return AXIS_STEPS.find((s) => v <= s) ?? Math.ceil(v / 600) * 600;
}
