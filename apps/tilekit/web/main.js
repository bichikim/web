import init, {
  Action,
  clear_game_input,
  reload_game_audio_asset as reloadGameAudioAsset,
  reload_preview_asset as reloadPreviewAsset,
  replace_preview_script as replacePreviewScript,
  request_game_action,
  request_preview_click,
  request_preview_click_pair,
  request_screen_choice,
  set_game_audio_enabled,
  set_game_movement_key,
  set_preview_overlays,
  set_preview_sun_time,
  start_preview,
  stop,
} from './engine/tilekit.js'
import {bindGameScreen} from './screen.js'
import {connectMemory} from './wasi.js'

function requestPreview(button, request) {
  button.disabled = true
  try {
    request()
  } catch (error) {
    button.disabled = false
    showError(error)
  }
}

const scriptDialog = document.getElementById('script-dialog')
const scriptButton = document.getElementById('view-script')
const townSettings = document.getElementById('town-settings')
scriptButton.addEventListener('click', () => scriptDialog.showModal())

function showError(error) {
  const notice = document.getElementById('error')
  notice.textContent = error instanceof Error ? error.message : String(error)
  notice.hidden = false
}

function bindSunTime() {
  const minutesPerHour = 60
  const controls = document.getElementById('sun-time-controls')
  const input = document.getElementById('sun-time')
  const output = document.getElementById('sun-time-label')
  const update = () => {
    const minutes = input.valueAsNumber
    const hour = String(Math.floor(minutes / minutesPerHour)).padStart(2, '0')
    const minute = String(minutes % minutesPerHour).padStart(2, '0')
    const label = `${hour}:${minute}`
    try {
      set_preview_sun_time(minutes / minutesPerHour)
      output.value = label
      input.setAttribute('aria-valuetext', label)
    } catch (error) {
      showError(error)
    }
  }
  controls.hidden = false
  controls.disabled = false
  input.addEventListener('input', update)
  update()
  return () => {
    input.removeEventListener('input', update)
    controls.disabled = true
  }
}

function applyOverlays() {
  set_preview_overlays(
    document.getElementById('show-grid').checked,
    document.getElementById('show-occupancy').checked,
    document.getElementById('show-guides').checked,
    document.getElementById('show-models').checked,
  )
}

function isEditing(target) {
  return target instanceof Element && target.closest('input, textarea, select, [contenteditable]')
}

function acceptsGameKey(event) {
  return (
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !isEditing(event.target)
  )
}

function handleFocusedActivation(event, controls, screenDialog) {
  const {target} = event
  if (!(target instanceof Element)) {
    return false
  }
  if (event.code === 'Enter' && target.closest('button, a')) {
    if (event.repeat && (controls.contains(target) || screenDialog.contains(target))) {
      event.preventDefault()
    }
    return true
  }
  if (event.code !== 'Space') {
    return false
  }
  const focusedControl = target.closest('button, summary')
  if (!focusedControl || controls.contains(focusedControl)) {
    return false
  }
  if (screenDialog.contains(focusedControl)) {
    event.preventDefault()
    if (!event.repeat) {
      focusedControl.click()
    }
  }
  return true
}

