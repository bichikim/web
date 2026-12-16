/** @vitest-environment node */
import {expect, test, vi} from 'vitest'
import type {NarrationFrame} from '../../../companion/reply-stream'
import {createFishVoiceStream} from '../fish-voice-stream'
import {openFishNarration} from '../live-voice'

vi.mock('../fish-voice-stream', () => ({createFishVoiceStream: vi.fn()}))

test('does not start a paid voice connection after the enclosing request deadline', async () => {
  const deadline = AbortSignal.abort(new DOMException('Voice window expired', 'TimeoutError'))
  const acquire = vi.fn(async () => null)
  const request = {deadline, emotions: [], userId: 'owner'}
  const open = openFishNarration(request, {
    clientAddress: '127.0.0.1',
    env: {COMPANION_FISH_KEY: 'test-fish-key', COMPANION_FISH_REFERENCE: 'AQID'},
    rateLimit: async () => true,
    voiceQueue: {acquire, read: vi.fn(), save: vi.fn()},
  })
  await expect(open?.(new AbortController().signal, vi.fn())).rejects.toBe(deadline.reason)
  expect(acquire).not.toHaveBeenCalled()
})

test.each([true, false])(
  'archives the exact PCM only when the voice stream completes with %s',
  async (complete) => {
    const frame = {pcm: 'AEA=', segment: 0, sequence: 0, type: 'voice'} satisfies NarrationFrame
    vi.mocked(createFishVoiceStream).mockImplementationOnce(
      (_config, _emotions, _signal, {publish}) => ({
        close: vi.fn(),
        async finish() {
          publish(frame)
          return complete
        },
        resumeSegment: () => undefined,
        update: vi.fn(),
      }),
    )
    const key = {
      characterId: 'ash',
      clipId: '3c7038bf-8e3f-4857-b951-56f18470eb34',
      generation: '00000000-0000-4000-8000-000000000000',
      userId: 'owner',
    }
    const lease = {
      key: {...key, speakerKey: 'fixture'},
      token: '01316589-beff-49a4-b871-030af5475b8e',
    }
    const save = vi.fn(async () => undefined)
    const release = vi.fn(async () => undefined)
    const narrator = openFishNarration(
      {archiveKey: Promise.resolve(key), emotions: [], userId: key.userId},
      {
        clientAddress: '127.0.0.1',
        env: {COMPANION_FISH_KEY: 'test-fish-key', COMPANION_FISH_REFERENCE: 'AQID'},
        rateLimit: async () => true,
        voiceArchive: {
          claim: vi.fn(async () => lease),
          read: vi.fn(),
          release,
          save,
          scope: vi.fn(),
        },
        voiceQueue: {
          acquire: async () => ({model: 's3-pro-free', release: async () => {}}),
          read: vi.fn(),
          save: vi.fn(),
        },
      },
    )
    const publish = vi.fn()
    const stream = await narrator?.(AbortSignal.timeout(500), publish)
    await expect(stream?.finish({text: '안녕하세요.'})).resolves.toBe(complete)
    expect(publish).toHaveBeenCalledExactlyOnceWith(frame)
    expect(save.mock.calls).toEqual(complete ? [[lease, [frame]]] : [])
    expect(release.mock.calls).toEqual(complete ? [] : [[lease]])
  },
)
