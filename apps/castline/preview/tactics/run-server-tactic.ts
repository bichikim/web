import {Worker} from 'node:worker_threads'
import {type ScriptResult} from './execute'
import {type TacticExecutionRequest} from './types'

const MAX_CONCURRENT_WORKERS = 4
const MAX_CALLER_WORKERS = 2
const DEADLINE_MS = 2_000
const MAX_HEAP_MB = 48

export function createServerTactics(entry: URL) {
  let active = 0
  const callers = new Map<string, number>()

  return async (caller: string, request: TacticExecutionRequest): Promise<ScriptResult | null> => {
    const occupied = callers.get(caller) ?? 0
    if (active >= MAX_CONCURRENT_WORKERS || occupied >= MAX_CALLER_WORKERS) {
      return null
    }
    callers.set(caller, occupied + 1)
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
      const remaining = (callers.get(caller) ?? 1) - 1
      if (remaining === 0) {
        callers.delete(caller)
      } else {
        callers.set(caller, remaining)
      }
    }
  }
}