function bindGameControls(controls) {
  const listeners = new AbortController()
  const options = {signal: listeners.signal}
  const keyOptions = {...options, capture: true}
  const movementKeys = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
  ])
  const keyActions = new Map([
    ['Enter', Action.Interact],
    ['KeyE', Action.Interact],
    ['Space', Action.Interact],
    ['Escape', Action.Cancel],
  ])
  const screenDialog = document.getElementById('game-screen')
  const send = (action) => {
    try {
      request_game_action(action)
    } catch (error) {
      showError(error)
    }
  }
  const setMovement = (code, pressed) => {
    try {
      set_game_movement_key(code, pressed)
    } catch (error) {
      showError(error)
    }
  }
  for (const button of controls.querySelectorAll('button[data-action]')) {
    button.addEventListener('click', () => send(Action[button.dataset.action]), options)
  }
  globalThis.addEventListener(
    'keydown',
    (event) => {
      const action = keyActions.get(event.code)
      const isMovement = movementKeys.has(event.code)
      if (
        (action === undefined && !isMovement) ||
        (controls.hidden && !screenDialog.open) ||
        townSettings.matches(':popover-open') ||
        scriptDialog.open ||
        !acceptsGameKey(event)
      ) {
        return
      }
      if (handleFocusedActivation(event, controls, screenDialog)) {
        return
      }
      event.preventDefault()
      if (!event.repeat && isMovement) {
        setMovement(event.code, true)
      } else if (!event.repeat) {
        send(action)
      }
    },
    keyOptions,
  )
  globalThis.addEventListener(
    'keyup',
    (event) => {
      if (movementKeys.has(event.code)) {
        setMovement(event.code, false)
      }
    },
    keyOptions,
  )
  globalThis.addEventListener('blur', clear_game_input, options)
  scriptButton.addEventListener('click', clear_game_input, options)
  townSettings.addEventListener(
    'beforetoggle',
    (event) => {
      if (event.newState === 'open') {
        clear_game_input()
      }
    },
    options,
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        clear_game_input()
      }
    },
    options,
  )
  document.addEventListener(
    'focusin',
    (event) => {
      if (isEditing(event.target)) {
        clear_game_input()
      }
    },
    options,
  )
  controls.disabled = false
  return () => {
    controls.disabled = true
    listeners.abort()
    clear_game_input()
  }
}

globalThis.addEventListener('tilekit-audio-error', (event) => showError(event.message))

