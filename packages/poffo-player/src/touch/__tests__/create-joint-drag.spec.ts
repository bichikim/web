import {expect, test, vi} from 'vitest'
import {createJointDrag} from '../create-joint-drag'

const setup = () => {
  const active: Array<PromiseWithResolvers<Readonly<Record<string, number>>>> = []
  const solveAsync = vi.fn(() => {
    const request = Promise.withResolvers<Readonly<Record<string, number>>>()
    active.push(request)
    return request.promise
  })
  const dispose = vi.fn()
  const write = vi.fn()
  const drag = createJointDrag({
    drag: {dispose, solve: vi.fn(() => ({})), solveAsync},
    offsets: () => ({}),
    parameterIds: ['hair'],
    response: [1],
    values: () => ({hair: 0}),
    write,
  })
  return {active, dispose, drag, solveAsync, write}
}

test('should keep only the latest point while a joint pose is being solved', async () => {
  const {active, drag, solveAsync, write} = setup()
  drag.move({x: 1, y: 2})
  drag.move({x: 2, y: 3})
  drag.move({x: 3, y: 4})
  expect(solveAsync.mock.calls).toEqual([[{x: 1, y: 2}]])
  active[0]!.resolve({hair: 0.25})
  await active[0]!.promise
  expect(write).toHaveBeenLastCalledWith({hair: 0.25})
  expect(solveAsync.mock.calls).toEqual([[{x: 1, y: 2}], [{x: 3, y: 4}]])
  active[1]!.resolve({hair: 0.5})
  await active[1]!.promise
  expect(write).toHaveBeenLastCalledWith({hair: 0.5})
})

test('should discard pending points and late worker results on release', async () => {
  const {active, dispose, drag, solveAsync, write} = setup()
  drag.move({x: 1, y: 2})
  drag.move({x: 2, y: 3})
  drag.cancel()
  active[0]!.resolve({hair: 0.25})
  await active[0]!.promise
  expect(dispose).toHaveBeenCalledOnce()
  expect(solveAsync).toHaveBeenCalledOnce()
  expect(write).not.toHaveBeenCalled()
})
