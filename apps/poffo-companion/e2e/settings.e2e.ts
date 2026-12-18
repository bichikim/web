import {expect, test} from 'playwright/test'
import {fileURLToPath} from 'node:url'
import {DEFAULT_POFFO_VOICE} from '@winter-love/wallpaper/settings/voice'
import {DEFAULT_POFFO_SPEECH} from '@winter-love/wallpaper/settings/library-model'
import {createEmptyDocument} from '@winter-love/puppet/player'

test('should return through a parent breadcrumb and switch sibling settings', async ({page}) => {
  await page.goto('/')
  await Promise.all(
    ['계정', '대화방', '시선 추적', '설정'].map((name) =>
      expect(page.getByRole('button', {exact: true, name})).toHaveCSS(
        'backdrop-filter',
        'blur(12px)',
      ),
    ),
  )
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  const path = page.getByRole('navigation', {name: '설정 경로'})
  await page.getByRole('button', {exact: true, name: '동작 편집'}).click()
  const category = path.getByRole('combobox', {name: '설정 항목 선택'})
  await expect(category).toHaveText('동작')
  const root = await path.getByRole('button', {name: '설정 목록으로'}).boundingBox()
  const child = await category.boundingBox()
  expect(root).not.toBeNull()
  expect(child).not.toBeNull()
  if (root !== null && child !== null) {
    expect(Math.abs(root.y + root.height / 2 - child.y - child.height / 2)).toBeLessThan(1)
  }
  const tracking = page.getByRole('combobox', {name: '트래킹 입력'})
  const animation = page.getByRole('combobox', {name: '기본 애니메이션'})
  const trackingBindings = page.getByText('입력과 파라미터 연결', {exact: true})
  const motionPage = path.getByRole('combobox', {name: '동작 항목 선택'})
  await page.getByRole('button', {name: '기본 애니메이션 편집'}).click()
  await expect(motionPage).toHaveText('기본 애니메이션')
  await expect(animation).toBeVisible()
  await expect(tracking).toHaveCount(0)
  await motionPage.click()
  await expect(page.getByRole('option', {exact: true, name: '시선'})).toHaveCount(0)
  await page.getByRole('option', {exact: true, name: '캐릭터 터치'}).click()
  const leftArm = page.getByRole('button', {exact: true, name: '왼팔 편집'})
  await leftArm.click()
  await expect(path.getByRole('button', {name: '캐릭터 터치 목록으로'})).toBeVisible()
  await expect(path.getByRole('combobox', {name: '터치 선택'})).toHaveText('왼팔')
  await expect(page.getByLabel('관절 연결 이름')).toHaveValue('왼팔')
  await expect(animation).toBeHidden()
  await expect(tracking).toBeHidden()
  await expect(trackingBindings).toBeHidden()
  await expect(leftArm).toBeHidden()
  await path.getByRole('button', {name: '캐릭터 터치 목록으로'}).click()
  await expect(leftArm).toBeVisible()
  await category.click()
  await page.getByRole('option', {exact: true, name: '시선'}).click()
  await expect(category).toHaveText('시선')
  await expect(motionPage).toHaveCount(0)
  await tracking.click()
  await page.getByRole('option', {exact: true, name: '손가락 따라보기'}).click()
  await expect(tracking).toHaveText('손가락 따라보기')
  await expect(trackingBindings).toBeVisible()
  await category.click()
  await page.getByRole('option', {exact: true, name: '음성'}).click()
  await expect(category).toHaveText('음성')
  await expect(animation).toBeHidden()
  await expect(path.getByRole('combobox', {name: '터치 선택'})).toHaveCount(0)
  await expect(page.getByText('Fish Audio S3 Pro · 클라우드', {exact: true})).toBeVisible()
  await path.getByRole('button', {name: '설정 목록으로'}).click()
  await expect(page.getByRole('button', {exact: true, name: '동작 편집'})).toBeVisible()
  await expect(page.getByText('Fish Audio S3 Pro · 클라우드', {exact: true})).toHaveCount(0)
})

