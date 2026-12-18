import type {CodexActivity, CodexQuestionRequest} from '../codex/types'
import {spokenText, type VoiceMessage} from '@winter-love/character-conversation'

export {spokenText, type VoiceMessage} from '@winter-love/character-conversation'

const WORKING_PLACEHOLDERS = new Set([
  'Codex가 작업하고 있어요.',
  'Codex가 도구를 사용하고 있어요.',
])

/** Selects conversational text, excluding generic working statuses, command payloads and tool labels. */
export const voiceMessage = (
  activity: CodexActivity | undefined,
  questions: readonly CodexQuestionRequest[] = [],
): VoiceMessage | null => {
  if (activity === undefined || activity.phase === 'idle') {
    return null
  }
  const prompts = questions.filter((item) => item.sessionId === activity.sessionId)
  const source =
    prompts.length > 0
      ? prompts.flatMap((item) => item.questions.map((question) => question.question)).join('\n')
      : activity.phase === 'response'
        ? (activity.response ?? activity.text)
        : activity.text
  const text = spokenText(source)
  const placeholder =
    prompts.length === 0 && activity.phase === 'working' && WORKING_PLACEHOLDERS.has(text)
  return text === '' || placeholder
    ? null
    : {
        ...(activity.phase === 'working' && prompts.length === 0 ? {complete: false} : {}),
        chat: activity.sessionId,
        id:
          prompts.length > 0
            ? prompts.map((item) => item.id).join(':')
            : String(activity.notificationId),
        text,
      }
}
