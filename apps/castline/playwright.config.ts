import {fileURLToPath} from 'node:url'
import {defineConfig} from 'playwright/test'

const port = 4293
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  outputDir: './preview/dist/test-results',
  projects: [
    {name: 'chromium', use: {browserName: 'chromium'}},
    {name: 'webkit', use: {browserName: 'webkit'}},
  ],
  reporter: 'list',
  testDir: './browser',
  testIgnore: 'postgres.e2e.ts',
  testMatch: '**/*.e2e.ts',
  timeout: 45_000,
  use: {baseURL, contextOptions: {reducedMotion: 'reduce'}, trace: 'retain-on-failure'},
  webServer: {
    command: `pnpm exec vite ./preview --config preview/vite.config.mjs --host 127.0.0.1 --port ${port} --strictPort`,
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    reuseExistingServer: false,
    url: `${baseURL}/agent.md`,
  },
  workers: 1,
})
