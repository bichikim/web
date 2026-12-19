import {expect, type Page, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'
import type {
  conversationTurn,
  conversationWrite,
} from '../../poffo/src/companion/conversation-archive'
import type {ReplyUpdate} from '../../poffo/src/companion/reply-stream'

interface CloudFixtureReply {
  readonly messages?: Array<{content: string; source?: {at: number; id: string}}>
  readonly remember?: boolean
  readonly summarize?: boolean
  readonly summary?: string
  readonly updates?: {readonly onmessage: (event: ReplyUpdate) => void}
}

type FixtureTurn = ReturnType<typeof conversationTurn.parse>
interface FixtureSavedArchive {
  generation: string
  summary: string | null
  through: string | null
  turns: FixtureTurn[]
}
type FixtureArchiveOperation =
  | {action: 'open' | 'reset'}
  | {action: 'page'; before: string}
  | {action: 'write'; body: ReturnType<typeof conversationWrite.parse>}

const mockCloud = async (
  page: Page,
  mode:
    | 'echo'
    | 'compaction'
    | 'checking'
    | 'expired'
    | 'preview-access'
    | 'code-request'
    | 'durable-outbox'
    | 'streaming' = 'echo',
  conversation: 'cloud' | 'local' = 'cloud',
) => {
  await page.addInitScript(
    ({conversation, mode}) => {
      localStorage.setItem(
        'poffo-companion:widget:ash',
        JSON.stringify({
          mode: conversation,
          speech: {
            enabled: true,
            voice: {
              enabled: false,
              gpu: false,
              language: 'ko',
              model: 'int8',
              provider: 'local',
              speed: 1,
              voice: 'Sora',
              volume: 80,
            },
            x: 0.9,
            y: 0.05,
          },
        }),
      )
      let email: string | null = mode === 'code-request' ? null : 'saved@example.test'
      let codeRequests = 0
      let replyRequests = 0
      let resetRequests = 0
      const offline = () =>
        mode === 'durable-outbox' && sessionStorage.getItem('fixture-outbox-offline') === 'true'
      const outboxFixture = mode === 'durable-outbox' ? sessionStorage : undefined
      const holdArchiveOperation = async (action: FixtureArchiveOperation['action']) => {
        const key = `fixture-outbox-hold-${action}`
        if (outboxFixture?.getItem(key) !== 'true') {
          return
        }
        outboxFixture.removeItem(key)
        document.documentElement.dataset.archiveOperation = action
        await waitFor(`fixture-outbox-fail-${action}`)
        throw new Error(`The original ${action} connection closed`)
      }
      const archive = async (operation: FixtureArchiveOperation) => {
        if (email === null) {
          throw new Error('Archive opened without an account')
        }
        const key = `fixture-archive:${email}`
        const saved = JSON.parse(
          sessionStorage.getItem(key) ?? 'null',
        ) as FixtureSavedArchive | null
        const snapshot = saved ?? {
          generation: crypto.randomUUID(),
          summary: null,
          through: null,
          turns: [],
        }
        const persist = () => sessionStorage.setItem(key, JSON.stringify(snapshot))
        await holdArchiveOperation(operation.action)
        if (offline()) {
          if (operation.action === 'write' && operation.body.operation === 'append') {
            sessionStorage.setItem('fixture-outbox-failed-source', operation.body.turn.source.id)
          }
          throw new Error('Archive is offline')
        }
        const pageSize = Number(outboxFixture?.getItem('fixture-outbox-page-size'))
        switch (operation.action) {
          case 'open': {
            persist()
            const turns = pageSize > 0 ? snapshot.turns.slice(-pageSize) : snapshot.turns
            return {
              context: snapshot.turns.filter(({id}) => Number(id) > Number(snapshot.through)),
              generation: snapshot.generation,
              nextCursor: turns.length < snapshot.turns.length ? turns[0]!.id : null,
              summary: snapshot.summary,
              through: snapshot.through,
              turns,
            }
          }
          case 'page': {
            const older = snapshot.turns.filter(({id}) => Number(id) < Number(operation.before))
            const turns = pageSize > 0 ? older.slice(-pageSize) : older
            return {
              nextCursor: turns.length < older.length ? turns[0]!.id : null,
              turns,
            }
          }
          case 'reset':
            resetRequests += 1
            document.documentElement.dataset.resetRequests = String(resetRequests)
            if (sessionStorage.getItem('fixture-reset-hold') === 'true') {
              sessionStorage.removeItem('fixture-reset-hold')
              await waitFor('fixture-reset-ready')
            }
            snapshot.generation = crypto.randomUUID()
            snapshot.summary = null
            snapshot.through = null
            snapshot.turns = []
            persist()
            return {generation: snapshot.generation}
          case 'write': {
            const {body} = operation
            if (body.generation !== snapshot.generation) {
              return rejectCommand('conversation-changed')
            }
            if (body.operation === 'compact') {
              snapshot.summary = body.summary
              snapshot.through = body.through
              persist()
              return undefined
            }
            const id = String(snapshot.turns.length + 1)
            snapshot.turns.push({...body.turn, id})
            persist()
            return {id}
          }
          default:
            return undefined
        }
      }
      let memories = [
        {id: '2', text: '무가당 차를 선호한다.'},
        {id: '1', text: '초록색을 좋아한다.'},
      ]
      let previewUnavailable = mode === 'preview-access'
      let sessionExpired = false
      globalThis.addEventListener('fixture-account-session-expired', () => {
        sessionExpired = true
      })
      globalThis.addEventListener('fixture-preview-access-restored', () => {
        previewUnavailable = false
      })
      globalThis.addEventListener('fixture-preview-access-expired', () => {
        previewUnavailable = true
      })
      const waitFor = (event: string) =>
        new Promise<void>((resolve) => {
          globalThis.addEventListener(event, () => resolve(), {once: true})
        })
      const rejectCommand = (
        reason:
          | 'login'
          | 'session-expired'
          | 'preview-access'
          | 'connection'
          | 'conversation-changed',
      ) =>
        // oxlint-disable-next-line prefer-promise-reject-errors -- Tauri sends command errors as strings.
        Promise.reject(reason)
      const checkAccount = async () => {
        if (sessionExpired) {
          sessionExpired = false
          email = null
          return rejectCommand('session-expired')
        }
        if (offline()) {
          return rejectCommand('connection')
        }
        if (previewUnavailable) {
          return rejectCommand('preview-access')
        }
        if (mode === 'checking') {
          document.documentElement.dataset.account = 'checking'
          await waitFor('fixture-account-ready')
        }
        return email === null
          ? null
          : {
              email,
              ...(sessionStorage.getItem('fixture-account-without-po') === 'true'
                ? {}
                : {
                    po: {
                      remaining: Number(sessionStorage.getItem('fixture-account-po') ?? 4999.53),
                    },
                  }),
            }
      }
      const requestCode = async () => {
        if (mode !== 'code-request') {
          return
        }
        codeRequests += 1
        document.documentElement.dataset.codeRequests = String(codeRequests)
        await waitFor('fixture-code-request-complete')
        if (codeRequests === 1) {
          return rejectCommand('connection')
        }
        return {retryAfter: '600', status: 'queued'}
      }
      const replyWithCompaction = async ({
        messages,
        remember,
        summarize,
        summary,
      }: CloudFixtureReply) => {
        const oldHistory = messages?.some(({content}) => content === '가'.repeat(4000))
        if (summarize) {
          if (!remember || messages?.[0]?.source === undefined) {
            throw new Error('Unexpected history sent for compaction')
          }
          document.documentElement.dataset.compaction = 'pending'
          await waitFor('fixture-cloud-summary-ready')
          return {memorySaved: true, text: '{"summary":"이전 대화 요약"}'}
        }
        const contextWindow = 1_050_000
        const outgoing = messages?.at(-1)?.content
        if (outgoing === '요약 기준 확인' && messages?.length === 9) {
          return {
            contextUsage: {contextWindow, inputTokens: 682_500},
            memoryAvailable: true,
            text: '이전 대화 포함',
          }
        }
        if (outgoing === '요약 중 질문' && oldHistory) {
          return {
            contextUsage: {contextWindow, inputTokens: 683_000},
            memoryAvailable: true,
            text: '요약 중 답변',
          }
        }
        if (
          (outgoing === '요약 후 질문' || outgoing === '다시 열고 질문') &&
          !oldHistory &&
          summary === '이전 대화 요약' &&
          messages?.some(({content}) => content === '요약 중 질문')
        ) {
          return {
            contextUsage: {contextWindow, inputTokens: 1000},
            memoryAvailable: true,
            text: '요약과 새 대화 포함',
          }
        }
        return {
          contextUsage: {contextWindow, inputTokens: 16_000},
          memoryAvailable: true,
          text: '답'.repeat(85),
        }
      }
      const reply = async (input: CloudFixtureReply) => {
        if (mode === 'durable-outbox') {
          const count = Number(sessionStorage.getItem('fixture-outbox-model-calls'))
          sessionStorage.setItem('fixture-outbox-model-calls', String(count + 1))
        }
        if (previewUnavailable) {
          return rejectCommand('preview-access')
        }
        const {messages} = input
        const outgoing = messages?.at(-1)?.content
        if (
          mode === 'expired' &&
          outgoing === '다시 보낼 메시지' &&
          email === 'saved@example.test'
        ) {
          email = null
          return rejectCommand('login')
        }
        if (mode === 'checking') {
          await waitFor('fixture-cloud-reply-ready')
        }
        if (mode === 'streaming') {
          input.updates?.onmessage({segment: {emotion: 'joy', text: '반가워요!'}, type: 'segment'})
          await waitFor('fixture-cloud-reply-ready')
          return '반가워요! 오늘은 어떤 하루였어요?'
        }
        return mode === 'compaction'
          ? replyWithCompaction(input)
          : messages?.map(({content}) => content).join(' / ')
      }
      Object.assign(globalThis, {
        __TAURI_INTERNALS__: {
          async invoke(
            command: string,
            args: CloudFixtureReply & {
              before?: string
              email?: string
              id?: string
              operation?: FixtureArchiveOperation
            },
          ) {
            switch (command) {
              case 'companion_account':
                return checkAccount()
              case 'companion_saved_archive_scope':
                return mode === 'durable-outbox' ? email : null
              case 'companion_conversation':
                return args.operation === undefined ? undefined : archive(args.operation)
              case 'companion_list_memories': {
                const before = args.before
                const remaining = memories.filter(({id}) => !before || id < before)
                return {
                  memories: remaining.slice(0, 1),
                  nextCursor: remaining[1] ? remaining[0]?.id : null,
                }
              }
              case 'companion_delete_memory':
                memories = memories.filter(({id}) => id !== args.id)
                return undefined
              case 'companion_sign_out':
                email = null
                return undefined
              case 'companion_request_code':
                return requestCode()
              case 'companion_sign_in':
                email = args.email ?? null
                return {email}
              case 'companion_reply':
                replyRequests += 1
                document.documentElement.dataset.replyRequests = String(replyRequests)
                return reply(args)
              default:
                return undefined
            }
          },
          transformCallback: () => 1,
        },
        isTauri: true,
      })
    },
    {conversation, mode},
  )
}

test('uses the saved in-app theme for the account and composer independently of the system theme', async ({
  page,
}) => {
  await mockCloud(page, 'code-request')
  await page.emulateMedia({colorScheme: 'light'})
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const lightComposer = await composer.evaluate((element) => getComputedStyle(element).color)
  await page.getByRole('button', {exact: true, name: '계정'}).click()
  const account = page.getByRole('dialog', {name: '계정'})
  const email = account.getByLabel('컴페니언 계정 이메일')
  await email.fill('test@example.test')
  const request = account.getByRole('button', {name: '인증 코드 받기'})
  await expect(request).toHaveCSS('background-color', 'rgb(0, 100, 207)')
  await expect(request).toHaveCSS('color', 'rgb(255, 255, 255)')
  const lightDialog = await account.evaluate((element) => getComputedStyle(element).backgroundColor)
  const lightField = await email.evaluate((element) => getComputedStyle(element).backgroundColor)
  const lightButton = await request.evaluate((element) => getComputedStyle(element).backgroundColor)

  await page.emulateMedia({colorScheme: 'dark'})
  await expect(account).toHaveCSS('background-color', lightDialog)
  await expect(composer).toHaveCSS('color', lightComposer)
  await expect(email).toHaveValue('test@example.test')
  await account.getByRole('button', {exact: true, name: '닫기'}).click()

  await page.getByRole('button', {exact: true, name: '설정'}).click()
  const settings = page.getByRole('dialog', {name: '설정'})
  await settings.getByRole('button', {exact: true, name: '화면 편집'}).click()
  await settings.getByText('다크', {exact: true}).click()
  await expect(settings.getByRole('radio', {name: '다크'})).toBeChecked()
  await settings.getByRole('button', {exact: true, name: '닫기'}).click()
  await page.getByRole('button', {exact: true, name: '계정'}).click()
  await expect(account).not.toHaveCSS('background-color', lightDialog)
  await expect(email).not.toHaveCSS('background-color', lightField)
  await expect(request).not.toHaveCSS('background-color', lightButton)
  await expect(request).toHaveCSS('background-color', 'rgb(20, 104, 189)')
  await expect(request).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(composer).not.toHaveCSS('color', lightComposer)

  await page.emulateMedia({colorScheme: 'light'})
  await page.reload()
  await page.getByRole('button', {exact: true, name: '계정'}).click()
  await expect(account).not.toHaveCSS('background-color', lightDialog)
  await expect(composer).not.toHaveCSS('color', lightComposer)
})

test('should show the code request in progress and allow a retry after an error', async ({
  page,
}) => {
  await mockCloud(page, 'code-request')
  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '계정'}).click()
  const account = page.getByRole('dialog', {name: '계정'})
  const email = account.getByLabel('컴페니언 계정 이메일')
  const request = account.getByRole('button', {name: '인증 코드 받기'})
  const finishRequest = () =>
    page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-code-request-complete')))
  await email.fill('test@example.test')
  const label = request.getByText('인증 코드 받기', {exact: true})
  const originalLabel = await label.boundingBox()
  await request.click()
  await expect(request).toBeDisabled()
  await expect(request).toHaveAttribute('aria-busy', 'true')
  await expect(request).toHaveCSS('opacity', '1')
  await expect(label).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(request.locator('svg')).toBeVisible()
  await expect(account.getByRole('status')).toHaveText('인증 코드 요청 중…')
  await expect(email).toBeDisabled()
  expect(await label.boundingBox()).toEqual(originalLabel)
  await request.evaluate((element) => (element as HTMLButtonElement).click())
  await expect(page.locator('html')).toHaveAttribute('data-code-requests', '1')
  await finishRequest()

  await expect(account.getByRole('alert')).toHaveText('인터넷 연결을 확인해 주세요.')
  await expect(request).toBeEnabled()
  await expect(request.locator('svg')).toHaveCount(0)
  await expect(email).toBeEnabled()
  await expect(account.getByRole('status')).toBeEmpty()
  await request.click()
  await expect(page.locator('html')).toHaveAttribute('data-code-requests', '2')
  await expect(account.getByRole('status')).toHaveText('인증 코드 요청 중…')
  await finishRequest()
  await expect(account.getByLabel('이메일 인증 코드')).toBeEnabled()
  await expect(account.getByText(/대기열에 등록됐어요/u)).toContainText(
    '약 10분 뒤에 이메일을 확인해 주세요',
  )
  await expect(account.getByText('인증 코드 요청 중…')).toHaveCount(0)
})

