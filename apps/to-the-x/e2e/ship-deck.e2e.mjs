import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {exportSave, importSave, selectChoice, startJourney} from './session.mjs'

const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({viewport: {height: 900, width: 1440}})
  page.setDefaultTimeout(10000)
  await startJourney(page)
  const saved = await exportSave(page)
  const ready = {
    ...saved,
    armor: 100,
    hull: 100,
    modules: {cloning: 2, 'construction-yard': 1, fertility: 1, reactor: 1, storage: 10, warp: 1},
    mothership: {kind: 'ready'},
    sections: 2,
  }
  const other = {...ready, sections: 3, shipId: 'mothership-two', shipName: `${ready.shipName} 2`}
  await importSave(page, {...ready, fleet: [other]})
  await page.getByRole('button', {exact: true, name: '거점'}).click()
  await selectChoice(page, page.getByRole('combobox', {name: '거점'}), saved.shipId)

  const inspector = page.getByRole('complementary', {name: '관측 정보'})
  const picker = page.getByRole('group', {exact: true, name: '구간'}).getByRole('combobox')
  const mode = page.getByRole('button', {exact: true, name: '단면 / 모듈 배치'})
  const cutaway = page
    .getByRole('group', {name: '단면 / 모듈 배치'})
    .filter({has: page.locator('circle')})
  const locateModule = async (name, section) => {
    await inspector.getByRole('button', {exact: true, name: '설비'}).click()
    await inspector
      .getByRole('region', {name: '설비'})
      .getByRole('button', {exact: true, name})
      .click()
    await expect(mode).toHaveAttribute('aria-pressed', 'true')
    await expect(picker).toHaveText(`구간 ${section}`)
    await expect(
      cutaway.getByRole('button', {exact: true, name, pressed: true}).first(),
    ).toBeVisible()
  }

  await expect(mode).toHaveAttribute('aria-pressed', 'false')
  await locateModule('클론 장치', 2)
  await expect(inspector.getByRole('heading', {exact: true, name: '클론 장치'})).toBeVisible()
  await page.getByRole('button', {name: '축 방향 측면'}).click()
  await locateModule('클론 장치', 2)
  await locateModule('체외수정 장치', 2)
  await locateModule('워프 장치', 1)
  await locateModule('체외수정 장치', 1)

  await page.setViewportSize({height: 900, width: 420})
  await page.getByRole('button', {exact: true, name: '정보'}).click()
  await locateModule('클론 장치', 2)
  await expect(page.getByRole('button', {exact: true, name: '정보'})).toBeVisible()

  await page.setViewportSize({height: 900, width: 1440})
  const bases = page.getByRole('combobox', {name: '거점'})
  const orbit = page.getByRole('button', {exact: true, name: '3D 전체 보기'})
  const side = page.getByRole('button', {exact: true, name: '축 방향 측면'})
  await page.getByRole('button', {exact: true, name: '항성계'}).click()
  await page.getByRole('button', {exact: true, name: '거점'}).click()
  await expect(mode).toHaveAttribute('aria-pressed', 'true')
  await expect(picker).toHaveText('구간 2')

  await selectChoice(page, bases, other.shipId)
  await expect(orbit).toHaveAttribute('aria-pressed', 'true')
  await expect(picker).toHaveText('구간 1')
  await side.click()
  await selectChoice(page, picker, '2')
  await selectChoice(page, bases, saved.shipId)
  await expect(mode).toHaveAttribute('aria-pressed', 'true')
  await expect(picker).toHaveText('구간 2')
  await selectChoice(page, bases, other.shipId)
  await expect(side).toHaveAttribute('aria-pressed', 'true')
  await expect(picker).toHaveText('구간 3')
  await orbit.click()
  await selectChoice(page, bases, saved.origin.planet)
  await selectChoice(page, bases, other.shipId)
  await expect(orbit).toHaveAttribute('aria-pressed', 'true')
  await expect(picker).toHaveText('구간 3')
  console.log('Ship deck views and sections persist independently across navigation')
} finally {
  await browser.close()
}
