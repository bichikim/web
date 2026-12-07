import {fileURLToPath} from 'node:url'
import solid from '@solidjs/vite-plugin'
import {defineProject} from 'vitest/config'

const fromApp = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineProject({
  plugins: [solid()],
  resolve: {
    conditions: ['development', 'browser'],
    dedupe: ['solid-js', '@solidjs/web', '@solidjs/testing-library'],
    tsconfigPaths: true,
  },
  root: fromApp('.'),
  test: {
    dir: fromApp('../..'),
    environment: 'jsdom',
    include: ['apps/to-the-x/src/**/*.spec.?(c|m)[jt]s?(x)'],
    name: 'unit-to-the-x',
    setupFiles: [fromApp('../../vitest.setup.ts'), fromApp('./vitest.setup.ts')],
  },
})
