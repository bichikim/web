import {expect, it} from 'vitest'
import {createDuel} from '../../duel/resolve-phase'
import {createServerTactics} from '../run-server-tactic'
import {tacticContext} from '../tactic-context'
import {type TacticExecutionRequest} from '../types'

it('bounds simultaneous worker jobs and releases their slots after the deadline', async () => {
  const script = `
    import {parentPort, workerData} from 'node:worker_threads'
    if (workerData.source === 'ready') {
      parentPort.postMessage({ok: true, orders: []})
    } else {
      parentPort.on('message', () => {})
    }
  `
  const run = createServerTactics(new URL(`data:text/javascript,${encodeURIComponent(script)}`))
  const request: TacticExecutionRequest = {
    context: tacticContext(createDuel(), 'wizard'),
    phase: 'main',
    source: '',
  }

  const waiting = Promise.allSettled(Array.from({length: 4}, () => run(request)))
  await expect(run(request)).resolves.toBeNull()
  const finished = await waiting
  expect(finished).toEqual(
    Array.from({length: 4}, () => ({
      reason: expect.objectContaining({name: 'TimeoutError'}),
      status: 'rejected',
    })),
  )
  await expect(run({...request, source: 'ready'})).resolves.toMatchObject({ok: true})
})
