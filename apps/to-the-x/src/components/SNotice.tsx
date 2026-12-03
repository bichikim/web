import {createEffect, createSignal} from 'solid-js'
export interface SNoticeProps {
  readonly message: string
  readonly onDismiss: () => void
}
export const SNotice = (props: SNoticeProps) => {
  const [element, setElement] = createSignal<HTMLDivElement>()
  createEffect(
    () => [element(), props.message] as const,
    ([node, message]) => {
      if (node === undefined) {
        return
      }
      if (message) {
        node.showPopover()
      } else {
        node.hidePopover()
      }
    },
  )
  return (
    <div
      ref={setElement}
      popover="manual"
      role="status"
      class={[
        'fixed inset-auto bottom-12 left-2 right-2 m-0 max-w-110 border border-amber ',
        'bg-panel px-3 py-2 text-sm text-amber',
      ].join('')}
    >
      <div class="flex items-center gap-3">
        <span>{props.message}</span>
        <button
          class="s-button ml-auto min-h-7 shrink-0 px-2 py-0"
          aria-label="알림 닫기"
          onClick={() => props.onDismiss()}
        >
          ×
        </button>
      </div>
    </div>
  )
}
