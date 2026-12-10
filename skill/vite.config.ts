import { defineConfig } from 'vite';

// Bundles the skill's CLI (TypeScript + /core + fflate + zod) into one file that
// runs with plain `node`, so the skill folder works after being copied anywhere.
// Build: npm run build:skill. The output is committed (it is what gets installed).
export default defineConfig({
  build: {
    ssr: 'skill/pixelforge/scripts/src/main.ts',
    outDir: 'skill/pixelforge/scripts',
    emptyOutDir: false,
    target: 'node20',
    minify: false,
    sourcemap: false,
    rollupOptions: {
      output: {
        entryFileNames: 'pixelforge.mjs',
        format: 'es',
        banner:
          '#!/usr/bin/env node\n// PixelForge CLI. Archivo generado desde scripts/src con "npm run build:skill"; no lo edites a mano.',
      },
    },
  },
  ssr: { noExternal: true, target: 'node' },
});
