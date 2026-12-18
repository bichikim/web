import type {SupertonicDenoisingSteps} from './engine'
import type {SupertonicLanguage} from './language'
import type {SupertonicModelId, SupertonicVoiceId} from './model'

export interface SynthesisSettings {
  readonly model: SupertonicModelId
  readonly voice: SupertonicVoiceId
  readonly language: SupertonicLanguage
  readonly gpu: boolean
  readonly speed: number
}

export interface SynthesisRequest {
  readonly denoisingSteps?: SupertonicDenoisingSteps
  readonly type: 'generate'
  readonly id: number
  readonly text: string
  readonly voice: SynthesisSettings
  readonly modelPath?: string
  readonly remoteWeights?: boolean
  readonly paceForRendering?: boolean
}
export type SynthesisReply =
  | {readonly id: number; readonly type: 'status'; readonly status: 'download' | 'generating'}
  | {
      readonly id: number
      readonly type: 'audio'
      readonly samples: Float32Array
      readonly sampleRate: number
    }
  | {readonly id: number; readonly type: 'error'; readonly message: string}
  | {readonly id: number; readonly type: 'render-yield'}

export type SynthesisCommand =
  | SynthesisRequest
  | {readonly type: 'cancel'; readonly id: number}
  | {readonly type: 'render-ready'; readonly id: number}
