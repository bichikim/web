import {Worker} from 'node:worker_threads'
import {type ScriptResult} from './execute'
import {type TacticExecutionRequest} from './types'

const MAX_CONCURRENT_WORKERS = 4
const DEADLINE_MS = 2_000
const MAX_HEAP_MB = 48

export function createServerTactics(entry: URL) {
  let active = 0

  return async (request: TacticExecutionRequest): Promise<ScriptResult | null> => {
    if (active >= MAX_CONCURRENT_WORKERS) {
      return null
    }
    active += 1
    try {
      const worker = new Worker(entry, {
        execArgv: [],
        resourceLimits: {maxOldGenerationSizeMb: MAX_HEAP_MB},
        workerData: request,
      })
      const deadline = AbortSignal.timeout(DEADLINE_MS)
      const result = new Promise<ScriptResult>((resolve, reject) => {
        worker.once('message', resolve)
        worker.once('error', reject)
        worker.once('exit', () => reject(new Error('전술 실행기가 종료되었습니다.')))
        deadline.addEventListener('abort', () => reject(deadline.reason), {once: true})
      })
      try {
        return await result
      } finally {
        await worker.terminate()
      }
    } finally {
      active -= 1
    }
  }
}
