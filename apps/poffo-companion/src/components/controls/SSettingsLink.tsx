import {Show} from 'solid-js'

interface SSettingsLinkProps {
  readonly label: string
  readonly accessibleLabel?: string
  readonly description?: string
  readonly selected?: boolean
  readonly onSelect?: () => void
}

export const SSettingsLink = (props: SSettingsLinkProps) => {
  const handleClick = (event: MouseEvent & {currentTarget: HTMLButtonElement}) => {
    event.currentTarget.focus({preventScroll: true})
    props.onSelect?.()
  }
  return (
    <button
      type="button"
      aria-label={props.accessibleLabel}
      aria-description={props.description}
      aria-pressed={props.selected}
      disabled={props.onSelect === undefined}
      onClick={handleClick}
      title={props.label}
      class="companion-ui-settings-link aria-pressed:bg-ui-selected aria-pressed:text-ui-accent"
    >
      <span class="min-w-0 flex-1 whitespace-normal leading-5 [overflow-wrap:anywhere]">
        {props.label}
      </span>
      <Show when={props.description}>
        <span class="max-w-1/2 truncate text-xs leading-5 text-ui-muted">{props.description}</span>
      </Show>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        class="h-4 w-4 shrink-0 fill-none stroke-current text-ui-muted [stroke-width:1.5]"
      >
        <path d="m7.5 5 5 5-5 5" />
      </svg>
    </button>
  )
}
