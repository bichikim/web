import {
  type Accessor,
  batch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  Show,
} from 'solid-js'
import {SPoffoCamera} from './camera/SPoffoCamera'
import {useCompanionTracking} from './camera/use-companion-tracking'
import {findBackground, useCompanionBackground, useCompanionTheme} from '../features/appearance'
import {SCharacterSpeech} from './conversation/SCharacterSpeech'
import {usePoffoPlayer} from '@winter-love/poffo-player'
import type {Player, PlayerViewCamera} from '@winter-love/puppet/player'
import type {ContextAction} from '../../../wallpaper/src/features/semantics/types'
import {useCharacterConversation} from '@winter-love/character-conversation'
import {isTauri} from '@tauri-apps/api/core'
import {useCompanionVoice} from '../features/voice/use-voice'
import {useCharacterActions} from '../features/character-view/use-character-actions'
import {useLibrary, useWidget} from '../features/library'
import {ashGestureIds} from '../features/library/ash-gestures'
import {companionLipSync} from '../features/library/lipsync'
import {
  createCloudProvider,
  removeResetCommand,
  useCloudAccount,
  useTranscription,
} from '../features/conversation'
import {SCompanionControls} from './SCompanionControls'
import {createCloudArchive} from '../features/conversation/cloud-archive'
import {useConversationRooms} from '../features/conversation/use-conversation-rooms'
import {COMPANION_DOCUMENT_LIMITS} from '../features/library/document-limits'
import {SCharacterStage} from './SCharacterStage'
import {DEFAULT_CHARACTER_SCALE} from '../features/character-view'
import {useFrameRateSetting} from '../features/character-view/use-frame-rate-setting'
import {openAndroidPlayer} from '../features/character-view/open-android-player'
import {usesCamera} from '../features/character-view/camera-tracking'
import type {EmotionOption} from '../../../poffo/src/companion/narrated-reply'

const companionPresentation = {
  antialiasing: globalThis.devicePixelRatio >= 2 ? 'ssaa' : 'auto',
  binaryTextures: true,
  browserRenderer: 'pixi-webgl',
  documentLimits: COMPANION_DOCUMENT_LIMITS,
} as const
const CALIBRATION_VIEW: PlayerViewCamera = {relativeTo: 'fit', x: 0, y: 0, zoom: 1.2}

const useConversationSession = (
  characterId: () => string,
  chat: Pick<
    ReturnType<typeof useCharacterConversation>,
    'archiveBusy' | 'busy' | 'deleteHistory' | 'draft' | 'edit' | 'reset' | 'send'
  >,
  clearVoice: () => void,
  canSend: () => boolean,
) => {
  const [key, setKey] = createSignal(1)
  const [resetting, setResetting] = createSignal(false)
  const reset = (keepDraft: boolean) => {
    const draft = keepDraft ? chat.draft() : ''
    setKey((value) => value + 1)
    chat.reset()
    chat.edit(draft)
    clearVoice()
  }
  const deleteHistory = async () => {
    if (resetting() || chat.busy()) {
      return false
    }
    setResetting(true)
    try {
      if (!(await chat.deleteHistory({keepDraft: true}))) {
        return false
      }
      clearVoice()
      return true
    } finally {
      setResetting(false)
    }
  }
  const send = async () => {
    if (resetting() || chat.busy()) {
      return
    }
    const draft = chat.draft()
    const message = removeResetCommand(draft)
    if (message === draft) {
      return !chat.archiveBusy() && canSend() ? chat.send() : undefined
    }
    if (!(await deleteHistory())) {
      return
    }
    setKey((value) => value + 1)
    const currentDraft = chat.draft()
    const unchanged = currentDraft === draft
    chat.edit(unchanged ? message : removeResetCommand(currentDraft))
    if (unchanged && message.trim() !== '' && canSend()) {
      await chat.send()
    }
  }
  const resetHistory = async () => {
    await deleteHistory()
  }
  return {key: () => `${key()}:${characterId()}`, reset, resetHistory, resetting, send}
}

const applyCamera = (player: Player, camera: PlayerViewCamera) => {
  if (player.getRenderingInfo().nativeSurface === 'android') {
    player.setViewCamera(camera)
    return undefined
  }
  const frame = requestAnimationFrame(() => player.setViewCamera(camera))
  return () => cancelAnimationFrame(frame)
}

const useStageCamera = (
  player: Accessor<Player | null>,
  camera: Accessor<PlayerViewCamera | undefined>,
) => {
  createEffect(() => {
    const active = player()
    const current = camera()
    if (active !== null && current !== undefined) {
      const cancel = applyCamera(active, current)
      if (cancel !== undefined) {
        onCleanup(cancel)
      }
    }
  })
}

const useStageResolution = (
  positioning: Accessor<boolean>,
  viewCamera: Accessor<PlayerViewCamera | undefined>,
) =>
  createMemo<number>(
    (previous) => {
      if (positioning()) {
        return previous
      }
      const ratio = globalThis.devicePixelRatio
      const zoom = viewCamera()?.zoom ?? DEFAULT_CHARACTER_SCALE
      return zoom > DEFAULT_CHARACTER_SCALE ? ratio : Math.min(ratio, 2)
    },
    Math.min(globalThis.devicePixelRatio, 2),
  )

