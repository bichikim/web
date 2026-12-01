import {type Accessor, createMemo} from 'solid-js'
import {createLocalInference} from '../inference/create-local-inference'
import type {LocalInference} from '../inference/types'
import {
  DEFAULT_POFFO_CONVERSATION,
  type PoffoConversation,
} from '@winter-love/wallpaper/settings/conversation'
import {codexConversation} from './codex'
import {
  type CharacterConversationProvider,
  useCharacterConversation,
} from '@winter-love/character-conversation'

export {CHARACTER_SPEECH_ID} from '@winter-love/character-conversation'

interface UseCharacterChatProps {
  /** Selects local inference by default; changing it cancels generation and retains dialogue. */
  readonly conversation?: Accessor<PoffoConversation | undefined>
  /** Identifies the character widget; changes clear dialogue and cancel pending work. */
  readonly widgetId: Accessor<string | undefined>
  /** Recording supersedes the previous narration without clearing visible text. */
  readonly recording?: Accessor<boolean>
}

/** Connects the desktop character conversation to its available providers. */
export const useCharacterChat = (props: UseCharacterChatProps) => {
  let local: LocalInference | null = null
  const localProvider: CharacterConversationProvider = {
    dispose() {
      local?.dispose()
      local = null
    },
    id: 'local',
    notice: '모델 준비 중',
    reply: (messages, signal, onStatus) =>
      (local ??= createLocalInference()).run({messages, type: 'chat'}, signal, onStatus),
  }
  const provider = createMemo<CharacterConversationProvider>(() => {
    const selected = props.conversation?.() ?? DEFAULT_POFFO_CONVERSATION
    if (selected.provider === 'local') {
      return localProvider
    }
    return {
      id: `codex:${selected.codexModel ?? ''}`,
      notice: 'Codex 답변 생성 중',
      reply: (messages, signal) => codexConversation.reply(messages, signal, selected.codexModel),
    }
  })
  return useCharacterConversation({...props, provider})
}
