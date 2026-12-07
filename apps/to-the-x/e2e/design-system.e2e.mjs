import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {
  baseURL,
  exportSave,
  importSave,
  selectChoice,
  sequential,
  startJourney,
} from './session.mjs'
const directory = process.env.TO_THE_X_DESIGN_OUTPUT
const checkSpacing = async (control) => {
  const spacing = await control.evaluate((trigger) => {
    const arrow = trigger.querySelector('svg').getBoundingClientRect()
    const text = trigger.querySelector('span').getBoundingClientRect()
    const bounds = trigger.getBoundingClientRect()
    const style = getComputedStyle(trigger)
    const target = document.elementFromPoint(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2)
    return {
      centred: Math.abs((bounds.top + bounds.bottom - arrow.top - arrow.bottom) / 2),
      gap: bounds.right - arrow.right - Number.parseFloat(style.borderRightWidth),
      hit: target === trigger || trigger.contains(target),
      textGap: arrow.left - text.right,
    }
  })
  assert.ok(spacing.gap >= 11, JSON.stringify(spacing))
  assert.ok(spacing.textGap >= 11, JSON.stringify(spacing))
  assert.ok(spacing.centred <= 1, JSON.stringify(spacing))
  assert.equal(spacing.hit, true)
  return spacing
}
const checkMenu = async (page, trigger) => {
  const menu = page.getByRole('listbox')
  await expect(menu).toBeVisible()
  const bounds = await menu.boundingBox()
  const anchor = await trigger.boundingBox()
  assert.ok(bounds && anchor)
  assert.ok(Math.abs(bounds.width - anchor.width) <= 2, JSON.stringify({anchor, bounds}))
  const style = await menu.evaluate((node) => ({
    background: getComputedStyle(node).backgroundColor,
    topLayer: node.matches(':popover-open'),
  }))
  assert.equal(style.topLayer, true)
  assert.equal(style.background, 'rgb(20, 20, 20)')
  const viewport = page.viewportSize()
  assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= viewport.width + 1)
  assert.ok(bounds.y + bounds.height <= viewport.height + 1)
}
const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({viewport: {height: 1000, width: 1440}})
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/game/exploration/story', (route) => route.abort())
  await page.goto(baseURL)
  const composition = page.getByRole('combobox', {name: '항성계 구성'})
  await selectChoice(page, composition, 'close-binary')
  const spacing = await checkSpacing(composition)
  await composition.click()
  await checkMenu(page, composition)
  if (directory !== undefined) {
    await mkdir(directory, {recursive: true})
    await page.screenshot({path: `${directory}/briefing-menu.png`})
  }
  await composition.press('Escape')
  await startJourney(page)
  const saved = await exportSave(page)
  const journeyToken = await page.evaluate(() => localStorage.getItem('to-the-x:journey'))
  await page.goto(`${baseURL}/#/experiments/design-system`)
  await expect(page.getByRole('heading', {level: 1, name: 'UI 디자인 시스템'})).toBeVisible()
  const dropdowns = page.getByRole('region', {name: '드롭다운'})
  const normal = dropdowns.getByRole('combobox', {name: '기본'})
  const disabled = dropdowns.getByRole('combobox', {name: '비활성'})
  const invalid = dropdowns.getByRole('combobox', {name: '오류'})
  await expect(disabled).toBeDisabled()
  await expect(invalid).toHaveAttribute('aria-invalid', 'true')
  await normal.focus()
  await normal.press('ArrowDown')
  await checkMenu(page, normal)
  await normal.press('ArrowDown')
  await expect(normal).toHaveAttribute('value', 'random')
  await normal.press('Enter')
  await expect(normal).toHaveAttribute('value', 'single')
  await expect(normal).toBeFocused()
  await normal.press('End')
  await normal.press('Escape')
  await expect(normal).toHaveAttribute('value', 'single')
  await normal.click()
  await page.getByRole('heading', {name: 'UI 디자인 시스템'}).click()
  await expect(normal).toHaveAttribute('aria-expanded', 'false')
  await normal.focus()
  await normal.press('Tab')
  await expect(invalid).toBeFocused()
  await selectChoice(page, invalid, 'close-binary')
  await expect(normal).toHaveAttribute('value', 'close-binary')
  await page.getByRole('button', {name: '무작위'}).first().click()
  await expect(normal).not.toHaveAttribute('value', 'close-binary')
  await sequential(await dropdowns.getByRole('combobox').all(), checkSpacing)
  await normal.click()
  await checkMenu(page, normal)
  if (directory !== undefined) {
    await page.screenshot({path: `${directory}/desktop-menu.png`})
  }
  await normal.press('Escape')
  await page.setViewportSize({height: 844, width: 390})
  await normal.scrollIntoViewIfNeeded()
  await normal.click()
  await checkMenu(page, normal)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (directory !== undefined) {
    await page.screenshot({path: `${directory}/mobile-menu.png`})
  }
  await normal.press('Escape')
  const picker = page.getByRole('group', {exact: true, name: '구간'}).first()
  const single = page.getByRole('group', {exact: true, name: '구간'}).last()
  await expect(single.getByRole('combobox')).toBeDisabled()
  const section = picker.getByRole('combobox')
  await expect(picker.getByRole('button', {name: '구간 1'})).toBeDisabled()
  await selectChoice(page, section, '2')
  await expect(picker.getByRole('button', {name: '구간 3'})).toBeDisabled()
  await picker.getByRole('button', {name: '구간 2'}).click()
  await expect(section).toHaveAttribute('value', '1')
  await expect(page.getByText('식량 재배 기술 연구', {exact: true})).toBeVisible()
  if (directory !== undefined) {
    await page.setViewportSize({height: 1100, width: 1440})
    await page.getByRole('heading', {name: 'UI 디자인 시스템'}).scrollIntoViewIfNeeded()
    await page.screenshot({fullPage: true, path: `${directory}/design-system.png`})
  }
  const token = page.getByRole('button', {exact: true, name: '모함 아크'})
  await token.click()
  await expect(token).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', {name: '모함 아크 삭제'}).click()
  await expect(token).toHaveCount(0)
  const palette = page.getByRole('region', {name: '색상'})
  const signal = palette.getByLabel('signal', {exact: true})
  const hull = palette.getByLabel('hull-face', {exact: true})
  await expect(palette.locator('input[type=color]')).toHaveCount(18)
  const original = palette.getByRole('button', {exact: true, name: '오리지널'})
  const ocean = palette.getByRole('button', {exact: true, name: '심해'})
  await expect(original).toHaveAttribute('aria-pressed', 'true')
  await ocean.click()
  await expect(ocean).toHaveAttribute('aria-pressed', 'true')
  await expect(signal).not.toHaveValue('#94d7c6')
  await expect(hull).not.toHaveValue('#99aaad')
  const oceanColors = await palette
    .locator('input[type=color]')
    .evaluateAll((inputs) => inputs.map((input) => input.value))
  await page.reload()
  await expect(ocean).toHaveAttribute('aria-pressed', 'true')
  assert.deepEqual(
    await palette
      .locator('input[type=color]')
      .evaluateAll((inputs) => inputs.map((input) => input.value)),
    oceanColors,
  )
  await sequential(
    [
      ['황혼', '#d9adf1'],
      ['적색왜성', '#ffad83'],
    ],
    async ([name, expected]) => {
      const preset = palette.getByRole('button', {exact: true, name})
      await preset.click()
      await expect(preset).toHaveAttribute('aria-pressed', 'true')
      await expect(signal).toHaveValue(expected)
    },
  )
  await ocean.click()
  if (directory !== undefined) {
    await palette.screenshot({path: `${directory}/palettes.png`})
  }
  await original.click()
  await expect(signal).toHaveValue('#94d7c6')
  await expect(hull).toHaveValue('#99aaad')
  await palette.locator('input[type=color]').evaluateAll((inputs) => {
    const change = (token, color) => {
      const input = inputs.find((element) => element.getAttribute('aria-label') === token)
      input.value = color
      input.dispatchEvent(new Event('input', {bubbles: true}))
    }
    change('signal', '#db8326')
    change('hull-face', '#d3cabd')
    change('panel', '#123456')
    change('panel', '#141414')
  })
  await expect(signal).toHaveValue('#db8326')
  await expect(hull).toHaveValue('#d3cabd')
  await expect(palette.getByLabel('panel', {exact: true})).toHaveValue('#141414')
  await expect(page.locator('html')).toHaveCSS('--ttx-panel', '20 20 20')
  await expect(original).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.s-action').first()).toHaveCSS('background-color', 'rgb(219, 131, 38)')
  await page.reload()
  await expect(signal).toHaveValue('#db8326')
  await expect(hull).toHaveValue('#d3cabd')
  await expect(page.locator('.s-action').first()).toHaveCSS('background-color', 'rgb(219, 131, 38)')
  await signal.fill('#94d7c6')
  assert.ok(journeyToken)
  assert.equal(await page.evaluate(() => localStorage.getItem('to-the-x:journey')), journeyToken)
  await page.goto(baseURL)
  const ready = {
    ...saved,
    armor: 100,
    hull: 100,
    mothership: {kind: 'ready'},
    sections: 3,
  }
  const second = {...ready, shipId: 'mothership-two', shipName: `${ready.shipName} 2`}
  ready.fleet = [second]
  await importSave(page, ready)
  await page
    .getByRole('navigation', {name: '보기 선택'})
    .getByRole('button', {exact: true, name: '거점'})
    .click()
  const bases = page.getByRole('combobox', {name: '거점'})
  await bases.click()
  await checkMenu(page, bases)
  if (directory !== undefined) {
    await page.screenshot({path: `${directory}/base-menu.png`})
  }
  const shipOption = `${second.shipName} · 모함`
  await page.getByRole('option', {exact: true, name: shipOption}).click()
  await expect(bases).toHaveAttribute('value', second.shipId)
  await expect(bases).toHaveText(shipOption)
  await page.getByRole('button', {name: '단면 / 모듈 배치'}).click()
  const sectionLine = page.getByRole('group', {name: '단면 / 모듈 배치'}).locator('circle').first()
  await expect(sectionLine).toHaveCSS('stroke', 'rgba(211, 202, 189, 0.75)')
  await page.getByRole('button', {exact: true, name: '일시정지'}).click()
  await expect(page.getByRole('button', {exact: true, name: '재생'})).toBeVisible()
  await selectChoice(page, bases, `station:${saved.origin.planet}`)
  const home = saved.planets.find(({id}) => id === saved.origin.planet)
  const station = page.getByRole('group', {name: `${home.name} · 우주정거장`}).locator('canvas')
  const originalStation = await station.screenshot()
  const bufferCalls = await station.evaluateHandle((canvas) => {
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (context === null) {
      throw new Error('Station canvas has no WebGL context')
    }
    let created = 0
    let deleted = 0
    const create = context.createBuffer.bind(context)
    const remove = context.deleteBuffer.bind(context)
    context.createBuffer = () => {
      created += 1
      return create()
    }
    context.deleteBuffer = (buffer) => {
      deleted += 1
      remove(buffer)
    }
    return () => ({created, deleted})
  })
  await station.evaluate(async (canvas) => {
    const changePage = (hash) => {
      history.replaceState(null, '', hash)
      globalThis.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    await new Promise(requestAnimationFrame)
    changePage('#/experiments/design-system')
    await Promise.resolve()
    const input = document.querySelector('input[aria-label="hull-face"]')
    if (input === null || canvas.clientWidth !== 0) {
      throw new Error('Theme input must be available while the station is hidden')
    }
    input.value = '#ee14de'
    input.dispatchEvent(new Event('input', {bubbles: true}))
    await Promise.resolve()
    if (document.documentElement.style.getPropertyValue('--ttx-hull-face') !== '238 20 222') {
      throw new Error('Theme color must be applied before returning to the station')
    }
    changePage('#')
  })
  await expect.poll(async () => (await station.screenshot()).equals(originalStation)).toBe(false)
  assert.deepEqual(await bufferCalls.evaluate((read) => read()), {created: 0, deleted: 0})
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify({
      bases: true,
      commandTags: true,
      gamePreserved: true,
      keyboard: true,
      lightDismiss: true,
      mobile: true,
      sectionPicker: true,
      spacing,
      theme: true,
    }),
  )
} finally {
  await browser.close()
}
