import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {baseURL, exportSave, journeyMonth, selectChoice, sequential} from './session.mjs'

const cases = ['random', 'single', 'close-binary', 'triple']
const directory = process.env.TO_THE_X_START_OUTPUT
const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  await sequential(cases, async (choice) => {
    const context = await browser.newContext({viewport: {height: 1000, width: 1440}})
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/api/game/exploration/story', (route) => route.abort())
      await page.goto(baseURL)
      await page.getByRole('spinbutton', {name: '세계 시드'}).fill('731')
      await selectChoice(page, page.getByRole('combobox', {name: '은하 형태'}), 'spiral')
      const composition = page.getByRole('combobox', {name: '항성계 구성'})
      await expect(composition).toHaveAttribute('value', 'random')
      await composition.click()
      await expect(page.getByRole('listbox').getByRole('option')).toHaveText([
        '랜덤',
        '단일성',
        '쌍성',
        '삼중성',
      ])
      await composition.press('Escape')
      await selectChoice(page, composition, choice)
      if (directory !== undefined && choice === 'close-binary') {
        await mkdir(directory, {recursive: true})
        await page.screenshot({path: `${directory}/briefing.png`})
        await page.setViewportSize({height: 844, width: 390})
        await composition.scrollIntoViewIfNeeded()
        await expect(composition).toBeVisible()
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await page.screenshot({path: `${directory}/briefing-mobile.png`})
        await page.setViewportSize({height: 1000, width: 1440})
      }
      await page.getByRole('button', {name: '여정 시작'}).click()
      await expect(page.getByTestId('turn')).toHaveText(journeyMonth())
      await expect(page.locator('canvas')).toBeVisible()
      const state = await exportSave(page)
      const home = state.planets.find((planet) => planet.id === state.origin.planet)
      const star = state.stars.find((entry) => entry.system === state.origin.system)
      assert.ok(home.habitat >= 0.9)
      assert.deepEqual(
        state.planets
          .filter((planet) => Math.round(planet.habitat * 100) >= 90)
          .map((planet) => planet.id),
        [home.id],
      )
      assert.ok(home.space <= home.maxSpace)
      assert.equal(state.galaxy, 'spiral')
      const count = star.companions?.length ?? 0
      switch (choice) {
        case 'single':
          assert.equal(count, 0)
          break
        case 'triple':
          assert.equal(count, 2)
          assert.equal(star.planetaryOrbit, 'circumtriple')
          assert.equal(
            home.formation.hostMass,
            star.mass + star.companions.reduce((sum, body) => sum + body.mass, 0),
          )
          break
        case 'close-binary':
          assert.equal(count, 1)
          assert.ok(home.formation.hostMass > star.mass)
          break
        case 'random':
          break
        default:
          throw new Error(`Unexpected starting choice: ${choice}`)
      }
      await page.reload()
      await expect(page.getByTestId('turn')).toHaveText(journeyMonth())
      const restored = await exportSave(page)
      assert.deepEqual(restored.origin, state.origin)
      assert.deepEqual(restored.stars, state.stars)
      if (directory !== undefined && choice === 'triple') {
        await mkdir(directory, {recursive: true})
        await page.screenshot({path: `${directory}/triple.png`})
      }
      assert.deepEqual(errors, [])
      console.log(
        JSON.stringify({choice, habitat: home.habitat, origin: state.origin, stars: count + 1}),
      )
    } finally {
      await context.close()
    }
  })
} finally {
  await browser.close()
}
