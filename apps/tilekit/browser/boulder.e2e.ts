import {expect, test} from 'playwright/test'

test('stops a fast boulder at the wall and a slow boulder between grid cells', async ({page}) => {
  await page.goto('/?example=boulder')
  const control = page.getByRole('button', {name: '바위 놓기 / 초기화'})
  const state = page.locator('#example-state')
  const blueOrigin = '파랑 준비 · 위치 (0.00, 3.00, 0)'
  const orangeOrigin = '주황 준비 · 위치 (0.00, 3.00, 2)'
  await expect(state).toContainText(blueOrigin)
  await expect(state).toContainText(orangeOrigin)
  await expect(page.getByRole('checkbox', {name: '점유 셀 (노랑)'})).toBeChecked()

  await state.evaluate((output) => {
    const observe = new MutationObserver(() => {
      const blueHeight = output.textContent?.match(
        /^파랑 낙하 중 · 위치 \(0\.00, (\d+\.\d+), 0\)/u,
      )?.[1]
      if (blueHeight && Number(blueHeight) % 1 !== 0) {
        output.setAttribute('data-fractional-fall', 'true')
        observe.disconnect()
      }
    })
    observe.observe(output, {childList: true})
  })

  await control.click()
  await expect(state).toContainText(
    '파랑 벽에 닿아 멈춤 · 위치 (4.00, 0.00, 0) · 회전 -458° · 속도 0.00칸/초 · 정지 이벤트 1회',
  )
  await expect(state).toContainText(
    '주황 마찰로 멈춤 · 위치 (0.50, 0.00, 2) · 회전 -57° · 속도 0.00칸/초 · 정지 이벤트 1회',
  )
  await expect(state).toHaveAttribute('data-fractional-fall', 'true')

  await control.click()
  await expect(state).toContainText(blueOrigin)
  await expect(state).toContainText(orangeOrigin)
  await expect(state).not.toContainText('정지 이벤트')
  await expect(page.getByRole('alert')).toBeHidden()
})
