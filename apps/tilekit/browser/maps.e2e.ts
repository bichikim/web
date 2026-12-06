import {expect, test} from 'playwright/test'

test('counts completed grass steps and transfers through doors without a bonus step', async ({
  page,
}) => {
  const model = page.waitForResponse((response) =>
    response.url().endsWith('/models/polyfork/ox.glb'),
  )
  await page.goto('/?example=maps')
  const status = page.locator('#example-state')
  await expect(status).toHaveText('들판 (1, 2) · 걸음 0 · 조우 판정 0 · 조우 0')
  expect((await model).ok()).toBe(true)

  await page.keyboard.press('ArrowLeft')
  await expect(status).toContainText('걸음 0 · 조우 판정 0 · 조우 0 · 길이 막혀 있어요.')
  await page.keyboard.press('ArrowRight')
  await expect(status).toHaveText('들판 (2, 2) · 걸음 1 · 조우 판정 1 · 조우 1')
  await page.getByRole('button', {name: '물러나기'}).click()
  await expect(page.getByRole('dialog', {name: '야생 이끼뿔'})).toBeHidden()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await expect(status).toContainText('걸음 1 · 조우 판정 1 · 조우 1 · 길이 막혀 있어요.')
  await page.keyboard.press('ArrowUp')
  await expect(status).toHaveText('들판 (2, 1) · 걸음 2 · 조우 판정 2 · 조우 1')
  await page.keyboard.press('ArrowDown')
  await expect(status).toHaveText('들판 (2, 2) · 걸음 3 · 조우 판정 3 · 조우 2')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', {name: '야생 이끼뿔'})).toBeHidden()

  await page.keyboard.press('ArrowRight')
  await expect(status).toHaveText('오두막 (2, 1) · 걸음 4 · 조우 판정 3 · 조우 2')
  await page.keyboard.press('ArrowLeft')
  await expect(status).toHaveText('오두막 (1, 1) · 걸음 5 · 조우 판정 3 · 조우 2')
  await page.keyboard.press('ArrowLeft')
  await expect(status).toHaveText('들판 (1, 2) · 걸음 6 · 조우 판정 3 · 조우 2')
  await expect(page.getByRole('alert')).toBeHidden()
})

test('routes held movement into a battle boundary and resumes from the encounter cell', async ({
  page,
}) => {
  await page.goto('/?example=maps')
  const status = page.locator('#example-state')
  await expect(status).toHaveText('들판 (1, 2) · 걸음 0 · 조우 판정 0 · 조우 0')
  await page.keyboard.down('ArrowRight')

  const battle = page.getByRole('dialog', {name: '야생 이끼뿔'})
  await expect(battle).toBeVisible()
  await expect(battle).toContainText('돌뿔 · HP 12/12')
  await expect(battle).toContainText('이끼뿔 · HP 10/10')
  const allyHp = battle.getByRole('meter', {name: '돌뿔 · HP'})
  const wildHp = battle.getByRole('meter', {name: '이끼뿔 · HP'})
  await expect(allyHp).toHaveAttribute('value', '12')
  await expect(wildHp).toHaveAttribute('value', '10')
  await expect(battle.getByRole('button', {name: '공격'})).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(battle.getByRole('button', {name: '방어'})).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(battle).toContainText('돌뿔 · HP 11/12')
  await expect(allyHp).toHaveAttribute('value', '11')
  await expect(battle).toContainText('이끼뿔 · HP 10/10')

  const attack = battle.getByRole('button', {name: '공격'})
  await attack.click()
  await expect(battle).toContainText('이끼뿔 · HP 6/10')
  await expect(wildHp).toHaveAttribute('value', '6')
  await attack.click()
  await expect(battle).toContainText('이끼뿔 · HP 2/10')
  await attack.click()
  await expect(battle).toContainText('승리했어요.')
  await expect(battle).toContainText('이끼뿔 · HP 0/10')
  await battle.getByRole('button', {name: '들판으로 돌아가기'}).click()
  await expect(battle).toBeHidden()
  await expect(status).toHaveText('들판 (2, 2) · 걸음 1 · 조우 판정 1 · 조우 1')
  await page.keyboard.press('ArrowDown')
  await expect(status).toContainText('걸음 1 · 조우 판정 1 · 조우 1 · 길이 막혀 있어요.')

  await page.keyboard.up('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(status).toHaveText('오두막 (2, 1) · 걸음 2 · 조우 판정 1 · 조우 1')
  await expect(page.getByRole('alert')).toBeHidden()
})

test.describe('touch controls', () => {
  test.use({hasTouch: true, viewport: {height: 800, width: 390}})

  test('opens the encounter and returns to the field on a narrow screen', async ({page}) => {
    await page.goto('/?example=maps')
    await page.getByRole('button', {name: '오른쪽 이동'}).tap()
    const battle = page.getByRole('dialog', {name: '야생 이끼뿔'})
    await expect(battle).toBeInViewport()
    await battle.getByRole('button', {name: '공격'}).tap()
    await expect(battle).toContainText('이끼뿔 · HP 6/10')
    await battle.getByRole('button', {name: '물러나기'}).tap()
    await expect(battle).toBeHidden()
    await expect(page.locator('#example-state')).toContainText('들판 (2, 2) · 걸음 1')
  })
})
