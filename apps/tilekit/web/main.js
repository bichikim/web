import {render} from '@solidjs/web'
import {createComponent, createSignal} from 'solid-js'
import {GameScreen} from './GameScreen'
import {PreviewTools} from './PreviewTools'
import {ScriptDialog} from './ScriptDialog'
import {DEFAULT_SUN_TIME, SunTime} from './SunTime'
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
} from '/engine/tilekit.js'
import {connectMemory} from '/wasi.js'

const townSettings = document.getElementById('town-settings')

function reportFailure(request) {
  try {
    request()
  } catch (error) {
    showError(error)
  }
}

function showError(error) {
  const notice = document.getElementById('error')
  notice.textContent = error instanceof Error ? error.message : String(error)
  notice.hidden = false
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

function bindGameControls(controls, scriptDialog) {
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
    gameControls.querySelector('[data-action="Cancel"]').textContent = '수첩'
  } else {
    document.title = 'Tilekit 예제'
    document.getElementById('example-header').after(document.getElementById('preview-tools-root'))
    document.getElementById('game').setAttribute('aria-label', '3D 블록 미리보기')
    document.getElementById('example-state').textContent = ''
    document.getElementById('example-help').textContent = help
    document.getElementById(`${example}-example`).setAttribute('aria-current', 'page')
  }
  gameControls.hidden = !explores
  document.getElementById('debug-status').hidden = explores
  const showsProps = ['properties', 'group', 'mesh', 'collision', 'mover'].includes(example)
  const showsBoulder = example === 'boulder'
  const showsMover = example === 'mover'
  const showsSound = example === 'sound'
  const showsVoxel = example === 'voxel'
  document.getElementById('props-status').hidden = !showsProps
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
  const showGeometry = !explores && !showsVoxel && example !== 'terrain'
  const [source, setSource] = createSignal(null)
  const [phase, setPhase] = createSignal(
    /** @type {import('./PreviewTools').PreviewPhase} */ ('idle'),
  )
  const running = () => phase() === 'running'
  const [previewReady, setPreviewReady] = createSignal(false)
  const [pending, setPending] = createSignal(null)
  const [audioEnabled, setAudioEnabled] = createSignal(false)
  const [audioBusy, setAudioBusy] = createSignal(false)

  const propsLabels = {
    boulder: '바위 놓기 / 초기화',
    collision: '한 칸 이동',
    mesh: '애니메이션 전환',
    mover: 'mover 교체',
    sound: '사운드 상태 전환',
    voxel: '낮 / 밤 전환',
  }
  const propsLabel = propsLabels[example] ?? (showsProps ? 'props 변경' : null)
  const requestPreview = (button, request) => {
    setPending(button)
    try {
      request()
    } catch (error) {
      setPending(null)
      showError(error)
    }
  }
  const toggleAudio = async () => {
    const enabled = !audioEnabled()
    setAudioBusy(true)
    try {
      await set_game_audio_enabled(enabled)
      if (running()) {
        setAudioEnabled(enabled)
      }
    } catch (error) {
      if (running()) {
        showError(error)
      }
    } finally {
      setAudioBusy(false)
    }
  }
  let disconnect
  const stopGame = async () => {
    if (disconnect === undefined) {
      return
    }
    disconnect()
    setPhase('stopping')
    try {
      await stop()
      setPhase('stopped')
    } catch (error) {
      console.error(error)
      setPhase('stopFailed')
      showError(error)
    }
  }
  render(
    () =>
      createComponent(ScriptDialog, {
        path: scriptPath,
        get source() {
          return source()
        },
      }),
    document.getElementById('script-root'),
  )
  const scriptDialog = document.getElementById('script-dialog')
  render(
    () =>
      createComponent(PreviewTools, {
        get audioBusy() {
          return audioBusy()
        },
        get audioEnabled() {
          return audioEnabled()
        },
        onAudio: toggleAudio,
        onOverlays: () => reportFailure(applyOverlays),
        onPair: () => requestPreview('pair', request_preview_click_pair),
        onProps: () => requestPreview('props', request_preview_click),
        onShowScript: () => {
          if (running()) {
            clear_game_input()
          }
          scriptDialog.showModal()
        },
        onStop: stopGame,
        get pending() {
          return pending()
        },
        get phase() {
          return phase()
        },
        get previewReady() {
          return previewReady()
        },
        propsLabel,
        showAudio: showsSound || town,
        showGeometry,
        showPair: example === 'frames',
        get source() {
          return source()
        },
        town,
      }),
    document.getElementById('preview-tools-root'),
  )
  if (town) {
    render(
      () =>
        createComponent(SunTime, {
          onChange: (hours) => reportFailure(() => set_preview_sun_time(hours)),
          get running() {
            return running()
          },
        }),
      document.getElementById('sun-time-root'),
    )
  }
  const response = await fetch(`./${scriptPath}`, {cache: 'no-store'})
  if (!response.ok) {
    throw new Error(`스크립트를 읽지 못했습니다: HTTP ${response.status}`)
  }
  const script = await response.text()
  setSource(script)
  const engine = await init({
    // oxlint-disable-next-line eslint-js/camelcase -- wasm-bindgen이 생성한 옵션 이름을 따른다.
    module_or_path: fetch('./engine/tilekit_bg.wasm', {
      cache: 'no-store',
    }),
  })
  connectMemory(engine.memory)
  const unbindScreen = render(
    () =>
      createComponent(GameScreen, {
        onCancel: () => reportFailure(() => request_game_action(Action.Cancel)),
        onChoose: (revision, index) => reportFailure(() => request_screen_choice(revision, index)),
        scriptDialog,
      }),
    document.getElementById('game-screen-root'),
  )
  start_preview(script, showGeometry)
  if (town) {
    reportFailure(() => set_preview_sun_time(DEFAULT_SUN_TIME))
  }
  const unbindControls = bindGameControls(gameControls, scriptDialog)
  const frameState = document.getElementById('frame-state')
  const frameObserver = new MutationObserver(() => {
    setPreviewReady(frameState.textContent !== '')
    setPending(null)
  })
  frameObserver.observe(frameState, {childList: true})
  setPreviewReady(frameState.textContent !== '')
  let closeDevUpdates
  disconnect = () => {
    disconnect = undefined
    closeDevUpdates?.()
    unbindControls()
    unbindScreen()
    frameObserver.disconnect()
  }
  globalThis.addEventListener(
    'pagehide',
    () => {
      if (disconnect !== undefined) {
        disconnect()
        stop().catch(console.error)
      }
    },
    {once: true},
  )
  globalThis.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      globalThis.location.reload()
    }
  })
  setPhase('running')
  if (document.querySelector('meta[name="tilekit-dev"]')) {
    const hotError = '[dev]'
    const notice = document.getElementById('error')
    const showHotError = (error) => {
      if (disconnect !== undefined) {
        showError(`${hotError} ${error instanceof Error ? error.message : error}`)
      }
    }
    import('./dev.js')
      .then(({bindDevUpdates}) => {
        if (disconnect === undefined) {
          return
        }
        closeDevUpdates = bindDevUpdates({
          onError: showHotError,
          onSuccess: () => {
            if (notice.textContent.startsWith(hotError)) {
              notice.hidden = true
            }
          },
          reloadAsset: reloadPreviewAsset,
          reloadAudio: reloadGameAudioAsset,
          replaceScript: async (newSource) => {
            await replacePreviewScript(newSource, scriptPath)
            if (disconnect !== undefined) {
              setSource(newSource)
            }
          },
          restart: async () => {
            disconnect?.()
            try {
              await stop()
            } finally {
              globalThis.location.reload()
            }
          },
          scriptPath,
        })
      })
      .catch(showHotError)
  }
} catch (error) {
  console.error(error)
  showError(error)
}
