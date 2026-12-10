import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = import.meta.dirname;

/** Files in app/public, as paths relative to it ("icons/icon-192.png"). */
function publicFiles(dir = join(root, 'public')): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? publicFiles(path)
      : [relative(join(root, 'public'), path).replaceAll(sep, '/')];
  });
}

/**
 * Writes sw.js on build with every built file in its precache list and a
 * version taken from their contents, so each release replaces the cache.
 * Written here (about 80 lines with sw/sw.js) instead of adding vite-plugin-pwa.
 */
function serviceWorker(): Plugin {
  return {
    name: 'pixelforge-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files = ['./'];
      for (const [name, item] of Object.entries(bundle)) {
        files.push(`./${name}`);
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      for (const name of publicFiles()) {
        files.push(`./${name}`);
        hash.update(name).update(readFileSync(join(root, 'public', name)));
      }
      const source = readFileSync(join(root, 'sw', 'sw.js'), 'utf8')
        .replace("'__PIXELFORGE_VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__PIXELFORGE_PRECACHE__', JSON.stringify([...new Set(files)].sort()));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Relative paths: the build also works from a subfolder and, in Phase 7, inside the Android app.
  base: './',
  plugins: [serviceWorker()],
});
