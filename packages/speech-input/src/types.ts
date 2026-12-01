export type DictationState = 'idle' | 'waiting' | 'starting' | 'recording' | 'transcribing'

export interface SpeechInput {
  /** Mono PCM at 16 kHz; the caller retains the samples. */
  readonly audio: Float32Array
  readonly signal: AbortSignal
}

export type TranscribeAudio = (input: SpeechInput) => Promise<string>
