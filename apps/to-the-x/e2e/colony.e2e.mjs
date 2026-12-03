import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {sequential, startJourney} from './session.mjs'

const VIEWPORTS = [
  {height: 820, width: 1280},
  {height: 760, width: 1200},
  {height: 580, width: 768},
  {height: 570, width: 767},
  {height: 500, width: 650},
  {height: 235, width: 310},
  {height: 730, width: 420},
  {height: 900, width: 1600},
  {height: 820, width: 1280},
]

const globePixels = async (page, canvas) => {
  // Capture the canvas without the SVG facility overlay, which can still show over a blank frame.
  const image = await canvas.screenshot({
    scale: 'css',
    style: '[aria-label="개발 면적"] { visibility: hidden }',
  })
  return page.evaluate(async (encoded) => {
    const frame = new Image()
    frame.src = `data:image/png;base64,${encoded}`
    await frame.decode()
    const context = new OffscreenCanvas(frame.width, frame.height).getContext('2d')
    context.drawImage(frame, 0, 0)
    const size = 14
    const center = context.getImageData(
      Math.round((frame.width - size) / 2),
      Math.round((frame.height - size) / 2),
      size,
      size,
    )
    let lit = 0
    for (let index = 0; index < center.data.length; index += 4) {
      if (center.data[index] + center.data[index + 1] + center.data[index + 2] > 45) {
        lit += 1
      }
    }
    return lit
  }, image.toString('base64'))
}

const checkColonyOverview = async (page, name) => {
  const plots = page.getByRole('group', {name: '개발 면적'})
  const plot = plots.getByRole('button').first()
  const facility = await plot.getAttribute('aria-label')
  const inspector = page.getByRole('complementary', {name: '관측 정보'})
  const overview = inspector.getByRole('button', {exact: true, name: '개요'})
  await plot.press('Enter')
  await expect(inspector.getByRole('heading', {exact: true, name: facility})).toBeVisible()
  await overview.click()
  await expect(inspector.getByRole('heading', {exact: true, name})).toBeVisible()
  await expect(inspector.getByRole('button', {exact: true, name: '설비'})).toBeVisible()
  await expect(overview).toBeFocused()
}

const checkColonyMap = async (page, host, heading, colonyName) => {
  const plots = page.getByRole('group', {name: '개발 면적'})
  const selectPlot = async () => {
    const plot = plots.getByRole('button').first()
    const name = await plot.getAttribute('aria-label')
    await plot.press('Enter')
    await expect(heading).toHaveText(name)
    return name
  }
  const facility = await selectPlot()
  const surface = await host.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const radius = Math.min(rect.width, rect.height)
    return [0.17, -0.17, 0.23, -0.23]
      .map((offset) => ({
        x: rect.x + rect.width / 2 + radius * offset,
        y: rect.y + rect.height / 2,
      }))
      .find(({x, y}) => document.elementFromPoint(x, y) === element.querySelector('canvas'))
  })
  expect(surface).toBeDefined()
  await page.mouse.click(surface.x, surface.y)
  await expect(heading).toHaveText(colonyName)
  await selectPlot()
  const background = await host.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {x: rect.x + 16, y: rect.y + 16}
  })
  await page.mouse.move(background.x, background.y)
  await page.mouse.down()
  await page.mouse.move(background.x + 40, background.y, {steps: 4})
  await page.mouse.move(background.x, background.y, {steps: 4})
  await page.mouse.up()
  await expect(heading).toHaveText(facility)
  await page.mouse.click(background.x, background.y)
  await expect(heading).toHaveText(colonyName)
  await expect(plots.getByRole('button', {pressed: true})).toHaveCount(0)
}

