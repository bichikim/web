import {expect, test} from 'playwright/test'

test('shows the failing module and world counts in the preview alert', async ({page}) => {
  await page.route('**/assets/luau-modules.json', (route) =>
    route.fulfill({json: ['explore/overrun.luau']}),
  )
  await page.route('**/assets/explore/overrun.luau', (route) =>
    route.fulfill({
      body: 'local function spin() while true do end end\nreturn function() spin() end',
      contentType: 'text/plain',
    }),
  )
  await page.route('**/assets/explore.luau', (route) =>
    route.fulfill({
      body: `local on_action = require("./explore/overrun")
return function()
    engine.on_action(on_action)
    return engine.mount(engine.ChunkGrid({
        cell = {x = 8, y = 0, z = 8}, margin = 1,
        build = function(chunk)
            return engine.Block({
                cell = {x = chunk.x, y = 0, z = chunk.z}, occupied_size = {x = 1, y = 1, z = 1},
            })
        end,
    })), function() return "진단 준비" end
end`,
      contentType: 'text/plain',
    }),
  )
  await page.goto('/?example=explore')
  await expect(page.locator('#example-state')).toHaveText('진단 준비')
  await page.getByRole('button', {name: '상호작용'}).click()
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveCSS('white-space', 'pre-line')
  await expect(alert).toContainText('스크립트 실행 예산을 초과했습니다.')
  await expect(alert).toContainText('콜백 on_action · assets/explore/overrun.luau:2')
  await expect(alert).toContainText('중단 위치 assets/explore/overrun.luau:1')
  await expect(alert).toContainText('VM 검사 10001 / 10000회')
  await expect(alert).toContainText('배치 블록 1개 · 마운트 청크 1개')
})