test('preserves the playback volume from a retired engine', async ({page}) => {
  const openVoice = async () => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByText('음성', {exact: true}).click()
  }
  const volume = page.getByRole('spinbutton', {name: '읽기 음량'})
  await page.addInitScript(
    (speech) => {
      const key = 'poffo-companion:widget:ash'
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify({speech}))
      }
    },
    {
      ...DEFAULT_POFFO_SPEECH,
      voice: {
        ...DEFAULT_POFFO_VOICE,
        engine: 'zonos',
        voice: 'Yuna',
        volume: 65,
        zonosVoice: 'minjun',
      },
    },
  )
  await page.goto('/')
  await openVoice()
  await expect(page.getByText('Fish Audio S3 Pro · 클라우드', {exact: true})).toBeVisible()
  await expect(volume).toHaveValue('65')
  await volume.fill('55')
  await volume.press('Enter')
  await page.reload()
  await openVoice()
  await expect(volume).toHaveValue('55')
})

test('should offer 120 FPS on a high-refresh display and remember the selection', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(globalThis, {
      __TAURI_INTERNALS__: {
        invoke: (command: string) =>
          Promise.resolve(
            command === 'companion_display_refresh_rate'
              ? Number(sessionStorage.getItem('test:display-refresh-rate') ?? 120)
              : false,
          ),
      },
      isTauri: true,
    })
  })
  await page.goto('/')
  const settings = page.getByRole('button', {exact: true, name: '설정'})
  const frameRate = page.getByRole('combobox', {name: '캐릭터 최대 FPS'})
  await settings.click()
  await page.getByRole('button', {name: '화면 편집'}).click()
  await expect(frameRate).toHaveText('60 FPS')
  await frameRate.click()
  await expect(page.getByRole('listbox', {name: '캐릭터 최대 FPS'}).getByRole('option')).toHaveText(
    ['30 FPS', '60 FPS', '120 FPS'],
  )
  await page.getByRole('option', {exact: true, name: '30 FPS'}).click()
  await expect(frameRate).toHaveText('30 FPS')
  await frameRate.click()
  await page.getByRole('option', {exact: true, name: '120 FPS'}).click()
  await expect(frameRate).toHaveText('120 FPS')
  await page.reload()
  await settings.click()
  await page.getByRole('button', {name: '화면 편집'}).click()
  await expect(frameRate).toHaveText('120 FPS')

  await page.evaluate(() => {
    sessionStorage.setItem('test:display-refresh-rate', '60')
    globalThis.dispatchEvent(new Event('resize'))
  })
  await expect(frameRate).toHaveText('60 FPS')
  await frameRate.click()
  await expect(page.getByRole('listbox', {name: '캐릭터 최대 FPS'}).getByRole('option')).toHaveText(
    ['30 FPS', '60 FPS'],
  )

  await frameRate.press('Escape')
  await page.evaluate(() => {
    sessionStorage.setItem('test:display-refresh-rate', '120')
    globalThis.dispatchEvent(new Event('resize'))
  })
  await expect(frameRate).toHaveText('120 FPS')
})

