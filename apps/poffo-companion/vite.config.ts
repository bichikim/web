import {dictationAssets} from '@winter-love/speech-input/assets'
import {fileURLToPath} from 'node:url'
import {defineConfig, normalizePath, type UserConfig} from 'vite'
import {prepareTrackingAssets, trackingAssets} from '@winter-love/vision-tracking/assets'
import {createVoiceAssets} from '@winter-love/supertonic/assets'
import solid from 'vite-plugin-solid'
import UnoCSS from 'unocss/vite'
import {viteStaticCopy} from 'vite-plugin-static-copy'
import {PUPPET_THREAD_WORKERS} from '@winter-love/puppet/vite/thread-workers'

const {prepareVoiceAssets, voiceAssets, voiceDirectory, voiceRuntime} = createVoiceAssets()

export default defineConfig(async (): Promise<UserConfig> => {
  await Promise.all([prepareTrackingAssets(), prepareVoiceAssets()])
  return {
    plugins: [
      UnoCSS(),
      solid(),
      viteStaticCopy({
        targets: [
          {dest: 'assets', src: PUPPET_THREAD_WORKERS},
          ...dictationAssets,
          ...[...trackingAssets, ...voiceAssets].map((asset: {dest: string; src: string}) => ({
            ...asset,
            src: normalizePath(asset.src),
          })),
          {
            dest: 'voice-runtime',
            src: normalizePath(`${voiceRuntime}/ort-wasm-simd-threaded*.{mjs,wasm}`),
          },
          {
            dest: 'voice-assets/licenses',
            src: normalizePath(`${voiceDirectory}/licenses/NOTICE.txt`),
          },
        ],
      }),
    ],
    resolve: {
      dedupe: ['solid-js'],
    },
    server: {
      fs: {allow: [fileURLToPath(new URL('../..', import.meta.url))]},
      host: '0.0.0.0',
      port: 1432,
      strictPort: true,
    },
    worker: {format: 'es'},
  }
})
