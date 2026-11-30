import {defineConfig} from 'playwright/test'

export default defineConfig({
  reporter: 'list',
  testDir: './browser',
  testMatch: '**/*.e2e.ts',
  use: {
    baseURL: 'http://127.0.0.1:4191',
    browserName: 'chromium',
    viewport: {height: 844, width: 390},
  },
  webServer: {
    command:
      'pnpm exec vite build && pnpm exec vite preview --host 127.0.0.1 --port 4191 --strictPort',
    cwd: import.meta.dirname,
    reuseExistingServer: false,
    url: 'http://127.0.0.1:4191/',
  },
})
