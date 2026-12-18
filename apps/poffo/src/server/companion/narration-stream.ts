import {COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH} from '../../companion/chat-limits.js'
import {
  type EmotionOption,
  MAXIMUM_NARRATION_SEGMENTS,
  readNarratedReply,
} from '../../companion/narrated-reply.js'
import type {ReplyUpdate} from '../../companion/reply-stream.js'

const envelope = /^(?:```(?:json)?\s+)?\s*\{\s*"segments"\s*:\s*\[/u
const segmentObject = /^\s*,?\s*(?<segment>\{(?:[^"{}]|"(?:\\[\s\S]|[^"\\])*")*\})/u

export const createNarrationStream = (
  emotions: readonly EmotionOption[],
  publish: (update: ReplyUpdate) => void,
) => {
  let remaining = ''
  let format: 'plain' | 'segments' | undefined = emotions.length === 0 ? 'plain' : undefined
  let available = COMPANION_CHAT_MAXIMUM_ANSWER_LENGTH
  let segments = 0
  const publishPlain = (delta: string) => {
    const text = delta.slice(0, available)
    available -= text.length
    if (text !== '') {
      publish({text, type: 'text'})
    }
  }
  return (delta: string) => {
    if (available === 0 || segments === MAXIMUM_NARRATION_SEGMENTS) {
      return
    }
    if (format === 'plain') {
      publishPlain(delta)
      return
    }
    remaining += delta
    if (format === undefined) {
      const prefix = remaining.trimStart()
      if (prefix === '') {
        return
      }
      const start = envelope.exec(prefix)
      if (start === null) {
        if (!prefix.startsWith('{') && !prefix.startsWith('`')) {
          format = 'plain'
          publishPlain(remaining)
          remaining = ''
        }
        return
      }
      format = 'segments'
      remaining = prefix.slice(start[0].length)
    }
    let match = segmentObject.exec(remaining)
    while (match !== null) {
      const parsed = readNarratedReply(`{"segments":[${match.groups?.segment}]}`, emotions)
      const segment = parsed?.segments?.[0]
      if (segment !== undefined) {
        const length = segment.text.length + Number(segments > 0)
        if (length > available || segments === MAXIMUM_NARRATION_SEGMENTS) {
          available = 0
          remaining = ''
          return
        }
        available -= length
        segments += 1
        publish({segment, type: 'segment'})
      }
      remaining = remaining.slice(match[0].length)
      match = segmentObject.exec(remaining)
    }
  }
}
