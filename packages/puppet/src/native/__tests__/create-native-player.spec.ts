/** @vitest-environment jsdom */
import {createNativePlayer, type NativePlayerSurface} from '@winter-love/puppet/native'
import {
  createEmptyDocument,
  flushPlayerInputs,
  type PlayerViewCamera,
  preparePuppetDocument,
} from '@winter-love/puppet/player'
import {expect, test, vi} from 'vitest'

test.each(['metal', 'dx12'] as const)(
  'should present and close the %s surface using a document prepared by the web entry point',
  async (kind) => {
    const prepared = await preparePuppetDocument({document: createEmptyDocument()})
    expect(prepared.ok).toBe(true)
    if (!prepared.ok) {
      throw new Error('Test document could not be prepared')
    }
    const surface: NativePlayerSurface = {
      close: vi.fn(),
      playback: vi.fn(),
      present: vi.fn(async () => new Uint8Array(0)),
      readAlpha: vi.fn(),
      release: vi.fn(),
    }
    let camera: PlayerViewCamera = {relativeTo: 'fit', x: 0, y: 0, zoom: 1}
    const open = vi.fn(async () => {
      camera = {...camera, zoom: 2}
      return surface
    })
    const player = await createNativePlayer({
      canvas: document.createElement('canvas'),
      document: prepared.document,
      initialViewCamera: () => camera,
      nativeBackend: {kind, open},
    })
    try {
      player.redraw()
      await expect(flushPlayerInputs(player)).resolves.toBe('applied')
      expect(player.getRenderingInfo().nativeSurface).toBe(kind)
      expect(open).toHaveBeenCalledOnce()
      const {height, width} = prepared.document.viewport
      expect(surface.present).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({view: [4 / width, -4 / height, -2, 2]}),
      )
    } finally {
      player.destroy()
    }
    expect(surface.close).toHaveBeenCalledOnce()
  },
)
