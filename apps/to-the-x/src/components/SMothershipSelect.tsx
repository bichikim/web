import {SSelect} from './SSelect'
export interface MothershipOption {
  readonly id: string
  readonly name: string
}
export interface SMothershipSelectProps {
  readonly options: readonly MothershipOption[]
  readonly selected?: string
  readonly onChange?: (id: string) => void
}
export const SMothershipSelect = (props: SMothershipSelectProps) => (
  <SSelect
    aria-label="모함"
    placeholder="모함"
    containerClass="w-64"
    class="bg-panel font-medium"
    options={props.options.map((option) => ({label: option.name, value: option.id}))}
    value={props.selected}
    disabled={props.onChange === undefined}
    onChange={props.onChange}
  />
)
