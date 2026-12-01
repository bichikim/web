import {expect, type Page, test} from 'playwright/test'

const CHARACTER_CANVAS_LABEL = '흰 고양이 캐릭터 실시간 렌더링'

const readPaintedFraction = async (page: Page): Promise<number> => {
  const screenshot = await page.screenshot({
    animations: 'disabled',
    omitBackground: true,
    scale: 'css',
    // Isolate the composited canvas. Magenta shows through transparent pixels within it.
    style: `
      html, body { background: transparent !important; }
      body * { visibility: hidden !important; }
      canvas[aria-label="${CHARACTER_CANVAS_LABEL}"] {
        background-color: magenta !important;
        visibility: visible !important;
      }
    `,
  })
  return page.evaluate(async (encoded) => {
    const image = new Image()
    image.src = `data:image/png;base64,${encoded}`
    await image.decode()
    const sample = document.createElement('canvas')
    const {naturalHeight: height, naturalWidth: width} = image
    sample.width = width
    sample.height = height
    const context = sample.getContext('2d')
    if (context === null) {
      throw new Error('Cannot read the character screenshot')
    }
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, width, height).data
    let background = 0
    let opaque = 0
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3]! >= 250) {
        const [red, green, blue] = [pixels[index]!, pixels[index + 1]!, pixels[index + 2]!]
        opaque += 1
        if (red >= 250 && green <= 5 && blue >= 250) {
          background += 1
        }
      }
    }
    return opaque === 0 ? 0 : 1 - background / opaque
  }, screenshot.toString('base64'))
}

test.describe('touch startup order', () => {
  test.use({hasTouch: true, isMobile: true, viewport: {height: 844, width: 390}})

  const profileModel = /\/models\/profile\/(?:.*\/)?model\.poffo$/

  for (const scenario of [
    {description: 'the default Rust Worker', runtime: 'rust', url: '/'},
    {
      description: 'the requested JavaScript Worker',
      runtime: 'javascript',
      url: '/?worker=javascript',
    },
  ]) {
    test(`renders the Android character with ${scenario.description}`, async ({page}) => {
      await page.route(profileModel, (route) => route.abort())
      await page.addInitScript((runtime) => {
        Object.defineProperty(navigator, 'userAgent', {
          value: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36',
        })
        const playbackWorker =
          runtime === 'rust' ? /\/rust-worker-[\w-]+\.js$/u : /\/worker-[\w-]+\.js$/u
        const frameTimes: number[] = []
        Object.defineProperty(globalThis, 'characterWorkerFrameTimes', {value: frameTimes})
        const WorkerConstructor = Worker
        globalThis.Worker = class extends WorkerConstructor {
          constructor(url: string | URL, options?: WorkerOptions) {
            super(url, options)
            if (playbackWorker.test(new URL(url, location.href).pathname)) {
              this.addEventListener('message', ({data}) => {
                if (data?.kind === 'produced' && data.frame?.kind === 'frame') {
                  frameTimes.push(data.frame.time)
                }
              })
            }
          }
        }
      }, scenario.runtime)

      await page.goto(scenario.url)
      await expect(page.getByRole('button', {exact: true, name: '일시 정지'})).toBeVisible()
      await expect
        .poll(() =>
          page.evaluate(() => new Set(Reflect.get(globalThis, 'characterWorkerFrameTimes')).size),
        )
        .toBeGreaterThan(1)

      const canvas = page.getByLabel(CHARACTER_CANVAS_LABEL)
      await expect(canvas.locator('..')).toHaveCSS('opacity', '1')
      const paintedFraction = await readPaintedFraction(page)
      expect(paintedFraction).toBeGreaterThan(0.01)
      expect(paintedFraction).toBeLessThan(0.99)
    })
  }

  test('starts model preparation while the character renderer module is loading', async ({
    page,
  }) => {
    const renderer = /\/SPuppetCharacter-[\w-]+\.js$/
    const releaseRenderer = Promise.withResolvers<void>()
    await page.route(renderer, async (route) => {
      await releaseRenderer.promise
      await route.continue()
    })
    const requested = page.waitForRequest(renderer)
    const prepared = page.waitForResponse(/\/prepare-puppet-document-worker-[\w-]+\.js$/)
    try {
      await page.goto('/', {waitUntil: 'commit'})
      await requested
      expect((await prepared).ok()).toBe(true)
    } finally {
      releaseRenderer.resolve()
    }
    await expect(page.getByRole('button', {exact: true, name: '일시 정지'})).toBeVisible()
  })

  test('loads the animated background after the first character frame', async ({page}) => {
    const pause = page.getByRole('button', {exact: true, name: '일시 정지'})
    let characterWasVisible = false
    await page.route(profileModel, async (route) => {
      characterWasVisible = await pause.isVisible()
      await route.continue()
    })

    const background = page.waitForResponse(profileModel)
    await page.goto('/')
    expect((await background).ok()).toBe(true)
    expect(characterWasVisible).toBe(true)
    await expect(pause).toBeVisible()
    await expect(page.getByLabel('움직이는 프로필 배경').locator('..')).toHaveCSS('opacity', '1')
  })

  test('starts the animated background if the character fails to load', async ({page}) => {
    await page.route('**/models/white-cat/model.poffo', (route) => route.abort())
    const background = page.waitForResponse(profileModel)
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText('캐릭터를 불러오지 못했어요.')
    expect((await background).ok()).toBe(true)
  })
})

test('renders the character on a return visit with the browser cache enabled', async ({page}) => {
  const worker = page.waitForResponse((response) =>
    /\/prepare-puppet-document-worker-[\w-]+\.js$/.test(new URL(response.url()).pathname),
  )
  await page.goto('/')
  const response = await worker
  expect(response.ok()).toBe(true)
  expect(response.headers()['cross-origin-embedder-policy']).toBe('require-corp')
  expect(response.headers()['cache-control']).toContain('immutable')

  const pause = page.getByRole('button', {exact: true, name: '일시 정지'})
  await expect(pause).toBeVisible()
  await page.reload()
  await expect(pause).toBeVisible()
})

for (const isolated of [true, false]) {
  test(`renders the landing character with Rust ${isolated ? 'in an isolated page' : 'without isolation'}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const threads: number[] = []
      Object.defineProperty(globalThis, 'puppetPlaybackThreads', {value: threads})
      const WorkerConstructor = Worker
      globalThis.Worker = class extends WorkerConstructor {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options)
          this.addEventListener('message', ({data}) => {
            if (data?.kind === 'initialized' && typeof data.threads === 'number') {
              threads.push(data.threads)
            }
          })
        }
      }
    })
    if (!isolated) {
      await page.route('/', async (route) => {
        const response = await route.fetch()
        const headers = response.headers()
        delete headers['cross-origin-embedder-policy']
        delete headers['cross-origin-opener-policy']
        await route.fulfill({headers, response})
      })
    }

    await page.goto('/')
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(isolated)
    const supportsThreads = await page.evaluate(
      () => typeof SharedArrayBuffer !== 'undefined' && navigator.hardwareConcurrency >= 4,
    )
    await expect
      .poll(() => page.evaluate(() => Reflect.get(globalThis, 'puppetPlaybackThreads')))
      .toEqual([isolated && supportsThreads ? 2 : 1])
    await expect(page.getByRole('button', {exact: true, name: '일시 정지'})).toBeVisible()
  })
}