const switchAccount = async (page: Page) => {
  const button = (name: string) => page.getByRole('button', {exact: true, name})
  await button('계정').click()
  await button('로그아웃').click()
  await expect(page.getByLabel('컴페니언 계정 이메일')).toBeVisible()
  await expect(page.getByText('saved@example.test', {exact: true})).toHaveCount(0)
  await expect.soft(page.getByRole('region', {name: '캐릭터 응답'})).toHaveCount(0)
  await page.getByLabel('컴페니언 계정 이메일').fill('next@example.test')
  await button('인증 코드 받기').click()
  await page.getByLabel('이메일 인증 코드').fill('123456')
  await button('로그인').click()
  await expect(button('로그아웃')).toBeVisible()
  await expect(page.getByText('next@example.test', {exact: true})).toBeVisible()
  await button('닫기').click()
}

test('uses cloud chat despite a saved device-model preference and opens sign-in from a signed-out composer', async ({
  page,
}) => {
  await mockCloud(page, 'echo', 'local')
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', {exact: true, name})
  const settings = await button('설정').boundingBox()
  const account = await button('계정').boundingBox()
  expect(account).toMatchObject({height: settings?.height, width: settings?.width, y: settings?.y})
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  await composer.fill('클라우드 답변 확인')
  await button('보내기').click()
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveText('클라우드 답변 확인')
  await button('계정').click()
  await expect(page.getByRole('dialog', {exact: true, name: '계정'})).toBeVisible()
  await expect(button('로그아웃')).toBeVisible()
  await expect(button('기기에서 실행')).toHaveCount(0)

  await button('로그아웃').click()
  await expect(page.getByLabel('컴페니언 계정 이메일')).toBeVisible()
  await button('닫기').click()
  await expect(button('계정')).toBeFocused()
  await button('설정').click()
  await expect(button('계정 편집')).toHaveCount(0)
  await expect(button('대화 모델 편집')).toHaveCount(0)
  await page.getByRole('dialog', {name: '설정'}).getByRole('button', {name: '닫기'}).click()
  await expect(composer).toHaveAttribute('placeholder', '로그인하고 말 걸기')
  await expect(composer).not.toBeEditable()
  await composer.click()
  await expect(page.getByRole('dialog', {name: '계정'})).toBeVisible()
  await expect(page.getByLabel('컴페니언 계정 이메일')).toBeVisible()
  const signIn = page.getByRole('dialog', {name: '계정'})
  await signIn.getByRole('button', {name: '닫기'}).evaluate((button) => {
    const close = button as HTMLButtonElement
    const field = document.querySelector<HTMLTextAreaElement>('textarea[aria-haspopup="dialog"]')!
    close.click()
    field.focus()
    field.dispatchEvent(
      new KeyboardEvent('keydown', {bubbles: true, cancelable: true, key: 'Enter'}),
    )
  })
  await expect(page.getByLabel('컴페니언 계정 이메일')).toBeVisible()
})

