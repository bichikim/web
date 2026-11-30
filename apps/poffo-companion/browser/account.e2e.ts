import {expect, test} from 'playwright/test'

test('should clear the previous conversation before a different account sends a message', async ({
  page,
}) => {
  await page.addInitScript(() => {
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
              return args.messages?.map(({content}) => content).join(' / ')
            default:
              return undefined
          }
        },
      },
      isTauri: true,
    })
  })

  const button = (name: string) => page.getByRole('button', {exact: true, name})
  const composer = page.getByRole('textbox', {name: '캐릭터에게 보낼 메시지'})
  const reply = page.getByRole('region', {name: '캐릭터 응답'})
  await page.goto('/')
  await composer.fill('첫 번째 계정의 메시지')
  await button('보내기').click()
  await expect(reply).toHaveText('첫 번째 계정의 메시지')

  await button('설정').click()
  await button('로그아웃').click()
  await expect(page.getByLabel('컴페니언 계정 이메일')).toBeVisible()
  await expect.soft(reply).toHaveCount(0)
  await page.getByLabel('컴페니언 계정 이메일').fill('next@example.test')
  await button('인증 코드 받기').click()
  await page.getByLabel('이메일 인증 코드').fill('123456')
  await button('로그인').click()
  await expect(button('로그아웃')).toBeVisible()
  await button('닫기').click()

  await composer.fill('두 번째 계정의 메시지')
  await button('보내기').click()
  await expect(reply).toHaveText('두 번째 계정의 메시지')
})
