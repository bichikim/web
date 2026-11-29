import {fileURLToPath} from 'node:url'
import {expect, test} from 'playwright/test'

test('receives GLB playback start and natural completion for blocks and child meshes', async ({
  page,
}) => {
  await page.route('**/assets/maps.luau', (route) =>
    route.fulfill({
      path: fileURLToPath(new URL('./fixtures/animation-events.luau', import.meta.url)),
    }),
  )
  await page.goto('/?example=maps')
  const state = page.locator('#example-state')
  await expect(state).toHaveText('취소 0 · 블록 0/0 · Mesh 0/0')
  await page.keyboard.press('ArrowLeft')
  await expect(state).toHaveText('취소 1 · 블록 0/0 · Mesh 0/0')
  await page.keyboard.press('Enter')
  await expect(state).toHaveText('취소 1 · 블록 1/1 · Mesh 1/1')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toBeHidden()
})