test('should show saved memories, confirm deletion, and keep the other memories', async ({
  page,
}) => {
  await mockCloud(page)
  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  const settings = page.getByRole('dialog', {name: '설정'})
  const settingsRow = settings.getByRole('button', {exact: true, name: '화면 편집'})
  const readRow = (element: HTMLElement) => {
    const {borderRadius, display, justifyContent, minHeight} = getComputedStyle(element)
    return {borderRadius, display, justifyContent, minHeight}
  }
  await expect(settingsRow).toBeVisible()
  const settingsStyle = await settingsRow.evaluate(readRow)
  await settings.getByRole('button', {exact: true, name: '닫기'}).click()
  await page.getByRole('button', {exact: true, name: '계정'}).click()
  const account = page.getByRole('dialog', {name: '계정'})
  const path = account.getByRole('navigation', {name: '계정 경로'})
  const email = account.getByText('saved@example.test', {exact: true})
  await expect(path).toHaveText('계정')
  await expect(email).toBeVisible()
  await expect(account.getByText('4,999.53 PO', {exact: true})).toBeVisible()
  await expect(account).toHaveCSS('backdrop-filter', 'blur(12px)')
  const memoryRow = account.getByRole('button', {exact: true, name: '장기기억'})
  await expect(memoryRow).toBeVisible()
  expect(await memoryRow.evaluate(readRow)).toEqual(settingsStyle)
  await expect(memoryRow.locator('svg[aria-hidden="true"]')).toBeVisible()
  await memoryRow.click()
  const current = path.getByText('장기기억', {exact: true})
  await expect(current).toHaveAttribute('aria-current', 'page')
  await expect(current).toBeFocused()
  await expect(email).toHaveCount(0)
  await expect(account.getByText('남은 PO', {exact: true})).toHaveCount(0)
  await expect(account.getByText('무가당 차를 선호한다.')).toBeVisible()
  await account.getByRole('button', {name: '더 보기'}).click()
  await expect(account.getByText('초록색을 좋아한다.')).toBeVisible()

  const item = account.getByRole('listitem').filter({hasText: '무가당 차를 선호한다.'})
  await item.getByRole('button', {name: '삭제'}).click()
  await item.getByRole('button', {name: '취소'}).click()
  await expect(item).toBeVisible()
  await item.getByRole('button', {name: '삭제'}).click()
  await item.getByRole('button', {name: '삭제하기'}).click()
  await expect(item).toHaveCount(0)
  await expect(account.getByText('초록색을 좋아한다.')).toBeVisible()

  await path.getByRole('button', {name: '계정 목록으로'}).click()
  await expect(path).toHaveText('계정')
  await expect(email).toBeVisible()
  await expect(account.getByText('4,999.53 PO', {exact: true})).toBeVisible()
  await expect(account.getByRole('button', {name: '로그아웃'})).toBeVisible()
  await account.getByRole('button', {name: '장기기억'}).click()
  await expect(account.getByText('초록색을 좋아한다.')).toBeVisible()
  await expect(item).toHaveCount(0)
})

