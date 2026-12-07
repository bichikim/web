import {type ScriptResult} from './execute'
import {type TacticExecutor} from './types'

export function createTacticWorker(): TacticExecutor {
  let worker: Worker | null = null
  let rejectPending: ((reason: Error) => void) | null = null

  function dispose(): void {
    if (worker !== null) {
      worker.onmessage = null
      worker.onerror = null
      worker.terminate()
    }
    worker = null
    const reject = rejectPending
    rejectPending = null
    reject?.(new Error('전술 실행기를 불러올 수 없습니다. 다시 제출하세요.'))
  }

  return {
    dispose,
    run(request) {
      if (rejectPending !== null) {
        dispose()
      }
      worker ??= new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'})
      const runtime = worker
      return new Promise((resolve, reject) => {
        rejectPending = reject
        runtime.onmessage = (event: MessageEvent<ScriptResult>) => {
          rejectPending = null
          resolve(event.data)
        }
        runtime.onerror = dispose
        runtime.postMessage(request)
      })
    },
  }
}
