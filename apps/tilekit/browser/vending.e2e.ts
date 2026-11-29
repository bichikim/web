import {expect, test} from 'playwright/test'

test('walks through multiple cells from a single held direction and stops on release', async ({
  page,
}) => {
  const modelPath = '**/models/polyfork/ox.glb'
  let releaseModel: (() => void) | undefined
  const modelReady = new Promise<void>((resolve) => {
    releaseModel = resolve
  })
  await page.route(modelPath, async (route) => {
    await modelReady
    await route.continue()
  })
  const modelRequest = page.waitForRequest(modelPath)
  await page.goto('/?example=vending')
  const state = page.locator('#example-state')
  try {
    await expect(state).toHaveText('위치 (1, 2) · 물 0')
    await modelRequest
    await page.keyboard.down('ArrowUp')
    const states = await page.evaluate(
      () =>
        new Promise<(string | null | undefined)[]>((resolve) => {
          const states: (string | null | undefined)[] = []
          const sample = () => {
            states.push(document.querySelector('#example-state')?.textContent)
            if (states.length === 4) {
              resolve(states)
            } else {
              requestAnimationFrame(sample)
            }
          }
          requestAnimationFrame(sample)
        }),
    )
    expect(states).toEqual(Array.from({length: 4}, () => '위치 (1, 2) · 물 0'))
  } finally {
    releaseModel?.()
  }

  await expect(state).toHaveText('위치 (1, 0) · 물 0 · 이동 중')
  await page.keyboard.up('ArrowUp')
  await expect(state).toHaveText('위치 (1, 0) · 물 0')

  await page.keyboard.down('ArrowDown')
  await expect(state).toHaveText('위치 (1, 1) · 물 0 · 이동 중')
  await page.keyboard.up('ArrowDown')
  await expect(state).toHaveText('위치 (1, 1) · 물 0')
  await page.keyboard.press('Enter')
  await expect(state).toHaveText('위치 (1, 1) · 물 0 · 앞에 사용할 물체가 없어요.')
  await expect(page.getByRole('alert')).toBeHidden()
})

test('uses the clicked machine or the facing cell and confirms or cancels a selection', async ({
  page,
}) => {
  const model = page.waitForResponse((response) =>
    response.url().endsWith('/models/polyfork/ox.glb'),
  )
  await page.goto('/?example=vending')
  const state = page.locator('#example-state')
  await expect(state).toHaveText('위치 (1, 2) · 물 0')
  expect((await model).ok()).toBe(true)

  await page.keyboard.press('Enter')
  await expect(state).toContainText('앞에 사용할 물체가 없어요.')
  const canvas = page.locator('#game')
  const panel = {x: 660, y: 198}
  await canvas.hover({position: panel})
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  await canvas.click({position: panel})
  await expect(state).toContainText('자판기 · 물 받기')
  const menu = page.getByRole('dialog', {name: '자판기'})
  await page.keyboard.press('ArrowLeft')
  await menu.getByRole('button', {name: '취소'}).click()
  await expect(state).toHaveText('위치 (1, 2) · 물 0')

  await page.keyboard.press('ArrowRight')
  await expect(state).toHaveText('위치 (2, 2) · 물 0')

  const interact = page.getByRole('button', {name: '상호작용'})
  await interact.focus()
  await page.keyboard.down('Enter')
  await expect(state).toContainText('자판기 · 물 받기')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await page.keyboard.press('Escape')
  await expect(state).toHaveText('위치 (2, 2) · 물 0')

  await page.keyboard.press('Space')
  await expect(state).toContainText('자판기 · 물 받기')
  await menu.getByRole('button', {name: '물 받기'}).click()
  await expect(state).toHaveText('위치 (2, 2) · 물 1 · 물을 받았어요.')
  await expect(page.getByRole('alert')).toBeHidden()
})

test('allows walking if an initial model fails to load', async ({page}) => {
  await page.route('**/models/polyfork/ox.glb', (route) => route.abort())
  await page.goto('/?example=vending')
  const state = page.locator('#example-state')
  await expect(state).toHaveText('위치 (1, 2) · 물 0')
  await page.keyboard.press('ArrowUp')
  await expect(state).toHaveText('위치 (1, 1) · 물 0')
})
