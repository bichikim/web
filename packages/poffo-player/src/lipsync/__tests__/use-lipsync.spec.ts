/** @vitest-environment jsdom */
import {cleanup, renderHook} from '@solidjs/testing-library'
import {createSignal} from 'solid-js'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import type {Player} from '@winter-love/puppet/player'
import type {PoffoLipSync} from '../settings'
import {type LipSyncFrame, subscribeLocalLipSync} from '../channel'
import {useLipSync} from '../use-lipsync'

vi.mock('../channel', () => ({subscribeLocalLipSync: vi.fn()}))
let frames: FrameRequestCallback[] = []
const draw = () => {
  const pending = frames
  frames = []
  pending.forEach((callback) => callback(0))
}
beforeEach(() => {
  frames = []
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((callback: FrameRequestCallback) => frames.push(callback)),
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
it('should prepare with a closed jaw, hold the rendered form and relax from that origin without drifting', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return vi.fn(() => undefined)
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  renderHook(() =>
    useLipSync({
      options: () => ({gain: 1, source: 'voice'}),
      parameters: () => [
        {defaultValue: 0, id: 'ParamMouthOpenY', maximum: 1, minimum: 0},
        {defaultValue: 0, id: 'ParamMouthForm', maximum: 1, minimum: -1},
      ],
      player: () => player as unknown as Player,
      widgetId: () => 'one',
    }),
  )
  await Promise.resolve()
  const frame = {
    level: 0,
    openingWeights: {},
    source: 'voice' as const,
    weights: {o: 1},
    widgetId: 'one',
  }
  receive({...frame, motion: {phase: 'prepare', weight: 0.5}})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: -0.3,
    ParamMouthOpenY: 0,
  })
  receive({...frame, level: 1, openingWeights: {a: 1}})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: -0.6,
    ParamMouthOpenY: 0.9,
  })
  receive({...frame, motion: {phase: 'hold', weight: 1}})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: -0.6,
    ParamMouthOpenY: 0,
  })
  for (const weight of [0.5, 0.25]) {
    receive({...frame, motion: {phase: 'release', weight}})
    draw()
    expect(player.patchParameterValues).toHaveBeenLastCalledWith({
      ParamMouthForm: -0.6 * weight,
      ParamMouthOpenY: 0,
    })
  }
  receive({level: 0, source: 'voice', widgetId: 'one'})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: 0,
    ParamMouthOpenY: 0,
  })
  receive({...frame, motion: {phase: 'prepare', weight: 0.5}, weights: {i: 1}})
  draw()
  receive({...frame, motion: {phase: 'hold', weight: 1}})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: 0.45,
    ParamMouthOpenY: 0,
  })
})
it('should apply only the configured input and release only its own override when disabled or rebound', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  const stop = vi.fn()
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return stop
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  const [settings, setSettings] = createSignal<PoffoLipSync>({source: 'voice'})
  const hook = renderHook(() =>
    useLipSync({
      options: settings,
      parameters: () => [{defaultValue: 0, id: 'mouth-a', maximum: 1, minimum: 0}],
      player: () => player as unknown as Player,
      widgetId: () => 'widget',
    }),
  )
  await Promise.resolve()
  receive({level: 0.8, shape: 'a', source: 'speech', widgetId: 'widget'})
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({'mouth-a': 0})
  receive({level: 0.5, shape: 'a', source: 'voice', widgetId: 'widget'})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({'mouth-a': 0.75})
  setSettings({...settings()})
  expect(stop).not.toHaveBeenCalled()
  expect(player.patchParameterValues).toHaveBeenCalledTimes(2)
  setSettings({source: 'off'})
  expect(player.clearParameterValues).toHaveBeenLastCalledWith(['mouth-a'])
  expect(stop).toHaveBeenCalledOnce()
  receive({level: 1, shape: 'a', source: 'voice', widgetId: 'widget'})
  expect(player.patchParameterValues).toHaveBeenCalledTimes(2)
  hook.cleanup()
})

