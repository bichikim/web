import {expect, test} from 'playwright/test'
import type {CompanionModel} from '../src/companion/model-settings'
import {
  type CloudCompactionPolicy,
  DEFAULT_CLOUD_COMPACTION,
} from '../src/companion/compaction-policy'
import {DEFAULT_VOICE_SETTINGS} from '../src/companion/voice-settings'
import type {AdminVoiceCatalog} from '../src/companion/voice-catalog'
import {USAGE_PAGE_SIZE, type UserLimit} from '../src/companion/usage-settings'

const baseModel = {model: 'gpt-6-luna', provider: 'openai'} as const

test('registers multiple Fish voices and assigns the default in the admin panel', async ({
  page,
}) => {
  let catalog: AdminVoiceCatalog = {defaultVoiceProfileId: null, voices: []}
  await page.route('**/api/v1/admin/model', (route) =>
    route.fulfill({
      json: {
        email: 'admin@example.test',
        priority: [baseModel],
        providers: [{defaultModel: baseModel.model, id: baseModel.provider}],
        source: 'saved',
      },
    }),
  )
  await page.route('**/api/v1/admin/voice-catalog', async (route) => {
    if (route.request().method() === 'POST') {
      const action = route.request().postDataJSON()
      if (action.action === 'register') {
        catalog = {
          ...catalog,
          voices: [
            ...catalog.voices,
            {
              enabled: true,
              id: crypto.randomUUID(),
              name: action.name,
              referenceId: action.referenceId,
            },
          ],
        }
      } else {
        expect(action).toEqual({action: 'set-default', id: catalog.voices[1]?.id})
        catalog = {...catalog, defaultVoiceProfileId: action.id}
      }
    }
    await route.fulfill({json: catalog})
  })

  await page.goto('/admin')
  await page.getByRole('button', {name: '음성 모델'}).click()
  const section = page.getByRole('region', {name: '목소리 관리'})
  const register = async (name: string, referenceId: string) => {
    await section.getByLabel('표시 이름').fill(name)
    await section.getByLabel('Fish Audio 목소리 ID').fill(referenceId)
    await section.getByRole('button', {name: '목소리 등록'}).click()
    await expect(section.getByText(name, {exact: true})).toBeVisible()
  }
  await register('유나', 'yuna-fish-id')
  await register('하린', 'harin-fish-id')
  const harin = section.getByRole('listitem').filter({hasText: '하린'})
  await harin.getByRole('button', {name: '기본으로 지정'}).click()
  await expect(harin.getByText('기본 목소리')).toBeVisible()
  await page.reload()
  await page.getByRole('button', {name: '음성 모델'}).click()
  await expect(harin.getByText('기본 목소리')).toBeVisible()
})

test('saves the Fish Audio model and shared concurrency limit from the admin panel', async ({
  page,
}) => {
  let voice = DEFAULT_VOICE_SETTINGS
  await page.route('**/api/v1/admin/model', async (route) => {
    if (route.request().method() === 'POST') {
      const update = route.request().postDataJSON()
      expect(Object.keys(update)).toEqual(['voice'])
      voice = update.voice
    }
    await route.fulfill({
      json: {
        email: 'admin@example.test',
        priority: [baseModel],
        providers: [{defaultModel: baseModel.model, id: baseModel.provider}],
        source: 'saved',
        voice,
      },
    })
  })

  await page.goto('/admin')
  await page.getByRole('button', {name: '음성 모델'}).click()
  const section = page.getByRole('region', {name: 'Fish Audio 설정'})
  const model = section.getByLabel('Fish Audio 모델')
  const concurrency = section.getByLabel(/^동시 음성 합성 한도/u)
  const save = section.getByRole('button', {name: '음성 설정 적용'})
  await expect(model).toHaveValue('s3-pro-free')
  await expect(concurrency).toHaveValue('5')
  await concurrency.fill('51')
  await expect(save).toBeDisabled()
  await model.selectOption('s3-pro')
  await concurrency.fill('15')
  await save.click()
  await expect(save).toBeDisabled()
  expect(voice).toEqual({concurrency: 15, model: 's3-pro'})
  await page.reload()
  await page.getByRole('button', {name: '음성 모델'}).click()
  await expect(model).toHaveValue('s3-pro')
  await expect(concurrency).toHaveValue('15')
})