test('should remember the chosen scene and cover phone and tablet screens', async ({page}) => {
  await page.setViewportSize({height: 800, width: 360})
  await page.addInitScript(() => {
    localStorage.setItem('poffo-companion:placement:ash', JSON.stringify({scale: 1, x: 0, y: 0}))
  })
  await page.goto('/')
  const settings = page.getByRole('dialog', {name: '설정'})
  const display = async () => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await settings.getByRole('button', {exact: true, name: '화면 편집'}).click()
  }
  const choose = async (name: string) => {
    await display()
    await settings.getByRole('combobox', {name: '배경'}).click()
    await page.getByRole('option', {exact: true, name}).click()
    await settings.getByRole('button', {exact: true, name: '닫기'}).click()
  }
  const stage = page.getByRole('region', {name: /캐릭터$/u})
  const scene = stage.locator('img[alt=""]')
  const fillsStage = () =>
    scene.evaluate((image: HTMLImageElement) => {
      const view = image.closest('section')?.getBoundingClientRect()
      const picture = image.getBoundingClientRect()
      return (
        view !== undefined &&
        image.naturalWidth > 0 &&
        getComputedStyle(image).objectFit === 'cover' &&
        picture.left <= view.left &&
        picture.top <= view.top &&
        picture.right >= view.right &&
        picture.bottom >= view.bottom
      )
    })
  await choose('하늘색 편지지')
  await expect(scene).toHaveAttribute('src', /blue-letter-paper/u)
  await expect.poll(fillsStage).toBe(true)

  await page.setViewportSize({height: 768, width: 1024})
  await choose('라일락 점선 노트')
  await expect(scene).toHaveAttribute('src', /cream-lilac-notebook/u)
  await expect.poll(fillsStage).toBe(true)
  await page.reload()
  await expect(scene).toHaveAttribute('src', /cream-lilac-notebook/u)
  await choose('프로필 배경')
  await expect(scene).toHaveAttribute('src', /profile-/u)
})

test('should zoom the backdrop by 3% when the character scales to 1.5 times', async ({page}) => {
  await page.setViewportSize({height: 800, width: 360})
  await page.addInitScript(() => {
    localStorage.setItem('poffo-companion:background', 'wallpaper-profile')
    localStorage.setItem('poffo-companion:placement:ash', JSON.stringify({scale: 1, x: 0, y: 0}))
  })
  await page.goto('/')
  const scene = page.getByRole('region', {name: /캐릭터$/u}).locator('img[alt=""]')
  const input = page.getByPlaceholder('말 걸기')
  const bounds = () => scene.evaluate((image) => image.getBoundingClientRect().toJSON())
  const original = await bounds()
  const composer = await input.boundingBox()
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', {
    touchPoints: [
      {id: 1, x: 120, y: 400},
      {id: 2, x: 240, y: 400},
    ],
    type: 'touchStart',
  })
  await session.send('Input.dispatchTouchEvent', {
    touchPoints: [
      {id: 1, x: 90, y: 400},
      {id: 2, x: 270, y: 400},
    ],
    type: 'touchMove',
  })
  await session.send('Input.dispatchTouchEvent', {touchPoints: [], type: 'touchEnd'})
  await session.detach()

  const characterZoom = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('poffo-companion:placement:ash') ?? '{}').scale,
    )
  await expect.poll(characterZoom).toBeCloseTo(1.5, 2)
  await expect.poll(async () => (await bounds()).width / original.width).toBeCloseTo(1.03, 3)
  const enlarged = await bounds()
  expect(enlarged.left + enlarged.width / 2).toBeCloseTo(180, 2)
  expect(enlarged.top + enlarged.height / 2).toBeCloseTo(400, 2)
  expect(await input.boundingBox()).toEqual(composer)
})

