import type {VoiceMessage} from '@winter-love/character-conversation'

/** The source text actually being heard, rather than audio queued for later playback. */
export interface VoicePlayback {
  readonly message: VoiceMessage
  readonly offset: number
  /** Null hides the text marker until the audio position is known. */
  readonly spokenOffset?: number | null
}
