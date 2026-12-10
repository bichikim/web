import {expect, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'
import {DEFAULT_POFFO_VOICE} from '@winter-love/wallpaper/settings/voice'
import {createEmptyDocument} from '@winter-love/puppet/player'

test('should reuse the displayed character when opening model settings', async ({page}) => {
  test.setTimeout(60_000)
  const preparations: string[] = []
  page.on('worker', (worker) => {
    if (worker.url().includes('prepare-puppet-document-worker')) {
      preparations.push(worker.url())
    }
  })

  await page.goto('/')
  await expect(page.getByText('캐릭터 불러오는 중')).toHaveCount(0, {timeout: 30_000})
  await expect(page.locator('canvas')).toBeVisible()
  expect(preparations).toHaveLength(1)

  const settings = page.getByRole('button', {exact: true, name: '설정'})
  const openModelSettings = async () => {
    await settings.click()
    await page.getByText('동작과 터치', {exact: true}).click()
    await expect(page.getByRole('button', {name: '+ 관절 연결'})).toBeEnabled({timeout: 20_000})
    await page.getByRole('button', {exact: true, name: '닫기'}).click()
  }
  await openModelSettings()
  await openModelSettings()
  expect(preparations).toHaveLength(1)
})

test('should import a normal Poffo model and reopen it from the library', async ({page}) => {
  const model = fileURLToPath(
    new URL('../../wallpaper-web/public/models/profile/model.poffo', import.meta.url),
  )
  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByLabel('Poffo 파일 추가').setInputFiles(model)
  await expect(page.getByRole('button', {exact: true, name: 'model', pressed: true})).toBeVisible()
  await page.reload()
  const character = page.getByRole('region', {name: 'model 캐릭터'})
  await expect(character.locator('canvas')).toBeVisible()
  await expect(character.getByRole('status')).toHaveCount(0, {timeout: 20_000})
})

test('should keep a character with an external motion sound out of the library', async ({page}) => {
  const sound = 'https://assets.example/voice.wav'
  const requests: string[] = []
  await page.route(sound, (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  const settings = page.getByRole('button', {exact: true, name: '설정'})
  const rejected = page.getByRole('button', {exact: true, name: 'external-sound'})
  const document = {
    ...createEmptyDocument(),
    motions: [{duration: 1, id: 'wave', sound: {src: sound}, tracks: []}],
  }

  await page.goto('/')
  await settings.click()
  await page.getByLabel('Poffo 파일 추가').setInputFiles({
    buffer: Buffer.from(JSON.stringify(document)),
    mimeType: 'application/json',
    name: 'external-sound.json',
  })
  await expect(page.getByRole('alert')).toHaveText(
    '캐릭터 소리는 크기 제한 안의 내장 WAV 파일이어야 해요.',
  )
  await expect(page.getByRole('button', {exact: true, name: 'Ash', pressed: true})).toBeVisible()
  await expect(rejected).toHaveCount(0)

  await page.reload()
  await settings.click()
  await expect(rejected).toHaveCount(0)
  expect(requests).toHaveLength(0)
})

test('should save a tracking option selected from the Companion settings dialog', async ({
  page,
}) => {
  const openTrackingSettings = async () => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByText('동작과 터치', {exact: true}).click()
  }
  const tracking = page.getByRole('combobox', {name: '트래킹 입력'})

  await page.goto('/')
  await openTrackingSettings()
  await tracking.click()
  const options = page.getByRole('listbox', {name: '트래킹 입력'})
  await expect(options).toHaveCSS('position', 'fixed')
  await options.getByRole('option', {exact: true, name: '손가락 따라보기'}).click()
  await expect(tracking).toHaveText('손가락 따라보기')
  await expect(options).toBeHidden()

  await page.reload()
  await openTrackingSettings()
  await expect(tracking).toHaveText('손가락 따라보기')
})

test('should use the local model when a saved voice selected ChatGPT', async ({page}) => {
  await page.addInitScript(
    (voice) => {
      localStorage.setItem(
        'poffo-companion:widget:ash',
        JSON.stringify({speech: {enabled: true, voice, x: 0.9, y: 0.05}}),
      )
    },
    {...DEFAULT_POFFO_VOICE, provider: 'chatgpt'},
  )

  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByText('음성', {exact: true}).click()
  await expect(page.getByRole('combobox', {name: '음성 모델'})).toHaveText('INT8 · 145 MB')
  await expect(page.getByRole('combobox', {name: '음성 서비스'})).toHaveCount(0)
})
