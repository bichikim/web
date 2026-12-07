import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {dayMilliseconds, DEFAULT_JOURNEY_DAY} from '../src/game/journey-time.ts'
import {
  baseURL,
  clearCommand,
  exportSave,
  journeyMonth,
  queueCommand,
  selectChoice,
  sequential,
  startJourney,
  viewportFits,
} from './session.mjs'
const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage()
  await page.clock.install()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await startJourney(page)
  const initial = await exportSave(page)
  const metal = page.getByRole('button', {exact: true, name: '금속'})
  await expect(metal).toContainText('/일')
  await metal.hover()
  await expect(metal).toHaveCSS('cursor', 'pointer')
  await expect(page.getByRole('button', {exact: true, name: '희귀 재료'})).toBeDisabled()
  await metal.click()
  await expect(page.getByRole('dialog', {exact: true, name: '금속'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', {exact: true, name: '금속'})).toBeHidden()
  const energy = page.getByRole('button', {exact: true, name: '에너지'})
  await expect(energy).toContainText('+1.2/일')
  await energy.click()
  const power = page.getByRole('dialog', {exact: true, name: '에너지'})
  await expect(power.getByText('발전량', {exact: true})).toBeVisible()
  await expect(power.getByText('소비량', {exact: true})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(power).toBeHidden()
  const home = initial.planets.find((planet) => planet.id === initial.origin.planet)
  const assigned = Object.values(home.professions).reduce((sum, count) => sum + count, 0)
  await expect(page.getByRole('button', {exact: true, name: '인구'})).toContainText(
    `${home.population - assigned} / ${home.population}`,
  )
  await sequential(
    [
      {height: 768, width: 1366},
      {height: 600, width: 1024},
      {height: 640, width: 320},
      {height: 844, width: 390},
      {height: 640, width: 639},
      {height: 640, width: 640},
      {height: 390, width: 844},
    ],
    async (size) => {
      await page.setViewportSize(size)
      const submit = page.getByRole('button', {name: '명령 시작'})
      await expect(page.getByRole('button', {name: '턴 마무리'})).toHaveCount(0)
      await expect(submit).toBeInViewport()
      if (size.width < 640) {
        await expect(submit).toHaveText('✓', {useInnerText: true})
        await expect(submit).toHaveCSS('width', '44px')
        await expect(submit).toHaveCSS('height', '44px')
      } else {
        await expect(submit).toHaveText(/명령 시작/u, {useInnerText: true})
      }
      const button = await submit.boundingBox()
      const input = await page.getByRole('combobox', {name: '명령'}).boundingBox()
      assert.ok(input.x + input.width <= button.x && input.y < button.y + button.height)
      const resources = page.getByLabel('거점 자원', {exact: true})
      await expect(resources.getByTestId('turn')).toHaveText(journeyMonth())
      await expect(resources.getByTestId('turn')).toBeInViewport()
      await expect(resources.locator('time')).toBeInViewport()
      const rows = await resources
        .getByRole('button', {name: /^(금속|합금|식량|소모품|희귀 재료|인구|에너지)$/u})
        .evaluateAll((buttons) =>
          Object.values(Object.groupBy(buttons, (button) => button.parentElement.offsetTop)).map(
            (row) => row.length,
          ),
        )
      assert.deepEqual(rows, [4, 3])
      const navigation = page.getByRole('navigation', {name: '보기 선택'})
      const encyclopedia = navigation.getByRole('link', {name: '백과사전'})
      await expect(encyclopedia).toBeInViewport()
      await expect(encyclopedia).toHaveCSS('text-decoration-line', 'none')
      await expect(navigation.getByRole('button', {name: '설정'})).toBeInViewport()
      await viewportFits(page)
      assert.ok(!(await page.getByRole('main').innerText()).includes('TO THE X'))
      const information = page.getByLabel('관측 정보', {exact: true})
      if (size.width < 768) {
        await page.getByRole('button', {exact: true, name: '정보'}).click()
      }
      await expect(information).toBeVisible()
      await information.getByRole('button', {exact: true, name: '설비'}).click()
      await expect(information.getByRole('region', {name: '설비'})).toBeInViewport()
      await viewportFits(page)
      if (size.width < 768) {
        await page.getByRole('button', {exact: true, name: '지도'}).click()
      }
      await page.getByRole('button', {exact: true, name: '설정'}).click()
      await expect(page.getByRole('dialog', {name: '기록과 설정'})).toBeInViewport()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', {exact: true, name: '설정'})).toBeFocused()
    },
  )
  await page.setViewportSize({height: 768, width: 1366})
  const inspector = page.getByRole('complementary', {name: '관측 정보'})
  const toggle = page.getByRole('button', {exact: true, name: '정보'})
  const map = page.getByRole('region', {name: '항해 지도'})
  const openWidth = (await map.boundingBox()).width
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(inspector).toBeHidden()
  await expect.poll(async () => (await map.boundingBox()).width).toBeGreaterThan(openWidth)
  await toggle.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(inspector).toBeVisible()
  await expect.poll(async () => (await map.boundingBox()).width).toBe(openWidth)
  await inspector.getByRole('button', {exact: true, name: '효과'}).click()
  const effects = inspector.getByRole('region', {name: '효과'})
  await expect(effects).toContainText('멸망의 공포')
  await expect(effects).toContainText('항성 폭주')
  const remaining = effects.getByText(/^\d+일$/u)
  const pause = page.getByRole('button', {exact: true, name: '일시정지'})
  const resume = page.getByRole('button', {exact: true, name: '재생'})
  const flareDeadline = 300
  await expect(effects).toContainText(/항성 폭주까지\s*\d+일/u)
  await pause.click()
  await expect(resume).toBeVisible()
  const pausedReading = await remaining.innerText()
  const journeyDay = (await page.getByTestId('turn').innerText()).match(/\d+/u)?.[0]
  assert.equal(Number.parseInt(pausedReading, 10) + Number(journeyDay), flareDeadline + 1)
  await resume.click()
  await expect(pause).toBeVisible()
  await page.clock.fastForward(dayMilliseconds(DEFAULT_JOURNEY_DAY))
  await expect(remaining).toHaveText(`${Number.parseInt(pausedReading, 10) - 1}일`)
  await expect(effects).toContainText('제거 불가')
  await effects.getByRole('link', {name: '항성 폭주'}).click()
  await expect(page.getByRole('heading', {exact: true, name: '항성 폭주'})).toBeVisible()
  await expect
    .poll(async () =>
      page.getByRole('img', {name: '항성 폭주'}).evaluate((image) => image.naturalWidth),
    )
    .toBeGreaterThan(0)
  await page.goto(`${baseURL}/#/encyclopedia/effects/ecological-collapse`)
  await expect(page.getByRole('heading', {exact: true, name: '생태계 붕괴'})).toBeVisible()
  await expect(page.getByText('30일마다 자연 식량원이 감소함.', {exact: false})).toBeVisible()
  await expect
    .poll(async () =>
      page.getByRole('img', {name: '생태계 붕괴'}).evaluate((image) => image.naturalWidth),
    )
    .toBeGreaterThan(0)
  await page.goto(baseURL)
  const navigation = page.getByRole('navigation', {name: '보기 선택'})
  await navigation.getByRole('button', {exact: true, name: '지휘관'}).click()
  await expect(page.getByRole('region', {name: '총지휘관'})).toContainText(home.name)
  const science = page.getByRole('region', {exact: true, name: '과학'})
  await science.getByRole('button', {name: '지휘관 추가'}).click()
  await selectChoice(page, science.getByRole('combobox', {name: '거점'}), home.id)
  await science.getByRole('button', {exact: true, name: '배치'}).click()
  await expect(science).toContainText(home.name)
  await page.reload()
  await navigation.getByRole('button', {exact: true, name: '지휘관'}).click()
  await expect(science).toContainText(home.name)
  await science.getByRole('button', {name: '배치 해제'}).click()
  await expect(science.getByRole('button', {name: '배치 해제'})).toBeDisabled()
  await navigation.getByRole('button', {exact: true, name: '항성계'}).click()
  const station = `${home.name} · 우주정거장`
  await inspector.getByRole('button', {exact: true, name: '설비'}).click()
  await expect(inspector.getByRole('region', {name: '설비'})).not.toContainText('함선 생산 시설')
  await navigation.getByRole('button', {exact: true, name: '거점'}).click()
  await selectChoice(page, page.getByRole('combobox', {name: '거점'}), `station:${home.id}`)
  await expect(
    page.getByRole('region', {name: '항해 지도'}).getByRole('heading', {name: station}),
  ).toBeVisible()
  await expect(
    page.getByRole('region', {name: '항해 지도'}).getByRole('button', {name: /함선 생산 시설/u}),
  ).toBeVisible()
  await page.getByRole('button', {name: '항성계에서 보기'}).click()
  await expect(inspector.getByRole('heading', {exact: true, name: station})).toBeVisible()
  await page.setViewportSize({height: 640, width: 320})
  const construction = page.getByRole('region', {name: '텍스트 명령'})
  await construction.getByRole('combobox', {name: '명령'}).fill('모함 건조')
  await construction.getByRole('option', {exact: true, name: '모함 건조'}).click()
  const materials = construction.getByText('금속 80 · 합금 24 · 소모품 8', {exact: true})
  await expect(materials).toBeInViewport()
  await viewportFits(page)
  await construction.getByRole('button', {name: '명령 시작'}).click()
  const running = page.getByRole('list', {name: '진행 중인 명령'})
  await expect(running).toContainText('남은')
  await expect(running).toHaveCount(0)
  await expect(page.getByLabel('거점 자원', {exact: true}).getByTestId('turn')).toHaveText(
    journeyMonth(),
  )
  const completed = await exportSave(page)
  assert.equal(completed.mothership.kind, 'ready')
  const orders = page.getByRole('region', {name: '텍스트 명령'})
  await clearCommand(page)
  const input = orders.getByRole('combobox')
  await input.fill(home.name)
  await orders.getByRole('option', {exact: true, name: home.name}).click()
  await input.fill('물자')
  await expect(orders.getByRole('option', {name: '물자·인원 이송'})).toBeVisible()
  await expect(orders.getByRole('option', {name: '고향에서 물자 적재'})).toHaveCount(0)
  const loaded = await queueCommand(page, [
    {key: 'target', label: '대상', text: home.name},
    {key: 'action', label: '명령', text: '물자·인원 이송'},
    {key: 'direction', label: '방향', text: '가져오기'},
    {key: 'transferResource', label: '자원', text: '금속'},
    {key: 'amount', label: '수량', text: '20'},
  ])
  assert.equal(loaded.state.cargo.metal, completed.cargo.metal + 20)
  const unloaded = await queueCommand(page, [
    {key: 'target', label: '대상', text: completed.shipName},
    {key: 'action', label: '명령', text: '물자·인원 이송'},
    {key: 'target', label: '대상', text: home.name},
    {key: 'direction', label: '방향', text: '내보내기'},
    {key: 'transferResource', label: '자원', text: '금속'},
    {key: 'amount', label: '수량', text: '10'},
  ])
  assert.equal(unloaded.state.cargo.metal, loaded.state.cargo.metal - 10)
  assert.equal(
    unloaded.state.planets.find(({id}) => id === home.id).warehouse.metal,
    loaded.state.planets.find(({id}) => id === home.id).warehouse.metal + 10,
  )
  const aboard = await queueCommand(page, [
    {key: 'target', label: '대상', text: completed.shipName},
    {key: 'action', label: '명령', text: '물자·인원 이송'},
    {key: 'target', label: '대상', text: home.name},
    {key: 'direction', label: '방향', text: '가져오기'},
    {key: 'transferResource', label: '자원', text: '인구'},
    {key: 'amount', label: '수량', text: '40'},
  ])
  assert.equal(aboard.state.population, completed.population + 40)
  assert.equal(
    aboard.state.planets.find(({id}) => id === home.id).population,
    completed.planets.find(({id}) => id === home.id).population - 40,
  )
  const ashore = await queueCommand(page, [
    {key: 'target', label: '대상', text: home.name},
    {key: 'action', label: '명령', text: '물자·인원 이송'},
    {key: 'direction', label: '방향', text: '내보내기'},
    {key: 'transferResource', label: '자원', text: '인구'},
    {key: 'amount', label: '수량', text: '10'},
  ])
  assert.equal(ashore.state.population, aboard.state.population - 10)
  await viewportFits(page)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: responsive command bar, mobile command and timed completion, resources, navigation and dialogs',
  )
} finally {
  await browser.close()
}
