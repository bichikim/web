import {defineConfig} from 'vite'
import solid from '@solidjs/vite-plugin'
import UnoCSS from 'unocss/vite'
import {JOURNEY_PATH} from './src/game/journey-contract'
import {createJourneyHandler} from './src/server/journey-api'
export default defineConfig(({isSsrBuild}) => ({
  build: {
    outDir: isSsrBuild ? 'dist/server' : 'dist/client',
    target: isSsrBuild ? 'node24' : 'es2022',
  },
  plugins: [
    UnoCSS(),
    solid(),
    {
      configureServer(server) {
        const handleJourney = createJourneyHandler(true)
        server.middlewares.use((request, response, next) => {
          if (request.url?.split('?')[0] === JOURNEY_PATH) {
            // Connect needs the rejection passed to its error middleware.
            // eslint-disable-next-line promise/no-callback-in-promise
            handleJourney(request, response).catch(next)
          } else {
            next()
          }
        })
      },
      name: 'to-the-x-journeys',
    },
  ],
  resolve: {dedupe: ['pixi.js', 'solid-js', '@solidjs/web']},
  server: {
    host: '127.0.0.1',
    port: 4310,
    proxy: {'/api': 'http://127.0.0.1:4311'},
    strictPort: true,
  },
}))