test('should move the backdrop by 10% of a pan and stop at the screen edge', async ({page}) => {
  await page.setViewportSize({height: 800, width: 360})
  await page.addInitScript(() => {
    localStorage.setItem('poffo-companion:background', 'wallpaper-profile')
    localStorage.setItem('poffo-companion:placement:ash', JSON.stringify({scale: 1, x: 0, y: 0}))
  })
  await page.goto('/')
  const scene = page.getByRole('region', {name: /캐릭터$/u}).locator('img[alt=""]')
  const bounds = () => scene.evaluate((image) => image.getBoundingClientRect().toJSON())
  const before = await bounds()
  const session = await page.context().newCDPSession(page)
  const pan = async (endY: number) => {
    await session.send('Input.dispatchTouchEvent', {
      touchPoints: [
        {id: 1, x: 90, y: 220},
        {id: 2, x: 210, y: 220},
      ],
      type: 'touchStart',
    })
    await session.send('Input.dispatchTouchEvent', {
      touchPoints: [
        {id: 1, x: 90, y: endY},
        {id: 2, x: 210, y: endY},
      ],
      type: 'touchMove',
    })
    await session.send('Input.dispatchTouchEvent', {touchPoints: [], type: 'touchEnd'})
  }
  const characterY = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('poffo-companion:placement:ash') ?? '{}').y)
  try {
    await pan(370)
    await expect.poll(characterY).toBeCloseTo(150, 0)
    await expect.poll(async () => (await bounds()).top - before.top).toBeCloseTo(15, 2)

    await pan(580)
    await expect.poll(characterY).toBeCloseTo(400, 0)
    await expect.poll(async () => (await bounds()).top).toBeCloseTo(0, 2)
    expect((await bounds()).bottom).toBeGreaterThan(800)
  } finally {
    await session.detach()
  }
})

test('should offer only the three profile backgrounds and replace an old selection', async ({
  page,
}) => {
  await page.setViewportSize({height: 819, width: 738})
  await page.addInitScript(() => {
    const key = 'poffo-companion:background'
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, 'glasshouse-letter')
    }
  })
  await page.goto('/')
  const scene = page.getByRole('region', {name: /캐릭터$/u}).locator('img[alt=""]')
  const expectSource = (file: string) =>
    expect(scene).toHaveAttribute('src', new RegExp(`/${file}-[^/]+\\.webp$`, 'u'))
  const pictureAspect = () =>
    scene.evaluate((image: HTMLImageElement) => image.naturalWidth / image.naturalHeight)
  await expectSource('profile')
  await expect.poll(pictureAspect).toBe(1)

  const settings = page.getByRole('dialog', {name: '설정'})
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await settings.getByRole('button', {exact: true, name: '화면 편집'}).click()
  const backgrounds = settings.getByRole('combobox', {name: '배경'})
  await expect(backgrounds).toHaveText('프로필 배경')
  await backgrounds.click()
  const list = page.getByRole('listbox', {name: '배경'})
  await expect(list.getByRole('option')).toHaveText([
    '프로필 배경',
    '하늘색 편지지',
    '라일락 점선 노트',
  ])
  await list.getByRole('option', {exact: true, name: '하늘색 편지지'}).click()
  await expectSource('blue-letter-paper')
  await expect.poll(pictureAspect).toBe(1)

  await page.setViewportSize({height: 840, width: 360})
  await backgrounds.click()
  await list.getByRole('option', {exact: true, name: '라일락 점선 노트'}).click()
  await expectSource('cream-lilac-notebook')
  await expect.poll(pictureAspect).toBe(1)
  await page.reload()
  await expectSource('cream-lilac-notebook')
})

test('should ignore a previously saved background scale', async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('poffo-companion:background', 'wallpaper-profile')
    localStorage.setItem('poffo-companion:background:scale:wallpaper-profile', '160')
    localStorage.setItem('poffo-companion:placement:ash', JSON.stringify({scale: 1, x: 0, y: 0}))
  })
  await page.goto('/')
  const stage = page.getByRole('region', {name: /캐릭터$/u})
  const scene = stage.locator('img[alt=""]')
  await expect(scene).toHaveAttribute('src', /profile-/u)
  const stageWidth = () => stage.evaluate((element) => element.clientWidth)
  const pictureWidth = () => scene.evaluate((image) => image.getBoundingClientRect().width)
  await expect.poll(async () => (await pictureWidth()) / (await stageWidth())).toBeCloseTo(1.08, 3)
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByRole('button', {exact: true, name: '화면 편집'}).click()
  await expect(page.getByRole('slider', {name: '배경 크기'})).toHaveCount(0)
})

