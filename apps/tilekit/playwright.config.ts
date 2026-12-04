import {defineConfig} from 'playwright/test'

export default defineConfig({
  expect: {timeout: 15_000},
  outputDir: './test-results',
  reporter: 'list',
  testDir: './browser',
  testMatch: '**/*.e2e.ts',
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:3412',
    browserName: 'chromium',
    channel: 'chromium',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: {height: 1000, width: 1280},
  },
  webServer: {
    command: 'python3 -m http.server 3412 --bind 127.0.0.1 --directory dist',
    cwd: import.meta.dirname,
    reuseExistingServer: false,
    url: 'http://127.0.0.1:3412/',
  },
  workers: 1,
})
