import {expect, test} from 'playwright/test'
import type {CompanionModel} from '../src/companion/model-settings'
import type {UserLimit} from '../src/companion/usage-settings'

const baseModel = {model: 'gpt-6-luna', provider: 'openai'} as const

test('should sign in, reorder fallback models, and restore the default', async ({page}) => {
  let signedIn = false
  let priority: ReadonlyArray<CompanionModel> | null = null
  await page.setViewportSize({height: 844, width: 390})
  await page.route('**/api/v1/auth/code', (route) => route.fulfill({status: 204}))
  await page.route('**/api/v1/auth/sign-in', async (route) => {
    expect(route.request().postDataJSON()).toEqual({email: 'admin@example.test', otp: '123456'})
    signedIn = true
    await route.fulfill({status: 204})
  })
  await page.route('**/api/v1/admin/model', async (route) => {
    if (!signedIn) {
      await route.fulfill({json: {error: 'login'}, status: 401})
      return
    }
    if (route.request().method() === 'POST') {
      priority = route.request().postDataJSON().priority
    }
    await route.fulfill({
      json: {
        email: 'admin@example.test',
        priority: priority ?? [baseModel],
        providers: [{defaultModel: 'gpt-6-luna', id: 'openai'}],
        source: priority === null ? 'environment' : 'saved',
      },
    })
  })

  await page.goto('/admin')
  await page.getByLabel('관리자 이메일').fill('admin@example.test')
  await page.getByRole('button', {name: '인증 코드 받기'}).click()
  await page.getByLabel('이메일 인증 코드').fill('123456')
  await page.getByRole('button', {exact: true, name: '로그인'}).click()

  const active = page.getByRole('region', {name: '현재 적용 중'})
  await expect(active).toContainText('gpt-6-luna')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('button', {name: '예비 모델 추가'}).click()
  await page.getByLabel('2순위 모델 ID').fill('gpt-6-test')
  await page.getByRole('button', {name: '2순위 위로'}).click()
  await expect(page.getByLabel('1순위 모델 ID')).toHaveValue('gpt-6-test')
  await page.getByRole('button', {name: '우선순위 적용'}).click()
  await expect(active.getByRole('listitem').first()).toContainText('gpt-6-test')
  await expect(active.getByRole('listitem').last()).toContainText('gpt-6-luna')
  await page.reload()
  await expect(active).toContainText('gpt-6-test')
  await page.getByRole('button', {name: '서버 기본값으로 되돌리기'}).click()
  await expect(active).toContainText('gpt-6-luna')
  await expect(page.getByLabel('1순위 모델 ID')).toHaveValue('gpt-6-luna')
  await expect(page.getByLabel('2순위 모델 ID')).toHaveCount(0)
})

test('should display an access denial for a signed-in non-admin', async ({page}) => {
  await page.route('**/api/v1/admin/model', (route) =>
    route.fulfill({json: {error: 'forbidden'}, status: 403}),
  )
  await page.goto('/admin')
  await expect(page.getByRole('heading', {name: '관리자 권한이 필요합니다'})).toBeVisible()
  await expect(page.getByLabel('1순위 모델 ID')).toHaveCount(0)
})

test('should update the default and an individual daily allowance', async ({page}) => {
  let defaultLimit = 100
  let override: UserLimit | null = null
  await page.route('**/api/v1/admin/model', (route) =>
    route.fulfill({
      json: {
        email: 'admin@example.test',
        priority: [baseModel],
        providers: [{defaultModel: baseModel.model, id: baseModel.provider}],
        source: 'environment',
      },
    }),
  )
  await page.route('**/api/v1/admin/usage', async (route) => {
    const body = route.request().postDataJSON()
    if (body?.action === 'default') {
      defaultLimit = body.limit
    }
    if (body?.action === 'user') {
      expect(body.email).toBe('user@example.test')
      override = body.limit
    }
    const account = body?.email === undefined ? null : {email: body.email, override, used: 3}
    await route.fulfill({json: {account, defaultLimit}})
  })
  await page.goto('/admin')
  await page.getByRole('button', {exact: true, name: '사용자 한도'}).click()
  await expect(page.getByLabel('기본 일일 한도')).toHaveValue('100')
  await page.getByLabel('기본 일일 한도').fill('50')
  await page.getByRole('button', {name: '기본 한도 저장'}).click()
  await expect(page.getByText('현재 기본 한도 50회')).toBeVisible()
  await page.getByLabel('사용자 이메일').fill('user@example.test')
  await page.getByRole('button', {name: '사용자 찾기'}).click()
  await expect(page.getByText('현재 사용 3회 · 한도 50회 (기본)')).toBeVisible()
  await page.getByLabel('이 사용자의 일일 한도').fill('5')
  await page.getByRole('button', {name: '사용자 한도 저장'}).click()
  await expect(page.getByText('현재 사용 3회 · 한도 5회', {exact: true})).toBeVisible()
  await page.getByLabel('일일 한도 무제한').check()
  await page.getByRole('button', {name: '사용자 한도 저장'}).click()
  await expect(page.getByText('현재 사용 3회 · 한도 무제한')).toBeVisible()
  await page.getByRole('button', {name: '기본 한도로 복구'}).click()
  await expect(page.getByText('현재 사용 3회 · 한도 50회 (기본)')).toBeVisible()
})
