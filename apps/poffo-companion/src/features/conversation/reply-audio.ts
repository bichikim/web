import type {ReplyAudioFrame} from '@winter-love/character-conversation'
import {decodePcm} from '../voice/cloud-synthesis'
import {createReplyTiming} from './reply-timing'

export const createReplyAudio = (onCancel: () => void) => {
  const timing = createReplyTiming()
  let start = 0
  let output: ReadableStreamDefaultController<ReplyAudioFrame> | undefined
  const stream = new ReadableStream<ReplyAudioFrame>({
    cancel() {
      output = undefined
      onCancel()
    },
    start(controller) {
      output = controller
    },
  })
  return {
    align: timing.align,
    close(complete = false, resumeSegment?: number) {
      output?.enqueue(resumeSegment === undefined ? {complete} : {complete, resumeSegment})
      output?.close()
      output = undefined
    },
    fail(error: Error) {
      output?.error(error)
      output = undefined
    },
    push(pcm: string, segment: number, sequence?: number) {
      if (output !== undefined) {
        const offset = start
        const bytes = Uint8Array.from(atob(pcm), (byte) => byte.charCodeAt(0))
        const audio = decodePcm(bytes.buffer)
        start += audio.samples.length / audio.sampleRate
        output.enqueue({
          ...audio,
          positionAt: (seconds, {text}) => timing.position(sequence, offset + seconds, text),
          segment,
        })
      }
    },
    stream,
  }
}
