import {expect, test} from 'playwright/test'

test('starts the compiled game with every static asset hosted under the same subdirectory', async ({
  page,
}) => {
  const directory = '/preview'
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (!url.pathname.startsWith(`${directory}/`)) {
      await route.abort()
      return
    }
    url.pathname = url.pathname.slice(directory.length)
    await route.fulfill({response: await route.fetch({url: url.href})})
  })
  await page.goto(`${directory}/?example=frames`)
  const pair = page.getByRole('button', {name: '같은 프레임에 두 번 클릭'})
  await expect(pair).toBeEnabled({timeout: 6_000})
  await pair.click()
  await expect(page.locator('#frame-state')).toContainText('누적 입력 2 · flush 1')
  await expect(page.getByRole('alert')).toBeHidden()
})
