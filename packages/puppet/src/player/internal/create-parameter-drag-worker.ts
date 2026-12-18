import {
  type JointDragWorkerModel,
  type JointDragWorkerRequest,
  parameterDragWorkerInput,
} from './parameter-drag-worker-input'
import type {PuppetPoint} from '../document'

interface PendingSolve {
  readonly resolve: (values: Readonly<Record<string, number>>) => void
  readonly reject: (error: Error) => void
}

export const createParameterDragWorker = (model: JointDragWorkerModel) => {
  let worker: Worker | undefined
  let pending: PendingSolve | undefined
  const close = () => {
    worker?.terminate()
    worker = undefined
    pending?.reject(new Error('Parameter drag worker closed'))
    pending = undefined
  }
  try {
    worker = new Worker(new URL('./parameter-drag-worker.ts', import.meta.url), {type: 'module'})
    worker.onmessage = (event: MessageEvent<Readonly<Record<string, number>>>) => {
      const request = pending
      pending = undefined
      request?.resolve(event.data)
    }
    worker.onerror = close
    worker.onmessageerror = close
    worker.postMessage({
      kind: 'initialize',
      model: {...model, input: parameterDragWorkerInput(model.input)},
    } satisfies JointDragWorkerRequest)
  } catch {
    close()
    return undefined
  }
  return {
    close,
    solve(point: PuppetPoint, values: Readonly<Record<string, number>>) {
      return new Promise<Readonly<Record<string, number>>>((resolve, reject) => {
        if (worker === undefined || pending !== undefined) {
          reject(new Error('Parameter drag worker unavailable'))
          return
        }
        pending = {reject, resolve}
        worker.postMessage({kind: 'solve', point, values} satisfies JointDragWorkerRequest)
      })
    },
  }
}
