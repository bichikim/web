import {readFile} from 'node:fs/promises'
import {expect, test} from 'playwright/test'
import type {} from './types'
import occlusion from './fixtures/occlusion.json' with {type: 'json'}

test('should play the full WhiteCat and dev models with the preserved native file', async ({
  page,
}) => {
  test.skip(process.env.POFFO_COMPARE_REAL_MODELS !== '1', 'Requires local character evidence')
  test.setTimeout(180_000)
  const identity = JSON.parse(
    await readFile(
      new URL('../../validation/surface-rebuild/identity.json', import.meta.url),
      'utf8',
    ),
  )
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/validation/surface-rebuild/index.html?physics&play')
  await page.waitForFunction(() => globalThis.rebuildReady && globalThis.rebuild.running)
  expect(
    await page.evaluate(() =>
      globalThis.rebuild.entries.map((entry) => entry.prepared.parts.length),
    ),
  ).toEqual([852, 90, 90])
  expect(await page.evaluate(() => globalThis.rebuild.entries[2]!.fileSha256)).toBe(
    identity.nativeSha256,
  )
  await page.waitForFunction(() =>
    globalThis.rebuild.buffering().every((entry) => entry.status === 'active'),
  )
  await page.waitForFunction(
    () =>
      Math.abs(
        globalThis.rebuild.entries[2]!.player.getParameterValues()['cloth-left-sleeve-sway'] ?? 0,
      ) > 0,
  )
  await page.getByRole('button', {exact: true, name: '정지'}).click()
  await page.getByRole('checkbox', {exact: true, name: '실제 물리'}).uncheck()
  await page.waitForFunction(() =>
    globalThis.rebuild.entries.every((entry) => entry.prepared.physics === undefined),
  )
  const frame = await page.evaluate(() => globalThis.rebuild.render({'body-x': 10}))
  expect(frame.status).toBe('rendered')
  if (frame.status !== 'rendered') {
    throw Error('Capture was superseded')
  }
  expect(frame.values?.[2]?.['body-x']).toBe(10)
  expect(frame.data?.startsWith('data:image/png;base64,')).toBe(true)
  expect(Buffer.from(frame.data!.split(',')[1]!, 'base64').length).toBeGreaterThan(1024)
  const skinPixels = await page.evaluate(async ({poses, rectangles}) => {
    const canvas = document.getElementById('comparison')
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw Error('Missing comparison canvas')
    }
    const context = canvas.getContext('2d')
    if (context === null) {
      throw Error('Missing comparison context')
    }
    const counts: number[][] = []
    for (const pose of poses) {
      // eslint-disable-next-line no-await-in-loop -- One renderer must finish each exact pose before sampling pixels.
      await globalThis.rebuild.render(pose, false)
      counts.push(
        rectangles.map(({x, y, width, height}) => {
          const rgba = context.getImageData(x, y, width, height).data
          let skin = 0
          for (let index = 0; index < rgba.length; index += 4) {
            if (rgba[index]! - rgba[index + 1]! > 15 && rgba[index + 1]! - rgba[index + 2]! < 20) {
              skin += 1
            }
          }
          return skin
        }),
      )
    }
    return counts
  }, occlusion)
  expect(skinPixels).toEqual(occlusion.poses.map(() => [0, 0]))
  expect(errors).toEqual([])
})
