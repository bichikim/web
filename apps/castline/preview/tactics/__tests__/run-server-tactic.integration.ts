import {expect, it} from 'vitest'
import {createDuel} from '../../duel/resolve-phase'
import {createServerTactics} from '../run-server-tactic'
import {tacticContext} from '../tactic-context'
import {type TacticExecutionRequest} from '../types'

it('reserves worker capacity for different callers and releases slots after the deadline', async () => {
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

  const first = Promise.allSettled([run('caller-one', request), run('caller-one', request)])
  await expect(run('caller-one', request)).resolves.toBeNull()

  const other = Promise.allSettled([run('caller-two', request)])
  const ready = {...request, source: 'ready'}
  const independent = run('caller-two', ready)
  await expect(run('caller-three', ready)).resolves.toBeNull()
  await expect(independent).resolves.toMatchObject({ok: true})

  const finished = [...(await first), ...(await other)]
  expect(finished).toEqual(
    Array.from({length: 3}, () => ({
      reason: expect.objectContaining({name: 'TimeoutError'}),
      status: 'rejected',
    })),
  )
  await expect(run('caller-one', ready)).resolves.toMatchObject({ok: true})
})