try {
  const examples = {
    boulder: {
      help: '파란 바위는 벽 앞에서, 주황 바위는 마찰로 칸 사이에서 멈춥니다.',
      path: 'assets/boulder.luau',
    },
    collision: {
      help: '주황 블록을 눌러 색을 바꾼 뒤 한 칸 이동을 두 번 눌러보세요. 첫 충돌에 옆 블록이 교체됩니다.',
      path: 'assets/collision.luau',
    },
    explore: {
      help: '방향키로 움직이고 안내인 가까이에서 스페이스바로 말을 걸어보세요.',
      path: 'assets/explore.luau',
    },
    frames: {
      help: '버튼으로 클릭 1 → 2를 같은 프레임에 전달합니다. memo·effect 증가량을 비교하세요.',
      path: 'assets/frames.luau',
    },
    group: {
      help: 'props 변경을 누르면 그룹이 이동하고 파란 블록의 모델이 회전합니다.',
      path: 'assets/group.luau',
    },
    lifecycle: {
      help: '뒤 낮은 블록: when · 앞 낮은 블록: placed · 높은 블록: 색상 변경',
      path: 'assets/lifecycle.luau',
    },
    list: {
      help: '낮은 블록: 키 순서 변경 · 왼쪽 뒤: 항목 추가·제거 · 오른쪽: 같은 키로 이동 · 높은 블록 색상·effect: 2회마다',
      path: 'assets/block.luau',
    },
    maps: {
      help: '오른쪽으로 한 칸 걸어 풀밭에 들어가세요. 조우가 시작되면 방향키로 고르고 스페이스바로 확인하세요.',
      path: 'assets/maps.luau',
    },
    mesh: {
      help: '메시를 누르면 블록 하나의 팔이 이동·회전·변형되고, 표시등이 상자와 구 사이에서 바뀝니다.',
      path: 'assets/mesh.luau',
    },
    mover: {
      help: 'mover를 교체하면 같은 블록과 카메라가 새 대상을 따라갑니다.',
      path: 'assets/mover.luau',
    },
    properties: {
      help: '버튼이나 블록을 눌러 모델·조명·카메라 props를 변경합니다.',
      path: 'assets/properties.luau',
    },
    sound: {
      help: '주황 블록을 누르면 효과음이 납니다. 상태 전환으로 반복음 이동·배치 해제·재생 중지를 들어보세요.',
      path: 'assets/sound.luau',
    },
    terrain: {
      help: '두 청크가 같은 지형 데이터를 읽어 해안선과 언덕을 이어 그립니다.',
      path: 'assets/terrain.luau',
    },
    town: {
      path: 'assets/town.luau',
    },
    vending: {
      help: '자판기를 클릭하거나 정면에서 스페이스바를 눌러 이용해 보세요.',
      path: 'assets/vending.luau',
    },
    voxel: {
      help: '왼쪽부터 32 · 64 · 96 복셀/칸입니다.',
      path: 'assets/voxel.luau',
    },
  }
  const requested = new URLSearchParams(globalThis.location.search).get('example') ?? 'town'
  const example = Object.hasOwn(examples, requested) ? requested : 'town'
  const town = example === 'town'
  const {path: scriptPath, help} = examples[example]
  const explores = ['explore', 'maps', 'town', 'vending'].includes(example)
  const gameControls = document.getElementById('game-controls')
  document.body.dataset.view = town ? 'game' : 'examples'
  if (town) {
    document.getElementById('overlay-menu').open = false
    gameControls.querySelector('[data-action="Cancel"]').textContent = '수첩'
  } else {
    document.title = 'Tilekit 예제'
    document.getElementById('example-header').after(document.getElementById('preview-tools'))
    document.getElementById('game').setAttribute('aria-label', '3D 블록 미리보기')
    document.getElementById('example-state').textContent = ''
    document.getElementById('example-help').textContent = help
    document.getElementById(`${example}-example`).setAttribute('aria-current', 'page')
  }
  gameControls.hidden = !explores
  document.getElementById('debug-status').hidden = explores
  document.getElementById('script-path').textContent = scriptPath
  const showsProps = ['properties', 'group', 'mesh', 'collision', 'mover'].includes(example)
  const showsBoulder = example === 'boulder'
  const showsMover = example === 'mover'
  const showsSound = example === 'sound'
  const showsVoxel = example === 'voxel'
  document.getElementById('change-props').hidden =
    !showsProps && !showsSound && !showsBoulder && !showsVoxel
  document.getElementById('props-status').hidden = !showsProps
  document.getElementById('click-pair').hidden = example !== 'frames'
  const showsFrames = example === 'frames' || example === 'collision'
  document.getElementById('frame-break').hidden = !showsFrames
  document.getElementById('frame-state').hidden = !showsFrames
  document.getElementById('spawn-break').hidden = example !== 'lifecycle'
  document.getElementById('spawn-state').hidden = example !== 'lifecycle'
  const showsList = example === 'list' || example === 'collision'
  document.getElementById('list-break').hidden = !showsList
  document.getElementById('list-state').hidden = !showsList
  document.getElementById('example-status').hidden =
    example !== 'collision' && !explores && !showsBoulder && !showsMover && !showsVoxel
  const response = await fetch(`./${scriptPath}`, {cache: 'no-store'})
  if (!response.ok) {
    throw new Error(`스크립트를 읽지 못했습니다: HTTP ${response.status}`)
  }
  const source = await response.text()
  document.getElementById('script-source').textContent = source
  scriptButton.disabled = false
  const engine = await init({
    // oxlint-disable-next-line eslint-js/camelcase -- wasm-bindgen이 생성한 옵션 이름을 따른다.
    module_or_path: fetch(new URL('./engine/tilekit_bg.wasm', import.meta.url), {
      cache: 'no-store',
    }),
  })
  connectMemory(engine.memory)
  const unbindScreen = bindGameScreen({
    cancel: () => {
      try {
        request_game_action(Action.Cancel)
      } catch (error) {
        showError(error)
      }
    },
    choose: (revision, index) => {
      try {
        request_screen_choice(revision, index)
      } catch (error) {
        showError(error)
      }
    },
    scriptDialog,
  })
  const showGeometry = !explores && !showsVoxel && example !== 'terrain'
  start_preview(source, showGeometry)
  const unbindSunTime = town ? bindSunTime() : undefined
  const unbindControls = bindGameControls(gameControls)
  const previewControls = document.getElementById('preview-controls')
  previewControls.disabled = false
  if (!showGeometry) {
    for (const option of ['show-grid', 'show-occupancy', 'show-guides']) {
      document.getElementById(option).checked = false
    }
  }
  previewControls.addEventListener('change', applyOverlays)
  const stopButton = document.getElementById('stop')
  const pairButton = document.getElementById('click-pair')
  const propsButton = document.getElementById('change-props')
  if (example === 'mesh') {
    propsButton.textContent = '애니메이션 전환'
  }
  if (example === 'collision') {
    propsButton.textContent = '한 칸 이동'
  }
  if (showsBoulder) {
    propsButton.textContent = '바위 놓기 / 초기화'
  }
  if (showsMover) {
    propsButton.textContent = 'mover 교체'
  }
  if (showsVoxel) {
    propsButton.textContent = '낮 / 밤 전환'
  }
  const audioButton = document.getElementById('enable-audio')
  if (showsSound) {
    propsButton.textContent = '사운드 상태 전환'
  }
  if (showsSound || town) {
    let audioEnabled = false
    audioButton.hidden = false
    audioButton.disabled = false
    audioButton.addEventListener('click', async () => {
      const enabled = !audioEnabled
      audioButton.disabled = true
      try {
        await set_game_audio_enabled(enabled)
        if (stopButton.disabled) {
          return
        }
        audioEnabled = enabled
        audioButton.textContent = enabled ? '소리 끄기' : '소리 켜기'
      } catch (error) {
        if (!stopButton.disabled) {
          showError(error)
        }
      } finally {
        audioButton.disabled = stopButton.disabled
      }
    })
  }
  stopButton.disabled = false
  const frameObserver = new MutationObserver(() => {
    pairButton.disabled = stopButton.disabled
    propsButton.disabled = stopButton.disabled
  })
  const frameState = document.getElementById('frame-state')
  frameObserver.observe(frameState, {childList: true})
  pairButton.disabled = frameState.textContent === ''
  propsButton.disabled = frameState.textContent === ''
  propsButton.addEventListener('click', () => requestPreview(propsButton, request_preview_click))
  pairButton.addEventListener('click', () => requestPreview(pairButton, request_preview_click_pair))
  let closeDevUpdates
  if (document.querySelector('meta[name="tilekit-dev"]')) {
    const {bindDevUpdates} = await import('./dev.js')
    const hotError = '[dev]'
    const notice = document.getElementById('error')
    closeDevUpdates = bindDevUpdates({
      onError: (error) =>
        showError(`${hotError} ${error instanceof Error ? error.message : error}`),
      onSuccess: () => {
        if (notice.textContent.startsWith(hotError)) {
          notice.hidden = true
        }
      },
      reloadAsset: reloadPreviewAsset,
      reloadAudio: reloadGameAudioAsset,
      replaceScript: async (newSource) => {
        await replacePreviewScript(newSource, scriptPath)
        document.getElementById('script-source').textContent = newSource
      },
      restart: async () => {
        try {
          await stop()
        } finally {
          globalThis.location.reload()
        }
      },
      scriptPath,
    })
  }
  stopButton.addEventListener('click', async () => {
    closeDevUpdates?.()
    unbindControls()
    unbindSunTime?.()
    unbindScreen()
    previewControls.disabled = true
    propsButton.disabled = true
    pairButton.disabled = true
    audioButton.disabled = true
    frameObserver.disconnect()
    stopButton.disabled = true
    stopButton.textContent = '종료 중…'
    stopButton.setAttribute('aria-busy', 'true')
    try {
      await stop()
      stopButton.textContent = '종료됨'
    } catch (error) {
      console.error(error)
      stopButton.textContent = '종료 오류'
      showError(error)
    } finally {
      stopButton.removeAttribute('aria-busy')
    }
  })
  globalThis.addEventListener(
    'pagehide',
    () => {
      closeDevUpdates?.()
      unbindControls()
      unbindSunTime?.()
      unbindScreen()
      frameObserver.disconnect()
      stop().catch(console.error)
    },
    {once: true},
  )
  globalThis.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      globalThis.location.reload()
    }
  })
} catch (error) {
  console.error(error)
  showError(error)
}
