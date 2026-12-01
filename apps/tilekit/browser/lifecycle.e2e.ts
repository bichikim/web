import {expect, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'

test('reports on_mount registration from a click instead of silently dropping the callback', async ({
  page,
}) => {
  await page.route('**/assets/frames.luau', (route) =>
    route.fulfill({path: fileURLToPath(new URL('./fixtures/registration.luau', import.meta.url))}),
  )
  await page.goto('/?example=frames')
  const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
  await expect(pair).toBeEnabled()
  await pair.click()
  await expect(page.locator('#error')).toContainText('on_mount')
})

test('removes a mount owned by a placement in the same frame as its parent despawn', async ({
  page,
}) => {
  await page.route('**/assets/frames.luau', (route) =>
    route.fulfill({path: fileURLToPath(new URL('./fixtures/placement.luau', import.meta.url))}),
  )
  await page.goto('/?example=frames')
  const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
  await expect(page.locator('#runtime-state')).toContainText('블록 3')
  await pair.click()
  await expect(page.locator('#runtime-state')).toContainText('블록 2 · 구독 1')
  await expect(page.locator('#runtime-state')).toContainText('배치 1/2')
  await expect(page.locator('#error')).toBeHidden()
})

for (const fixture of ['mount', 'spawn']) {
  test(`cancels pending ${fixture} hooks after unmount without stopping the game`, async ({
    page,
  }) => {
    await page.route('**/assets/frames.luau', (route) =>
      route.fulfill({path: fileURLToPath(new URL(`./fixtures/${fixture}.luau`, import.meta.url))}),
    )
    await page.goto('/?example=frames')
    const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
    await expect(pair).toBeEnabled()
    await pair.click()
    await expect(page.locator('#frame-state')).toContainText('flush 1')
    await expect(page.locator('#runtime-state')).toContainText('블록 1 · 구독 1')
    await expect(page.locator('#error')).toBeHidden()
    await expect(pair).toBeEnabled()
  })
}
