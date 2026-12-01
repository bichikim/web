import {expect, it, vi} from 'vitest'
import {spawn} from 'node:child_process'
import {verify} from '../verify.mjs'
import {run} from '../run.mjs'

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>()
  const spawn = vi.fn(() => {
    throw Error('Offline verification opened a browser')
  })
  return {...actual, default: {...actual, spawn}, spawn}
})
vi.mock('node:fs/promises', () => ({default: {mkdir: vi.fn(), writeFile: vi.fn()}}))
vi.mock('../verify.mjs', () => ({verify: vi.fn()}))

it('should run verification from saved evidence without acquiring a browser', async () => {
  await run(['verify', '--output', '/tmp/poffo-offline-check'])
  expect(verify).toHaveBeenCalledWith(
    expect.objectContaining({action: 'verify', output: '/tmp/poffo-offline-check'}),
  )
  expect(spawn).not.toHaveBeenCalled()
})
