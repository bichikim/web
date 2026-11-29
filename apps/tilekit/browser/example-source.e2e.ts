import {expect, test} from 'playwright/test'
import {enableDevUpdates} from './fixtures/dev.js'

for (const {example, script, blocks} of [
  {blocks: 4, example: 'lifecycle', script: 'lifecycle'},
  {blocks: 3, example: 'list', script: 'block'},
]) {
  test(`shows the built-in block component in the ${example} example source`, async ({page}) => {
    await page.goto(`/?example=${example}`)
    await expect(page.locator('#runtime-state')).toContainText(`블록 ${blocks} · 구독 ${blocks}`)
    await expect(page.locator('#error')).toBeHidden()
    await page.getByRole('button', {exact: true, name: 'Luau 코드'}).click()

    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.locator('#script-path')).toHaveText(`assets/${script}.luau`)
    const source = page.locator('#script-source')
    await expect(source).toContainText('engine.Block({')
    await expect(source).not.toContainText(/engine\.block(?:_component)?\(/u)
  })
}

test('refreshes the displayed Luau source through dev updates without navigating', async ({
  page,
}) => {
  await enableDevUpdates(page)
  const script = 'assets/lifecycle.luau'
  const marker = '-- revision from dev'
  let initial = true
  let updates = true
  let navigations = 0
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      navigations += 1
    }
  })
  await page.route(`**/${script}`, async (route) => {
    if (initial) {
      initial = false
      await route.continue()
      return
    }
    const response = await route.fetch()
    const body = `${await response.text()}\n${marker}\n`
    await route.fulfill({body, response})
  })
  await page.route('**/__tilekit_events?*', async (route) => {
    if (updates) {
      updates = false
      await route.fulfill({
        body: `data: ${JSON.stringify({kind: 'script', path: script})}\n\n`,
        contentType: 'text/event-stream',
      })
    } else {
      await route.fulfill({status: 204})
    }
  })
  await page.goto('/?example=lifecycle')
  await page.getByRole('button', {exact: true, name: 'Luau 코드'}).click()
  await expect(page.getByRole('dialog', {name: 'Luau 코드'})).toBeVisible()
  await expect(page.locator('#script-source')).toContainText(marker)
  await expect(page.getByRole('alert')).toBeHidden()
  expect(navigations).toBe(1)
})
