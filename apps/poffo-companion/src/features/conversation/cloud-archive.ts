import {invoke} from '@tauri-apps/api/core'
import {createCloudOutbox} from './cloud-outbox'
import {
  type ArchivedTurn,
  type ConversationArchive,
  ConversationArchiveConflictError,
} from '@winter-love/character-conversation'
import {
  conversationGeneration,
  conversationPage,
  conversationTurnId,
  savedConversation,
} from '../../../../poffo/src/companion/conversation-archive'

const restoreAudioKey = (turn: ArchivedTurn): ArchivedTurn => ({
  ...turn,
  answer: {...turn.answer, voiceClipId: turn.answer.voiceClipId ?? turn.source.id},
})

const request = async (operation: object, signal: AbortSignal): Promise<unknown> => {
  signal.throwIfAborted()
  try {
    const response = await invoke('companion_conversation', {operation})
    signal.throwIfAborted()
    return response
  } catch (cause) {
    signal.throwIfAborted()
    if (cause === 'conversation-changed') {
      throw new ConversationArchiveConflictError('다른 기기에서 대화가 바뀌었어요.', {cause})
    }
    if (cause === 'archive-full') {
      throw new Error(
        '대화 보관함이 가득 찼어요. 기존 대화방을 초기화하면 다시 저장할 수 있어요.',
        {cause},
      )
    }
    throw new Error('대화 기록을 서버에 저장하거나 불러오지 못했어요.', {cause})
  }
}

export const createCloudArchive = (
  characterId: string,
  accountScope: string,
): ConversationArchive => ({
  async append(generation, after, turn, signal) {
    const response = await request(
      {action: 'write', body: {after, characterId, generation, operation: 'append', turn}},
      signal,
    )
    return conversationTurnId.parse(
      response !== null && typeof response === 'object' && 'id' in response
        ? response.id
        : undefined,
    )
  },
  async compact(generation, prefix, signal) {
    await request(
      {action: 'write', body: {...prefix, characterId, generation, operation: 'compact'}},
      signal,
    )
  },
  async open(signal) {
    const saved = savedConversation.parse(await request({action: 'open', characterId}, signal))
    return {
      ...saved,
      compactionPrefix: saved.compactionPrefix?.map(restoreAudioKey),
      context: saved.context.map(restoreAudioKey),
      turns: saved.turns.map(restoreAudioKey),
    }
  },
  outbox: createCloudOutbox(accountScope, characterId),
  async page(generation, before, signal) {
    const page = conversationPage.parse(
      await request({action: 'page', before, characterId, generation}, signal),
    )
    return {...page, turns: page.turns.map(restoreAudioKey)}
  },
  async reset(generation, signal) {
    const response = await request({action: 'reset', characterId, generation}, signal)
    return conversationGeneration.parse(
      response !== null && typeof response === 'object' && 'generation' in response
        ? response.generation
        : undefined,
    )
  },
})
