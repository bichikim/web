import {type Accessor, createEffect, createSignal, Show} from 'solid-js'
import {SPoffoCamera} from './camera/SPoffoCamera'
import type {FacePosition} from '@winter-love/vision-tracking'
import {SCharacterSpeech} from './conversation/SCharacterSpeech'
import {type PlayerInputs, usePoffoPlayer} from '@winter-love/poffo-player'
import {useCharacterConversation} from '@winter-love/character-conversation'
import {useCompanionVoice} from '../features/voice/use-voice'
import {useLibrary, useWidget} from '../features/library'
import {createCloudProvider, createLocalProvider, useTranscription} from '../features/conversation'
import {useCharacterActions} from '../features/character-view/use-character-actions'
import type {EmotionOption} from '../../../poffo/src/companion/narrated-reply'
import {SCompanionSettings} from './SCompanionSettings'
import {COMPANION_DOCUMENT_LIMITS} from '../features/library/document-limits'

const companionPresentation = {
  browserRenderer: 'pixi-webgl',
  documentLimits: COMPANION_DOCUMENT_LIMITS,
} as const

const useConversationSession = (characterId: () => string, reset: () => void) => {
  const [key, setKey] = createSignal(1)
  const resetSession = () => {
    setKey((value) => value + 1)
    reset()
  }
  return {key: () => `${key()}:${characterId()}`, reset: resetSession}
}

const usesCamera = (tracking?: string) => tracking === 'camera' || tracking === 'camera-pose'

const useCompanionChat = (
  id: Accessor<string>,
  widget: ReturnType<typeof useWidget>,
  recording: Accessor<boolean>,
) => {
  const [emotions, setEmotions] = createSignal<readonly EmotionOption[]>([])
  const cloud = createCloudProvider(emotions)
  const local = createLocalProvider(emotions)
  const chat = useCharacterConversation({
    provider: () => (widget.settings().mode === 'cloud' ? cloud : local),
    recording,
    widgetId: id,
  })
  const speech = () => widget.settings().speech
  const voice = useCompanionVoice({message: chat.message, speech, widgetId: id})
  const connect = ({document, player}: PlayerInputs) => {
    const actions = useCharacterActions({
      bindings: () => speech().semanticBindings,
      document,
      player,
      voice,
      widgetId: id,
    })
    createEffect(() => setEmotions(actions.emotions()))
  }
  return {chat, connect, speech, voice}
}

