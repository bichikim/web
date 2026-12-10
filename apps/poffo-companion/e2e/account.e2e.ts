import {expect, type Page, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'

const mockCloud = async (page: Page, mode: 'echo' | 'bounded' = 'echo') => {
  await page.addInitScript((mode) => {
    localStorage.setItem(
      'poffo-companion:widget:ash',
      JSON.stringify({
        mode: 'cloud',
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
    let signedIn = true
    Object.assign(globalThis, {
      __TAURI_INTERNALS__: {
        async invoke(command: string, args: {messages?: Array<{content: string}>}) {
          switch (command) {
            case 'companion_signed_in':
              return signedIn
            case 'companion_sign_out':
              signedIn = false
              return undefined
            case 'companion_request_code':
              return undefined
            case 'companion_sign_in':
              signedIn = true
              return undefined
            case 'companion_reply':
              if (mode === 'bounded') {
                const bytes = new TextEncoder().encode(JSON.stringify({messages: args.messages}))
                if (bytes.length > 49_152) {
                  throw new Error('Companion request exceeds the byte limit')
                }
                const recentTurns =
                  args.messages?.length === 7 && args.messages[0]?.content === '나'.repeat(4000)
                return (
                  '답'.repeat(85) +
                  (args.messages?.at(-1)?.content === 'hi' && recentTurns ? ' 완료' : '')
                )
              }
              return args.messages?.map(({content}) => content).join(' / ')
            default:
              return undefined
          }
        },
      },
      isTauri: true,
    })
  }, mode)
}

const switchAccount = async (page: Page) => {
  const button = (name: string) => page.getByRole('button', {exact: true, name})
  await button('설정').click()
  await button('로그아웃').click()
  await expect(page.getByLabel('컴페니언 계정 이메일')).toBeVisible()
  await expect.soft(page.getByRole('region', {name: '캐릭터 응답'})).toHaveCount(0)
  await page.getByLabel('컴페니언 계정 이메일').fill('next@example.test')
  await button('인증 코드 받기').click()
  await page.getByLabel('이메일 인증 코드').fill('123456')
  await button('로그인').click()
  await expect(button('로그아웃')).toBeVisible()
  await button('닫기').click()
}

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

test('should scroll a long reply while keeping the message composer visible', async ({page}) => {
  await mockCloud(page)
  await page.goto('/')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const text = '긴 답변을 말풍선 안에서 읽어요. '.repeat(100).trimEnd()
  await composer.fill(text)
  await page.getByRole('button', {exact: true, name: '보내기'}).click()
  const reply = page.getByRole('region', {name: '캐릭터 응답'})
  await expect(reply).toHaveText(text)
  await expect
    .poll(() => reply.evaluate((element) => element.scrollHeight > element.clientHeight))
    .toBe(true)
  await expect(composer).toBeInViewport()
})

test('should send another message after the Korean conversation fills the cloud byte budget', async ({
  page,
}) => {
  await mockCloud(page, 'bounded')
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const reply = page.getByRole('region', {name: '캐릭터 응답'})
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
  await sendMessage('hi', `${'답'.repeat(85)} 완료`)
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