test('accepts a previously delivered code after a duplicate delivery request', async ({page}) => {
  let signedIn = false
  let codeRequests = 0
  let signInRequests = 0
  const releaseFirstRequest = Promise.withResolvers<void>()
  const releaseResend = Promise.withResolvers<void>()
  await page.route('**/api/v1/admin/model', (route) =>
    signedIn
      ? route.fulfill({
          json: {
            email: 'admin@example.test',
            priority: [baseModel],
            providers: [{defaultModel: baseModel.model, id: baseModel.provider}],
            source: 'environment',
          },
        })
      : route.fulfill({json: {error: 'login'}, status: 401}),
  )
  await page.route('**/api/v1/auth/code', async (route) => {
    codeRequests += 1
    if (codeRequests === 1) {
      await releaseFirstRequest.promise
    } else {
      await releaseResend.promise
    }
    return route.fulfill({
      headers: {'Retry-After': codeRequests === 1 ? '35' : '600'},
      json: {error: 'limit', reason: codeRequests === 1 ? 'recent_code' : 'queued'},
      status: 429,
    })
  })
  await page.route('**/api/v1/auth/sign-in', (route) => {
    expect(route.request().postDataJSON()).toEqual({email: 'admin@example.test', otp: '123456'})
    signInRequests += 1
    if (signInRequests === 1) {
      return route.fulfill({headers: {'Retry-After': '480'}, json: {error: 'limit'}, status: 429})
    }
    signedIn = true
    return route.fulfill({status: 204})
  })

  await page.goto('/admin')
  await page.getByLabel('관리자 이메일').fill('admin@example.test')
  const request = page.getByRole('button', {name: '인증 코드 받기'})
  const label = request.getByText('인증 코드 받기', {exact: true})
  const previous = await label.boundingBox()
  await request.click()
  try {
    await expect(request).toBeDisabled()
    await expect(request).toHaveAttribute('aria-busy', 'true')
    await expect(request.locator('[aria-hidden="true"]')).toBeVisible()
    await expect(page.getByRole('status')).toHaveText('인증 코드 요청 중…')
    expect(await label.boundingBox()).toEqual(previous)
    await request.evaluate((button) => (button as HTMLButtonElement).click())
    await expect.poll(() => codeRequests).toBe(1)
  } finally {
    releaseFirstRequest.resolve()
  }
  await expect(page.getByRole('status')).toContainText('받은 인증 코드를 입력해 주세요')
  await expect(page.getByRole('status')).toContainText('35초 후')
  await expect(page.getByRole('alert')).toHaveCount(0)
  const otp = page.getByLabel('이메일 인증 코드')
  await otp.fill('123456')
  const resend = page.getByRole('button', {name: '코드 다시 받기'})
  await resend.click()
  try {
    await expect(page.getByRole('button', {name: '요청 중…'})).toBeDisabled()
    await expect(page.getByRole('status')).toHaveText('인증 코드 요청 중…')
  } finally {
    releaseResend.resolve()
  }
  await expect(page.getByRole('status')).toContainText('대기열에 등록됐어요')
  await expect(page.getByRole('status')).toContainText('약 10분 뒤에 이메일을 확인해 주세요')
  await expect(otp).toHaveValue('123456')
  const signIn = page.getByRole('button', {exact: true, name: '로그인'})
  await signIn.click()
  await expect(page.getByRole('alert')).toContainText('8분 후에 다시 시도해 주세요')
  await expect(otp).toHaveValue('123456')
  await signIn.click()
  await expect(page.getByRole('button', {name: '대화 모델'})).toBeVisible()
})

