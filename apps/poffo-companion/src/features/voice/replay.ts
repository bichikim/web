import {Channel, invoke} from '@tauri-apps/api/core'
import type {VoiceMessage} from '@winter-love/character-conversation'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'
import type {ReplyFrame} from '../../../../poffo/src/companion/reply-stream'
import {createReplyAudio} from '../conversation/reply-audio'
import {synthesisError, voiceEndError} from './cloud-synthesis'

export const replayStoredVoice = (
  message: VoiceMessage,
  voiceProfileId: string | undefined,
  emotions: readonly EmotionOption[],
) => {
  const clipId = message.voiceClipId
  if (clipId === undefined) {
    return undefined
  }
  const requestId = crypto.randomUUID()
  const audio = createReplyAudio(() => {
    invoke('companion_cancel', {requestId}).catch((cause: unknown) => {
      console.warn('Poffo replay cancellation failed', cause)
    })
  })
  const updates = new Channel<ReplyFrame>((frame) => {
    switch (frame.type) {
      case 'voice':
        audio.push(frame.pcm, frame.segment, frame.sequence)
        break
      case 'voice-timing':
        audio.align(frame.timing)
        break
      case 'voice-end':
        if (frame.reason === undefined) {
          audio.close(frame.ok, frame.resumeSegment)
        } else {
          audio.fail(voiceEndError(frame.reason))
        }
        break
      default:
        break
    }
  })
  const styles = emotions.map(({description, id}) => ({description, id}))
  invoke('companion_replay_voice', {
    clipId,
    emotions: styles,
    requestId,
    updates,
    voiceProfileId,
  }).catch((cause: unknown) => {
    if (cause === 'not-configured') {
      audio.close()
    } else {
      audio.fail(new Error(synthesisError(cause), {cause}))
    }
  })
  return audio.stream
}
