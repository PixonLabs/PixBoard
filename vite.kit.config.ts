import { defineConfig } from 'vite'

// The one script an app's page loads: React, the pieces and the helper, in public/ so every build copies it.
export default defineConfig({
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'public',
    emptyOutDir: false,
    minify: true,
    lib: { entry: 'src/blocks/pages/kit/entry.tsx', formats: ['iife'], name: 'miniKit', fileName: () => 'mini-kit.js' },
  },
})
