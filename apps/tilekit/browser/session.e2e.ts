import {expect, test} from 'playwright/test'
import {devBundle, enableDevUpdates} from './fixtures/dev.js'

test('rejects duplicate startup without replacing the running session or breaking stop', async ({
  page,
}) => {
  await page.goto('/?example=frames')
  const pair = page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'})
  await expect(pair).toBeEnabled()
  const duplicate = await page.evaluate(async () => {
    const engine = await import(new URL('./engine/tilekit.js', location.href).href)
    try {
      engine.start_preview('return function() end')
      return ''
    } catch (error) {
      return String(error)
    }
  })
  await expect(duplicate).toContain('이미 시작')
  await pair.click()
  await expect(page.locator('#frame-state')).toContainText('누적 입력 2 · flush 1')
  await page.getByRole('button', {exact: true, name: '종료'}).click()
  await expect(page.getByRole('button', {exact: true, name: '종료됨'})).toBeVisible()
  const restart = await page.evaluate(async () => {
    const engine = await import(new URL('./engine/tilekit.js', location.href).href)
    try {
      engine.start_preview('return function() end')
      return ''
    } catch (error) {
      return String(error)
    }
  })
  await expect(restart).toContain('이미 시작')
  await expect(page.locator('#error')).toBeHidden()
})

test('stops the game while the optional dev bundle is still loading', async ({page}) => {
  await enableDevUpdates(page)
  let releaseBundle: (() => void) | undefined
  const ready = new Promise<void>((resolve) => {
    releaseBundle = resolve
  })
  const requested = page.waitForRequest(devBundle)
  await page.route(devBundle, async (route) => {
    await ready
    await route.continue()
  })
  await page.goto('/?example=frames', {waitUntil: 'commit'})
  await requested
  try {
    await page.getByRole('button', {exact: true, name: '종료'}).click()
    await expect(page.getByRole('button', {name: '종료됨'})).toBeVisible({timeout: 4_000})
  } finally {
    releaseBundle?.()
  }
})

test('can stop a running game after the optional dev bundle fails to load', async ({page}) => {
  await enableDevUpdates(page)
  await page.route(devBundle, (route) => route.abort())
  await page.goto('/?example=frames')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', {exact: true, name: '종료'}).click()
  await expect(page.getByRole('button', {name: '종료됨'})).toBeVisible({timeout: 4_000})
})

test('updates preview controls from startup through a failed asynchronous shutdown', async ({
  page,
}) => {
  let releaseScript: (() => void) | undefined
  const startup = new Promise<void>((resolve) => {
    releaseScript = resolve
  })
  await page.route('**/assets/sound.luau', async (route) => {
    await startup
    await route.fulfill({
      body: `return function()
        return function()
          engine.next_frame()
          engine.default_scene.block_at({x = 0, y = 0, z = 1.5})
        end
      end`,
    })
  })
  const stop = page.locator('#stop')
  const audio = page.getByRole('button', {includeHidden: true, name: '소리 켜기'})
  try {
    await page.goto('/?example=sound', {waitUntil: 'commit'})
    await expect(stop).toBeDisabled()
    await expect(page.locator('#enable-audio')).toHaveCount(1)
    await expect(page.locator('#enable-audio')).toBeHidden()
  } finally {
    releaseScript?.()
  }

  await expect(stop).toBeEnabled()
  await expect(audio).toBeVisible()
  await expect(audio).toBeEnabled()
  const busyStates = await stop.evaluateHandle((button) => {
    const states: (string | null)[] = []
    const observer = new MutationObserver((changes) => {
      states.push(...changes.map((change) => change.oldValue))
    })
    observer.observe(button, {attributeFilter: ['aria-busy'], attributeOldValue: true})
    return {observer, states}
  })
  try {
    await stop.click()
    await expect(stop).toHaveText('종료 오류')
    expect(await busyStates.evaluate(({states}) => states)).toContain('true')
    await expect(stop).not.toHaveAttribute('aria-busy')
    await expect(stop).toBeDisabled()
    await expect(audio).toBeVisible()
    await expect(audio).toBeDisabled()
    await expect(page.getByRole('alert')).toContainText('격자 좌표는 허용 범위의 정수여야 합니다.')
  } finally {
    await busyStates.evaluate(({observer}) => observer.disconnect())
    await busyStates.dispose()
  }
})

test('cancels an in-flight Luau update when the game stops', async ({page}) => {
  await enableDevUpdates(page)
  const path = '/assets/frames.luau'
  let startup = true
  let updateRequested: (() => void) | undefined
  const pendingUpdate = new Promise<void>((resolve) => {
    updateRequested = resolve
  })
  await page.route(`**${path}`, (route) => {
    if (startup) {
      startup = false
      return route.continue()
    }
    updateRequested?.()
  })
  await page.route('**/__tilekit_events?*', (route) =>
    route.fulfill({
      body: `data: ${JSON.stringify({kind: 'script', path: path.slice(1)})}\n\n`,
      contentType: 'text/event-stream',
    }),
  )
  await page.goto('/?example=frames', {waitUntil: 'commit'})
  await pendingUpdate
  const failure = page.waitForEvent('requestfailed', {
    predicate: (request) => new URL(request.url()).pathname === path,
    timeout: 6_000,
  })
  await page.getByRole('button', {exact: true, name: '종료'}).click()
  await expect(page.getByRole('button', {name: '종료됨'})).toBeVisible()
  const request = await failure
  expect(request.failure()?.errorText).toContain('ERR_ABORTED')
})

test('applies a nested Luau module update within the same page', async ({page}) => {
  await enableDevUpdates(page)
  const path = 'frames/message.luau'
  let releaseUpdate: (() => void) | undefined
  const update = new Promise<void>((resolve) => {
    releaseUpdate = resolve
  })
  let moduleSource = 'return function() return "first version" end'
  await page.route('**/assets/luau-modules.json', (route) => route.fulfill({json: [path]}))
  await page.route('**/assets/frames.luau', (route) =>
    route.fulfill({
      body: 'local view = require("./frames/message")\nreturn function() return nil, view end',
      contentType: 'text/plain',
    }),
  )
  await page.route(`**/assets/${path}`, (route) =>
    route.fulfill({
      body: moduleSource,
      contentType: 'text/plain',
    }),
  )
  await page.route('**/__tilekit_events?*', async (route) => {
    await update
    await route.fulfill({
      body: `data: ${JSON.stringify({kind: 'scripts', paths: [`assets/${path}`]})}\n\n`,
      contentType: 'text/event-stream',
    })
  })
  try {
    await page.goto('/?example=frames', {waitUntil: 'domcontentloaded'})
    const status = page.locator('#example-state')
    await expect(status).toHaveText('first version')
    let navigations = 0
    page.on('framenavigated', () => {
      navigations += 1
    })
    moduleSource = 'return function() return "new module version" end'
    releaseUpdate?.()
    await expect(status).toHaveText('new module version')
    await expect(page.locator('#error')).toBeHidden()
    expect(navigations).toBe(0)
  } finally {
    releaseUpdate?.()
  }
})
