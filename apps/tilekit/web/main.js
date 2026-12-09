import {render} from '@solidjs/web'
import {createComponent, createSignal} from 'solid-js'
import {GameHud} from './GameHud'
import {GameScreen} from './GameScreen'
import {bindTownGraphics} from './graphics'
import {Minimap} from './Minimap'
import {PreviewTools} from './PreviewTools'
import {ScriptDialog} from './ScriptDialog'
import {readProject} from './script-project'
import {DEFAULT_SUN_TIME, SunTime} from './SunTime'
import {TownTitle} from './TownTitle'
import init, {
  Action,
  clear_game_input,
  has_project_save,
  preview_has_unsaved_changes as hasUnsavedChanges,
  reload_game_audio_asset as reloadGameAudioAsset,
  reload_preview_asset as reloadPreviewAsset,
  replace_preview_project as replacePreviewProject,
  request_game_action,
  request_preview_click,
  request_preview_click_pair,
  request_screen_choice,
  set_game_audio_enabled,
  set_input_key,
  set_preview_overlays,
  set_preview_sun_time,
  start_preview_project as startPreviewProject,
  stop,
  suspend_gamepad_input as suspendGamepadInput,
} from '/engine/tilekit.js'
import {connectMemory} from '/wasi.js'

const townSettings = document.getElementById('town-settings')
const playView = document.getElementById('play-view')

function showView(view) {
  document.body.dataset.view = view
  playView.hidden = view === 'title'
}

