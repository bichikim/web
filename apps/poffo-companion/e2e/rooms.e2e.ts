import {expect, test} from 'playwright/test'

test('creates one extra room, keeps histories and drafts apart, and restores the selected room', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const generation = '00000000-0000-4000-8000-000000000000'
    const second = 'room:2:fixture'
    const rooms = () => ({
      limit: 2,
      rooms: [
        {id: 'ash', number: 1},
        ...(localStorage.getItem('fixture-room-created') ? [{id: second, number: 2}] : []),
      ],
    })
    const original = Array.from({length: 8}, (_, index) => ({
      answer: {text: `첫 방의 답변 ${index + 1}`},
      id: String(index + 1),
      input: `첫 방의 메시지 ${index + 1}`,
      source: {at: index + 1, id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`},
    }))
    Object.assign(globalThis, {
      __TAURI_INTERNALS__: {
        async invoke(command: string, args: {operation?: {action: string; characterId?: string}}) {
          if (command === 'companion_account') {
            return {email: 'room-test@example.com'}
          }
          if (command !== 'companion_conversation' || args.operation === undefined) {
            return null
          }
          const {action, characterId} = args.operation
          if (action === 'rooms') {
            return rooms()
          }
          if (action === 'write') {
            const state = document.documentElement.dataset
            state.roomCreations = String(Number(state.roomCreations ?? '0') + 1)
            await new Promise<void>((resolve) => {
              globalThis.addEventListener('fixture-room-ready', () => resolve(), {once: true})
            })
            localStorage.setItem('fixture-room-created', 'yes')
            return rooms()
          }
          const turns = characterId === 'ash' ? original : []
          return {context: turns, generation, nextCursor: null, summary: null, through: null, turns}
        },
        transformCallback: () => 1,
      },
      isTauri: true,
    })
  })

  await page.goto('/')
  const firstAnswer = page.getByText('첫 방의 답변 8', {exact: true})
  await expect(firstAnswer).toBeVisible()
  const log = page.getByRole('log', {name: '대화 기록'})
  const gap = await log.evaluate((element) => {
    const items = [...element.querySelectorAll('li')]
    const viewport = element.getBoundingClientRect()
    const rects = items.map((item) => item.getBoundingClientRect())
    const between = rects
      .map((rect, index) => (rect.bottom + (rects[index + 1]?.top ?? 0)) / 2)
      .find(
        (point, index) =>
          index < rects.length - 1 && point > viewport.top + 30 && point < viewport.bottom,
      )
    const x = viewport.left + viewport.width / 2
    return {
      hit:
        between !== undefined &&
        document.elementFromPoint(x, between)?.closest('[role="log"]') === element,
      top: element.scrollTop,
      x,
      y: between ?? 0,
    }
  })
  expect(gap.hit).toBe(true)
  await page.mouse.move(gap.x, gap.y)
  await page.mouse.wheel(0, -90)
  await expect.poll(() => log.evaluate((element) => element.scrollTop)).toBeLessThan(gap.top)

  const draft = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const trigger = page.getByRole('button', {exact: true, name: '대화방'})
  const menu = page.getByRole('group', {name: '대화방 목록'})
  await draft.fill('첫 방에서 쓰던 글')
  await trigger.click()
  await expect(menu.getByRole('button', {exact: true, name: '대화방 1'})).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(menu.getByRole('button', {exact: true, name: '대화방 2'})).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveAttribute('data-room-creations')
  const create = menu.getByRole('button', {name: '새 대화방'})
  await create.click()
  await expect(menu.getByRole('status')).toHaveText('대화방 만드는 중…')
  await expect(create).toBeDisabled()
  await create.dispatchEvent('click')
  await expect(page.locator('html')).toHaveAttribute('data-room-creations', '1')
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-room-ready')))
  await expect(menu).toBeHidden()
  await expect(log).toHaveCount(0)
  await expect(draft).toHaveValue('')
  await draft.fill('두 번째 방에서 쓰던 글')

  await trigger.click()
  await expect(menu.getByRole('button', {exact: true, name: '대화방 2'})).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(menu.getByRole('status')).toHaveCount(0)
  await expect(create).toHaveCount(0)
  await menu.getByRole('button', {exact: true, name: '대화방 1'}).click()
  await expect(firstAnswer).toBeVisible()
  await expect(draft).toHaveValue('첫 방에서 쓰던 글')
  await trigger.click()
  await menu.getByRole('button', {exact: true, name: '대화방 2'}).click()
  await expect(draft).toHaveValue('두 번째 방에서 쓰던 글')

  await page.reload()
  await expect(trigger).toBeVisible()
  await trigger.click()
  await expect(menu.getByRole('button', {exact: true, name: '대화방 2'})).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(log).toHaveCount(0)

  await page.evaluate(() => localStorage.removeItem('fixture-room-created'))
  await page.reload()
  await expect(firstAnswer).toBeVisible()
  await trigger.click()
  await expect(menu.getByRole('button', {exact: true, name: '대화방 1'})).toHaveAttribute(
    'aria-current',
    'true',
  )
  await page.reload()
  await expect(firstAnswer).toBeVisible()
})
