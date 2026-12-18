// oxlint-disable eslint-js/camelcase -- Supertonic ONNX tensor names and model JSON fields are fixed external contracts.
// oxlint-disable no-await-in-loop -- Every denoising step consumes the result of the previous step.
import type {InferenceSession, Tensor} from 'onnxruntime-web/wasm'
import {z} from 'zod'
import {createGaussianNoise} from './noise'
import {prepareText} from './prepare-text'

import type {InvalidModelDataError} from './errors'
import type {SupertonicLanguage} from './language'
import type {SupertonicRuntime} from './runtime'
import {failureResult, type Result, successResult} from './result'
import {parseSupertonicVoiceStyle, type SupertonicVoiceStyle} from './voice-style'

const configSchema = z.object({
  ae: z.object({base_chunk_size: z.number(), sample_rate: z.number()}),
  ttl: z.object({chunk_compress_factor: z.number(), latent_dim: z.number()}),
})
const indexerSchema = z.array(z.number().int())

export interface SupertonicSessions {
  readonly durationPredictor: InferenceSession
  readonly textEncoder: InferenceSession
  readonly vectorEstimator: InferenceSession
  readonly vocoder: InferenceSession
}

/** Sessions used by the engine; its release() closes every supplied session. */
export type SupertonicEngineSessions = {
  readonly [Key in keyof SupertonicSessions]: Pick<SupertonicSessions[Key], 'release' | 'run'>
}

export interface SupertonicVoice {
  readonly durationStyle: Tensor
  readonly speechStyle: Tensor
}

export const SUPERTONIC_DENOISING_STEPS = 8
export const SUPERTONIC_FAST_DENOISING_STEPS = 5
export type SupertonicDenoisingSteps =
  | typeof SUPERTONIC_FAST_DENOISING_STEPS
  | typeof SUPERTONIC_DENOISING_STEPS

interface GenerateAudioOptions {
  /** Waits for the caller's rendering budget before each model execution. */
  readonly beforeInference?: () => Promise<void>
  /** Denoising passes per utterance. Defaults to eight. */
  readonly denoisingSteps?: SupertonicDenoisingSteps
  /** Language used to prepare the supplied text. */
  readonly language: SupertonicLanguage
  /** Called before each pass with the one-based pass number and the total. */
  readonly onProgress: (step: number, total: number) => void | Promise<void>
  /** Cancels between model calls. An omitted signal allows generation to finish. */
  readonly signal?: AbortSignal
  /** Speech rate multiplier. */
  readonly speed: number
  /** Text to normalize and synthesize. */
  readonly text: string
  /** Voice conditioning tensors for the model. */
  readonly voice: SupertonicVoice
}

const createDataError = (asset: InvalidModelDataError['asset']): InvalidModelDataError => ({
  asset,
  code: 'invalid-model-data',
  phase: 'validate',
  retryable: false,
})

const createFloatTensor = (
  runtime: SupertonicRuntime,
  values: ReadonlyArray<number>,
  dimensions: ReadonlyArray<number>,
) => new runtime.Tensor('float32', Float32Array.from(values), Array.from(dimensions))

export const createSupertonicVoice = (
  runtime: SupertonicRuntime,
  style: SupertonicVoiceStyle,
): SupertonicVoice => ({
  durationStyle: createFloatTensor(runtime, style.duration.data, style.duration.dimensions),
  speechStyle: createFloatTensor(runtime, style.speech.data, style.speech.dimensions),
})

export const parseSupertonicConfig = (
  value: unknown,
): Result<SupertonicConfig, InvalidModelDataError> => {
  const result = configSchema.safeParse(value)
  return result.success ? successResult(result.data) : failureResult(createDataError('config'))
}

export const parseSupertonicIndexer = (
  value: unknown,
): Result<SupertonicIndexer, InvalidModelDataError> => {
  const result = indexerSchema.safeParse(value)
  return result.success ? successResult(result.data) : failureResult(createDataError('indexer'))
}

export const parseSupertonicVoice = (
  runtime: SupertonicRuntime,
  value: unknown,
): Result<SupertonicVoice, InvalidModelDataError> => {
  const voiceStyle = parseSupertonicVoiceStyle(value)

  if (!voiceStyle.ok) {
    return voiceStyle
  }

  return successResult(createSupertonicVoice(runtime, voiceStyle.value))
}

export type SupertonicConfig = z.infer<typeof configSchema>
export type SupertonicIndexer = z.infer<typeof indexerSchema>

