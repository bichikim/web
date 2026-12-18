import {expect, type Locator, test} from 'playwright/test'

test.use({deviceScaleFactor: 2.625, hasTouch: true, isMobile: true})

test('should fill the available stage width on an unfolded screen', async ({page}) => {
  await page.setViewportSize({height: 832, width: 750})
  await page.goto('/')
  const stage = page.getByRole('region', {name: 'Ash 캐릭터'})
  await expect(stage).toHaveCSS('width', '750px')
  expect(await stage.boundingBox()).toMatchObject({width: 750, x: 0})
})

test('should render the character behind the composer through the bottom of the viewport', async ({
  page,
}) => {
  await page.goto('/')
  const canvas = page.getByLabel('Ash', {exact: true})
  const composer = page.getByRole('form', {name: '캐릭터 대화 전송'})
  const input = composer.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  await expect(input).toBeVisible()
  const [bounds, composerBounds] = await Promise.all([canvas.boundingBox(), composer.boundingBox()])
  expect(bounds).toMatchObject({height: 844, width: 390, x: 0, y: 0})
  expect(composerBounds!.y + composerBounds!.height).toBeLessThan(bounds!.height)

  await input.tap()
  await expect(input).toBeFocused()
  await input.fill('첫 줄\n두 번째 줄\n세 번째 줄')
  await expect
    .poll(async () => (await composer.boundingBox())!.height)
    .toBeGreaterThan(composerBounds!.height)
  expect(await canvas.boundingBox()).toEqual(bounds)
  expect(
    await canvas.evaluate((surface) => document.elementFromPoint(2, innerHeight - 2) === surface),
  ).toBe(true)
})

test('should toggle configured actions from the composer menu and remember them when reopening', async ({
  page,
}) => {
  await page.goto('/')
  const account = page.getByRole('button', {exact: true, name: '계정'})
  const trigger = page.getByRole('button', {exact: true, name: '대화 도구'})
  const room = page.getByRole('button', {exact: true, name: '대화방'})
  const settings = page.getByRole('button', {exact: true, name: '설정'})
  const menu = page.getByRole('group', {name: '캐릭터 동작'})
  const shrink = menu.getByRole('switch', {name: '작아지기'})
  const walk = menu.getByRole('switch', {name: '앞으로 걷기'})
  const coat = menu.getByRole('switch', {name: '외투 벗기'})

  const openActions = async () => {
    await trigger.click()
    await page.getByRole('button', {exact: true, name: '캐릭터 동작'}).click()
  }
  await openActions()
  await expect(menu).toBeVisible()
  const [accountBox, triggerBox, settingsBox, menuBox] = await Promise.all([
    account.boundingBox(),
    room.boundingBox(),
    settings.boundingBox(),
    menu.boundingBox(),
  ])
  expect(accountBox!.x).toBeLessThan(triggerBox!.x)
  expect(triggerBox!.x).toBeLessThan(settingsBox!.x)
  expect(menuBox!.y).toBeLessThan((await trigger.boundingBox())!.y)

  await shrink.click()
  await expect(shrink).toBeChecked()
  await expect(shrink).toBeFocused()
  await coat.click()
  await expect(coat).toBeChecked()
  await walk.click()
  await expect(walk).toBeChecked()
  await expect(shrink).not.toBeChecked()
  await expect(coat).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()

  await page.reload()
  await openActions()
  await expect(walk).toBeChecked()
  await expect(coat).toBeChecked()
  await walk.click()
  await expect(walk).not.toBeChecked()
  await expect(coat).toBeChecked()
  await settings.click()
  await expect(menu).toBeHidden()
  await expect(page.getByRole('dialog', {name: '설정'})).toBeVisible()
})

test('should keep the camera connection when a character action changes', async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('poffo-companion:widget:ash', JSON.stringify({tracking: 'camera'}))
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => {
        const pageState = document.documentElement.dataset
        pageState.cameraStarts = String(Number(pageState.cameraStarts ?? '0') + 1)
        return new Promise<MediaStream>(() => {})
      },
    })
  })
  await page.goto('/')
  const camera = page.locator('html')
  await expect(camera).toHaveAttribute('data-camera-starts', '1')
  await page.getByRole('button', {exact: true, name: '대화 도구'}).click()
  await page.getByRole('button', {exact: true, name: '캐릭터 동작'}).click()
  const shrink = page.getByRole('switch', {name: '작아지기'})
  await shrink.click()
  await expect(shrink).toBeChecked()
  await expect(camera).toHaveAttribute('data-camera-starts', '1')
  await shrink.click()
  await expect(shrink).not.toBeChecked()
  await expect(camera).toHaveAttribute('data-camera-starts', '1')
})

