import {invoke} from '@tauri-apps/api/core'
import {createDemoDocument} from '@winter-love/puppet/player'
import {expect, it, vi} from 'vitest'
import {createNativeWidgetBackend} from '..'

vi.mock('@tauri-apps/api/core', () => ({invoke: vi.fn()}))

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