const useStageView = (calibrating: Accessor<boolean>) => {
  const [view, setView] = createSignal<PlayerViewCamera>()
  const [positioning, setPositioning] = createSignal(false)
  const camera = createMemo(() => (calibrating() ? CALIBRATION_VIEW : view()))
  return {camera, resolution: useStageResolution(positioning, view), setPositioning, setView}
}

const useCompanionAccount = () => {
  const [open, setOpen] = createSignal(false)
  const [recoveringLogin, setRecoveringLogin] = createSignal(false)
  const account = useCloudAccount(isTauri)
  const changeOpen = (visible: boolean) => {
    const reopening = visible && !open()
    setOpen(visible)
    if (reopening) {
      account.recheckPreviewAccess()
    }
  }
  const requireAccess: Parameters<typeof createCloudProvider>[0] = (reason) => {
    if (reason === 'preview-access') {
      account.requirePreviewAccess()
    } else {
      account.requireLogin()
    }
    setRecoveringLogin(reason === 'login')
    setOpen(true)
  }
  const finishRecovery = () => {
    const recovered = recoveringLogin()
    setRecoveringLogin(false)
    return recovered
  }
  const canSend = () => {
    if (!isTauri()) {
      return true
    }
    const {status} = account.state()
    if (status === 'unavailable') {
      setOpen(true)
      return false
    }
    return status !== 'checking'
  }
  return {
    account,
    canSend,
    checking: () => isTauri() && account.state().status === 'checking',
    finishRecovery,
    needsLogin: () => isTauri() && account.state().status === 'signed-out',
    open,
    requireAccess,
    setOpen: changeOpen,
  }
}

const useCompanionArchive = (
  character: Accessor<string>,
  archiveScope: ReturnType<typeof useCloudAccount>['archiveScope'],
) => {
  const scope = createMemo(archiveScope)
  return createMemo(() => {
    const characterId = character()
    const current = scope()
    return isTauri() && current !== undefined ? createCloudArchive(characterId, current) : undefined
  })
}

const useCompanionDialogue = (id: Accessor<string>, widget: ReturnType<typeof useWidget>) => {
  const [emotions, setEmotions] = createSignal<readonly EmotionOption[]>([])
  const speech = () => widget.settings().speech
  const voiceProfileId = () => widget.settings().voiceProfileId
  const account = useCompanionAccount()
  const rooms = useConversationRooms({accountScope: account.account.archiveScope, character: id})
  const [recording, setRecording] = createSignal(false)
  const [voiceSettling, setVoiceSettling] = createSignal(false)
  const cloud = createCloudProvider(
    account.requireAccess,
    emotions,
    () => isTauri() && speech().enabled && speech().voice?.enabled !== false && !recording(),
    {characterId: rooms.active, onSettling: setVoiceSettling, profileId: voiceProfileId},
  )
  const transcribe = useTranscription()
  const chat = useCharacterConversation({
    archive: useCompanionArchive(rooms.active, account.account.archiveScope),
    draftWhileBusy: true,
    provider: () => cloud,
    recording,
    retainTranscript: true,
    streamNarration: isTauri,
    widgetId: id,
  })
  const voice = useCompanionVoice({
    emotions,
    message: chat.message,
    speech: () => {
      const settings = speech()
      return isTauri() ? settings : {...settings, enabled: false}
    },
    voiceProfileId,
    widgetId: id,
  })
  const session = useConversationSession(rooms.active, chat, voice.clear, account.canSend)
  const drafts = new Map<string, string>()
  const roomBusy = () => chat.busy() || chat.archiveBusy() || session.resetting() || recording()
  const switchRoom = (roomId: string) => {
    const current = rooms.active()
    const scope = account.account.archiveScope()
    if (roomBusy() || scope === undefined || current === roomId) {
      return
    }
    drafts.set(JSON.stringify([scope, current]), chat.draft())
    batch(() => {
      if (rooms.select(roomId)) {
        voice.clear()
        chat.edit(drafts.get(JSON.stringify([scope, roomId])) ?? '')
      }
    })
  }
  const createRoom = async () => {
    if (roomBusy()) {
      return false
    }
    const created = await rooms.create()
    if (created === undefined || roomBusy()) {
      return false
    }
    switchRoom(created)
    return rooms.active() === created
  }
  const resumeArchive = () => {
    if (document.documentElement.dataset.androidForeground !== 'false') {
      chat.scheduleSaveRetry()
    }
  }
  globalThis.addEventListener('poffo-foreground', resumeArchive)
  onCleanup(() => globalThis.removeEventListener('poffo-foreground', resumeArchive))
  return {
    ...account,
    chat,
    recording,
    roomControls: {createRoom, roomBusy, rooms, switchRoom},
    session: {...session, replyPending: () => chat.busy() || voiceSettling()},
    setEmotions,
    setRecording,
    speech,
    transcribe,
    voice,
  }
}

