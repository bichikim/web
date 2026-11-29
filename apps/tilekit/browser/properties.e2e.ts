import {expect, test} from 'playwright/test'

test('updates model, light and camera props without rerunning components', async ({page}) => {
  await page.goto('/?example=properties')
  const change = page.getByRole('button', {exact: true, name: 'props 변경'})
  const state = page.locator('#props-state')
  await expect(change).toBeEnabled()
  await expect(state).toHaveText(
    '모델 1 · 오프셋 x 0.5 · 회전 y 0° · 배율 x 1.0 · 밝기 1000000 · 카메라 x 4.0 · FOV 45° · 조명 1 · 카메라 1 · 블록 x 0.0 z 0.0',
  )
  const before = await page.locator('#game').screenshot()
  await change.click()
  await expect(state).toHaveText(
    '모델 2 · 오프셋 x 1.0 · 회전 y 45° · 배율 x 1.5 · 밝기 3000000 · 카메라 x 6.0 · FOV 60° · 조명 1 · 카메라 1 · 블록 x 0.0 z 0.0',
  )
  await expect
    .poll(async () => (await page.locator('#game').screenshot()).equals(before))
    .toBe(false)
  await expect(page.locator('#runtime-state')).toContainText('컴포넌트 실행 4 · 블록 1 · 구독 1')
  await change.click()
  await expect(state).toHaveText(
    '모델 1 · 오프셋 x -0.5 · 회전 y 90° · 배율 x 0.5 · 밝기 500000 · 카메라 x -4.0 · FOV 40° · 조명 1 · 카메라 1 · 블록 x 0.0 z 0.0',
  )
  await change.click()
  await expect(state).toContainText('회전 y 0°')
  await expect(page.locator('#runtime-state')).toContainText('컴포넌트 실행 4 · 블록 1 · 구독 1')
  await expect(page.locator('#error')).toBeHidden()
  await page.getByRole('button', {exact: true, name: 'Luau 코드'}).click()
  await expect(page.locator('#script-source')).toContainText('engine.PointLight')
  await expect(page.locator('#script-source')).toContainText('engine.Camera')
  await page.getByRole('button', {exact: true, name: '닫기'}).click()
  await page.getByRole('button', {exact: true, name: '종료'}).click()
  await expect(page.getByRole('button', {exact: true, name: '종료됨'})).toBeVisible()
  await expect(change).toBeDisabled()
})
