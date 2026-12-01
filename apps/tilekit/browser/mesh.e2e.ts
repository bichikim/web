import {expect, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'

test('clicking a rendered mesh animates the block parts and swaps geometry', async ({page}) => {
  await page.goto('/?example=mesh')
  const state = page.locator('#props-state')
  const runtime = page.locator('#runtime-state')
  const canvas = page.locator('#game')
  await expect(state).toContainText('메시 3')
  await expect(state).toContainText('상자 x 0.50 · 회전 z 0° · 배율 x 1.00')
  await expect(runtime).toContainText('컴포넌트 실행 1 · 블록 1 · 구독 1')
  const before = await canvas.screenshot()

  const hit = {x: 480, y: 300}
  await canvas.hover({position: hit})
  // Bevy가 포인터 진입을 처리한 뒤 클릭을 전달한다.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  await canvas.click({position: hit})
  await expect(state).toContainText('상자 x 1.50 · 회전 z 30° · 배율 x 1.65')
  await expect(state).toContainText('구 x -0.10')
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false)
  await expect(runtime).toContainText('컴포넌트 실행 1 · 블록 1 · 구독 1')

  await page.getByRole('button', {exact: true, name: '애니메이션 전환'}).click()
  await expect(state).toContainText('상자 x 0.50 · 회전 z 0° · 배율 x 1.00 / 상자 x 0.50')
  await expect(page.locator('#error')).toBeHidden()

  await page.getByRole('button', {exact: true, name: 'Luau 코드'}).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  const source = page.locator('#script-source')
  await expect(source).toContainText('engine.Mesh({')
  await expect(source).toContainText('engine.create_tween(0)')
})

test('renders the restored mesh when a placement hook replaces its block in one frame', async ({
  page,
}) => {
  await page.route('**/assets/mesh.luau', (route) =>
    route.fulfill({
      path: fileURLToPath(new URL('./fixtures/mesh-replacement.luau', import.meta.url)),
    }),
  )
  await page.goto('/?example=mesh')
  const state = page.locator('#props-state')
  const runtime = page.locator('#runtime-state')
  await expect(state).toContainText('메시 1 · 상자 x 0.50')
  await expect(runtime).toContainText('배치 2/3')
  await page.getByRole('button', {exact: true, name: '애니메이션 전환'}).click()
  await expect(state).toContainText('메시 1 · 상자 x 1.50')
  await expect(runtime).toContainText('배치 3/3')
  await expect(page.locator('#error')).toBeHidden()
})

test('picks the stretched corner of a rotated mesh in a scaled group', async ({page}) => {
  await page.route('**/assets/mesh.luau', (route) =>
    route.fulfill({path: fileURLToPath(new URL('./fixtures/grouped-mesh.luau', import.meta.url))}),
  )
  await page.goto('/?example=mesh')
  const state = page.locator('#props-state')
  const canvas = page.locator('#game')
  await expect(state).toContainText('메시 1 · 상자 x 0.00')
  // 정면 카메라 기준으로 비균일 배율이 적용된 오른쪽 꼭짓점 안쪽이다.
  const hit = {x: 645, y: 300}
  await canvas.hover({position: hit})
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  await canvas.click({position: hit})
  await expect(state).toContainText('메시 1 · 상자 x 2.00')
  await expect(page.locator('#error')).toBeHidden()
})

test('picks a distant mesh at the exact origin resolved by its rotated groups', async ({page}) => {
  await page.route('**/assets/mesh.luau', (route) =>
    route.fulfill({path: fileURLToPath(new URL('./fixtures/distant-mesh.luau', import.meta.url))}),
  )
  await page.goto('/?example=mesh')
  const state = page.locator('#props-state')
  const canvas = page.locator('#game')
  await expect(state).toContainText('메시 1 · 상자 x 0.00')
  const hit = {x: 480, y: 300}
  await canvas.hover({position: hit})
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  await canvas.click({position: hit})
  await expect(state).toContainText('메시 1 · 상자 x 0.30')
  await expect(page.locator('#error')).toBeHidden()
})
