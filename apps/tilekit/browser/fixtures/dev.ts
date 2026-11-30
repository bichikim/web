import type {Page} from 'playwright/test'

export const devBundle = /\/ui\/dev\.js$/u

export async function enableDevUpdates(page: Page) {
  await page.route(
    (url) => url.pathname === '/' && url.searchParams.has('example'),
    async (route) => {
      const response = await route.fetch()
      const body = (await response.text()).replace(
        '</head>',
        '<meta name="tilekit-dev" content="test/0" /></head>',
      )
      await route.fulfill({body, response})
    },
  )
}
