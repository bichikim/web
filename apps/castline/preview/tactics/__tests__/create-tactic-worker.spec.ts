import {afterEach, expect, it, vi} from 'vitest'
import {createDuel} from '../../duel/resolve-phase'
import {createTacticWorker} from '../create-tactic-worker'
import {type ScriptResult} from '../execute'
import {skippedTactic} from '../source'
import {tacticContext} from '../tactic-context'
import {type TacticExecutionRequest} from '../types'

function createWorkerHandle() {
  return {
    onerror: vi.fn(),
    onmessage: vi.fn<(event: Pick<MessageEvent<ScriptResult>, 'data'>) => void>(),
    postMessage: vi.fn(),
    terminate: vi.fn(),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('should release a pending worker and run the next request in a new worker', async () => {
  const first = createWorkerHandle()
  const second = createWorkerHandle()
  const Worker = vi
    .fn()
    .mockImplementationOnce(function Worker() {
      return first
    })
    .mockImplementationOnce(function Worker() {
      return second
    })
  vi.stubGlobal('Worker', Worker)
  const executor = createTacticWorker()
  const request: TacticExecutionRequest = {
    context: tacticContext(createDuel(), 'wizard'),
    phase: 'main',
    source: '',
  }

  const pending = executor.run(request)
  const failure = expect(pending).rejects.toThrow('전술 실행기를 불러올 수 없습니다.')
  expect(first.postMessage).toHaveBeenCalledWith(request)
  executor.dispose()
  await failure
  expect(first.terminate).toHaveBeenCalledOnce()
  expect(first.onmessage).toBeNull()
  expect(first.onerror).toBeNull()

  const next = executor.run(request)
  const accepted: ScriptResult = {ok: true, orders: [], trace: skippedTactic}
  expect(second.postMessage).toHaveBeenCalledWith(request)
  second.onmessage({data: accepted})
  await expect(next).resolves.toEqual(accepted)
  executor.dispose()
})
