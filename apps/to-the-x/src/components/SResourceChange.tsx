import {formatDailyRate} from '../game/journey-time'
export interface SResourceChangeProps {
  readonly value: number
}
export const SResourceChange = (props: SResourceChangeProps) => (
  <span
    class={[
      'font-mono whitespace-nowrap text-[0.65rem] tabular-nums',
      {
        'text-error': props.value < 0,
        'text-muted': props.value === 0,
        'text-signal': props.value > 0,
      },
    ]}
  >
    {formatDailyRate(props.value, true)}
  </span>
)
