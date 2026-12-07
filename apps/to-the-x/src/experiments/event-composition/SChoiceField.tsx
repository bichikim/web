import type {Choice} from './types'
import {SSelect} from '../../components/SSelect'
export interface SChoiceFieldProps<Id extends string> {
  readonly invalid?: boolean
  readonly label: string
  readonly choices: readonly Choice<Id>[]
  readonly value?: Id
  readonly onChange?: (value: Id) => void
}
export const SChoiceField = <Id extends string>(props: SChoiceFieldProps<Id>) => {
  return (
    <label class="grid min-w-0 gap-2 text-sm text-muted">
      {props.label}
      <SSelect
        aria-label={props.label}
        containerClass="w-full"
        class={{'border-error': props.invalid === true}}
        aria-invalid={props.invalid ? 'true' : undefined}
        value={props.value}
        options={props.choices.map((choice) => ({label: choice.name, value: choice.id}))}
        onChange={props.onChange}
      />
    </label>
  )
}
