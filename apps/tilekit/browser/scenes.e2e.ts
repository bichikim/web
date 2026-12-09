import {expect, test} from 'playwright/test'

for (const outcome of ['loaded', 'failed'] as const) {
  test(`keeps the current scene until the requested model has ${outcome}`, async ({page}) => {
    let release: (() => void) | undefined
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/assets/models/polyfork/ox.glb', async (route) => {
      await released
      if (outcome === 'failed') {
        await route.fulfill({status: 404})
      } else {
        await route.continue()
      }
    })
    await page.route('**/assets/lifecycle.luau', (route) =>
      route.fulfill({
        body: `return function()
          local field = engine.default_scene
          local arena
          local status, cleanups = "들판", 0
          local Arena = engine.component(function()
            engine.on_cleanup(function() cleanups += 1 end)
            return engine.Block({model=engine.load_model("polyfork/ox.glb"),
                occupied_cells={{x=0,y=0,z=0}},on_click=function() end})
          end)
          engine.on_input(function(event)
            if event.kind == "key" and event.code == "Space" and event.pressed then
              engine.input.queue_action("interact")
            end
          end)
          engine.on_action(function()
            if arena then
              if not arena.is_active then return end
              field.activate()
              engine.unload_scene(arena)
              arena, status = nil, "들판"
            else
              arena = engine.create_scene()
              engine.mount(Arena(), {scene=arena})
              engine.prepare_scene({scene=arena,on_ready=function(event)
                event.scene.activate()
                status = "전투장"
              end,on_error=function(event)
                engine.unload_scene(event.scene)
                arena, status = nil, "들판 · 모델 읽기 실패"
              end})
              status = "들판 · 준비 중"
            end
          end)
          return nil,function() return status .. " · 정리 " .. cleanups end
        end`,
        contentType: 'text/plain',
      }),
    )
    try {
      await page.goto('/?example=lifecycle')
      const status = page.locator('#example-state')
      await expect(status).toHaveText('들판 · 정리 0')
      const modelRequested = page.waitForRequest('**/assets/models/polyfork/ox.glb')
      await page.keyboard.press('Space')
      await modelRequested
      await expect(status).toHaveText('들판 · 준비 중 · 정리 0')
      release?.()
      if (outcome === 'loaded') {
        await expect(status).toHaveText('전투장 · 정리 0')
        await page.keyboard.press('Space')
        await expect(status).toHaveText('들판 · 정리 1')
      } else {
        await expect(status).toHaveText('들판 · 모델 읽기 실패 · 정리 1')
      }
    } finally {
      release?.()
    }
  })
}
