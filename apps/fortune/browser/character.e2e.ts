import {readdir} from 'node:fs/promises'
import {expect, test} from 'playwright/test'

test('renders the compressed Fortune character and hides its poster', async ({page}) => {
  const failures: string[] = []
  page.on('response', (response) => {
    if (response.status() >= 400 && new URL(response.url()).pathname.startsWith('/_build/')) {
      failures.push(`${response.status()} ${response.url()}`)
    }
  })

  await page.goto('/')
  const character = page.getByRole('img', {name: '점술가 캐릭터'})
  const poster = character.locator('img')
  await expect(poster)
    .toHaveJSProperty('hidden', true, {timeout: 15_000})
    .catch((error: unknown) => {
      throw new Error(
        `Fortune character did not finish rendering. Failed assets: ${failures.join(', ')}`,
        {
          cause: error,
        },
      )
    })
})

test('packages only the Brotli Worker dependency for the Fortune character', async () => {
  const assets = await readdir(new URL('../.output/public/_build/assets/', import.meta.url))
  const workerDependencies = assets.filter((asset) =>
    /^(?:puppet-worker-|workerHelpers-)/u.test(asset),
  )
  expect(workerDependencies).toEqual([
    expect.stringMatching(/^puppet-worker-index\.web-[\w-]+\.js$/u),
  ])
})