export const SCompanion = () => {
  const library = useLibrary()
  const id = () => library.selected().id
  const widget = useWidget(id)
  const [canvas, setCanvas] = createSignal<HTMLCanvasElement | null>(null)
  const [face, setFace] = createSignal<FacePosition | null>(null)
  const [cameraError, setCameraError] = createSignal<string | null>(null)
  const [dialog, setDialog] = createSignal<HTMLDialogElement | null>(null)
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  const [motions, setMotions] = createSignal<readonly string[]>([])
  const transcribe = useTranscription()
  const [recording, setRecording] = createSignal(false)
  const {chat, connect, speech, voice} = useCompanionChat(id, widget, recording)
  const session = useConversationSession(id, chat.reset)
  const character = usePoffoPlayer({
    assetId: id,
    ...companionPresentation,
    canvas,
    connectAdditionalInputs: connect,
    lipsync: () => speech().lipsync,
    lipsyncId: id,
    load: library.load,
    localFace: face,
    motionId: () => widget.settings().motionId,
    onError: (cause) => {
      console.error('Poffo Companion rendering failed', cause)
      setError('캐릭터를 그릴 수 없어요. 설정에서 다른 캐릭터를 선택해 주세요.')
    },
    onMotions: (ids) => {
      setMotions(ids)
      setError(null)
    },
    touch: () => speech().touch,
    tracking: () => widget.settings().tracking,
    trackingBindings: () => widget.settings().trackingBindings,
  })
  const handleCameraError = () => {
    setCameraError('카메라를 열 수 없어요. Android 앱 권한을 확인해 주세요.')
    widget.configure({tracking: 'off'})
  }
  const showSettings = () => {
    dialog()?.showModal()
    setSettingsOpen(true)
  }
  return (
    <main
      class="box-border grid min-h-100dvh grid-rows-[auto_minmax(0,1fr)_auto] overflow-x-clip
        bg-[#141715] text-emerald-50 [font-family:system-ui,sans-serif]
        [padding-top:env(safe-area-inset-top)] [padding-bottom:env(safe-area-inset-bottom)]"
    >
      <header class="flex items-center justify-between gap-2 px-4 py-3">
        <h1 class="m-0 text-lg font-semibold">Poffo Companion</h1>
        <button type="button" class="companion-button bg-white/10" onClick={showSettings}>
          설정
        </button>
      </header>
      <SPoffoCamera
        enabled={() => usesCamera(widget.settings().tracking)}
        pose={() => widget.settings().tracking === 'camera-pose'}
        onPoint={setFace}
        onError={handleCameraError}
      />
      <section
        aria-label={`${library.selected().name} 캐릭터`}
        class="relative mx-auto grid min-h-[max(12rem,37dvh)] w-full max-w-xl place-items-center
        bg-[radial-gradient(ellipse,rgba(111,160,131,.22),transparent_67%)]"
      >
        <div class="absolute inset-0">
          <Show when={character.canvasKey()} keyed>
            {(_key) => (
              <canvas
                ref={setCanvas}
                class="block h-full w-full touch-none"
                aria-label={library.selected().name}
                onPointerDown={character.start}
                onPointerMove={character.move}
                onPointerUp={character.finish}
                onPointerCancel={character.cancel}
                onLostPointerCapture={character.lostCapture}
              />
            )}
          </Show>
        </div>
        <Show when={!character.ready()} fallback={null}>
          <span
            role="status"
            class="pointer-events-none relative px-4 text-center text-sm text-emerald-100"
          >
            {error() ?? '캐릭터 불러오는 중'}
          </span>
        </Show>
      </section>
      <section class="box-border mx-auto w-full max-w-xl px-3 pb-3">
        <Show keyed when={speech().enabled && speech().showCharacter !== false && session.key()}>
          <SCharacterSpeech
            chat={chat}
            transcribe={transcribe}
            onRecording={setRecording}
            wrap={speech().wrap ?? true}
            voiceState={voice.status()}
            voiceNotice={voice.error() ?? undefined}
            onVoiceToggle={voice.available() ? voice.toggle : undefined}
          />
        </Show>
      </section>
      <dialog
        ref={setDialog}
        class="m-auto w-[calc(100%-1.5rem)] max-w-md overflow-hidden rounded-2xl border-0 bg-stone-50 p-0
          text-stone-900 backdrop:bg-black/65 [font-family:system-ui,sans-serif]"
        onClose={() => setSettingsOpen(false)}
        aria-labelledby="settings-title"
      >
        <div class="grid max-h-[min(48rem,90dvh)] grid-rows-[auto_minmax(0,1fr)]">
          <div class="flex items-center justify-between border-0 border-b border-solid border-stone-200 px-4 py-2">
            <h2 id="settings-title" class="m-0 text-lg font-semibold">
              설정
            </h2>
            <button type="button" class="companion-button" onClick={() => dialog()?.close()}>
              닫기
            </button>
          </div>
          <div class="min-h-0 overflow-auto p-4">
            <Show when={settingsOpen()}>
              <SCompanionSettings
                library={library}
                widget={widget}
                source={character}
                motions={motions()}
                cameraError={cameraError()}
                onTracking={() => setCameraError(null)}
                onSessionChange={session.reset}
              />
            </Show>
          </div>
        </div>
      </dialog>
    </main>
  )
}