const renderedCharacter = async (stage: Locator) => {
  const screenshot = await stage.screenshot({
    scale: 'css',
    style: 'section[aria-label="Ash 캐릭터"] > img { visibility: hidden; }',
  })
  return stage.evaluate(async (element, source) => {
    const image = new Image()
    image.src = `data:image/png;base64,${source}`
    await image.decode()
    const sample = element.ownerDocument.createElement('canvas')
    sample.width = image.width
    sample.height = image.height
    const context = sample.getContext('2d')!
    context.drawImage(image, 0, 0)
    // Sample the artwork between the overlaid settings and composer.
    const top = Math.floor(sample.height * 0.12)
    const composer = element.ownerDocument.querySelector('form[aria-label="캐릭터 대화 전송"]')
    const stageTop = element.getBoundingClientRect().top
    const bottom = Math.min(
      sample.height,
      Math.floor((composer?.getBoundingClientRect().top ?? sample.height) - stageTop - 4),
    )
    const {data} = context.getImageData(0, top, sample.width, bottom - top)
    let left = sample.width
    let right = 0
    for (let index = 0; index < data.length; index += 4) {
      // Ash's light artwork against the dark stage tracks the rendered model.
      if (data[index]! > 130 && data[index + 1]! > 130 && data[index + 2]! > 130) {
        const x = (index / 4) % sample.width
        left = Math.min(left, x)
        right = Math.max(right, x)
      }
    }
    return {center: (left + right) / 2, width: right - left}
  }, screenshot.toString('base64'))
}

test('should move and resize the character with two fingers', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('poffo-companion:theme', 'dark'))
  await page.goto('/')
  const canvas = page.getByLabel('Ash', {exact: true})
  await expect(canvas).toBeVisible()
  const stage = page.getByRole('region', {name: 'Ash 캐릭터'})
  await expect(stage.getByRole('status')).toHaveCount(0, {timeout: 15_000})
  const bounds = async () => (await canvas.boundingBox())!
  const initial = await bounds()
  let artwork!: Awaited<ReturnType<typeof renderedCharacter>>
  await expect
    .poll(async () => {
      artwork = await renderedCharacter(stage)
      return artwork.width
    })
    .toBeGreaterThan(80)
  const center = {x: initial.x + initial.width / 2, y: initial.y + initial.height / 2}
  const session = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: readonly number[]) =>
    session.send('Input.dispatchTouchEvent', {
      touchPoints: points.map((x, id) => ({id, x: center.x + x, y: center.y})),
      type,
    })
  try {
    await touch('touchStart', [-45, 45])
    await touch('touchMove', [-20, 70])
    await expect
      .poll(async () => (await renderedCharacter(stage)).center - artwork.center)
      .toBeGreaterThan(18)
    await touch('touchMove', [-38, 88])
    await expect
      .poll(async () => (await renderedCharacter(stage)).width)
      .toBeGreaterThan(artwork.width * 1.24)
    expect(await bounds()).toEqual(initial)
    const pixels = () => canvas.evaluate((element: HTMLCanvasElement) => element.width)
    const gesturePixels = await pixels()
    expect(gesturePixels).toBeGreaterThanOrEqual(Math.floor(initial.width * 2))
    expect(gesturePixels).toBeLessThan(Math.floor(initial.width * 2.625))
    await touch('touchEnd', [])
    await expect.poll(pixels).toBeGreaterThanOrEqual(Math.floor(initial.width * 2.625))
    const positioned = await renderedCharacter(stage)
    await page.reload({waitUntil: 'domcontentloaded'})
    await expect(stage.getByRole('status')).toHaveCount(0, {timeout: 15_000})
    await expect(async () => {
      const restored = await renderedCharacter(stage)
      expect(restored.width).toBeGreaterThan(artwork.width * 1.24)
      expect(Math.abs(restored.center - positioned.center)).toBeLessThan(12)
    }).toPass({timeout: 5_000})
    await touch('touchStart', [-38, 88])
    await touch('touchMove', [-20, 70])
    await touch('touchEnd', [])
    const zoom = () =>
      page.evaluate(() => {
        const value = localStorage.getItem('poffo-companion:placement:ash')
        return value === null ? null : JSON.parse(value).scale
      })
    await expect.poll(zoom).toBe(1.25)
    await expect.poll(pixels).toBeLessThan(Math.floor(initial.width * 2.625))
  } finally {
    await session.detach()
  }
})

test('should keep a previously small character at least at fit size when pinching in', async ({
  page,
}) => {
  const key = 'poffo-companion:placement:ash'
  await page.addInitScript((storageKey) => {
    localStorage.setItem(storageKey, JSON.stringify({scale: 0.55, x: 27, y: -18}))
  }, key)
  await page.goto('/')
  const stage = page.getByRole('region', {name: 'Ash 캐릭터'})
  await expect(stage).toBeVisible()
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('Input.dispatchTouchEvent', {
      touchPoints: [
        {id: 1, x: 100, y: 370},
        {id: 2, x: 260, y: 370},
      ],
      type: 'touchStart',
    })
    await session.send('Input.dispatchTouchEvent', {
      touchPoints: [
        {id: 1, x: 145, y: 370},
        {id: 2, x: 215, y: 370},
      ],
      type: 'touchMove',
    })
    await session.send('Input.dispatchTouchEvent', {touchPoints: [], type: 'touchEnd'})
    const placement = () => page.evaluate((storageKey) => localStorage.getItem(storageKey), key)
    await expect.poll(placement).toBe(JSON.stringify({scale: 1, x: 27, y: -18}))
  } finally {
    await session.detach()
  }
})
