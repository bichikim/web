import {expect, test} from 'playwright/test'
import {createOcclusionDocument} from './fixtures/document'
import {openComparison} from './fixtures/page'
import type {} from './types'

test('should keep clothing over the leg when unrelated triangulated inputs change', async ({
  page,
}) => {
  await openComparison(page, createOcclusionDocument())
  const frames = await page.evaluate(async () => {
    const api = globalThis.rebuild
    const neutral = await api.render({'body-x': 0, 'body-y': 0})
    const intermediate = await api.render({'body-x': 0.02, 'body-y': 0.17})
    const returned = await api.render({'body-x': 0, 'body-y': 0})
    if (
      neutral.status !== 'rendered' ||
      intermediate.status !== 'rendered' ||
      returned.status !== 'rendered'
    ) {
      throw Error('Occlusion captures must complete')
    }
    return {intermediate: intermediate.data, neutral: neutral.data, returned: returned.data}
  })
  expect(frames.neutral?.startsWith('data:image/png;base64,')).toBe(true)
  expect(frames.intermediate).toBe(frames.neutral)
  expect(frames.returned).toBe(frames.neutral)
})
