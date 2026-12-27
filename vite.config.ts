import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { parseChangelog } from './src/shared/changelog.ts'
import { CSP } from './src/shared/csp.ts'

// `--mode device` builds the screens for the installed apps, with the server inside. The website never carries it.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // The device build has no server to send the network rules, so the page carries them. An app's pages open only where they are.
    mode === 'device' && {
      name: 'csp',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP.join('; ') }, injectTo: 'head-prepend' as const }],
    },
  ],
  define: {
    __VERSION__: JSON.stringify(readFileSync('VERSION', 'utf8').trim()),
    __CHANGELOG__: JSON.stringify(parseChangelog(readFileSync('README.md', 'utf8'))),
  },
  build: { outDir: mode === 'device' ? 'dist/device' : 'dist/web' },
  resolve: { alias: mode === 'device' ? [{ find: './server.http', replacement: './server.device' }] : [] },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:8787' } },
}))
