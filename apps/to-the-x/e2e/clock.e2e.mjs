import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {journeyMonthMinute, monthMilliseconds} from '../src/game/journey-time.ts'
import {baseURL, queueCommand, startJourney, viewportFits} from './session.mjs'

const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const context = await browser.newContext({viewport: {height: 640, width: 320}})
  const page = await context.newPage()
  await page.clock.install()
  await startJourney(page, false)
  const token = await page.evaluate(() => localStorage.getItem('to-the-x:journey'))
  const read = async () => {
    const response = await context.request.get(`${baseURL}/api/game/journey`, {
      headers: {Authorization: `Bearer ${token}`},
    })
    assert.ok(response.ok())
    return (await response.json()).snapshot
  }
  const pause = page.getByRole('button', {exact: true, name: '일시정지'})
  const resume = page.getByRole('button', {exact: true, name: '재생'})
  const date = page.getByTestId('turn')
  const time = page.locator('header time')
  const zoom = page.getByRole('button', {exact: true, name: '지도 확대'})
  const expectMapButtonStyle = async (button) => {
    await date.hover()
    const radius = await zoom.evaluate((element) => getComputedStyle(element).borderTopLeftRadius)
    await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(button).toHaveCSS('border-top-width', '0px')
    await expect(button).toHaveCSS('border-top-left-radius', radius)
  }
  await expect(pause).toBeInViewport()
  await expect(time).toBeInViewport()
  await expect(time).toHaveText(/^\d{2}:\d{2}$/u)
  const runningTime = await time.innerText()
  await expect(time).not.toHaveText(runningTime)
  await expectMapButtonStyle(pause)
  await pause.click()
  await expect(resume).toBeVisible()
  const pausedTime = await time.innerText()
  await expectMapButtonStyle(resume)
  const paused = await read()
  assert.equal(paused.clock.paused, true)
  assert.equal(paused.clock.developmentSpeed, false)
  assert.equal(paused.clock.dayMinutes, 1)
  assert.ok(paused.clock.monthAt - paused.clock.serverNow > monthMilliseconds(1) - 10_000)
  const home = paused.state.planets.find(({id}) => id === paused.state.origin.planet)
  const queued = await queueCommand(
    page,
    [
      {key: 'action', label: '명령', text: '모함 건조'},
      {key: 'target', label: '대상', text: `${home.name} · 우주정거장`},
    ],
    '명령 등록',
  )
  const pending = page.getByRole('list', {name: '명령 등록'})
  await expect(pending).toContainText('건조')
  await expect(pending.getByText('남은 60일', {exact: true})).toBeVisible()
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  const settings = page.getByRole('dialog', {name: '기록과 설정'})
  const pace = settings.getByRole('group', {name: '게임 1일'})
  await expect(pace.getByRole('button', {exact: true, name: '1분'})).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await pace.getByRole('button', {exact: true, name: '10분'}).click()
  await expect(pace.getByRole('button', {exact: true, name: '10분'})).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const slower = await read()
  assert.equal(slower.clock.dayMinutes, 10)
  assert.equal(journeyMonthMinute(slower.clock), journeyMonthMinute(paused.clock))
  const speed = settings.getByRole('checkbox', {name: '개발용 속도'})
  await speed.click()
  await expect(speed).toBeChecked()
  await expect.poll(async () => (await read()).clock.developmentSpeed).toBe(true)
  await settings.getByRole('button', {name: '설정 닫기'}).click()
  await expect(pending.getByText('남은 5분', {exact: true})).toBeVisible()
  await expect(pending.getByRole('button', {name: /포기$/u})).toBeVisible()
  await pending.getByRole('button', {name: /일시 중지$/u}).click()
  await expect(pending.getByRole('button', {name: /재개$/u})).toBeVisible()
  assert.equal(queued.state.mothership.kind, 'unbuilt')
  assert.equal(queued.clock.workAt, null)
  await page.reload()
  await expect(resume).toBeVisible()
  await expect(pending.getByText('남은 5분', {exact: true})).toBeVisible()
  await expect(pending.getByRole('button', {name: /재개$/u})).toBeVisible()
  const pausedDate = await date.innerText()
  await page.clock.fastForward(4000)
  await expect(date).toHaveText(pausedDate)
  await expect(time).toHaveText(pausedTime)
  assert.equal((await read()).clock.serverNow, paused.clock.serverNow)

  await resume.click()
  await expect(pending).toBeHidden()
  const ongoing = page.getByRole('list', {name: '진행 중인 명령'})
  const resumeWork = ongoing.getByRole('button', {name: /건조.*재개$/u})
  await expect(resumeWork).toBeVisible()
  assert.equal((await read()).clock.workAt, null)
  await resumeWork.click()
  await expect.poll(async () => (await read()).state.mothership.kind).toBe('ready')
  await expect(pause).toBeVisible()
  await expect(date).toHaveText(pausedDate)
  await expect(time).not.toHaveText(pausedTime)
  await expect
    .poll(async () => (await read()).clock.serverNow)
    .toBeGreaterThan(paused.clock.serverNow)
  await viewportFits(page)

  const pollRequest = (request) => request.url().includes('/api/game/journey?after=')
  const aborted = page.waitForEvent('requestfailed', {predicate: pollRequest})
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {configurable: true, value: 'hidden'})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await aborted
  const hidden = await read()
  assert.equal((await read()).clock.serverNow, hidden.clock.serverNow)
  assert.equal(hidden.clock.paused, false)
  const resumedPoll = page.waitForRequest(pollRequest)
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await resumedPoll
  await expect
    .poll(async () => (await read()).clock.serverNow)
    .toBeGreaterThan(hidden.clock.serverNow)

  await page.close()
  const closed = await read()
  assert.equal((await read()).clock.serverNow, closed.clock.serverNow)
  const reopened = await context.newPage()
  await reopened.goto(baseURL)
  await expect(reopened.getByRole('button', {name: '일시정지'})).toBeVisible()
  await expect
    .poll(async () => (await read()).clock.serverNow)
    .toBeGreaterThan(closed.clock.serverNow)
  console.log(
    'PASS: mobile game time, persisted pause, background and closed-tab freeze, and foreground resume',
  )
} finally {
  await browser.close()
}
