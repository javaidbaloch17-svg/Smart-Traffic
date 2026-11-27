import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // Three.js is most of the bundle (~150 kB gzipped); one chunk keeps the
    // offline demo simple.
    chunkSizeWarningLimit: 800,
  },
});