const checkFacilityList = async (page, host, heading, colonyName) => {
  const plots = page.getByRole('group', {name: '개발 면적'})
  const name = await plots.getByRole('button').first().getAttribute('aria-label')
  const plot = plots.getByRole('button', {exact: true, name})
  const path = plot.locator('path').first()
  const original = await path.getAttribute('d')
  const inspector = page.getByRole('complementary', {name: '관측 정보'})
  const row = inspector.getByRole('region', {name: '설비'}).getByRole('button', {exact: true, name})
  const open = async () => {
    await inspector.getByRole('button', {exact: true, name: '설비'}).click()
    await row.click()
    await expect(heading).toHaveText(name)
    await expect(plot).toHaveAttribute('aria-pressed', 'true')
  }

  await open()
  await expect(path).toHaveAttribute('d', original)
  await inspector.getByRole('button', {exact: true, name: '개요'}).click()
  await expect(heading).toHaveText(colonyName)
  const turnAway = async (steps) => {
    if (steps > 0 && (await plot.count()) > 0) {
      await host.press('ArrowRight')
      await turnAway(steps - 1)
    }
  }
  await turnAway(40)
  if ((await plot.count()) > 0) {
    await sequential(Array.from({length: 12}), async () => host.press('ArrowDown'))
    await turnAway(40)
  }
  await expect(plot).toHaveCount(0)
  await open()
  await expect(plot.locator('path[transform]')).toHaveCount(1)
  expect(new URL(page.url()).hash).toBe('')
  await inspector.getByRole('button', {exact: true, name: '개요'}).click()
}

const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({deviceScaleFactor: 2, viewport: VIEWPORTS[0]})
  page.setDefaultTimeout(10000)
  await startJourney(page)
  await page.getByRole('button', {exact: true, name: '거점'}).click()
  const host = page.getByRole('img', {exact: true, includeHidden: true, name: '식민지'})
  const canvas = host.locator('canvas')
  await expect(canvas).toBeVisible()
  const heading = page
    .getByRole('complementary', {name: '관측 정보'})
    .getByRole('heading', {level: 2})
  const colonyName = (await heading.innerText()).trim()
  await checkColonyOverview(page, colonyName)
  await expect(
    page.getByRole('group', {name: '개발 면적'}).getByRole('button', {pressed: true}),
  ).toHaveCount(0)
  await checkColonyMap(page, host, heading, colonyName)
  await checkFacilityList(page, host, heading, colonyName)
  const visiblePlots = page.getByRole('group', {name: '개발 면적'})
  const plot = visiblePlots.getByRole('button').first()
  const plotName = await plot.getAttribute('aria-label')
  const path = visiblePlots
    .getByRole('button', {exact: true, name: plotName})
    .locator('path')
    .first()
  const initialPath = await path.getAttribute('d')
  await host.press('ArrowLeft')
  await expect(path).not.toHaveAttribute('d', initialPath)
  const rotatedPath = await path.getAttribute('d')
  await page.getByRole('button', {exact: true, name: '항성계'}).click()
  await page.getByRole('button', {exact: true, name: '거점'}).click()
  await expect(path).toHaveAttribute('d', rotatedPath)
  await host.focus()
  await sequential(VIEWPORTS, async (viewport) => {
    await page.setViewportSize(viewport)
    const dimensions = await host.evaluate((element) => ({
      height: element.clientHeight,
      width: element.clientWidth,
    }))
    if (viewport.height === 235) {
      expect(dimensions.height).toBe(0)
    } else {
      const size = await page.evaluate(() => devicePixelRatio)
      await expect
        .poll(() => canvas.evaluate((element) => [element.width, element.height]))
        .toEqual([dimensions.width * size, dimensions.height * size])
      expect(await globePixels(page, canvas), JSON.stringify(viewport)).toBeGreaterThan(120)
    }
  })
  await page.setViewportSize({height: 730, width: 420})
  const mobilePlots = page.getByRole('group', {name: '개발 면적'})
  const mobileFacility = await mobilePlots.getByRole('button').first().getAttribute('aria-label')
  await checkColonyOverview(page, colonyName)
  await page.getByRole('button', {exact: true, name: '설비'}).click()
  const facilityRow = page
    .getByRole('region', {name: '설비'})
    .getByRole('button', {exact: true, name: mobileFacility})
  await facilityRow.click()
  await expect(canvas).toBeVisible()
  await expect(
    mobilePlots.getByRole('button', {exact: true, name: mobileFacility, pressed: true}),
  ).toBeVisible()
  await host.click({position: {x: 16, y: 16}})
  await expect(heading).toHaveText(colonyName)
  await page.getByRole('button', {exact: true, name: '지도'}).click()
  await expect(canvas).toBeVisible()
  expect(await globePixels(page, canvas)).toBeGreaterThan(120)
  console.log('Colony map and controls return to overview while drags and resizes keep working')
} finally {
  await browser.close()
}