test('should restore the saved account at startup and reply without opening settings', async ({
  page,
}) => {
  await mockCloud(page, 'checking')
  await page.goto('/')

  const account = page.getByRole('button', {exact: true, name: '계정'})
  const signOut = page.getByRole('button', {exact: true, name: '로그아웃'})
  await expect(page.locator('html')).toHaveAttribute('data-account', 'checking')
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill('첫 대화')
  const send = page.getByRole('button', {exact: true, name: '보내기'})
  await expect(send).toBeDisabled()
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-account-ready')))
  await send.click()
  await expect(page.getByRole('log').getByRole('status')).toHaveText('생각중 ...')
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-cloud-reply-ready')))
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveText('첫 대화')

  await account.click()
  await expect(page.getByLabel('컴페니언 계정 이메일')).toHaveCount(0)
  await expect(signOut).toBeVisible()
  await expect(page.getByText('saved@example.test', {exact: true})).toBeVisible()

  await page.getByRole('button', {exact: true, name: '닫기'}).click()
  await account.click()
  await expect(signOut).toBeVisible()
})

test('should clear the previous conversation before a different account sends a message', async ({
  page,
}) => {
  await mockCloud(page)

  const button = (name: string) => page.getByRole('button', {exact: true, name})
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const reply = page.getByRole('region', {name: '캐릭터 응답'})
  await page.goto('/')
  await composer.fill('첫 번째 계정의 메시지')
  await button('보내기').click()
  await expect(reply).toHaveText('첫 번째 계정의 메시지')

  await switchAccount(page)

  await composer.fill('두 번째 계정의 메시지')
  await button('보내기').click()
  await expect(reply).toHaveText('두 번째 계정의 메시지')
})

test('should open sign-in on session expiry and keep the unsent draft', async ({page}) => {
  await mockCloud(page, 'expired')
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const send = page.getByRole('button', {exact: true, name: '보내기'})
  await composer.fill('이전 대화')
  await send.click()
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveText('이전 대화')

  await composer.fill('다시 보낼 메시지')
  await send.click()
  const dialog = page.getByRole('dialog', {name: '계정'})
  await expect(dialog.getByText('로그인이 만료됐어요. 다시 로그인해 주세요.')).toBeVisible()
  await dialog.getByLabel('컴페니언 계정 이메일').fill('next@example.test')
  await dialog.getByRole('button', {name: '인증 코드 받기'}).click()
  await dialog.getByLabel('이메일 인증 코드').fill('123456')
  await dialog.getByRole('button', {exact: true, name: '로그인'}).click()
  await expect(dialog.getByText('next@example.test')).toBeVisible()
  await dialog.getByRole('button', {name: '닫기'}).click()

  await expect(composer).toHaveValue('다시 보낼 메시지')
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveCount(0)
  await send.click()
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveText('다시 보낼 메시지')
})

test('keeps the last confirmed PO when a refresh fails and lets the user try again', async ({
  page,
}) => {
  await mockCloud(page)
  await page.goto('/')
  const draft = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  await draft.fill('잔액 확인 중 보낼 필요 없는 초안')
  await expect(page.getByRole('button', {exact: true, name: '보내기'})).toBeEnabled()
  await page.evaluate(() => sessionStorage.setItem('fixture-account-without-po', 'true'))
  await page.getByRole('button', {exact: true, name: '계정'}).click()
  const account = page.getByRole('dialog', {name: '계정'})
  await expect(account.getByText('4,999.53 PO', {exact: true})).toBeVisible()
  await expect(account.getByText('마지막 확인 잔액', {exact: true})).toBeVisible()
  await page.evaluate(() => {
    sessionStorage.removeItem('fixture-account-without-po')
    sessionStorage.setItem('fixture-account-po', '4800')
  })
  await account.getByRole('button', {name: 'PO 다시 확인'}).click()
  await expect(account.getByText('4,800.00 PO', {exact: true})).toBeVisible()
  await expect(account.getByText('마지막 확인 잔액', {exact: true})).toBeHidden()
})

test('should show the sign-in form when checking the balance finds an expired session', async ({
  page,
}) => {
  await mockCloud(page)
  await page.goto('/')
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('fixture-archive:saved@example.test')))
    .not.toBeNull()
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-account-session-expired')))
  await page.getByRole('button', {exact: true, name: '계정'}).click()
  const dialog = page.getByRole('dialog', {name: '계정'})
  await expect(dialog.getByText('로그인이 만료됐어요. 다시 로그인해 주세요.')).toBeVisible()
  await expect(dialog.getByLabel('컴페니언 계정 이메일')).toBeEditable()
  await expect(dialog.getByText('남은 PO')).toHaveCount(0)
})

