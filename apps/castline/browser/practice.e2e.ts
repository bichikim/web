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

test('leaving local practice returns to the lobby without reloading', async ({page}) => {
  await page.goto('/')
  await page.getByRole('button', {name: '로컬 연습'}).click()
  await expect(page.getByRole('region', {name: '결투 전장'})).toBeVisible()
  const navigations: string[] = []
  page.on('request', (request) => {
    if (request.isNavigationRequest()) {
      navigations.push(request.url())
    }
  })

  await page.getByRole('button', {name: '대기실로'}).click()

  await expect(page.getByRole('button', {name: '대결방 만들기'})).toBeVisible()
  await expect(page.getByRole('region', {name: '결투 전장'})).toHaveCount(0)
  await page.getByRole('button', {name: '로컬 연습'}).click()
  await expect(page.getByRole('button', {name: '대기실로'})).toBeVisible()
  expect(navigations).toEqual([])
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

test('practice shows an opponent trap cue without disclosing its installation in the log', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', {name: '로컬 연습'}).click()
  const log = page.getByLabel('전투 기록')
  const pass = page.getByRole('button', {name: '넘기기'})
  const phases = [
    '1턴 · 메인 시전',
    '1턴 · 찰나 시전',
    '1턴 · 후속 시전',
    '2턴 · 메인 시전',
    '2턴 · 찰나 시전',
    '2턴 · 후속 시전',
    '3턴 · 메인 시전',
    '3턴 · 후속 시전',
  ]
  for (const name of phases) {
    // eslint-disable-next-line no-await-in-loop -- Each order advances the duel from the previous phase.
    await pass.click()
    // eslint-disable-next-line no-await-in-loop -- The log records each phase only after it resolves.
    await expect(log.getByRole('heading', {name})).toBeVisible()
  }
  await expect(page.getByText('상대 함정', {exact: true})).toBeVisible()
  await expect(log.getByText(/투사체 감지 설치/u)).toHaveCount(0)
})