it('should apply only the latest received pose per painted frame and ignore repeated levels', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return vi.fn(() => undefined)
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  renderHook(() =>
    useLipSync({
      options: () => ({source: 'voice'}),
      parameters: () => [{defaultValue: 0, id: 'mouth-a', maximum: 1, minimum: 0}],
      player: () => player as unknown as Player,
      widgetId: () => 'widget',
    }),
  )
  await Promise.resolve()
  for (const level of [0.2, 0.6, 0.5]) {
    receive({level, shape: 'a', source: 'voice', widgetId: 'widget'})
  }
  expect(player.patchParameterValues).toHaveBeenCalledOnce()
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({'mouth-a': 0.75})
  receive({level: 0.5, shape: 'a', source: 'voice', widgetId: 'widget'})
  draw()
  expect(player.patchParameterValues).toHaveBeenCalledTimes(2)
})

it('should switch independent vowels, reset the preceding pose and ignore legacy opening-only frames', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return vi.fn(() => undefined)
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  renderHook(() =>
    useLipSync({
      options: () => ({source: 'voice'}),
      parameters: () =>
        ['a', 'i', 'u', 'e', 'o'].map((shape) => ({
          defaultValue: 0,
          id: `mouth-${shape}`,
          maximum: 1,
          minimum: 0,
        })),
      player: () => player as unknown as Player,
      widgetId: () => 'widget',
    }),
  )
  await Promise.resolve()
  for (const shape of ['a', 'i', 'u', 'e', 'o'] as const) {
    receive({level: 1, shape, source: 'voice', widgetId: 'widget'})
    draw()
    expect(player.patchParameterValues).toHaveBeenLastCalledWith(
      Object.fromEntries(
        ['a', 'i', 'u', 'e', 'o'].map((value) => [`mouth-${value}`, value === shape ? 1 : 0]),
      ),
    )
  }
  receive({level: 1, source: 'voice', widgetId: 'widget'})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    'mouth-a': 0,
    'mouth-e': 0,
    'mouth-i': 0,
    'mouth-o': 0,
    'mouth-u': 0,
  })
})

it('should connect Ash open and form parameters automatically with the landing vowel poses', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return vi.fn(() => undefined)
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  const hook = renderHook(() =>
    useLipSync({
      options: () => ({source: 'voice'}),
      parameters: () => [
        {defaultValue: 0, id: 'ParamMouthOpenY', maximum: 1, minimum: 0},
        {defaultValue: 0, id: 'ParamMouthForm', maximum: 1, minimum: -1},
      ],
      player: () => player as unknown as Player,
      widgetId: () => 'ash',
    }),
  )
  await Promise.resolve()
  const poses = [
    {form: 0, open: 0.9, shape: 'a'},
    {form: 0.9, open: 0.55, shape: 'i'},
    {form: -0.8, open: 0.25, shape: 'u'},
    {form: 0.45, open: 0.65, shape: 'e'},
    {form: -0.6, open: 0.65, shape: 'o'},
    {form: 0, open: 0, shape: 'closed'},
  ] as const
  for (const pose of poses) {
    receive({level: 1, shape: pose.shape, source: 'voice', widgetId: 'ash'})
    draw()
    expect(player.patchParameterValues).toHaveBeenLastCalledWith({
      ParamMouthForm: pose.form,
      ParamMouthOpenY: pose.open,
    })
  }
  receive({level: 0, shape: 'o', source: 'voice', widgetId: 'ash'})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: 0,
    ParamMouthOpenY: 0,
  })
  hook.cleanup()
  expect(player.clearParameterValues).toHaveBeenCalledWith(['ParamMouthOpenY', 'ParamMouthForm'])
})

it('should blend the additional vowel parameter while keeping the automatic mouth pose', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return vi.fn(() => undefined)
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  const hook = renderHook(() =>
    useLipSync({
      options: () => ({
        gain: 3,
        shapes: {i: {additionalParameter: {amount: 1, parameterId: 'corner'}}},
        source: 'voice',
      }),
      parameters: () => [
        {defaultValue: 0, id: 'ParamMouthOpenY', maximum: 1, minimum: 0},
        {defaultValue: 0, id: 'ParamMouthForm', maximum: 1, minimum: -1},
        {defaultValue: 0, id: 'corner', maximum: 1, minimum: 0},
      ],
      player: () => player as unknown as Player,
      widgetId: () => 'ash',
    }),
  )
  await Promise.resolve()
  const frame = {level: 1, source: 'voice', widgetId: 'ash'} as const
  receive({...frame, weights: {a: 0.75, i: 0.25}})
  draw()
  expect(player.patchParameterValues.mock.lastCall?.[0]).toMatchObject({
    corner: 0.25,
    ParamMouthForm: 0.225,
  })
  expect(player.patchParameterValues.mock.lastCall?.[0].ParamMouthOpenY).toBeCloseTo(0.8125)

  receive({...frame, shape: 'a'})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    corner: 0,
    ParamMouthForm: 0,
    ParamMouthOpenY: 0.9,
  })
  hook.cleanup()
  expect(player.clearParameterValues).toHaveBeenCalledWith(
    expect.arrayContaining(['ParamMouthOpenY', 'ParamMouthForm', 'corner']),
  )
})

