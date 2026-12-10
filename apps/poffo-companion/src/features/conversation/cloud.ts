import {invoke, isTauri} from '@tauri-apps/api/core'
import type {
  CharacterConversationProvider,
  ConversationMessage,
  ConversationReply,
} from '@winter-love/character-conversation'
import type {EmotionOption} from '../../../../poffo/src/companion/narrated-reply'
import {
  COMPANION_CHAT_MAXIMUM_BYTES,
  COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH,
  COMPANION_CHAT_MAXIMUM_MESSAGES,
} from '../../../../poffo/src/companion/chat-limits'

const selectCloudMessages = (
  messages: readonly ConversationMessage[],
  emotions: readonly EmotionOption[],
) => {
  const encoder = new TextEncoder()
  const maximumHistory = Math.max(0, messages.length - COMPANION_CHAT_MAXIMUM_MESSAGES)
  for (let start = maximumHistory; start < messages.length - 1; start += 2) {
    const recent = messages.slice(start)
    if (
      recent.every(({content}) => content.length <= COMPANION_CHAT_MAXIMUM_MESSAGE_LENGTH) &&
      encoder.encode(JSON.stringify({emotions, messages: recent})).byteLength <=
        COMPANION_CHAT_MAXIMUM_BYTES
    ) {
      return recent
    }
  }
  return messages.slice(-1)
}

export const cloudError = (cause: unknown): string => {
  switch (cause) {
    case 'login':
      return '설정에서 컴페니언 계정에 로그인해 주세요.'
    case 'code':
      return '이메일에서 받은 인증 코드를 확인해 주세요.'
    case 'invalid-request':
      return '입력 내용을 확인하고 다시 시도해 주세요.'
    case 'limit':
      return '요청이 많아요. 잠시 후에 다시 시도해 주세요.'
    case 'not-configured':
      return '클라우드 대화 서버가 아직 연결되지 않았어요.'
    case 'connection':
      return '인터넷 연결을 확인해 주세요.'
    default:
      return '컴페니언 서버에 연결하지 못했어요.'
  }
}

export const cloudAccount = {
  requestCode: (email: string) => invoke<void>('companion_request_code', {email}),
  signedIn: () => (isTauri() ? invoke<boolean>('companion_signed_in') : Promise.resolve(false)),
  signIn: (email: string, otp: string) => invoke<void>('companion_sign_in', {email, otp}),
  signOut: () => invoke<void>('companion_sign_out'),
}

export const createCloudProvider = (
  readEmotions: () => readonly EmotionOption[],
): CharacterConversationProvider => ({
  id: 'cloud',
  notice: '클라우드에서 답변 생성 중',
  async reply(messages, signal) {
    if (!isTauri()) {
      throw new Error('Android 앱에서 컴페니언 계정에 로그인해 주세요.')
    }
    signal.throwIfAborted()
    const requestId = crypto.randomUUID()
    const cancel = () => {
      invoke('companion_cancel', {requestId}).catch((cause: unknown) => {
        console.warn('Companion cancellation failed', cause)
      })
    }
    signal.addEventListener('abort', cancel, {once: true})
    try {
      const emotions = readEmotions()
      const result = await invoke<string | ConversationReply>('companion_reply', {
        emotions,
        messages: selectCloudMessages(messages, emotions),
        requestId,
      })
      signal.throwIfAborted()
      return result
    } catch (cause) {
      signal.throwIfAborted()
      throw new Error(cloudError(cause))
    } finally {
      signal.removeEventListener('abort', cancel)
    }
  },
})
