import {expect, type Page, test} from 'playwright/test'

async function connectVirtualPad(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      value() {
        const root = document.documentElement
        const mode = root?.dataset.pad
        if (mode === undefined) {
          return []
        }
        const buttons = Array.from({length: 16}, (_, index) => {
          const pressed = (index === 0 && mode === 'talk') || (index === 1 && mode === 'back')
          return Object.create(GamepadButton.prototype, {
            pressed: {value: pressed},
            value: {value: Number(pressed)},
          })
        })
        return [
          Object.create(Gamepad.prototype, {
            axes: {value: [mode === 'stick' ? 0.75 : 0, mode === 'stick-up' ? -0.75 : 0]},
            buttons: {value: buttons},
            connected: {value: true},
            index: {value: 0},
            mapping: {value: root.dataset.mapping ?? 'standard'},
          }),
        ]
      },
    })
  })
}

test('uses the Luau gamepad mapping to talk and move in Birdnaru', async ({page}) => {
  await connectVirtualPad(page)
  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '새 게임'}).click()
  const status = page.locator('#example-state')
  await expect(status).toContainText('나리에게 말 걸기')
  await page.evaluate(() => {
    document.documentElement.dataset.pad = 'talk'
  })
  const dialogue = page.getByRole('dialog', {name: '나리'})
  await expect(dialogue).toBeVisible()
  await page.evaluate(() => {
    document.documentElement.dataset.pad = 'back'
  })
  await expect(dialogue).toBeHidden()
  await page.evaluate(() => {
    document.documentElement.dataset.pad = 'stick-up'
  })
  await expect(status).toContainText(/위치 \(6, (?:5|6)\)/u)
  await page.evaluate(() => {
    delete document.documentElement.dataset.pad
  })
  await expect(status).not.toContainText('이동 중')
  await expect(page.getByRole('alert')).toBeHidden()
})

test('delivers arbitrary keys and unmapped joystick axes to Luau', async ({page}) => {
  await connectVirtualPad(page)
  await page.route('**/assets/frames.luau', (route) =>
    route.fulfill({
      body: `return function()
        local status = "준비"
        engine.on_input(function(event)
          if event.kind == "key" then
            status = event.code .. (if event.pressed then " 누름" else " 뗌")
          elseif event.kind == "axis" then
            local mapping = engine.input.gamepads()[1].mapping
            status = mapping .. " 축 " .. event.index .. " = " .. engine.input.axis(event.id, event.index)
          elseif event.kind == "disconnected" then
            status = "분리됨 · 장치 " .. #engine.input.gamepads()
          end
        end)
        return nil, function() return status end
      end`,
      contentType: 'text/plain',
    }),
  )
  await page.goto('/?example=frames')
  const status = page.locator('#example-state')
  await expect(status).toHaveText('준비')
  await page.keyboard.down('KeyJ')
  await expect(status).toHaveText('KeyJ 누름')
  await page.keyboard.up('KeyJ')
  await expect(status).toHaveText('KeyJ 뗌')
  await page.evaluate(() => {
    document.documentElement.dataset.mapping = ''
    document.documentElement.dataset.pad = 'stick'
  })
  await expect(status).toHaveText('raw 축 0 = 0.75')
  await page.evaluate(() => {
    delete document.documentElement.dataset.pad
  })
  await expect(status).toHaveText('분리됨 · 장치 0')
})
