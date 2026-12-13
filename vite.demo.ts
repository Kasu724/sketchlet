import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: { alias: { sketchlet: resolve('dist/index.js') } },
  base: './',
  build: {
    rolldownOptions: { input: [resolve('demo/index.html'), resolve('demo/plain.html')] },
  },
  server: { fs: { allow: [resolve('demo'), resolve('dist')] } },
})
