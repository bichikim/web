import {expect, type Page} from 'playwright/test'
import type {PuppetDocument} from '@winter-love/puppet/player'
import {controls, createDocument} from './document'

const root = '/validation/surface-rebuild/'
const proxy = '/browser/comparison/fixtures/player.mjs'

export const openComparison = async (page: Page, model: PuppetDocument = createDocument()) => {
  await page.route('**/validation/surface-audit/config.json', (route) =>
    route.fulfill({json: {controls}}),
  )
  await page.route('**/validation/surface-audit/probes.json', (route) =>
    route.fulfill({json: {source: [], target: []}}),
  )
  await page.route('**/validation/surface-rebuild/input/approved.json', (route) =>
    route.fulfill({json: model}),
  )
  await page.route('**/{validation/surface-rebuild,skills/poffo-authoring}/**/*.poffo', (route) =>
    route.fulfill({json: model}),
  )
  await page.route('**/validation/surface-rebuild/comparison/sdk.ts*', async (route) => {
    const response = await route.fetch()
    const original = await response.text()
    const body = original.replace(
      /from\s+["'][^"']+\/player\/index\.ts[^"']*["']/u,
      `from '${proxy}'`,
    )
    expect(body).not.toBe(original)
    await route.fulfill({body, contentType: 'text/javascript', response})
  })
  await page.goto(`${root}index.html`)
  await page.waitForFunction(() => globalThis.rebuildReady === true)
}
