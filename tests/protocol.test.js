import { describe, expect, test } from 'vitest';
import { createLineBuffer, encodeSignal, parseDeviceLine } from '../src/devices/protocol.js';
import { createSignal } from '../src/sim/signal.js';

const timing = { yellow: 3, allRed: 2, walk: 8 };
const run = (sig, s) => {
  for (let i = 0; i < Math.round(s / 0.1); i++) sig.step(0.1);
};

describe('encodeSignal', () => {
  test('sends one letter per approach in N E S W order, then the walk flag', () => {
    const sig = createSignal({ initialGreen: 'E', timing });
    expect(encodeSignal(sig)).toBe('S RGRR 0');
  });

  test('shows yellow during the change and all red with walk on during the walk phase', () => {
    const sig = createSignal({ initialGreen: 'S', timing });
    sig.requestWalk();
    sig.request('W');
    run(sig, 1);
    expect(encodeSignal(sig)).toBe('S RRYR 0');
    run(sig, 5);
    expect(encodeSignal(sig)).toBe('S RRRR 1');
  });
});

describe('parseDeviceLine', () => {
  test.each([
    ['AMB', { type: 'ambulance', dir: null }],
    ['AMB N', { type: 'ambulance', dir: 'N' }],
    ['PED', { type: 'walk' }],
    ['RUSH E', { type: 'rush', dir: 'E' }],
    ['RUSH -', { type: 'rush', dir: null }],
    ['CAR W', { type: 'car', dir: 'W' }],
    ['HELLO smart-signal 1', { type: 'hello', name: 'smart-signal', version: '1' }],
    ['  car s \r', { type: 'car', dir: 'S' }],
  ])('%j', (line, want) => {
    expect(parseDeviceLine(line)).toEqual(want);
  });

  test.each(['', 'CAR', 'CAR X', 'AMB Q', 'RUSH', 'BEEP', '# a comment'])('ignores %j', (line) => {
    expect(parseDeviceLine(line)).toBe(null);
  });
});

describe('createLineBuffer', () => {
  test('joins chunks split mid-line and handles CRLF', () => {
    const buf = createLineBuffer();
    expect(buf.push('AM')).toEqual([]);
    expect(buf.push('B N\r\nPE')).toEqual(['AMB N']);
    expect(buf.push('D\nCAR E\n')).toEqual(['PED', 'CAR E']);
  });

  test('drops a runaway line that never ends', () => {
    const buf = createLineBuffer({ maxLength: 16 });
    expect(buf.push('x'.repeat(40))).toEqual([]);
    expect(buf.push('\nPED\n')).toEqual(['PED']);
  });
});
