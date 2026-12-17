import type {ConversationHistory, ConversationMessage, ConversationSummary} from './types'

const HISTORY_LIMIT = 12

export type SummarizeConversation = (
  history: ConversationHistory,
  signal: AbortSignal,
) => Promise<ConversationSummary | undefined>

export const createConversationHistory = () => {
  let history: ConversationHistory = {messages: []}
  let compression: AbortController | undefined

  const cancel = () => {
    compression?.abort()
    compression = undefined
  }

  const compact = (summarize?: SummarizeConversation) => {
    if (summarize === undefined || compression !== undefined) {
      return
    }
    const request = new AbortController()
    const snapshot = history
    compression = request

    const compress = async () => {
      try {
        const result = await summarize(snapshot, request.signal)
        if (request.signal.aborted || result === undefined) {
          return
        }
        const {messageCount, text} = result
        const summary = text.trim()
        const prefix = snapshot.compactionPrefix
        if (
          messageCount >= 2 &&
          messageCount % 2 === 0 &&
          messageCount <= (prefix ?? snapshot.messages).length &&
          summary !== ''
        ) {
          history =
            prefix === undefined
              ? {messages: history.messages.slice(messageCount), summary}
              : {...history, compactionPrefix: prefix.slice(messageCount), summary}
        }
      } catch (cause) {
        if (!request.signal.aborted) {
          console.warn('Conversation compression failed', cause)
        }
      } finally {
        if (compression === request) {
          compression = undefined
        }
      }
    }
    compress()
  }

  return {
    addTurn(
      outgoing: ConversationMessage,
      reply: ConversationMessage,
      summarize?: SummarizeConversation,
    ) {
      const messages = [...history.messages, outgoing, reply]
      history = {
        ...history,
        messages: summarize === undefined ? messages.slice(-HISTORY_LIMIT) : messages,
      }
      compact(summarize)
    },
    cancel,
    read: (): ConversationHistory => history,
    reset() {
      cancel()
      history = {messages: []}
    },
    restore(saved: ConversationHistory) {
      cancel()
      history = saved
    },
  }
}