test('should show only 30 and 60 FPS when a high-refresh display is unconfirmed', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('poffo-companion:animation-frame-rate', '120'),
  )
  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  const frameRate = page.getByRole('combobox', {name: '캐릭터 최대 FPS'})
  await page.getByRole('button', {name: '화면 편집'}).click()
  await expect(frameRate).toHaveText('60 FPS')
  await frameRate.click()
  await expect(page.getByRole('listbox', {name: '캐릭터 최대 FPS'}).getByRole('option')).toHaveText(
    ['30 FPS', '60 FPS'],
  )
})

for (const {stored, expected, label} of [
  {expected: '3', label: 'a fresh character', stored: undefined},
  {expected: '3', label: 'a saved source without a gain', stored: {source: 'speech'}},
  {expected: '2', label: 'a saved gain', stored: {gain: 2, source: 'voice'}},
] as const) {
  test(`should show the Companion lip-sync gain for ${label}`, async ({page}) => {
    if (stored !== undefined) {
      await page.addInitScript((lipsync) => {
        localStorage.setItem(
          'poffo-companion:widget:ash',
          JSON.stringify({speech: {enabled: true, lipsync, x: 0.9, y: 0.05}}),
        )
      }, stored)
    }
    await page.goto('/')
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByRole('button', {exact: true, name: '립싱크 편집'}).click()
    await expect(page.getByRole('spinbutton', {name: '립싱크 움직임 배율'})).toHaveAttribute(
      'aria-valuenow',
      expected,
    )
  })
}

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
  await expect(page.getByRole('heading', {name: 'Poffo Companion'})).toHaveCount(0)
  await expect(settings).toHaveText('')
  const openModelSettings = async () => {
    await settings.click()
    await page.getByRole('button', {exact: true, name: '동작 편집'}).click()
    await page.getByRole('button', {exact: true, name: '캐릭터 터치 편집'}).click()
    await expect(page.getByRole('button', {name: '+ 관절 연결'})).toBeEnabled({timeout: 20_000})
    await page.getByRole('button', {exact: true, name: '닫기'}).click()
  }
  await openModelSettings()
  await openModelSettings()
  expect(preparations).toHaveLength(1)
})

test('should reuse an imported character silhouette while the model reloads', async ({page}) => {
  const model = fileURLToPath(
    new URL('../../wallpaper-web/public/models/profile/model.poffo', import.meta.url),
  )
  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByRole('button', {name: '캐릭터 편집'}).click()
  await page.getByLabel('Poffo 파일 추가').setInputFiles(model)
  await expect(page.getByRole('button', {exact: true, name: 'model', pressed: true})).toBeVisible()
  const releaseModel = Promise.withResolvers<void>()
  await page.route(/prepare-puppet-document-worker/u, async (route) => {
    await releaseModel.promise
    await route.continue()
  })
  await page.reload({waitUntil: 'domcontentloaded'})
  const character = page.getByRole('region', {name: 'model 캐릭터'})
  try {
    await expect(character.locator('[data-character-loading-mask]')).toHaveCSS(
      'mask-image',
      /blob:/u,
    )
  } finally {
    releaseModel.resolve()
  }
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
  await page.getByRole('button', {name: '캐릭터 편집'}).click()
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
  await page.getByRole('button', {name: '캐릭터 편집'}).click()
  await expect(rejected).toHaveCount(0)
  expect(requests).toHaveLength(0)
})

