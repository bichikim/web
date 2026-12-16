import {type EmotionOption, readNarratedReply} from '../../companion/narrated-reply.js'
import type {ReplyUpdate} from '../../companion/reply-stream.js'

const envelope = /^(?:```(?:json)?\s+)?\s*\{\s*"segments"\s*:\s*\[/u
const segmentObject = /^\s*,?\s*(?<segment>\{(?:[^"{}]|"(?:\\[\s\S]|[^"\\])*")*\})/u

export const createNarrationStream = (
  emotions: readonly EmotionOption[],
  publish: (update: ReplyUpdate) => void,
) => {
  let remaining = ''
  let format: 'plain' | 'segments' | undefined = emotions.length === 0 ? 'plain' : undefined
  return (delta: string) => {
    if (format === 'plain') {
      publish({text: delta, type: 'text'})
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
          publish({text: remaining, type: 'text'})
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
        publish({segment, type: 'segment'})
      }
      remaining = remaining.slice(match[0].length)
      match = segmentObject.exec(remaining)
    }
  }
}
