import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {baseURL, exportSave, importSave, startJourney} from './session.mjs'
const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await startJourney(page)
  const initial = await exportSave(page)
  const home = initial.planets.find((planet) => planet.id === initial.origin.planet)
  const legacy = structuredClone(initial)
  legacy.version = 3
  delete legacy.sharedPausedTasks
  legacy.research.active = 'navigation'
  legacy.pausedTasks = ['research:navigation']
  legacy.cargo.water = 0
  legacy.planets.find((planet) => planet.id === home.id).warehouse.water = 47
  await importSave(page, legacy)
  const expected = home.warehouse.food + 47
  const normalized = await exportSave(page)
  assert.equal(normalized.version, initial.version)
  assert.deepEqual(normalized.sharedPausedTasks, ['research:navigation'])
  assert.deepEqual(normalized.pausedTasks, [])
  assert.equal(normalized.planets.find((planet) => planet.id === home.id).warehouse.food, expected)
  assert.ok(!JSON.stringify(normalized).includes('"water"'))
  await page.reload()
  assert.equal(
    (await exportSave(page)).planets.find((planet) => planet.id === home.id).warehouse.food,
    expected,
  )
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByLabel('저장 가져오기').setInputFiles({
    buffer: Buffer.from('{invalid'),
    mimeType: 'application/json',
    name: 'invalid.json',
  })
  await expect(
    page.getByRole('status').filter({hasText: '불러올 수 있는 저장 데이터가 아닙니다.'}),
  ).toBeVisible()
  assert.deepEqual(await exportSave(page), normalized)
  await page.goto(`${baseURL}/#/encyclopedia/colony/water`)
  await expect(page).toHaveURL(`${baseURL}/#/encyclopedia/colony/food`)
  await expect(page.getByRole('heading', {exact: true, name: '식량'})).toBeVisible()
  assert.deepEqual(errors, [])
  console.log(
    'PASS: legacy water migration exactly once, normalized export/reload, ' +
      'invalid import preserves game, encyclopedia redirect',
  )
} finally {
  await browser.close()
}
