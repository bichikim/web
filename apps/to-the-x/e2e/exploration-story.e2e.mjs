import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {importSave, startJourney} from './session.mjs'

const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({viewport: {height: 844, width: 390}})
  await startJourney(page)
  const {state, story} = await page.evaluate(async () => {
    const {explorationFixture} = await import('/src/game/__tests__/fixtures/exploration.ts')
    return explorationFixture()
  })
  const response = Promise.withResolvers()
  const pause = Promise.withResolvers()
  const pauseRequested = Promise.withResolvers()
  let generations = 0
  await page.route('**/api/game/exploration/story', async (route) => {
    generations += 1
    await response.promise
    await route.fulfill({json: {model: 'test', ok: true, story}})
  })
  await page.route('**/api/game/journey', async (route) => {
    if (
      route.request().method() === 'POST' &&
      route.request().postDataJSON()?.action?.kind === 'clock'
    ) {
      pauseRequested.resolve()
      await pause.promise
    }
    await route.continue()
  })
  await importSave(page, state)
  await expect.poll(() => generations).toBe(1)
  await page.getByRole('button', {exact: true, name: '일시정지'}).click()
  await Promise.race([
    pauseRequested.promise,
    new Promise((_resolve, reject) => {
      AbortSignal.timeout(5_000).addEventListener('abort', () =>
        reject(new Error('Pause not sent')),
      )
    }),
  ])
  const delivered = page.waitForResponse('**/api/game/exploration/story')
  response.resolve()
  await (await delivered).finished()
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      }),
  )
  pause.resolve()
  await expect(page.getByRole('button', {exact: true, name: '재생'})).toBeEnabled()
  await page.getByRole('button', {exact: true, name: '조우'}).click()
  await expect(
    page.getByRole('dialog', {name: '항해 중 조우'}).getByText(story.title),
  ).toBeVisible()
  assert.equal(generations, 1)
  console.log(
    'PASS: a story delivered during a pending pause is displayed without another generation',
  )
} finally {
  await browser.close()
}