test('applies a short compaction policy independently of model priority and restores the default', async ({
  page,
}) => {
  let policy: CloudCompactionPolicy | null = null
  await page.setViewportSize({height: 844, width: 390})
  await page.route('**/api/v1/admin/model', async (route) => {
    if (route.request().method() === 'POST') {
      const update = route.request().postDataJSON()
      expect(Object.keys(update)).toEqual(['compaction'])
      policy = update.compaction
    }
    await route.fulfill({
      json: {
        compaction: policy ?? DEFAULT_CLOUD_COMPACTION,
        email: 'admin@example.test',
        priority: [baseModel],
        providers: [{defaultModel: baseModel.model, id: baseModel.provider}],
        source: 'saved',
      },
    })
  })

  await page.goto('/admin')
  const section = page.getByRole('region', {name: '대화 압축'})
  const method = section.getByLabel('압축 방식')
  const apply = section.getByRole('button', {name: '압축 설정 적용'})
  await expect(section.getByLabel('입력 토큰 한도 비율 (%)')).toHaveValue('65')
  await method.selectOption('turns')
  const turns = section.getByLabel('완료된 대화 왕복 횟수')
  await turns.fill('2')
  await expect(apply).toBeDisabled()
  await turns.fill('3')
  await apply.click()
  await expect(section.getByRole('button', {name: '압축 기본값 복원'})).toBeVisible()
  expect(policy).toEqual({method: 'turns', turns: 3})
  await page.reload()
  await expect(turns).toHaveValue('3')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await section.getByRole('button', {name: '압축 기본값 복원'}).click()
  await expect(section.getByLabel('입력 토큰 한도 비율 (%)')).toHaveValue('65')
  await expect(page.getByRole('region', {name: '현재 적용 중'})).toContainText('gpt-6-luna')
  expect(policy).toBeNull()
})

test('scrolls the model settings to the apply button on a short screen', async ({page}) => {
  await page.setViewportSize({height: 500, width: 390})
  await page.route('**/api/v1/admin/model', (route) =>
    route.fulfill({
      json: {
        email: 'admin@example.test',
        priority: [baseModel, {...baseModel, model: 'backup-model'}],
        providers: [{defaultModel: baseModel.model, id: baseModel.provider}],
        source: 'saved',
      },
    }),
  )
  await page.goto('/admin')
  const apply = page.getByRole('button', {name: '우선순위 적용'})
  await expect(apply).toBeVisible()
  await expect(apply).not.toBeInViewport()
  await page.mouse.move(195, 380)
  await page.mouse.wheel(0, 1500)
  await expect(apply).toBeInViewport()
})

test('changes admin login, model and usage controls with the system theme', async ({page}) => {
  let signedIn = false
  await page.route('**/api/v1/auth/code', (route) => route.fulfill({status: 204}))
  await page.route('**/api/v1/auth/sign-in', (route) => {
    signedIn = true
    return route.fulfill({status: 204})
  })
  await page.route('**/api/v1/admin/model', (route) =>
    signedIn
      ? route.fulfill({
          json: {
            email: 'admin@example.test',
            priority: [baseModel],
            providers: [{defaultModel: baseModel.model, id: baseModel.provider}],
            source: 'environment',
          },
        })
      : route.fulfill({json: {error: 'login'}, status: 401}),
  )
  await page.route('**/api/v1/admin/usage?*', (route) =>
    route.fulfill({json: {accounts: [], defaultLimit: 100, total: 0}}),
  )

  await page.emulateMedia({colorScheme: 'light'})
  await page.goto('/admin')
  const email = page.getByLabel('관리자 이메일')
  await email.fill('admin@example.test')
  const request = page.getByRole('button', {name: '인증 코드 받기'})
  const lightField = await email.evaluate((element) => getComputedStyle(element).backgroundColor)
  const lightButton = await request.evaluate((element) => getComputedStyle(element).backgroundColor)

  await page.emulateMedia({colorScheme: 'dark'})
  await expect(email).not.toHaveCSS('background-color', lightField)
  await expect(request).not.toHaveCSS('background-color', lightButton)
  await expect(email).toHaveValue('admin@example.test')
  await request.click()
  await page.getByLabel('이메일 인증 코드').fill('123456')
  await page.getByRole('button', {exact: true, name: '로그인'}).click()
  const provider = page.getByLabel('1순위 제공자')
  await expect(provider).not.toHaveCSS('background-color', lightField)
  await page.getByRole('button', {exact: true, name: '사용자 한도'}).click()
  const limit = page.getByLabel('변경할 기본 한도')
  await expect(limit).toHaveValue('100')
  await expect(limit).not.toHaveCSS('background-color', lightField)
  await page.emulateMedia({colorScheme: 'light'})
  await expect(limit).toHaveCSS('background-color', lightField)
})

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

