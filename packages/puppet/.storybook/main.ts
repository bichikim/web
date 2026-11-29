import solid from '@solidjs/vite-plugin'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

import {createStorybookConfig} from '../../../.storybook/create-config.ts'

const config = createStorybookConfig({
  stories: ['../src/**/*.story.@(js|jsx|mjs|ts|tsx)'],
  viteConfigPath: fileURLToPath(new URL('./vite.config.mts', import.meta.url)),
})
const workspaceRequire = createRequire(new URL('../../../package.json', import.meta.url))
const legacyRenderer = 'storybook-solidjs-vite/renderer/solid-legacy'
const legacyEntries = new Set([
  workspaceRequire.resolve(legacyRenderer),
  fileURLToPath(import.meta.resolve(legacyRenderer)),
])
const renderer = fileURLToPath(import.meta.resolve('storybook-solidjs-vite/renderer/solid-next'))

export default {
  ...config,
  // Storybook detects Solid from the workspace root, where Solid 1 is installed.
  previewAnnotations: (entries = []) =>
    entries.map((entry) => (legacyEntries.has(entry) ? renderer : entry)),
  async viteFinal(input, options) {
    const resolved = (await config.viteFinal?.(input, options)) ?? input
    return {
      ...resolved,
      // The framework adds its Solid 1 compiler when the base config supplies none.
      plugins: [
        ...(resolved.plugins ?? []).filter(
          (plugin) => !plugin || !('name' in plugin) || plugin.name !== 'solid',
        ),
        solid(),
      ],
    }
  },
} satisfies typeof config
