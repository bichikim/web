import {type JSX, Show} from 'solid-js'
import {SSpinner} from './SSpinner'

interface SButtonProps extends Pick<
  JSX.ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'class' | 'disabled' | 'ref' | 'type'
> {
  readonly onClick?: () => void
  readonly pending?: boolean
  readonly pendingLabel?: string
  readonly variant?: keyof typeof BUTTON_VARIANTS
}

const BUTTON_VARIANTS = {
  plain: 'companion-button',
  primary: 'companion-button-primary',
  secondary: 'companion-button-secondary',
} as const

export const SButton = (props: SButtonProps) => {
  const tracksPending = () => props.pending !== undefined || props.pendingLabel !== undefined
  return (
    <>
      <button
        type={props.type ?? 'button'}
        ref={props.ref}
        class={`${BUTTON_VARIANTS[props.variant ?? 'plain']} ${props.class ?? ''}`}
        aria-busy={props.pending}
        disabled={props.disabled || props.pending}
        onClick={() => props.onClick?.()}
      >
        <Show when={tracksPending()} fallback={props.children}>
          <span class="companion-button-content">
            <span aria-hidden="true" />
            <span>{props.children}</span>
            <span aria-hidden="true">
              <Show when={props.pending}>
                <SSpinner />
              </Show>
            </span>
          </span>
        </Show>
      </button>
      <Show when={tracksPending()}>
        <span role="status" class="sr-only">
          {props.pending ? (props.pendingLabel ?? '처리 중…') : ''}
        </span>
      </Show>
    </>
  )
}
