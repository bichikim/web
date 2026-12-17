import {expect, type Page, test} from 'playwright/test'

test('traverses every story boundary in both directions independently of character rendering', async ({
  page,
}) => {
  await page.setViewportSize({height: 844, width: 390})
  await page.route('**/models/**/*.poffo', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('캐릭터를 불러오지 못했어요.')
  const forward = [0, 1, 2, 3, 4, 5].map((chapter) => ({chapter, key: 'PageDown'}))
  const backward = [4, 3, 2, 1, 0, -1].map((chapter) => ({chapter, key: 'PageUp'}))
  await [...forward, ...backward].reduce(async (previous, step) => {
    await previous
    await page.keyboard.press(step.key)
    await expect(page.locator('[data-story-transition]')).toHaveCount(0)
    if (step.chapter < 0) {
      await expect(page.getByRole('navigation', {name: '체험 도구'})).toBeVisible()
    } else {
      await expect(page.locator(`[data-story-chapter="${step.chapter}"]`)).toBeVisible()
    }
  }, Promise.resolve())
})

const prepareStoryInput = async (
  page: Page,
  reducedMotion: 'no-preference' | 'reduce' = 'reduce',
) => {
  await page.emulateMedia({reducedMotion})
  await page.clock.install({time: 0})
  await page.route('**/models/**/*.poffo', (route) => route.abort())
  await page.goto('/')
  const stage = page.locator('main')
  await expect
    .poll(() =>
      stage.evaluate(
        (element) =>
          !element.dispatchEvent(new WheelEvent('wheel', {bubbles: true, cancelable: true})),
      ),
    )
    .toBe(true)
  await page.clock.pauseAt(60_000)
  const dispatchWheel = (deltaY: number) =>
    stage.dispatchEvent('wheel', {bubbles: true, cancelable: true, deltaY})
  const wheel = async (deltaY: number) => {
    await dispatchWheel(deltaY)
    await page.clock.runFor(40)
  }
  return {chapter: page.locator('[data-story-chapter]'), dispatchWheel, wheel}
}

const pauseStoryTransition = async (page: Page) => {
  await page.addStyleTag({
    content: '[data-story-transition] * { animation-play-state: paused !important; }',
  })
  const transition = page.locator('[data-story-transition]')
  const finishPhase = () =>
    transition.evaluate((element) => {
      element.getAnimations({subtree: true}).forEach((animation) => animation.finish())
    })
  const finishTransition = async () => {
    await finishPhase()
    await expect(transition).toHaveAttribute('data-story-transition', 'reveal')
    await finishPhase()
    await expect(transition).toHaveCount(0)
  }
  return {finishTransition, transition}
}

for (const delivery of ['separate animation frames', 'one animation frame'] as const) {
  test(`does not carry partial wheel input across a transition in ${delivery}`, async ({page}) => {
    const {chapter, dispatchWheel, wheel} = await prepareStoryInput(page, 'no-preference')
    const {finishTransition, transition} = await pauseStoryTransition(page)

    await page.keyboard.press('PageDown')
    await expect(transition).toHaveAttribute('data-story-transition', 'cover')
    await (delivery === 'one animation frame' ? dispatchWheel(20) : wheel(20))
    await finishTransition()
    await expect(chapter).toHaveAttribute('data-story-chapter', '0')

    await wheel(8)
    expect(await transition.count()).toBe(0)
    await wheel(20)
    await expect(transition).toHaveAttribute('data-story-transition', 'cover')
    await finishTransition()
    await expect(chapter).toHaveAttribute('data-story-chapter', '1')
  })
}

const touchAt = async (page: Page, type: 'touchstart' | 'touchmove' | 'touchend', y: number) => {
  await page.locator('main').evaluate(
    (target, {type, y}) => {
      const points = [{clientX: 40, clientY: y, identifier: 1, target}]
      const event = new TouchEvent(type, {bubbles: true, cancelable: true})
      // WebKit exposes TouchEvent but does not allow constructing Touch in this runner.
      Object.defineProperties(event, {
        changedTouches: {value: points},
        touches: {value: type === 'touchend' ? [] : points},
      })
      target.dispatchEvent(event)
    },
    {type, y},
  )
  await page.clock.runFor(40)
}

test.describe('touch navigation', () => {
  test.use({hasTouch: true, isMobile: true, viewport: {height: 844, width: 390}})

  for (const start of ['before', 'during'] as const) {
    test(`requires a fresh swipe after a touch starts ${start} a transition`, async ({page}) => {
      const {chapter} = await prepareStoryInput(page, 'no-preference')
      const {finishTransition, transition} = await pauseStoryTransition(page)
      const startSwipe = async () => {
        await touchAt(page, 'touchstart', 200)
        await touchAt(page, 'touchmove', 180)
      }

      if (start === 'before') {
        await startSwipe()
      }
      await page.keyboard.press('PageDown')
      await expect(transition).toHaveAttribute('data-story-transition', 'cover')
      if (start === 'during') {
        await startSwipe()
      }
      await finishTransition()
      await expect(chapter).toHaveAttribute('data-story-chapter', '0')

      await touchAt(page, 'touchmove', 160)
      await touchAt(page, 'touchend', 160)
      expect(await transition.count()).toBe(0)
      await touchAt(page, 'touchstart', 200)
      await touchAt(page, 'touchmove', 150)
      await touchAt(page, 'touchend', 150)
      await expect(transition).toHaveAttribute('data-story-transition', 'cover')
      await finishTransition()
      await expect(chapter).toHaveAttribute('data-story-chapter', '1')
    })
  }

  test('does not add short swipes across separate touches', async ({page}) => {
    const {chapter} = await prepareStoryInput(page)
    const swipe = async (distance: number) => {
      await touchAt(page, 'touchstart', 200)
      await touchAt(page, 'touchmove', 200 - distance)
      await touchAt(page, 'touchend', 200 - distance)
    }
    await swipe(20)
    expect(await chapter.count()).toBe(0)
    await swipe(20)
    expect(await chapter.count()).toBe(0)
    await swipe(28)
    await expect(chapter).toHaveAttribute('data-story-chapter', '0')
  })
})

test('moves one chapter per wheel gesture even when the transition is immediate', async ({
  page,
}) => {
  const {chapter, wheel} = await prepareStoryInput(page)
  await wheel(120)
  await expect(chapter).toHaveAttribute('data-story-chapter', '0')
  await wheel(70)
  await wheel(45)
  await wheel(35)
  expect(await chapter.getAttribute('data-story-chapter')).toBe('0')

  await page.clock.runFor(300)
  await wheel(120)
  expect(await chapter.getAttribute('data-story-chapter')).toBe('1')
  await wheel(45)
  expect(await chapter.getAttribute('data-story-chapter')).toBe('1')

  await wheel(-120)
  expect(await chapter.getAttribute('data-story-chapter')).toBe('0')
  await wheel(-45)
  expect(await chapter.getAttribute('data-story-chapter')).toBe('0')
})

test.describe('desktop preview wheel input', () => {
  // Chromium scales native wheel deltas with the device scale factor. This sequence needs exact CSS pixels.
  test.use({deviceScaleFactor: 1})

  test('accepts a new wheel gesture over the desktop preview while weak momentum continues', async ({
    page,
  }) => {
    const {chapter} = await prepareStoryInput(page)
    await page.keyboard.press('PageDown')
    await expect(chapter).toHaveAttribute('data-story-chapter', '0')
    const preview = page.getByRole('region', {name: 'Poffo Wallpaper 데스크톱 미리보기'})
    const bounds = (await preview.boundingBox())!
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)

    const wheel = async (deltaY: number) => {
      await page.mouse.wheel(0, deltaY)
      await page.clock.runFor(40)
    }
    const wheelSequence = (distances: readonly number[]) =>
      distances.reduce(
        (previous, distance) => previous.then(() => wheel(distance)),
        Promise.resolve(),
      )
    await wheel(120)
    await expect(chapter).toHaveAttribute('data-story-chapter', '1')
    await wheelSequence([70, 3, 45, 30, ...Array<number>(16).fill(2)])
    expect(await chapter.getAttribute('data-story-chapter')).toBe('1')
    await wheelSequence([8, 2, 2, 2, 11, 2, 2, 2, 15])
    expect(await chapter.getAttribute('data-story-chapter')).toBe('1')
    await wheelSequence([2, 2, 2, 2, 8, 2, 11, 2, 15])
    expect(await chapter.getAttribute('data-story-chapter')).toBe('2')
    await wheel(12)
    expect(await chapter.getAttribute('data-story-chapter')).toBe('2')
  })
})
