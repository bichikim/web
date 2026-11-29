import solid from '@solidjs/vite-plugin'
import {createRequire} from 'node:module'
import {dirname, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {roomPlugin} from './network/server.ts'

const requireFromPuppet = createRequire(
  new URL('../../../packages/puppet/package.json', import.meta.url),
)
const threeBuild = dirname(requireFromPuppet.resolve('three'))
const {default: UnoCSS} = await import(pathToFileURL(requireFromPuppet.resolve('unocss/vite')).href)
const {presetWind3} = await import(pathToFileURL(requireFromPuppet.resolve('unocss')).href)

export default {
  build: {
    rolldownOptions: {
      input: {
        effects: fileURLToPath(new URL('./effects.html', import.meta.url)),
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
      },
    },
  },
  plugins: [UnoCSS({presets: [presetWind3()]}), solid(), roomPlugin()],
  resolve: {
    alias: [
      {find: /^three$/u, replacement: resolve(threeBuild, 'three.module.js')},
      {find: 'three/addons', replacement: resolve(threeBuild, '../examples/jsm')},
    ],
  },
}