it('should blend acoustic poses while preserving manual connections and explicit disabled shapes', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return vi.fn(() => undefined)
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  const [options, setOptions] = createSignal<PoffoLipSync>({source: 'voice'})
  const hook = renderHook(() =>
    useLipSync({
      options,
      parameters: () => [
        {defaultValue: 0, id: 'ParamMouthOpenY', maximum: 1, minimum: 0},
        {defaultValue: 0, id: 'ParamMouthForm', maximum: 1, minimum: -1},
        {defaultValue: 0, id: 'manual-a', maximum: 1, minimum: 0},
      ],
      player: () => player as unknown as Player,
      widgetId: () => 'blend',
    }),
  )
  await Promise.resolve()
  const frame: LipSyncFrame = {
    level: 1,
    shape: 'a',
    source: 'voice',
    weights: {a: 0.5, o: 0.5},
    widgetId: 'blend',
  }
  receive(frame)
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: -0.3,
    ParamMouthOpenY: 0.775,
  })
  receive({...frame, openingWeights: {a: 0.5, o: 0.5}, weights: {a: 1}})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    ParamMouthForm: 0,
    ParamMouthOpenY: 0.775,
  })
  setOptions({shapes: {a: {parameterId: 'manual-a'}, o: {parameterId: null}}, source: 'voice'})
  await Promise.resolve()
  receive(frame)
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    'manual-a': 0.75,
    ParamMouthForm: 0,
    ParamMouthOpenY: 0,
  })
  setOptions({
    shapes: {e: {parameterId: 'manual-a'}, i: {parameterId: 'manual-a'}},
    source: 'voice',
  })
  await Promise.resolve()
  receive({...frame, shape: 'i', weights: {e: 0.5, i: 0.5}})
  draw()
  expect(player.patchParameterValues).toHaveBeenLastCalledWith({
    'manual-a': 1,
    ParamMouthForm: 0,
    ParamMouthOpenY: 0,
  })
  hook.cleanup()
})

it('should default Ash mouth movement to 1.5 while honoring explicit gain changes including zero', async () => {
  let receive: (frame: LipSyncFrame) => void = () => undefined
  vi.mocked(subscribeLocalLipSync).mockImplementation(async (_, callback) => {
    receive = callback
    return vi.fn(() => undefined)
  })
  const player = {clearParameterValues: vi.fn(), patchParameterValues: vi.fn()}
  const [settings, setSettings] = createSignal<PoffoLipSync>({source: 'voice'})
  renderHook(() =>
    useLipSync({
      options: settings,
      parameters: () => [
        {defaultValue: 0, id: 'ParamMouthOpenY', maximum: 1, minimum: 0},
        {defaultValue: 0, id: 'ParamMouthForm', maximum: 1, minimum: -1},
      ],
      player: () => player as unknown as Player,
      widgetId: () => 'ash',
    }),
  )
  for (const [gain, opening] of [
    [undefined, 0.54],
    [0, 0],
    [1, 0.36],
    [2, 0.72],
  ] as const) {
    setSettings({gain, source: 'voice'})
    // Rebinding must subscribe before the next frame reaches this mounted player.
    // oxlint-disable-next-line no-await-in-loop
    await Promise.resolve()
    receive({level: 0.4, shape: 'a', source: 'voice', widgetId: 'ash'})
    draw()
    const values = player.patchParameterValues.mock.lastCall?.[0]
    expect(values?.ParamMouthOpenY).toBeCloseTo(opening)
  }
})
