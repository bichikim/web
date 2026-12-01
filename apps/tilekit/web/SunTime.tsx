import {createSignal} from 'solid-js'

export const DEFAULT_SUN_TIME = 12
const MINUTES_PER_HOUR = 60

interface SunTimeProps {
  readonly running: boolean
  readonly onChange: (hours: number) => void
}

export function SunTime(props: SunTimeProps) {
  const [minutes, setMinutes] = createSignal(DEFAULT_SUN_TIME * MINUTES_PER_HOUR)
  const label = () => {
    const value = minutes()
    const hour = String(Math.floor(value / MINUTES_PER_HOUR)).padStart(2, '0')
    const minute = String(value % MINUTES_PER_HOUR).padStart(2, '0')
    return `${hour}:${minute}`
  }
  const handleInput = (event: InputEvent & {currentTarget: HTMLInputElement}) => {
    const next = event.currentTarget.valueAsNumber
    props.onChange(next / MINUTES_PER_HOUR)
    setMinutes(next)
  }
  return (
    <fieldset
      id="sun-time-controls"
      class="m-0 mb-3 border-0 p-0"
      disabled={!props.running}
      hidden={!props.running}
    >
      <div class="flex items-center gap-3 text-sm">
        <label for="sun-time" class="shrink-0 font-medium">
          해 시간
        </label>
        <input
          id="sun-time"
          class="min-h-9 min-w-0 flex-1 [accent-color:#cbdba7]"
          type="range"
          min="0"
          max="1425"
          step="15"
          value={minutes()}
          aria-valuetext={label()}
          onInput={handleInput}
        />
        <output
          id="sun-time-label"
          for="sun-time"
          class="min-w-12 text-right tabular-nums"
          aria-live="off"
        >
          {label()}
        </output>
      </div>
    </fieldset>
  )
}
