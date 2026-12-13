import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: { alias: { sketchlet: resolve('dist/index.js') } },
  server: { fs: { allow: [resolve('demo'), resolve('dist')] } },
})