test('should save a tracking option selected from the Companion settings dialog', async ({
  page,
}) => {
  const openTrackingSettings = async () => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByRole('button', {exact: true, name: '시선 편집'}).click()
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

test('should save the calibrated front position separately for each tracking input', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const key = 'poffo-companion:widget:ash'
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify({tracking: 'camera'}))
    }
    globalThis.Worker = new Proxy(Worker, {
      construct(target, args) {
        if (!String(args[0]).includes('face-worker')) {
          return Reflect.construct(target, args)
        }
        const worker = {
          onmessage: null as ((event: MessageEvent) => void) | null,
          postMessage() {},
          terminate: () => globalThis.removeEventListener('test:face', sendPoint),
        }
        const sendPoint = (event: Event) => {
          if (event instanceof CustomEvent) {
            worker.onmessage?.(
              new MessageEvent('message', {data: {point: event.detail, type: 'point'}}),
            )
          }
        }
        globalThis.addEventListener('test:face', sendPoint)
        return worker
      },
    })
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => new Promise<MediaStream>(() => {}),
    })
  })
  const openGaze = async () => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByRole('button', {name: '시선 편집'}).click()
  }
  const selectInput = async (name: string) => {
    await page.getByRole('combobox', {name: '트래킹 입력'}).click()
    await page.getByRole('option', {exact: true, name}).click()
  }
  const horizontalCenter = page.getByRole('spinbutton', {exact: true, name: '정면 좌우'})
  const verticalCenter = page.getByRole('spinbutton', {exact: true, name: '정면 상하'})
  const headResponse = page.getByRole('spinbutton', {name: '머리 좌우 반응'})
  const settings = page.getByRole('dialog', {exact: true, name: '설정'})
  const calibration = page.getByRole('dialog', {exact: true, name: '시선 보정'})
  const calibrate = calibration.getByRole('button', {exact: true, name: '정면 맞추기'})
  const advanced = page.getByText('보정 세부 조정', {exact: true})
  const publishFace = (detected: boolean) =>
    page.evaluate((detected) => {
      globalThis.dispatchEvent(new CustomEvent('test:face', {detail: {detected, x: 0.4, y: -0.5}}))
    }, detected)

  await page.goto('/')
  await openGaze()
  await expect(settings.getByText('정면 기준', {exact: true})).toHaveCount(0)
  await expect(settings.getByText('현재 얼굴', {exact: true})).toHaveCount(0)
  await expect(settings.getByRole('button', {name: '현재 얼굴 위치를 정면으로'})).toHaveCount(0)
  await expect(settings.getByRole('button', {name: '보정 초기화'})).toBeHidden()
  await settings.getByRole('button', {exact: true, name: '시선 보정'}).click()
  await expect(calibration.getByRole('status')).toHaveText('얼굴을 찾는 중…')
  await expect(calibrate).toBeDisabled()
  await expect(horizontalCenter).toBeHidden()
  await publishFace(true)
  await expect(calibration.getByRole('status')).toHaveText('얼굴 인식됨')
  await calibrate.click()
  await publishFace(false)
  await expect(calibrate).toBeDisabled()
  await calibration.getByRole('button', {exact: true, name: '저장'}).click()
  await advanced.click()
  await expect(horizontalCenter).toHaveValue('0.4')
  await expect(verticalCenter).toHaveValue('-0.5')
  await headResponse.fill('1.5')
  await headResponse.press('Enter')
  await selectInput('손가락 따라보기')
  await expect(headResponse).toHaveValue('1')
  await selectInput('카메라 속 얼굴 따라보기')
  await page.reload()
  await openGaze()
  await advanced.click()
  await expect(horizontalCenter).toHaveValue('0.4')
  await expect(verticalCenter).toHaveValue('-0.5')
  await expect(headResponse).toHaveValue('1.5')
  await settings.getByRole('button', {name: '보정 초기화'}).click()
  await expect(verticalCenter).toHaveValue('0')
  await expect(headResponse).toHaveValue('1.5')
})

