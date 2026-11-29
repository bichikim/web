import {expect, test} from 'playwright/test'

test('rejects duplicate startup without replacing the running session or breaking stop', async ({
  page,
}) => {
  await page.goto('/?example=frames')
  const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
  await expect(pair).toBeEnabled()
  const duplicate = await page.evaluate(async () => {
    const engine = await import(new URL('./engine/tilekit.js', location.href).href)
    try {
      engine.start_preview('return function() end')
      return ''
    } catch (error) {
      return String(error)
    }
  })
  await expect(duplicate).toContain('이미 시작')
  await pair.click()
  await expect(page.locator('#frame-state')).toContainText('누적 입력 2 · flush 1')
  await page.getByRole('button', {exact: true, name: '종료'}).click()
  await expect(page.getByRole('button', {exact: true, name: '종료됨'})).toBeVisible()
  const restart = await page.evaluate(async () => {
    const engine = await import(new URL('./engine/tilekit.js', location.href).href)
    try {
      engine.start_preview('return function() end')
      return ''
    } catch (error) {
      return String(error)
    }
  })
  await expect(restart).toContain('이미 시작')
  await expect(page.locator('#error')).toBeHidden()
})