test('rechecks preview access without losing the cloud draft', async ({page}) => {
  await mockCloud(page, 'preview-access')
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', {exact: true, name})
  const draft = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const dialog = page.getByRole('dialog', {name: '계정'})
  const retry = dialog.getByRole('button', {name: '접속 다시 확인'})
  const previewRequired = '프리뷰 서버의 테스트 권한이 필요해요.'
  const notify = (event: string) =>
    page.evaluate((type) => globalThis.dispatchEvent(new Event(type)), event)

  await draft.fill('안녕')
  await button('보내기').click()
  await expect(dialog.getByRole('alert')).toHaveText(previewRequired)
  await expect(dialog.getByLabel('컴페니언 계정 이메일')).toHaveCount(0)
  await retry.click()
  await expect(dialog.getByRole('alert')).toHaveText(previewRequired)
  await notify('fixture-preview-access-restored')
  await retry.click()
  await expect(dialog.getByText('saved@example.test')).toBeVisible()
  await button('닫기').click()
  await expect(draft).toHaveValue('안녕')
  await button('보내기').click()
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveText('안녕')

  await notify('fixture-preview-access-expired')
  await draft.fill('이어서 보낼 메시지')
  await button('보내기').click()
  await expect(dialog.getByRole('alert')).toHaveText(previewRequired)
  await expect(dialog.getByRole('button', {name: '기기에서 실행'})).toHaveCount(0)
  await button('닫기').click()
  await expect(dialog).toBeHidden()
  await expect(draft).toHaveValue('이어서 보낼 메시지')
})

test('should recover preview access on Android resume or when reopening the account', async ({
  page,
}) => {
  await mockCloud(page, 'preview-access')
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', {exact: true, name})
  const draft = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const dialog = page.getByRole('dialog', {name: '계정'})
  const warning = dialog.getByText('프리뷰 서버의 테스트 권한이 필요해요.')
  const profile = dialog.getByText('saved@example.test')

  await draft.fill('계속 보낼 메시지')
  await button('보내기').click()
  await expect(warning).toBeVisible()
  await page.evaluate(() => {
    document.documentElement.dataset.androidForeground = 'false'
    globalThis.dispatchEvent(new Event('poffo-foreground'))
    globalThis.dispatchEvent(new Event('fixture-preview-access-restored'))
  })
  await expect(warning).toBeVisible()
  await page.evaluate(() => {
    document.documentElement.dataset.androidForeground = 'true'
    globalThis.dispatchEvent(new Event('poffo-foreground'))
  })
  await expect(profile).toBeVisible()
  await button('닫기').click()

  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-preview-access-expired')))
  await button('보내기').click()
  await expect(warning).toBeVisible()
  await button('닫기').click()
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-preview-access-restored')))
  await button('계정').click()
  await expect(profile).toBeVisible()
  await button('닫기').click()
  await expect(draft).toHaveValue('계속 보낼 메시지')
  await button('보내기').click()
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveText('계속 보낼 메시지')
})

test.describe('conversation tools with touch input', () => {
  test.use({hasTouch: true, isMobile: true})

  test('opens the reset menu above the composer without moving it or interrupting an edit', async ({
    page,
  }) => {
    await mockCloud(page)
    await page.goto('/')
    const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
    const bubble = page.getByRole('group', {name: '메시지 입력'})
    const reply = page.getByRole('region', {name: '캐릭터 응답'})
    const send = page.getByRole('button', {exact: true, name: '보내기'})
    const microphone = page.getByRole('button', {name: '연속 대화 시작'})
    const tools = page.getByRole('button', {name: '대화 도구'})
    const menu = page.getByRole('group', {name: '대화 도구 메뉴'})
    const reset = menu.getByRole('button', {name: '대화 초기화'})

    await Promise.all(
      [tools, microphone, send].flatMap((button) => [
        expect(button).toHaveCSS('width', '32px'),
        expect(button).toHaveCSS('height', '32px'),
        expect(button).toHaveCSS('border-top-left-radius', '9999px'),
      ]),
    )

    const ordinaryText = 'https://example.test/reset /resetting'
    await composer.fill(ordinaryText)
    await send.click()
    await expect(reply).toHaveText(ordinaryText)

    const draft = '보내기 전 /'
    await composer.fill(draft)
    await expect(page.getByRole('group', {name: '대화 명령'})).toHaveCount(0)
    await expect(menu).toBeHidden()
    const original = (await bubble.boundingBox())!
    await tools.tap()
    await expect(reset).toBeInViewport()
    const popup = (await menu.boundingBox())!
    expect(popup.y + popup.height).toBeLessThan(original.y)
    expect(popup.x).toBeCloseTo(original.x)
    expect(await bubble.boundingBox()).toEqual(original)
    await expect(composer).toHaveValue(draft)
    await reset.tap()
    await expect(menu.getByText('이 대화를 초기화할까요?')).toBeVisible()
    expect(await bubble.boundingBox()).toEqual(original)
    await expect(composer).toHaveValue(draft)
    await menu.getByRole('button', {name: '취소'}).tap()
    await expect(menu).toBeHidden()
    await expect(composer).toHaveValue(draft)
    await expect(reply).toHaveText(ordinaryText)
    await composer.fill(`${draft}\n둘째 줄\n셋째 줄`)
    const expanded = (await bubble.boundingBox())!
    expect(expanded.height).toBeGreaterThan(original.height)
    await tools.focus()
    await tools.press('Enter')
    await expect(menu).toBeVisible()
    const expandedPopup = (await menu.boundingBox())!
    expect(expandedPopup.y + expandedPopup.height).toBeLessThan(expanded.y)
    expect(expandedPopup.x).toBeCloseTo(expanded.x)
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  })

  test('shows progress and blocks repeat requests while resetting from the menu', async ({
    page,
  }) => {
    await mockCloud(page)
    await page.goto('/')
    const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
    const history = page.getByRole('log', {name: '대화 기록'})
    const reply = history.getByRole('region', {name: '캐릭터 응답'})
    const send = page.getByRole('button', {exact: true, name: '보내기'})
    const tools = page.getByRole('button', {name: '대화 도구'})
    const menu = page.getByRole('group', {name: '대화 도구 메뉴'})
    const loading = page.getByRole('status').filter({hasText: '대화 초기화 중…'})
    await composer.fill('이전 대화')
    await send.tap()
    await expect(reply).toHaveText('이전 대화')

    await composer.fill('이어서 질문')
    await page.evaluate(() => sessionStorage.setItem('fixture-reset-hold', 'true'))
    await tools.tap()
    await menu.getByRole('button', {name: '대화 초기화'}).tap()
    await expect(reply).toHaveText('이전 대화')
    await menu.getByRole('button', {exact: true, name: '초기화'}).tap()
    await expect(loading).toBeVisible()
    await expect(loading.locator('svg')).toBeVisible()
    await expect(tools).toBeDisabled()
    await expect(send).toBeDisabled()
    await expect(reply).toHaveText('이전 대화')
    await expect(page.locator('html')).toHaveAttribute('data-reset-requests', '1')
    await composer.fill('이어서 질문 수정')
    await composer.press('Control+Enter')
    await tools.dispatchEvent('click')
    await expect(menu).toBeHidden()
    await expect(page.locator('html')).toHaveAttribute('data-reset-requests', '1')

    await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-reset-ready')))
    await expect(loading).toHaveCount(0)
    await expect(history).toHaveCount(0)
    await expect(tools).toBeEnabled()
    await expect(composer).toHaveValue('이어서 질문 수정')
    await expect(page.locator('html')).toHaveAttribute('data-reply-requests', '1')
    await send.tap()
    await expect(reply).toHaveText('이어서 질문 수정')
  })

  test('should reset and send both parts of a draft containing a manually typed /reset', async ({
    page,
  }) => {
    await mockCloud(page)
    await page.goto('/')
    const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
    const reply = page.getByRole('region', {name: '캐릭터 응답'})
    const send = page.getByRole('button', {exact: true, name: '보내기'})
    await composer.fill('이전 대화')
    await send.tap()
    await expect(reply).toHaveText('이전 대화')

    await page.evaluate(() => sessionStorage.setItem('fixture-reset-hold', 'true'))
    await composer.fill('안녕 /reset 오늘 뭐 할까?')
    await send.tap()
    const loading = page.getByRole('status').filter({hasText: '대화 초기화 중…'})
    await expect(loading).toBeVisible()
    await expect(send).toBeDisabled()
    await expect(page.locator('html')).toHaveAttribute('data-reset-requests', '1')
    await composer.press('Control+Enter')
    await expect(page.locator('html')).toHaveAttribute('data-reset-requests', '1')
    await expect(page.locator('html')).toHaveAttribute('data-reply-requests', '1')
    await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-reset-ready')))
    await expect(page.getByRole('region', {name: '내 메시지'})).toHaveText('안녕 오늘 뭐 할까?')
    await expect(reply).toHaveText('안녕 오늘 뭐 할까?')
    await expect(loading).toHaveCount(0)
  })
})

