import assert from 'node:assert/strict'
import {mkdir, readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {importSave, sequential, startJourney} from './session.mjs'
const directory = process.env.TO_THE_X_BINARY_OUTPUT
assert.ok(
  directory,
  'TO_THE_X_BINARY_OUTPUT must contain the generated binary integration fixtures',
)
const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({deviceScaleFactor: 2, viewport: {height: 1000, width: 1440}})
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/game/exploration/story', (route) => route.abort())
  await startJourney(page)
  const fixture = JSON.parse(await readFile(`${directory}/circumprimary.json`, 'utf8'))
  await importSave(page, fixture.state)
  const system = page.getByRole('button', {exact: true, name: '항성계'})
  await system.click()
  const chart = page.getByRole('img', {name: '평면 2D 항해 지도'})
  const zoom = page.getByRole('button', {name: '지도 배율 초기화'})
  await zoom.click()
  const bounds = await chart.boundingBox()
  assert.ok(bounds)
  const fit = Math.min(bounds.width / 700, bounds.height / 420)
  const centre = {x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2}
  const step = async (direction) => {
    await chart.dispatchEvent('pointerdown', {
      button: 0,
      clientX: centre.x,
      clientY: centre.y,
      pointerId: 1,
    })
    await chart.dispatchEvent('pointerup', {button: 0, pointerId: 1})
    await page.getByRole('button', {name: direction === 'out' ? '지도 축소' : '지도 확대'}).click()
  }
  let ratio = 1
  const overview = (fixture.layout.end * 2) / fixture.layout.zoom
  const steps = Math.max(0, Math.ceil(Math.log(overview) / Math.log(0.8)))
  await sequential(Array.from({length: steps}), async () => {
    await step('out')
    ratio *= 0.8
    await expect(system).toHaveAttribute('aria-pressed', 'true')
  })
  await expect(zoom).toHaveText(`${Math.round(ratio * 100)}%`)
  const scale = ratio * fixture.layout.zoom * fixture.layout.scale
  for (const position of fixture.positions) {
    const x = centre.x + (position.center.x - 350) * scale * fit
    const y = centre.y + (position.center.y - 210) * scale * fit
    const radius = (position.distance + position.radius) * scale * fit
    assert.ok(x - radius >= bounds.x && x + radius <= bounds.x + bounds.width)
    assert.ok(y - radius >= bounds.y && y + radius <= bounds.y + bounds.height)
  }
  await mkdir(directory, {recursive: true})
  await chart.screenshot({path: `${directory}/both-systems.png`})
  const companion = fixture.glyphs[1]
  const target = fixture.positions.find(
    (body) =>
      body.planet.host === companion.body.id &&
      body.planet.satellite === undefined &&
      body.planet.belt === undefined,
  )
  assert.ok(target)
  // Centre the selected secondary planet before zooming into that planetary system.
  const offset = {x: (target.x - 350) * scale * fit, y: (target.y - 210) * scale * fit}
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x - offset.x, centre.y - offset.y, {steps: 10})
  await page.mouse.up()
  const closer = Math.ceil(Math.log(1 / ratio) / Math.log(1.25))
  await sequential(Array.from({length: closer}), async () => {
    await step('in')
    ratio *= 1.25
  })
  await page.mouse.click(centre.x, centre.y)
  await expect(page.getByRole('heading', {exact: true, name: target.planet.name})).toBeVisible()
  await chart.screenshot({path: `${directory}/secondary-selected.png`})
  await zoom.click()
  const remaining =
    Math.ceil(Math.log(fixture.layout.enter / fixture.layout.zoom) / Math.log(0.8)) + 1
  await sequential(Array.from({length: remaining}), async () => {
    if ((await system.getAttribute('aria-pressed')) === 'true') {
      await step('out')
    }
  })
  await expect(page.getByRole('button', {exact: true, name: '성도'})).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify({
      bothSystemsFit: true,
      galaxyTransition: true,
      secondarySelected: target.planet.name,
    }),
  )
} finally {
  await browser.close()
}