test('searches and pages users, and updates a daily allowance from its row', async ({page}) => {
  let defaultLimit = 100
  let override: UserLimit | null = null
  const customer = 'special-user@example.test'
  const emails = [
    ...Array.from({length: USAGE_PAGE_SIZE + 1}, (_, index) => `member-${index}@example.test`),
    customer,
  ]
  await page.setViewportSize({height: 844, width: 390})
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
  await page.route(/\/api\/v1\/admin\/usage(?:\?|$)/u, async (route) => {
    if (route.request().method() === 'GET') {
      const {searchParams} = new URL(route.request().url())
      const page = Number(searchParams.get('page'))
      const search = searchParams.get('q') ?? ''
      const matches = emails.filter((email) => email.includes(search))
      const offset = (page - 1) * USAGE_PAGE_SIZE
      const accounts = matches.slice(offset, offset + USAGE_PAGE_SIZE).map((email) => ({
        email,
        override: email === customer ? override : null,
        used: email === customer ? 3.47 : 0,
      }))
      await route.fulfill({json: {accounts, defaultLimit, total: matches.length}})
      return
    }
    const body = route.request().postDataJSON()
    if (body?.action === 'default') {
      defaultLimit = body.limit
    }
    if (body?.action === 'user') {
      expect(body.email).toBe(customer)
      override = body.limit
    }
    const account = body?.email === undefined ? null : {email: body.email, override, used: 3.47}
    await route.fulfill({json: {account, defaultLimit}})
  })
  await page.goto('/admin')
  await page.getByRole('button', {exact: true, name: '사용자 한도'}).click()
  const table = page.getByRole('table', {name: '사용자별 한도'})
  await expect(table.getByRole('row')).toHaveCount(USAGE_PAGE_SIZE + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await expect(page.getByLabel('변경할 기본 한도')).toHaveValue('100')
  await page.getByLabel('변경할 기본 한도').fill('50')
  await page.getByRole('button', {name: '기본 한도 저장'}).click()
  await expect(page.getByText('현재 기본 한도 50 PO')).toBeVisible()

  const previous = page.getByRole('button', {exact: true, name: '이전'})
  const next = page.getByRole('button', {exact: true, name: '다음'})
  await expect(previous).toBeDisabled()
  await next.click()
  await expect(table.getByRole('rowheader', {name: customer})).toBeVisible()
  await expect(table.getByRole('cell', {exact: true, name: '3.47 PO'})).toBeVisible()
  await expect(page.getByText('2 / 2 페이지')).toBeVisible()
  await expect(next).toBeDisabled()

  const search = page.getByRole('searchbox', {name: '이메일 검색'})
  await search.fill('special')
  await search.press('Enter')
  await expect(page.getByText('1 / 1 페이지')).toBeVisible()
  await expect(table.getByRole('row')).toHaveCount(2)
  const edit = page.getByRole('button', {name: `${customer} 한도 편집`})
  const dialog = page.getByRole('dialog', {name: '사용자 한도 편집'})
  await edit.click()
  await expect(dialog).toBeVisible()
  await expect(page.getByText('현재 사용 3.47 PO · 한도 50 PO (기본)')).toBeVisible()
  await page.getByLabel('이 사용자의 일일 한도').fill('5')
  await page.getByRole('button', {name: '사용자 한도 저장'}).click()
  await expect(page.getByText('현재 사용 3.47 PO · 한도 5 PO', {exact: true})).toBeVisible()
  await page.getByLabel('일일 한도 무제한').check()
  await page.getByRole('button', {name: '사용자 한도 저장'}).click()
  await expect(page.getByText('현재 사용 3.47 PO · 한도 무제한')).toBeVisible()
  await expect(table.getByText('무제한')).toBeVisible()
  await page.getByRole('button', {name: '기본 한도로 복구'}).click()
  await expect(page.getByText('현재 사용 3.47 PO · 한도 50 PO (기본)')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(edit).toBeFocused()

  await search.fill('no-match')
  await search.press('Enter')
  await expect(table.getByText('표시할 사용자가 없습니다.')).toBeVisible()
  await search.clear()
  await search.press('Enter')
  await expect(table.getByRole('row')).toHaveCount(USAGE_PAGE_SIZE + 1)
})
