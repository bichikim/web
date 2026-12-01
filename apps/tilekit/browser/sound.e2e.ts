import {expect, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'

interface VoiceProbe {
  analyser: AnalyserNode
  ended: boolean
  source: AudioBufferSourceNode
}

interface AudioProbe {
  context?: AudioContext
  gains: GainNode[]
  panners: PannerNode[]
  voices: VoiceProbe[]
}

declare global {
  var tilekitAudioProbe: AudioProbe
}

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    const probe: AudioProbe = {gains: [], panners: [], voices: []}
    globalThis.tilekitAudioProbe = probe
    globalThis.AudioContext = class extends AudioContext {
      constructor() {
        super()
        probe.context = this
      }

      override createBufferSource() {
        const source = super.createBufferSource()
        const analyser = this.createAnalyser()
        source.connect(analyser)
        const voice = {analyser, ended: false, source}
        source.addEventListener(
          'ended',
          () => {
            voice.ended = true
          },
          {once: true},
        )
        probe.voices.push(voice)
        return source
      }

      override createGain() {
        const gain = super.createGain()
        probe.gains.push(gain)
        return gain
      }

      override createPanner() {
        const panner = super.createPanner()
        probe.panners.push(panner)
        return panner
      }
    }
  })
  await page.goto('/?example=sound')
})

test('renders a loop, moves it without restarting, and follows block placement', async ({page}) => {
  const enable = page.getByRole('button', {name: '소리 켜기'})
  const advance = page.getByRole('button', {name: '사운드 상태 전환'})
  const runtime = page.locator('#runtime-state')
  await expect(runtime).toContainText('컴포넌트 실행 1 · 블록 2 · 구독 2')
  expect(await page.evaluate(() => tilekitAudioProbe.context)).toBeUndefined()
  await enable.click()
  await expect(page.getByRole('button', {name: '소리 끄기'})).toBeEnabled()
  await expect
    .poll(() => page.evaluate(() => tilekitAudioProbe.panners[0]?.positionX.value))
    .toBe(2.5)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const voice = tilekitAudioProbe.voices[0]
        if (!voice?.source.loop) {
          return false
        }
        const samples = new Float32Array(voice.analyser.fftSize)
        voice.analyser.getFloatTimeDomainData(samples)
        return samples.some((sample) => Math.abs(sample) > 0.01)
      }),
    )
    .toBe(true)

  await advance.click()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const {gains, panners, voices} = tilekitAudioProbe
        return [
          panners[0]?.positionX.value,
          gains[0]?.gain.value.toFixed(1),
          voices.filter((voice) => voice.source.loop).length,
          voices.some((voice) => !voice.source.loop && voice.ended),
        ]
      }),
    )
    .toEqual([3.5, '0.4', 1, true])

  await advance.click()
  await expect(runtime).toContainText('배치 1/2')
  await expect.poll(() => page.evaluate(() => tilekitAudioProbe.voices[0]?.ended)).toBe(true)
  await advance.click()
  await expect
    .poll(() =>
      page.evaluate(() =>
        tilekitAudioProbe.voices.filter((voice) => voice.source.loop).map((voice) => voice.ended),
      ),
    )
    .toEqual([true, false])
  await advance.click()
  await expect
    .poll(() => page.evaluate(() => tilekitAudioProbe.voices.every((voice) => voice.ended)))
    .toBe(true)
  await expect(runtime).toContainText('컴포넌트 실행 1 · 블록 2 · 구독 2')
  await expect(page.locator('#error')).toBeHidden()
  await page.getByRole('button', {exact: true, name: '종료'}).click()
  await expect(page.getByRole('button', {exact: true, name: '종료됨'})).toBeDisabled()
  const audio = page.getByRole('button', {name: '소리 끄기'})
  await expect(audio).toBeVisible()
  await expect(audio).toBeDisabled()
  await expect.poll(() => page.evaluate(() => tilekitAudioProbe.context?.state)).toBe('closed')
})

test('starts only the current placement when the loop asset arrives late', async ({page}) => {
  const loading = {release: () => {}}
  const ready = new Promise<void>((resolve) => {
    loading.release = resolve
  })
  await page.route('**/assets/sounds/motor.wav', async (route) => {
    await ready
    await route.continue()
  })
  const requested = page.waitForRequest('**/assets/sounds/motor.wav')
  const advance = page.getByRole('button', {name: '사운드 상태 전환'})
  const runtime = page.locator('#runtime-state')
  try {
    await page.getByRole('button', {name: '소리 켜기'}).click()
    await requested
    await advance.click()
    await expect(advance).toBeEnabled()
    await advance.click()
    await expect(runtime).toContainText('배치 1/2')
    await advance.click()
    await expect(runtime).toContainText('배치 2/2')
  } finally {
    loading.release()
  }
  await expect
    .poll(() =>
      page.evaluate(() => {
        const {voices, panners} = tilekitAudioProbe
        return [
          voices.filter((voice) => voice.source.loop).length,
          panners.some((panner) => panner.positionX.value === 3.5),
        ]
      }),
    )
    .toEqual([1, true])
  await expect(page.locator('#error')).toBeHidden()
})

test('evicts the oldest idle decoded clip after playing 33 distinct sounds', async ({page}) => {
  let firstRequests = 0
  await page.route('**/assets/sound.luau', (route) =>
    route.fulfill({path: fileURLToPath(new URL('./fixtures/audio-cache.luau', import.meta.url))}),
  )
  await page.route('**/assets/sounds/cache-*.wav', (route) => {
    if (route.request().url().endsWith('/cache-1.wav')) {
      firstRequests += 1
    }
    return route.fulfill({
      contentType: 'audio/wav',
      path: fileURLToPath(new URL('../assets/sounds/motor.wav', import.meta.url)),
    })
  })
  await page.reload()
  await page.getByRole('button', {name: '소리 켜기'}).click()
  const advance = page.getByRole('button', {name: '사운드 상태 전환'})
  /* oxlint-disable eslint/no-await-in-loop */
  for (let count = 1; count <= 33; count += 1) {
    await expect.poll(() => page.evaluate(() => tilekitAudioProbe.voices.length)).toBe(count)
    await advance.click()
  }
  /* oxlint-enable eslint/no-await-in-loop */
  await expect.poll(() => page.evaluate(() => tilekitAudioProbe.voices.length)).toBe(34)
  expect(firstRequests).toBe(2)
  await expect(page.locator('#error')).toBeHidden()
})

test('cancels the pending clip request when its last emitter is removed', async ({page}) => {
  const loading = {release: () => {}}
  const ready = new Promise<void>((resolve) => {
    loading.release = resolve
  })
  await page.route('**/assets/sounds/motor.wav', async (route) => {
    await ready
    await route.continue()
  })
  const requested = page.waitForRequest('**/assets/sounds/motor.wav')
  const advance = page.getByRole('button', {name: '사운드 상태 전환'})
  try {
    await page.getByRole('button', {name: '소리 켜기'}).click()
    const request = await requested
    await advance.click()
    const failed = page.waitForEvent('requestfailed', {
      predicate: (candidate) => candidate === request,
      timeout: 5_000,
    })
    await advance.click()
    await failed
    await expect(page.locator('#runtime-state')).toContainText('배치 1/2')
    await expect(page.locator('#error')).toBeHidden()
  } finally {
    loading.release()
  }
})
