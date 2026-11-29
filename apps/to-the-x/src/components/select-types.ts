export interface SelectOption<Value extends string = string> {
  /** Stable value emitted when this option is chosen. */
  readonly value: Value
  /** Text displayed in the trigger and menu. */
  readonly label: string
  /** Prevents choosing this option; omitted permits selection. */
  readonly disabled?: boolean
}
