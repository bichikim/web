import {Show} from 'solid-js'

interface SDevelopmentSpeedProps {
  readonly checked?: boolean
  readonly disabled?: boolean
  readonly onChange: (enabled: boolean) => void | Promise<boolean>
}

export const SDevelopmentSpeed = (props: SDevelopmentSpeedProps) => {
  const handleToggle = async (event: Event & {currentTarget: HTMLInputElement}) => {
    const input = event.currentTarget
    if ((await props.onChange(input.checked)) === false) {
      input.checked = props.checked === true
    }
  }
  return (
    <Show when={import.meta.env.DEV}>
      <label class="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted">
        <input
          type="checkbox"
          class="accent-signal"
          checked={props.checked}
          disabled={props.disabled}
          onChange={handleToggle}
        />
        개발용 속도
      </label>
    </Show>
  )
}
