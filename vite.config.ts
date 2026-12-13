import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    target: ['chrome105', 'firefox110', 'safari16.4'],
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: () => 'index.js' },
  },
})
