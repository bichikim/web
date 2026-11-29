import {defineConfig} from 'playwright/test'

export default defineConfig({
  expect: {timeout: 10_000},
  reporter: 'list',
  testDir: './browser/comparison',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4184',
    browserName: 'chromium',
    headless: true,
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: {height: 1000, width: 1600},
  },
  webServer: {
    command: 'pnpm exec vite --host 127.0.0.1 --port 4184 --strictPort',
    reuseExistingServer: false,
    url: 'http://127.0.0.1:4184/validation/surface-rebuild/index.html',
  },
  workers: 1,
})
