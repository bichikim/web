import {spokenText} from './spoken-text'
import type {ConversationReply, SpeechExpression, VoiceMessage} from './types'

export const voiceContent = (
  reply: ConversationReply,
): Pick<VoiceMessage, 'text' | 'expressions'> => {
  if (reply.segments === undefined) {
    return {text: spokenText(reply.text)}
  }
  const parts: string[] = []
  const expressions: SpeechExpression[] = []
  let cursor = 0
  for (const segment of reply.segments) {
    const text = spokenText(segment.text)
    if (text !== '') {
      const end = cursor + text.length
      parts.push(text)
      expressions.push({emotion: segment.emotion, end, start: cursor})
      cursor = end + 1
    }
  }
  return {expressions, text: parts.join(' ')}
}