async function chooseTownLaunch(preparing, start) {
  const [project, setProject] = createSignal(null)
  const [hasSave, setHasSave] = createSignal(false)
  const [message, setMessage] = createSignal(null)
  let unmount
  const launch = await new Promise((resolve) => {
    unmount = render(
      () =>
        createComponent(TownTitle, {
          get hasSave() {
            return hasSave()
          },
          get message() {
            return message()
          },
          onStart: (choice) => {
            const current = project()
            if (current === null) {
              return
            }
            setProject(null)
            setMessage(null)
            showView('game')
            try {
              start(current, choice)
            } catch (error) {
              showView('title')
              setProject(current)
              setMessage(String(error))
              return
            }
            resolve(choice)
          },
          get ready() {
            return project() !== null
          },
        }),
      document.getElementById('town-title-root'),
    )
    preparing
      .then((current) => {
        try {
          setHasSave(has_project_save(current.entry))
        } catch (error) {
          setMessage(String(error))
        }
        setProject(current)
      })
      .catch((error) => setMessage(String(error)))
  })
  unmount()
  return launch
}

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
  return !event.defaultPrevented && !event.isComposing && !isEditing(event.target)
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
  const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'])
  const screenDialog = document.getElementById('game-screen')
  const returnDialog = document.getElementById('return-title-dialog')
  const hostDialogsOpen = () => scriptDialog.open || returnDialog?.open === true
  const hostInputBlocked = () => hostDialogsOpen() || townSettings.matches(':popover-open')
  let gamepadPaused = false
  const setGamepadPaused = (paused) => {
    if (gamepadPaused !== paused) {
      suspendGamepadInput(paused)
      gamepadPaused = paused
    }
  }
  const dialogObserver = new MutationObserver(() => setGamepadPaused(hostInputBlocked()))
  const dialogOptions = {attributeFilter: ['open']}
  dialogObserver.observe(scriptDialog, dialogOptions)
  if (returnDialog !== null) {
    dialogObserver.observe(returnDialog, dialogOptions)
  }
  const send = (action) => {
    try {
      request_game_action(action)
    } catch (error) {
      showError(error)
    }
  }
  const setKey = (code, pressed) => {
    try {
      set_input_key(code, pressed)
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
      if (event.code === '' || hostInputBlocked() || !acceptsGameKey(event)) {
        return
      }
      if (handleFocusedActivation(event, controls, screenDialog)) {
        return
      }
      const capturesScroll = !controls.hidden || screenDialog.open
      if (
        (capturesScroll && scrollKeys.has(event.code)) ||
        (screenDialog.open && event.code === 'Escape')
      ) {
        event.preventDefault()
      }
      if (!event.repeat) {
        setKey(event.code, true)
      }
    },
    keyOptions,
  )
  globalThis.addEventListener(
    'keyup',
    (event) => {
      if (event.code !== '') {
        setKey(event.code, false)
      }
    },
    keyOptions,
  )
  globalThis.addEventListener('blur', clear_game_input, options)
  townSettings.addEventListener(
    'beforetoggle',
    (event) => setGamepadPaused(event.newState === 'open' || hostDialogsOpen()),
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
  setGamepadPaused(hostInputBlocked())
  return () => {
    controls.disabled = true
    listeners.abort()
    dialogObserver.disconnect()
    suspendGamepadInput(true)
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
    save: {
      help: '블록을 옮겨 저장한 뒤, 한 칸 더 이동하고 새로고침해 보세요.',
      path: 'assets/save.luau',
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
  const explores = ['explore', 'maps', 'save', 'town', 'vending'].includes(example)
  const gameControls = document.getElementById('game-controls')
  showView(town ? 'title' : 'examples')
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
  if (example === 'save') {
    gameControls.querySelector('[data-action="Interact"]').textContent = '저장'
    gameControls.querySelector('[data-action="Cancel"]').textContent = '불러오기'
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
  const stopGame = async (afterStop) => {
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
    } finally {
      afterStop?.()
    }
  }
  const restartGame = () => stopGame(() => globalThis.location.reload())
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
        hasUnsavedChanges,
        onAudio: toggleAudio,
        onOverlays: () => reportFailure(applyOverlays),
        onPair: () => requestPreview('pair', request_preview_click_pair),
        onProps: () => requestPreview('props', request_preview_click),
        onReturnToTitle: restartGame,
        onShowScript: () => scriptDialog.showModal(),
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
  const unbindScreen = render(
    () =>
      createComponent(GameScreen, {
        onCancel: () => reportFailure(() => request_game_action(Action.Cancel)),
        onChoose: (revision, index) => reportFailure(() => request_screen_choice(revision, index)),
        scriptDialog,
      }),
    document.getElementById('game-screen-root'),
  )
  const unbindMinimap = town ? render(Minimap, document.getElementById('minimap-root')) : undefined
  const unbindHud = render(GameHud, document.getElementById('hud-root'))
  const preparing = readProject(scriptPath).then(async (project) => {
    setSource(project.displayedSource)
    const engine = await init({
      // oxlint-disable-next-line eslint-js/camelcase -- wasm-bindgen이 생성한 옵션 이름을 따른다.
      module_or_path: fetch('./engine/tilekit_bg.wasm', {
        cache: 'no-store',
      }),
    })
    connectMemory(engine.memory)
    return project
  })
  const begin = ({source, entry, paths, modules}, launch) =>
    startPreviewProject(source, entry, paths, modules, showGeometry, launch)
  const launch = town ? await chooseTownLaunch(preparing, begin) : undefined
  if (town) {
    reportFailure(() => set_preview_sun_time(DEFAULT_SUN_TIME))
  } else {
    begin(await preparing)
  }
  const unbindControls = bindGameControls(gameControls, scriptDialog)
  const frameState = document.getElementById('frame-state')
  const unbindGraphics = town ? bindTownGraphics(frameState, reportFailure) : undefined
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
    unbindGraphics?.()
    unbindScreen()
    unbindMinimap?.()
    unbindHud()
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
          replaceScript: async ({displayedSource, entry, modules, paths, source}) => {
            await replacePreviewProject(source, entry, paths, modules, launch)
            if (disconnect !== undefined) {
              setSource(displayedSource)
            }
          },
          restart: restartGame,
          scriptPath,
        })
      })
      .catch(showHotError)
  }
} catch (error) {
  console.error(error)
  if (document.body.dataset.view === 'title') {
    showView('game')
  }
  showError(error)
}
