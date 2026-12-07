import {execute} from './execute'
import {type TacticExecutionRequest} from './types'

const worker = globalThis
worker.addEventListener('message', (event: MessageEvent<TacticExecutionRequest>) => {
  const {base, source, context, phase} = event.data
  worker.postMessage(execute(source, context, phase, base))
})
