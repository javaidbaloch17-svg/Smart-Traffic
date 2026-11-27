import { createLineBuffer, parseDeviceLine } from './protocol.js';

// Web Serial bridge to a physical model (Chrome / Edge on desktop only).
// The page talks to the device directly over USB, so this works from the
// deployed site with no backend.
export function createSerialBridge({ onCommand, onStatus, onLog, baudRate = 115200 }) {
  const supported = typeof navigator !== 'undefined' && 'serial' in navigator;
  const encoder = new TextEncoder();
  let port = null;
  let writer = null;
  let reader = null;
  let reading = false;

  async function readLoop() {
    const decoder = new TextDecoder();
    const lines = createLineBuffer();
    while (port?.readable && reading) {
      reader = port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const line of lines.push(decoder.decode(value, { stream: true }))) {
            if (!line.trim()) continue;
            onLog('rx', line);
            const cmd = parseDeviceLine(line);
            if (cmd) onCommand(cmd);
          }
        }
      } catch (err) {
        if (reading) onLog('err', err.message);
      } finally {
        reader.releaseLock();
        reader = null;
      }
    }
  }

  async function cleanup() {
    reading = false;
    try {
      await reader?.cancel();
    } catch {
      /* port already gone */
    }
    try {
      writer?.releaseLock();
      await port?.close();
    } catch {
      /* port already gone */
    }
    port = null;
    writer = null;
  }

  if (supported) {
    navigator.serial.addEventListener('disconnect', async (e) => {
      if (e.target !== port) return;
      await cleanup();
      onStatus({ connected: false, message: 'Device unplugged' });
    });
  }

  const bridge = {
    supported,
    get connected() {
      return writer !== null;
    },

    async connect() {
      if (!supported || port) return;
      const chosen = await navigator.serial.requestPort();
      await chosen.open({ baudRate });
      port = chosen;
      writer = port.writable.getWriter();
      reading = true;
      readLoop();
      onStatus({ connected: true, message: 'Connected' });
      await bridge.send('?');
    },

    async disconnect() {
      await cleanup();
      onStatus({ connected: false, message: 'Disconnected' });
    },

    // quiet: heartbeat repeats are sent but not logged.
    async send(line, { quiet = false } = {}) {
      if (!writer) return;
      try {
        await writer.write(encoder.encode(`${line}\n`));
        if (!quiet) onLog('tx', line);
      } catch (err) {
        onLog('err', err.message);
      }
    },
  };
  return bridge;
}
