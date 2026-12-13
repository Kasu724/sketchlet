import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  cacheDir: mode === 'test' ? '../node_modules/.vite-sketchlet-test' : undefined,
  resolve: { alias: { sketchlet: resolve('dist/index.js') } },
  base: './',
  build: {
    rolldownOptions: { input: [resolve('demo/index.html'), resolve('demo/plain.html')] },
  },
  server: { fs: { allow: [resolve('demo'), resolve('dist')] } },
}))