test('should preview gaze gains and inversion on the character before saving', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => new Promise<MediaStream>(() => {}),
    })
    globalThis.Worker = new Proxy(Worker, {
      construct(target, args) {
        if (!String(args[0]).includes('face-worker')) {
          return Reflect.construct(target, args)
        }
        const worker = {
          onmessage: null as ((event: MessageEvent) => void) | null,
          postMessage(message: {pose: boolean}) {
            const pose = message.pose ? {eyes: {x: 0.2, y: 0}, head: {x: 0.4, y: 0.3}} : null
            queueMicrotask(() =>
              worker.onmessage?.(
                new MessageEvent('message', {
                  data: {point: {detected: true, pose, x: 0.1, y: -0.2}, type: 'point'},
                }),
              ),
            )
          },
          terminate() {},
        }
        return worker
      },
    })
  })
  const openSettings = async () => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByRole('button', {exact: true, name: '시선 편집'}).click()
  }
  const entry = page.getByRole('button', {exact: true, name: '시선 보정'})
  const openCalibration = () => entry.click()
  const calibration = page.getByRole('dialog', {exact: true, name: '시선 보정'})
  const horizontal = calibration.getByRole('slider', {name: '좌우 따라가기'})
  const vertical = calibration.getByRole('slider', {name: '상하 따라가기'})
  const invert = calibration.getByRole('switch', {name: '좌우 반전'})
  const track = page.getByRole('combobox', {name: '트래킹 입력'})
  const select = async (name: string) => {
    await track.click()
    await page.getByRole('option', {exact: true, name}).click()
  }
  const positionMode = '카메라 속 얼굴 따라보기'
  const poseMode = '카메라 머리·눈·몸 따라 하기'

  await page.goto('/')
  await openSettings()
  await expect(track).toHaveText('없음')
  await expect(entry).toBeHidden()
  await select('손가락 따라보기')
  await expect(entry).toBeHidden()
  await select(positionMode)
  await openCalibration()
  await expect(calibration).toBeVisible()
  await expect(page.locator('canvas[aria-label="Ash"]')).toHaveCount(1)
  await horizontal.fill('150')
  await vertical.fill('75')
  await invert.click()
  await expect(invert).toBeChecked()
  await calibration.getByRole('button', {name: '취소'}).click()
  await expect(track).toHaveText(positionMode)
  await openCalibration()
  await expect(horizontal).toHaveValue('100')
  await expect(invert).not.toBeChecked()
  await horizontal.fill('150')
  await vertical.fill('75')
  await invert.click()
  await calibration.getByRole('button', {name: '저장'}).click()
  await expect(track).toHaveText(positionMode)
  await select(poseMode)
  await openCalibration()
  await expect(calibration.getByRole('status')).toHaveText('머리·눈 인식됨')
  await expect(horizontal).toHaveValue('100')
  await calibration.getByRole('button', {name: '정면 맞추기'}).click()
  await horizontal.fill('225')
  await calibration.getByRole('button', {name: '저장'}).click()
  await expect(track).toHaveText(poseMode)
  await page.reload()
  await openSettings()
  await openCalibration()
  await expect(horizontal).toHaveValue('225')
  await expect(invert).not.toBeChecked()
  const profiles = await page.evaluate(() => {
    const stored = localStorage.getItem('poffo-companion:widget:ash')
    return JSON.parse(stored ?? '{}').trackingProfiles
  })
  expect(profiles['camera-pose'].options).toMatchObject({poseEyeCenterX: 0.2, poseHeadCenterX: 0.4})
  expect(profiles.camera.options).not.toHaveProperty('poseHeadCenterX')
  await calibration.getByRole('button', {name: '취소'}).click()
  await select(positionMode)
  await openCalibration()
  await expect(horizontal).toHaveValue('150')
  await expect(vertical).toHaveValue('75')
  await expect(invert).toBeChecked()
  await expect(calibration.getByRole('switch', {name: '상하 반전'})).not.toBeChecked()
})

