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
    // The installed apps' screens, with the server in the browser itself.
    // The database starts inside the page here, which takes a while on a slow machine.
    { name: 'device', use: {
        ...devices['Pixel 7'],
        baseURL: 'http://localhost:8789',
        // One process for the app and its frames, as on a phone: the harder case for a stuck or hostile page.
        launchOptions: { args: ['--disable-site-isolation-trials', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process'] },
      }, testMatch: /device/, timeout: 90_000, expect: { timeout: 30_000 } },
    // The Linux window itself. It needs a display, so run under xvfb-run where there is none.
    // Its first save starts the database, which took over 5 seconds on GitHub.
    { name: 'window', testMatch: /window/, timeout: 60_000, expect: { timeout: 30_000 } },
  ],
  // A fresh database in memory for every run. Needs `pnpm build` and `pnpm build:device` first.
  webServer: [
    { command: 'pnpm start', url: `${url}/api/v1/config`, env: { DATA_DIR: 'memory', PORT: '8788', APP_URL: url }, reuseExistingServer: false },
    { command: 'pnpm vite preview --mode device --port 8789 --strictPort', url: 'http://localhost:8789', reuseExistingServer: false },
  ],
})
