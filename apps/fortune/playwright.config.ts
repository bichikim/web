import {defineConfig} from 'playwright/test'

const host = '127.0.0.1'
const port = '4189'
const baseURL = `http://${host}:${port}`

export default defineConfig({
  outputDir: './.cache/playwright',
  testDir: './browser',
  testMatch: '**/*.e2e.ts',
  use: {baseURL, browserName: 'chromium'},
  webServer: {
    command: 'node .output/server/index.mjs',
    env: {HOST: host, PORT: port},
    reuseExistingServer: false,
    url: baseURL,
  },
})
