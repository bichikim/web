import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {sequential, startJourney} from './session.mjs'

const changedPixels = (page, before, after) =>
  page.evaluate(
    async ([first, second]) => {
      const load = async (encoded) => {
        const image = new Image()
        image.src = `data:image/png;base64,${encoded}`
        await image.decode()
        const context = new OffscreenCanvas(image.width, image.height).getContext('2d')
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, image.width, image.height).data
      }
      const [left, right] = await Promise.all([load(first), load(second)])
      let changed = 0
      for (let index = 0; index < left.length; index += 4) {
        if (
          Math.max(
            Math.abs(left[index] - right[index]),
            Math.abs(left[index + 1] - right[index + 1]),
            Math.abs(left[index + 2] - right[index + 2]),
          ) > 5
        ) {
          changed += 1
        }
      }
      return changed / (left.length / 4)
    },
    [before.toString('base64'), after.toString('base64')],
  )

const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({viewport: {height: 900, width: 1440}})
  page.setDefaultTimeout(10000)
  await startJourney(page)
  const tab = (name) => page.getByRole('button', {exact: true, name})
  const canvas = page.getByRole('img', {name: '평면 2D 항해 지도'}).locator('canvas')
  const zoom = tab('지도 배율 초기화')
  const frame = () => canvas.screenshot({style: '[role="listbox"] { visibility: hidden }'})
  const moveCamera = async (horizontal) => {
    await tab('지도 확대').click()
    const before = await frame()
    const {x, y, width, height} = await canvas.boundingBox()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + horizontal, y + height / 2 + 28, {steps: 6})
    await page.mouse.up()
    await tab('거점').hover()
    const moved = await frame()
    const movement = await changedPixels(page, before, moved)
    expect(movement).toBeGreaterThan(0.00003)
    return {frame: moved, movement, scale: await zoom.innerText()}
  }
  const checkCamera = async (name, view) => {
    await tab(name).click()
    await expect(tab(name)).toHaveAttribute('aria-pressed', 'true')
    await expect(zoom).toHaveText(view.scale)
    await expect
      .poll(async () => changedPixels(page, view.frame, await frame()), {message: name})
      .toBeLessThan(Math.min(0.005, view.movement / 3))
  }

  const system = await moveCamera(70)
  await tab('성도').click()
  await expect(tab('성도')).toHaveAttribute('aria-pressed', 'true')
  const galaxy = await moveCamera(-42)
  await checkCamera('항성계', system)
  await checkCamera('성도', galaxy)

  await zoom.click()
  const {x, y, width, height} = await canvas.boundingBox()
  await sequential(Array.from({length: 32}), async () => {
    if ((await tab('성도').getAttribute('aria-pressed')) === 'true') {
      await canvas.dispatchEvent('wheel', {
        clientX: x + width / 2,
        clientY: y + height / 2,
        deltaY: -160,
      })
    }
  })
  await expect(tab('항성계')).toHaveAttribute('aria-pressed', 'true')
  console.log('Map tabs restore independent framing and wheel zoom still opens the aimed system')
} finally {
  await browser.close()
}
