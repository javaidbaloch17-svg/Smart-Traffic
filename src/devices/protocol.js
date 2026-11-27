import { DIRS } from '../sim/config.js';

// Text protocol between the web app and a physical model over USB serial,
// one command per line. See docs/physical-devices.md for the full table.
//
//   app → device   S <NESW aspects> <walk>   e.g. "S GRRR 0"
//   device → app   AMB [dir] | PED | RUSH <dir|-> | CAR <dir> | HELLO <name> <version>

export function encodeSignal(signal) {
  return `S ${DIRS.map((d) => signal.aspect(d)).join('')} ${signal.walking ? 1 : 0}`;
}

const dirOf = (s) => (s && DIRS.includes(s) ? s : undefined);

export function parseDeviceLine(raw) {
  const [cmd, arg] = raw.trim().toUpperCase().split(/\s+/);
  switch (cmd) {
    case 'AMB':
      if (arg === undefined) return { type: 'ambulance', dir: null };
      return dirOf(arg) ? { type: 'ambulance', dir: arg } : null;
    case 'PED':
      return { type: 'walk' };
    case 'RUSH':
      if (arg === '-') return { type: 'rush', dir: null };
      return dirOf(arg) ? { type: 'rush', dir: arg } : null;
    case 'CAR':
      return dirOf(arg) ? { type: 'car', dir: arg } : null;
    case 'HELLO': {
      const [, name, version] = raw.trim().split(/\s+/);
      return name ? { type: 'hello', name, version: version ?? '' } : null;
    }
    default:
      return null;
  }
}

// Serial data arrives in arbitrary chunks; this turns it back into lines.
export function createLineBuffer({ maxLength = 256 } = {}) {
  let pending = '';
  let overflow = false;
  return {
    push(chunk) {
      const lines = [];
      for (const ch of chunk) {
        if (ch === '\n') {
          if (!overflow) lines.push(pending.replace(/\r$/, ''));
          pending = '';
          overflow = false;
        } else if (pending.length >= maxLength) {
          overflow = true;
          pending = '';
        } else if (!overflow) {
          pending += ch;
        }
      }
      return lines;
    },
  };
}
