import {fileURLToPath} from 'node:url'
import {defineConfig} from 'playwright/test'
import desktop from './playwright.config'

const port = 4294
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  ...desktop,
  outputDir: './preview/dist/postgres-test-results',
  testIgnore: [],
  testMatch: 'postgres.e2e.ts',
  use: {...desktop.use, baseURL},
  webServer: {
    command: 'node deploy/check-local.mjs --serve',
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    env: {CASTLINE_TEST_PORT: String(port)},
    reuseExistingServer: false,
    url: `${baseURL}/agent.md`,
  },
})
