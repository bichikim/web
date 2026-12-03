import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {exportSave, queueCommand, startJourney} from './session.mjs'
const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({viewport: {height: 768, width: 1366}})
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await startJourney(page)
  const initial = await exportSave(page)
  const home = initial.planets.find((planet) => planet.id === initial.origin.planet)
  const action = (text) => ({key: 'action', label: '명령', text})
  const target = {key: 'target', label: '대상', text: home.name}
  const finished = async () => {
    await expect(page.getByRole('list', {name: '진행 중인 명령'})).toHaveCount(0)
    return exportSave(page)
  }
  const readHome = (save) => save.planets.find((planet) => planet.id === home.id)
  const command = page.getByRole('combobox', {name: '명령'})
  await command.focus()
  await expect(page.getByRole('option', {name: '시설 건설'})).toBeVisible()
  await expect(page.getByRole('option', {name: '시설 인원 배치'})).toHaveCount(0)
  await expect(page.getByRole('option', {name: '시설 인원 회수'})).toHaveCount(0)
  await queueCommand(page, [
    action('시설 건설'),
    target,
    {key: 'facility', label: '시설', text: '항성광 발전 시설'},
  ])
  const built = await finished()
  const building = readHome(built).buildings.find((entry) => entry.kind === 'solar')
  assert.ok(building)
  assert.ok(building.staff > 0)
  assert.ok(!('training' in building))
  const facility = (save) => readHome(save).buildings.find((entry) => entry.id === building.id)
  const selectBuilding = async (title, rest) => {
    const text = `항성광 발전 시설 ${building.id.split(':').at(-1)}`
    return queueCommand(page, [
      action(title),
      target,
      {key: 'building', label: '설비', option: text, prefix: true, text},
      ...rest,
    ])
  }
  await selectBuilding('설비 관리', [{key: 'change', label: '변경', text: '개선'}])
  const upgraded = await finished()
  assert.equal(facility(upgraded).level, 2)
  await selectBuilding('설비 관리', [{key: 'change', label: '변경', text: '가동 정지'}])
  const stopped = await exportSave(page)
  assert.equal(facility(stopped).enabled, false)
  assert.equal(facility(stopped).staff, 0)
  assert.equal(
    readHome(stopped).professions.worker,
    readHome(upgraded).professions.worker - building.staff,
  )
  assert.equal(readHome(stopped).population, readHome(upgraded).population)
  await selectBuilding('설비 관리', [{key: 'change', label: '변경', text: '가동 재개'}])
  const resumed = await exportSave(page)
  assert.equal(facility(resumed).enabled, true)
  assert.equal(facility(resumed).staff, building.staff)
  await selectBuilding('설비 관리', [{key: 'change', label: '변경', text: '철거'}])
  const removed = await exportSave(page)
  assert.ok(
    !removed.planets
      .find((planet) => planet.id === home.id)
      .buildings.some((entry) => entry.id === building.id),
  )
  await page.reload()
  assert.deepEqual(await exportSave(page), removed)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: construct with automatic staffing, upgrade, disable, enable, demolish and restore facilities',
  )
} finally {
  await browser.close()
}
