import {expect, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'

test('shows the same-frame replacement and retained state in the collision demo', async ({
  page,
}) => {
  await page.goto('/?example=collision')
  const step = page.getByRole('button', {exact: true, name: '한 칸 이동'})
  const canvas = page.locator('#game')
  const position = page.locator('#props-state')
  const frame = page.locator('#frame-state')
  const status = page.locator('#example-state')
  const keys = page.locator('#list-state')
  const runtime = page.locator('#runtime-state')
  await expect(position).toContainText('블록 x 0.0')
  await expect(keys).toContainText('키 유지 → 교체 전')
  await expect(runtime).toContainText('자식 순서 block-2 → block-3 → block-4')
  await expect(status).toHaveText(
    '충돌 0 · 유지 블록 클릭 0 · 유지 mount 1 / cleanup 0 · 전체 mount 2 / cleanup 0 · C 위치 계산 +1 (누적 1)',
  )
  const start = await canvas.screenshot()
  const retainedBlock = {x: 415, y: 344}
  await canvas.hover({position: retainedBlock})
  // Bevy가 포인터 진입을 처리한 뒤 블록을 누른다.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  await canvas.click({position: retainedBlock})
  await expect(status).toContainText('유지 블록 클릭 1')
  await expect(status).toContainText('C 위치 계산 +0 (누적 1)')
  await expect.poll(async () => (await canvas.screenshot()).equals(start)).toBe(false)

  await step.click()
  await expect(frame).toContainText('flush 2')
  await expect(position).toContainText('블록 x 1.0')
  await expect(status).toContainText('C 위치 계산 +1 (누적 2)')
  const accepted = await canvas.screenshot()

  await step.click()
  await expect(frame).toContainText('flush 3')
  await expect(position).toContainText('블록 x 1.0')
  await expect(keys).toContainText('키 유지 → 교체 후')
  await expect(runtime).toContainText('자식 순서 block-2 → block-3 → block-8')
  await expect(status).toHaveText(
    '충돌 1 · 유지 블록 클릭 1 · 유지 mount 1 / cleanup 0 · 전체 mount 3 / cleanup 1 · C 위치 계산 +2 (누적 4)',
  )
  await expect.poll(async () => (await canvas.screenshot()).equals(accepted)).toBe(false)

  await step.click()
  await expect(frame).toContainText('flush 4')
  await expect(position).toContainText('블록 x 0.0')
  await expect(status).toHaveText(
    '충돌 1 · 유지 블록 클릭 1 · 유지 mount 1 / cleanup 0 · 전체 mount 3 / cleanup 1 · C 위치 계산 +1 (누적 5)',
  )
  await expect(runtime).toContainText('컴포넌트 실행 1')
  await expect(page.locator('#error')).toBeHidden()
})

test('reports a collision that the handler leaves unresolved and retains the previous rendering', async ({
  page,
}) => {
  await page.route('**/assets/collision.luau', (route) =>
    route.fulfill({
      body: `return function()
        local model = engine.create_box_model({size={x=0.8,y=0.8,z=0.8},color={r=0.2,g=0.5,b=1}})
        local footprint = {{x=0,y=0,z=0}}
        local x, set_x = engine.create_signal(0)
        return engine.mount({
            engine.Block({model=model,occupied_cells=footprint,
                cell=function() return {x=x(),y=0,z=0} end,
                on_click=function() set_x(1) end, on_blocked=function() end}),
            engine.Block({model=model,occupied_cells=footprint,cell={x=1,y=0,z=0}}),
            engine.Camera({position={x=4,y=6,z=8},target={x=0.5,y=0,z=0}}),
        })
      end`,
      contentType: 'text/plain',
    }),
  )
  await page.goto('/?example=collision')
  const step = page.getByRole('button', {exact: true, name: '한 칸 이동'})
  const canvas = page.locator('#game')
  await expect(page.locator('#props-state')).toContainText('블록 x 0.0')
  // 캡처에서는 오류 문구의 레이아웃과 클릭 전후 캔버스의 포커스 윤곽선을 제외한다.
  const screenshotOptions = {
    style: '#error { display: none !important } #game { outline: none !important }',
  }
  const previous = await canvas.screenshot(screenshotOptions)

  await step.click()
  await expect(page.getByRole('alert')).toContainText('on_blocked 이후에도 같은 충돌')
  await expect(page.locator('#frame-state')).toContainText('flush 0')
  expect((await canvas.screenshot(screenshotOptions)).equals(previous)).toBe(true)
})

test('keeps the restored child and renders an independent replacement in the blocked frame', async ({
  page,
}) => {
  await page.route('**/assets/collision.luau', (route) =>
    route.fulfill({
      path: fileURLToPath(new URL('./fixtures/collision-tree.luau', import.meta.url)),
    }),
  )
  await page.goto('/?example=collision')
  const step = page.getByRole('button', {exact: true, name: '한 칸 이동'})
  const frame = page.locator('#frame-state')
  const position = page.locator('#props-state')
  const runtime = page.locator('#runtime-state')
  const spawned = page.locator('#spawn-state')
  await expect(runtime).toContainText('자식 순서 block-2 → block-3')
  await expect(spawned).toHaveText('on_spawn 활성 2 · 실행 2 · cleanup 0')

  await step.click()
  await expect(frame).toContainText('flush 1')
  await expect(runtime).toContainText('자식 순서 block-2 → block-6')
  await expect(position).toContainText('블록 x 0.0')
  await expect(spawned).toHaveText('on_spawn 활성 2 · 실행 3 · cleanup 1')

  await step.click()
  await expect(position).toContainText('블록 x -1.0')
  await expect(runtime).toContainText('자식 순서 block-2 → block-6')
  await expect(spawned).toHaveText('on_spawn 활성 2 · 실행 3 · cleanup 1')
  await expect(page.getByRole('alert')).toBeHidden()
})
