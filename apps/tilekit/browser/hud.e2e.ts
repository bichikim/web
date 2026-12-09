import {expect, test} from 'playwright/test'

test('renders a Luau-selected corner, an icon and a reactive meter', async ({page}) => {
  await page.route('**/assets/explore.luau', (route) =>
    route.fulfill({
      body: `return function()
        local health, set_health = engine.create_signal(7)
        local anchor, set_anchor = engine.create_signal("top_right")
        local visible, set_visible = engine.create_signal(true)
        engine.on_action(function(action)
          if action == "interact" then
            set_health(4)
            set_anchor("bottom_right")
          elseif action == "cancel" then
            set_visible(false)
          end
        end)
        return engine.mount(engine.HUD({anchor = anchor, visible = visible, items = {
          {label = "체력", icon = "♥", value = health, max = 10},
        }}))
      end`,
      contentType: 'text/plain',
    }),
  )
  await page.goto('/?example=explore')
  const top = page.locator('#hud-root [data-anchor="top-right"]')
  await expect(top.getByText('♥', {exact: true})).toBeVisible()
  await expect(top.getByRole('meter', {name: '체력'})).toHaveJSProperty('value', 7)
  const topPanel = await top.locator('dl').boundingBox()
  expect(topPanel).not.toBeNull()

  await page.getByRole('button', {name: '상호작용'}).click()
  const bottom = page.locator('#hud-root [data-anchor="bottom-right"]')
  await expect(bottom.getByRole('meter', {name: '체력'})).toHaveJSProperty('value', 4)
  await expect(top.getByRole('meter')).toHaveCount(0)
  const bottomPanel = await bottom.locator('dl').boundingBox()
  expect(bottomPanel?.y).toBeGreaterThan(topPanel?.y ?? 0)

  await page.getByRole('button', {name: '취소'}).click()
  await expect(bottom.getByRole('meter')).toHaveCount(0)
  await expect(page.getByRole('alert')).toBeHidden()
})
