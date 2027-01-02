import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Tells the service worker which files make up this build (src/offline/sw.ts). */
function offlineFiles(): Plugin {
  return {
    name: 'bce-offline-files',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const sw = bundle['sw.js'];
      if (sw?.type !== 'chunk') this.error('sw.js is missing in the build');
      if (sw.imports.length || !sw.code.includes('__BUILD__')) this.error('sw.js must be one file with a place for the list');
      // .woff is only for browsers without service workers
      const built = Object.keys(bundle).filter((f) => f.startsWith('assets/') && /\.(js|css|woff2|pbf|svg|png)$/.test(f));
      const files = ['/', ...readdirSync(r('./public')).map((f) => `/${f}`), ...built.map((f) => `/${f}`)].sort();
      const hash = createHash('sha256').update(files.join() + sw.code);
      for (const f of readdirSync(r('./public'))) hash.update(readFileSync(r(`./public/${f}`)));
      const version = hash.digest('hex').slice(0, 12);
      sw.code = sw.code.replace(/(["'`])__BUILD__\1/, () => JSON.stringify(JSON.stringify({ version, files })));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, r('../..'), '');
  const apiTarget = env.VITE_API_PROXY_TARGET || `http://localhost:${env.API_PORT || 3001}`;
  return {
    plugins: [react(), offlineFiles()],
    envDir: r('../..'),
    resolve: {
      alias: {
        '@bce/shared': r('../../packages/shared/src/index.ts'),
        '@bce/geo': r('../../packages/geo/src/index.ts'),
        '@bce/ride': r('../../packages/ride/src/index.ts'),
      },
    },
    server: {
      port: Number(env.WEB_PORT || 5173),
      strictPort: true,
      host: true,
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
    preview: { port: 4173, proxy: { '/api': { target: apiTarget, changeOrigin: true } } },
    build: {
      sourcemap: true,
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        input: { index: r('./index.html'), sw: r('./src/offline/sw.ts') },
        output: {
          // at the root: it can serve only what is below it
          entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
          manualChunks: {
            maplibre: ['maplibre-gl'],
            mui: ['@mui/material', '@emotion/react', '@emotion/styled'],
            charts: ['recharts'],
          },
        },
      },
    },
  };
});
