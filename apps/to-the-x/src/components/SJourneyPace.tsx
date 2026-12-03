import {For} from 'solid-js'
import {JOURNEY_DAY_MINUTES, type JourneyDayMinutes} from '../game/journey-time'

interface SJourneyPaceProps {
  readonly value: JourneyDayMinutes
  readonly disabled?: boolean
  readonly onChange: (minutes: JourneyDayMinutes) => void
}

export const SJourneyPace = (props: SJourneyPaceProps) => (
  <div role="group" aria-label="게임 1일" class="flex items-center gap-2 text-xs text-muted">
    <span aria-hidden="true">게임 1일</span>
    <For each={JOURNEY_DAY_MINUTES}>
      {(minutes) => (
        <button
          type="button"
          class="s-button min-h-9 aria-pressed:border-signal aria-pressed:text-signal"
          aria-pressed={props.value === minutes ? 'true' : 'false'}
          disabled={props.disabled}
          onClick={() => props.onChange(minutes)}
        >
          {minutes}분
        </button>
      )}
    </For>
  </div>
)
