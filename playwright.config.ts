import { defineConfig, devices } from '@playwright/test'

const url = 'http://localhost:8788'
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testMatch: /desktop|sign-in/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /phone/ },
  ],
  // A fresh database in memory for every run. Needs `pnpm build` first.
  webServer: { command: 'pnpm start', url: `${url}/api/v1/config`, env: { DATA_DIR: 'memory', PORT: '8788', APP_URL: url }, reuseExistingServer: false },
})
