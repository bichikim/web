import {parentPort, workerData} from 'node:worker_threads'
import {execute} from './execute.ts'
import type {TacticExecutionRequest} from './types'

if (parentPort !== null) {
  const {base, context, phase, source} = workerData as TacticExecutionRequest
  parentPort.postMessage(execute(source, context, phase, base))
}
