import {expect, test} from 'playwright/test'

test('switches a forwarded mover prop without rerunning the player or camera components', async ({
  page,
}) => {
  await page.goto('/?example=mover')
  const control = page.getByRole('button', {name: 'mover 교체'})
  const target = page.locator('#example-state')
  const scene = page.locator('#props-state')
  const runtime = page.locator('#runtime-state')
  const canvas = page.locator('#game')

  await expect(target).toHaveText('대상 A · 격자 (1, 1)')
  await expect(scene).toContainText('카메라 x 1.5')
  await expect(scene).toContainText('블록 x 1.0 z 1.0')
  await expect(runtime).toContainText('컴포넌트 실행 5 · 블록 4 · 구독 1')
  const before = await canvas.screenshot()

  await control.click()
  await expect(target).toHaveText('대상 B · 격자 (3, 2)')
  await expect(scene).toContainText('카메라 x 3.5')
  await expect(scene).toContainText('블록 x 3.0 z 2.0')
  await expect(runtime).toContainText('컴포넌트 실행 5 · 블록 4 · 구독 1')
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false)

  await control.click()
  await expect(target).toHaveText('대상 A · 격자 (1, 1)')
  await expect(scene).toContainText('카메라 x 1.5')
  await expect(scene).toContainText('블록 x 1.0 z 1.0')
  await expect(runtime).toContainText('컴포넌트 실행 5 · 블록 4 · 구독 1')
  await expect(page.getByRole('alert')).toBeHidden()
})
