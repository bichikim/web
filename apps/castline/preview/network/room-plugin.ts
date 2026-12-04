import {type Plugin, type PreviewServer, type ServerOptions, type ViteDevServer} from 'vite'
import {createRoomHandler} from './server'

export function roomPlugin(workerEntry: URL): Plugin {
  function install(
    server: ViteDevServer | PreviewServer,
    {allowedHosts, host}: Pick<ServerOptions, 'allowedHosts' | 'host'>,
  ): void {
    const configured = Array.isArray(allowedHosts) ? allowedHosts : []
    const hostNames = typeof host === 'string' ? [host, ...configured] : configured
    const handle = createRoomHandler(workerEntry, undefined, {hostNames})
    server.middlewares.use(async (request, response, next) => {
      let handled: boolean
      try {
        handled = await handle(request, response)
      } catch (error) {
        next(error)
        return
      }
      if (!handled) {
        next()
      }
    })
  }
  return {
    configurePreviewServer: (server) => install(server, server.config.preview),
    configureServer: (server) => install(server, server.config.server),
    name: 'castline-rooms',
  }
}
