import type {SupertonicDenoisingSteps} from './engine'
import type {
  SynthesisCommand,
  SynthesisReply,
  SynthesisRequest,
  SynthesisSettings,
} from './protocol'

export interface VoiceAudio {
  readonly text?: string
  readonly sampleRate: number
  readonly samples: Float32Array
}
export interface VoiceOutput {
  readonly status: (value: 'download' | 'generating') => void
  readonly audio?: (audio: VoiceAudio) => void
}
export interface SynthesisClient {
  readonly dispose: () => void
  readonly generate: (
    text: string,
    voice: SynthesisSettings,
    signal: AbortSignal,
    observer: VoiceOutput,
  ) => Promise<VoiceAudio>
}
/** Owns one resident worker; cancellation drops obsolete output while retaining loaded model sessions. */
interface ModelPreparation {
  readonly model: SynthesisSettings['model']
  readonly onDownload: () => void
}

interface SynthesisOptions {
  /** Optional rendering checkpoint supplied by the host. Abortion is tied to the utterance. */
  readonly beforeInference?: (signal: AbortSignal) => Promise<void>
  /** Denoising passes per utterance. Defaults to eight. */
  readonly denoisingSteps?: SupertonicDenoisingSteps
  /** Resolves a prepared weight directory for the requested model. Omit to use the configured asset source. */
  readonly prepareModel?: (input: ModelPreparation) => Promise<string>
  /** Fetches weights from the pinned remote source when true. Defaults to local weights. */
  readonly remoteWeights?: boolean
}

export const createSynthesis = (options: SynthesisOptions = {}): SynthesisClient => {
  const {denoisingSteps} = options
  let worker: Worker | null = null
  let nextId = 0
  let disposed = false
  let cancel: (() => void) | null = null
  let prepared: {model: SynthesisSettings['model']; path: string} | null = null
  const reset = () => {
    worker?.terminate()
    worker = null
  }
  return {
    dispose: () => {
      disposed = true
      cancel?.()
      reset()
    },
    generate: async (text, voice, signal, observer) => {
      const {status} = observer
      signal.throwIfAborted()
      if (cancel !== null) {
        throw new Error('음성을 생성 중이에요.')
      }
      if (disposed) {
        throw new Error('음성 재생이 종료됐어요.')
      }
      const runtime =
        worker ?? new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'})
      worker = runtime
      const settings = {...voice}
      nextId += 1
      const id = nextId
      const audio = await new Promise<Extract<SynthesisReply, {type: 'audio'}>>(
        (resolve, reject) => {
          const clean = () => {
            runtime.removeEventListener('message', receive)
            runtime.removeEventListener('error', fail)
            runtime.removeEventListener('messageerror', fail)
            signal.removeEventListener('abort', abort)
            cancel = null
          }
          const abort = () => {
            clean()
            runtime.postMessage({id, type: 'cancel'})
            reject(signal.reason ?? new DOMException('Cancelled', 'AbortError'))
          }
          cancel = abort
          const fail = () => {
            clean()
            reset()
            reject(new Error('음성 모델을 불러올 수 없어요.'))
          }
          const receive = (event: MessageEvent<SynthesisReply>) => {
            const message = event.data
            if (message.id !== id) {
              return
            }
            if (message.type === 'render-yield') {
              const wait = options.beforeInference?.(signal) ?? Promise.resolve()
              wait
                .then(() => {
                  if (cancel === abort) {
                    runtime.postMessage({id, type: 'render-ready'} satisfies SynthesisCommand)
                  }
                })
                .catch(() => {
                  if (cancel === abort) {
                    fail()
                  }
                })
              return
            }
            if (message.type === 'status') {
              status(message.status)
            } else {
              clean()
              if (message.type === 'error') {
                reject(new Error(message.message))
              } else {
                resolve(message)
              }
            }
          }
          runtime.addEventListener('message', receive)
          runtime.addEventListener('error', fail)
          runtime.addEventListener('messageerror', fail)
          signal.addEventListener('abort', abort, {once: true})
          const send = (modelPath?: string) => {
            if (cancel !== abort) {
              return
            }
            try {
              runtime.postMessage({
                ...(denoisingSteps === undefined ? {} : {denoisingSteps}),
                id,
                text,
                type: 'generate',
                voice: settings,
                ...(modelPath === undefined ? {} : {modelPath}),
                ...(options.remoteWeights === true ? {remoteWeights: true} : {}),
                ...(options.beforeInference === undefined ? {} : {paceForRendering: true}),
              } satisfies SynthesisRequest)
            } catch (cause) {
              clean()
              reset()
              reject(cause)
            }
          }
          const {prepareModel} = options
          if (prepareModel === undefined) {
            send()
            return
          }
          if (prepared?.model === settings.model) {
            send(prepared.path)
            return
          }
          prepareModel({
            model: settings.model,
            onDownload: () => {
              if (cancel === abort) {
                status('download')
              }
            },
          })
            .then((path) => {
              if (cancel === abort) {
                prepared = {model: settings.model, path}
                send(path)
              }
            })
            .catch((cause: unknown) => {
              if (cancel === abort) {
                clean()
                reject(new Error('음성 모델을 준비하지 못했어요. 다시 시도해 주세요.', {cause}))
              }
            })
        },
      )
      signal.throwIfAborted()
      return {...audio, text}
    },
  }
}
