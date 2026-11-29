import {expect, test} from 'playwright/test'

test('fills the window and links to the engine examples', async ({page}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', {name: '버드나루'})).toBeVisible()
  await expect(page.locator('#example-state')).toContainText('위치 (6, 7)')
  const canvas = page.locator('#game')
  await expect.poll(() => canvas.boundingBox()).toEqual({height: 1000, width: 1280, x: 0, y: 0})
  await page.setViewportSize({height: 900, width: 1440})
  await expect.poll(() => canvas.boundingBox()).toEqual({height: 900, width: 1440, x: 0, y: 0})
  await expect
    .poll(() => canvas.evaluate((element: HTMLCanvasElement) => [element.width, element.height]))
    .toEqual([1440, 900])
  await expect
    .poll(async () => {
      const bounds = await page.locator('#example-status').boundingBox()
      return bounds && bounds.x + bounds.width / 2
    })
    .toBeCloseTo(720, 0)

  await page.getByRole('button', {name: '설정'}).click()
  const sunTime = page.getByRole('slider', {name: '해 시간'})
  await sunTime.press('ArrowRight')
  await expect(sunTime).toHaveAttribute('aria-valuetext', '12:15')
  await page.getByRole('button', {name: 'Luau 코드'}).click()
  const source = page.getByRole('dialog', {name: 'Luau 코드'})
  await expect(source).toContainText('assets/town.luau')
  await source.getByRole('button', {name: '닫기'}).click()

  await page.getByRole('link', {exact: true, name: '예제'}).click()
  await expect(page).toHaveURL(/\?example=lifecycle$/u)
  await expect(page.getByRole('navigation', {name: '예제'})).toBeVisible()
  await expect(page.locator('#runtime-state')).toContainText('블록 4')
  await page.getByRole('link', {name: '버드나루'}).click()
  await expect(page.getByRole('heading', {name: '버드나루'})).toBeVisible()
  await expect(page.locator('#example-state')).toContainText('위치 (6, 7)')
})

test('walks through the town, talks to different residents, and resumes movement', async ({
  page,
}) => {
  await page.goto('/?example=town')
  const position = page.locator('#example-state')
  const dialogue = page.getByRole('dialog')
  const settledAt = (x: number, z: number) =>
    expect(position).toHaveText(
      new RegExp(String.raw`^위치 \(${x}, ${z}\)(?: · (?!이동 중).*)?$`, 'u'),
    )

  await page.getByRole('button', {name: '오른쪽 이동'}).focus()
  await expect(position).toContainText('나리에게 말 걸기')
  await page.keyboard.down('Space')
  await expect(dialogue).toHaveAccessibleName('나리')
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect(dialogue).toContainText('버드나루에 온 걸 환영해요.')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(dialogue).toContainText('동쪽 길 끝')
  await expect(position).toContainText('위치 (6, 7)')
  await page.keyboard.press('Enter')
  await expect(dialogue).toBeHidden()

  await page.keyboard.press('ArrowUp')
  await settledAt(6, 6)
  await page.keyboard.press('KeyE')
  await expect(dialogue).toHaveAccessibleName('버드나루 안내판')
  await dialogue.getByRole('button', {exact: true, name: '닫기'}).focus()
  await page.keyboard.press('Space')
  await expect(dialogue).toBeHidden()
  await page.keyboard.press('ArrowRight')
  await settledAt(7, 6)
  await page.keyboard.press('ArrowRight')
  await settledAt(8, 6)
  await page.keyboard.press('ArrowRight')
  await settledAt(9, 6)
  await expect(position).toContainText('여울에게 말 걸기')
  await page.keyboard.press('KeyE')
  await expect(dialogue).toHaveAccessibleName('여울')
  await expect(dialogue).toContainText('바람이 센 날에는')
  await page.keyboard.press('Escape')
  await expect(dialogue).toBeHidden()
  await page.keyboard.press('ArrowDown')
  await settledAt(9, 7)
  await page.keyboard.press('ArrowLeft')
  await settledAt(8, 7)
  await page.keyboard.press('ArrowDown')
  await settledAt(8, 8)
  await page.keyboard.press('ArrowDown')
  await settledAt(8, 9)
  await expect(position).toContainText('단우에게 말 걸기')
  await page.keyboard.press('KeyE')
  await expect(dialogue).toHaveAccessibleName('단우')
  await expect(page.getByRole('alert')).toBeHidden()
})

