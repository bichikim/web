import {playwright} from '@vitest/browser-playwright'
import {fileURLToPath} from 'node:url'
import solid from '@solidjs/vite-plugin'
import UnoCSS from 'unocss/vite'
import {normalizePath} from 'vite'
import {defineConfig} from 'vitest/config'
import uno from './uno.config'

const preview = normalizePath(
  fileURLToPath(new URL('./src/features/character-preview/', import.meta.url)),
)

export default defineConfig({
  // Keep es-toolkit's ESM bindings intact when browser tests instrument imports.
  optimizeDeps: {exclude: ['es-toolkit']},
  plugins: [
    {
      enforce: 'pre',
      name: 'character-preview-fixtures',
      resolveId(source, importer) {
        const owner = normalizePath(importer?.split('?')[0] ?? '')
        if (
          source === '@winter-love/puppet/player' &&
          (owner === `${preview}index.ts` || owner === `${preview}__tests__/index.integration.tsx`)
        ) {
          return `${preview}__tests__/fixtures/player.ts`
        }
        if (source === './look' && owner === `${preview}index.ts`) {
          return `${preview}__tests__/fixtures/look.ts`
        }
        return undefined
      },
    },
    UnoCSS(uno),
    solid({refresh: false}),
  ],
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    browser: {
      enabled: true,
      headless: true,
      instances: (['chromium', 'webkit'] as const).map((browser) => ({
        browser,
        screenshotDirectory: fileURLToPath(
          new URL(`./.vitest-attachments/screenshots/${browser}/`, import.meta.url),
        ),
        viewport: {height: 900, width: 1280},
      })),
      provider: playwright(),
    },
    include: ['src/**/*.integration.tsx'],
    name: 'wallpaper-web-browser',
  },
})
