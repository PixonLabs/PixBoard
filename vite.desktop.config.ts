import { defineConfig } from 'vite'

// The desktop window. Everything it needs goes into two files, so the app ships without node_modules.
export default defineConfig({
  publicDir: false,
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
