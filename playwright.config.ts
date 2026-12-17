import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'list',
  workers: 3,
  use: { baseURL: 'http://127.0.0.1:4173', trace: process.env.CI ? 'retain-on-failure' : 'off' },
  webServer: {
    command: 'vite demo --config vite.demo.ts --mode test --bypass-lock --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
