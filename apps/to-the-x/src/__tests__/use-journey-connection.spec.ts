/** @vitest-environment jsdom */
import {createRoot, createSignal} from 'solid-js'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {JOURNEY_PATH} from '../game/journey-contract'
import {useJourneyConnection} from '../use-journey-connection'

afterEach(() => vi.unstubAllGlobals())

describe('useJourneyConnection', () => {
  it('should poll from the received revision before the snapshot signal settles', async () => {
    const secondRequest = Promise.withResolvers<string>()
    const fetchJourney = vi.fn((path: string) => {
      if (path === JOURNEY_PATH && fetchJourney.mock.calls.length === 1) {
        return Promise.resolve(Response.json({snapshot: {revision: 7}}))
      }
      secondRequest.resolve(path)
      return new Promise<Response>(() => {})
    })
    vi.stubGlobal('fetch', fetchJourney)
    const {dispose, watch} = createRoot((dispose) => {
      const [revision, setRevision] = createSignal(2)
      const watch = useJourneyConnection({
        onError: vi.fn(),
        receive: (snapshot) => setRevision(snapshot.revision),
        revision,
      })
      return {dispose, watch}
    })
    try {
      watch('test-journey')
      await expect(secondRequest.promise).resolves.toBe(`${JOURNEY_PATH}?after=7`)
    } finally {
      dispose()
    }
  })
})
