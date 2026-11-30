import {dictationAssets} from '../wallpaper/scripts/dictation-assets.mjs'
import {fileURLToPath} from 'node:url'
import {defineConfig, normalizePath, type UserConfig} from 'vite'
import {
  prepareTrackingAssets,
  trackingAssets,
} from '../wallpaper/scripts/prepare-tracking-assets.mjs'
import {
  prepareVoiceAssets,
  voiceAssets,
  voiceDirectory,
  voiceRuntime,
} from '../wallpaper/scripts/prepare-voice-assets.mjs'
import solid from 'vite-plugin-solid'
import UnoCSS from 'unocss/vite'
import {viteStaticCopy} from 'vite-plugin-static-copy'
import {PUPPET_THREAD_WORKERS} from '@winter-love/puppet/vite/thread-workers'

const pomoDirectory = fileURLToPath(new URL('../pomo/src', import.meta.url))

export default defineConfig(async (): Promise<UserConfig> => {
  await Promise.all([prepareTrackingAssets(), prepareVoiceAssets()])
  return {
    define: {'import.meta.env.VITE_POFFO_COMPANION': JSON.stringify('true')},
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
      alias: {'@pomo': pomoDirectory, src: pomoDirectory},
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
