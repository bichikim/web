export type TranscriptionModel = 'buzzasr-korean-q8'

export interface DictationPreferences {
  readonly model: TranscriptionModel
  readonly vad: boolean
}