test('should let the user prepare the next message without sending it while waiting', async ({
  page,
}) => {
  await mockCloud(page, 'checking')
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const send = page.getByRole('button', {exact: true, name: '보내기'})
  const history = page.getByRole('log', {name: '대화 기록'})
  const reply = history.getByRole('region', {name: '캐릭터 응답'})
  const root = page.locator('html')
  const finishReply = () =>
    page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-cloud-reply-ready')))

  await expect(root).toHaveAttribute('data-account', 'checking')
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-account-ready')))
  await composer.fill('첫 질문')
  await send.click()
  await expect(history.getByRole('status')).toHaveText('생각중 ...')
  await expect(composer).toBeEditable()
  await expect(composer).toHaveValue('')
  await composer.fill('다음 질문')
  await expect(send).toBeDisabled()
  await composer.press('Control+Enter')
  await expect(root).toHaveAttribute('data-reply-requests', '1')

  await finishReply()
  await expect(reply).toHaveText('첫 질문')
  await expect(composer).toHaveValue('다음 질문')
  await expect(send).toBeEnabled()
  await expect(root).toHaveAttribute('data-reply-requests', '1')
  await send.click()
  await expect(root).toHaveAttribute('data-reply-requests', '2')
  await finishReply()
  await expect(reply.last()).toHaveText('첫 질문 / 첫 질문 / 다음 질문')
})

test('should show, complete, and cancel streamed answers', async ({page}) => {
  await mockCloud(page, 'streaming')
  await page.goto('/')
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill('안녕')
  await page.getByRole('button', {exact: true, name: '보내기'}).click()
  const preview = page.getByRole('region', {name: '생성 중인 캐릭터 응답'})
  await expect(preview).toHaveText('반가워요!')
  await expect(page.getByRole('button', {name: '답변 취소'})).toBeVisible()
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-cloud-reply-ready')))
  await expect(preview).toHaveCount(0)
  await expect(page.getByRole('region', {exact: true, name: '캐릭터 응답'})).toHaveText(
    '반가워요! 오늘은 어떤 하루였어요?',
  )
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  await composer.fill('다시 안녕')
  await page.getByRole('button', {exact: true, name: '보내기'}).click()
  await expect(preview).toHaveText('반가워요!')
  await page.getByRole('button', {name: '답변 취소'}).click()
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-cloud-reply-ready')))
  await expect(preview).toHaveCount(0)
  await expect(page.getByRole('region', {exact: true, name: '캐릭터 응답'})).toHaveCount(1)
  await expect(composer).toHaveValue('다시 안녕')
})

for (const reset of [false, true]) {
  const outcome = reset ? 'applies an offline reset' : 'syncs the original reply'
  test(`keeps a failed save across reload and ${outcome}`, async ({page}) => {
    await mockCloud(page, 'durable-outbox')
    await page.goto('/')
    const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
    const send = page.getByRole('button', {exact: true, name: '보내기'})
    const reply = page.getByRole('region', {name: '캐릭터 응답'})
    const savedRemotely = () =>
      page.evaluate(
        () =>
          JSON.parse(
            sessionStorage.getItem('fixture-archive:saved@example.test') ?? 'null',
          ) as FixtureSavedArchive | null,
      )
    const text = '기기에 보관되는 답변'
    await expect.poll(async () => (await savedRemotely())?.generation).toBeTruthy()
    const original = await savedRemotely()
    await page.evaluate(() => sessionStorage.setItem('fixture-outbox-offline', 'true'))
    await composer.fill(text)
    await send.click()
    await expect(reply).toHaveText(text)
    await expect(page.getByText('기기에 보관했어요.', {exact: false})).toBeVisible()
    const source = await page.evaluate(() => sessionStorage.getItem('fixture-outbox-failed-source'))
    expect(source).toBeTruthy()

    await page.reload()
    await expect(reply).toHaveText(text)
    if (reset) {
      await expect(page.getByText('기기에 보관했어요.', {exact: false})).toBeVisible()
      await composer.fill('/reset')
      await send.click()
      await expect(reply).toHaveCount(0)
      await expect(page.getByText('연결되면 서버에도 대화 초기화가 반영됩니다.')).toBeVisible()
      await expect(page.getByText('대화 초기화 중…', {exact: true})).toHaveCount(0)
      await page.reload()
      await expect(page.getByText('연결되면 서버에도 대화 초기화가 반영됩니다.')).toBeVisible()
      await expect(reply).toHaveCount(0)
    }
    await page.evaluate(() => {
      sessionStorage.removeItem('fixture-outbox-offline')
      globalThis.dispatchEvent(new Event('online'))
    })
    if (reset) {
      await expect
        .poll(async () => (await savedRemotely())?.generation)
        .not.toBe(original?.generation)
      expect((await savedRemotely())?.turns).toEqual([])
      await expect(reply).toHaveCount(0)
    } else {
      await expect
        .poll(async () => (await savedRemotely())?.turns.map(({source}) => source.id))
        .toEqual([source])
      await expect(reply).toHaveText(text)
    }
    expect(await page.evaluate(() => sessionStorage.getItem('fixture-outbox-model-calls'))).toBe(
      '1',
    )
  })
}