export const getSupertonicTextIds = (
  text: string,
  language: SupertonicLanguage,
  indexer: SupertonicIndexer,
): ReadonlyArray<number> =>
  Array.from(prepareText(text, language), (character) => {
    const codePoint = character.codePointAt(0)

    if (codePoint === undefined || codePoint >= indexer.length) {
      return -1
    }

    return indexer[codePoint] ?? -1
  })

const createTextInput = (
  runtime: SupertonicRuntime,
  text: string,
  language: SupertonicLanguage,
  indexer: SupertonicIndexer,
) => {
  const ids = getSupertonicTextIds(text, language, indexer)
  const textIds = new runtime.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
  const textMask = new runtime.Tensor('float32', new Float32Array(ids.length).fill(1), [
    1,
    1,
    ids.length,
  ])

  return {textIds, textMask}
}

const getFloatData = (tensor: Tensor) => {
  if (!(tensor.data instanceof Float32Array)) {
    throw new Error('Supertonic 모델이 예상하지 못한 결과를 반환했어요.')
  }

  return tensor.data
}

export class SupertonicEngine {
  readonly #config: SupertonicConfig
  readonly #indexer: SupertonicIndexer
  readonly #runtime: SupertonicRuntime
  readonly #sessions: SupertonicEngineSessions

  constructor(
    config: SupertonicConfig,
    indexer: SupertonicIndexer,
    sessions: SupertonicEngineSessions,
    runtime: SupertonicRuntime,
  ) {
    this.#config = config
    this.#indexer = indexer
    this.#runtime = runtime
    this.#sessions = sessions
  }

  get sampleRate() {
    return this.#config.ae.sample_rate
  }

  async generate(options: GenerateAudioOptions): Promise<Float32Array> {
    options.signal?.throwIfAborted()
    const waitForInference = async () => {
      await options.beforeInference?.()
      options.signal?.throwIfAborted()
    }
    const {textIds, textMask} = createTextInput(
      this.#runtime,
      options.text,
      options.language,
      this.#indexer,
    )
    await waitForInference()
    const durationResult = await this.#sessions.durationPredictor.run({
      style_dp: options.voice.durationStyle,
      text_ids: textIds,
      text_mask: textMask,
    })
    options.signal?.throwIfAborted()
    const durationData = getFloatData(durationResult.duration)
    const duration = durationData[0] / options.speed
    await waitForInference()
    const textResult = await this.#sessions.textEncoder.run({
      style_ttl: options.voice.speechStyle,
      text_ids: textIds,
      text_mask: textMask,
    })

    options.signal?.throwIfAborted()
    const chunkSize = this.#config.ae.base_chunk_size * this.#config.ttl.chunk_compress_factor
    const latentLength = Math.ceil((duration * this.sampleRate) / chunkSize)
    const latentDimension = this.#config.ttl.latent_dim * this.#config.ttl.chunk_compress_factor
    const latentShape = [1, latentDimension, latentLength]
    const latentMask = new this.#runtime.Tensor('float32', new Float32Array(latentLength).fill(1), [
      1,
      1,
      latentLength,
    ])
    const totalSteps = options.denoisingSteps ?? SUPERTONIC_DENOISING_STEPS
    const totalStepTensor = new this.#runtime.Tensor('float32', Float32Array.of(totalSteps), [1])
    const latent = createGaussianNoise({
      length: latentDimension * latentLength,
      random: () => Math.random(),
    })

    for (let step = 0; step < totalSteps; step += 1) {
      await options.onProgress(step + 1, totalSteps)
      await waitForInference()
      const result = await this.#sessions.vectorEstimator.run({
        current_step: new this.#runtime.Tensor('float32', Float32Array.of(step), [1]),
        latent_mask: latentMask,
        noisy_latent: new this.#runtime.Tensor('float32', latent, latentShape),
        style_ttl: options.voice.speechStyle,
        text_emb: textResult.text_emb,
        text_mask: textMask,
        total_step: totalStepTensor,
      })
      latent.set(getFloatData(result.denoised_latent))
    }

    await waitForInference()
    const vocoderResult = await this.#sessions.vocoder.run({
      latent: new this.#runtime.Tensor('float32', latent, latentShape),
    })
    options.signal?.throwIfAborted()
    const samples = getFloatData(vocoderResult.wav_tts)
    return samples.slice(0, Math.floor(this.sampleRate * duration))
  }

  async release() {
    await Promise.all(Object.values(this.#sessions).map((session) => session.release()))
  }
}
