import {createUniqueId, For, Show} from 'solid-js'
import type {useConversationRooms} from '../../features/conversation/use-conversation-rooms'
import {SSpinner} from '../controls/SSpinner'

interface SConversationRoomMenuProps {
  readonly available: boolean
  readonly disabled: boolean
  readonly rooms: ReturnType<typeof useConversationRooms>
  readonly onLogin: () => void
  readonly onSelect: (room: string) => void
  readonly onCreate: () => Promise<boolean>
}

export const SConversationRoomMenu = (props: SConversationRoomMenuProps) => {
  const id = `conversation-rooms-${createUniqueId()}`
  let menu!: HTMLDivElement
  const close = () => menu.hidePopover()
  const disabled = () => props.disabled || props.rooms.busy() !== undefined
  return (
    <>
      <button
        type="button"
        aria-label="대화방"
        aria-haspopup={props.available ? undefined : 'dialog'}
        title="대화방"
        popoverTarget={props.available ? id : undefined}
        data-backdrop-glass
        class="companion-stage-button [anchor-name:--companion-chat-rooms]"
        onClick={() => {
          if (!props.available) {
            props.onLogin()
          }
        }}
      >
        <svg
          aria-hidden="true"
          class="h-5 w-5 fill-none stroke-current stroke-2 [stroke-linejoin:round]"
          viewBox="0 0 24 24"
        >
          <path d="M4 4h16v11H9l-5 4V4Zm7 4h5m-5 3h5" />
        </svg>
      </button>
      <div
        ref={(element) => (menu = element)}
        id={id}
        role="group"
        aria-label="대화방 목록"
        aria-busy={props.rooms.busy() !== undefined}
        popover="auto"
        class="fixed bottom-auto left-auto right-[calc(env(safe-area-inset-right)+1rem)]
          top-[calc(env(safe-area-inset-top)+4rem)] [top:calc(anchor(--companion-chat-rooms_bottom)+0.5rem)]
          m-0 box-border w-52 max-w-[calc(100dvw-2rem)] rounded-xl border border-solid border-ui-border
          bg-ui-panel p-1 text-ui-text shadow-lg"
        onBeforeToggle={(event) => {
          if (event.newState === 'open') {
            props.rooms.load()
          }
        }}
      >
        <Show when={props.rooms.rooms()}>
          {(catalog) => (
            <>
              <For each={catalog().rooms}>
                {(room) => (
                  <button
                    type="button"
                    aria-current={props.rooms.active() === room.id ? 'true' : undefined}
                    class="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border-0
                      bg-transparent px-3 text-left text-sm text-ui-text [font-family:inherit]
                      enabled:cursor-pointer enabled:hover:bg-ui-hover disabled:opacity-55"
                    disabled={disabled()}
                    onClick={() => {
                      props.onSelect(room.id)
                      close()
                    }}
                  >
                    <span>대화방 {room.number}</span>
                    <Show when={props.rooms.active() === room.id}>
                      <span aria-hidden="true">✓</span>
                    </Show>
                  </button>
                )}
              </For>
              <Show
                when={catalog().rooms.length < catalog().limit}
                fallback={
                  <p class="m-0 px-3 py-2 text-xs text-ui-muted">
                    대화방 {catalog().limit}개 사용 중
                  </p>
                }
              >
                <button
                  type="button"
                  class="min-h-11 w-full rounded-lg border-0 bg-transparent px-3 text-left text-sm text-ui-text
                    [font-family:inherit] enabled:cursor-pointer enabled:hover:bg-ui-hover disabled:opacity-55"
                  disabled={disabled()}
                  onClick={async () => {
                    if (await props.onCreate()) {
                      close()
                    }
                  }}
                >
                  새 대화방
                </button>
              </Show>
            </>
          )}
        </Show>
        <Show when={props.rooms.busy()}>
          {(action) => (
            <span role="status" class="flex items-center gap-2 px-3 py-2 text-xs text-ui-muted">
              <SSpinner />
              {action() === 'create' ? '대화방 만드는 중…' : '대화방 불러오는 중…'}
            </span>
          )}
        </Show>
        <Show when={props.rooms.error()}>
          {(message) => (
            <div class="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
              <span role="alert">{message()}</span>
              <Show when={props.rooms.rooms() === undefined}>
                <button
                  class="companion-ui-file-button"
                  type="button"
                  onClick={() => props.rooms.load()}
                >
                  다시 시도
                </button>
              </Show>
            </div>
          )}
        </Show>
      </div>
    </>
  )
}
