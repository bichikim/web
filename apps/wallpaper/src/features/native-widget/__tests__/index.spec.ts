import {invoke} from '@tauri-apps/api/core'
import type {NativePlayerSurface} from '@winter-love/puppet/native'
import {createDemoDocument} from '@winter-love/puppet/player'
import {afterEach, expect, it, vi} from 'vitest'
import {createNativeWidgetBackend} from '..'

vi.mock('@tauri-apps/api/core', () => ({invoke: vi.fn()}))

afterEach(() => vi.mocked(invoke).mockReset())

const encodeReply = (value: object, ranges: number[] = []) => {
  const text = new TextEncoder().encode(JSON.stringify(value))
  const numeric = Math.ceil((20 + text.length) / 8) * 8
  const bytes = new ArrayBuffer(numeric + ranges.length * 4)
  const header = new DataView(bytes)
  header.setUint32(0, text.length, true)
  header.setUint32(8, ranges.length, true)
  new Uint8Array(bytes, 20, text.length).set(text)
  new Uint32Array(bytes, numeric).set(ranges)
  return bytes
}

const produced = (id: number, ranges: number[]) =>
  encodeReply(
    {frame: {computed: {frame: {}}, kind: 'frame', state: {}}, id, kind: 'produced'},
    ranges,
  )

const produce = (id: number): Parameters<NativePlayerSurface['playback']>[0] => ({
  id,
  kind: 'produce',
  request: {buffer: new ArrayBuffer(16), deltaTime: 0.016, generation: 0, time: 16},
})

const target = {height: 1, view: [1, 1, 0, 0], width: 1} as const

it.each([
  {deferGeometry: false, kind: 'metal'},
  {deferGeometry: true, kind: 'dx12'},
] as const)(
  'should initialize $kind with its mesh calculation mode',
  async ({deferGeometry, kind}) => {
    const initialized = {bytes: 0, id: 1, kind: 'initialized'}
    const encoded = new TextEncoder().encode(JSON.stringify(initialized))
    const reply = new Uint8Array(20 + encoded.length)
    new DataView(reply.buffer).setUint32(0, encoded.length, true)
    reply.set(encoded, 20)
    vi.mocked(invoke)
      .mockResolvedValueOnce(kind)
      .mockResolvedValueOnce('surface')
      .mockResolvedValueOnce(reply.buffer)

    const backend = await createNativeWidgetBackend()
    const surface = await backend!.open({height: 1, metadata: '{}', textures: [], width: 1})
    const result = await surface.playback({
      audio: new Map(),
      document: createDemoDocument(),
      id: 1,
      kind: 'initialize',
    })
    const packet = vi.mocked(invoke).mock.lastCall?.[1]
    expect(packet).toBeInstanceOf(ArrayBuffer)
    const buffer = packet as ArrayBuffer
    const headerLength = new DataView(buffer).getUint32(0, true)
    const request = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4 + headerLength)))
    expect(request).toMatchObject({deferGeometry, kind: 'initialize'})
    expect(result).toEqual(initialized)
  },
)

it('should keep the current geometry base when playback overlaps a surface reinitialization', async () => {
  const previous = Promise.withResolvers<ArrayBuffer>()
  const initialize = vi.fn(() => encodeReply({bytes: 16, id: 1, kind: 'initialized'}))
  vi.mocked(invoke)
    .mockResolvedValueOnce('metal')
    .mockResolvedValueOnce('surface')
    .mockImplementationOnce(() => previous.promise)
    .mockImplementationOnce(async () => initialize())
    .mockResolvedValueOnce(produced(2, [0, 4, 20, 21, 24, 25]))
    .mockResolvedValueOnce(produced(3, [2, 2, 22, 23]))
  const backend = await createNativeWidgetBackend()
  const surface = await backend!.open({height: 1, metadata: '{}', textures: [], width: 1})
  const olderFrame = surface.playback(produce(99), target)
  const newSession = surface.playback({
    audio: new Map(),
    document: createDemoDocument(),
    id: 1,
    kind: 'initialize',
  })
  const firstFrame = newSession.then(() => surface.playback(produce(2), target))
  if (initialize.mock.calls.length > 0) {
    // A newer reply can be delivered while the earlier callback is still pending.
    await firstFrame
  }
  previous.resolve(produced(99, [0, 4, 10, 11, 14, 15]))
  await Promise.all([olderFrame, firstFrame])

  const result = await surface.playback(produce(3), target)
  if (result.kind !== 'produced' || result.frame.kind !== 'frame') {
    throw new Error('Expected the current playback frame')
  }
  expect([...new Uint32Array(result.frame.computed.vertices.buffer)]).toEqual([20, 21, 22, 23])
})

it('should allow reinitialization after a pending playback request fails', async () => {
  const previous = Promise.withResolvers<ArrayBuffer>()
  const initialized = {bytes: 16, id: 1, kind: 'initialized'}
  vi.mocked(invoke)
    .mockResolvedValueOnce('metal')
    .mockResolvedValueOnce('surface')
    .mockImplementationOnce(() => previous.promise)
    .mockResolvedValueOnce(encodeReply(initialized))
  const backend = await createNativeWidgetBackend()
  const surface = await backend!.open({height: 1, metadata: '{}', textures: [], width: 1})
  const failed = surface.playback(produce(99), target)
  const restarted = surface.playback({
    audio: new Map(),
    document: createDemoDocument(),
    id: 1,
    kind: 'initialize',
  })
  const failure = new Error('Playback failed')
  previous.reject(failure)
  return expect(Promise.allSettled([failed, restarted])).resolves.toEqual([
    {reason: failure, status: 'rejected'},
    {status: 'fulfilled', value: initialized},
  ])
})
