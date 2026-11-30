import {expect, test} from 'playwright/test'

test('keeps counters and state consistent across repeated same-frame pairs', async ({page}) => {
  await page.goto('/?example=frames')
  const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
  // 다음 입력은 앞 프레임의 반영 결과를 확인한 뒤 전달한다.
  /* oxlint-disable eslint/no-await-in-loop */
  for (let batch = 1; batch <= 20; batch += 1) {
    await expect(pair).toBeEnabled()
    await pair.click()
    await expect(page.locator('#frame-state')).toHaveText(
      `순서 1 → 2 · 입력 2 · 누적 입력 ${batch * 2} · flush ${batch} · memo +1 · effect +1`,
    )
  }
  /* oxlint-enable eslint/no-await-in-loop */
  await expect(page.locator('#memo-state')).toContainText('계산 21')
  await expect(page.locator('#effect-state')).toHaveText('effect 활성 1 · 실행 21 · cleanup 20')
  await expect(page.locator('#runtime-state')).toContainText('컴포넌트 실행 1 · 블록 1 · 구독 1')
  await expect(page.locator('#error')).toBeHidden()
})

test('coalesces overlapping preview pair requests before the next frame', async ({page}) => {
  await page.goto('/?example=frames')
  await expect(
    page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'}),
  ).toBeEnabled()
  await page.evaluate(async () => {
    const engine = await import(new URL('./engine/tilekit.js', location.href).href)
    engine.request_preview_click_pair()
    engine.request_preview_click_pair()
  })
  await expect(page.locator('#frame-state')).toHaveText(
    '순서 1 → 2 · 입력 2 · 누적 입력 2 · flush 1 · memo +1 · effect +1',
  )
  await expect(page.locator('#error')).toBeHidden()
})

test('cancels a pending pair when stop is requested before the next frame', async ({page}) => {
  await page.goto('/?example=frames')
  const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
  await expect(pair).toBeEnabled()
  await page.evaluate(async () => {
    const engine = await import(new URL('./engine/tilekit.js', location.href).href)
    engine.request_preview_click_pair()
    const stop = document.querySelector<HTMLButtonElement>('#stop')
    if (stop === null) {
      throw new Error('종료 버튼이 없습니다.')
    }
    stop.click()
  })
  await expect(page.getByRole('button', {exact: true, name: '종료됨'})).toBeVisible()
  await expect(page.locator('#frame-state')).toContainText('flush 0')
  await expect(pair).toBeDisabled()
  await expect(page.locator('#error')).toBeHidden()
})

test('keeps click order and computes memo and effect once for the final frame state', async ({
  page,
}) => {
  await page.goto('/?example=frames')
  const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
  await expect(pair).toBeEnabled()
  await expect(page.locator('#frame-state')).toContainText('flush 0')
  await expect(page.locator('#memo-state')).toContainText('계산 1')
  await pair.click()
  await expect(page.locator('#frame-state')).toHaveText(
    '순서 1 → 2 · 입력 2 · 누적 입력 2 · flush 1 · memo +1 · effect +1',
  )
  await expect(page.locator('#memo-state')).toContainText('계산 2')
  await expect(page.locator('#effect-state')).toHaveText('effect 활성 1 · 실행 2 · cleanup 1')
  await expect(pair).toBeEnabled()
  await pair.click()
  await expect(page.locator('#frame-state')).toHaveText(
    '순서 1 → 2 · 입력 2 · 누적 입력 4 · flush 2 · memo +1 · effect +1',
  )
  await expect(page.locator('#memo-state')).toContainText('계산 3')
  await expect(page.locator('#effect-state')).toHaveText('effect 활성 1 · 실행 3 · cleanup 2')
  await expect(page.locator('#runtime-state')).toContainText('컴포넌트 실행 1')
  await page.getByRole('button', {exact: true, name: 'Luau 코드'}).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.locator('#script-path')).toHaveText('assets/frames.luau')
  await expect(page.locator('#script-source')).toContainText('engine.Block({')
  await expect(page.locator('#script-source')).toContainText('on_click = function(event)')
  await page.getByRole('button', {exact: true, name: '닫기'}).click()
  await page.getByRole('button', {exact: true, name: '종료'}).click()
  await expect(page.getByRole('button', {exact: true, name: '종료됨'})).toBeVisible()
  await expect(pair).toBeDisabled()
  await expect(page.locator('#error')).toBeHidden()
})
