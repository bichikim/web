import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {exportSave, journeyMonth, queueCommand, startJourney, viewportFits} from './session.mjs'

const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({viewport: {height: 844, width: 390}})
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/game/exploration/story', (route) => route.abort())
  await startJourney(page)
  const initial = await exportSave(page)
  const home = initial.planets.find((planet) => planet.id === initial.origin.planet)
  const commands = page.getByRole('list', {name: '진행 중인 명령'})
  const build = await queueCommand(page, [
    {key: 'action', label: '명령', text: '모함 건조'},
    {key: 'target', label: '대상', text: `${home.name} · 우주정거장`},
  ])
  assert.ok(build.clock.workAt - build.clock.serverNow <= 2000)
  await expect(commands).toBeHidden()
  await expect(page.getByTestId('turn')).toHaveText(journeyMonth())
  const completed = await exportSave(page)
  assert.equal(completed.mothership.kind, 'ready')

  const target = completed.planets.find(
    (planet) => planet.id !== home.id && planet.system === home.system && planet.belt === undefined,
  )
  assert.ok(target)
  const voyage = await queueCommand(page, [
    {key: 'action', label: '명령', text: '행성으로 항해'},
    {key: 'target', label: '대상', text: target.name},
    {key: 'amount', label: '일별 투입 에너지', text: '0.033'},
  ])
  assert.equal(voyage.state.location.allocation, 1)
  const id = voyage.state.shipId ?? 'mothership'
  const window = voyage.clock.cruise[id]
  assert.ok(window)
  assert.ok(window.endsAt - window.startedAt <= 2000)
  const landmarks = await page.evaluate(
    async ({snapshot, id}) => {
      const [{drawChart}, {createStarField}, {galaxyCatalog}] = await Promise.all([
        import('/src/rendering/chart.ts'),
        import('/src/rendering/star-field.ts'),
        import('/src/game/generation/galaxy.ts'),
      ])
      const {clock, state} = snapshot
      const window = clock.cruise[id]
      const localTime = Date.now()
      const renderAt = (now) => {
        const field = createStarField(galaxyCatalog(state))
        const view = drawChart(
          {
            clock: {...clock, receivedAt: localTime, serverNow: now},
            selection: id,
            state,
            system: state.location.system,
            view: 'system',
          },
          field,
        )
        view.animate(0)
        const point = view.landmark(id)
        field.scene.removeFromParent()
        view.scene.destroy({children: true})
        field.destroy()
        return point
      }
      return [
        renderAt(window.startedAt),
        renderAt((window.startedAt + window.endsAt) / 2),
        renderAt(window.endsAt),
      ]
    },
    {id, snapshot: voyage},
  )
  const travel = Math.hypot(landmarks[2].x - landmarks[0].x, landmarks[2].y - landmarks[0].y)
  const firstHalf = Math.hypot(landmarks[1].x - landmarks[0].x, landmarks[1].y - landmarks[0].y)
  assert.ok(travel > 1 && Math.abs(firstHalf / travel - 0.5) < 0.2, JSON.stringify(landmarks))
  await expect(commands).toBeHidden()
  const arrived = await exportSave(page)
  assert.deepEqual(arrived.location, {kind: 'orbit', planet: target.id, system: home.system})
  await page.reload()
  await expect(page.getByTestId('turn')).toHaveText(journeyMonth())
  assert.deepEqual((await exportSave(page)).location, arrived.location)
  await viewportFits(page)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: server construction, animated Pixi cruise positions, arrival, reload and mobile bounds',
  )
} finally {
  await browser.close()
}