test.describe('town on a phone', () => {
  test.use({hasTouch: true, viewport: {height: 844, width: 390}})

  test('advances and closes dialogue by touch, then starts it from the first line', async ({
    page,
  }) => {
    await page.goto('/?example=town')
    const position = page.locator('#example-state')
    const dialogue = page.getByRole('dialog', {name: '나리'})
    const talk = page.getByRole('button', {name: '상호작용'})
    await expect(position).toContainText('나리에게 말 걸기')
    await expect
      .poll(() => page.locator('#game').boundingBox())
      .toEqual({height: 844, width: 390, x: 0, y: 0})
    await talk.tap()
    await expect(dialogue).toContainText('버드나루에 온 걸 환영해요.')
    await dialogue.getByRole('button', {name: '다음'}).tap()
    await expect(dialogue).toContainText('동쪽 길 끝')
    await dialogue.getByRole('button', {exact: true, name: '닫기'}).tap()
    await expect(dialogue).toBeHidden()
    await expect(position).toContainText('나리에게 말 걸기')
    await talk.tap()
    await expect(dialogue).toContainText('버드나루에 온 걸 환영해요.')
    await dialogue.getByRole('button', {name: '다음'}).tap()
    await dialogue.getByRole('button', {exact: true, name: '닫기'}).tap()
    await page.getByRole('button', {name: '위로 이동'}).tap()
    await expect(position).toHaveText(/^위치 \(6, 6\)(?: · (?!이동 중).*)?$/u)
    await expect(page.getByRole('alert')).toBeHidden()
  })
})

test('crosses the orchard, fields, and coastal chunks on foot', async ({page}) => {
  await page.goto('/?example=town')
  const position = page.locator('#example-state')
  const walk = async (key: string, x: number, z: number) => {
    await page.keyboard.press(key)
    await expect(position).toHaveText(
      new RegExp(String.raw`^위치 \(${x}, ${z}\)(?: · (?!이동 중).*)?$`, 'u'),
    )
  }
  const walkRoute = (key: string, route: readonly (readonly [number, number])[]) =>
    route.reduce(async (settled, [x, z]) => {
      await settled
      await walk(key, x, z)
    }, Promise.resolve())
  await expect(position).toContainText('위치 (6, 7)')
  await page.getByRole('button', {name: '아래로 이동'}).focus()
  await walkRoute(
    'ArrowDown',
    [8, 9, 10, 11, 12].map((z) => [6, z]),
  )
  await expect(position).toContainText('열매 과수원')
  await walkRoute(
    'ArrowUp',
    [11, 10, 9, 8, 7, 6].map((z) => [6, z]),
  )
  await walkRoute(
    'ArrowRight',
    [7, 8, 9].map((x) => [x, 6]),
  )
  await walk('ArrowDown', 9, 7)
  await walkRoute(
    'ArrowRight',
    [10, 11, 12, 13, 14, 15, 16].map((x) => [x, 7]),
  )
  await expect(position).toContainText('보리 들판')
  await walkRoute(
    'ArrowRight',
    [17, 18, 19, 20].map((x) => [x, 7]),
  )
  await expect(position).toContainText('이삭에게 말 걸기')
  await page.keyboard.press('Space')
  const dialogue = page.getByRole('dialog', {name: '이삭'})
  await expect(dialogue).toContainText('보리가 일찍 말라요.')
  await page.keyboard.press('Escape')
  await expect(dialogue).toBeHidden()
  await walkRoute(
    'ArrowDown',
    [8, 9, 10, 11, 12, 13, 14].map((z) => [20, z]),
  )
  await expect(position).toContainText('바람곶')
  await walkRoute(
    'ArrowRight',
    [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31].map((x) => [x, 14]),
  )
  await page.keyboard.press('ArrowRight')
  await expect(position).toHaveText('위치 (31, 14) · 길이 막혀 있어요.')
  await expect(page.getByRole('alert')).toBeHidden()
})
