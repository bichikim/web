const focus =
  'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-focus'

const disabled = 'disabled:cursor-default disabled:bg-ui-disabled disabled:text-ui-disabled-text'

export const adminShortcuts = {
  'admin-card': 'rounded-2xl border border-solid border-ui-line bg-ui-panel',
  'admin-input': [
    'box-border h-11 w-full min-w-0 rounded-lg border border-solid border-ui-border bg-ui-field px-3',
    'text-base text-ui-text placeholder:text-ui-muted',
    disabled,
    focus,
  ],
  'admin-primary': [
    'min-h-11 rounded-lg border-0 bg-ui-primary px-4 py-2 font-semibold text-ui-on-primary hover:bg-ui-primary-hover',
    'active:bg-ui-primary',
    disabled,
    focus,
  ],
  'admin-secondary': [
    'min-h-11 rounded-lg border border-solid border-ui-border bg-ui-field px-4 py-2 font-semibold',
    'text-ui-text hover:bg-ui-hover active:bg-ui-pressed',
    disabled,
    focus,
  ],
  'admin-tab':
    'admin-secondary aria-pressed:border-ui-accent aria-pressed:bg-ui-selected aria-pressed:text-ui-accent',
}