test('should sync a failed save when reconnection happens before that failure is reported', async ({
  page,
}) => {
  await mockCloud(page, 'durable-outbox')
  await page.goto('/')
  const text = '재연결 중 보관된 답변'
  await page.evaluate(() => sessionStorage.setItem('fixture-outbox-hold-write', 'true'))
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill(text)
  await page.getByRole('button', {exact: true, name: '보내기'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-archive-operation', 'write')
  await expect(page.getByRole('status').filter({hasText: '대화를 저장하는 중…'})).toBeVisible()
  await expect(page.getByRole('button', {name: '답변 취소'})).toHaveCount(0)
  await expect(page.getByRole('button', {exact: true, name: '보내기'})).toBeDisabled()
  await page.evaluate(() => {
    globalThis.dispatchEvent(new Event('online'))
    globalThis.dispatchEvent(new Event('fixture-outbox-fail-write'))
  })
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveText(text)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const saved = JSON.parse(
          sessionStorage.getItem('fixture-archive:saved@example.test') ?? 'null',
        ) as FixtureSavedArchive
        return saved.turns.map(({input}) => input)
      }),
    )
    .toEqual([text])
  expect(await page.evaluate(() => sessionStorage.getItem('fixture-outbox-model-calls'))).toBe('1')
})

test('should clear the device outbox while its startup archive request is still pending', async ({
  page,
}) => {
  await mockCloud(page, 'durable-outbox')
  await page.goto('/')
  const text = '재실행 직후 지울 답변'
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const send = page.getByRole('button', {exact: true, name: '보내기'})
  const reply = page.getByRole('region', {name: '캐릭터 응답'})
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('fixture-archive:saved@example.test')))
    .not.toBeNull()
  await page.evaluate(() => sessionStorage.setItem('fixture-outbox-offline', 'true'))
  await composer.fill(text)
  await send.click()
  await expect(page.getByText('기기에 보관했어요.', {exact: false})).toBeVisible()

  await page.evaluate(() => {
    sessionStorage.removeItem('fixture-outbox-offline')
    sessionStorage.setItem('fixture-outbox-hold-open', 'true')
  })
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-archive-operation', 'open')
  await expect(reply).toHaveText(text)
  await composer.fill('/reset')
  await expect(send).toBeEnabled()
  await send.click()
  await expect(reply).toHaveCount(0)
  await expect(page.getByText('연결되면 서버에도 대화 초기화가 반영됩니다.')).toBeVisible()

  await page.evaluate(() => {
    globalThis.dispatchEvent(new Event('fixture-outbox-fail-open'))
    globalThis.dispatchEvent(new Event('online'))
  })
  await expect(page.getByText('연결되면 서버에도 대화 초기화가 반영됩니다.')).toHaveCount(0)
  await expect(reply).toHaveCount(0)
  expect(
    await page.evaluate(() => {
      const saved = JSON.parse(
        sessionStorage.getItem('fixture-archive:saved@example.test') ?? 'null',
      ) as FixtureSavedArchive
      return saved.turns
    }),
  ).toEqual([])
})

test('should reopen the archive before sending again after another device reset the conversation', async ({
  page,
}) => {
  await mockCloud(page, 'durable-outbox')
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const send = page.getByRole('button', {exact: true, name: '보내기'})
  const replies = page.getByRole('region', {name: '캐릭터 응답'})
  await composer.fill('초기화 이전 질문')
  await send.click()
  await expect(replies).toHaveText('초기화 이전 질문')

  await page.evaluate(() => {
    sessionStorage.setItem(
      'fixture-archive:saved@example.test',
      JSON.stringify({
        generation: crypto.randomUUID(),
        summary: null,
        through: null,
        turns: [],
      }),
    )
  })
  await composer.fill('연결된 대화에서 보낸 질문')
  await send.click()
  await expect(page.getByText('기기에 보관했어요.', {exact: false})).toBeVisible()
  await expect(replies).toHaveCount(2)

  await composer.fill('새 대화 첫 질문')
  await send.click()
  await expect(replies).toHaveText(['새 대화 첫 질문'])
  await expect(page.getByText('기기에 보관했어요.', {exact: false})).toHaveCount(0)
})

const checkLoadedHistory = async (page: Page, savedCount: number, pageSize: number) => {
  await mockCloud(page, 'durable-outbox')
  const older = '이미 불러온 이전 대화'
  await page.addInitScript(
    ({older, savedCount, pageSize}) => {
      sessionStorage.setItem('fixture-outbox-page-size', String(pageSize))
      const messages = Array.from({length: savedCount}, (_, index) => `이전 메시지 ${index + 1}`)
      messages[savedCount - pageSize - 1] = older
      messages[savedCount - 1] = '첫 화면의 긴 대답. '.repeat(60).trimEnd()
      const turns = messages.map((text, index) => ({
        answer: {text},
        id: String(index + 1),
        input: text,
        source: {at: Date.now(), id: crypto.randomUUID()},
      }))
      sessionStorage.setItem(
        'fixture-archive:saved@example.test',
        JSON.stringify({
          generation: crypto.randomUUID(),
          summary: '이전 요약',
          through: String(savedCount - pageSize),
          turns,
        }),
      )
    },
    {older, pageSize, savedCount},
  )
  await page.goto('/')
  const history = page.getByRole('log', {name: '대화 기록'})
  await expect.poll(() => history.evaluate((element) => element.scrollTop)).toBeGreaterThan(20)
  await history.evaluate((element) => element.scrollTo(0, 0))
  const messages = history.getByRole('region', {name: '내 메시지'})
  const previous = messages.filter({hasText: older})
  await expect(previous).toHaveCount(1)
  await expect(messages).toHaveCount(pageSize * 2)
  await page.evaluate(() => sessionStorage.setItem('fixture-outbox-offline', 'true'))
  const outgoing = '새로 저장할 메시지'
  await page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'}).fill(outgoing)
  await page.getByRole('button', {exact: true, name: '보내기'}).click()
  await expect(page.getByText('기기에 보관했어요.', {exact: false})).toBeVisible()
  await page.evaluate(() => {
    sessionStorage.removeItem('fixture-outbox-offline')
    globalThis.dispatchEvent(new Event('online'))
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const saved = JSON.parse(
          sessionStorage.getItem('fixture-archive:saved@example.test') ?? 'null',
        ) as FixtureSavedArchive
        return saved.turns.at(-1)?.input
      }),
    )
    .toBe(outgoing)
  await expect(previous).toHaveCount(1)
  await expect(messages).toHaveCount(pageSize * 2 + 1)
}

