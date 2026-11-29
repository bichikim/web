import {expect, test} from 'playwright/test'

for (const {example, script, blocks} of [
  {blocks: 4, example: 'lifecycle', script: 'lifecycle'},
  {blocks: 3, example: 'list', script: 'block'},
]) {
  test(`shows the built-in block component in the ${example} example source`, async ({page}) => {
    await page.goto(`/?example=${example}`)
    await expect(page.locator('#runtime-state')).toContainText(`블록 ${blocks} · 구독 ${blocks}`)
    await expect(page.locator('#error')).toBeHidden()
    await page.getByRole('button', {exact: true, name: 'Luau 코드'}).click()

    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.locator('#script-path')).toHaveText(`assets/${script}.luau`)
    const source = page.locator('#script-source')
    await expect(source).toContainText('engine.Block({')
    await expect(source).not.toContainText(/engine\.block(?:_component)?\(/u)
  })
}
