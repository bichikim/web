import {expect, it} from 'vitest'
import {createJourneyPresence} from '../journey-presence'

it('should count only the union of live watch windows and exclude the time between visits', () => {
  const presence = createJourneyPresence()
  const first = new AbortController()
  const second = new AbortController()
  expect(presence.elapsed('journey', 1000)).toBe(0)
  presence.join('journey', first, 1000, 2000)
  expect(presence.elapsed('journey', 1250)).toBe(250)
  presence.join('journey', second, 1250, 2250)
  expect(presence.elapsed('journey', 1500)).toBe(250)
  presence.leave('journey', first)
  expect(presence.elapsed('journey', 1750)).toBe(250)
  presence.leave('journey', second)
  expect(presence.elapsed('journey', 600_000)).toBe(0)
  presence.join('journey', first, 600_000, 601_000)
  expect(presence.elapsed('journey', 602_000)).toBe(1000)
})
