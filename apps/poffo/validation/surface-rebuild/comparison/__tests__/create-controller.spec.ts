import {describe, expect, it, vi} from 'vitest'
import {createController} from '../create-controller'
import type {Control, Display, Model, Values} from '../types'

const control: Control = {
  offset: 0,
  parameter: {defaultValue: 0, id: 'body-x', maximum: 10, minimum: -10, name: 'Body X'},
  scale: 1,
  source: 'ParamBodyAngleX',
  target: 'body-x',
}
function fixture() {
  let frames = 0
  let values: Values = {}
  const schedule: Array<(now: number) => void> = []
  const commit = vi.fn()
  const model: Model = {
    apply: vi.fn((next) => {
      values = next
    }),
    flush: vi.fn(async () => {
      frames += 1
      return 'applied' as const
    }),
    frames: () => frames,
    preparePhysics: vi.fn(async () => commit),
    values: () => values,
  }
  const display: Display = {
    capture: vi.fn(() => 'pixels'),
    compose: vi.fn(),
    physics: vi.fn(),
    playing: vi.fn(),
    pose: vi.fn(),
    view: vi.fn(),
  }
  const controller = createController({
    controls: [control],
    display,
    models: [model],
    schedule: (callback) => schedule.push(callback),
  })
  const paint = async (now = 100) => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    schedule.splice(0).forEach((callback) => callback(now))
  }
  return {commit, controller, display, model, paint, schedule}
}

describe('createController', () => {
  it('should settle a superseded capture before its blocked flush completes', async () => {
    const {controller, model, paint} = fixture()
    const gate = Promise.withResolvers<'applied'>()
    vi.mocked(model.flush).mockReturnValueOnce(gate.promise)
    const first = controller.render({'body-x': -10})
    const latest = controller.render({'body-x': 10})
    await expect(first).resolves.toEqual({status: 'superseded'})
    await paint()
    await expect(latest).resolves.toMatchObject({
      data: 'pixels',
      status: 'rendered',
      values: [{'body-x': 10}],
    })
    gate.resolve('applied')
  })

  it('should preserve the last physics mode when superseded preparation completes late', async () => {
    const {controller, model, commit, paint, display} = fixture()
    const gate = Promise.withResolvers<() => void>()
    const stale = vi.fn()
    vi.mocked(model.preparePhysics).mockReturnValueOnce(gate.promise)
    const first = controller.setPhysics(true)
    const latest = controller.setPhysics(false)
    await expect(first).resolves.toEqual({status: 'superseded'})
    await paint()
    await expect(latest).resolves.toMatchObject({status: 'rendered'})
    gate.resolve(stale)
    await paint()
    expect(stale).not.toHaveBeenCalled()
    expect(commit).toHaveBeenCalledOnce()
    expect(display.physics).toHaveBeenLastCalledWith(false)
  })

  it('should recover from a rejected flush without leaving capture callers pending', async () => {
    const {controller, model, paint} = fixture()
    vi.mocked(model.flush).mockRejectedValueOnce(Error('flush failed'))
    await expect(controller.render()).rejects.toThrow('flush failed')
    const retry = controller.render({'body-x': 7}, false)
    await paint()
    await expect(retry).resolves.toMatchObject({
      data: undefined,
      status: 'rendered',
      values: [{'body-x': 7}],
    })
  })

  it('should coalesce render notifications and ignore queued animation after stopping', async () => {
    const {controller, display, model, paint, schedule} = fixture()
    controller.requestComposition()
    controller.requestComposition()
    expect(schedule).toHaveLength(1)
    await paint()
    expect(display.compose).toHaveBeenCalledOnce()
    controller.play()
    await paint(1000)
    await paint(2500)
    expect(controller.state['body-x']).toBe(10)
    expect(model.flush).not.toHaveBeenCalled()
    controller.stop()
    const count = vi.mocked(model.apply).mock.calls.length
    await paint(3000)
    expect(model.apply).toHaveBeenCalledTimes(count)
    expect(controller.running).toBe(false)
  })
})
