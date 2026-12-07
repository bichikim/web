import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
const browser = await chromium.launch({channel: 'chromium', headless: true, timeout: 20000})
const baseURL = process.env.TO_THE_X_URL ?? 'http://127.0.0.1:4310'
const verifyBounds = async (page) => {
  const overflow = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    innerHeight,
    innerWidth,
    panels: [...document.querySelectorAll('main, section, nav, dl')]
      .filter(
        (element) =>
          element.getClientRects().length > 0 &&
          (element.scrollHeight > element.clientHeight + 2 ||
            element.scrollWidth > element.clientWidth + 2),
      )
      .map((element) => element.getAttribute('aria-label') ?? element.tagName),
    width: document.documentElement.scrollWidth,
  }))
  assert.ok(
    overflow.height <= overflow.innerHeight && overflow.width <= overflow.innerWidth,
    JSON.stringify(overflow),
  )
}
try {
  const page = await browser.newPage({viewport: {height: 768, width: 1366}})
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${baseURL}/#/encyclopedia/colony/exhaustible-natural-production`)
  const handle = page.getByRole('separator', {name: '목록 너비 조절'})
  const list = page.getByRole('navigation', {exact: true, name: '기본 개념 목록'})
  const detail = page.getByRole('region', {name: '기본 개념 상세'})
  await expect(handle).toHaveAttribute('aria-valuenow', '256')
  await expect(handle).toHaveAttribute('aria-valuemin', '200')
  const controlled = await handle.getAttribute('aria-controls')
  assert.equal(await list.evaluate((element) => element.parentElement.id), controlled)
  const bounds = await handle.boundingBox()
  assert.ok(bounds)
  const start = bounds.x + bounds.width / 2
  const middle = bounds.y + 40
  await page.mouse.move(start, middle)
  await page.mouse.down()
  await page.mouse.move(start + 100, middle, {steps: 4})
  await expect(handle).toHaveAttribute('aria-valuenow', '356')
  await expect.poll(async () => Math.round((await list.boundingBox()).width)).toBe(356)
  await page.mouse.move(0, middle)
  await expect(handle).toHaveAttribute('aria-valuenow', '200')
  await page.mouse.move(1365, middle)
  await expect(handle).toHaveAttribute('aria-valuenow', '1038')
  await expect.poll(async () => Math.round((await detail.boundingBox()).width)).toBe(320)
  await page.mouse.up()
  await verifyBounds(page)
  await handle.focus()
  await page.keyboard.press('Home')
  await expect(handle).toHaveAttribute('aria-valuenow', '200')
  await page.keyboard.press('ArrowRight')
  await expect(handle).toHaveAttribute('aria-valuenow', '216')
  await page.keyboard.press('ArrowLeft')
  await expect(handle).toHaveAttribute('aria-valuenow', '200')
  await page.keyboard.press('End')
  await expect(handle).toHaveAttribute('aria-valuenow', '1038')
  await handle.dblclick()
  await expect(handle).toHaveAttribute('aria-valuenow', '256')
  await handle.press('ArrowRight')
  await list.getByRole('link', {exact: true, name: '자연 자원 생산'}).click()
  await expect(handle).toHaveAttribute('aria-valuenow', '272')
  await page.setViewportSize({height: 390, width: 844})
  await expect(handle).toHaveAttribute('aria-valuemax', '516')
  await handle.press('End')
  await expect(handle).toHaveAttribute('aria-valuenow', '516')
  await verifyBounds(page)
  await page.setViewportSize({height: 844, width: 390})
  await expect(handle).toBeHidden()
  await expect.poll(async () => Math.round((await list.boundingBox()).width)).toBe(390)
  await verifyBounds(page)
  await page.setViewportSize({height: 600, width: 1024})
  await expect(handle).toBeVisible()
  await expect(handle).toHaveAttribute('aria-valuenow', '516')
  await verifyBounds(page)
  await handle.press('Home')
  const cancelStart = await handle.boundingBox()
  await page.mouse.move(cancelStart.x + cancelStart.width / 2, cancelStart.y + 40)
  await page.mouse.down()
  await page.mouse.move(cancelStart.x + cancelStart.width / 2 + 40, cancelStart.y + 40)
  await expect(handle).toHaveAttribute('aria-valuenow', '240')
  await page.setViewportSize({height: 844, width: 390})
  await page.mouse.up()
  await page.setViewportSize({height: 600, width: 1024})
  await expect(handle).toHaveAttribute('aria-valuenow', '240')
  await page
    .getByRole('navigation', {name: '백과사전 분류'})
    .getByRole('link', {exact: true, name: '시설 목록'})
    .click()
  await expect(handle).toBeVisible()
  await handle.press('Home')
  await expect
    .poll(async () =>
      Math.round(
        (await page.getByRole('navigation', {exact: true, name: '시설 목록'}).boundingBox()).width,
      ),
    )
    .toBe(200)
  await handle.press('End')
  await expect
    .poll(async () =>
      Math.round((await page.getByRole('region', {name: '시설 상세'}).boundingBox()).width),
    )
    .toBe(320)
  await verifyBounds(page)
  await handle.dblclick()
  await page.screenshot({path: '/tmp/to-the-x-resize.png'})
  assert.deepEqual(errors, [])

  const context = await browser.newContext({hasTouch: true, viewport: {height: 600, width: 1024}})
  const touch = await context.newPage()
  touch.on('pageerror', (error) => errors.push(error.message))
  await touch.goto(`${baseURL}/#/encyclopedia/colony/exhaustible-natural-production`)
  const touchHandle = touch.getByRole('separator', {name: '목록 너비 조절'})
  await expect(touchHandle).toHaveAttribute('aria-valuenow', '256')
  const touchBounds = await touchHandle.boundingBox()
  const client = await context.newCDPSession(touch)
  const point = {id: 1, x: touchBounds.x + touchBounds.width / 2, y: touchBounds.y + 40}
  await client.send('Input.dispatchTouchEvent', {touchPoints: [point], type: 'touchStart'})
  await client.send('Input.dispatchTouchEvent', {
    touchPoints: [{...point, x: point.x + 60}],
    type: 'touchMove',
  })
  await expect(touchHandle).toHaveAttribute('aria-valuenow', '316')
  await client.send('Input.dispatchTouchEvent', {touchPoints: [], type: 'touchCancel'})
  await touch.mouse.move(point.x + 120, point.y)
  await expect(touchHandle).toHaveAttribute('aria-valuenow', '316')
  await touch
    .getByRole('navigation', {exact: true, name: '기본 개념 목록'})
    .getByRole('link', {exact: true, name: '식량'})
    .click()
  await expect(touch.getByRole('heading', {exact: true, name: '식량'})).toBeVisible()
  await verifyBounds(touch)
  assert.deepEqual(errors, [])
  await context.close()
  console.log(
    'PASS: pointer/touch resize and cancel; minimums; keyboard; reset; ' +
      'navigation; viewport changes; no overflow',
  )
} finally {
  await browser.close()
}
