import {createEffect, createSignal, For, type JSX, on, onCleanup, Show} from 'solid-js'
import type {ConversationMessage} from '@winter-love/character-conversation'
import {SSpeechMarkdown} from './SSpeechMarkdown'
import {SSpeechLoadingRing} from './SSpeechLoadingRing'
import type {ReadoutText} from './readout-ranges'

const FOLLOW_THRESHOLD = 12
const LOAD_MORE_THRESHOLD = 20

interface SConversationHistoryProps {
  readonly messages: readonly ConversationMessage[]
  readonly pendingNotice?: string
  readonly pendingReading?: ReadoutText | undefined
  readonly pendingText?: string | undefined
  readonly onCancel?: (() => void) | undefined
  readonly onLoadOlder?: (() => Promise<boolean>) | undefined
  readonly replyAction?: (reply: ConversationMessage) => JSX.Element
  readonly replyReading?: (reply: ConversationMessage) => ReadoutText | undefined
}

const SPendingReplyAction = (props: {
  cancel: (() => void) | undefined
  status: string | undefined
}) => (
  <Show
    when={props.cancel}
    fallback={
      <span class="companion-ui-speech-action shrink-0 text-ui-muted">
        <SSpeechLoadingRing />
        <Show when={props.status}>
          {(status) => (
            <span class="sr-only" role="status">
              {status()}
            </span>
          )}
        </Show>
      </span>
    }
  >
    {(cancel) => (
      <button
        aria-label="답변 취소"
        aria-busy="true"
        class="companion-ui-speech-action shrink-0 text-ui-muted"
        onClick={cancel()}
        title="답변 취소"
        type="button"
      >
        <SSpeechLoadingRing />
        <svg aria-hidden="true" viewBox="0 0 24 24" class="companion-ui-speech-icon">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    )}
  </Show>
)

export const SConversationHistory = (props: SConversationHistoryProps) => {
  const [viewport, setViewport] = createSignal<HTMLDivElement | null>(null)
  const [clippedAbove, setClippedAbove] = createSignal(false)
  let following = true
  let loadingOlder = false
  const followLatest = (element: HTMLDivElement | null) => {
    if (element !== null) {
      if (following) {
        element.scrollTop = element.scrollHeight
      }
      setClippedAbove(element.scrollTop > 0)
    }
  }
  const handleScroll: JSX.EventHandler<HTMLDivElement, Event> = (event) => {
    const element = event.currentTarget
    const {clientHeight, scrollHeight, scrollTop} = element
    following = scrollHeight - clientHeight - scrollTop <= FOLLOW_THRESHOLD
    setClippedAbove(scrollTop > 0)
    const loadOlder = props.onLoadOlder
    if (scrollTop > LOAD_MORE_THRESHOLD || following || loadingOlder || loadOlder === undefined) {
      return
    }
    loadingOlder = true
    loadOlder()
      .then((added) => {
        if (added && viewport() === element) {
          element.scrollTop += element.scrollHeight - scrollHeight
          setClippedAbove(element.scrollTop > 0)
        }
      })
      .finally(() => {
        loadingOlder = false
      })
  }
  createEffect(
    on(
      [viewport, () => props.messages, () => props.pendingNotice, () => props.pendingText],
      ([element, messages, notice]) => {
        if (messages.length === 0 && !notice) {
          following = true
        }
        followLatest(element)
      },
    ),
  )
  createEffect(() => {
    const element = viewport()
    if (element === null || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => followLatest(element))
    observer.observe(element)
    onCleanup(() => observer.disconnect())
  })
  return (
    <Show when={props.messages.length > 0 || props.pendingNotice}>
      <div
        aria-label="대화 기록"
        data-chat-backdrop-history
        class="pointer-events-auto max-h-[min(30dvh,22rem)] overflow-x-hidden overflow-y-auto [overflow-anchor:none]
          overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-[-2px]
          focus-visible:outline-stage-focus"
        classList={{
          '[mask-image:linear-gradient(to_bottom,transparent,black_1.25rem)]': clippedAbove(),
        }}
        onScroll={handleScroll}
        ref={setViewport}
        role="log"
        tabIndex={0}
      >
        <ol role="list" class="m-0 flex list-none flex-col gap-2 p-0 px-2.5 py-0.5">
          <For each={props.messages}>
            {(message) => (
              <Show
                when={message.role === 'assistant'}
                fallback={
                  <li data-backdrop-glass class="companion-chat-sent">
                    <div
                      aria-label="내 메시지"
                      class="whitespace-pre-wrap [overflow-wrap:anywhere]"
                      role="region"
                    >
                      {message.content}
                    </div>
                  </li>
                }
              >
                <li data-backdrop-glass class="companion-chat-reply">
                  <div aria-label="캐릭터 응답" class="min-w-0 overflow-x-auto" role="region">
                    <SSpeechMarkdown
                      reading={props.replyReading?.(message)}
                      source={message.content}
                      trailing={props.replyAction?.(message)}
                    />
                  </div>
                </li>
              </Show>
            )}
          </For>
          <Show when={props.pendingNotice}>
            {(notice) => (
              <li data-backdrop-glass class="companion-chat-reply flex items-center">
                <Show
                  when={props.pendingText?.trim()}
                  fallback={
                    <span class="min-w-0 tabular-nums" role="status">
                      {notice()}
                    </span>
                  }
                >
                  {(text) => (
                    <div
                      aria-label="생성 중인 캐릭터 응답"
                      class="min-w-0 overflow-x-auto"
                      role="region"
                    >
                      <SSpeechMarkdown reading={props.pendingReading} source={text()} />
                    </div>
                  )}
                </Show>
                <SPendingReplyAction
                  cancel={props.onCancel}
                  status={props.pendingText?.trim() ? notice() : undefined}
                />
              </li>
            )}
          </Show>
        </ol>
      </div>
    </Show>
  )
}
