import {expect, test} from 'playwright/test'
import {createRoom} from './fixtures'

test('the spell editor enforces its limit and submits a practice order with Enter', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', {name: '로컬 연습'}).click()
  const arena = page.getByRole('region', {name: '결투 전장'})
  await expect(arena.getByLabel(/마법 결투 전장/u)).toBeVisible()
  await expect(arena.getByRole('status')).toHaveCount(0, {timeout: 15_000})
  await expect(arena.getByRole('checkbox', {name: '카메라 연출'})).not.toBeChecked()
  const tactic = page.getByRole('textbox', {name: '단계별 전술 코드'})
  const submit = page.getByRole('button', {name: /주문 확정/u})

  await tactic.fill('x'.repeat(401))
  await expect(page.getByText('401 / 400자')).toHaveClass(/text-\[#ffc495\]/u)
  await expect(submit).toBeDisabled()
  await tactic.fill("cast('fire-bolt','enemy')")
  await expect(submit).toBeEnabled()
  await tactic.press('Enter')

  await expect(page.locator('[aria-current="step"]')).toContainText('찰나', {timeout: 15_000})
  await expect(
    page
      .locator('[aria-label="전투 기록"]')
      .getByText(/불 볼트/u)
      .first(),
  ).toBeVisible()
})

test('a new practice starts with an empty base tactic after leaving a room', async ({
  page,
  request,
}) => {
  const {links} = await createRoom(request)
  await page.goto(links.invitationPath)
  const editor = page.getByRole('textbox', {name: '한 판 동안 사용할 TypeScript'})
  await page.getByText('기본 전술 코드', {exact: true}).click()
  await editor.fill('function main() {}')
  await page.getByRole('button', {name: '방 나가기'}).click()
  await page.getByRole('button', {name: '로컬 연습'}).click()
  await page.getByText('기본 전술 코드', {exact: true}).click()
  await expect(editor).toHaveValue('')
})
