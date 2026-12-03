import solid from '@solidjs/vite-plugin'
import {fileURLToPath} from 'node:url'
import {presetWind3} from 'unocss'
import UnoCSS from 'unocss/vite'
import {roomPlugin} from './network/room-plugin.ts'
import {sameOriginFrameHeaders} from './network/transport.ts'

export default {
  build: {
    rolldownOptions: {
      input: {
        effects: fileURLToPath(new URL('./effects.html', import.meta.url)),
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
      },
    },
  },
  plugins: [
    UnoCSS({presets: [presetWind3()]}),
    solid(),
    roomPlugin(new URL('./tactics/server-thread.ts', import.meta.url)),
  ],
  preview: {headers: sameOriginFrameHeaders},
  server: {headers: sameOriginFrameHeaders},
}
