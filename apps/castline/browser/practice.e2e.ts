import {expect, test} from 'playwright/test'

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
