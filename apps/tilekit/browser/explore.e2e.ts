import {expect, test} from 'playwright/test'

test('walks, stops at a wall, and talks to the NPC beside the player', async ({page}) => {
  await page.goto('/?example=explore')
  const status = page.locator('#example-state')
  await expect(status).toContainText('위치 (1, 2) · 걸음 0')
  await page.keyboard.press('Enter')
  await expect(status).toContainText('주변에 대화할 사람이 없어요.')

  await page.keyboard.press('ArrowLeft')
  await expect(status).toContainText('위치 (1, 2) · 걸음 0 · 길이 막혀 있어요.')

  const canvas = page.locator('#game')
  const before = await canvas.screenshot()
  await page.keyboard.press('ArrowRight')
  await expect(status).toHaveText('위치 (2, 2) · 걸음 1')
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false)

  await page.keyboard.press('ArrowUp')
  await expect(status).toHaveText('위치 (2, 1) · 걸음 2')
  await page.keyboard.press('Enter')
  await expect(status).toContainText('안내인: 마을에 온 걸 환영해요!')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Escape')
  await expect(status).toHaveText('위치 (2, 1) · 걸음 2')
  await expect(page.getByRole('alert')).toBeHidden()
})

test.describe('touch controls', () => {
  test.use({hasTouch: true, viewport: {height: 844, width: 390}})

  test('walks and interacts through the same controls on a narrow screen', async ({page}) => {
    await page.goto('/?example=explore')
    const status = page.locator('#example-state')
    await expect(status).toContainText('위치 (1, 2) · 걸음 0')

    await page.getByRole('button', {name: '오른쪽 이동'}).tap()
    await expect(status).toHaveText('위치 (2, 2) · 걸음 1')
    await page.getByRole('button', {name: '오른쪽 이동'}).tap()
    await expect(status).toContainText('위치 (2, 2) · 걸음 1 · 길이 막혀 있어요.')
    await page.getByRole('button', {name: '상호작용'}).tap()
    await expect(status).toContainText('안내인: 마을에 온 걸 환영해요!')
    await page.getByRole('button', {name: '취소'}).tap()
    await expect(status).toHaveText('위치 (2, 2) · 걸음 1')
    await page.getByRole('button', {name: '위로 이동'}).tap()
    await expect(status).toHaveText('위치 (2, 1) · 걸음 2')
    await page.getByRole('button', {name: '위로 이동'}).tap()
    await expect(status).toHaveText('위치 (2, 0) · 걸음 3')
    await page.getByRole('button', {name: '위로 이동'}).tap()
    await expect(status).toContainText('위치 (2, 0) · 걸음 3 · 길이 막혀 있어요.')
    expect((await page.locator('#game').boundingBox())?.width).toBeLessThan(390)
    await expect(page.getByRole('alert')).toBeHidden()
  })
})