export const SCompanion = () => {
  const library = useLibrary()
  const id = () => library.selected().id
  const widget = useWidget(id)
  const gaze = useCompanionTracking(widget)
  const theme = useCompanionTheme()
  const background = useCompanionBackground()
  const frameRate = useFrameRateSetting()
  const [canvas, setCanvas] = createSignal<HTMLCanvasElement | null>(null)
  const stage = useStageView(gaze.calibrating)
  const [error, setError] = createSignal<string | null>(null)
  const [motions, setMotions] = createSignal<readonly string[]>([])
  const {
    account,
    chat,
    checking,
    finishRecovery,
    needsLogin,
    open,
    recording,
    requireAccess,
    roomControls,
    session,
    setEmotions,
    setOpen,
    setRecording,
    speech,
    transcribe,
    voice,
  } = useCompanionDialogue(id, widget)
  const [actions, setActions] = createSignal<readonly ContextAction[]>([])
  const character = usePoffoPlayer({
    assetId: library.assetId,
    ...companionPresentation,
    bufferedFrameRateLimit: () => Number(frameRate.value()),
    canvas,
    connectAdditionalInputs({document, player}) {
      const {emotions: availableEmotions, menu} = useCharacterActions({
        bindings: () => speech().semanticBindings,
        document,
        player,
        voice,
        widgetId: id,
      })
      createEffect(() => setActions(menu()))
      createEffect(() => setEmotions(availableEmotions()))
      createEffect(() => player()?.resize(stage.resolution()))
      useStageCamera(player, stage.camera)
    },
    initialViewCamera: stage.camera,
    lipsync: () => companionLipSync(speech().lipsync),
    lipsyncId: id,
    load: library.load,
    localFace: gaze.direction,
    motionId: () => widget.settings().motionId,
    onError: (cause) => {
      console.error('Poffo Companion rendering failed', cause)
      setError('캐릭터를 그릴 수 없어요. 설정에서 다른 캐릭터를 선택해 주세요.')
    },
    onMotions: (ids) => {
      setMotions(id() === 'ash' ? ids.filter((motion) => !ashGestureIds.has(motion)) : ids)
      setError(null)
    },
    openNativePlayer: openAndroidPlayer,
    touch: () => speech().touch,
    tracking: gaze.mode,
    trackingBindings: gaze.bindings,
    trackingOptions: gaze.options,
  })
  createEffect(() => {
    const asset = library.assetId()
    if (asset !== null && character.ready()) {
      library.cacheSilhouette(asset)
    }
  })
  return (
    <main
      class="relative box-border grid h-100dvh overflow-hidden
        text-stage-text accent-ui-accent [font-family:system-ui,sans-serif] [--companion-backdrop-blur:12px]
        [--stage-bg:var(--companion-stage-background)] [--stage-glow:var(--companion-stage-glow)]
        [--stage-glow-opacity:var(--companion-stage-glow-opacity)]
        [padding-top:env(safe-area-inset-top)] [padding-bottom:env(safe-area-inset-bottom)]"
      classList={{'bg-[rgb(var(--stage-bg))]': character.nativeSurface?.() !== 'android'}}
      data-native-stage={character.nativeSurface?.()}
      data-stage-background={background.value()}
    >
      <SPoffoCamera
        enabled={() => usesCamera(gaze.mode())}
        pose={() => gaze.mode() === 'camera-pose'}
        revision={gaze.cameraRevision}
        onPoint={gaze.setFace}
        onError={gaze.failCamera}
        onStart={gaze.clearError}
      />
      <SCharacterStage
        background={findBackground(background.value())}
        camera={stage.camera()}
        character={character}
        characterId={library.selected().id}
        error={error()}
        name={library.selected().name}
        onCanvas={setCanvas}
        onPositioning={stage.setPositioning}
        onViewCamera={stage.setView}
        silhouette={library.silhouette()}
      />
      <section
        data-chat-backdrop-root
        class="pointer-events-none relative mx-auto box-border w-full max-w-lg self-end px-3 pb-5"
        hidden={gaze.calibrating()}
      >
        <Show keyed when={session.key()}>
          <SCharacterSpeech
            actions={actions()}
            actionsLoading={character.loading()}
            chat={chat}
            checkingAccount={checking()}
            transcribe={transcribe}
            onRecording={setRecording}
            onSend={session.send}
            onReset={session.resetHistory}
            onToggleAction={widget.toggleAction}
            resetting={session.resetting()}
            onLoginRequired={needsLogin() ? () => requireAccess('login') : undefined}
            voice={voice}
          />
        </Show>
      </section>
      <SCompanionControls
        account={account}
        accountOpen={open()}
        background={background}
        gaze={gaze}
        frameRate={frameRate}
        library={library}
        motions={motions()}
        onAccountOpenChange={setOpen}
        onSessionChange={() => session.reset(finishRecovery())}
        onCreateRoom={roomControls.createRoom}
        onSelectRoom={roomControls.switchRoom}
        replyPending={session.replyPending()}
        roomChangeDisabled={roomControls.roomBusy()}
        rooms={roomControls.rooms}
        source={character}
        theme={theme}
        widget={widget}
      />
    </main>
  )
}
