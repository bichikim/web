import {createServer} from './create-server'
import {providerConfig} from './event-story/provider-config'
import {createJourneyHandler} from './journey-api'
import {journeyDirectory} from './journey-store'
import {createStoryAccess} from './story-access'

const server = createServer(providerConfig(process.env), {
  access: createStoryAccess(process.env, journeyDirectory(false)),
  journey: createJourneyHandler(false),
})
const PORT = 4311
server.listen(PORT, '127.0.0.1', () => process.stdout.write('To The X API http://127.0.0.1:4311\n'))
const shutdown = () => {
  server.closeAllConnections()
  server.close()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