test('should retain earlier messages loaded before syncing a failed save', async ({page}) => {
  await checkLoadedHistory(page, 2, 1)
})

test('should retain a full loaded page when reconnecting to a 120-turn history', async ({page}) => {
  await checkLoadedHistory(page, 120, 24)
})

test('should scroll earlier messages while keeping the message composer fixed', async ({page}) => {
  await mockCloud(page)
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const history = page.getByRole('log', {name: '대화 기록'})
  const send = page.getByRole('button', {exact: true, name: '보내기'})
  const composerTop = await composer.evaluate((element) => element.getBoundingClientRect().top)
  const first = '첫 번째 메시지'
  const text = '긴 답변을 말풍선 안에서 읽어요. '.repeat(100).trimEnd()
  await composer.fill(first)
  await send.click()
  await expect(history.getByRole('region', {name: '캐릭터 응답'})).toHaveText(first)
  await composer.fill(text)
  await send.click()
  await expect(history.getByRole('region', {name: '캐릭터 응답'})).toHaveText([
    first,
    `${first} / ${first} / ${text}`,
  ])
  await expect(history.getByRole('region', {name: '내 메시지'})).toHaveText([first, text])
  await expect
    .poll(() => history.evaluate((element) => element.scrollHeight - element.clientHeight > 0))
    .toBe(true)
  await expect
    .poll(() =>
      history.evaluate(
        (element) => element.scrollHeight - element.clientHeight - element.scrollTop,
      ),
    )
    .toBeLessThanOrEqual(1)
  await expect(history).toHaveCSS('mask-image', /linear-gradient/u)
  await history.evaluate((element) => element.scrollTo(0, 0))
  await expect(history).toHaveCSS('mask-image', 'none')
  await expect(history.getByRole('region', {name: '내 메시지'}).first()).toBeInViewport()
  await expect
    .poll(() => composer.evaluate((element) => element.getBoundingClientRect().top))
    .toBe(composerTop)
  await expect(composer).toBeInViewport()
})

test('should use only the summary and uncompacted cloud history after reopening', async ({
  page,
}) => {
  await mockCloud(page, 'compaction')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const reply = page.getByRole('region', {name: '캐릭터 응답'}).last()
  const send = page.getByRole('button', {exact: true, name: '보내기'})
  const sendMessage = async (content: string, expected: string) => {
    await composer.fill(content)
    await send.click()
    await expect(reply).toHaveText(expected)
    await expect(composer).toHaveValue('')
  }

  await page.goto('/')
  await sendMessage('가'.repeat(4000), '답'.repeat(85))
  await sendMessage('나'.repeat(4000), '답'.repeat(85))
  await sendMessage('다'.repeat(4000), '답'.repeat(85))
  await sendMessage('라'.repeat(4000), '답'.repeat(85))
  await sendMessage('요약 기준 확인', '이전 대화 포함')
  await expect(page.locator('html')).toHaveAttribute('data-compaction', 'pending')
  await sendMessage('요약 중 질문', '요약 중 답변')
  await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-cloud-summary-ready')))
  await sendMessage('요약 후 질문', '요약과 새 대화 포함')
  await page.reload()
  await expect(page.getByRole('region', {name: '내 메시지'}).first()).toHaveText('가'.repeat(4000))
  await expect(reply).toHaveText('요약과 새 대화 포함')
  await composer.fill('다시 열고 질문')
  await send.click()
  await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveCount(8)
  await expect(reply).toHaveText('요약과 새 대화 포함')
  await expect(page.getByRole('region', {name: '내 메시지'}).last()).toHaveText('다시 열고 질문')
})

for (const scope of ['accounts', 'characters'] as const) {
  test(`should terminate pending recognition when changing ${scope}`, async ({page}) => {
    await mockCloud(page)
    await page.route(/\/assets\/dist-[\w-]+\.js$/u, (route) =>
      route.fulfill({
        body: `export default {MicVAD: {async new({onSpeechEnd}) {
          const finish = () => onSpeechEnd(new Float32Array([0.25]))
          return {
            start: () => globalThis.addEventListener('fixture-utterance', finish),
            destroy: () => globalThis.removeEventListener('fixture-utterance', finish),
          }
        }}}`,
        contentType: 'application/javascript',
      }),
    )
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext()
        const {stream} = context.createMediaStreamDestination()
        const [track] = stream.getAudioTracks()
        if (track !== undefined) {
          const stop = track.stop.bind(track)
          track.stop = () => {
            stop()
            if (context.state !== 'closed') {
              void context.close()
            }
          }
        }
        return stream
      }
      class RecognitionWorker extends EventTarget {
        postMessage() {
          const complete = () =>
            this.dispatchEvent(
              new MessageEvent('message', {
                data: {
                  text: '이전 계정의 음성',
                },
              }),
            )
          document.documentElement.dataset.recognition = 'pending'
          globalThis.addEventListener('fixture-transcript', complete, {once: true})
        }

        terminate() {
          document.documentElement.dataset.recognition = 'terminated'
        }
      }
      globalThis.Worker = new Proxy(globalThis.Worker, {
        construct: (Worker, args) =>
          args[1]?.name === 'companion-speech-to-text'
            ? new RecognitionWorker()
            : Reflect.construct(Worker, args),
      })
    })

    await page.goto('/')
    const button = (name: string) => page.getByRole('button', {exact: true, name})
    await button('연속 대화 시작').click()
    await expect(button('연속 대화 종료')).toHaveAttribute('title', /^듣는 중/u)
    await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-utterance')))
    await expect(page.locator('html')).toHaveAttribute('data-recognition', 'pending')
    if (scope === 'accounts') {
      await switchAccount(page)
    } else {
      await button('설정').click()
      await button('캐릭터 편집').click()
      await page
        .getByLabel('Poffo 파일 추가')
        .setInputFiles(
          fileURLToPath(
            new URL('../../wallpaper-web/public/models/profile/model.poffo', import.meta.url),
          ),
        )
      await expect(
        page.getByRole('button', {exact: true, name: 'model', pressed: true}),
      ).toBeVisible()
      await button('닫기').click()
    }
    await page.evaluate(() => globalThis.dispatchEvent(new Event('fixture-transcript')))
    await expect(page.locator('html')).toHaveAttribute('data-recognition', 'terminated')
    await expect(button('연속 대화 시작')).toBeVisible()
    await expect(page.getByRole('region', {name: '캐릭터 응답'})).toHaveCount(0)
  })
}