test('shows cloud voice settings for a saved legacy device profile', async ({page}) => {
  await page.addInitScript(
    (voice) => {
      localStorage.setItem(
        'poffo-companion:widget:ash',
        JSON.stringify({mode: 'local', speech: {enabled: true, voice, x: 0.9, y: 0.05}}),
      )
      Object.assign(globalThis, {
        __TAURI_INTERNALS__: {
          invoke: async (command: string) => {
            if (command === 'companion_cloud_voice') {
              document.documentElement.dataset.testCloudPreview = 'requested'
              return new Int16Array(240).buffer
            }
            return null
          },
          transformCallback: () => 1,
        },
        isTauri: true,
      })
    },
    {...DEFAULT_POFFO_VOICE, gpu: false, provider: 'chatgpt'},
  )

  await page.goto('/')
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByText('음성', {exact: true}).click()
  const fishAudio = page.getByText('Fish Audio S3 Pro · 클라우드', {exact: true})
  await expect(fishAudio).toBeVisible()
  await expect(page.getByRole('switch', {name: 'GPU 가속'})).toHaveCount(0)
  await expect(page.getByRole('combobox', {name: '음성 모델'})).toHaveCount(0)
  await expect(page.getByText('기기에서 실행하는 대화는 글로 표시돼요.')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveAttribute('data-test-cloud-preview', 'requested')
})

test('remembers a different catalog voice and previews its bundled audio without synthesis', async ({
  page,
}) => {
  const hayoon = 'd13700d4-2a68-4549-8e16-5f2c9c1f6676'
  await page.addInitScript((id) => {
    const yuna = 'dec28eb3-950d-4b10-bb76-906a2f2c5d4a'
    Object.assign(globalThis, {
      __TAURI_INTERNALS__: {
        async invoke(command: string) {
          switch (command) {
            case 'companion_voice_catalog':
              if (sessionStorage.getItem('voice-catalog-ready') === null) {
                await new Promise<void>((resolve) => {
                  globalThis.addEventListener('fixture-voice-catalog-ready', () => resolve(), {
                    once: true,
                  })
                })
              }
              return {
                defaultVoiceProfileId: yuna,
                voices: [
                  {id: yuna, name: '유나'},
                  {id, name: '하윤'},
                ],
              }
            case 'companion_cloud_voice':
              document.documentElement.dataset.testVoice = 'requested'
              throw new Error('Built-in samples must play without synthesis')
            default:
              return null
          }
        },
        transformCallback: () => 1,
      },
      isTauri: true,
    })
  }, hayoon)
  const openVoice = async () => {
    await page.getByRole('button', {exact: true, name: '설정'}).click()
    await page.getByText('음성', {exact: true}).click()
  }

  await page.goto('/')
  await openVoice()
  const picker = page.getByRole('combobox', {name: '목소리'})
  await expect(picker).toBeVisible()
  await expect(picker).toBeDisabled()
  await expect(picker).toHaveText('불러오는 중…')
  const loadingBounds = await picker.boundingBox()
  await page.evaluate(() => {
    sessionStorage.setItem('voice-catalog-ready', 'yes')
    globalThis.dispatchEvent(new Event('fixture-voice-catalog-ready'))
  })
  await expect(picker).toHaveText('기본 · 유나')
  await expect(picker).toBeEnabled()
  expect(await picker.boundingBox()).toEqual(loadingBounds)
  await expect(page.getByRole('button', {name: '미리듣기'})).toHaveCount(0)
  await picker.click()
  await page.getByRole('option', {name: '하윤'}).click()
  await expect(picker).toHaveText('하윤')
  await page.reload()
  await openVoice()
  await expect(picker).toHaveText('하윤')
  await page.getByRole('button', {name: '미리듣기'}).click()
  const audio = page.locator('audio')
  await expect(audio).toHaveAttribute('src', /\/assets\/hayoon-.+\.flac$/u)
  await expect
    .poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime))
    .toBeGreaterThan(0)
  await expect(page.locator('html')).not.toHaveAttribute('data-test-voice', 'requested')
  await page.getByRole('button', {name: '중지'}).click()
  await expect(audio).toHaveJSProperty('paused', true)
})
