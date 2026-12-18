import {type ComponentProps, createSignal, createUniqueId, type JSX, Show} from 'solid-js'
import {SCharacterActions} from './SCharacterActions'

interface SConversationToolsProps {
  readonly resetDisabled?: boolean
  readonly resetting: boolean
  readonly onReset: () => void | Promise<void>
  readonly actions: ComponentProps<typeof SCharacterActions>['actions']
  readonly actionsLoading?: boolean | undefined
  readonly onToggleAction: ComponentProps<typeof SCharacterActions>['onToggle']
}

const preserveInputFocus: JSX.EventHandler<HTMLButtonElement, PointerEvent> = (event) => {
  if (event.button === 0) {
    event.preventDefault()
  }
}

const actionClass = `min-h-10 cursor-pointer rounded-lg border-0 bg-transparent px-3
  text-sm [font-family:inherit] hover:bg-ui-hover focus-visible:outline-solid
  focus-visible:outline-2 focus-visible:outline-ui-focus disabled:cursor-default disabled:opacity-50`

export const SConversationTools = (props: SConversationToolsProps) => {
  const id = `conversation-tools-${createUniqueId()}`
  const [popover, setPopover] = createSignal<HTMLDivElement | null>(null)
  const [confirming, setConfirming] = createSignal(false)
  const [showActions, setShowActions] = createSignal(false)
  let back!: HTMLButtonElement
  let actions!: HTMLButtonElement
  let trigger!: HTMLButtonElement
  const close = () => popover()?.hidePopover()
  const reset = () => {
    if (props.resetDisabled || props.resetting) {
      return
    }
    if (!confirming()) {
      setConfirming(true)
      return
    }
    close()
    return props.onReset()
  }
  return (
    <>
      <button
        ref={(element) => (trigger = element)}
        type="button"
        aria-label="대화 도구"
        title="대화 도구"
        popoverTarget={id}
        aria-busy={props.resetting}
        disabled={props.resetting}
        class="companion-composer-button relative bg-ui-soft text-ui-muted enabled:hover:bg-ui-hover
          disabled:cursor-default disabled:opacity-50"
        onPointerDown={preserveInputFocus}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          class="h-5 w-5 fill-none stroke-current stroke-2 [stroke-linecap:round]"
        >
          <path d="M5 12h14M12 5v14" />
        </svg>
      </button>
      <div
        ref={setPopover}
        id={id}
        popover="auto"
        role="group"
        aria-label="대화 도구 메뉴"
        class="fixed right-auto top-auto m-0 box-border max-w-[calc(100dvw-2rem)]
          [bottom:calc(anchor(--companion-conversation-tools_top,4rem)+0.5rem)]
          [left:anchor(--companion-conversation-tools_left,1rem)]
          rounded-xl border border-solid border-ui-border bg-ui-panel p-1 text-ui-text shadow-lg
          [font-family:inherit]"
        onBeforeToggle={(event) => {
          if (event.newState === 'closed') {
            setConfirming(false)
            setShowActions(false)
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            close()
            trigger.focus()
          }
        }}
      >
        <Show
          when={showActions()}
          fallback={
            <>
              <Show when={confirming()}>
                <p class="m-0 px-3 pt-2 pb-1 text-sm" id={`${id}-confirmation`}>
                  이 대화를 초기화할까요?
                </p>
              </Show>
              <div class="flex justify-end">
                <Show when={confirming()}>
                  <button
                    class={`${actionClass} text-ui-muted`}
                    onClick={close}
                    onPointerDown={preserveInputFocus}
                    type="button"
                  >
                    취소
                  </button>
                </Show>
                <button
                  class={actionClass}
                  classList={{
                    'text-ui-danger': confirming(),
                    'w-full text-left text-ui-text': !confirming(),
                  }}
                  aria-describedby={confirming() ? `${id}-confirmation` : undefined}
                  disabled={props.resetDisabled}
                  onClick={reset}
                  onPointerDown={preserveInputFocus}
                  type="button"
                >
                  {confirming() ? '초기화' : '대화 초기화'}
                </button>
              </div>
              <Show when={!confirming()}>
                <button
                  ref={(element) => (actions = element)}
                  class={`${actionClass} flex w-full items-center justify-between gap-3 text-left text-ui-text`}
                  type="button"
                  onClick={() => {
                    setShowActions(true)
                    back.focus()
                  }}
                >
                  캐릭터 동작 <span aria-hidden="true">›</span>
                </button>
              </Show>
            </>
          }
        >
          <button
            ref={(element) => (back = element)}
            class={`${actionClass} w-full text-left text-ui-text`}
            type="button"
            aria-label="대화 도구로 돌아가기"
            onClick={() => {
              setShowActions(false)
              actions.focus()
            }}
          >
            <span aria-hidden="true">‹</span> 캐릭터 동작
          </button>
          <SCharacterActions
            actions={props.actions}
            loading={props.actionsLoading}
            onToggle={props.onToggleAction}
          />
        </Show>
      </div>
    </>
  )
}
