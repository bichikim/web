import {expect, test} from 'playwright/test'
import {openComparison} from './fixtures/page'
import type {} from './types'

test('should settle superseded captures and render the latest exact pose', async ({page}) => {
  await openComparison(page)
  await page.evaluate(() => {
    globalThis.comparisonResults = []
    globalThis.flushGate = {armed: true, blocked: false}
    const first = globalThis.rebuild.render({'body-x': -10}, false)
    first.then((result) => globalThis.comparisonResults.push(result))
  })
  await page.waitForFunction(() => globalThis.flushGate?.blocked)
  await page.evaluate(() =>
    globalThis.rebuild
      .render({'body-x': 10}, false)
      .then((result) => globalThis.comparisonResults.push(result)),
  )
  await expect.poll(() => page.evaluate(() => globalThis.comparisonResults.length)).toBe(2)
  const results = await page.evaluate(() => globalThis.comparisonResults)
  expect(results).toContainEqual({status: 'superseded'})
  expect(
    results
      .find((result) => result.status === 'rendered')
      ?.values?.map((values) => values['body-x']),
  ).toEqual([10, 10, 10])
  await page.evaluate(() => globalThis.flushGate?.release?.())
})

test('should capture an unchanged idle pose more than once', async ({page}) => {
  await openComparison(page)
  await page.evaluate(() => {
    globalThis.comparisonResults = []
    globalThis.rebuild
      .render({'body-x': 4}, false)
      .then(() => globalThis.rebuild.render({'body-x': 4}, false))
      .then((result) => globalThis.comparisonResults.push(result))
  })
  await expect.poll(() => page.evaluate(() => globalThis.comparisonResults.length)).toBe(1)
  expect(
    await page.evaluate(() =>
      globalThis.comparisonResults[0]?.status === 'rendered'
        ? globalThis.comparisonResults[0].values.map((values) => values['body-x'])
        : undefined,
    ),
  ).toEqual([4, 4, 4])
})

test('should retain the latest physics choice when an older preparation finishes late', async ({
  page,
}) => {
  await openComparison(page)
  await page.evaluate(() => {
    globalThis.preparationGate = {armed: true, blocked: false, calls: 0}
    globalThis.modeResults = []
    globalThis.rebuild.setPhysics(true).then((result) => globalThis.modeResults.push(result))
  })
  await page.waitForFunction(() => globalThis.preparationGate?.blocked)
  await page.evaluate(() =>
    globalThis.rebuild.setPhysics(false).then((result) => globalThis.modeResults.push(result)),
  )
  await page.evaluate(() => globalThis.preparationGate?.release?.())
  await expect.poll(() => page.evaluate(() => globalThis.modeResults.length)).toBe(2)
  await expect(page.getByRole('checkbox', {exact: true, name: '실제 물리'})).not.toBeChecked()
  expect(
    await page.evaluate(() =>
      globalThis.rebuild.entries.map((entry) => entry.prepared.physics === undefined),
    ),
  ).toEqual([true, true, true])
  await expect
    .poll(() => page.evaluate(() => globalThis.rebuild.buffering().map((entry) => entry.status)))
    .toEqual(['idle', 'idle', 'idle'])
})

test('should animate actual Worker physics and accept UI input after stopping', async ({page}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openComparison(page)
  await page.getByRole('checkbox', {exact: true, name: '실제 물리'}).check()
  await expect
    .poll(() => page.evaluate(() => globalThis.rebuild.buffering().map((entry) => entry.status)))
    .toEqual(['active', 'active', 'active'])
  await page.getByRole('button', {exact: true, name: '연속 비교'}).click()
  await page.waitForFunction(() =>
    globalThis.rebuild.entries.every(
      (entry) => Math.abs(entry.player.getParameterValues()['cloth-sway'] ?? 0) > 0,
    ),
  )
  await page.getByRole('button', {exact: true, name: '정지'}).click()
  await page.getByRole('checkbox', {exact: true, name: '실제 물리'}).uncheck()
  await page.getByRole('slider', {exact: true, name: '입력 값'}).fill('7')
  await page.waitForFunction(() =>
    globalThis.rebuild.entries.every((entry) => entry.player.getParameterValues()['body-x'] === 7),
  )
  await page.getByRole('button', {exact: true, name: '중립'}).click()
  await page.waitForFunction(() =>
    globalThis.rebuild.entries.every((entry) => entry.player.getParameterValues()['body-x'] === 0),
  )
  expect(errors).toEqual([])
})

test('should keep playback controls in place when the displayed parameter gains a sign', async ({
  page,
}) => {
  await openComparison(page)
  await page.evaluate(() => globalThis.rebuild.render({'body-x': 0}, false))
  const play = page.getByRole('button', {exact: true, name: '연속 비교'})
  const neutral = await play.boundingBox()
  await page.evaluate(() => globalThis.rebuild.render({'body-x': -10}, false))
  const rotated = await play.boundingBox()
  expect(rotated?.x).toBe(neutral?.x)
})

test('should bound duplicate preparation when physics choices arrive in a burst', async ({
  page,
}) => {
  await openComparison(page)
  await page.evaluate(() => {
    globalThis.preparationGate = {armed: true, blocked: false, calls: 0}
    globalThis.modeResults = []
    const requests = Array.from({length: 20}, (_, index) => index % 2 === 0).map((enabled) =>
      globalThis.rebuild.setPhysics(enabled),
    )
    requests.forEach((request) => request.then((result) => globalThis.modeResults.push(result)))
  })
  await page.waitForFunction(() => globalThis.preparationGate?.blocked)
  expect(await page.evaluate(() => globalThis.preparationGate?.calls)).toBeLessThanOrEqual(1)
  await page.evaluate(() => globalThis.preparationGate?.release?.())
  await expect.poll(() => page.evaluate(() => globalThis.modeResults.length)).toBe(20)
  expect(
    await page.evaluate(() =>
      globalThis.rebuild.entries.every((entry) => entry.prepared.physics === undefined),
    ),
  ).toBe(true)
})

test('should recover a capture after an input flush rejects', async ({page}) => {
  await openComparison(page)
  const error = await page.evaluate(async () => {
    globalThis.flushGate = {armed: false, blocked: false, failNext: true}
    try {
      await globalThis.rebuild.render({'body-x': 3}, false)
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause)
    }
    return undefined
  })
  expect(error).toBe('Controlled flush failure')
  const frame = await page.evaluate(() => globalThis.rebuild.render({'body-x': 8}, false))
  if (frame.status !== 'rendered') {
    throw Error('Capture was superseded')
  }
  expect(frame.values?.map((values) => values['body-x'])).toEqual([8, 8, 8])
})

test('should keep the last mode after a preparation failure and allow retry', async ({page}) => {
  await openComparison(page)
  const error = await page.evaluate(async () => {
    globalThis.preparationGate = {armed: true, blocked: false, calls: 0, failNext: true}
    try {
      await globalThis.rebuild.setPhysics(true)
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause)
    }
    return undefined
  })
  expect(error).toBe('Controlled preparation failure')
  await expect(page.getByRole('checkbox', {exact: true, name: '실제 물리'})).not.toBeChecked()
  expect(
    await page.evaluate(() =>
      globalThis.rebuild.entries.every((entry) => entry.prepared.physics === undefined),
    ),
  ).toBe(true)
  await page.evaluate(async () => {
    globalThis.preparationGate = undefined
    await globalThis.rebuild.setPhysics(true)
  })
  await expect
    .poll(() => page.evaluate(() => globalThis.rebuild.buffering().map((entry) => entry.status)))
    .toEqual(['active', 'active', 'active'])
})
