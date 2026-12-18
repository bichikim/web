interface SSpinnerProps {
  readonly class?: string
}

export const SSpinner = (props: SSpinnerProps) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" class={props.class ?? 'companion-spinner'}>
    <circle cx="12" cy="12" r="8" class="companion-spinner-ring" />
  </svg>
)
