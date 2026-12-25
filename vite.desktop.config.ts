import { defineConfig } from 'vite'

// The desktop window. Everything it needs goes into two files, so the app ships without node_modules.
export default defineConfig({
  publicDir: false,
  // The Google client for signing in. Releases get it from the repository's secrets.
  define: {
    __GOOGLE_CLIENT_ID__: JSON.stringify(process.env.GOOGLE_DESKTOP_CLIENT_ID ?? ''),
    __GOOGLE_CLIENT_SECRET__: JSON.stringify(process.env.GOOGLE_DESKTOP_CLIENT_SECRET ?? ''),
  },
  ssr: { noExternal: true, external: ['electron'] },
  build: {
    ssr: true,
    outDir: 'dist/desktop',
    target: 'node24',
    rollupOptions: {
      input: { main: 'src/desktop/main.ts', preload: 'src/desktop/preload.ts' },
      output: { format: 'cjs', entryFileNames: '[name].cjs' },
    },
  },
})
