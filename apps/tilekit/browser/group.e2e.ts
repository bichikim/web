import {expect, test} from 'playwright/test'

test('translates grouped blocks and rotates only the model without rerunning the root', async ({
  page,
}) => {
  await page.goto('/?example=group')
  const change = page.getByRole('button', {exact: true, name: 'props 변경'})
  const state = page.locator('#props-state')
  const runtime = page.locator('#runtime-state')
  await expect(change).toBeEnabled()
  await expect(state).toContainText('블록 x 0.0 z 0.0')
  await expect(state).toContainText('회전 y 0°')
  await expect(state).toContainText('카메라 x 5.0')
  const before = await page.locator('#game').screenshot()
  await change.click()
  await expect(state).toContainText('블록 x 2.0 z 0.0')
  await expect(state).toContainText('회전 y 90°')
  await expect(state).toContainText('카메라 x 7.5')
  await expect
    .poll(async () => (await page.locator('#game').screenshot()).equals(before))
    .toBe(false)
  await expect(runtime).toContainText('컴포넌트 실행 1 · 블록 2 · 구독 1')
  await change.click()
  await expect(state).toContainText('블록 x 0.0 z 0.0')
  await expect(state).toContainText('회전 y 0°')
  await expect(runtime).toContainText('컴포넌트 실행 1 · 블록 2 · 구독 1')
  await expect(page.locator('#error')).toBeHidden()
})
